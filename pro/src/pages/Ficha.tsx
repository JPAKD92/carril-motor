import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ChevronLeft, X, ZoomIn, ShoppingBag, Check, Clock, Tag, Car, Package, Wrench, FileText } from 'lucide-react'
import { supabase, fotoUrl, money } from '../lib/supabase'
import { Reservar } from './Reservar'
import { SinFoto } from '../SinFoto'
import { Casilleros, ProgresoTexto } from '../Casilleros'

interface Item { id: string; codigo: string; nombre: string; marca: string | null; descripcion: string | null; tarifa_24h: number | null; precio_venta: number | null; guia_texto: string | null; guia_url: string | null }
const WHATSAPP = '5491123364253'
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
  const [visor, setVisor] = useState(false); const [zoom, setZoom] = useState(false)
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
  const libre = disp?.estado === 'disponible'
  const fechaLib = disp?.fecha ? new Date(disp.fecha + 'T12:00:00').toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' }) : ''
  return (
    <div className="pb-24">
      <Link to="/alquiler" className="inline-flex items-center gap-1 text-gray-500 text-sm font-medium px-4 py-3"><ChevronLeft size={18} />Alquiler</Link>
      <div className="px-4">
        <div className="relative rounded-3xl overflow-hidden bg-[#fff] aspect-[4/3] grid place-items-center shadow-lg">
          {fotos[ix] ? <button onClick={() => { setZoom(false); setVisor(true) }} className="w-full h-full" aria-label="Ampliar foto"><img src={fotoUrl(fotos[ix].path)} className="w-full h-full object-contain" alt={it.nombre} />
            <span className="absolute bottom-2 right-2 rounded-full bg-[#0c2550] text-white text-[11px] px-2.5 py-1 flex items-center gap-1 opacity-90"><ZoomIn size={13} />Ampliar</span></button> : <SinFoto />}
        </div>
        {fotos.length > 1 && <div className="flex gap-2 pt-3 overflow-x-auto">{fotos.map((f, i) => <button key={f.id} onClick={() => setIx(i)} className={`shrink-0 w-14 h-14 rounded-xl overflow-hidden border-2 bg-[#fff] ${i === ix ? 'border-orange' : 'border-transparent opacity-70'}`}><img src={fotoUrl(f.path)} className="w-full h-full object-cover" alt="" /></button>)}</div>}
      </div>
      {prog && prog.requeridos > 0 && <div className="px-4 pt-4">
        <div className="card-pro rounded-3xl p-4 space-y-3">
          <Casilleros hechos={prog.completados} total={prog.requeridos} />
          <ProgresoTexto hechos={prog.completados} total={prog.requeridos} />
          <Link to="/beneficios" className="block text-center text-xs text-gray-500">Alquilá y equipate · <span className="underline">cómo funciona</span></Link>
        </div>
      </div>}
      <div className="p-4 space-y-4">
        <div>
          {disp && <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold mb-2 ${libre ? 'bg-green-50 text-green-700' : 'bg-amber-50 text-amber-800'}`}><span className="w-1.5 h-1.5 rounded-full bg-current" />{libre ? 'Disponible hoy' : disp.estado === 'proxima' ? `Se libera el ${fechaLib}` : 'No disponible'}</span>}
          <h1 className="font-display text-3xl font-bold text-blue leading-none">{it.nombre}</h1>
          {it.marca && <div className="text-sm text-gray-500 mt-1">{it.marca}</div>}
        </div>

        <div className="card-pro rounded-2xl p-4">
          <div className="flex items-baseline gap-2"><span className="font-display font-bold text-4xl text-orange leading-none">{it.tarifa_24h != null ? money(it.tarifa_24h) : '—'}</span><span className="text-gray-600">por día</span></div>
          <ul className="mt-3 space-y-1.5 text-sm text-gray-700">
            <li className="flex gap-2"><Check size={16} className="text-green-600 shrink-0 mt-0.5" />Domingos y feriados no se cobran</li>
            <li className="flex gap-2"><Clock size={16} className="text-gray-400 shrink-0 mt-0.5" />Cada día son 24 h desde que la retirás. Si te pasás, se cobra otro día.</li>
          </ul>
        </div>

        {promos.map(p => <div key={p.id} className="rounded-2xl border border-orange/40 bg-orange/5 p-4 text-sm"><div className="font-semibold text-orange-dark flex items-center gap-1.5"><Tag size={15} />{p.nombre}</div>
          <div className="text-gray-700 mt-1">{p.tipo === 'gratis' ? 'Alquiler gratis' : p.tipo === 'pct' ? `${p.valor}% de descuento` : p.tipo === 'fijo' ? `${money(p.valor ?? 0)} de descuento` : `${p.valor} día(s) gratis`}{p.condicion_texto ? ` ${p.condicion_texto}` : ''}.{p.hasta ? ` Hasta el ${new Date(p.hasta + 'T12:00:00').toLocaleDateString('es-AR')}.` : ''}</div>
          <div className="text-xs text-gray-500 mt-1">Si no comprás, la alquilás igual al precio normal.</div></div>)}

        {(it.descripcion || apps.length > 0 || comps.length > 0) && <div className="card-pro rounded-2xl divide-y divide-gray-200">
          {it.descripcion && <div className="p-4"><p className="text-gray-700 text-[15px] leading-relaxed whitespace-pre-line">{it.descripcion}</p></div>}
          {apps.length > 0 && <div className="p-4"><h2 className="text-xs font-semibold tracking-wider text-gray-400 uppercase mb-2 flex items-center gap-1.5"><Car size={14} />Sirve para</h2>
            <div className="flex flex-wrap gap-2">{apps.map(a => <span key={a.id} className="text-sm bg-gray-100 rounded-full px-3 py-1.5">{[a.marca_vehiculo, a.modelo_vehiculo, a.motor, a.anios].filter(Boolean).join(' · ')}</span>)}</div></div>}
          {comps.length > 0 && <div className="p-4"><h2 className="text-xs font-semibold tracking-wider text-gray-400 uppercase mb-2 flex items-center gap-1.5"><Package size={14} />Qué trae</h2>
            <ul className="space-y-1.5">{comps.map(c => <li key={c.id} className="text-sm text-gray-700 flex gap-2"><span className="text-orange font-semibold w-7 shrink-0">{c.cantidad}×</span>{c.nombre}</li>)}</ul></div>}
        </div>}

        {(it.guia_texto || it.guia_url) && <div className="card-pro rounded-2xl p-4">
          <h2 className="text-xs font-semibold tracking-wider text-gray-400 uppercase mb-2 flex items-center gap-1.5"><Wrench size={14} />Cómo se hace la puesta a punto</h2>
          {it.guia_texto && <p className="text-gray-700 text-[15px] leading-relaxed whitespace-pre-line">{it.guia_texto}</p>}
          {it.guia_url && <a href={it.guia_url} target="_blank" rel="noreferrer" className={`flex items-center justify-center gap-2 rounded-xl border border-blue text-blue font-semibold py-3 ${it.guia_texto ? 'mt-3' : ''}`}><FileText size={18} />Ver el instructivo</a>}
          <p className="text-xs text-gray-500 mt-3">Es una guía. Ante la duda, seguí el manual del fabricante del vehículo.</p>
        </div>}

        {disp && !libre && <div className="rounded-2xl bg-amber-50 text-amber-800 p-4 text-sm">{disp.estado === 'proxima' ? `Ahora están todas alquiladas o reservadas. Podés reservarla desde el ${fechaLib}.` : 'Todavía no la tenemos para alquilar. Tocá “Avisame cuando haya” y te escribimos apenas esté.'}
          {disp.estado === 'proxima' && <button disabled={espera} onClick={async () => { await supabase.rpc('pro_unirse_lista_espera', { p_modelo: id }); setEspera(true) }} className="mt-3 w-full rounded-xl border border-blue text-blue py-3 font-semibold disabled:opacity-60">{espera ? 'Te vamos a avisar' : 'Avisame cuando haya'}</button>}</div>}
        {it.precio_venta != null && <a href={`https://wa.me/${WHATSAPP}?text=${encodeURIComponent(`Hola! Quiero consultar por la compra de: ${it.nombre} (código ${it.codigo}).`)}`} target="_blank" rel="noreferrer"
          className="flex items-center gap-3 rounded-2xl border border-gray-200 px-4 py-3">
          <ShoppingBag size={20} className="text-gray-400 shrink-0" />
          <div className="flex-1 leading-tight"><div className="text-sm text-gray-600">¿Preferís comprarla?</div><div className="font-semibold">{money(it.precio_venta)}</div></div>
          <span className="text-sm text-blue underline">Consultar</span>
        </a>}
        <div className="text-xs text-gray-400 text-center">Código {it.codigo}</div>
      </div>

      <div className="barra fixed inset-x-0 z-10 border-t" style={{ bottom: 'calc(3.55rem + env(safe-area-inset-bottom))' }}>
        <div className="max-w-2xl mx-auto flex items-center gap-3 px-4 py-2.5">
          <div className="leading-tight"><div className="font-display font-bold text-xl text-orange">{it.tarifa_24h != null ? money(it.tarifa_24h) : '—'}</div><div className="text-[11px] text-gray-500">por día</div></div>
          {disp?.estado === 'no_disponible'
            ? <button disabled={espera} onClick={async () => { await supabase.rpc('pro_unirse_lista_espera', { p_modelo: id }); setEspera(true) }} className="flex-1 rounded-xl bg-blue text-white py-3.5 text-base font-semibold disabled:opacity-60">{espera ? 'Te vamos a avisar' : 'Avisame cuando haya'}</button>
            : <button onClick={() => setAbrir(true)} className="flex-1 rounded-xl bg-orange text-white py-3.5 text-base font-semibold active:bg-orange-dark">{disp?.estado === 'proxima' ? 'Reservar para cuando se libere' : 'Reservar'}</button>}
        </div>
      </div>
      {visor && fotos[ix] && <div className="fixed inset-0 z-50 bg-[#020814] flex flex-col">
        <div className="flex items-center justify-between px-4 py-3 pt-safe text-white text-sm"><span className="opacity-70">{zoom ? 'Arrastrá para moverte · tocá para alejar' : 'Tocá la foto para acercar'}</span><button onClick={() => setVisor(false)} aria-label="Cerrar" className="p-2 -mr-2"><X size={26} /></button></div>
        <div className="flex-1 overflow-auto grid" style={{ touchAction: 'pan-x pan-y pinch-zoom' }}>
          <img src={fotoUrl(fotos[ix].path)} onClick={() => setZoom(z => !z)} alt={it.nombre} className="m-auto bg-[#fff]" style={zoom ? { width: '260%', maxWidth: 'none' } : { width: '100%', maxHeight: '100%', objectFit: 'contain' }} />
        </div>
        {fotos.length > 1 && <div className="flex gap-2 p-3 pb-safe overflow-x-auto justify-center">{fotos.map((f, i) => <button key={f.id} onClick={() => { setIx(i); setZoom(false) }} className={`shrink-0 w-14 h-14 rounded-xl overflow-hidden border-2 bg-[#fff] ${i === ix ? 'border-orange' : 'border-transparent opacity-60'}`}><img src={fotoUrl(f.path)} className="w-full h-full object-cover" alt="" /></button>)}</div>}
      </div>}
      {abrir && <Reservar modeloId={it.id} nombre={it.nombre} foto={fotos[0] ? fotoUrl(fotos[0].path) : undefined} proxima={disp?.estado === 'proxima' ? disp.fecha : undefined} onClose={() => setAbrir(false)} onDone={cargarDisp} />}
    </div>
  )
}
