import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { Provider } from '../types'
import { Plus, Trash2, Edit, ToggleLeft, ToggleRight, X, Check } from 'lucide-react'

export function Providers() {
  const [providers, setProviders] = useState<Provider[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null)

  async function load() {
    setLoading(true)
    const { data } = await supabase.from('providers').select('*').order('name')
    setProviders(data ?? [])
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  function startEdit(p: Provider) {
    setEditingId(p.id)
    setName(p.name)
    setPhone(p.phone)
    setNotes(p.notes)
    setShowForm(true)
  }

  function resetForm() {
    setShowForm(false)
    setEditingId(null)
    setName(''); setPhone(''); setNotes('')
  }

  async function save() {
    if (!name.trim()) return
    setSaving(true)
    if (editingId) {
      await supabase.from('providers').update({ name, phone, notes }).eq('id', editingId)
    } else {
      await supabase.from('providers').insert({ name, phone, notes })
    }
    setSaving(false)
    resetForm()
    load()
  }

  async function toggleActive(p: Provider) {
    await supabase.from('providers').update({ is_active: !p.is_active }).eq('id', p.id)
    load()
  }

  async function deleteProvider(id: string) {
    const { error } = await supabase.from('providers').delete().eq('id', id)
    if (error) {
      // Provider is referenced by orders — deactivate instead
      await supabase.from('providers').update({ is_active: false }).eq('id', id)
    }
    setDeleteConfirm(null)
    load()
  }

  if (loading) return <div className="text-center text-gray-500 py-12">Cargando...</div>

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl font-bold text-gray-900">Proveedores</h1>
        <button onClick={() => { resetForm(); setShowForm(true) }} className="flex items-center gap-1 bg-gray-900 text-white px-4 py-2 rounded text-sm font-medium hover:bg-gray-800">
          <Plus size={16} /> Nuevo proveedor
        </button>
      </div>

      {showForm && (
        <div className="bg-white border border-gray-200 rounded-lg p-4 mb-4">
          <div className="grid grid-cols-[1fr_1fr_2fr_auto] gap-3 items-end">
            <div>
              <label className="block text-xs text-gray-500 mb-1">Nombre *</label>
              <input value={name} onChange={e => setName(e.target.value)} autoFocus
                className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm" placeholder="Ej: Rectificadora Sur" />
            </div>
            <div>
              <label className="block text-xs text-gray-500 mb-1">Teléfono</label>
              <input value={phone} onChange={e => setPhone(e.target.value)}
                className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm" />
            </div>
            <div>
              <label className="block text-xs text-gray-500 mb-1">Notas</label>
              <input value={notes} onChange={e => setNotes(e.target.value)}
                className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm" placeholder="Especialidad, dirección, etc." />
            </div>
            <div className="flex gap-2">
              <button onClick={save} disabled={saving || !name.trim()}
                className="flex items-center gap-1 bg-gray-900 text-white px-4 py-1.5 rounded text-sm font-medium hover:bg-gray-800 disabled:opacity-50">
                <Check size={14} /> {editingId ? 'Actualizar' : 'Crear'}
              </button>
              <button onClick={resetForm} className="flex items-center gap-1 text-gray-500 px-2 py-1.5 text-sm hover:text-gray-700">
                <X size={14} />
              </button>
            </div>
          </div>
        </div>
      )}

      {providers.length === 0 ? (
        <div className="text-center text-gray-500 py-12">No hay proveedores cargados</div>
      ) : (
        <div className="bg-white border border-gray-200 rounded-lg divide-y divide-gray-100">
          {providers.map(p => (
            <div key={p.id} className="flex items-center px-4 py-3 gap-4">
              <div className="flex-1">
                <span className={`font-medium ${p.is_active ? 'text-gray-900' : 'text-gray-400'}`}>{p.name}</span>
                {p.notes && <span className="text-sm text-gray-400 ml-2">{p.notes}</span>}
              </div>
              <span className="text-sm text-gray-500">{p.phone}</span>
              <span className={`text-xs px-2 py-0.5 rounded-full ${p.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                {p.is_active ? 'Activo' : 'Inactivo'}
              </span>
              <div className="flex items-center gap-1">
                <button onClick={() => toggleActive(p)} className="p-1.5 text-gray-400 hover:text-gray-700 rounded hover:bg-gray-100" title={p.is_active ? 'Desactivar' : 'Activar'}>
                  {p.is_active ? <ToggleRight size={16} /> : <ToggleLeft size={16} />}
                </button>
                <button onClick={() => startEdit(p)} className="p-1.5 text-gray-400 hover:text-gray-700 rounded hover:bg-gray-100" title="Editar">
                  <Edit size={14} />
                </button>
                {deleteConfirm === p.id ? (
                  <div className="flex items-center gap-1">
                    <button onClick={() => deleteProvider(p.id)} className="text-xs bg-red-600 text-white px-2 py-1 rounded">Confirmar</button>
                    <button onClick={() => setDeleteConfirm(null)} className="text-xs text-gray-500 px-2 py-1">Cancelar</button>
                  </div>
                ) : (
                  <button onClick={() => setDeleteConfirm(p.id)} className="p-1.5 text-gray-400 hover:text-red-600 rounded hover:bg-gray-100" title="Eliminar">
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
