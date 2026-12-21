import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { Tv, Power, PowerOff, VolumeX, Dices, Video, Radio, Image as ImageIcon, MessageSquare, Trash2, Eye, EyeOff,
  Upload, RefreshCw, Volume2, Settings2 } from 'lucide-react'

// Control de Carril TV: la pantalla del Chromecast del mostrador. Todo vive en Supabase (tablas tv_*) y la
// pantalla en /tv/pantalla.html (public/tv). No depende de ninguna PC: cualquiera de la suite la maneja.
// "Encender CARRIL TV" usa Google Cast desde este navegador (Chrome en PC o Android, en el wifi del local)
// para abrir la pantalla en la tele con la app DashCast.

const DASHCAST_APP = '84912283'
const DASHCAST_NS = 'urn:x-cast:com.madmod.dashcast'

interface Estado {
  musica: boolean; fuente: string; mensaje: string; recarga: number; ruleta_fija: boolean
  datos: boolean; wifi_qr: boolean; ver_dolar: boolean; video_activo: boolean; video_id: string | null
  video_vez: number; productos: boolean; productos_cada: number; volumen?: number; mudo?: boolean
  radios: { id: string; nombre: string; url: string }[]; wifi_red?: string
}
interface Premio { id: string; texto: string; corto: string; porcentaje: number; orden: number }
interface Giro { id: number; texto: string; gana: boolean; elegido: boolean; creado: string; premio_id: string }
interface Producto { id: string; storage_path: string; texto: string; orden: number; activo: boolean }
interface Externos {
  dolar: { oficial: { compra: number; venta: number }; blue: { compra: number; venta: number }; hora: string } | null
  noticias: unknown[]; noticias_hora?: string
}
interface Latido { datos: { audio?: string; video?: string; avisos?: string; productos?: string }; t: string }

// ---------- cartel con lo que pasa en la tele (lo manda la pantalla cada 30 s y al cambiar algo) ----------
type Tono = 'ok' | 'aviso' | 'mal' | 'nada'
const COLOR: Record<Tono, string> = { ok: 'text-green-400', aviso: 'text-amber-300', mal: 'text-red-400', nada: 'text-slate-400' }
function hace(ms: number) {
  const s = Math.round(ms / 1000)
  return s < 60 ? `hace ${s} s` : s < 3600 ? `hace ${Math.round(s / 60)} min` : `desde las ${new Date(Date.now() - ms).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}`
}
function leerVideo(v: string, recargas: number): [Tono, string] {
  const r = recargas ? ` · se recargó ${recargas} ${recargas === 1 ? 'vez' : 'veces'}` : ''
  if (v.startsWith('reproduciendo')) return ['ok', 'Video reproduciéndose' + r]
  if (v.startsWith('error de YouTube')) return ['mal', `YouTube no deja pasar este video (${v.replace('error de YouTube ', 'error ')}). Probá con otro link.`]
  if (v.startsWith('cargando')) return ['aviso', 'Video cargando (se frenó un momento)…']
  if (v.startsWith('pausado')) return ['aviso', 'Video pausado: si sigue así, se recarga solo en un minuto' + r]
  if (v.startsWith('terminado')) return ['aviso', 'El video terminó']
  if (v.startsWith('descargado por la ruleta')) return ['nada', 'Video en pausa mientras gira la ruleta']
  return ['aviso', 'Video en negro: se está recargando solo… si sigue así más de un minuto, volvé a pegar el link' + r]
}
function leerRadio(a: string, conVideo: boolean, mudo: boolean): [Tono, string] {
  const nombre = (a.split(': ')[1] ?? '').split(' ·')[0]
  if (a.startsWith('sin musica')) return ['nada', 'Música apagada']
  if (conVideo) return ['nada', 'Radio en silencio (suena el video)']
  if (a.startsWith('sonando')) return [mudo ? 'aviso' : 'ok', `Radio: ${nombre}${mudo ? ' (silenciada)' : ''}`]
  if (a.startsWith('cargando')) return ['aviso', `Conectando la radio ${nombre}…`]
  if (a.startsWith('radio colgada')) return ['aviso', 'La radio se colgó: reenganchando…']
  if (a.startsWith('error')) return ['mal', 'La radio no conecta: reintentando cada 10 s. Si sigue, probá otra radio.']
  return ['nada', a.split(' ·')[0]]
}
function EstadoTele({ latido, viva, est, ahora }: { latido: Latido | null; viva: boolean; est: Estado; ahora: number }) {
  if (!latido || !viva) return (
    <div className="mt-3 text-sm rounded-lg border border-[#24385a] bg-[#0b1626] p-3">
      <div className="text-slate-300">○ La tele no está mostrando Carril TV{latido ? ` (última señal ${hace(ahora - Date.parse(latido.t))})` : ''}.</div>
      <div className="text-xs text-slate-500 mt-1">Puede estar apagada o el Chromecast con otra cosa. Para ponerla, tocá <b>Encender CARRIL TV</b>.</div>
    </div>)
  const d = latido.datos
  const conVideo = !!(est.video_activo && est.video_id)
  const recargas = Number((d.video ?? '').match(/recargas del video: (\d+)/)?.[1] ?? 0)
  const filas: [Tono, string][] = [['ok', `La tele está mostrando Carril TV · última señal ${hace(ahora - Date.parse(latido.t))}`]]
  if (conVideo) filas.push(leerVideo(d.video ?? '', recargas))
  filas.push(leerRadio(d.audio ?? '', conVideo, !!est.mudo))
  if (d.productos === 'mostrando') filas.push(['nada', 'Mostrando fotos de productos'])
  if (d.avisos && d.avisos !== 'conectado') filas.push(['aviso', 'La tele perdió la conexión rápida: los cambios le llegan dentro del minuto'])
  return (
    <div className="mt-3 text-sm rounded-lg border border-[#24385a] bg-[#0b1626] p-3 space-y-1">
      {filas.map(([tono, txt], i) => <div key={i} className={COLOR[tono]}>{tono === 'ok' ? '●' : tono === 'mal' ? '✕' : tono === 'aviso' ? '◐' : '○'} {txt}</div>)}
    </div>)
}

