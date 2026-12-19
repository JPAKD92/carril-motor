"""Carril TV: pantalla propia para el Chromecast del mostrador + control desde la PC.

Uso:  python carril_tv.py            (abre el control en el navegador)
      python carril_tv.py --sin-navegador
"""
import json
import mimetypes
import secrets
import socket
import sys
import threading
import time
import urllib.request
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse

import pychromecast
from pychromecast.controllers.dashcast import DashCastController

BASE = Path(__file__).resolve().parent
CFG = json.loads((BASE / "config.json").read_text(encoding="utf-8"))
ESTADO_ARCHIVO = BASE / "estado.json"
CARPETAS = {"fondos": BASE / "fondos", "musica": BASE / "musica"}
EXT = {"fondos": {".jpg", ".jpeg", ".png", ".webp"}, "musica": {".mp3", ".m4a", ".ogg", ".wav"}}
for carpeta in CARPETAS.values():
    carpeta.mkdir(exist_ok=True)

estado = {"musica": True, "fuente": "radio:" + CFG["radios"][0]["id"], "mensaje": "", "recarga": 0}
if ESTADO_ARCHIVO.exists():
    try:
        estado.update(json.loads(ESTADO_ARCHIVO.read_text(encoding="utf-8")))
    except ValueError:
        pass
latido = {}  # ultimo aviso de la pantalla de la tele
# La pantalla deja una consulta "esperando" (/api/espera) que se contesta apenas cambia algo:
# asi la tele reacciona al instante (ruleta, spot, video) sin consultar seguido.
cambios = {"v": 0}
cambios_cond = threading.Condition()


def avisar_cambio():
    with cambios_cond:
        cambios["v"] += 1
        cambios_cond.notify_all()
instancias = {}  # pantallas distintas que estan avisando desde la tele (deberia haber una sola)
cast_lock = threading.Lock()


# ---------- ruleta ----------
# Los gajos se dibujan con el mismo tamano que su probabilidad real. El sorteo usa
# `secrets` (el generador criptografico del sistema), no un pseudoaleatorio comun.
HISTORIAL_ARCHIVO = BASE / "ruleta_historial.csv"
ruleta_lock = threading.Lock()
ruleta = {"giro": None, "historial": []}
estado.setdefault("ruleta_fija", False)


def armar_gajos():
    r = CFG["ruleta"]
    premios = r["premios"]
    pierde = 100 - sum(p["porcentaje"] for p in premios)
    if pierde < 0:
        raise SystemExit("config.json: los premios de la ruleta suman mas de 100%")
    colores = ["#ff7a00", "#ffffff", "#ffc400", "#ff4d2e"]
    gajos = []
    for i, p in enumerate(premios):
        gajos.append({"id": "sin", "texto": r["sin_premio"]["texto"], "corto": r["sin_premio"]["corto"], "gana": False,
                      "peso": round(pierde * 100 / len(premios)), "color": "#2c3540" if i % 2 else "#1d232b"})
        gajos.append({"id": p["id"], "texto": p["texto"], "corto": p["corto"], "gana": True,
                      "peso": round(p["porcentaje"] * 100), "color": colores[i % len(colores)]})
    gajos = [g for g in gajos if g["peso"] > 0]
    total = sum(g["peso"] for g in gajos)
    inicio = 0.0
    for g in gajos:
        g["inicio"] = inicio
        g["grados"] = g["peso"] * 360 / total
        inicio += g["grados"]
    return gajos, total


GAJOS, PESO_TOTAL = armar_gajos()


SEGUNDOS_GIRO = 6  # lo que tarda la rueda en la tele hasta mostrar el resultado (con margen)


