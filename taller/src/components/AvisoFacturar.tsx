import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { AlertTriangle, X, Landmark } from 'lucide-react'

interface Pend {
  id: string
  order_number: number | null
  cliente: string | null
  oc_fecha_facturacion: string | null
  work_orders: { vehicle_brand: string; vehicle_model: string; engine: string } | null
}

const toISO = (dt: Date) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
const KEY = 'carril_aviso_facturar'

export function AvisoFacturar() {
  const [items, setItems] = useState<Pend[]>([])
  const [show, setShow] = useState(false)

  useEffect(() => {
    (async () => {
      const hoyISO = toISO(new Date())
      let dismissed = ''
      try { dismissed = localStorage.getItem(KEY) || '' } catch { /* sin storage */ }
      const { data } = await supabase.from('muni_facturacion')
        .select('id, order_number, cliente, oc_fecha_facturacion, work_orders(vehicle_brand, vehicle_model, engine)')
        .eq('etapa', 'orden_compra')
        .not('oc_fecha_facturacion', 'is', null)
        .lte('oc_fecha_facturacion', hoyISO)
      const list = (data ?? []) as unknown as Pend[]
      setItems(list)
      if (list.length > 0 && dismissed !== hoyISO) setShow(true)
    })()
  }, [])

  function dismiss() {
    try { localStorage.setItem(KEY, toISO(new Date())) } catch { /* sin storage */ }
    setShow(false)
  }

  if (!show || items.length === 0) return null

  const nombre = (p: Pend) => {
    const v = p.work_orders ? [p.work_orders.vehicle_brand, p.work_orders.vehicle_model].filter(Boolean).join(' ') : ''
    const base = v || p.cliente || 'Trabajo'
    return p.work_orders?.engine ? `${base} / ${p.work_orders.engine}` : base
  }
  const hoyISO = toISO(new Date())

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[60] p-4" onClick={dismiss}>
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-md overflow-hidden" onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-2 bg-red-600 text-white px-4 py-3">
          <AlertTriangle size={18} className="shrink-0" />
          <span className="font-bold">Hay que facturar</span>
          <button onClick={dismiss} className="ml-auto text-white/80 hover:text-white"><X size={18} /></button>
        </div>
        <div className="p-4">
          <p className="text-sm text-gray-600 mb-3">
            {items.length === 1 ? 'Una orden de compra llegó a su fecha de facturación:' : `${items.length} órdenes de compra llegaron a su fecha de facturación:`}
          </p>
          <div className="space-y-2 max-h-72 overflow-y-auto">
            {items.map(p => {
              const vencido = (p.oc_fecha_facturacion ?? '') < hoyISO
              return (
                <div key={p.id} className="flex items-center gap-2 border border-gray-200 rounded-lg px-3 py-2">
                  <Landmark size={15} className="text-gray-400 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-gray-900 truncate">{nombre(p)}</div>
                    <div className="text-xs text-gray-500">OT #{p.order_number ?? '—'} · {p.cliente ?? ''}</div>
                  </div>
                  <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${vencido ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'}`}>
                    {vencido ? 'vencida' : 'hoy'}
                  </span>
                </div>
              )
            })}
          </div>
          <div className="flex justify-end gap-2 mt-4">
            <button onClick={dismiss} className="px-4 py-2 text-sm font-medium text-gray-600 hover:text-gray-900">Después</button>
            <Link to="/muni" onClick={dismiss} className="bg-gray-900 text-white px-5 py-2 rounded text-sm font-medium hover:bg-gray-800">
              Ir a facturar
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}