const pesos = (n: number) => '$' + Math.round(n).toLocaleString('es-AR')
const urlProducto = (p: string) => supabase.storage.from('tv').getPublicUrl(p).data.publicUrl

function idYoutube(url: string): string | null {
  url = url.trim()
  for (const re of [/[?&]v=([\w-]{11})/, /youtu\.be\/([\w-]{11})/, /\/(?:live|shorts|embed)\/([\w-]{11})/]) {
    const m = url.match(re)
    if (m) return m[1]
  }
  return /^[\w-]{11}$/.test(url) ? url : null
}

// Achica la foto para la tele (como máximo 1280x720, la resolución del Chromecast): carga rápido y no lo traba.
async function achicarParaTele(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file)
  const escala = Math.min(1, 1280 / bmp.width, 720 / bmp.height)
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * escala); c.height = Math.round(bmp.height * escala)
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close()
  return await new Promise<Blob>((ok, mal) => c.toBlob(b => (b ? ok(b) : mal(new Error('No se pudo convertir'))), 'image/jpeg', 0.82))
}

// ---------- Google Cast ----------
/* eslint-disable @typescript-eslint/no-explicit-any */
declare global { interface Window { __onGCastApiAvailable?: (ok: boolean) => void; cast?: any; chrome?: any } }
let castListo: Promise<boolean> | null = null
function cargarCast(): Promise<boolean> {
  if (castListo) return castListo
  castListo = new Promise(resuelve => {
    window.__onGCastApiAvailable = (ok: boolean) => {
      if (ok && window.cast?.framework) {
        window.cast.framework.CastContext.getInstance().setOptions({
          receiverApplicationId: DASHCAST_APP,
          autoJoinPolicy: window.chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED,
        })
      }
      resuelve(!!ok)
    }
    const s = document.createElement('script')
    s.src = 'https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1'
    s.onerror = () => resuelve(false)
    document.head.appendChild(s)
    setTimeout(() => resuelve(false), 15000)
  })
  return castListo
}
function sesionCast(): any { return window.cast?.framework?.CastContext.getInstance().getCurrentSession() ?? null }

const btn = 'inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold border transition disabled:opacity-50'
const btnPrincipal = `${btn} bg-orange-500 border-orange-500 text-white hover:bg-orange-600`
const btnNormal = `${btn} bg-[#1c2d47] border-[#2e4466] text-slate-100 hover:bg-[#24385a]`
const tarjeta = 'bg-[#13223a] border border-[#24385a] rounded-lg p-5'
const titulo = 'flex items-center gap-2 text-sm font-bold text-slate-200 uppercase tracking-wide mb-3'