def girar_ruleta(premio=None):
    """premio=None o "aleatorio": sorteo real con las probabilidades de config.json.
    premio="sin" / id de un premio: la rueda cae en ese premio (lo elige quien gira)."""
    with ruleta_lock:
        ahora = time.time()
        if ruleta["giro"] and ahora - ruleta["giro"]["t"] < SEGUNDOS_GIRO:
            raise RuntimeError("La ruleta todavía está girando")
        if premio and premio != "aleatorio":
            opciones = [g for g in GAJOS if g["id"] == premio]
            if not opciones:
                raise ValueError("No existe ese premio")
            gajo = opciones[secrets.randbelow(len(opciones))]  # "sin premio" tiene varios gajos
        else:
            n = secrets.randbelow(PESO_TOTAL)
            for gajo in GAJOS:
                if n < gajo["peso"]:
                    break
                n -= gajo["peso"]
        # punto al azar dentro del gajo, lejos del borde para que no quede dudoso a la vista
        margen = min(1.5, gajo["grados"] / 4)
        angulo = gajo["inicio"] + margen + secrets.randbelow(10 ** 6) / 10 ** 6 * (gajo["grados"] - 2 * margen)
        giro = {"id": int(ahora * 1000), "angulo": round(angulo, 3), "texto": gajo["texto"],
                "gana": gajo["gana"], "t": ahora, "hora": time.strftime("%H:%M"),
                "elegido": bool(premio and premio != "aleatorio")}
        ruleta["giro"] = giro
        ruleta["historial"] = ([giro] + ruleta["historial"])[:8]
        nuevo = not HISTORIAL_ARCHIVO.exists()
        with HISTORIAL_ARCHIVO.open("a", encoding="utf-8-sig", newline="") as f:
            if nuevo:
                f.write("fecha;hora;resultado;gano\r\n")
            f.write("%s;%s;%s;%s\r\n" % (time.strftime("%Y-%m-%d;%H:%M:%S"), gajo["texto"],
                                          "SI" if gajo["gana"] else "NO", "elegido" if giro["elegido"] else "azar"))
        avisar_cambio()
        return giro


def estado_ruleta():
    giro = ruleta["giro"]
    return {
        "gajos": GAJOS,
        "fija": estado["ruleta_fija"],
        "giro": {**giro, "hace": round(time.time() - giro["t"], 1)} if giro else None,
        "historial": [{k: g.get(k) for k in ("id", "texto", "gana", "hora", "elegido")} for g in ruleta["historial"]],
        "opciones": [{"id": "aleatorio", "texto": "Aleatorio"},
                     {"id": "sin", "texto": CFG["ruleta"]["sin_premio"]["texto"]}] +
                    [{"id": p["id"], "texto": p["texto"]} for p in CFG["ruleta"]["premios"]],
    }


# ---------- clima (Open-Meteo, sin cuenta) ----------
clima = {"datos": None}
CODIGOS_CLIMA = [  # (codigos WMO, descripcion, icono)
    ((0,), "Despejado", "sol"), ((1,), "Mayormente despejado", "sol"),
    ((2,), "Parcialmente nublado", "solnube"), ((3,), "Nublado", "nube"),
    ((45, 48), "Niebla", "niebla"), ((51, 53, 55, 56, 57), "Llovizna", "lluvia"),
    ((61, 63, 66, 80, 81), "Lluvia", "lluvia"), ((65, 67, 82), "Lluvia fuerte", "lluvia"),
    ((71, 73, 75, 77, 85, 86), "Nieve", "nieve"), ((95, 96, 99), "Tormenta", "tormenta"),
]


def actualizar_clima():
    c = CFG.get("clima")
    if not c:
        return
    while True:
        try:
            url = ("https://api.open-meteo.com/v1/forecast?latitude=%s&longitude=%s"
                   "&current=temperature_2m,apparent_temperature,weather_code,is_day"
                   "&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max"
                   "&timezone=America%%2FArgentina%%2FBuenos_Aires&forecast_days=1") % (c["latitud"], c["longitud"])
            with urllib.request.urlopen(url, timeout=15) as r:
                d = json.loads(r.read())
            cod = d["current"]["weather_code"]
            desc, icono = next(((t, i) for cods, t, i in CODIGOS_CLIMA if cod in cods), ("", "nube"))
            if icono in ("sol", "solnube") and not d["current"]["is_day"]:
                icono = "luna" if icono == "sol" else "lunanube"
            clima["datos"] = {
                "lugar": c.get("lugar", ""),
                "temp": round(d["current"]["temperature_2m"]),
                "sensacion": round(d["current"]["apparent_temperature"]),
                "desc": desc, "icono": icono,
                "max": round(d["daily"]["temperature_2m_max"][0]),
                "min": round(d["daily"]["temperature_2m_min"][0]),
                "lluvia": d["daily"]["precipitation_probability_max"][0],
                "hora": time.strftime("%H:%M"),
            }
            time.sleep(60 * 60)  # cada una hora alcanza
        except Exception as e:
            print("Clima: no pude actualizar (%s), reintento en 2 minutos" % e)
            time.sleep(120)


# ---------- dolar (DolarApi; si falla, Bluelytics) ----------
dolar = {"datos": None}


def leer_json(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=15) as r:
        return json.loads(r.read())


