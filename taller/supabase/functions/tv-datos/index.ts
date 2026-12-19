// Carril TV: clima de Bernal, dólar y noticias de automovilismo para la pantalla de la tele.
// Antes lo armaba la PC del mostrador (carril_tv.py); ahora vive acá para no depender de ninguna PC.
// La pantalla lo pide cada 30 minutos; se guarda en memoria 10 minutos para no castigar a las fuentes.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
}

const CLIMA = { lugar: 'Bernal', lat: -34.72, lon: -58.3 }
const CODIGOS_CLIMA: [number[], string, string][] = [
  [[0], 'Despejado', 'sol'], [[1], 'Mayormente despejado', 'sol'],
  [[2], 'Parcialmente nublado', 'solnube'], [[3], 'Nublado', 'nube'],
  [[45, 48], 'Niebla', 'niebla'], [[51, 53, 55, 56, 57], 'Llovizna', 'lluvia'],
  [[61, 63, 66, 80, 81], 'Lluvia', 'lluvia'], [[65, 67, 82], 'Lluvia fuerte', 'lluvia'],
  [[71, 73, 75, 77, 85, 86], 'Nieve', 'nieve'], [[95, 96, 99], 'Tormenta', 'tormenta'],
]

const FUENTES_NOTICIAS: [string, string][] = [
  ['Motorsport.com', 'https://lat.motorsport.com/rss/all/news/'],
  ['La Nación', 'https://www.lanacion.com.ar/arc/outboundfeeds/rss/category/deportes/automovilismo/'],
  ['Olé', 'https://www.ole.com.ar/rss/autos/'],
]
// Solo categorías conocidas (el dueño no quiere zonales ni menores). La primera que coincide gana.
const CATEGORIAS: [string, RegExp[]][] = [
  ['TC2000', [/s[uú]per tc ?2000/, /\btc ?2000\b/]],
  ['Turismo Carretera', [/turismo carretera/, /\bactc\b/, /\btc\b/]],
  ['Turismo Nacional', [/turismo nacional/]],
  ['Top Race', [/top race/]],
  ['MotoGP', [/\bmotogp\b/]],
  ['Dakar', [/\bdakar\b/]],
  ['Rally Mundial', [/\bwrc\b/, /mundial de rally/, /rally argentina/, /rally de argentina/]],
  ['Le Mans / WEC', [/\bwec\b/, /le mans/, /mundial de resistencia/]],
  ['IndyCar', [/indycar/, /indian[aá]polis/, /indy ?500/]],
  ['NASCAR', [/\bnascar\b/]],
  ['Fórmula E', [/f[oó]rmula e\b/]],
  ['Fórmula 1', [/f[oó]rmula 1/, /\bf1\b/, /colapinto/, /verstappen/, /hamilton/, /leclerc/,
    /fernando alonso/, /norris/, /piastri/, /george russell/, /antonelli/, /toto wolff/]],
]
const DESCARTAR = [/tc pista/, /tc mouras/, /pista mouras/, /tc pick ?up/, /\bzonal/, /provincial/, /regional/,
  /f1 academy/, /\bf2\b/, /\bf3\b/, /f[oó]rmula 2/, /f[oó]rmula 3/, /karting/, /\bkart/,
  /f[oó]rmula renault/, /\bfr ?2\.0/, /car cross/, /juniors?\b/, /simulador/, /videojuego/, /\bgame\b/]

function clasificar(titulo: string, cats: string[]): string | null {
  const texto = (titulo + ' ' + cats.join(' ')).toLowerCase()
  if (DESCARTAR.some(p => p.test(texto))) return null
  if (cats.length) {
    const cat = cats.join(' ').toLowerCase()
    for (const [etq, pats] of CATEGORIAS) if (pats.some(p => p.test(cat))) return etq
    if (!cat.includes('automovilismo')) return null
  }
  const t = titulo.toLowerCase()
  for (const [etq, pats] of CATEGORIAS) if (pats.some(p => p.test(t))) return etq
  return null
}

