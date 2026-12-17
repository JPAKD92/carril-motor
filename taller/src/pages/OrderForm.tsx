import { useEffect, useState } from 'react'
import type { ChangeEvent } from 'react'
import { useParams, useNavigate, useLocation } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { useCart } from '../contexts/CartContext'
import type { Template, WorkOrderItem, ReceivedComponent, WorkOrderImage, OrderStatus, DepositStatus, Provider, ProviderCost } from '../types'
import { compressImage } from '../lib/compressImage'
import { STATUS_LABELS, DEPOSIT_LABELS } from '../types'
import { PIEZAS_COMUNES, PIEZA_CHIP } from '../lib/piezas'
import { Save, ArrowLeft, Plus, Trash2, Upload, GripVertical, X } from 'lucide-react'

interface FormData {
  client_name: string
  client_phone: string
  vehicle_brand: string
  vehicle_model: string
  vehicle_year: string
  engine: string
  budget_number: string
  deposit_status: DepositStatus
  status: OrderStatus
  general_notes: string
  internal_notes: string
  provider_id: string
  municipio: boolean
}

const emptyForm: FormData = {
  client_name: '', client_phone: '', vehicle_brand: '', vehicle_model: '',
  vehicle_year: '', engine: '', budget_number: '', deposit_status: 'without_deposit',
  status: 'not_started', general_notes: '', internal_notes: '', provider_id: '', municipio: false,
}

interface CartPrefillItem {
  cod: string
  desc: string
  qty: number
  precio: number
  custom: boolean
}