def actualizar_dolar():
    while True:
        datos = None
        try:
            casas = {c["casa"]: c for c in leer_json("https://dolarapi.com/v1/dolares")}
            datos = {k: {"compra": casas[k]["compra"], "venta": casas[k]["venta"]} for k in ("oficial", "blue")}
        except Exception as e:
            print("Dólar: DolarApi falló (%s), pruebo Bluelytics" % e)
            try:
                b = leer_json("https://api.bluelytics.com.ar/v2/latest")
                datos = {k: {"compra": b[k]["value_buy"], "venta": b[k]["value_sell"]} for k in ("oficial", "blue")}
            except Exception as e2:
                print("Dólar: Bluelytics también falló (%s)" % e2)
        if datos:
            datos["hora"] = time.strftime("%H:%M")
            dolar["datos"] = datos
        time.sleep(30 * 60 if datos else 120)


# ---------- QR del wifi ----------
# La clave no se guarda en ningun archivo: se lee de Windows (perfil wifi guardado) al arrancar.
wifi = {"svg": None, "red": None}


def preparar_qr_wifi():
    import re
    import subprocess
    red = (CFG.get("wifi") or {}).get("red")
    if not red:
        return
    try:
        salida = subprocess.run(["netsh", "wlan", "show", "profile", "name=" + red, "key=clear"],
                                capture_output=True, timeout=15, creationflags=0x08000000).stdout
        salida = salida.decode("cp850", errors="replace")
        m = re.search(r"(Contenido de la clave|Key Content)\s*:\s*(.+)", salida)
        if not m:
            print("Wifi: no encontré la clave guardada de la red %s" % red)
            return
        clave = m.group(2).strip()

        def esc(s):  # caracteres especiales del formato WIFI: de los QR
            return re.sub(r'([\\;,:"])', r"\\\1", s)
        import segno
        qr = segno.make("WIFI:T:WPA;S:%s;P:%s;;" % (esc(red), esc(clave)), error="m")
        import io
        buf = io.BytesIO()
        qr.save(buf, kind="svg", scale=10, border=2, dark="#000", light="#fff", xmldecl=False, svgns=True)
        wifi["svg"], wifi["red"] = buf.getvalue(), red
    except Exception as e:
        print("Wifi: no pude armar el QR (%s)" % e)


# ---------- datos curiosos y noticias de automovilismo ----------
DATOS_CURIOSOS = json.loads((BASE / "datos_curiosos.json").read_text(encoding="utf-8"))
noticias = {"lista": [], "hora": None}
FUENTES_NOTICIAS = [
    ("Motorsport.com", "https://lat.motorsport.com/rss/all/news/"),
    ("La Nación", "https://www.lanacion.com.ar/arc/outboundfeeds/rss/category/deportes/automovilismo/"),
    ("Olé", "https://www.ole.com.ar/rss/autos/"),
]
# Solo categorias conocidas. Cada una: (etiqueta, palabras que la identifican).
# Se revisa en orden; la primera que coincide gana.
CATEGORIAS = [
    ("TC2000", [r"s[uú]per tc ?2000", r"\btc ?2000\b"]),
    ("Turismo Carretera", [r"turismo carretera", r"\bactc\b", r"\btc\b"]),
    ("Turismo Nacional", [r"turismo nacional"]),
    ("Top Race", [r"top race"]),
    ("MotoGP", [r"\bmotogp\b"]),
    ("Dakar", [r"\bdakar\b"]),
    ("Rally Mundial", [r"\bwrc\b", r"mundial de rally", r"rally argentina", r"rally de argentina"]),
    ("Le Mans / WEC", [r"\bwec\b", r"le mans", r"mundial de resistencia"]),
    ("IndyCar", [r"indycar", r"indian[aá]polis", r"indy ?500"]),
    ("NASCAR", [r"\bnascar\b"]),
    ("Fórmula E", [r"f[oó]rmula e\b"]),
    ("Fórmula 1", [r"f[oó]rmula 1", r"\bf1\b", r"colapinto", r"verstappen", r"hamilton", r"leclerc",
                   r"fernando alonso", r"norris", r"piastri", r"george russell", r"antonelli", r"toto wolff"]),
]
# Lo que no queremos aunque nombre una categoria conocida (zonales, promocionales, formativas).
DESCARTAR = [r"tc pista", r"tc mouras", r"pista mouras", r"tc pick ?up", r"\bzonal", r"provincial", r"regional",
             r"f1 academy", r"\bf2\b", r"\bf3\b", r"f[oó]rmula 2", r"f[oó]rmula 3", r"karting", r"\bkart",
             r"f[oó]rmula renault", r"\bfr ?2\.0", r"car cross", r"juniors?\b", r"simulador", r"videojuego", r"\bgame\b"]


