import { useEffect, useState, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import type { WorkOrder, OrderStatus, DepositStatus, Provider } from '../types'
import { STATUS_LABELS, STATUS_COLORS, DEPOSIT_LABELS } from '../types'
import { useAuth } from '../contexts/AuthContext'
import { PIEZA_CHIP } from '../lib/piezas'
import { Plus, ChevronDown, ChevronRight, Search, Trash2, Edit, Filter, X, Image as ImageIcon, Printer, Phone, Car, Wrench, Truck, Package, MessageSquare, Lock } from 'lucide-react'

const ALL_STATUSES: OrderStatus[] = ['not_started', 'in_progress', 'finished', 'delivered', 'abandoned']

// Franja de color a la izquierda de cada orden, según su estado
const STATUS_BAR: Record<OrderStatus, string> = {
  not_started: 'bg-gray-300',
  in_progress: 'bg-blue-400',
  finished: 'bg-green-400',
  delivered: 'bg-purple-400',
  abandoned: 'bg-red-400',
}

export function Dashboard() {
  const { isAdmin } = useAuth()
  const [orders, setOrders] = useState<WorkOrder[]>([])
  const [loading, setLoading] = useState(true)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  // por defecto se muestran las órdenes en proceso; tocá el contador para ver todas
  const [statusFilter, setStatusFilter] = useState<OrderStatus | ''>('in_progress')
  const [depositFilter, setDepositFilter] = useState<DepositStatus | ''>('')
  const [providerFilter, setProviderFilter] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [showFilters, setShowFilters] = useState(false)
  const [counts, setCounts] = useState<Record<OrderStatus, number>>({ not_started: 0, in_progress: 0, finished: 0, delivered: 0, abandoned: 0 })
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null)
  const [providers, setProviders] = useState<Provider[]>([])

  const providerName = useCallback((id: string | null | undefined) => {
    if (!id) return null
    return providers.find(p => p.id === id)?.name ?? null
  }, [providers])

  useEffect(() => {
    supabase.from('providers').select('*').then(({ data }) => setProviders(data ?? []))
  }, [])

  const fetchOrders = useCallback(async () => {
    setLoading(true)
    let query = supabase
      .from('work_orders')
      .select('*, work_order_items(*), work_order_images(*), received_components(*), work_order_templates(template_id, templates(name)), provider_costs(*)')
      .order('updated_at', { ascending: false })

    if (statusFilter) query = query.eq('status', statusFilter)
    if (depositFilter) query = query.eq('deposit_status', depositFilter)
    if (dateFrom) query = query.gte('created_at', dateFrom)
    if (dateTo) query = query.lte('created_at', dateTo + 'T23:59:59')

    const { data } = await query
    let filtered = (data ?? []).map((o: Record<string, unknown>) => ({
      ...o,
      items: o.work_order_items,
      images: o.work_order_images,
      components: o.received_components,
      templates: o.work_order_templates,
      costs: o.provider_costs,
    })) as WorkOrder[]
    if (providerFilter) {
      filtered = filtered.filter(o =>
        o.provider_id === providerFilter ||
        (o.costs ?? []).some(c => c.provider_id === providerFilter) ||
        (o.items ?? []).some(i => i.provider_id === providerFilter)
      )
    }
    if (search) {
      const s = search.toLowerCase()
      filtered = filtered.filter(o =>
        o.client_name.toLowerCase().includes(s) ||
        o.vehicle_brand.toLowerCase().includes(s) ||
        o.vehicle_model.toLowerCase().includes(s) ||
        o.engine.toLowerCase().includes(s) ||
        String(o.order_number).includes(s) ||
        o.budget_number.toLowerCase().includes(s) ||
        (o.piezas ?? []).some(p => p.toLowerCase().includes(s))
      )
    }
    setOrders(filtered)
    setLoading(false)
  }, [statusFilter, depositFilter, dateFrom, dateTo, search, providerFilter])

  const fetchCounts = useCallback(async () => {
    const { data } = await supabase.from('work_orders').select('status')
    if (!data) return
    const c = { not_started: 0, in_progress: 0, finished: 0, delivered: 0, abandoned: 0 }
    data.forEach(o => { c[o.status as OrderStatus]++ })
    setCounts(c)
  }, [])

  useEffect(() => { fetchOrders(); fetchCounts() }, [fetchOrders, fetchCounts])

  const changeStatus = async (id: string, status: OrderStatus) => {
    await supabase.from('work_orders').update({ status }).eq('id', id)
    fetchOrders()
    fetchCounts()
  }

  const deleteOrder = async (id: string) => {
    const order = orders.find(o => o.id === id)
    if (order?.images) {
      const paths = order.images.map(img => img.storage_path)
      if (paths.length) await supabase.storage.from('order-images').remove(paths)
    }
    await supabase.from('work_orders').delete().eq('id', id)
    setDeleteConfirm(null)
    fetchOrders()
    fetchCounts()
  }

  const getImageUrl = (path: string) => {
    const { data } = supabase.storage.from('order-images').getPublicUrl(path)
    return data.publicUrl
  }

  const formatDate = (d: string) => new Date(d).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: '2-digit' })
  const formatDateLong = (d: string) => new Date(d).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' })
  const formatRelative = (d: string) => {
    const days = Math.floor((Date.now() - new Date(d).getTime()) / 86400000)
    if (days <= 0) return 'hoy'
    if (days === 1) return 'ayer'
    if (days < 7) return `hace ${days} días`
    return formatDate(d)
  }

  const printOrder = (order: WorkOrder) => {
    const services = (order.items ?? []).filter(i => i.type === 'service').sort((a, b) => a.sort_order - b.sort_order)
    const parts = (order.items ?? []).filter(i => i.type === 'part').sort((a, b) => a.sort_order - b.sort_order)
    const vehicle = [order.vehicle_brand, order.vehicle_model, order.vehicle_year].filter(Boolean).join(' ')

    // la orden impresa va al proveedor: no mostrar importes cotizados
    const sinPrecios = (s: string) => s
      .replace(/\$\s*[\d.,]+(\s*c\/u)?/g, '')
      .replace(/\s*·\s*$/, '').replace(/^\s*·\s*/, '')
      .trim()

    const itemRow = (item: { description: string; quantity: number; brand: string; measure: string; notes: string; is_applicable: boolean; provider_id: string | null }) => `
      <tr style="${item.is_applicable ? '' : 'opacity:0.35;text-decoration:line-through;'}">
        <td style="padding:4px 8px;border-bottom:1px solid #eee;">${item.description}</td>
        <td style="padding:4px 8px;border-bottom:1px solid #eee;text-align:center;">${item.quantity}</td>
        <td style="padding:4px 8px;border-bottom:1px solid #eee;">${item.brand}</td>
        <td style="padding:4px 8px;border-bottom:1px solid #eee;">${item.measure}</td>
        <td style="padding:4px 8px;border-bottom:1px solid #eee;font-size:11px;">${providerName(item.provider_id) ?? ''}</td>
        <td style="padding:4px 8px;border-bottom:1px solid #eee;font-size:11px;color:#666;">${sinPrecios(item.notes)}</td>
      </tr>`

    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>OT #${order.order_number} - ${order.client_name}</title>
      <style>
        @media print { body { margin: 0; } @page { margin: 15mm; } }
        body { font-family: Arial, sans-serif; font-size: 13px; color: #222; max-width: 800px; margin: 0 auto; }
        .header { display: flex; align-items: center; justify-content: space-between; border-bottom: 2px solid #1a1a2e; padding-bottom: 12px; margin-bottom: 16px; }
        .header img { height: 50px; }
        .header .ot { font-size: 22px; font-weight: bold; color: #1a1a2e; }
        .info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 24px; margin-bottom: 16px; }
        .info-grid div { display: flex; gap: 6px; }
        .info-grid .label { color: #666; min-width: 100px; }
        .info-grid .value { font-weight: 600; }
        h3 { font-size: 13px; text-transform: uppercase; color: #1a1a2e; border-bottom: 1px solid #ccc; padding-bottom: 4px; margin: 16px 0 8px; }
        table { width: 100%; border-collapse: collapse; font-size: 12px; }
        th { text-align: left; padding: 4px 8px; background: #f3f4f6; border-bottom: 2px solid #ddd; font-size: 11px; color: #555; }
        .notes-section { margin-top: 16px; padding: 10px; background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 4px; }
        .notes-section h4 { margin: 0 0 6px; font-size: 12px; color: #666; text-transform: uppercase; }
        .notes-section p { margin: 0; white-space: pre-wrap; }
        .components { margin-top: 12px; }
        .footer { margin-top: 40px; display: flex; justify-content: space-between; }
        .footer div { border-top: 1px solid #333; width: 200px; text-align: center; padding-top: 4px; font-size: 11px; color: #666; }
        .badge { display: inline-block; padding: 2px 8px; border-radius: 10px; font-size: 11px; font-weight: 600; }
        .badge-deposit { background: #dcfce7; color: #166534; }
        .badge-no-deposit { background: #fef9c3; color: #854d0e; }
      </style></head><body>
      <div class="header">
        <img src="/logo.png" alt="Carril Motor" />
        <div style="text-align:right;">
          <div class="ot">ORDEN DE TRABAJO #${order.order_number}</div>
          <div style="font-size:12px;color:#666;">Fecha: ${formatDateLong(order.created_at)}</div>
        </div>
      </div>
      <div class="info-grid">
        <div><span class="label">Cliente:</span><span class="value">${order.client_name}</span></div>
        <div><span class="label">Teléfono:</span><span class="value">${order.client_phone || '—'}</span></div>
        <div><span class="label">Vehículo:</span><span class="value">${vehicle || '—'}</span></div>
        <div><span class="label">Motor:</span><span class="value">${order.engine || '—'}</span></div>
        <div><span class="label">Presupuesto:</span><span class="value">${order.budget_number ? '#' + order.budget_number : '—'}</span></div>
        <div><span class="label">Seña:</span><span class="badge ${order.deposit_status === 'with_deposit' ? 'badge-deposit' : 'badge-no-deposit'}">${DEPOSIT_LABELS[order.deposit_status]}</span></div>
        <div><span class="label">Estado:</span><span class="value">${STATUS_LABELS[order.status]}</span></div>
        <div><span class="label">Últ. modif.:</span><span class="value">${formatDateLong(order.updated_at)}</span></div>
        <div><span class="label">Proveedor:</span><span class="value">${providerName(order.provider_id) ?? 'Sin asignar'}</span></div>
      </div>

      ${services.length ? `<h3>Servicios</h3>
      <table><tr><th>Descripción</th><th>Cant.</th><th>Marca</th><th>Medida</th><th>Proveedor</th><th>Obs.</th></tr>
      ${services.map(itemRow).join('')}</table>` : ''}

      ${parts.length ? `<h3>Repuestos</h3>
      <table><tr><th>Descripción</th><th>Cant.</th><th>Marca</th><th>Medida</th><th>Proveedor</th><th>Obs.</th></tr>
      ${parts.map(itemRow).join('')}</table>` : ''}

      ${(order.components ?? []).length ? `<h3>Componentes recibidos</h3>
      <div class="components">${order.components!.map(c => `<div style="padding:2px 0;">× ${c.quantity} ${c.description}${c.notes ? ' <span style="color:#666;font-size:11px;">— ' + c.notes + '</span>' : ''}</div>`).join('')}</div>` : ''}

      ${order.general_notes ? `<div class="notes-section"><h4>Observaciones generales</h4><p>${order.general_notes}</p></div>` : ''}

      <div class="footer">
        <div>Firma del cliente</div>
        <div>Firma del taller</div>
      </div>
    </body></html>`

    const win = window.open('', '_blank')
    if (win) {
      win.document.write(html)
      win.document.close()
      win.onload = () => win.print()
    }
  }

  return (
    <div>
      {/* Counters */}
      <div className="grid grid-cols-5 gap-3 mb-6">
        {ALL_STATUSES.map(s => (
          <button
            key={s}
            onClick={() => setStatusFilter(statusFilter === s ? '' : s)}
            className={`rounded-lg p-3 text-center transition-all border-2 ${
              statusFilter === s ? 'border-gray-800 shadow-md' : 'border-transparent'
            } ${STATUS_COLORS[s]}`}
          >
            <div className="text-2xl font-bold">{counts[s]}</div>
            <div className="text-xs font-medium">{STATUS_LABELS[s]}</div>
          </button>
        ))}
      </div>

      {/* Search + actions bar */}
      <div className="flex items-center gap-3 mb-4">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Buscar por cliente, vehículo, motor, nro orden, presupuesto..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded text-sm focus:outline-none focus:ring-2 focus:ring-gray-800"
          />
        </div>
        <button
          onClick={() => setShowFilters(!showFilters)}
          className={`relative flex items-center gap-1 px-3 py-2 border rounded text-sm ${
            showFilters ? 'bg-gray-800 text-white border-gray-800'
            : (providerFilter || depositFilter || dateFrom || dateTo) ? 'border-orange-400 text-orange-700 bg-orange-50'
            : 'border-gray-300 text-gray-600 hover:bg-gray-50'
          }`}
        >
          <Filter size={14} /> Filtros
          {!showFilters && (providerFilter || depositFilter || dateFrom || dateTo) && (
            <span className="w-1.5 h-1.5 rounded-full bg-orange-500" />
          )}
        </button>
        <Link
          to="/orders/new"
          className="flex items-center gap-1 bg-gray-900 text-white px-4 py-2 rounded text-sm font-medium hover:bg-gray-800"
        >
          <Plus size={16} /> Nueva orden
        </Link>
      </div>

      {/* Filters */}
      {showFilters && (
        <div className="flex items-center gap-3 mb-4 p-3 bg-white border border-gray-200 rounded-lg flex-wrap">
          <select
            value={providerFilter}
            onChange={e => setProviderFilter(e.target.value)}
            className={`border rounded px-2 py-1.5 text-sm ${providerFilter ? 'border-orange-400 text-orange-700 font-medium' : 'border-gray-300'}`}
          >
            <option value="">Proveedor: Todos</option>
            {[...providers].filter(p => p.is_active !== false).sort((a, b) => a.name.localeCompare(b.name)).map(p => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
          <select
            value={depositFilter}
            onChange={e => setDepositFilter(e.target.value as DepositStatus | '')}
            className="border border-gray-300 rounded px-2 py-1.5 text-sm"
          >
            <option value="">Seña: Todas</option>
            <option value="with_deposit">Con seña</option>
            <option value="without_deposit">Sin seña</option>
          </select>
          <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} className="border border-gray-300 rounded px-2 py-1.5 text-sm" placeholder="Desde" />
          <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} className="border border-gray-300 rounded px-2 py-1.5 text-sm" placeholder="Hasta" />
          <button
            onClick={() => { setStatusFilter(''); setDepositFilter(''); setProviderFilter(''); setDateFrom(''); setDateTo(''); setSearch('') }}
            className="text-sm text-gray-500 hover:text-gray-700 flex items-center gap-1"
          >
            <X size={14} /> Limpiar
          </button>
        </div>
      )}

      {/* Order list */}
      {loading ? (
        <div className="text-center text-gray-500 py-12">Cargando órdenes...</div>
      ) : orders.length === 0 ? (
        <div className="text-center text-gray-500 py-12">No hay órdenes</div>
      ) : (
        <div className="bg-white border border-gray-200 rounded-lg divide-y divide-gray-100 overflow-hidden">
          {orders.map(order => {
            const expanded = expandedId === order.id
            const services = order.items?.filter(i => i.type === 'service') ?? []
            const parts = order.items?.filter(i => i.type === 'part') ?? []
            const vehicle = [order.vehicle_brand, order.vehicle_model, order.vehicle_year].filter(Boolean).join(' ')
            const prov = providerName(order.provider_id)
            return (
              <div key={order.id}>
                <div className="flex items-stretch hover:bg-gray-50">
                {/* Franja de estado */}
                <div className={`w-1.5 shrink-0 ${STATUS_BAR[order.status]}`} />
                {/* Collapsed row (2 líneas) */}
                <div
                  className="flex-1 min-w-0 flex items-center gap-3 px-3 py-2.5 cursor-pointer"
                  onClick={() => setExpandedId(expanded ? null : order.id)}
                >
                  {expanded ? <ChevronDown size={16} className="text-gray-400 shrink-0" /> : <ChevronRight size={16} className="text-gray-400 shrink-0" />}
                  <div className="min-w-0 flex-1">
                    {/* Línea 1 (protagonista): cliente — vehículo / motor, con resaltado difuminado */}
                    <div className="flex items-baseline gap-x-2 gap-y-0.5 flex-wrap rounded-lg px-2.5 py-1 -ml-1 bg-gradient-to-r from-orange-100/80 via-amber-50/50 to-transparent">
                      <span className="font-mono text-[11px] text-gray-400 shrink-0">#{order.order_number}</span>
                      <span className="font-semibold text-gray-900 text-[15px] leading-tight">{order.client_name || 'Sin nombre'}</span>
                      {vehicle && (
                        <span className="inline-flex items-baseline gap-1.5 text-[15px] min-w-0">
                          <span className="text-gray-300 font-normal">—</span>
                          <Car size={13} className="shrink-0 text-gray-400 self-center" />
                          <span className="font-medium text-gray-700 truncate">{vehicle}</span>
                          {order.engine && (
                            <>
                              <span className="text-gray-300">/</span>
                              <span className="font-semibold text-blue-700 whitespace-nowrap">{order.engine}</span>
                            </>
                          )}
                        </span>
                      )}
                      <span className={`ml-auto shrink-0 text-[11px] px-2 py-0.5 rounded-full font-medium ${STATUS_COLORS[order.status]}`}>
                        {STATUS_LABELS[order.status]}
                      </span>
                    </div>
                    {/* Línea 2 (tranquila): seña · piezas · proveedor · ppto */}
                    <div className="flex items-center gap-x-2.5 gap-y-1 text-xs text-gray-500 mt-1.5 flex-wrap">
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${order.deposit_status === 'with_deposit' ? 'bg-green-500' : 'bg-yellow-400'}`} />
                        {order.deposit_status === 'with_deposit' ? 'con seña' : 'sin seña'}
                      </span>
                      {order.piezas?.map(p => (
                        <span key={p} className={`text-[11px] px-2 py-0.5 rounded font-medium ${PIEZA_CHIP}`}>{p}</span>
                      ))}
                      {prov && (
                        <span className="inline-flex items-center gap-1 text-orange-700 whitespace-nowrap">
                          <Truck size={12} className="shrink-0" />{prov}
                        </span>
                      )}
                      {order.budget_number && <span className="whitespace-nowrap">Ppto #{order.budget_number}</span>}
                    </div>
                    {/* Observación de la orden (si tiene) */}
                    {order.general_notes && (
                      <div className="flex items-center gap-1 text-xs text-amber-700 mt-1 min-w-0" title={order.general_notes}>
                        <MessageSquare size={12} className="shrink-0 text-amber-500" />
                        <span className="truncate">{order.general_notes}</span>
                      </div>
                    )}
                  </div>
                  <span className="text-xs text-gray-400 shrink-0 whitespace-nowrap" title={formatDateLong(order.created_at)}>
                    {formatRelative(order.created_at)}
                  </span>
                </div>
                {/* Acciones */}
                <div className="flex items-center gap-1 pr-3 shrink-0" onClick={e => e.stopPropagation()}>
                  <button onClick={() => printOrder(order)} className="p-1.5 text-gray-400 hover:text-gray-700 rounded hover:bg-gray-100" title="Imprimir">
                    <Printer size={14} />
                  </button>
                  <Link to={`/orders/${order.id}`} className="p-1.5 text-gray-400 hover:text-gray-700 rounded hover:bg-gray-100" title="Editar">
                    <Edit size={14} />
                  </Link>
                  {isAdmin && (
                    deleteConfirm === order.id ? (
                      <div className="flex items-center gap-1">
                        <button onClick={() => deleteOrder(order.id)} className="text-xs bg-red-600 text-white px-2 py-1 rounded">Confirmar</button>
                        <button onClick={() => setDeleteConfirm(null)} className="text-xs text-gray-500 px-2 py-1">Cancelar</button>
                      </div>
                    ) : (
                      <button onClick={() => setDeleteConfirm(order.id)} className="p-1.5 text-gray-400 hover:text-red-600 rounded hover:bg-gray-100" title="Eliminar">
                        <Trash2 size={14} />
                      </button>
                    )
                  )}
                </div>
                </div>

                {/* Expanded detail */}
                {expanded && (
                  <div className="px-4 pb-5 pt-4 bg-gray-50/70 border-t border-gray-200">
                    {/* Info cards row */}
                    <div className="grid grid-cols-3 gap-3 mb-4">
                      <div className="bg-white border border-gray-200 rounded-lg p-3">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-gray-400 uppercase mb-2">
                          <Phone size={12} /> Cliente
                        </div>
                        <div className="text-sm font-semibold text-gray-900">{order.client_name}</div>
                        <div className="text-sm text-gray-500">{order.client_phone || 'Sin teléfono'}</div>
                        <div className="text-xs text-gray-400 mt-1.5">
                          Ppto: {order.budget_number ? `#${order.budget_number}` : '—'} · {DEPOSIT_LABELS[order.deposit_status]}
                        </div>
                      </div>
                      <div className="bg-white border border-gray-200 rounded-lg p-3">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-gray-400 uppercase mb-2">
                          <Car size={12} /> Vehículo / Motor
                        </div>
                        <div className="text-sm font-semibold text-gray-900">{[order.vehicle_brand, order.vehicle_model, order.vehicle_year].filter(Boolean).join(' ') || '—'}</div>
                        <div className="text-sm text-gray-500">{order.engine || 'Motor sin especificar'}</div>
                        <div className="text-xs text-gray-400 mt-1.5">
                          Creada {formatDate(order.created_at)} · Modif. {formatDate(order.updated_at)}
                        </div>
                      </div>
                      <div className="bg-white border border-gray-200 rounded-lg p-3">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-gray-400 uppercase mb-2">
                          <Truck size={12} /> Proveedor
                        </div>
                        <div className="text-sm font-semibold text-gray-900">{providerName(order.provider_id) ?? 'Sin asignar'}</div>
                        {(order.costs?.length ?? 0) > 0 && (
                          <div className="text-sm mt-1">
                            {order.costs!.some(c => !c.is_paid) ? (
                              <span className="text-red-600 font-bold">
                                Adeudado: ${order.costs!.filter(c => !c.is_paid).reduce((s, c) => s + c.amount, 0).toLocaleString('es-AR')}
                              </span>
                            ) : (
                              <span className="text-green-600 font-medium">✓ Pagado</span>
                            )}
                          </div>
                        )}
                        <div className="text-xs text-gray-400 mt-1.5">
                          {(order.items ?? []).some(i => i.provider_id && i.provider_id !== order.provider_id)
                            ? 'Algunos ítems van a otros proveedores'
                            : 'Todos los ítems al proveedor principal'}
                        </div>
                      </div>
                    </div>

                    {/* Status change */}
                    <div className="flex items-center gap-2 mb-4 bg-white border border-gray-200 rounded-lg px-3 py-2.5">
                      <span className="text-xs font-bold text-gray-400 uppercase mr-1">Estado</span>
                      {ALL_STATUSES.map(s => (
                        <button
                          key={s}
                          onClick={() => changeStatus(order.id, s)}
                          className={`text-xs px-3 py-1.5 rounded-full font-medium transition-all ${
                            order.status === s ? STATUS_COLORS[s] + ' ring-2 ring-offset-1 ring-gray-400' : 'bg-gray-100 text-gray-400 hover:bg-gray-200 hover:text-gray-600'
                          }`}
                        >
                          {STATUS_LABELS[s]}
                        </button>
                      ))}
                    </div>

                    {/* Items: services & parts side by side */}
                    {(services.length > 0 || parts.length > 0) && (
                      <div className="grid grid-cols-2 gap-3 mb-3">
                        {services.length > 0 && (
                          <div className="bg-white border border-gray-200 rounded-lg p-3">
                            <div className="flex items-center gap-1.5 text-xs font-bold text-blue-600 uppercase mb-2">
                              <Wrench size={12} /> Servicios
                              <span className="text-gray-400 font-normal normal-case">
                                ({services.filter(i => i.is_applicable).length} de {services.length})
                              </span>
                            </div>
                            <div className="divide-y divide-gray-50">
                              {services.sort((a, b) => a.sort_order - b.sort_order).map(item => (
                                <div key={item.id} className={`flex items-center gap-2 text-sm py-1.5 ${item.is_applicable ? '' : 'opacity-35'}`}>
                                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${item.is_applicable ? 'bg-blue-500' : 'bg-gray-300'}`} />
                                  <span className={`flex-1 ${item.is_applicable ? 'text-gray-800' : 'line-through text-gray-500'}`}>{item.description}</span>
                                  {item.provider_id && item.provider_id !== order.provider_id && (
                                    <span className="text-[10px] px-1.5 py-0.5 bg-orange-50 text-orange-600 rounded font-medium">{providerName(item.provider_id)}</span>
                                  )}
                                  {item.notes && <span className="text-gray-400 italic text-xs truncate max-w-32">{item.notes}</span>}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                        {parts.length > 0 && (
                          <div className="bg-white border border-gray-200 rounded-lg p-3">
                            <div className="flex items-center gap-1.5 text-xs font-bold text-amber-600 uppercase mb-2">
                              <Package size={12} /> Repuestos
                              <span className="text-gray-400 font-normal normal-case">
                                ({parts.filter(i => i.is_applicable).length} de {parts.length})
                              </span>
                            </div>
                            <div className="divide-y divide-gray-50">
                              {parts.sort((a, b) => a.sort_order - b.sort_order).map(item => (
                                <div key={item.id} className={`flex items-center gap-2 text-sm py-1.5 ${item.is_applicable ? '' : 'opacity-35'}`}>
                                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${item.is_applicable ? 'bg-amber-500' : 'bg-gray-300'}`} />
                                  <span className={`flex-1 ${item.is_applicable ? 'text-gray-800' : 'line-through text-gray-500'}`}>{item.description}</span>
                                  {item.quantity > 0 && item.quantity !== 1 && <span className="text-xs text-gray-500 font-medium">×{item.quantity}</span>}
                                  {item.brand && <span className="text-xs text-gray-400">{item.brand}</span>}
                                  {item.measure && <span className="text-[10px] px-1.5 py-0.5 bg-gray-100 text-gray-500 rounded">{item.measure}</span>}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Components + Images row */}
                    {((order.components?.length ?? 0) > 0 || (order.images?.length ?? 0) > 0) && (
                      <div className="grid grid-cols-2 gap-3 mb-3">
                        {(order.components?.length ?? 0) > 0 && (
                          <div className="bg-white border border-gray-200 rounded-lg p-3">
                            <div className="flex items-center gap-1.5 text-xs font-bold text-gray-400 uppercase mb-2">
                              <Package size={12} /> Componentes recibidos
                            </div>
                            {order.components!.map(c => (
                              <div key={c.id} className="text-sm text-gray-700 py-0.5">
                                <span className="font-medium">×{c.quantity}</span> {c.description}
                                {c.notes && <span className="text-gray-400 italic text-xs"> — {c.notes}</span>}
                              </div>
                            ))}
                          </div>
                        )}
                        {(order.images?.length ?? 0) > 0 && (
                          <div className="bg-white border border-gray-200 rounded-lg p-3">
                            <div className="flex items-center gap-1.5 text-xs font-bold text-gray-400 uppercase mb-2">
                              <ImageIcon size={12} /> Imágenes ({order.images!.length})
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {order.images!.map(img => (
                                <a key={img.id} href={getImageUrl(img.storage_path)} target="_blank" rel="noopener" className="block group">
                                  <img src={getImageUrl(img.storage_path)} alt={img.label} className="w-16 h-16 object-cover rounded border border-gray-200 group-hover:ring-2 ring-gray-400 transition-all" />
                                  {img.label && <div className="text-[10px] text-gray-500 mt-0.5 text-center truncate w-16">{img.label}</div>}
                                </a>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Notes */}
                    {(order.general_notes || order.internal_notes) && (
                      <div className="grid grid-cols-2 gap-3">
                        {order.general_notes && (
                          <div className="bg-white border border-gray-200 rounded-lg p-3">
                            <div className="flex items-center gap-1.5 text-xs font-bold text-gray-400 uppercase mb-1.5">
                              <MessageSquare size={12} /> Observaciones
                            </div>
                            <p className="text-sm text-gray-700 whitespace-pre-wrap">{order.general_notes}</p>
                          </div>
                        )}
                        {order.internal_notes && (
                          <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3">
                            <div className="flex items-center gap-1.5 text-xs font-bold text-yellow-600 uppercase mb-1.5">
                              <Lock size={12} /> Observaciones internas
                            </div>
                            <p className="text-sm text-gray-700 whitespace-pre-wrap">{order.internal_notes}</p>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Quick actions */}
                    <div className="flex items-center gap-2 mt-4">
                      <Link to={`/orders/${order.id}`} className="flex items-center gap-1.5 bg-gray-900 text-white px-4 py-2 rounded text-sm font-medium hover:bg-gray-800">
                        <Edit size={14} /> Editar orden
                      </Link>
                      <button onClick={() => printOrder(order)} className="flex items-center gap-1.5 bg-white border border-gray-300 text-gray-700 px-4 py-2 rounded text-sm font-medium hover:bg-gray-50">
                        <Printer size={14} /> Imprimir
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
