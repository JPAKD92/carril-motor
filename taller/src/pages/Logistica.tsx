import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import {
  Plus, Trash2, Pencil, MapPin, Truck, PackageCheck, ChevronUp, ChevronDown, ChevronRight,
} from 'lucide-react'

type Estado = 'pendiente' | 'en_camino' | 'entregado'
type Tipo = 'entrega' | 'retiro' | 'otro'

interface Item {
  id: string
  destino: string
  tipo: Tipo
  fecha: string | null
  estado: Estado
  observaciones: string | null
  created_at: string
  created_by_name: string | null
  entregado_at: string | null
}

const ESTADOS: { key: Estado; label: string; head: string; dot: string; stripe: string }[] = [
  { key: 'pendiente', label: 'Pendientes', head: 'bg-amber-50 text-amber-800 border-amber-200', dot: 'bg-amber-400', stripe: 'bg-amber-400' },
  { key: 'en_camino', label: 'En camino', head: 'bg-blue-50 text-blue-800 border-blue-200', dot: 'bg-blue-500', stripe: 'bg-blue-500' },
  { key: 'entregado', label: 'Entregados', head: 'bg-green-50 text-green-800 border-green-200', dot: 'bg-green-500', stripe: 'bg-green-500' },
]

const TIPOS: Record<Tipo, { label: string; icon: typeof Truck; chip: string }> = {
  entrega: { label: 'Entrega a cliente', icon: MapPin, chip: 'bg-slate-100 text-slate-700' },
  retiro: { label: 'Retiro de proveedor', icon: Truck, chip: 'bg-indigo-100 text-indigo-700' },
  otro: { label: 'Otro movimiento', icon: PackageCheck, chip: 'bg-gray-100 text-gray-600' },
}

// Fecha 'YYYY-MM-DD' -> Date local (sin corrimiento de zona horaria)
function parseFecha(f: string) {
  const [y, m, d] = f.split('-').map(Number)
  return new Date(y, m - 1, d)
}

function fmtFecha(f: string | null) {
  if (!f) return null
  const d = parseFecha(f)
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0)
  const diff = Math.round((d.getTime() - hoy.getTime()) / 86400000)
  const base = d.toLocaleDateString('es-AR', { weekday: 'short', day: '2-digit', month: '2-digit' })
  if (diff === 0) return { txt: `Hoy · ${base}`, tone: 'text-red-600 font-semibold' }
  if (diff === 1) return { txt: `Mañana · ${base}`, tone: 'text-orange-600 font-medium' }
  if (diff < 0) return { txt: `${base} · hace ${-diff} d`, tone: 'text-red-600 font-medium' }
  if (diff <= 3) return { txt: base, tone: 'text-gray-700' }
  return { txt: base, tone: 'text-gray-500' }
}