def clasificar_noticia(titulo, categorias_feed):
    import re
    texto = (titulo + " " + " ".join(categorias_feed)).lower()
    if any(re.search(p, texto) for p in DESCARTAR):
        return None
    if categorias_feed:  # Motorsport.com marca la categoria: tiene que ser una conocida
        cat = " ".join(categorias_feed).lower()
        for etiqueta, patrones in CATEGORIAS:
            if any(re.search(p, cat) for p in patrones):
                return etiqueta
        if "automovilismo" not in cat:  # La Nacion usa "Automovilismo" generico: se mira el titulo
            return None
    for etiqueta, patrones in CATEGORIAS:
        if any(re.search(p, titulo.lower()) for p in patrones):
            return etiqueta
    return None


def actualizar_noticias():
    import xml.etree.ElementTree as ET
    from email.utils import parsedate_to_datetime
    while True:
        juntas, vistos = [], set()
        for fuente, url in FUENTES_NOTICIAS:
            try:
                req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
                with urllib.request.urlopen(req, timeout=20) as r:
                    raiz = ET.fromstring(r.read())
                for item in raiz.iter("item"):
                    titulo = " ".join((item.findtext("title") or "").split())
                    if not titulo:
                        continue
                    cats = [c.text or "" for c in item.findall("category")]
                    etiqueta = clasificar_noticia(titulo, cats)
                    clave = titulo.lower()[:60]
                    if not etiqueta or clave in vistos:
                        continue
                    try:
                        cuando = parsedate_to_datetime(item.findtext("pubDate")).timestamp()
                    except Exception:
                        cuando = time.time()
                    if time.time() - cuando > 3 * 86400:  # solo de los ultimos 3 dias
                        continue
                    vistos.add(clave)
                    juntas.append({"texto": titulo, "categoria": etiqueta, "fuente": fuente, "t": cuando})
            except Exception as e:
                print("Noticias: falló %s (%s)" % (fuente, e))
        juntas.sort(key=lambda n: -n["t"])
        if juntas:
            noticias["lista"] = juntas[:20]
            noticias["hora"] = time.strftime("%H:%M")
        time.sleep(30 * 60)


def listar(tipo):
    return sorted(p.name for p in CARPETAS[tipo].iterdir() if p.suffix.lower() in EXT[tipo])


def estado_completo():
    return {
        **estado,
        "fondos": listar("fondos"),
        "pistas": listar("musica"),
        "radios": CFG["radios"],
        "segundos_por_fondo": CFG.get("segundos_por_fondo", 20),
        "tv_nombre": CFG["tv_nombre"],
        "ruleta": estado_ruleta(),
        "spots_lista": leer_spots(),
        "instancias": {k: {**v, "hace": round(time.time() - v["t"])} for k, v in list(instancias.items())},
        "vigia": vigia["ultimo"],
        "clima": clima["datos"],
        "noticias": noticias["lista"],
        "noticias_hora": noticias["hora"],
        "total_datos": len(DATOS_CURIOSOS),
        "wifi_red": wifi["red"],
        "dolar": dolar["datos"],
        # si cambia pantalla.html, la tele se recarga sola
        "version_pantalla": int((BASE / "pantalla.html").stat().st_mtime),
        "latido": {**latido, "hace": round(time.time() - latido["t"])} if latido else None,
    }


def mi_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect((CFG["tv_ip"], 8009))
        return s.getsockname()[0]
    finally:
        s.close()


def conectar():
    """Conecta por IP; si la tele cambio de IP, la busca por nombre."""
    try:
        cast = pychromecast.get_chromecast_from_host(
            (CFG["tv_ip"], 8009, None, None, CFG["tv_nombre"]), tries=1, timeout=6
        )
        cast.wait(timeout=8)
        return cast
    except Exception:
        casts, browser = pychromecast.get_listed_chromecasts(
            friendly_names=[CFG["tv_nombre"]], discovery_timeout=8
        )
        browser.stop_discovery()
        if not casts:
            raise RuntimeError("No encuentro el Chromecast '%s' en la red" % CFG["tv_nombre"])
        cast = casts[0]
        cast.wait(timeout=8)
        CFG["tv_ip"] = cast.cast_info.host
        return cast


def con_tele(accion):
    with cast_lock:
        cast = conectar()
        try:
            return accion(cast)
        finally:
            try:
                cast.disconnect(timeout=3)
            except Exception:
                pass


def info_tele(cast):
    st = cast.status
    return {
        "mostrando": (st.display_name if st else None) or "Nada (pantalla de inicio)",
        "es_carril": bool(st and st.app_id == DashCastController().supporting_app_id),
        "volumen": round((st.volume_level if st else 0) * 100),
    }


