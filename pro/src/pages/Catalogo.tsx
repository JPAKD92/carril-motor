import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Search, ImageOff } from 'lucide-react'
import { supabase, fotoUrl, money } from '../lib/supabase'
import { useAuth } from '../Auth'

interface Item { id: string; codigo: string; nombre: string; marca: string | null; categoria: string | null; tarifa_24h: number | null; foto_portada: string | null }

export function Catalogo() {
  const { cuenta } = useAuth()
  const [items, setItems] = useState<Item[] | null>(null)
  const [q, setQ] = useState(''); const [disp, setDisp] = useState<Record<string, { estado: string; fecha?: string }>>({})
  useEffect(() => { supabase.rpc('pro_disponibilidades').then(r => setDisp((r.data ?? {}) as Record<string, { estado: string; fecha?: string }>)) }, [])
  useEffect(() => { supabase.from('pro_catalogo').select('*').order('nombre').then(r => setItems((r.data ?? []) as Item[])) }, [])
  const f = (items ?? []).filter(i => (i.nombre + ' ' + i.codigo + ' ' + (i.marca ?? '') + ' ' + (i.categoria ?? '')).toLowerCase().includes(q.toLowerCase()))
  return (
    <div className="p-4 space-y-4">
      <div>
        <h1 className="font-display text-3xl font-bold text-blue leading-tight">Hola, {cuenta?.nombre.split(' ')[0]}</h1>
        <p className="text-gray-500 text-sm">{cuenta?.taller}{cuenta?.categoria ? ` · ${cuenta.categoria}` : ''}</p>
      </div>
      <div className="relative">
        <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscá por motor, marca o código" className="w-full rounded-xl border border-gray-300 bg-white pl-10 pr-4 py-3.5 text-base outline-none focus:border-blue" />
      </div>
      {items === null && <p className="text-center text-gray-400 py-10">Cargando…</p>}
      {items && f.length === 0 && <p className="text-center text-gray-500 py-10">{items.length === 0 ? 'Muy pronto vas a ver acá las herramientas disponibles.' : 'No encontramos nada con esa búsqueda.'}</p>}
      <div className="grid grid-cols-2 gap-3">
        {f.map(i => (
          <Link key={i.id} to={`/herramienta/${i.id}`} className="bg-white rounded-2xl border border-gray-200 overflow-hidden active:scale-[.98] transition-transform">
            <div className="aspect-[4/3] bg-gray-100 grid place-items-center">
              {i.foto_portada ? <img src={fotoUrl(i.foto_portada)} loading="lazy" className="w-full h-full object-cover" alt="" /> : <ImageOff className="text-gray-300" />}
            </div>
            <div className="p-3">
              <div className="font-semibold text-sm leading-snug line-clamp-2 min-h-10">{i.nombre}</div>
              <div className="mt-1 text-blue font-display font-bold text-lg">{i.tarifa_24h != null ? money(i.tarifa_24h) : '—'}<span className="text-xs font-sans font-normal text-gray-500"> / 24 h</span></div>
              {disp[i.id] && <div className={`mt-1 text-xs font-medium ${disp[i.id].estado === 'disponible' ? 'text-green-700' : 'text-amber-700'}`}>{disp[i.id].estado === 'disponible' ? '● Disponible' : disp[i.id].fecha ? `Se libera el ${new Date(disp[i.id].fecha + 'T12:00:00').toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'numeric' })}` : 'No disponible'}</div>}
            </div>
          </Link>
        ))}
      </div>
    </div>
  )
}