function textoXml(s: string): string {
  s = s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&').replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ').trim()
}
function etiqueta(item: string, tag: string): string[] {
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'g')
  return [...item.matchAll(re)].map(m => textoXml(m[1]))
}

async function leer(url: string, ms = 15000): Promise<Response> {
  const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(ms) })
  if (!r.ok) throw new Error(url + ' ' + r.status)
  return r
}

function horaAR(): string {
  return new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Argentina/Buenos_Aires' })
}

async function clima() {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${CLIMA.lat}&longitude=${CLIMA.lon}` +
    '&current=temperature_2m,apparent_temperature,weather_code,is_day' +
    '&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
    '&timezone=America%2FArgentina%2FBuenos_Aires&forecast_days=1'
  const d = await (await leer(url)).json()
  const cod = d.current.weather_code
  let [desc, icono] = ['', 'nube']
  for (const [cods, t, i] of CODIGOS_CLIMA) if (cods.includes(cod)) { desc = t; icono = i; break }
  if ((icono === 'sol' || icono === 'solnube') && !d.current.is_day) icono = icono === 'sol' ? 'luna' : 'lunanube'
  return {
    lugar: CLIMA.lugar, temp: Math.round(d.current.temperature_2m), sensacion: Math.round(d.current.apparent_temperature),
    desc, icono, max: Math.round(d.daily.temperature_2m_max[0]), min: Math.round(d.daily.temperature_2m_min[0]),
    lluvia: d.daily.precipitation_probability_max[0], hora: horaAR(),
  }
}

async function dolar() {
  try {
    const casas: Record<string, { compra: number; venta: number }> = {}
    for (const c of await (await leer('https://dolarapi.com/v1/dolares')).json()) casas[c.casa] = c
    return { oficial: { compra: casas.oficial.compra, venta: casas.oficial.venta },
      blue: { compra: casas.blue.compra, venta: casas.blue.venta }, hora: horaAR() }
  } catch {
    const b = await (await leer('https://api.bluelytics.com.ar/v2/latest')).json()
    return { oficial: { compra: b.oficial.value_buy, venta: b.oficial.value_sell },
      blue: { compra: b.blue.value_buy, venta: b.blue.value_sell }, hora: horaAR() }
  }
}

async function noticias() {
  const juntas: { texto: string; categoria: string; fuente: string; t: number }[] = []
  const vistos = new Set<string>()
  await Promise.all(FUENTES_NOTICIAS.map(async ([fuente, url]) => {
    try {
      const xml = await (await leer(url, 20000)).text()
      for (const m of xml.matchAll(/<item\b[\s\S]*?<\/item>/g)) {
        const item = m[0]
        const titulo = etiqueta(item, 'title')[0] || ''
        if (!titulo) continue
        const cat = clasificar(titulo, etiqueta(item, 'category'))
        const clave = titulo.toLowerCase().slice(0, 60)
        if (!cat || vistos.has(clave)) continue
        const fecha = Date.parse(etiqueta(item, 'pubDate')[0] || '')
        const t = isNaN(fecha) ? Date.now() : fecha
        if (Date.now() - t > 3 * 86400000) continue  // solo de los últimos 3 días
        vistos.add(clave)
        juntas.push({ texto: titulo, categoria: cat, fuente, t })
      }
    } catch (e) { console.log('noticias: falló', fuente, String(e)) }
  }))
  juntas.sort((a, b) => b.t - a.t)
  return juntas.slice(0, 20)
}

let cache: { t: number; datos: Record<string, unknown> } | null = null

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (!cache || Date.now() - cache.t > 10 * 60000) {
    const [c, d, n] = await Promise.allSettled([clima(), dolar(), noticias()])
    const viejo = cache?.datos || {}
    cache = {
      t: Date.now(),
      datos: {
        clima: c.status === 'fulfilled' ? c.value : viejo.clima ?? null,
        dolar: d.status === 'fulfilled' ? d.value : viejo.dolar ?? null,
        noticias: n.status === 'fulfilled' && n.value.length ? n.value : viejo.noticias ?? [],
        noticias_hora: horaAR(),
      },
    }
  }
  return new Response(JSON.stringify(cache.datos), { headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' } })
})