export function OrderForm() {
  const { id } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const { profile } = useAuth()
  const cart = useCart()
  const isEdit = !!id
  const cartPrefill = (location.state ?? null) as { cartItems?: CartPrefillItem[]; clientName?: string } | null
  const fromCart = !isEdit && !!cartPrefill?.cartItems?.length

  const [form, setForm] = useState<FormData>(emptyForm)
  const [piezas, setPiezas] = useState<string[]>([])
  const [customPieza, setCustomPieza] = useState('')
  const [items, setItems] = useState<Partial<WorkOrderItem>[]>([])
  const [components, setComponents] = useState<Partial<ReceivedComponent>[]>([])
  const [costs, setCosts] = useState<Partial<ProviderCost>[]>([])
  const [existingImages, setExistingImages] = useState<WorkOrderImage[]>([])
  const [newFiles, setNewFiles] = useState<{ file: File; label: string }[]>([])
  const [imagesToDelete, setImagesToDelete] = useState<string[]>([])
  const [templates, setTemplates] = useState<Template[]>([])
  const [providers, setProviders] = useState<Provider[]>([])
  const [selectedTemplates, setSelectedTemplates] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    loadTemplates()
    loadProviders()
    if (isEdit) loadOrder()
    else setLoading(false)
  }, [id])

  // Ítems que vienen del carrito del Buscador ("Crear orden de trabajo")
  useEffect(() => {
    if (!fromCart || !cartPrefill?.cartItems) return
    setForm(f => ({ ...f, client_name: cartPrefill.clientName?.trim() || f.client_name }))
    setItems(cartPrefill.cartItems.map((c, i) => ({
      template_item_id: null,
      type: 'part' as const,
      description: c.desc,
      quantity: c.qty,
      brand: '',
      measure: '',
      notes: (c.custom ? '' : c.cod + ' · ') + '$' + c.precio.toLocaleString('es-AR') + ' c/u',
      is_applicable: true,
      sort_order: i,
    })))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function loadProviders() {
    const { data } = await supabase.from('providers').select('*').eq('is_active', true).order('name')
    setProviders(data ?? [])
  }

  async function loadTemplates() {
    const { data } = await supabase
      .from('templates')
      .select('*, items:template_items(*)')
      .eq('is_active', true)
      .order('name')
    setTemplates(data ?? [])
  }

  async function loadOrder() {
    const { data } = await supabase
      .from('work_orders')
      .select('*, work_order_items(*), work_order_images(*), received_components(*), work_order_templates(template_id), provider_costs(*)')
      .eq('id', id!)
      .single()
    if (!data) { navigate('/'); return }
    setForm({
      client_name: data.client_name,
      client_phone: data.client_phone,
      vehicle_brand: data.vehicle_brand,
      vehicle_model: data.vehicle_model,
      vehicle_year: data.vehicle_year?.toString() ?? '',
      engine: data.engine,
      budget_number: data.budget_number,
      deposit_status: data.deposit_status,
      status: data.status,
      general_notes: data.general_notes,
      internal_notes: data.internal_notes,
      provider_id: data.provider_id ?? '',
      municipio: data.municipio ?? false,
    })
    setPiezas(data.piezas ?? [])
    setItems(data.work_order_items.sort((a: WorkOrderItem, b: WorkOrderItem) => a.sort_order - b.sort_order))
    setComponents(data.received_components)
    setCosts(data.provider_costs ?? [])
    setExistingImages(data.work_order_images)
    setSelectedTemplates(data.work_order_templates.map((t: { template_id: string }) => t.template_id))
    setLoading(false)
  }

  function toggleTemplate(templateId: string) {
    if (isEdit) return
    const newSelected = selectedTemplates.includes(templateId)
      ? selectedTemplates.filter(t => t !== templateId)
      : [...selectedTemplates, templateId]
    setSelectedTemplates(newSelected)

    const newItems: Partial<WorkOrderItem>[] = []
    let sortOrder = 0
    newSelected.forEach(tId => {
      const template = templates.find(t => t.id === tId)
      template?.items?.filter(i => i.is_active).sort((a, b) => a.sort_order - b.sort_order).forEach(item => {
        newItems.push({
          template_item_id: item.id,
          type: item.type,
          description: item.description,
          quantity: item.default_quantity,
          brand: item.default_brand,
          measure: item.default_measure,
          notes: item.default_notes,
          is_applicable: true,
          sort_order: sortOrder++,
        })
      })
    })
    // los ítems manuales (incluidos los del carrito) se conservan al tocar plantillas
    setItems(prev => [...newItems, ...prev.filter(i => !i.template_item_id).map(i => ({ ...i, sort_order: sortOrder++ }))])
  }

  function togglePieza(p: string) {
    setPiezas(prev => prev.includes(p) ? prev.filter(x => x !== p) : [...prev, p])
  }

  function addCustomPieza() {
    const p = customPieza.trim()
    if (!p) return
    if (!piezas.some(x => x.toLowerCase() === p.toLowerCase())) setPiezas(prev => [...prev, p])
    setCustomPieza('')
  }

  function updateItem(index: number, field: string, value: unknown) {
    setItems(prev => prev.map((item, i) => i === index ? { ...item, [field]: value } : item))
  }

  function addItem() {
    setItems(prev => [...prev, {
      type: 'service' as const, description: '', quantity: 1, brand: '', measure: '', notes: '',
      is_applicable: true, sort_order: prev.length, template_item_id: null,
    }])
  }

  function removeItem(index: number) {
    setItems(prev => prev.filter((_, i) => i !== index))
  }

  function addComponent() {
    setComponents(prev => [...prev, { quantity: 1, description: '', notes: '' }])
  }

  function removeComponent(index: number) {
    setComponents(prev => prev.filter((_, i) => i !== index))
  }

  function updateComponent(index: number, field: string, value: unknown) {
    setComponents(prev => prev.map((c, i) => i === index ? { ...c, [field]: value } : c))
  }

  function addCost() {
    setCosts(prev => [...prev, { provider_id: form.provider_id || '', amount: 0, is_paid: false, notes: '' }])
  }

  function removeCost(index: number) {
    setCosts(prev => prev.filter((_, i) => i !== index))
  }

  function updateCost(index: number, field: string, value: unknown) {
    setCosts(prev => prev.map((c, i) => i === index ? { ...c, [field]: value } : c))
  }

  function handleFileSelect(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? [])
    setNewFiles(prev => [...prev, ...files.map(file => ({ file, label: '' }))])
    e.target.value = ''
  }

  function markImageForDelete(imageId: string) {
    setImagesToDelete(prev => [...prev, imageId])
    setExistingImages(prev => prev.filter(img => img.id !== imageId))
  }

  async function handleSubmit() {
    if (!form.provider_id) {
      alert('Asigná un proveedor principal antes de guardar la orden.')
      return
    }
    setSaving(true)
    try {
      let orderId = id

      const orderData = {
        client_name: form.client_name,
        client_phone: form.client_phone,
        vehicle_brand: form.vehicle_brand,
        vehicle_model: form.vehicle_model,
        vehicle_year: form.vehicle_year ? parseInt(form.vehicle_year) : null,
        engine: form.engine,
        budget_number: form.budget_number,
        deposit_status: form.deposit_status,
        status: form.status,
        general_notes: form.general_notes,
        internal_notes: form.internal_notes,
        provider_id: form.provider_id || null,
        municipio: form.municipio,
        piezas,
      }

      if (isEdit) {
        await supabase.from('work_orders').update(orderData).eq('id', id!)
      } else {
        const { data } = await supabase
          .from('work_orders')
          .insert({ ...orderData, created_by: profile?.id })
          .select('id')
          .single()
        orderId = data!.id
      }

      // Templates link
      if (!isEdit) {
        const templateLinks = selectedTemplates.map(template_id => ({
          work_order_id: orderId!, template_id,
        }))
        if (templateLinks.length) await supabase.from('work_order_templates').insert(templateLinks)
      }

      // Items: delete all and re-insert
      await supabase.from('work_order_items').delete().eq('work_order_id', orderId!)
      const itemsData = items.map((item, i) => ({
        work_order_id: orderId!,
        template_item_id: item.template_item_id || null,
        type: item.type!,
        description: item.description!,
        quantity: item.quantity ?? 1,
        brand: item.brand ?? '',
        measure: item.measure ?? '',
        notes: item.notes ?? '',
        is_applicable: item.is_applicable ?? true,
        sort_order: i,
        provider_id: item.provider_id || null,
      }))
      if (itemsData.length) await supabase.from('work_order_items').insert(itemsData)

      // Components: delete all and re-insert
      await supabase.from('received_components').delete().eq('work_order_id', orderId!)
      const compData = components.filter(c => c.description).map(c => ({
        work_order_id: orderId!,
        quantity: c.quantity ?? 1,
        description: c.description!,
        notes: c.notes ?? '',
      }))
      if (compData.length) await supabase.from('received_components').insert(compData)

      // Provider costs: delete all and re-insert
      await supabase.from('provider_costs').delete().eq('work_order_id', orderId!)
      const costsData = costs.filter(c => c.provider_id).map(c => ({
        work_order_id: orderId!,
        provider_id: c.provider_id!,
        amount: c.amount ?? 0,
        is_paid: c.is_paid ?? false,
        paid_amount: c.is_paid ? (c.amount ?? 0) : (c.paid_amount ?? 0),
        notes: c.notes ?? '',
      }))
      if (costsData.length) await supabase.from('provider_costs').insert(costsData)

      // Delete marked images
      for (const imgId of imagesToDelete) {
        const img = existingImages.find(i => i.id === imgId) ??
          (await supabase.from('work_order_images').select('storage_path').eq('id', imgId).single()).data
        if (img) {
          await supabase.storage.from('order-images').remove([img.storage_path])
          await supabase.from('work_order_images').delete().eq('id', imgId)
        }
      }

      // Upload new images (comprimidas)
      for (const { file, label } of newFiles) {
        const compressed = await compressImage(file)
        const path = `${orderId}/${Date.now()}_${compressed.name}`
        await supabase.storage.from('order-images').upload(path, compressed)
        await supabase.from('work_order_images').insert({
          work_order_id: orderId!, storage_path: path, label,
        })
      }

      if (fromCart) cart.clear()
      navigate('/')
    } finally {
      setSaving(false)
    }
  }

  const getImageUrl = (path: string) => {
    const { data } = supabase.storage.from('order-images').getPublicUrl(path)
    return data.publicUrl
  }

  if (loading) return <div className="text-center text-gray-500 py-12">Cargando...</div>

  return (
    <div className="max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate('/')} className="text-gray-400 hover:text-gray-600"><ArrowLeft size={20} /></button>
          <h1 className="text-xl font-bold text-gray-900">{isEdit ? 'Editar orden' : 'Nueva orden'}</h1>
        </div>
        <button onClick={handleSubmit} disabled={saving} className="flex items-center gap-2 bg-gray-900 text-white px-5 py-2 rounded font-medium hover:bg-gray-800 disabled:opacity-50">
          <Save size={16} /> {saving ? 'Guardando...' : 'Guardar'}
        </button>
      </div>

      {/* Template selection (only on create) */}
      {!isEdit && (
        <div className="bg-white border border-gray-200 rounded-lg p-4 mb-4">
          <h2 className="text-sm font-bold text-gray-700 mb-3">Seleccionar plantillas</h2>
          <div className="flex flex-wrap gap-2">
            {templates.map(t => (
              <button
                key={t.id}
                onClick={() => toggleTemplate(t.id)}
                className={`px-3 py-1.5 rounded text-sm font-medium border transition-colors ${
                  selectedTemplates.includes(t.id)
                    ? 'bg-gray-800 text-white border-gray-800'
                    : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'
                }`}
              >
                {t.name} ({t.items?.filter(i => i.is_active).length ?? 0})
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Client & Vehicle data */}
      <div className="bg-white border border-gray-200 rounded-lg p-4 mb-4">
        <h2 className="text-sm font-bold text-gray-700 mb-3">Datos del trabajo</h2>
        <div className="grid grid-cols-4 gap-3">
          <div>
            <label className="block text-xs text-gray-500 mb-1">Cliente *</label>
            <input value={form.client_name} onChange={e => setForm(f => ({ ...f, client_name: e.target.value }))}
              className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm" />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Teléfono</label>
            <input value={form.client_phone} onChange={e => setForm(f => ({ ...f, client_phone: e.target.value }))}
              className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm" />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Marca vehículo</label>
            <input value={form.vehicle_brand} onChange={e => setForm(f => ({ ...f, vehicle_brand: e.target.value }))}
              className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm" />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Modelo</label>
            <input value={form.vehicle_model} onChange={e => setForm(f => ({ ...f, vehicle_model: e.target.value }))}
              className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm" />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Año</label>
            <input type="number" value={form.vehicle_year} onChange={e => setForm(f => ({ ...f, vehicle_year: e.target.value }))}
              className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm" />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Motor</label>
            <input value={form.engine} onChange={e => setForm(f => ({ ...f, engine: e.target.value }))}
              className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm" />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Nro presupuesto</label>
            <input value={form.budget_number} onChange={e => setForm(f => ({ ...f, budget_number: e.target.value }))}
              className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm" />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Proveedor principal <span className="text-red-500">*</span></label>
            <select value={form.provider_id} onChange={e => setForm(f => ({ ...f, provider_id: e.target.value }))}
              className={`w-full border rounded px-2 py-1.5 text-sm ${form.provider_id ? 'border-gray-300' : 'border-amber-400 bg-amber-50'}`}>
              <option value="">Sin asignar</option>
              {providers.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div className="flex gap-3">
            <div className="flex-1">
              <label className="block text-xs text-gray-500 mb-1">Seña</label>
              <select value={form.deposit_status} onChange={e => setForm(f => ({ ...f, deposit_status: e.target.value as DepositStatus }))}
                className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm">
                <option value="without_deposit">{DEPOSIT_LABELS.without_deposit}</option>
                <option value="with_deposit">{DEPOSIT_LABELS.with_deposit}</option>
              </select>
            </div>
            <div className="flex-1">
              <label className="block text-xs text-gray-500 mb-1">Estado</label>
              <select value={form.status} onChange={e => setForm(f => ({ ...f, status: e.target.value as OrderStatus }))}
                className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm">
                {Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
          </div>
          <label className={`flex items-center gap-2 mt-3 rounded border px-3 py-2 text-sm cursor-pointer ${form.municipio ? 'bg-indigo-50 border-indigo-300 text-indigo-800' : 'border-gray-200 text-gray-600'}`}>
            <input type="checkbox" checked={form.municipio} onChange={e => setForm(f => ({ ...f, municipio: e.target.checked }))} />
            🏛️ Trabajo para la Municipalidad
            <span className="text-xs text-gray-400 font-normal">— al marcar “Terminado” arranca el seguimiento de facturación</span>
          </label>
        </div>
      </div>

      {/* Piezas que ingresan */}
      <div className="bg-white border border-gray-200 rounded-lg p-4 mb-4">
        <h2 className="text-sm font-bold text-gray-700 mb-1">Piezas que ingresan</h2>
        <p className="text-xs text-gray-400 mb-3">Tildá lo que entra al taller. Es lo que identifica el trabajo en la lista.</p>
        <div className="flex flex-wrap gap-2 mb-3">
          {PIEZAS_COMUNES.map(p => {
            const on = piezas.includes(p)
            return (
              <button key={p} type="button" onClick={() => togglePieza(p)}
                className={`px-3 py-1.5 rounded-full text-sm font-medium border transition-colors ${
                  on ? 'bg-slate-700 text-white border-slate-700' : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'
                }`}>
                {p}
              </button>
            )
          })}
        </div>
        {piezas.filter(p => !PIEZAS_COMUNES.includes(p)).length > 0 && (
          <div className="flex flex-wrap gap-2 mb-3">
            {piezas.filter(p => !PIEZAS_COMUNES.includes(p)).map(p => (
              <span key={p} className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-sm font-medium ${PIEZA_CHIP}`}>
                {p}
                <button type="button" onClick={() => togglePieza(p)} className="hover:text-red-600"><X size={13} /></button>
              </span>
            ))}
          </div>
        )}
        <div className="flex gap-2 max-w-xs">
          <input value={customPieza} onChange={e => setCustomPieza(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCustomPieza() } }}
            placeholder="Otra pieza..." className="flex-1 border border-gray-300 rounded px-2 py-1.5 text-sm" />
          <button type="button" onClick={addCustomPieza} className="flex items-center gap-1 border border-gray-300 rounded px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-50">
            <Plus size={14} /> Agregar
          </button>
        </div>
      </div>

      {/* Items */}
      <div className="bg-white border border-gray-200 rounded-lg p-4 mb-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-bold text-gray-700">Ítems de trabajo</h2>
          <button onClick={addItem} className="flex items-center gap-1 text-sm text-gray-600 hover:text-gray-900">
            <Plus size={14} /> Agregar ítem
          </button>
        </div>
        {items.length === 0 ? (
          <p className="text-sm text-gray-400 text-center py-4">
            {!isEdit ? 'Seleccioná una plantilla o agregá ítems manualmente' : 'No hay ítems'}
          </p>
        ) : (
          <div className="space-y-1">
            <div className="grid grid-cols-[32px_32px_80px_1fr_70px_100px_100px_1fr_120px_32px] gap-1 text-xs text-gray-500 font-medium px-1">
              <div></div><div></div><div>Tipo</div><div>Descripción</div><div>Cant.</div><div>Marca</div><div>Medida</div><div>Observaciones</div><div>Proveedor</div><div></div>
            </div>
            {items.map((item, i) => (
              <div key={i} className={`grid grid-cols-[32px_32px_80px_1fr_70px_100px_100px_1fr_120px_32px] gap-1 items-center ${item.is_applicable === false ? 'opacity-40' : ''}`}>
                <div className="flex items-center justify-center text-gray-300"><GripVertical size={14} /></div>
                <div className="flex items-center justify-center">
                  <input type="checkbox" checked={item.is_applicable !== false}
                    onChange={e => updateItem(i, 'is_applicable', e.target.checked)}
                    className="accent-gray-800" />
                </div>
                <select value={item.type} onChange={e => updateItem(i, 'type', e.target.value)}
                  className="border border-gray-200 rounded px-1 py-1 text-xs">
                  <option value="service">Servicio</option>
                  <option value="part">Repuesto</option>
                </select>
                <input value={item.description ?? ''} onChange={e => updateItem(i, 'description', e.target.value)}
                  placeholder="Descripción" className="border border-gray-200 rounded px-2 py-1 text-sm" />
                <input type="number" value={item.quantity ?? ''} onChange={e => updateItem(i, 'quantity', parseFloat(e.target.value) || 0)}
                  className="border border-gray-200 rounded px-2 py-1 text-sm text-center" />
                <input value={item.brand ?? ''} onChange={e => updateItem(i, 'brand', e.target.value)}
                  placeholder="Marca" className="border border-gray-200 rounded px-2 py-1 text-sm" />
                <input value={item.measure ?? ''} onChange={e => updateItem(i, 'measure', e.target.value)}
                  placeholder="Medida" className="border border-gray-200 rounded px-2 py-1 text-sm" />
                <input value={item.notes ?? ''} onChange={e => updateItem(i, 'notes', e.target.value)}
                  placeholder="Obs." className="border border-gray-200 rounded px-2 py-1 text-sm" />
                <select value={item.provider_id ?? ''} onChange={e => updateItem(i, 'provider_id', e.target.value || null)}
                  className="border border-gray-200 rounded px-1 py-1 text-xs">
                  <option value="">{form.provider_id ? '(principal)' : '—'}</option>
                  {providers.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <button onClick={() => removeItem(i)} className="text-gray-300 hover:text-red-500 flex items-center justify-center">
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Received components */}
      <div className="bg-white border border-gray-200 rounded-lg p-4 mb-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-bold text-gray-700">Componentes recibidos</h2>
          <button onClick={addComponent} className="flex items-center gap-1 text-sm text-gray-600 hover:text-gray-900">
            <Plus size={14} /> Agregar
          </button>
        </div>
        {components.length === 0 ? (
          <p className="text-sm text-gray-400 text-center py-2">Sin componentes recibidos</p>
        ) : (
          <div className="space-y-1">
            {components.map((c, i) => (
              <div key={i} className="grid grid-cols-[70px_1fr_1fr_32px] gap-2 items-center">
                <input type="number" value={c.quantity ?? 1} onChange={e => updateComponent(i, 'quantity', parseFloat(e.target.value) || 1)}
                  className="border border-gray-200 rounded px-2 py-1 text-sm text-center" placeholder="Cant." />
                <input value={c.description ?? ''} onChange={e => updateComponent(i, 'description', e.target.value)}
                  className="border border-gray-200 rounded px-2 py-1 text-sm" placeholder="Descripción" />
                <input value={c.notes ?? ''} onChange={e => updateComponent(i, 'notes', e.target.value)}
                  className="border border-gray-200 rounded px-2 py-1 text-sm" placeholder="Observaciones" />
                <button onClick={() => removeComponent(i)} className="text-gray-300 hover:text-red-500"><Trash2 size={14} /></button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Provider costs */}
      <div className="bg-white border border-gray-200 rounded-lg p-4 mb-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-bold text-gray-700">Costos de proveedores</h2>
          <button onClick={addCost} className="flex items-center gap-1 text-sm text-gray-600 hover:text-gray-900">
            <Plus size={14} /> Agregar costo
          </button>
        </div>
        {costs.length === 0 ? (
          <p className="text-sm text-gray-400 text-center py-2">Sin costos registrados</p>
        ) : (
          <div className="space-y-1">
            <div className="grid grid-cols-[1fr_140px_1fr_130px_32px] gap-2 text-xs text-gray-500 font-medium px-1">
              <div>Proveedor</div><div>Importe ($)</div><div>Notas</div><div>Estado</div><div></div>
            </div>
            {costs.map((c, i) => (
              <div key={i} className="grid grid-cols-[1fr_140px_1fr_130px_32px] gap-2 items-center">
                <select value={c.provider_id ?? ''} onChange={e => updateCost(i, 'provider_id', e.target.value)}
                  className="border border-gray-200 rounded px-2 py-1 text-sm">
                  <option value="">Elegir proveedor...</option>
                  {providers.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <input type="number" min="0" step="0.01" value={c.amount ?? 0}
                  onChange={e => updateCost(i, 'amount', parseFloat(e.target.value) || 0)}
                  className="border border-gray-200 rounded px-2 py-1 text-sm text-right" />
                <input value={c.notes ?? ''} onChange={e => updateCost(i, 'notes', e.target.value)}
                  placeholder="Detalle del trabajo" className="border border-gray-200 rounded px-2 py-1 text-sm" />
                <button onClick={() => updateCost(i, 'is_paid', !c.is_paid)}
                  className={`text-xs px-2 py-1.5 rounded-full font-medium transition-colors ${
                    c.is_paid ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
                  }`}>
                  {c.is_paid ? 'Pagado' : 'Adeudado'}
                </button>
                <button onClick={() => removeCost(i)} className="text-gray-300 hover:text-red-500"><Trash2 size={14} /></button>
              </div>
            ))}
            <div className="flex justify-end gap-4 pt-2 text-sm border-t border-gray-100 mt-2">
              <span className="text-red-600 font-medium">
                Adeudado: ${costs.filter(c => !c.is_paid).reduce((s, c) => s + (c.amount ?? 0), 0).toLocaleString('es-AR')}
              </span>
              <span className="text-gray-500">
                Total: ${costs.reduce((s, c) => s + (c.amount ?? 0), 0).toLocaleString('es-AR')}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Images */}
      <div className="bg-white border border-gray-200 rounded-lg p-4 mb-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-bold text-gray-700">Imágenes</h2>
          <label className="flex items-center gap-1 text-sm text-gray-600 hover:text-gray-900 cursor-pointer">
            <Upload size={14} /> Subir
            <input type="file" multiple accept="image/*" onChange={handleFileSelect} className="hidden" />
          </label>
        </div>
        <div className="flex flex-wrap gap-3">
          {existingImages.map(img => (
            <div key={img.id} className="relative group">
              <img src={getImageUrl(img.storage_path)} alt={img.label} className="w-24 h-24 object-cover rounded border border-gray-200" />
              <button onClick={() => markImageForDelete(img.id)}
                className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                <Trash2 size={12} />
              </button>
              {img.label && <div className="text-xs text-gray-500 mt-0.5 text-center truncate w-24">{img.label}</div>}
            </div>
          ))}
          {newFiles.map((nf, i) => (
            <div key={i} className="relative group">
              <img src={URL.createObjectURL(nf.file)} alt="" className="w-24 h-24 object-cover rounded border-2 border-dashed border-gray-300" />
              <button onClick={() => setNewFiles(prev => prev.filter((_, j) => j !== i))}
                className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                <Trash2 size={12} />
              </button>
              <input value={nf.label} onChange={e => setNewFiles(prev => prev.map((f, j) => j === i ? { ...f, label: e.target.value } : f))}
                placeholder="Etiqueta" className="w-24 text-xs border border-gray-200 rounded px-1 py-0.5 mt-1" />
            </div>
          ))}
        </div>
      </div>

      {/* Notes */}
      <div className="bg-white border border-gray-200 rounded-lg p-4 mb-4">
        <h2 className="text-sm font-bold text-gray-700 mb-3">Observaciones</h2>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-gray-500 mb-1">Observaciones generales</label>
            <textarea value={form.general_notes} onChange={e => setForm(f => ({ ...f, general_notes: e.target.value }))}
              rows={3} className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm" />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Observaciones internas</label>
            <textarea value={form.internal_notes} onChange={e => setForm(f => ({ ...f, internal_notes: e.target.value }))}
              rows={3} className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm" />
          </div>
        </div>
      </div>

      {/* Bottom save button */}
      <div className="flex justify-end mb-8">
        <button onClick={handleSubmit} disabled={saving} className="flex items-center gap-2 bg-gray-900 text-white px-5 py-2 rounded font-medium hover:bg-gray-800 disabled:opacity-50">
          <Save size={16} /> {saving ? 'Guardando...' : 'Guardar'}
        </button>
      </div>
    </div>
  )
}
