import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Search, ChevronLeft, X } from 'lucide-react'
import { supabase, fotoUrl, money } from '../lib/supabase'
import { SinFoto } from '../SinFoto'

interface Prod { id: string; codigo: string; nombre: string; marca: string | null; categoria: string | null; descripcion: string | null; precio: number | null; foto: string | null; con_stock: boolean }
const WHATSAPP = '5491123364253'

/** Herramientas que se venden. El cliente ve el precio y consulta por WhatsApp. */
export function Venta() {
  const [items, setItems] = useState<Prod[] | null>(null)
  const [q, setQ] = useState(''); const [rubro, setRubro] = useState(''); const [ver, setVer] = useState<Prod | null>(null)
  useEffect(() => { supabase.from('pro_venta_catalogo').select('*').order('nombre').then(r => setItems((r.data ?? []) as Prod[])) }, [])
  const rubros = [...new Set((items ?? []).map(i => i.categoria).filter(Boolean) as string[])].sort()
  const f = (items ?? []).filter(i => (!rubro || i.categoria === rubro) && (i.nombre + ' ' + i.codigo + ' ' + (i.marca ?? '') + ' ' + (i.categoria ?? '')).toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => Number(b.con_stock) - Number(a.con_stock))
  return (
    <div className="pb-4">
      <Link to="/" className="inline-flex items-center gap-1 text-gray-500 text-sm font-medium px-4 py-3"><ChevronLeft size={18} />Inicio</Link>
      <div className="px-4 space-y-4">
        <h1 className="font-display text-3xl font-bold text-blue leading-tight">Venta de herramientas</h1>
        {items && items.length > 0 && <div className="relative">
          <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscá por nombre, marca o código" className="w-full rounded-xl border border-gray-300 bg-white pl-10 pr-4 py-3.5 text-base outline-none focus:border-blue" />
        </div>}
        {rubros.length > 1 && <div className="flex gap-2 overflow-x-auto -mx-4 px-4 pb-1">
          {['', ...rubros].map(r => <button key={r} onClick={() => setRubro(r)} className={`shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium border ${rubro === r ? 'bg-orange text-white border-orange' : 'border-gray-300 text-gray-600'}`}>{r || 'Todas'}</button>)}
        </div>}
        {items === null && <p className="text-center text-gray-400 py-10">Cargando…</p>}
        {items && f.length === 0 && <p className="text-center text-gray-500 py-10">{items.length === 0 ? 'Muy pronto vas a ver acá las herramientas que podés comprar.' : 'No encontramos nada con esa búsqueda.'}</p>}
        <div className="grid grid-cols-2 gap-3">
          {f.map(i => (
            <button key={i.id} onClick={() => setVer(i)} className="card-pro rounded-2xl overflow-hidden text-left active:scale-[.98] transition-transform">
              <div className="relative aspect-[4/3] bg-gray-100 grid place-items-center overflow-hidden">
                {i.foto ? <img src={fotoUrl(i.foto)} loading="lazy" className="absolute inset-0 w-full h-full object-cover" alt="" /> : <SinFoto chico />}
              </div>
              <div className="p-3">
                <div className="font-semibold text-sm leading-snug line-clamp-2 min-h-10">{i.nombre}</div>
                <div className="mt-1 text-orange font-display font-bold text-xl">{i.precio != null ? money(i.precio) : <span className="text-base">Consultar</span>}</div>
                <div className={`mt-1 text-xs font-medium ${i.con_stock ? 'text-green-700' : 'text-amber-700'}`}>{i.con_stock ? '● Con stock' : 'A pedido'}</div>
              </div>
            </button>
          ))}
        </div>
      </div>
      {ver && <Detalle p={ver} onClose={() => setVer(null)} />}
    </div>
  )
}

function Detalle({ p, onClose }: { p: Prod; onClose: () => void }) {
  const texto = `Hola! Quiero comprar: ${p.nombre} (código ${p.codigo}).`
  return (
    <div className="fixed inset-0 z-40 bg-black/50 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div className="bg-white w-full max-w-lg rounded-t-3xl sm:rounded-3xl p-5 pb-safe max-h-[92dvh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="flex items-start mb-3"><div className="flex-1 text-xs font-semibold tracking-wider text-gray-400 uppercase">{[p.marca, p.categoria].filter(Boolean).join(' · ') || 'En venta'}</div><button onClick={onClose} aria-label="Cerrar" className="p-1 -mt-1"><X size={22} /></button></div>
        {p.foto && <div className="rounded-2xl overflow-hidden bg-[#fff] mb-4"><img src={fotoUrl(p.foto)} alt={p.nombre} className="w-full max-h-72 object-contain" /></div>}
        <h2 className="font-display text-2xl font-bold text-blue leading-tight">{p.nombre}</h2>
        <div className="text-xs text-gray-500 mt-1">Código {p.codigo} · {p.con_stock ? 'Con stock' : 'A pedido'}</div>
        <div className="mt-3 text-orange font-display font-bold text-3xl">{p.precio != null ? money(p.precio) : 'Consultar precio'}</div>
        {p.descripcion && <p className="text-gray-700 text-[15px] leading-relaxed whitespace-pre-line mt-3">{p.descripcion}</p>}
        <a href={`https://wa.me/${WHATSAPP}?text=${encodeURIComponent(texto)}`} target="_blank" rel="noreferrer" className="mt-5 block w-full rounded-xl bg-orange text-white text-center py-4 text-base font-semibold">La quiero · consultar por WhatsApp</a>
        <p className="text-xs text-gray-500 text-center mt-2">Te respondemos con disponibilidad y forma de pago.</p>
      </div>
    </div>
  )
}