def encender(cast):
    url = "http://%s:%s/pantalla" % (mi_ip(), CFG["puerto"])
    dash = DashCastController()
    cast.register_handler(dash)
    dash.load_url(url, force=True)
    time.sleep(4)
    return {"url": url, **info_tele(cast)}


def apagar(cast):
    cast.quit_app()
    time.sleep(1)
    return info_tele(cast)


def guardar_estado():
    ESTADO_ARCHIVO.write_text(json.dumps(estado, ensure_ascii=False), encoding="utf-8")


estado.setdefault("auto", True)
estado.setdefault("animaciones", True)
estado.setdefault("datos", True)
estado.setdefault("wifi_qr", True)
estado.setdefault("ver_dolar", True)
estado.setdefault("video_activo", False)
estado.setdefault("sonido", "radio")


def id_youtube(url):
    """Saca el id de 11 caracteres de un link de YouTube (watch, youtu.be, live, shorts, embed)."""
    import re
    url = url.strip()
    for patron in (r"[?&]v=([\w-]{11})", r"youtu\.be/([\w-]{11})", r"/(?:live|shorts|embed)/([\w-]{11})"):
        m = re.search(patron, url)
        if m:
            return m.group(1)
    return url if re.fullmatch(r"[\w-]{11}", url) else None
estado.setdefault("animar", 0)
vigia = {"ultimo": None}


# ---------- spots hablados ----------
# Frases de Carril grabadas con una voz argentina de IA (edge-tts, gratis, necesita internet solo
# al grabar). La pantalla de la tele las pasa cada tanto bajandole el volumen a la radio.
SPOTS_DIR = BASE / "spots"
SPOTS_DIR.mkdir(exist_ok=True)
SPOTS_ARCHIVO = BASE / "spots.json"
# elegida de oido por el user (2026-12-18): Tomas agil, sin eco ni pausas forzadas, con procesado de radio liviano
VOZ = {"voice": "es-AR-TomasNeural", "rate": "+18%", "pitch": "+0Hz"}
PROCESADO_RADIO = ("highpass=f=80,equalizer=f=150:t=q:w=1:g=2.5,equalizer=f=3500:t=q:w=1.2:g=2.5,"
                   "acompressor=threshold=-20dB:ratio=3:attack=8:release=120:makeup=2,"
                   "loudnorm=I=-15:TP=-1.5:LRA=7")
SPOTS_INICIALES = [
    "¡Estás en Carril Motor! Tu lugar de repuestos.",
    "Carril Motor. Si es del motor, acá lo encontrás.",
    "¿Buscás un repuesto? Consultá en el mostrador. Carril Motor, Bernal Oeste.",
    "Conectate a nuestro wifi: escaneá el código de la pantalla. Carril Motor.",
    "Carril Motor. Repuestos de calidad, atención de verdad.",
]
spots_lock = threading.Lock()
estado.setdefault("spots", True)
estado.setdefault("spots_cada", 10)  # minutos entre spot y spot
estado.setdefault("spot_ya", 0)
estado.setdefault("spot_ya_id", "")


def leer_spots():
    if SPOTS_ARCHIVO.exists():
        try:
            return json.loads(SPOTS_ARCHIVO.read_text(encoding="utf-8"))
        except ValueError:
            pass
    return []


def guardar_spots(lista):
    SPOTS_ARCHIVO.write_text(json.dumps(lista, ensure_ascii=False, indent=1), encoding="utf-8")


def grabar_audio(texto, archivo):
    """Graba la frase con la voz de locutor y le pasa el procesado de radio (si hay ffmpeg)."""
    import asyncio
    import subprocess
    import edge_tts
    crudo = archivo.with_name(archivo.stem + "_crudo.mp3")
    asyncio.run(edge_tts.Communicate(texto, **VOZ).save(str(crudo)))
    if not crudo.is_file() or crudo.stat().st_size < 2000:
        crudo.unlink(missing_ok=True)
        raise RuntimeError("No se pudo grabar (¿hay internet?)")
    try:
        import imageio_ffmpeg
        subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-y", "-loglevel", "quiet", "-i", str(crudo),
                        "-af", PROCESADO_RADIO, "-ar", "44100", "-ac", "1", "-b:a", "128k", str(archivo)],
                       check=True, timeout=60, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        crudo.unlink(missing_ok=True)
    except Exception as e:  # sin procesado igual sirve
        print("spot sin procesar:", e)
        crudo.replace(archivo)


def grabar_spot(texto):
    """Graba la frase y devuelve el spot nuevo."""
    sid = secrets.token_hex(4)
    archivo = SPOTS_DIR / (sid + ".mp3")
    grabar_audio(texto, archivo)
    return {"id": sid, "texto": texto, "archivo": archivo.name}