const hoyISO = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function Logistica() {
  const { profile } = useAuth()
  const [items, setItems] = useState<Item[]>([])
  const [loading, setLoading] = useState(true)
  const [colapsados, setColapsados] = useState<Record<string, boolean>>(() => {
    try { return JSON.parse(localStorage.getItem('carril_logistica_colapsados') || '{}') } catch { return {} }
  })

  function toggleGrupo(e: Estado) {
    setColapsados(prev => {
      const next = { ...prev, [e]: !prev[e] }
      try { localStorage.setItem('carril_logistica_colapsados', JSON.stringify(next)) } catch { /* sin espacio */ }
      return next
    })
  }

  // formulario alta
  const [destino, setDestino] = useState('')
  const [tipo, setTipo] = useState<Tipo>('entrega')
  const [fecha, setFecha] = useState(hoyISO())
  const [obs, setObs] = useState('')
  const [saving, setSaving] = useState(false)

  // edición inline
  const [editId, setEditId] = useState<string | null>(null)
  const [edit, setEdit] = useState<{ destino: string; tipo: Tipo; fecha: string; observaciones: string }>({
    destino: '', tipo: 'entrega', fecha: '', observaciones: '',
  })

  async function load() {
    const { data } = await supabase.from('logistica').select('*')
    setItems((data ?? []) as Item[])
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  async function agregar() {
    const d = destino.trim()
    if (!d || saving) return
    setSaving(true)
    const { error } = await supabase.from('logistica').insert({
      destino: d, tipo, fecha: fecha || null, observaciones: obs.trim() || null,
      estado: 'pendiente', created_by_name: profile?.name ?? null,
    })
    setSaving(false)
    if (error) { alert('Error al guardar: ' + error.message); return }
    setDestino(''); setTipo('entrega'); setFecha(hoyISO()); setObs('')
    load()
  }

  async function mover(it: Item, estado: Estado) {
    // update optimista
    setItems(prev => prev.map(x => x.id === it.id ? { ...x, estado } : x))
    await supabase.from('logistica').update({
      estado,
      entregado_at: estado === 'entregado' ? new Date().toISOString() : null,
    }).eq('id', it.id)
    load()
  }

  async function borrar(it: Item) {
    if (!confirm(`¿Borrar "${it.destino}"?`)) return
    await supabase.from('logistica').delete().eq('id', it.id)
    load()
  }

  function abrirEdit(it: Item) {
    setEditId(it.id)
    setEdit({ destino: it.destino, tipo: it.tipo, fecha: it.fecha ?? '', observaciones: it.observaciones ?? '' })
  }

  async function guardarEdit(it: Item) {
    const d = edit.destino.trim()
    if (!d) { setEditId(null); return }
    setEditId(null)
    await supabase.from('logistica').update({
      destino: d, tipo: edit.tipo, fecha: edit.fecha || null, observaciones: edit.observaciones.trim() || null,
    }).eq('id', it.id)
    load()
  }

  // orden dentro de cada columna: con fecha primero (más próxima arriba), sin fecha al final
  const porEstado = (e: Estado) =>
    items.filter(i => i.estado === e).sort((a, b) => {
      if (a.fecha && b.fecha) return a.fecha.localeCompare(b.fecha)
      if (a.fecha) return -1
      if (b.fecha) return 1
      return b.created_at.localeCompare(a.created_at)
    })

  if (loading) return <div className="text-center text-gray-500 py-12">Cargando...</div>

  const idxDe = (e: Estado) => ESTADOS.findIndex(s => s.key === e)

  const fila = (it: Item, colIdx: number) => {
    const tp = TIPOS[it.tipo] ?? TIPOS.otro
    const TipoIcon = tp.icon
    const f = fmtFecha(it.fecha)
    const enEdicion = editId === it.id

    if (enEdicion) {
      return (
        <div key={it.id} className="px-3 py-2 bg-gray-50 border-b border-gray-200">
          <div className="flex flex-col sm:flex-row gap-2">
            <input value={edit.destino} onChange={e => setEdit(s => ({ ...s, destino: e.target.value }))}
              placeholder="Cliente / destino"
              className="flex-1 min-w-0 border border-gray-300 rounded px-2 py-1 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-gray-800" />
            <select value={edit.tipo} onChange={e => setEdit(s => ({ ...s, tipo: e.target.value as Tipo }))}
              className="border border-gray-300 rounded px-2 py-1 text-sm">
              <option value="entrega">Entrega a cliente</option>
              <option value="retiro">Retiro de proveedor</option>
              <option value="otro">Otro movimiento</option>
            </select>
            <input type="date" value={edit.fecha} onChange={e => setEdit(s => ({ ...s, fecha: e.target.value }))}
              className="border border-gray-300 rounded px-2 py-1 text-sm" />
          </div>
          <div className="flex gap-2 mt-2">
            <input value={edit.observaciones} onChange={e => setEdit(s => ({ ...s, observaciones: e.target.value }))}
              onKeyDown={e => { if (e.key === 'Enter') guardarEdit(it); if (e.key === 'Escape') setEditId(null) }}
              placeholder="Observaciones..."
              className="flex-1 min-w-0 border border-gray-300 rounded px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-gray-800" />
            <button onClick={() => setEditId(null)} className="text-sm text-gray-500 hover:text-gray-800 px-2 shrink-0">Cancelar</button>
            <button onClick={() => guardarEdit(it)} className="text-sm bg-gray-900 text-white rounded px-3 py-1 hover:bg-gray-800 shrink-0">Guardar</button>
          </div>
        </div>
      )
    }

    return (
      <div key={it.id} className="group flex items-center gap-3 px-3 py-1.5 border-b border-gray-100 hover:bg-gray-50 text-sm">
        {/* mover estado */}
        <div className="flex flex-col shrink-0 w-4 -my-1">
          <button disabled={colIdx === 0} onClick={() => mover(it, ESTADOS[colIdx - 1].key)}
            className="text-gray-300 hover:text-gray-700 disabled:invisible leading-none"
            title={colIdx > 0 ? `Subir a ${ESTADOS[colIdx - 1].label}` : ''}>
            <ChevronUp size={14} />
          </button>
          <button disabled={colIdx === ESTADOS.length - 1} onClick={() => mover(it, ESTADOS[colIdx + 1].key)}
            className="text-gray-400 hover:text-gray-900 disabled:invisible leading-none"
            title={colIdx < ESTADOS.length - 1 ? `Bajar a ${ESTADOS[colIdx + 1].label}` : ''}>
            <ChevronDown size={14} />
          </button>
        </div>

        {/* destino */}
        <div className="flex-1 min-w-0 font-medium text-gray-900 truncate" title={it.destino}>{it.destino}</div>

        {/* tipo */}
        <div className="hidden md:flex items-center gap-1 w-40 shrink-0 text-xs text-gray-600">
          <TipoIcon size={13} className="shrink-0 text-gray-400" /> <span className="truncate">{tp.label}</span>
        </div>

        {/* fecha */}
        <div className={`w-28 shrink-0 text-xs ${f ? f.tone : 'text-gray-300'}`}>{f ? f.txt : '—'}</div>

        {/* observaciones */}
        <div className="hidden md:block flex-1 min-w-0 text-xs text-gray-500 truncate" title={it.observaciones ?? ''}>
          {it.observaciones || ''}
        </div>

        {/* acciones */}
        <div className="flex items-center justify-end gap-0.5 shrink-0 w-[52px] opacity-0 group-hover:opacity-100">
          <button onClick={() => abrirEdit(it)} className="p-1 text-gray-400 hover:text-gray-800" title="Editar"><Pencil size={13} /></button>
          <button onClick={() => borrar(it)} className="p-1 text-gray-400 hover:text-red-600" title="Borrar"><Trash2 size={13} /></button>
        </div>
      </div>
    )
  }

  return (
    <div className="max-w-6xl">
      <div className="flex items-center gap-2 mb-1">
        <Truck className="text-gray-700" size={22} />
        <h1 className="text-xl font-bold text-gray-900">Logística</h1>
      </div>
      <p className="text-sm text-gray-500 mb-5">Entregas y movimientos en la calle. Lo ven todos.</p>

      {/* Alta */}
      <div className="bg-white border border-gray-200 rounded-lg p-3 mb-6">
        <div className="flex flex-col sm:flex-row gap-2">
          <input value={destino} onChange={e => setDestino(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') agregar() }}
            placeholder="Cliente / destino (ej: Taller González, Av. Mitre 1200)"
            className="flex-1 min-w-0 border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-gray-800" />
          <select value={tipo} onChange={e => setTipo(e.target.value as Tipo)}
            className="border border-gray-300 rounded-lg px-2.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-gray-800">
            <option value="entrega">Entrega a cliente</option>
            <option value="retiro">Retiro de proveedor</option>
            <option value="otro">Otro movimiento</option>
          </select>
          <div className="relative">
            <input type="date" value={fecha} min={hoyISO()} onChange={e => setFecha(e.target.value)}
              title="Fecha de entrega / movimiento"
              className="border border-gray-300 rounded-lg px-2.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-gray-800" />
          </div>
        </div>
        <div className="flex flex-col sm:flex-row gap-2 mt-2">
          <input value={obs} onChange={e => setObs(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') agregar() }}
            placeholder="Observaciones (opcional)"
            className="flex-1 min-w-0 border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-gray-800" />
          <button onClick={agregar} disabled={saving || !destino.trim()}
            className="flex items-center justify-center gap-1.5 bg-gray-900 text-white rounded-lg px-5 py-2.5 text-sm font-semibold hover:bg-gray-800 disabled:opacity-50 shrink-0">
            <Plus size={16} /> Agregar
          </button>
        </div>
      </div>

      {/* Grupos apilados */}
      <div className="space-y-4">
        {ESTADOS.map(st => {
          const col = idxDe(st.key)
          const lista = porEstado(st.key)
          const cerrado = colapsados[st.key]
          return (
            <div key={st.key} className="bg-white border border-gray-200 rounded-lg overflow-hidden">
              <button onClick={() => toggleGrupo(st.key)}
                className={`w-full flex items-center gap-2 px-3 py-1.5 border-b ${st.head} ${cerrado ? 'border-transparent' : ''}`}>
                {cerrado ? <ChevronRight size={15} className="opacity-70" /> : <ChevronDown size={15} className="opacity-70" />}
                <span className={`w-2 h-2 rounded-full ${st.dot}`} />
                <span className="font-semibold text-sm">{st.label}</span>
                <span className="ml-auto text-xs font-medium opacity-70">{lista.length}</span>
              </button>
              {!cerrado && lista.length > 0 && (
                <div className="hidden md:flex items-center gap-3 px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-gray-400 border-b border-gray-100 bg-gray-50/60">
                  <span className="w-4 shrink-0" />
                  <span className="flex-1">Destino</span>
                  <span className="w-40 shrink-0">Tipo</span>
                  <span className="w-28 shrink-0">Fecha</span>
                  <span className="flex-1">Observaciones</span>
                  <span className="w-[52px] shrink-0" />
                </div>
              )}
              {!cerrado && (lista.length === 0
                ? <div className="text-center text-gray-400 text-xs py-3">Sin ítems</div>
                : lista.map(it => fila(it, col)))}
            </div>
          )
        })}
      </div>
    </div>
  )
}
