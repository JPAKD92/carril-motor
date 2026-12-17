import { useEffect, useState, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { DollarSign, Check, Undo2, Coins, X } from 'lucide-react'

interface CostRow {
  id: string
  amount: number
  is_paid: boolean
  paid_amount: number | null
  notes: string
  created_at: string
  provider_id: string
  work_order_id: string
  providers: { name: string } | null
  work_orders: { order_number: number; client_name: string; vehicle_brand: string; vehicle_model: string } | null
}

type Tab = 'owed' | 'paid' | 'all'

const pagado = (r: CostRow) => (r.is_paid ? r.amount : (r.paid_amount ?? 0))
const saldo = (r: CostRow) => Math.max(0, r.amount - pagado(r))

export function Payments() {
  const [rows, setRows] = useState<CostRow[]>([])
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<Tab>('owed')
  const [payModal, setPayModal] = useState<{ row: CostRow; monto: string } | null>(null)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    const { data } = await supabase
      .from('provider_costs')
      .select('*, providers(name), work_orders(order_number, client_name, vehicle_brand, vehicle_model)')
      .order('created_at', { ascending: false })
    setRows((data as CostRow[]) ?? [])
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  const marcarPagado = async (row: CostRow) => {
    await supabase.from('provider_costs').update({ is_paid: true, paid_amount: row.amount }).eq('id', row.id)
    load()
  }

  const deshacer = async (row: CostRow) => {
    await supabase.from('provider_costs').update({ is_paid: false, paid_amount: 0 }).eq('id', row.id)
    load()
  }

  async function registrarParcial() {
    if (!payModal) return
    const row = payModal.row
    const monto = parseFloat(payModal.monto.replace(/\./g, '').replace(',', '.'))
    const restante = saldo(row)
    if (!monto || monto <= 0) { alert('Ingresá un monto válido'); return }
    if (monto > restante + 0.5) { alert(`El pago no puede superar el saldo de ${fmt(restante)}.`); return }
    setSaving(true)
    const nuevoPagado = (row.paid_amount ?? 0) + monto
    const quedaPago = nuevoPagado >= row.amount - 0.5
    const { error } = await supabase.from('provider_costs')
      .update({ paid_amount: quedaPago ? row.amount : nuevoPagado, is_paid: quedaPago })
      .eq('id', row.id)
    setSaving(false)
    if (error) { alert('Error al registrar el pago: ' + error.message); return }
    setPayModal(null)
    load()
  }

  const filtered = rows.filter(r => tab === 'all' ? true : tab === 'owed' ? !r.is_paid : r.is_paid)

  // Agrupar por proveedor
  const byProvider = new Map<string, { name: string; rows: CostRow[]; owed: number; total: number }>()
  filtered.forEach(r => {
    const key = r.provider_id
    if (!byProvider.has(key)) {
      byProvider.set(key, { name: r.providers?.name ?? 'Sin proveedor', rows: [], owed: 0, total: 0 })
    }
    const g = byProvider.get(key)!
    g.rows.push(r)
    g.total += r.amount
    if (!r.is_paid) g.owed += saldo(r)
  })

  const totalOwed = rows.filter(r => !r.is_paid).reduce((s, r) => s + saldo(r), 0)
  const totalPaid = rows.reduce((s, r) => s + pagado(r), 0)

  const fmt = (n: number) => '$' + Math.round(n).toLocaleString('es-AR')
  const fmtDate = (d: string) => new Date(d).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: '2-digit' })

  if (loading) return <div className="text-center text-gray-500 py-12">Cargando...</div>

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl font-bold text-gray-900">Pagos a proveedores</h1>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 gap-3 mb-6">
        <div className="bg-red-50 border border-red-100 rounded-lg p-4">
          <div className="text-xs font-bold text-red-500 uppercase mb-1">Total adeudado</div>
          <div className="text-2xl font-bold text-red-700">{fmt(totalOwed)}</div>
        </div>
        <div className="bg-green-50 border border-green-100 rounded-lg p-4">
          <div className="text-xs font-bold text-green-600 uppercase mb-1">Total pagado</div>
          <div className="text-2xl font-bold text-green-700">{fmt(totalPaid)}</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 mb-4">
        {([['owed', 'Adeudados'], ['paid', 'Pagados'], ['all', 'Todos']] as [Tab, string][]).map(([t, label]) => (
          <button key={t} onClick={() => setTab(t)}
            className={`px-4 py-2 rounded text-sm font-medium transition-colors ${
              tab === t ? 'bg-gray-900 text-white' : 'bg-white border border-gray-300 text-gray-600 hover:bg-gray-50'
            }`}>
            {label}
          </button>
        ))}
      </div>

      {byProvider.size === 0 ? (
        <div className="text-center text-gray-500 py-12">
          {tab === 'owed' ? 'No hay deudas pendientes 🎉' : 'Sin registros'}
        </div>
      ) : (
        <div className="space-y-4">
          {[...byProvider.entries()].map(([pid, group]) => (
            <div key={pid} className="bg-white border border-gray-200 rounded-lg overflow-hidden">
              <div className="flex items-center justify-between px-4 py-2.5 bg-gray-50 border-b border-gray-200">
                <span className="font-bold text-gray-900 flex items-center gap-2">
                  <DollarSign size={15} className="text-gray-400" />
                  {group.name}
                </span>
                <div className="flex items-center gap-4 text-sm">
                  {group.owed > 0 && <span className="text-red-600 font-bold">Debe: {fmt(group.owed)}</span>}
                  <span className="text-gray-400">Total: {fmt(group.total)}</span>
                </div>
              </div>
              <div className="divide-y divide-gray-50">
                {group.rows.map(row => {
                  const parcial = !row.is_paid && (row.paid_amount ?? 0) > 0
                  return (
                    <div key={row.id} className="flex items-center px-4 py-2.5 gap-4 text-sm">
                      <Link to={`/orders/${row.work_order_id}`} className="font-mono font-bold text-gray-700 w-12 hover:underline">
                        #{row.work_orders?.order_number ?? '—'}
                      </Link>
                      <span className="w-40 truncate font-medium text-gray-800">{row.work_orders?.client_name ?? '—'}</span>
                      <span className="w-40 truncate text-gray-500">
                        {[row.work_orders?.vehicle_brand, row.work_orders?.vehicle_model].filter(Boolean).join(' ') || '—'}
                      </span>
                      <span className="flex-1 truncate text-gray-400 text-xs">{row.notes}</span>
                      <span className="text-gray-400 text-xs w-16">{fmtDate(row.created_at)}</span>
                      <span className="w-28 text-right">
                        <span className={`font-bold ${row.is_paid ? 'text-gray-400' : 'text-red-600'}`}>
                          {row.is_paid ? fmt(row.amount) : fmt(saldo(row))}
                        </span>
                        {parcial && (
                          <div className="text-[11px] text-gray-400 font-normal">
                            Pagó {fmt(row.paid_amount ?? 0)} de {fmt(row.amount)}
                          </div>
                        )}
                      </span>
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium w-20 text-center ${
                        row.is_paid ? 'bg-green-100 text-green-700' : parcial ? 'bg-amber-100 text-amber-700' : 'bg-red-100 text-red-700'
                      }`}>
                        {row.is_paid ? 'Pagado' : parcial ? 'Parcial' : 'Adeudado'}
                      </span>
                      <div className="flex items-center gap-1.5 w-56 justify-end">
                        {row.is_paid ? (
                          <button onClick={() => deshacer(row)}
                            className="flex items-center gap-1 text-xs px-3 py-1.5 rounded font-medium bg-gray-100 text-gray-500 hover:bg-gray-200">
                            <Undo2 size={12} /> Deshacer
                          </button>
                        ) : (
                          <>
                            <button onClick={() => setPayModal({ row, monto: '' })}
                              className="flex items-center gap-1 text-xs px-3 py-1.5 rounded font-medium border border-gray-300 text-gray-700 hover:bg-gray-50">
                              <Coins size={12} /> Parcial
                            </button>
                            <button onClick={() => marcarPagado(row)}
                              className="flex items-center gap-1 text-xs px-3 py-1.5 rounded font-medium bg-green-600 text-white hover:bg-green-700">
                              <Check size={12} /> {parcial ? 'Saldar' : 'Marcar pagado'}
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {payModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-40 p-4" onClick={() => setPayModal(null)}>
          <div className="bg-white rounded-lg shadow-xl w-full max-w-sm p-5" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-bold text-gray-900">Pago parcial</h2>
              <button onClick={() => setPayModal(null)} className="text-gray-400 hover:text-gray-600"><X size={18} /></button>
            </div>

            <div className="bg-gray-50 rounded p-3 mb-3 text-sm space-y-0.5">
              <div className="font-medium text-gray-900">
                {payModal.row.providers?.name} · #{payModal.row.work_orders?.order_number ?? '—'}
              </div>
              <div className="flex justify-between text-gray-500 text-xs">
                <span>Costo total</span><span className="font-medium text-gray-700">{fmt(payModal.row.amount)}</span>
              </div>
              {(payModal.row.paid_amount ?? 0) > 0 && (
                <div className="flex justify-between text-gray-500 text-xs">
                  <span>Ya pagado</span><span className="font-medium text-green-700">{fmt(payModal.row.paid_amount ?? 0)}</span>
                </div>
              )}
              <div className="flex justify-between text-xs pt-1 border-t border-gray-200 mt-1">
                <span className="text-gray-500">Saldo</span><span className="font-bold text-red-600">{fmt(saldo(payModal.row))}</span>
              </div>
            </div>

            <label className="block text-xs text-gray-500 mb-1">Monto que pagás ahora</label>
            <input type="text" inputMode="decimal" autoFocus value={payModal.monto}
              onChange={e => setPayModal(m => m ? { ...m, monto: e.target.value } : m)}
              onKeyDown={e => { if (e.key === 'Enter') registrarParcial() }}
              placeholder={`Máx. ${fmt(saldo(payModal.row))}`}
              className="w-full border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-gray-800 mb-2" />
            <div className="flex gap-1.5 mb-4">
              <button onClick={() => setPayModal(m => m ? { ...m, monto: String(Math.round(saldo(m.row) / 2)) } : m)}
                className="text-xs px-2 py-1 rounded border border-gray-200 text-gray-500 hover:bg-gray-50">Mitad</button>
              <button onClick={() => setPayModal(m => m ? { ...m, monto: String(Math.round(saldo(m.row))) } : m)}
                className="text-xs px-2 py-1 rounded border border-gray-200 text-gray-500 hover:bg-gray-50">Todo el saldo</button>
            </div>

            <div className="flex justify-end gap-2">
              <button onClick={() => setPayModal(null)} className="px-4 py-2 text-sm font-medium text-gray-600 hover:text-gray-900">Cancelar</button>
              <button onClick={registrarParcial} disabled={saving}
                className="bg-gray-900 text-white px-5 py-2 rounded text-sm font-medium hover:bg-gray-800 disabled:opacity-50">
                {saving ? 'Registrando...' : 'Registrar pago'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
