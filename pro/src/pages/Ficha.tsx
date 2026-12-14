import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ChevronLeft, ImageOff } from 'lucide-react'
import { supabase, fotoUrl, money } from '../lib/supabase'
import { Reservar } from './Reservar'
import { Casilleros, ProgresoTexto } from '../Casilleros'

interface Item { id: string; codigo: string; nombre: string; marca: string | null; descripcion: string | null; tarifa_24h: number | null }
interface Foto { id: string; path: string; portada: boolean }
interface App { id: string; marca_vehiculo: string | null; modelo_vehiculo: string | null; motor: string | null; anios: string | null }
interface PromoV { id: string; nombre: string; condicion_texto: string | null; tipo: string; valor: number | null; hasta: string | null }
interface Comp { id: string; nombre: string; cantidad: number }

export function Ficha() {
  const { id } = useParams()
  const [it, setIt] = useState<Item | null | undefined>(undefined)
  const [fotos, setFotos] = useState<Foto[]>([]); const [apps, setApps] = useState<App[]>([]); const [comps, setComps] = useState<Comp[]>([])
  const [ix, setIx] = useState(0); const [promos, setPromos] = useState<PromoV[]>([])
  const [disp, setDisp] = useState<{ estado: string; fecha?: string } | null>(null)
  const [prog, setProg] = useState<{ completados: number; requeridos: number; importe_adicional: number } | null>(null)
  const [abrir, setAbrir] = useState(false); const [espera, setEspera] = useState(false)
  const cargarDisp = () => id && supabase.rpc('pro_estado_disponibilidad', { p_modelo: id }).then(r => setDisp(r.data as { estado: string; fecha?: string }))
  useEffect(() => {
    if (!id) return
    cargarDisp()
    supabase.from('pro_mi_progreso').select('completados,requeridos,importe_adicional').eq('modelo_id', id).eq('modalidad', 'contador').maybeSingle().then(r => setProg(r.data as never))
    supabase.from('pro_promociones_vigentes').select('*').eq('modelo_id', id).then(r => setPromos((r.data ?? []) as PromoV[]))
    supabase.from('pro_catalogo').select('*').eq('id', id).maybeSingle().then(r => setIt((r.data as Item) ?? null))
    supabase.from('pro_modelo_fotos').select('id,path,portada').eq('modelo_id', id).order('portada', { ascending: false }).order('orden').then(r => setFotos((r.data ?? []) as Foto[]))
    supabase.from('pro_modelo_aplicaciones').select('*').eq('modelo_id', id).then(r => setApps((r.data ?? []) as App[]))
    supabase.from('pro_catalogo_componentes').select('id,nombre,cantidad').eq('modelo_id', id).order('orden').then(r => setComps((r.data ?? []) as Comp[]))
  }, [id])
  if (it === undefined) return <p className="p-8 text-center text-gray-400">Cargando…</p>
  if (it === null) return <p className="p-8 text-center text-gray-500">Esta herramienta ya no está disponible.</p>
  return (
    <div>
      <Link to="/" className="inline-flex items-center gap-1 text-blue font-medium px-4 py-3"><ChevronLeft size={20} />Herramientas</Link>
      <div className="aspect-[4/3] bg-gray-100 grid place-items-center">
        {fotos[ix] ? <img src={fotoUrl(fotos[ix].path)} className="w-full h-full object-cover" alt={it.nombre} /> : <ImageOff className="text-gray-300" size={40} />}
      </div>
      {fotos.length > 1 && <div className="flex gap-2 p-3 overflow-x-auto">{fotos.map((f, i) => <button key={f.id} onClick={() => setIx(i)} className={`shrink-0 w-16 h-16 rounded-lg overflow-hidden border-2 ${i === ix ? 'border-orange' : 'border-transparent'}`}><img src={fotoUrl(f.path)} className="w-full h-full object-cover" alt="" /></button>)}</div>}
      <div className="p-4 space-y-5">
        <div>
          <div className="text-xs text-gray-500">{it.codigo}{it.marca ? ` · ${it.marca}` : ''}</div>
          <h1 className="font-display text-2xl font-bold text-blue leading-tight">{it.nombre}</h1>
          <div className="mt-2 font-display font-bold text-3xl text-orange">{it.tarifa_24h != null ? money(it.tarifa_24h) : '—'}<span className="text-sm font-sans font-normal text-gray-500"> cada 24 h · domingos y feriados no se cobran</span></div>
          <p className="text-xs text-gray-500 mt-1">Si te pasás del horario de devolución se cobra otro día completo (24 h → 48 h → 72 h…).</p>
        </div>
        {prog && prog.requeridos > 0 && <div className="card-pro rounded-2xl p-4 space-y-3">
          <div className="text-xs font-semibold tracking-wider text-gray-400 uppercase text-center">Alquilá y equipate</div>
          <Casilleros hechos={prog.completados} total={prog.requeridos} />
          <ProgresoTexto hechos={prog.completados} total={prog.requeridos} />
          <Link to="/beneficios" className="block text-center text-xs text-gray-500 underline">Cómo funciona</Link>
        </div>}
        {promos.map(p => <div key={p.id} className="rounded-xl border border-orange/40 bg-orange/5 p-3 text-sm"><div className="font-semibold text-orange-dark">{p.nombre}</div>
          <div className="text-gray-700">{p.tipo === 'gratis' ? 'Alquiler gratis' : p.tipo === 'pct' ? `${p.valor}% de descuento` : p.tipo === 'fijo' ? `${money(p.valor ?? 0)} de descuento` : `${p.valor} día(s) gratis`}{p.condicion_texto ? ` ${p.condicion_texto}` : ''}.{p.hasta ? ` Hasta el ${new Date(p.hasta + 'T12:00:00').toLocaleDateString('es-AR')}.` : ''}</div>
          <div className="text-xs text-gray-500 mt-1">También podés alquilarla sin comprar: se cobra la tarifa normal.</div></div>)}
        {it.descripcion && <p className="text-gray-700 whitespace-pre-line">{it.descripcion}</p>}
        {apps.length > 0 && <section><h2 className="font-semibold mb-2">Aplicaciones</h2><ul className="space-y-1">{apps.map(a => <li key={a.id} className="text-sm bg-white border border-gray-200 rounded-lg px-3 py-2">{[a.marca_vehiculo, a.modelo_vehiculo, a.motor, a.anios].filter(Boolean).join(' · ')}</li>)}</ul></section>}
        {comps.length > 0 && <section><h2 className="font-semibold mb-2">Qué incluye</h2><ul className="space-y-1">{comps.map(c => <li key={c.id} className="text-sm text-gray-700">{c.cantidad}× {c.nombre}</li>)}</ul></section>}
        {disp && <Disp d={disp} />}
        <button onClick={() => setAbrir(true)} className="w-full rounded-xl bg-orange text-white py-4 text-base font-semibold active:bg-orange-dark">{disp?.estado === 'proxima' ? 'Reservar para cuando se libere' : 'Reservar'}</button>
        {disp && (disp.estado === 'no_disponible' || disp.estado === 'proxima') && (
          <button disabled={espera} onClick={async () => { await supabase.rpc('pro_unirse_lista_espera', { p_modelo: id }); setEspera(true) }} className="w-full rounded-xl border border-blue text-blue py-3.5 font-semibold disabled:opacity-60">{espera ? 'Te vamos a avisar' : 'Avisame cuando haya'}</button>)}
      </div>
      {abrir && <Reservar modeloId={it.id} nombre={it.nombre} foto={fotos[0] ? fotoUrl(fotos[0].path) : undefined} proxima={disp?.estado === 'proxima' ? disp.fecha : undefined} onClose={() => setAbrir(false)} onDone={cargarDisp} />}
    </div>
  )
}

function Disp({ d }: { d: { estado: string; fecha?: string } }) {
  const f = d.fecha ? new Date(d.fecha + 'T12:00:00').toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' }) : ''
  const t = d.estado === 'disponible' ? ['bg-green-50 text-green-800', 'Disponible', 'Podés reservarla y retirarla hoy mismo.']
    : d.estado === 'proxima' ? ['bg-amber-50 text-amber-800', `No disponible · se libera el ${f}`, 'Ahora están todas alquiladas o reservadas. Podés reservarla desde ese día.']
    : ['bg-gray-100 text-gray-700', 'No disponible', 'No tiene fecha de liberación cercana. Tocá “Avisame cuando haya”.']
  return <div className={`rounded-xl px-4 py-3 ${t[0]}`}><div className="font-semibold">{t[1]}</div><div className="text-sm opacity-90">{t[2]}</div></div>
}
