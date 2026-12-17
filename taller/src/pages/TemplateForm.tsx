import { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import type { TemplateItem } from '../types'
import { Save, ArrowLeft, Plus, Trash2, ChevronUp, ChevronDown } from 'lucide-react'

export function TemplateForm() {
  const { id } = useParams()
  const navigate = useNavigate()
  const isEdit = !!id

  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [items, setItems] = useState<Partial<TemplateItem>[]>([])
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (isEdit) loadTemplate()
    else setLoading(false)
  }, [id])

  async function loadTemplate() {
    const { data } = await supabase
      .from('templates')
      .select('*, items:template_items(*)')
      .eq('id', id!)
      .single()
    if (!data) { navigate('/templates'); return }
    setName(data.name)
    setDescription(data.description)
    setItems(data.items.sort((a: TemplateItem, b: TemplateItem) => a.sort_order - b.sort_order))
    setLoading(false)
  }

  function addItem() {
    setItems(prev => [...prev, {
      type: 'service', description: '', default_quantity: 1, default_brand: '', default_measure: '',
      default_notes: '', sort_order: prev.length, is_active: true,
    }])
  }

  function updateItem(index: number, field: string, value: unknown) {
    setItems(prev => prev.map((item, i) => i === index ? { ...item, [field]: value } : item))
  }

  function removeItem(index: number) {
    setItems(prev => prev.filter((_, i) => i !== index))
  }

  function moveItem(index: number, direction: -1 | 1) {
    const newIndex = index + direction
    if (newIndex < 0 || newIndex >= items.length) return
    const newItems = [...items]
    const temp = newItems[index]
    newItems[index] = newItems[newIndex]
    newItems[newIndex] = temp
    setItems(newItems)
  }

  async function handleSubmit() {
    if (!name.trim()) return
    setSaving(true)
    try {
      let templateId = id

      if (isEdit) {
        await supabase.from('templates').update({ name, description }).eq('id', id!)
      } else {
        const { data } = await supabase.from('templates').insert({ name, description }).select('id').single()
        templateId = data!.id
      }

      await supabase.from('template_items').delete().eq('template_id', templateId!)
      const itemsData = items.filter(i => i.description).map((item, i) => ({
        template_id: templateId!,
        type: item.type!,
        description: item.description!,
        default_quantity: item.default_quantity ?? 1,
        default_brand: item.default_brand ?? '',
        default_measure: item.default_measure ?? '',
        default_notes: item.default_notes ?? '',
        sort_order: i,
        is_active: item.is_active ?? true,
      }))
      if (itemsData.length) await supabase.from('template_items').insert(itemsData)

      navigate('/templates')
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <div className="text-center text-gray-500 py-12">Cargando...</div>

  return (
    <div className="max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate('/templates')} className="text-gray-400 hover:text-gray-600"><ArrowLeft size={20} /></button>
          <h1 className="text-xl font-bold text-gray-900">{isEdit ? 'Editar plantilla' : 'Nueva plantilla'}</h1>
        </div>
        <button onClick={handleSubmit} disabled={saving || !name.trim()} className="flex items-center gap-2 bg-gray-900 text-white px-5 py-2 rounded font-medium hover:bg-gray-800 disabled:opacity-50">
          <Save size={16} /> {saving ? 'Guardando...' : 'Guardar'}
        </button>
      </div>

      <div className="bg-white border border-gray-200 rounded-lg p-4 mb-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-gray-500 mb-1">Nombre *</label>
            <input value={name} onChange={e => setName(e.target.value)}
              className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm" placeholder="Ej: Block completo" />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Descripción</label>
            <input value={description} onChange={e => setDescription(e.target.value)}
              className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm" placeholder="Descripción opcional" />
          </div>
        </div>
      </div>

      <div className="bg-white border border-gray-200 rounded-lg p-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-bold text-gray-700">Ítems de la plantilla</h2>
          <button onClick={addItem} className="flex items-center gap-1 text-sm text-gray-600 hover:text-gray-900">
            <Plus size={14} /> Agregar ítem
          </button>
        </div>

        {items.length === 0 ? (
          <p className="text-sm text-gray-400 text-center py-4">Agregá ítems a la plantilla</p>
        ) : (
          <div className="space-y-1">
            <div className="grid grid-cols-[60px_32px_80px_1fr_70px_100px_100px_1fr_32px] gap-1 text-xs text-gray-500 font-medium px-1">
              <div>Orden</div><div></div><div>Tipo</div><div>Descripción</div><div>Cant.</div><div>Marca</div><div>Medida</div><div>Observaciones</div><div></div>
            </div>
            {items.map((item, i) => (
              <div key={i} className={`grid grid-cols-[60px_32px_80px_1fr_70px_100px_100px_1fr_32px] gap-1 items-center ${item.is_active === false ? 'opacity-40' : ''}`}>
                <div className="flex items-center gap-0.5">
                  <button onClick={() => moveItem(i, -1)} className="text-gray-300 hover:text-gray-600"><ChevronUp size={14} /></button>
                  <button onClick={() => moveItem(i, 1)} className="text-gray-300 hover:text-gray-600"><ChevronDown size={14} /></button>
                </div>
                <div className="flex items-center justify-center">
                  <input type="checkbox" checked={item.is_active !== false}
                    onChange={e => updateItem(i, 'is_active', e.target.checked)}
                    className="accent-gray-800" title="Activo" />
                </div>
                <select value={item.type} onChange={e => updateItem(i, 'type', e.target.value)}
                  className="border border-gray-200 rounded px-1 py-1 text-xs">
                  <option value="service">Servicio</option>
                  <option value="part">Repuesto</option>
                </select>
                <input value={item.description ?? ''} onChange={e => updateItem(i, 'description', e.target.value)}
                  placeholder="Descripción" className="border border-gray-200 rounded px-2 py-1 text-sm" />
                <input type="number" value={item.default_quantity ?? ''} onChange={e => updateItem(i, 'default_quantity', parseFloat(e.target.value) || 0)}
                  className="border border-gray-200 rounded px-2 py-1 text-sm text-center" />
                <input value={item.default_brand ?? ''} onChange={e => updateItem(i, 'default_brand', e.target.value)}
                  placeholder="Marca" className="border border-gray-200 rounded px-2 py-1 text-sm" />
                <input value={item.default_measure ?? ''} onChange={e => updateItem(i, 'default_measure', e.target.value)}
                  placeholder="Medida" className="border border-gray-200 rounded px-2 py-1 text-sm" />
                <input value={item.default_notes ?? ''} onChange={e => updateItem(i, 'default_notes', e.target.value)}
                  placeholder="Obs." className="border border-gray-200 rounded px-2 py-1 text-sm" />
                <button onClick={() => removeItem(i)} className="text-gray-300 hover:text-red-500 flex items-center justify-center">
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
