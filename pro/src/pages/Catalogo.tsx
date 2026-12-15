import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Search } from 'lucide-react'
import { SinFoto } from '../SinFoto'
import { supabase, fotoUrl, money } from '../lib/supabase'
import { useAuth } from '../Auth'
import { Casilleros } from '../Casilleros'
import { RemeraCard, usePremio } from '../Remera'

interface Item { id: string; codigo: string; nombre: string; marca: string | null; categoria: string | null; tarifa_24h: number | null; foto_portada: string | null }

export function Catalogo() {
  const { cuenta } = useAuth()
  const { premio, setPremio } = usePremio()
  const verRemera = !!premio && (premio.activo || !!premio.estado)
  const [items, setItems] = useState<Item[] | null>(null)
  const [q, setQ] = useState(''); const [disp, setDisp] = useState<Record<string, { estado: string; fecha?: string }>>({})
  const [prog, setProg] = useState<Record<string, { completados: number; requeridos: number }>>({})
  useEffect(() => { supabase.from('pro_mi_progreso').select('modelo_id,completados,requeridos').eq('modalidad', 'contador').then(r => setProg(Object.fromEntries(((r.data ?? []) as { modelo_id: string; completados: number; requeridos: number }[]).filter(x => x.requeridos > 0).map(x => [x.modelo_id, x])))) }, [])
  useEffect(() => { supabase.rpc('pro_disponibilidades').then(r => setDisp((r.data ?? {}) as Record<string, { estado: string; fecha?: string }>)) }, [])
  useEffect(() => { supabase.from('pro_catalogo').select('*').order('nombre').then(r => setItems((r.data ?? []) as Item[])) }, [])
  const f = (items ?? []).filter(i => (i.nombre + ' ' + i.codigo + ' ' + (i.marca ?? '') + ' ' + (i.categoria ?? '')).toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => Number(disp[b.id]?.estado === 'disponible') - Number(disp[a.id]?.estado === 'disponible') || Number(disp[b.id]?.estado === 'proxima') - Number(disp[a.id]?.estado === 'proxima'))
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
      {items && f.length === 0 && !(verRemera && !q) && <p className="text-center text-gray-500 py-10">{items.length === 0 ? 'Muy pronto vas a ver acá las herramientas disponibles.' : 'No encontramos nada con esa búsqueda.'}</p>}
      <div className="grid grid-cols-2 gap-3">
        {verRemera && !q && !premio!.estado && <RemeraCard premio={premio!} onChange={setPremio} />}
        {f.map(i => (
          <Link key={i.id} to={`/herramienta/${i.id}`} className="card-pro rounded-2xl overflow-hidden active:scale-[.98] transition-transform">
            <div className="relative aspect-[4/3] bg-gray-100 grid place-items-center overflow-hidden">
              {i.foto_portada ? <img src={fotoUrl(i.foto_portada)} loading="lazy" className="absolute inset-0 w-full h-full object-cover" alt="" /> : <SinFoto chico />}
            </div>
            <div className="p-3">
              <div className="font-semibold text-sm leading-snug line-clamp-2 min-h-10">{i.nombre}</div>
              <div className="mt-1 text-orange font-display font-bold text-xl">{i.tarifa_24h != null ? money(i.tarifa_24h) : '—'}<span className="text-xs font-sans font-normal text-gray-500"> / 24 h</span></div>
              {disp[i.id] && <div className={`mt-1 text-xs font-medium ${disp[i.id].estado === 'disponible' ? 'text-green-700' : 'text-amber-700'}`}>{disp[i.id].estado === 'disponible' ? '● Disponible' : disp[i.id].fecha ? `Se libera el ${new Date(disp[i.id].fecha + 'T12:00:00').toLocaleDateString('es-AR', { weekday: 'short' })} ${Number(disp[i.id].fecha!.slice(8, 10))}/${Number(disp[i.id].fecha!.slice(5, 7))}` : 'No disponible'}</div>}
              {prog[i.id] && <div className="mt-2 pt-2 border-t border-gray-200"><Casilleros mini hechos={prog[i.id].completados} total={prog[i.id].requeridos} /><div className="text-[11px] text-gray-500 mt-1">{Math.min(prog[i.id].completados, prog[i.id].requeridos)} de {prog[i.id].requeridos} para que sea tuya</div></div>}
            </div>
          </Link>
        ))}
        {verRemera && !q && !!premio!.estado && <RemeraCard premio={premio!} onChange={setPremio} />}
      </div>
    </div>
  )
}