def preparar_spots():
    """La primera vez graba las frases de arranque."""
    with spots_lock:
        if SPOTS_ARCHIVO.exists():
            return
        lista = []
        for texto in SPOTS_INICIALES:
            try:
                lista.append(grabar_spot(texto))
            except Exception as e:
                print("spot sin grabar:", texto, e)
        if lista:
            guardar_spots(lista)
            print("spots grabados:", len(lista))


def vigilar_tele():
    """Cada minuto: si la tele esta libre (pantalla de inicio del Chromecast), pone la pantalla Carril.
    No interrumpe nada que alguien este transmitiendo (Flow, Spotify, YouTube...)."""
    while True:
        time.sleep(60)
        if not estado.get("auto"):
            continue
        try:
            def revisar(cast):
                st = cast.status
                libre = st is None or st.app_id in (None, pychromecast.IDLE_APP_ID)
                # si la tele esta en otra entrada (cable, etc.) no la robamos
                en_su_entrada = st is None or st.is_active_input is not False
                if libre and en_su_entrada:
                    encender(cast)
                    return "puse la pantalla Carril (la tele estaba libre)"
                return None
            hecho = con_tele(revisar)
            if hecho:
                vigia["ultimo"] = time.strftime("%H:%M ") + hecho
                print(vigia["ultimo"])
        except Exception:
            pass  # tele apagada o sin red: se reintenta en un minuto


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        if "/api/" not in self.path:
            print("%s  %s" % (self.client_address[0], fmt % args))

    def _enviar(self, codigo, cuerpo, tipo="application/json; charset=utf-8"):
        if not isinstance(cuerpo, bytes):
            cuerpo = json.dumps(cuerpo, ensure_ascii=False).encode("utf-8")
        self.send_response(codigo)
        self.send_header("Content-Type", tipo)
        self.send_header("Content-Length", str(len(cuerpo)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(cuerpo)

    def _archivo(self, ruta):
        if not ruta.is_file():
            return self._enviar(404, {"error": "no existe"})
        tipo = mimetypes.guess_type(ruta.name)[0] or "application/octet-stream"
        if tipo.startswith("text/"):
            tipo += "; charset=utf-8"
        self._enviar(200, ruta.read_bytes(), tipo)

    def _json(self):
        largo = int(self.headers.get("Content-Length") or 0)
        try:
            return json.loads(self.rfile.read(largo) or b"{}")
        except ValueError:
            return {}

    def do_GET(self):
        ruta = unquote(urlparse(self.path).path)
        if ruta == "/":
            return self._archivo(BASE / "control.html")
        if ruta == "/pantalla":
            return self._archivo(BASE / "pantalla.html")
        if ruta == "/silencio.wav":
            return self._archivo(BASE / "silencio.wav")
        if ruta == "/logo.png":
            return self._archivo(BASE / "logo.png")
        if ruta == "/wifi.svg":
            if not wifi["svg"]:
                return self._enviar(404, {"error": "sin QR"})
            return self._enviar(200, wifi["svg"], "image/svg+xml")
        if ruta == "/datos_curiosos.json":
            return self._archivo(BASE / "datos_curiosos.json")
        if ruta == "/api/estado":
            # la musica suena solo en la tele: cualquier otro equipo que abra /pantalla queda en silencio
            return self._enviar(200, {**estado_completo(), "es_tele": self.client_address[0] == CFG["tv_ip"]})
        if ruta == "/api/tv":
            return self._tele(info_tele)
        if ruta == "/api/espera":
            from urllib.parse import parse_qs
            try:
                visto = int(parse_qs(urlparse(self.path).query).get("v", ["-1"])[0])
            except ValueError:
                visto = -1
            with cambios_cond:
                if visto == cambios["v"]:
                    cambios_cond.wait(20)
                v = cambios["v"]
            return self._enviar(200, {"v": v})
        partes = ruta.strip("/").split("/")
        if len(partes) == 2 and partes[0] == "spots" and partes[1] in {s["archivo"] for s in leer_spots()}:
            return self._archivo(SPOTS_DIR / partes[1])
        if len(partes) == 2 and partes[0] in CARPETAS and partes[1] in listar(partes[0]):
            return self._archivo(CARPETAS[partes[0]] / partes[1])
        self._enviar(404, {"error": "no existe"})

    def do_POST(self):
        ruta = urlparse(self.path).path
        datos = self._json()
        if ruta == "/api/estado":
            if "musica" in datos:
                estado["musica"] = bool(datos["musica"])
            if "fuente" in datos:
                estado["fuente"] = str(datos["fuente"])[:60]
            if "mensaje" in datos:
                estado["mensaje"] = str(datos["mensaje"])[:200]
            if "ruleta_fija" in datos:
                estado["ruleta_fija"] = bool(datos["ruleta_fija"])
            if "auto" in datos:
                estado["auto"] = bool(datos["auto"])
            if "animaciones" in datos:
                estado["animaciones"] = bool(datos["animaciones"])
            if "datos" in datos:
                estado["datos"] = bool(datos["datos"])
            if "wifi_qr" in datos:
                estado["wifi_qr"] = bool(datos["wifi_qr"])
            if "ver_dolar" in datos:
                estado["ver_dolar"] = bool(datos["ver_dolar"])
            if "video_url" in datos:  # link de YouTube pegado en el control
                vid = id_youtube(str(datos["video_url"]))
                if not vid:
                    return self._enviar(400, {"error": "No reconozco ese link de YouTube"})
                estado["video_id"], estado["video_activo"] = vid, True
                # cada vez que se pega un link la tele lo recarga, aunque sea el mismo (sirve para destrabarlo)
                estado["video_vez"] = estado.get("video_vez", 0) + 1
            if "video_activo" in datos:
                estado["video_activo"] = bool(datos["video_activo"]) and bool(estado.get("video_id"))
            if any(k in datos for k in ("video_url", "video_activo", "sonido")):
                print("%s  video: %s desde %s" % (time.strftime("%H:%M:%S"),
                      {k: datos[k] for k in ("video_url", "video_activo", "sonido") if k in datos},
                      self.client_address[0]))
            if datos.get("sonido") in ("radio", "video"):
                estado["sonido"] = datos["sonido"]
            if "animar" in datos:  # dispara una animacion del logo ya
                estado["animar"] = estado.get("animar", 0) + 1
                estado["animar_cual"] = str(datos["animar"])[:20]
            if datos.get("recargar"):
                estado["recarga"] += 1
            if "spots" in datos:
                estado["spots"] = bool(datos["spots"])
            if "spots_cada" in datos:
                try:
                    estado["spots_cada"] = max(2, min(60, int(datos["spots_cada"])))
                except (TypeError, ValueError):
                    pass
            guardar_estado()
            avisar_cambio()
            return self._enviar(200, estado_completo())
        if ruta == "/api/spots/nuevo":
            texto = " ".join(str(datos.get("texto", "")).split())[:220]
            if len(texto) < 3:
                return self._enviar(400, {"error": "Escribí la frase"})
            try:
                nuevo = grabar_spot(texto)
            except Exception as e:
                return self._enviar(502, {"error": str(e) or "No se pudo grabar"})
            with spots_lock:
                guardar_spots(leer_spots() + [nuevo])
            return self._enviar(200, estado_completo())
        if ruta == "/api/spots/borrar":
            with spots_lock:
                lista = leer_spots()
                for s in [s for s in lista if s["id"] == datos.get("id")]:
                    (SPOTS_DIR / s["archivo"]).unlink(missing_ok=True)
                guardar_spots([s for s in lista if s["id"] != datos.get("id")])
            return self._enviar(200, estado_completo())
        if ruta == "/api/spots/ya":  # pasa un spot ahora (uno elegido o cualquiera)
            estado["spot_ya"] = estado.get("spot_ya", 0) + 1
            estado["spot_ya_id"] = str(datos.get("id", ""))[:20]
            guardar_estado()
            avisar_cambio()
            return self._enviar(200, estado_completo())
        if ruta == "/api/latido":
            if self.client_address[0] != CFG["tv_ip"]:  # solo cuenta lo que informa la tele
                return self._enviar(200, {"ok": True})
            latido.clear()
            latido.update({"t": time.time(), "ip": self.client_address[0],
                           "audio": str(datos.get("audio", ""))[:200],
                           "pantalla": str(datos.get("pantalla", ""))[:40],
                           "video": str(datos.get("video", ""))[:80],
                           "ua": str(datos.get("ua", ""))[:200]})
            inst = str(datos.get("inst", "?"))[:10]
            instancias[inst] = {"t": time.time(), "video": latido["video"], "audio": latido["audio"]}
            for k in [k for k, v in instancias.items() if time.time() - v["t"] > 30]:
                del instancias[k]
            return self._enviar(200, {"ok": True})
        if ruta == "/api/ruleta/girar":
            try:
                girar_ruleta(str(datos.get("premio") or "aleatorio")[:20])
            except RuntimeError as e:
                return self._enviar(409, {"error": str(e)})
            except ValueError as e:
                return self._enviar(400, {"error": str(e)})
            return self._enviar(200, estado_completo())
        if ruta == "/api/tv/encender":
            estado["auto"] = True
            guardar_estado()
            return self._tele(encender)
        if ruta == "/api/tv/apagar":
            # si la sacan a mano, que no vuelva sola hasta que la pongan de nuevo
            estado["auto"] = False
            guardar_estado()
            return self._tele(apagar)
        if ruta == "/api/tv/volumen":
            nivel = max(0, min(100, int(datos.get("volumen", 30)))) / 100

            def volumen(cast):
                cast.set_volume(nivel)
                time.sleep(0.5)
                return info_tele(cast)
            return self._tele(volumen)
        self._enviar(404, {"error": "no existe"})

    def _tele(self, accion):
        try:
            self._enviar(200, con_tele(accion))
        except Exception as e:  # la tele puede estar apagada o fuera de la red
            self._enviar(502, {"error": str(e) or type(e).__name__})


def publicar_nombre(ip, puerto):
    """Anuncia <nombre_red>.local en la red (mDNS) apuntando a esta PC."""
    from zeroconf import ServiceInfo, Zeroconf

    info = ServiceInfo(
        "_http._tcp.local.", "Carril TV._http._tcp.local.",
        addresses=[socket.inet_aton(ip)], port=puerto,
        server=CFG.get("nombre_red", "tele") + ".local.",
    )
    zc = Zeroconf(interfaces=[ip])
    zc.register_service(info, allow_name_change=True)
    return zc, info


class Servidor(ThreadingHTTPServer):
    # En Windows "reuse address" deja que dos programas compartan el puerto; lo apagamos
    # para que una segunda copia del control falle al arrancar en vez de pisarse con la primera.
    allow_reuse_address = False
    daemon_threads = True


def no_suspender():
    """Mientras el control corre, Windows no suspende la PC (la pantalla si puede apagarse)."""
    if sys.platform == "win32":
        import ctypes
        ES_CONTINUOUS, ES_SYSTEM_REQUIRED = 0x80000000, 0x00000001
        ctypes.windll.kernel32.SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED)


def registrar_en_archivo():
    """Sin ventana (arranque con Windows) los mensajes van a carril_tv.log."""
    if "--oculto" in sys.argv:
        log = open(BASE / "carril_tv.log", "a", encoding="utf-8", buffering=1)
        sys.stdout = sys.stderr = log
        print("\n==== arranque %s ====" % time.strftime("%Y-%m-%d %H:%M:%S"))


if __name__ == "__main__":
    registrar_en_archivo()
    try:
        servidor = Servidor(("0.0.0.0", CFG["puerto"]), Handler)
    except OSError:
        print("El control ya está andando en esta PC; no abro otra copia.")
        if "--sin-navegador" not in sys.argv:
            webbrowser.open("http://localhost:%s" % CFG["puerto"])
        sys.exit(0)
    # la IP puede no estar lista recien prendida la PC: esperar a tener red
    while True:
        try:
            ip = mi_ip()
            break
        except OSError:
            time.sleep(5)
    no_suspender()
    direccion = "http://localhost:%s" % CFG["puerto"]
    # Puerto 80 ademas, para entrar sin escribir ":8095"
    sufijo = ":%s" % CFG["puerto"]
    try:
        servidor80 = Servidor(("0.0.0.0", 80), Handler)
        threading.Thread(target=servidor80.serve_forever, daemon=True).start()
        sufijo = ""
    except OSError as e:
        print("No pude usar el puerto 80 (%s); queda solo el %s" % (e, CFG["puerto"]))
    preparar_qr_wifi()
    threading.Thread(target=vigilar_tele, daemon=True).start()
    threading.Thread(target=actualizar_clima, daemon=True).start()
    threading.Thread(target=actualizar_noticias, daemon=True).start()
    threading.Thread(target=actualizar_dolar, daemon=True).start()
    threading.Thread(target=preparar_spots, daemon=True).start()
    anuncio = None
    try:
        anuncio = publicar_nombre(ip, 80 if not sufijo else CFG["puerto"])
        print("Desde cualquier equipo de la red: http://%s.local%s" % (CFG.get("nombre_red", "tele"), sufijo))
    except Exception as e:
        print("No pude publicar el nombre en la red: %s" % e)
    print("Carril TV andando. En esta PC: %s  |  por IP: http://%s%s" % (direccion, ip, sufijo))
    if "--sin-navegador" not in sys.argv:
        webbrowser.open(direccion)
    try:
        servidor.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        if anuncio:
            anuncio[0].unregister_service(anuncio[1])
            anuncio[0].close()
