import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { Plus, Trash2, Check, Pencil, RotateCcw, Clock, ChevronDown, ChevronRight } from 'lucide-react'

interface Tarea {
  id: string
  descripcion: string
  realizada: boolean
  prioridad: number // 1 baja, 2 media, 3 alta
  created_at: string
  completed_at: string | null
  parent_id: string | null
}

// Días sin resolver a partir de los cuales una tarea se marca como "esperando"
const DIAS_ANEJA = 7

const PRIO: Record<number, { label: string; stripe: string; chip: string }> = {
  3: { label: 'Alta', stripe: 'bg-red-500', chip: 'bg-red-100 text-red-700' },
  2: { label: 'Media', stripe: 'bg-amber-400', chip: 'bg-amber-100 text-amber-700' },
  1: { label: 'Baja', stripe: 'bg-slate-300', chip: 'bg-slate-100 text-slate-600' },
}

function fmt(iso: string) {
  return new Date(iso).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: '2-digit' }) +
    ' ' + new Date(iso).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })
}

const diasEspera = (iso: string) => Math.floor((Date.now() - new Date(iso).getTime()) / 86400000)

export function Tareas() {
  const [tareas, setTareas] = useState<Tarea[]>([])
  const [loading, setLoading] = useState(true)
  const [nueva, setNueva] = useState('')
  const [prioridad, setPrioridad] = useState(2)
  const [saving, setSaving] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [editText, setEditText] = useState('')
  const [subInput, setSubInput] = useState<Record<string, string>>({})
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const editRef = useRef<HTMLInputElement>(null)

  async function load() {
    const { data } = await supabase.from('tareas').select('*')
    setTareas((data ?? []) as Tarea[])
    setLoading(false)
  }

  useEffect(() => { load() }, [])
  useEffect(() => { if (editId) editRef.current?.focus() }, [editId])

  // Subtareas agrupadas por tarea padre
  const subsByParent = useMemo(() => {
    const m = new Map<string, Tarea[]>()
    for (const t of tareas) {
      if (!t.parent_id) continue
      const arr = m.get(t.parent_id) ?? []
      arr.push(t)
      m.set(t.parent_id, arr)
    }
    return m
  }, [tareas])

  async function addSub(parent: Tarea) {
    const text = (subInput[parent.id] ?? '').trim()
    if (!text) return
    await supabase.from('tareas').insert({ descripcion: text, parent_id: parent.id, prioridad: 2 })
    setSubInput(s => ({ ...s, [parent.id]: '' }))
    load()
  }

  async function agregar() {
    const d = nueva.trim()
    if (!d || saving) return
    setSaving(true)
    const { error } = await supabase.from('tareas').insert({ descripcion: d, prioridad })
    setSaving(false)
    if (error) { alert('Error al guardar: ' + error.message); return }
    setNueva('')
    load()
  }

  async function toggle(t: Tarea) {
    await supabase.from('tareas').update({
      realizada: !t.realizada,
      completed_at: !t.realizada ? new Date().toISOString() : null,
    }).eq('id', t.id)
    load()
  }

  async function ciclarPrioridad(t: Tarea) {
    const next = t.prioridad >= 3 ? 1 : t.prioridad + 1
    setTareas(prev => prev.map(x => x.id === t.id ? { ...x, prioridad: next } : x))
    await supabase.from('tareas').update({ prioridad: next }).eq('id', t.id)
  }

  async function guardarEdit(t: Tarea) {
    const d = editText.trim()
    setEditId(null)
    if (!d || d === t.descripcion) return
    await supabase.from('tareas').update({ descripcion: d }).eq('id', t.id)
    load()
  }

  async function borrar(t: Tarea) {
    const nSubs = (subsByParent.get(t.id) ?? []).length
    const msg = nSubs > 0 ? `¿Borrar esta tarea y sus ${nSubs} subtarea(s)?` : '¿Borrar esta tarea?'
    if (!confirm(msg)) return
    await supabase.from('tareas').delete().eq('id', t.id) // el ON DELETE CASCADE borra las subtareas
    load()
  }

  // Solo tareas de primer nivel (las subtareas se muestran anidadas)
  const pendientes = tareas
    .filter(t => !t.parent_id && !t.realizada)
    .sort((a, b) => b.prioridad - a.prioridad || b.created_at.localeCompare(a.created_at))
  const realizadas = tareas
    .filter(t => !t.parent_id && t.realizada)
    .sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? ''))

  if (loading) return <div className="text-center text-gray-500 py-12">Cargando...</div>

  const fila = (t: Tarea, done: boolean, sub?: { done: number; total: number }) => {
    const prio = PRIO[t.prioridad] ?? PRIO[2]
    const espera = !done ? diasEspera(t.created_at) : 0
    return (
      <div className="flex items-stretch">
        <div className={`w-1.5 shrink-0 ${done ? 'bg-gray-200' : prio.stripe}`} />
        <div className="flex items-start gap-2.5 px-4 py-3 flex-1 min-w-0">
          {sub && sub.total > 0 ? (
            <button onClick={() => setCollapsed(c => ({ ...c, [t.id]: !c[t.id] }))}
              className="mt-0.5 shrink-0 text-gray-400 hover:text-gray-700"
              title={collapsed[t.id] ? 'Ver subtareas' : 'Ocultar subtareas'}>
              {collapsed[t.id] ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
            </button>
          ) : (
            <span className="w-4 shrink-0" aria-hidden />
          )}
          <button onClick={() => toggle(t)}
            className={`mt-0.5 w-5 h-5 rounded border flex items-center justify-center shrink-0 ${
              done ? 'bg-green-600 border-green-600 text-white' : 'border-gray-300 hover:border-gray-500'
            }`}
            title={done ? 'Marcar como pendiente' : 'Marcar como realizada'}>
            {done && <Check size={13} />}
          </button>
          <div className="flex-1 min-w-0">
            {editId === t.id ? (
              <input ref={editRef} value={editText}
                onChange={e => setEditText(e.target.value)}
                onBlur={() => guardarEdit(t)}
                onKeyDown={e => { if (e.key === 'Enter') guardarEdit(t); if (e.key === 'Escape') setEditId(null) }}
                className="w-full border border-gray-300 rounded px-2 py-1 text-sm" />
            ) : (
              <div className={`text-sm ${done ? 'text-gray-400 line-through' : 'text-gray-900'}`}>{t.descripcion}</div>
            )}
            <div className="flex items-center gap-2 flex-wrap mt-0.5">
              <span className="text-xs text-gray-400">
                {done && t.completed_at ? `Hecha ${fmt(t.completed_at)}` : `Creada ${fmt(t.created_at)}`}
              </span>
              {sub && sub.total > 0 && (
                <span className={`text-[11px] font-medium rounded px-1.5 py-0.5 ${sub.done === sub.total ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}>
                  ✓ {sub.done}/{sub.total}
                </span>
              )}
              {!done && espera >= DIAS_ANEJA && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium bg-orange-50 text-orange-700 border border-orange-200 rounded px-1.5 py-0.5">
                  <Clock size={11} /> {espera} días esperando
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {!done && (
              <button onClick={() => ciclarPrioridad(t)}
                className={`text-[11px] font-semibold px-2 py-0.5 rounded ${prio.chip} hover:opacity-80`}
                title="Cambiar prioridad">
                {prio.label}
              </button>
            )}
            {!done && editId !== t.id && (
              <button onClick={() => { setEditId(t.id); setEditText(t.descripcion) }}
                className="text-gray-400 hover:text-gray-800 p-1" title="Editar"><Pencil size={15} /></button>
            )}
            {done && (
              <button onClick={() => toggle(t)} className="text-gray-400 hover:text-gray-800 p-1" title="Reabrir"><RotateCcw size={15} /></button>
            )}
            <button onClick={() => borrar(t)} className="text-gray-400 hover:text-red-600 p-1" title="Borrar"><Trash2 size={15} /></button>
          </div>
        </div>
      </div>
    )
  }

  // Subtareas anidadas debajo de la tarea padre
  const subtareasBlock = (parent: Tarea, parentDone: boolean) => {
    const subs = (subsByParent.get(parent.id) ?? []).slice().sort((a, b) => a.created_at.localeCompare(b.created_at))
    if (subs.length === 0 && parentDone) return null

    const addInput = !parentDone && (
      <input value={subInput[parent.id] ?? ''}
        onChange={e => setSubInput(s => ({ ...s, [parent.id]: e.target.value }))}
        onKeyDown={e => { if (e.key === 'Enter') addSub(parent) }}
        placeholder="＋ Subtarea..."
        className="w-full text-sm text-gray-500 bg-transparent border-b border-transparent focus:border-gray-300 focus:outline-none py-0.5 placeholder:text-gray-400" />
    )

    // Sin subtareas: solo el input sutil (para no llenar de cajas grises)
    if (subs.length === 0) {
      return <div className="pl-9 pr-4 pb-2.5">{addInput}</div>
    }

    return (
      <div className="pl-9 pr-4 pb-3">
        <div className="bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 space-y-2">
          {subs.map(s => (
            <div key={s.id} className="flex items-center gap-2 group">
              <button onClick={() => toggle(s)}
                className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${s.realizada ? 'bg-green-600 border-green-600 text-white' : 'border-gray-300 bg-white hover:border-gray-500'}`}
                title={s.realizada ? 'Marcar pendiente' : 'Marcar hecha'}>
                {s.realizada && <Check size={11} />}
              </button>
              {editId === s.id ? (
                <input ref={editRef} value={editText}
                  onChange={e => setEditText(e.target.value)}
                  onBlur={() => guardarEdit(s)}
                  onKeyDown={e => { if (e.key === 'Enter') guardarEdit(s); if (e.key === 'Escape') setEditId(null) }}
                  className="flex-1 border border-gray-300 rounded px-2 py-0.5 text-sm bg-white" />
              ) : (
                <span className={`flex-1 text-sm ${s.realizada ? 'text-gray-400 line-through' : 'text-gray-700'}`}>{s.descripcion}</span>
              )}
              {editId !== s.id && (
                <div className="flex gap-0.5 shrink-0 opacity-0 group-hover:opacity-100">
                  <button onClick={() => { setEditId(s.id); setEditText(s.descripcion) }} className="p-0.5 text-gray-400 hover:text-gray-800" title="Editar"><Pencil size={13} /></button>
                  <button onClick={() => borrar(s)} className="p-0.5 text-gray-400 hover:text-red-600" title="Borrar"><Trash2 size={13} /></button>
                </div>
              )}
            </div>
          ))}
          <div className="pt-1 border-t border-gray-200">{addInput}</div>
        </div>
      </div>
    )
  }

  return (
    <div className="max-w-2xl">
      <h1 className="text-xl font-bold text-gray-900 mb-4">Tareas</h1>

      <div className="flex gap-2 mb-5 flex-wrap sm:flex-nowrap">
        <input value={nueva} onChange={e => setNueva(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') agregar() }}
          placeholder="Nueva tarea..."
          className="flex-1 min-w-40 border border-gray-300 rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-gray-800" />
        <select value={prioridad} onChange={e => setPrioridad(Number(e.target.value))}
          className="border border-gray-300 rounded-lg px-2.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-gray-800"
          title="Prioridad">
          <option value={3}>Alta</option>
          <option value={2}>Media</option>
          <option value={1}>Baja</option>
        </select>
        <button onClick={agregar} disabled={saving || !nueva.trim()}
          className="flex items-center gap-1.5 bg-gray-900 text-white rounded-lg px-4 py-2.5 text-sm font-semibold hover:bg-gray-800 disabled:opacity-50">
          <Plus size={16} /> Agregar
        </button>
      </div>

      <div className="bg-white border border-gray-200 rounded-lg divide-y divide-gray-100 mb-6 overflow-hidden">
        <div className="px-4 py-2 text-xs font-semibold uppercase tracking-wider text-gray-500 bg-gray-50">
          Pendientes ({pendientes.length})
        </div>
        {pendientes.length === 0
          ? <div className="text-center text-gray-400 text-sm py-8">No hay tareas pendientes 🎉</div>
          : pendientes.map(t => {
            const subs = subsByParent.get(t.id) ?? []
            const plegado = collapsed[t.id] && subs.length > 0
            return (
              <div key={t.id}>
                {fila(t, false, { done: subs.filter(s => s.realizada).length, total: subs.length })}
                {!plegado && subtareasBlock(t, false)}
              </div>
            )
          })}
      </div>

      {realizadas.length > 0 && (
        <div className="bg-white border border-gray-200 rounded-lg divide-y divide-gray-100 overflow-hidden">
          <div className="px-4 py-2 text-xs font-semibold uppercase tracking-wider text-gray-500 bg-gray-50">
            Realizadas ({realizadas.length})
          </div>
          {realizadas.map(t => {
            const subs = subsByParent.get(t.id) ?? []
            const plegado = collapsed[t.id] && subs.length > 0
            return (
              <div key={t.id}>
                {fila(t, true, { done: subs.filter(s => s.realizada).length, total: subs.length })}
                {!plegado && subtareasBlock(t, true)}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