export function TV() {
  const [est, setEst] = useState<Estado | null>(null)
  const [premios, setPremios] = useState<Premio[]>([])
  const [giros, setGiros] = useState<Giro[]>([])
  const [productos, setProductos] = useState<Producto[]>([])
  const [latido, setLatido] = useState<Latido | null>(null)
  const [ahora, setAhora] = useState(() => Date.now())
  const [error, setError] = useState('')
  const [externos, setExternos] = useState<Externos | null>(null)
  const [totalDatos, setTotalDatos] = useState<number | null>(null)

  const [castOk, setCastOk] = useState<boolean | null>(null)
  const [conectado, setConectado] = useState(false)  // si este navegador tiene la tele conectada (Cast)
  const [volTele, setVolTele] = useState<number | null>(null)   // volumen real del Chromecast (también el video)
  const [mudoTele, setMudoTele] = useState(false)
  const [conectandoVol, setConectandoVol] = useState(false)
  const [volumenEdit, setVolumenEdit] = useState<number | null>(null)
  const tVolumen = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [encendiendo, setEncendiendo] = useState(false)
  const [msgTele, setMsgTele] = useState('')

  const [premio, setPremio] = useState('aleatorio')
  const [girando, setGirando] = useState(false)
  const [videoUrl, setVideoUrl] = useState('')
  const [mensajeEdit, setMensajeEdit] = useState<string | null>(null)  // null = muestra el de la tele
  const [subiendo, setSubiendo] = useState(false)
  const archivoRef = useRef<HTMLInputElement>(null)

  const cargarEstado = useCallback(async () => {
    const { data } = await supabase.from('tv_estado').select('datos').eq('id', 1).single()
    if (data) setEst(data.datos as Estado)
  }, [])
  const cargarGiros = useCallback(async () => {
    const { data } = await supabase.from('tv_giros').select('*').order('id', { ascending: false }).limit(8)
    setGiros((data ?? []) as Giro[])
  }, [])
  const cargarProductos = useCallback(async () => {
    const { data } = await supabase.from('tv_productos').select('*').order('orden').order('creado')
    setProductos((data ?? []) as Producto[])
  }, [])
  const cargarLatido = useCallback(async () => {
    const { data } = await supabase.from('tv_latido').select('datos,t').eq('id', 1).single()
    if (data) setLatido(data as Latido)
  }, [])

  useEffect(() => {
    cargarEstado(); cargarGiros(); cargarProductos(); cargarLatido()
    // lo mismo que ve la tele: dólar y noticias (función tv-datos) y los datos curiosos
    supabase.functions.invoke('tv-datos').then(({ data }) => { if (data) setExternos(data as Externos) })
    fetch('/tv/datos_curiosos.json').then(r => r.json()).then((l: unknown[]) => setTotalDatos(l.length)).catch(() => {})
    supabase.from('tv_premios').select('*').order('orden').then(({ data }) => setPremios((data ?? []) as Premio[]))
    const canal = supabase.channel('tv-control')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tv_estado' }, () => cargarEstado())
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'tv_giros' }, () => cargarGiros())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tv_productos' }, () => cargarProductos())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tv_latido' }, p => { if (p.new && 'datos' in p.new) setLatido(p.new as Latido) })
      .subscribe()
    const t1 = setInterval(cargarLatido, 15000)
    const t2 = setInterval(() => setAhora(Date.now()), 1000)
    return () => { supabase.removeChannel(canal); clearInterval(t1); clearInterval(t2) }
  }, [cargarEstado, cargarGiros, cargarProductos, cargarLatido])

  // Google Cast: se carga al abrir la página, así el botón responde al primer toque
  useEffect(() => {
    cargarCast().then(ok => {
      setCastOk(ok)
      if (!ok) return
      const ctx = window.cast.framework.CastContext.getInstance()
      const revisar = () => {
        const s = sesionCast()
        setConectado(!!s)
        if (s) { setVolTele(Math.round((s.getVolume?.() ?? 0) * 100)); setMudoTele(!!s.isMute?.()) }
      }
      ctx.addEventListener(window.cast.framework.CastContextEventType.SESSION_STATE_CHANGED, revisar)
      revisar()
    })
  }, [])

  async function cambiar(cambios: Partial<Estado>) {
    setError('')
    if (est) setEst({ ...est, ...cambios })
    const { error: e } = await supabase.rpc('tv_cambiar', { cambios })
    if (e) { setError(e.message); cargarEstado() }
  }

  async function encender() {
    setMsgTele(''); setEncendiendo(true)
    try {
      if (!(await cargarCast())) throw new Error('Este navegador no puede transmitir. Usá Chrome en una PC o un celular Android.')
      const ctx = window.cast.framework.CastContext.getInstance()
      if (!sesionCast()) await ctx.requestSession()   // abre la lista de equipos: elegí "Chrome mostrador"
      const s = sesionCast()
      if (!s) throw new Error('No se conectó con la tele')
      const desde = Date.now()
      await s.sendMessage(DASHCAST_NS, { url: `${location.origin}/tv/pantalla.html?tele=1`, force: true, reload: false, reload_time: 0 })
      setMsgTele('Abriendo la pantalla en la tele…')
      setConectado(true)
      // La pantalla avisa a Supabase apenas arranca. Si la tele tenía otra pantalla de DashCast abierta,
      // no hace caso al pedido: entonces se cierra lo que tenía y hay que tocar de nuevo (arranca limpia).
      let respondio = false
      for (let i = 0; i < 8 && !respondio; i++) {
        await new Promise(r => setTimeout(r, 2500))
        const { data } = await supabase.from('tv_latido').select('t').eq('id', 1).single()
        respondio = !!data && Date.parse(data.t) > desde - 2000
      }
      if (respondio) { setMsgTele('Listo: Carril TV está en la tele.'); cargarLatido() }
      else {
        sesionCast()?.endSession(true); setConectado(false)
        setMsgTele('La tele tenía otra cosa abierta y no respondió: la cerré. Tocá "Encender CARRIL TV" de nuevo.')
      }
    } catch (e: any) {
      const cod = typeof e === 'string' ? e : e?.code || e?.message || ''
      setMsgTele(cod === 'cancel' ? 'No elegiste ninguna tele.' :
        cod === 'receiver_unavailable' ? 'No encuentro la tele: fijate que estés en el wifi CarrilMotor y que la tele esté prendida.' :
        'No se pudo encender: ' + cod)
    }
    setEncendiendo(false)
  }
  // Apagar = cerrar la app en el Chromecast: vuelve a su pantalla normal, libre para transmitir otra cosa.
  // Si este navegador no fue el que la encendió, primero se conecta (se abre la lista: elegir "Chrome mostrador").
  async function apagar() {
    if (!confirm('¿Apagar CARRIL TV? El Chromecast vuelve a su pantalla normal.')) return
    setMsgTele(''); setEncendiendo(true)
    try {
      if (!(await cargarCast())) throw new Error('Este navegador no puede conectarse a la tele. Usá Chrome en una PC o un celular Android.')
      if (!sesionCast()) await window.cast.framework.CastContext.getInstance().requestSession()
      const s = sesionCast()
      if (!s) throw new Error('No se conectó con la tele')
      s.endSession(true)   // true = cierra la app en la tele, no solo la conexión
      setConectado(false)
      setMsgTele('Listo: CARRIL TV apagada. El Chromecast quedó en su pantalla normal.')
    } catch (e: any) {
      const cod = typeof e === 'string' ? e : e?.code || e?.message || ''
      setMsgTele(cod === 'cancel' ? 'No elegiste ninguna tele.' :
        cod === 'receiver_unavailable' ? 'No encuentro la tele: fijate que estés en el wifi CarrilMotor y que la tele esté prendida.' :
        'No se pudo apagar: ' + cod)
    }
    setEncendiendo(false)
  }
  // Volumen REAL de la tele (el del Chromecast): es el único que baja el video de YouTube, que ignora
  // cualquier volumen que le mande la pantalla. Necesita que este navegador se conecte a la tele por Cast.
  // Conectarse NO reinicia la pantalla (la tele ya tiene la app abierta: se suma a esa); por las dudas, si la
  // pantalla dejara de avisar, se la vuelve a mandar.
  async function conectarVolumen() {
    setMsgTele(''); setConectandoVol(true)
    try {
      if (!(await cargarCast())) throw new Error('Este navegador no puede conectarse a la tele. Usá Chrome en una PC o un celular Android.')
      const desde = Date.now()
      if (!sesionCast()) await window.cast.framework.CastContext.getInstance().requestSession()
      const s = sesionCast()
      if (!s) throw new Error('No se conectó con la tele')
      setConectado(true)
      setVolTele(Math.round((s.getVolume?.() ?? 0) * 100)); setMudoTele(!!s.isMute?.())
      setTimeout(async () => {
        const { data } = await supabase.from('tv_latido').select('t').eq('id', 1).single()
        if (!data || Date.parse(data.t) < desde - 40000)
          sesionCast()?.sendMessage(DASHCAST_NS, { url: `${location.origin}/tv/pantalla.html?tele=1`, force: true, reload: false, reload_time: 0 })
      }, 15000)
    } catch (e: any) {
      const cod = typeof e === 'string' ? e : e?.code || e?.message || ''
      setMsgTele(cod === 'cancel' ? 'No elegiste ninguna tele.' :
        cod === 'receiver_unavailable' ? 'No encuentro la tele: fijate que estés en el wifi CarrilMotor y que la tele esté prendida.' :
        'No se pudo conectar: ' + cod)
    }
    setConectandoVol(false)
  }
  function volumenTele(v: number) { setVolTele(v); sesionCast()?.setVolume?.(v / 100); if (mudoTele) { sesionCast()?.setMute?.(false); setMudoTele(false) } }
  function silenciarTele() { const m = !mudoTele; setMudoTele(m); sesionCast()?.setMute?.(m) }

  // Volumen de la radio: lo aplica la pantalla misma, así se maneja desde cualquier equipo (también iPhone)
  function cambiarVolumen(v: number) {
    setVolumenEdit(v)
    if (tVolumen.current) clearTimeout(tVolumen.current)
    tVolumen.current = setTimeout(() => { cambiar({ volumen: v }); setVolumenEdit(null) }, 300)
  }

  async function girar() {
    setError(''); setGirando(true)
    const elegido = premio
    setPremio('aleatorio')  // después de cada giro vuelve a aleatorio, para no dejar un premio elegido por error
    const { error: e } = await supabase.rpc('tv_girar', { premio: elegido })
    if (e) setError(e.message)
    await cargarGiros()
    setTimeout(() => setGirando(false), 5000)
  }

  function mostrarMensaje() {
    cambiar({ mensaje: (mensajeEdit ?? est?.mensaje ?? '').trim() })
    setMensajeEdit(null)
  }

  function ponerVideo() {
    const id = idYoutube(videoUrl)
    if (!id) { setError('No reconozco ese link de YouTube'); return }
    cambiar({ video_id: id, video_activo: true, video_vez: (est?.video_vez || 0) + 1 })
    setVideoUrl('')
  }

  async function subirFotos(files: FileList) {
    setError(''); setSubiendo(true)
    let orden = productos.length ? Math.max(...productos.map(p => p.orden)) + 1 : 0
    for (const f of Array.from(files)) {
      try {
        const blob = await achicarParaTele(f)
        const path = `productos/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`
        const { error: e1 } = await supabase.storage.from('tv').upload(path, blob, { contentType: 'image/jpeg' })
        if (e1) throw e1
        const { error: e2 } = await supabase.from('tv_productos').insert({ storage_path: path, orden: orden++ })
        if (e2) throw e2
      } catch (e: any) { setError('No se pudo subir ' + f.name + ': ' + (e?.message || e)); break }
    }
    setSubiendo(false)
    if (archivoRef.current) archivoRef.current.value = ''
    cargarProductos()
  }
  async function editarProducto(p: Producto, cambios: Partial<Producto>) {
    setProductos(ps => ps.map(x => (x.id === p.id ? { ...x, ...cambios } : x)))
    await supabase.from('tv_productos').update(cambios).eq('id', p.id)
  }
  async function borrarProducto(p: Producto) {
    if (!confirm('¿Borrar esta foto?')) return
    await supabase.storage.from('tv').remove([p.storage_path])
    await supabase.from('tv_productos').delete().eq('id', p.id)
    cargarProductos()
  }

  const ultimo = giros[0]
  const ruletaGirando = girando || (ultimo && ahora - Date.parse(ultimo.creado) < 6000)
  const sinPorc = 100 - premios.filter(p => p.id !== 'sin').reduce((s, p) => s + Number(p.porcentaje), 0)
  const pantallaViva = latido && ahora - Date.parse(latido.t) < 75000
  const conVideo = !!(est?.video_activo && est?.video_id)

  if (!est) return <div className="text-slate-400">Cargando…</div>

  const check = (k: keyof Estado, texto: string) => (
    <label className="flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer">
      <input type="checkbox" className="w-4 h-4 accent-orange-500" checked={k === 'productos' ? !!est[k] : est[k] !== false}
        onChange={e => cambiar({ [k]: e.target.checked } as Partial<Estado>)} />
      {texto}
    </label>
  )

  return (
    <div className="max-w-3xl space-y-4 text-slate-100">
      <div>
        <div className="flex items-center gap-2 mb-1">
          <Tv className="text-orange-400" size={24} />
          <h1 style={{ color: "#fff" }}>Carril TV</h1>
        </div>
        <p className="text-sm text-slate-400">La tele del mostrador. Lo que cambies acá se ve en la tele al instante.</p>
      </div>

      {error && <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-4 py-2.5">{error}</div>}

      {/* ---------- encender ---------- */}
      <div className={tarjeta}>
        <button onClick={encender} disabled={encendiendo || castOk === false}
          className="flex items-center justify-center gap-2 w-full bg-orange-500 hover:bg-orange-600 disabled:opacity-60 text-white font-bold rounded-lg px-4 py-4 text-lg">
          <Power size={22} /> {encendiendo ? 'Un momento…' : 'Encender CARRIL TV'}
        </button>
        <button onClick={apagar} disabled={encendiendo || castOk === false}
          className={`${btnNormal} w-full mt-2 py-3`}>
          <PowerOff size={18} /> Apagar CARRIL TV
        </button>
        {msgTele && <p className="text-sm text-slate-200 mt-3">{msgTele}</p>}
        <p className="text-xs text-slate-400 mt-3">
          Desde Chrome en una PC o un celular Android, conectado al wifi <b>CarrilMotor</b>. Se abre una lista: elegí
          <b> Chrome mostrador</b>. Desde iPhone no se puede encender (sí manejar todo lo demás).
          {castOk === false && <span className="text-red-400"> Este navegador no puede transmitir a la tele.</span>}
        </p>
        <EstadoTele latido={latido} viva={!!pantallaViva} est={est} ahora={ahora} />
        <div className="mt-4 flex items-center gap-3">
          <button onClick={() => cambiar({ mudo: !est.mudo })} title={est.mudo ? 'Activar el sonido' : 'Silenciar'}
            className={`${btn} px-3 ${est.mudo ? 'bg-red-500/20 border-red-500/60 text-red-200' : 'bg-[#1c2d47] border-[#2e4466] text-slate-100 hover:bg-[#24385a]'}`}>
            {est.mudo ? <><VolumeX size={18} /> Silenciada</> : <><Volume2 size={18} /> Silenciar</>}
          </button>
          <span className="text-sm text-slate-300 hidden sm:inline">Volumen de la radio</span>
          <input type="range" min={0} max={100} step={5} value={volumenEdit ?? est.volumen ?? 100}
            className={`flex-1 accent-orange-500 ${est.mudo ? 'opacity-40' : ''}`}
            onChange={e => { cambiarVolumen(+e.target.value); if (est.mudo) cambiar({ mudo: false }) }} />
          <span className="text-sm w-10 text-right">{est.mudo ? '0' : volumenEdit ?? est.volumen ?? 100}%</span>
        </div>
        <p className="text-xs text-slate-500 mt-1">Si al 100% sigue bajo, subí el volumen con el control remoto de la tele. El sonido de los videos de YouTube se maneja solo con el control remoto.</p>
        {(
          <div className="mt-4 pt-4 border-t border-[#24385a]">
            <div className="text-sm font-semibold text-slate-200 mb-2">Volumen de la tele <span className="font-normal text-slate-400">· el general, también baja el video</span></div>
            {conectado && volTele !== null ? (
              <div className="flex items-center gap-3">
                <button onClick={silenciarTele} title={mudoTele ? 'Activar el sonido' : 'Silenciar la tele'}
                  className={`${btn} px-3 ${mudoTele ? 'bg-red-500/20 border-red-500/60 text-red-200' : 'bg-[#1c2d47] border-[#2e4466] text-slate-100 hover:bg-[#24385a]'}`}>
                  {mudoTele ? <><VolumeX size={18} /> Silenciada</> : <><Volume2 size={18} /> Silenciar</>}
                </button>
                <input type="range" min={0} max={100} step={2} value={volTele}
                  className={`flex-1 accent-orange-500 ${mudoTele ? 'opacity-40' : ''}`} onChange={e => volumenTele(+e.target.value)} />
                <span className="text-sm w-10 text-right">{mudoTele ? '0' : volTele}%</span>
              </div>
            ) : (
              <>
                <button onClick={conectarVolumen} disabled={conectandoVol || castOk === false} className={`${btnNormal} w-full`}>
                  <Volume2 size={16} /> {conectandoVol ? 'Conectando…' : 'Manejar el volumen de la tele'}
                </button>
                <p className="text-xs text-slate-500 mt-1">YouTube no hace caso a la barra de la radio. Esto se conecta a la tele (elegí <b>Chrome mostrador</b>) y maneja su volumen real, sin cortar lo que se está viendo. Solo desde Chrome en PC o Android, en el wifi del local.</p>
              </>
            )}
          </div>
        )}
      </div>

      {/* ---------- ruleta ---------- */}
      <div className={tarjeta}>
        <div className={titulo}><Dices size={18} /> Ruleta de premios</div>
        <div className="flex flex-wrap gap-2 mb-3">
          {[{ id: 'aleatorio', texto: 'Aleatorio' }, ...premios].map(o => (
            <label key={o.id} className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-sm cursor-pointer ${
              premio === o.id ? 'border-orange-500 bg-orange-500/15 text-orange-300 font-semibold' : 'border-[#2e4466] text-slate-200'}`}>
              <input type="radio" name="premio" className="accent-orange-500" checked={premio === o.id} onChange={() => setPremio(o.id)} />
              {o.texto}
            </label>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={girar} disabled={!!ruletaGirando} className={`${btnPrincipal} flex-1`}>
            <Dices size={16} /> {ruletaGirando ? 'Girando…' : 'Girar la ruleta'}
          </button>
          <button onClick={() => cambiar({ ruleta_fija: !est.ruleta_fija })} className={`${btnNormal} flex-1 ${est.ruleta_fija ? 'border-orange-500 text-orange-300' : ''}`}>
            {est.ruleta_fija ? 'Ocultar la ruleta' : 'Dejar la ruleta en la tele'}
          </button>
        </div>
        {ultimo && !ruletaGirando && (
          <p className={`mt-3 text-base font-bold ${ultimo.gana ? 'text-orange-400' : 'text-slate-300'}`}>
            {ultimo.gana ? 'GANÓ: ' : 'Sin premio: '}{ultimo.texto}
          </p>
        )}
        {giros.length > 0 && (
          <p className="text-xs text-slate-400 mt-2">Últimos giros: {giros.filter(g => !(ruletaGirando && g.id === ultimo?.id)).map(g =>
            `${new Date(g.creado).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })} ${g.gana ? '★ ' : ''}${g.texto}${g.elegido ? ' (elegido)' : ''}`).join(' · ')}</p>
        )}
        <p className="text-xs text-slate-500 mt-1">Probabilidades en "Aleatorio": {premios.map(p =>
          `${p.texto} ${p.id === 'sin' ? sinPorc : p.porcentaje}%`).join(' · ')}</p>
      </div>

      {/* ---------- productos ---------- */}
      <div className={tarjeta}>
        <div className={titulo}><ImageIcon size={18} /> Fotos de productos</div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {check('productos', 'Mostrar productos')}
          <label className="flex items-center gap-2 text-sm text-slate-200">
            cada
            <select value={est.productos_cada || 3} onChange={e => cambiar({ productos_cada: +e.target.value })}
              className="border border-[#2e4466] bg-[#0b1626] text-white rounded-md px-2 py-1 text-sm">
              {[1, 2, 3, 5, 10, 15].map(n => <option key={n} value={n}>{n}</option>)}
            </select>
            minutos
          </label>
        </div>
        <p className="text-xs text-slate-400 mt-2">
          La pantalla principal sigue siendo la de siempre: cada tantos minutos pasan hasta 4 fotos a pantalla completa
          (8 segundos cada una) y vuelve. Con video o ruleta en pantalla no aparecen. Conviene que sean horizontales.
        </p>
        <button onClick={() => archivoRef.current?.click()} disabled={subiendo}
          className="mt-3 w-full border-2 border-dashed border-[#2e4466] rounded-lg py-3 text-sm text-slate-300 hover:border-slate-400 flex items-center justify-center gap-2">
          <Upload size={16} /> {subiendo ? 'Subiendo y achicando…' : 'Subir fotos (podés elegir varias)'}
        </button>
        <input ref={archivoRef} type="file" accept="image/*" multiple className="hidden"
          onChange={e => e.target.files?.length && subirFotos(e.target.files)} />
        {productos.length > 0 && (
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {productos.map(p => (
              <div key={p.id} className={`border rounded-lg overflow-hidden ${p.activo ? 'border-[#24385a]' : 'border-[#24385a] opacity-50'}`}>
                <div className="aspect-video bg-gray-900">
                  <img src={urlProducto(p.storage_path)} alt="" className="w-full h-full object-contain" />
                </div>
                <div className="p-2 flex items-center gap-1.5">
                  <input defaultValue={p.texto} placeholder="Texto abajo (opcional)" maxLength={80}
                    onBlur={e => e.target.value !== p.texto && editarProducto(p, { texto: e.target.value })}
                    className="flex-1 min-w-0 border border-[#24385a] bg-[#0b1626] text-white placeholder-slate-500 rounded px-2 py-1 text-sm" />
                  <button title={p.activo ? 'Ocultar' : 'Mostrar'} onClick={() => editarProducto(p, { activo: !p.activo })}
                    className="p-1.5 text-slate-400 hover:text-slate-100">{p.activo ? <Eye size={16} /> : <EyeOff size={16} />}</button>
                  <button title="Borrar" onClick={() => borrarProducto(p)} className="p-1.5 text-slate-500 hover:text-red-400"><Trash2 size={16} /></button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ---------- video ---------- */}
      <div className={tarjeta}>
        <div className={titulo}><Video size={18} /> Video en el medio (YouTube)</div>
        <div className="flex gap-2">
          <input value={videoUrl} onChange={e => setVideoUrl(e.target.value)} onKeyDown={e => e.key === 'Enter' && ponerVideo()}
            placeholder="Pegá el link de YouTube (video o vivo)" className="flex-1 min-w-0 border border-[#2e4466] bg-[#0b1626] text-white placeholder-slate-500 rounded-lg px-3 py-2 text-sm" />
          <button onClick={ponerVideo} className={btnPrincipal}>Poner video</button>
        </div>
        <p className="text-xs text-slate-400 mt-2">
          {conVideo
            ? <>En la tele: <a className="text-orange-400 underline" target="_blank" rel="noreferrer" href={`https://youtu.be/${est.video_id}`}>youtu.be/{est.video_id}</a>. Suena el video; la radio vuelve sola al sacarlo. Si se traba, volvé a pegar el link.</>
            : 'Sin video: la pantalla está como siempre. Con video, la info de Carril queda como marco y suena el video.'}
        </p>
        {conVideo && (
          <div className="flex justify-end mt-2">
            <button onClick={() => confirm('¿Sacar el video de la tele?') && cambiar({ video_activo: false })}
              className={`${btn} border-red-500/50 text-red-300 bg-transparent hover:bg-red-500/10`}>Sacar video de la tele</button>
          </div>
        )}
      </div>

      {/* ---------- musica ---------- */}
      <div className={tarjeta}>
        <div className={titulo}><Radio size={18} /> Música</div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => cambiar({ musica: false })} className={`${btnNormal} ${!est.musica ? 'border-orange-500 text-orange-300' : ''}`}>Sin música</button>
          {(est.radios || []).map(r => {
            const elegido = est.musica && est.fuente === 'radio:' + r.id
            return <button key={r.id} onClick={() => cambiar({ musica: true, fuente: 'radio:' + r.id })}
              className={`${btnNormal} ${elegido ? 'border-orange-500 text-orange-300' : ''}`}>{r.nombre}</button>
          })}
        </div>
      </div>

      {/* ---------- mensaje ---------- */}
      <div className={tarjeta}>
        <div className={titulo}><MessageSquare size={18} /> Mensaje en pantalla</div>
        <div className="flex gap-2">
          <input value={mensajeEdit ?? est.mensaje ?? ''} maxLength={200} onChange={e => setMensajeEdit(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && mostrarMensaje()}
            placeholder="Ej: Envíos en el día · Pagá con QR" className="flex-1 min-w-0 border border-[#2e4466] bg-[#0b1626] text-white placeholder-slate-500 rounded-lg px-3 py-2 text-sm" />
          <button onClick={mostrarMensaje} className={btnNormal}>Mostrar</button>
          {est.mensaje && <button onClick={() => { setMensajeEdit(null); cambiar({ mensaje: '' }) }} className={btnNormal}>Borrar</button>}
        </div>
      </div>

      {/* ---------- opciones ---------- */}
      <div className={tarjeta}>
        <div className={titulo}><Settings2 size={18} /> Qué se ve</div>
        <div className="space-y-2.5">
          {check('ver_dolar', 'Dólar oficial y blue debajo del clima (se actualiza cada 30 minutos)')}
          <p className="text-xs text-slate-500 pl-6 -mt-1">
            {externos?.dolar
              ? `Oficial ${pesos(externos.dolar.oficial.compra)} / ${pesos(externos.dolar.oficial.venta)} · Blue ${pesos(externos.dolar.blue.compra)} / ${pesos(externos.dolar.blue.venta)} (actualizado ${externos.dolar.hora})`
              : 'Todavía no se cargó la cotización.'}
          </p>
          {check('wifi_qr', `QR para conectarse al wifi${est.wifi_red ? ' ' + est.wifi_red : ''}`)}
          {check('datos', 'Datos curiosos, récords y noticias de automovilismo (cambian cada 15 segundos)')}
          <p className="text-xs text-slate-500 pl-6 -mt-1">
            {totalDatos ?? '…'} datos curiosos y récords · {externos
              ? (externos.noticias.length ? `${externos.noticias.length} noticias (actualizadas a las ${externos.noticias_hora}, se revisan cada 30 min)` : 'noticias: todavía no se cargaron')
              : 'noticias: cargando…'}
          </p>
        </div>
        <button onClick={() => cambiar({ recarga: (est.recarga || 0) + 1 })} className={`${btnNormal} mt-4`}>
          <RefreshCw size={16} /> Recargar la pantalla de la tele
        </button>
      </div>
    </div>
  )
}
