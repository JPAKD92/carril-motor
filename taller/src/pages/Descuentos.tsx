import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { Plus, Trash2, Pencil, X, Search, Percent } from 'lucide-react'

interface Desc { pct: number; tipo: string }
interface Prov {
  id: string
  proveedor: string
  descuentos: Desc[]
  observaciones: string
  nombre_erp: string | null
  plazo_dias: number | null
  pronto_pago_dias: number | null
  pp_aplicado: boolean
  regla_pago: string | null
  pago_dia: number | null
  pago_mes_offset: number | null
}
const ppPctDe = (ds: Desc[]) => ds.find(d => /pronto/i.test(d.tipo))?.pct ?? null

const TIPOS = ['regular', 'pronto pago', 'lista', 'contado', 'volumen']

// color sutil por tipo (el color acá sí sirve: distingue el tipo de descuento)
const tipoChip = (tipo: string) => {
  const t = tipo.toLowerCase()
  if (t.includes('pronto')) return 'bg-green-100 text-green-700'
  if (t.includes('lista')) return 'bg-blue-100 text-blue-700'
  if (t.includes('regular')) return 'bg-slate-100 text-slate-700'
  return 'bg-gray-100 text-gray-600'
}

const fmtPct = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace('.', ',')) + '%'

interface FormState {
  id: string | null
  proveedor: string
  descuentos: Desc[]
  observaciones: string
  nombre_erp: string
  plazo_dias: number | null
  pronto_pago_dias: number | null
  pp_aplicado: boolean
  regla_pago: string
  pago_dia: number | null
  pago_mes_offset: number | null
}

export function Descuentos() {
  const { isAdmin } = useAuth()
  const [rows, setRows] = useState<Prov[]>([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [form, setForm] = useState<FormState | null>(null)
  const [saving, setSaving] = useState(false)

  async function load() {
    const { data } = await supabase.from('proveedor_descuentos').select('*').order('proveedor')
    setRows((data ?? []) as Prov[])
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  const filtradas = useMemo(() => {
    const term = q.trim().toLowerCase()
    if (!term) return rows
    return rows.filter(r =>
      r.proveedor.toLowerCase().includes(term) ||
      r.observaciones.toLowerCase().includes(term) ||
      r.descuentos.some(d => d.tipo.toLowerCase().includes(term)))
  }, [rows, q])

  function openNew() {
    setForm({ id: null, proveedor: '', descuentos: [{ pct: 0, tipo: 'regular' }], observaciones: '', nombre_erp: '', plazo_dias: null, pronto_pago_dias: null, pp_aplicado: false, regla_pago: '', pago_dia: null, pago_mes_offset: 1 })
  }
  function openEdit(r: Prov) {
    setForm({ id: r.id, proveedor: r.proveedor, descuentos: r.descuentos.length ? [...r.descuentos] : [{ pct: 0, tipo: 'regular' }], observaciones: r.observaciones, nombre_erp: r.nombre_erp ?? '', plazo_dias: r.plazo_dias, pronto_pago_dias: r.pronto_pago_dias, pp_aplicado: r.pp_aplicado, regla_pago: r.regla_pago ?? '', pago_dia: r.pago_dia, pago_mes_offset: r.pago_mes_offset ?? 1 })
  }

  async function guardar() {
    if (!form) return
    const proveedor = form.proveedor.trim()
    if (!proveedor) { alert('Falta el nombre del proveedor'); return }
    const descuentos = form.descuentos.filter(d => d.pct > 0).map(d => ({ pct: d.pct, tipo: d.tipo.trim() }))
    setSaving(true)
    const payload = {
      proveedor, descuentos, observaciones: form.observaciones.trim(),
      nombre_erp: form.nombre_erp.trim() || null,
      plazo_dias: form.plazo_dias, pronto_pago_dias: form.pronto_pago_dias,
      pp_aplicado: form.pp_aplicado, regla_pago: form.regla_pago.trim() || null,
      pago_dia: form.pago_dia, pago_mes_offset: form.pago_dia != null ? (form.pago_mes_offset ?? 1) : null,
      updated_at: new Date().toISOString(),
    }
    if (form.id) await supabase.from('proveedor_descuentos').update(payload).eq('id', form.id)
    else await supabase.from('proveedor_descuentos').insert(payload)
    setSaving(false); setForm(null); load()
  }

  async function borrar(r: Prov) {
    if (!confirm(`¿Borrar los descuentos de ${r.proveedor}?`)) return
    await supabase.from('proveedor_descuentos').delete().eq('id', r.id); load()
  }

  const inputCls = 'border border-gray-300 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-gray-800'

  if (loading) return <div className="text-center text-gray-500 py-12">Cargando...</div>

  return (
    <div className="max-w-3xl">
      <div className="flex items-center justify-between mb-1 flex-wrap gap-2">
        <h1 className="text-xl font-bold text-gray-900">Descuentos y plazos</h1>
        {isAdmin && (
          <button onClick={openNew} className="flex items-center gap-1.5 bg-gray-900 text-white rounded-lg px-4 py-2 text-sm font-semibold hover:bg-gray-800">
            <Plus size={16} /> Proveedor
          </button>
        )}
      </div>
      <p className="text-sm text-gray-500 mb-4">Descuentos, plazos y condiciones de pago de cada proveedor — alimenta los vencimientos.</p>

      <div className="relative mb-4">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar proveedor, tipo u observación..."
          className={inputCls + ' w-full pl-9'} />
      </div>

      {filtradas.length === 0 ? (
        <div className="text-center text-gray-400 py-12 bg-white border border-gray-200 rounded-lg">Sin resultados.</div>
      ) : (
        <div className="space-y-2">
          {filtradas.map(r => (
            <div key={r.id} className="bg-white border border-gray-200 rounded-lg p-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-gray-900">{r.proveedor}</div>
                  <div className="flex flex-wrap gap-1.5 mt-1.5">
                    {r.descuentos.length === 0 && <span className="text-xs text-gray-400 italic">Sin descuentos cargados</span>}
                    {r.descuentos.map((d, i) => (
                      <span key={i} className={`inline-flex items-center gap-1 text-sm font-semibold rounded px-2 py-0.5 ${tipoChip(d.tipo)}`}>
                        {fmtPct(d.pct)}{d.tipo && <span className="font-normal opacity-80 text-xs">{d.tipo}</span>}
                      </span>
                    ))}
                  </div>
                  {(r.plazo_dias != null || r.pago_dia != null || r.pronto_pago_dias != null || r.pp_aplicado || r.regla_pago) && (
                    <div className="flex flex-wrap gap-1.5 mt-1.5 text-xs">
                      {r.plazo_dias != null && <span className="bg-gray-100 text-gray-600 rounded px-1.5 py-0.5">Plazo {r.plazo_dias} d</span>}
                      {r.pago_dia != null && <span className="bg-gray-100 text-gray-600 rounded px-1.5 py-0.5">Paga el {r.pago_dia} {r.pago_mes_offset === 0 ? 'del mes' : r.pago_mes_offset === 2 ? 'del subsiguiente' : 'del mes siguiente'}</span>}
                      {r.pronto_pago_dias != null && ppPctDe(r.descuentos) != null && <span className="bg-green-50 text-green-700 rounded px-1.5 py-0.5">PP {ppPctDe(r.descuentos)}% si pagás ≤ {r.pronto_pago_dias} d</span>}
                      {r.pp_aplicado && <span className="bg-green-100 text-green-700 rounded px-1.5 py-0.5">PP ya aplicado</span>}
                      {r.regla_pago && <span className="bg-amber-50 text-amber-700 rounded px-1.5 py-0.5" title={r.regla_pago}>regla especial</span>}
                    </div>
                  )}
                  {r.observaciones && <div className="text-xs text-amber-700 mt-2">{r.observaciones}</div>}
                </div>
                {isAdmin && (
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button onClick={() => openEdit(r)} className="p-1 text-gray-400 hover:text-gray-800" title="Editar"><Pencil size={15} /></button>
                    <button onClick={() => borrar(r)} className="p-1 text-gray-400 hover:text-red-600" title="Borrar"><Trash2 size={15} /></button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {form && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-40 p-4" onClick={() => setForm(null)}>
          <div className="bg-white rounded-lg shadow-xl w-full max-w-md p-5 max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-bold text-gray-900">{form.id ? 'Editar proveedor' : 'Nuevo proveedor'}</h2>
              <button onClick={() => setForm(null)} className="text-gray-400 hover:text-gray-600"><X size={18} /></button>
            </div>

            <label className="block text-xs text-gray-500 mb-1">Proveedor *</label>
            <input value={form.proveedor} onChange={e => setForm({ ...form, proveedor: e.target.value })} className={inputCls + ' w-full mb-3'} />

            <label className="block text-xs text-gray-500 mb-1">Descuentos</label>
            <div className="space-y-2 mb-3">
              {form.descuentos.map((d, i) => (
                <div key={i} className="flex gap-2 items-center">
                  <div className="relative w-24">
                    <input type="number" min={0} max={100} step="0.5" value={d.pct || ''}
                      onChange={e => setForm({ ...form, descuentos: form.descuentos.map((x, j) => j === i ? { ...x, pct: parseFloat(e.target.value) || 0 } : x) })}
                      className={inputCls + ' w-full pr-6'} placeholder="0" />
                    <Percent size={13} className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400" />
                  </div>
                  <input list="tipos-desc" value={d.tipo}
                    onChange={e => setForm({ ...form, descuentos: form.descuentos.map((x, j) => j === i ? { ...x, tipo: e.target.value } : x) })}
                    className={inputCls + ' flex-1'} placeholder="tipo (regular, pronto pago...)" />
                  <button onClick={() => setForm({ ...form, descuentos: form.descuentos.filter((_, j) => j !== i) })}
                    className="text-gray-400 hover:text-red-600 p-1" title="Quitar"><X size={15} /></button>
                </div>
              ))}
              <datalist id="tipos-desc">{TIPOS.map(t => <option key={t} value={t} />)}</datalist>
              <button onClick={() => setForm({ ...form, descuentos: [...form.descuentos, { pct: 0, tipo: 'regular' }] })}
                className="flex items-center gap-1 text-sm text-gray-600 hover:text-gray-900">
                <Plus size={14} /> Agregar descuento
              </button>
            </div>

            <label className="block text-xs text-gray-500 mb-1">Observaciones</label>
            <textarea value={form.observaciones} onChange={e => setForm({ ...form, observaciones: e.target.value })}
              className={inputCls + ' w-full resize-y min-h-16'} placeholder="Ej: puedo hacer echeq a 15-30 días y respeta pronto pago" />

            {/* Plazo y condiciones de pago (para los vencimientos) */}
            <div className="border-t border-gray-200 mt-4 pt-3">
              <div className="text-xs font-semibold text-gray-500 uppercase mb-2">Plazo y pago</div>

              <label className="block text-xs text-gray-500 mb-1">Nombre en el ERP <span className="text-gray-400">(para matchear las facturas del informe)</span></label>
              <input value={form.nombre_erp} onChange={e => setForm({ ...form, nombre_erp: e.target.value })} className={inputCls + ' w-full mb-3'} placeholder="ej: FERCOL LUBRICANTES S.R.L." />

              <div className="grid grid-cols-2 gap-3 mb-2">
                <div>
                  <label className="block text-xs text-gray-500 mb-1">Plazo (días desde la factura)</label>
                  <input type="number" min={0} value={form.plazo_dias ?? ''} onChange={e => setForm({ ...form, plazo_dias: e.target.value === '' ? null : parseInt(e.target.value) || 0 })} className={inputCls + ' w-full'} placeholder="ej: 30" />
                </div>
                <div>
                  <label className="block text-xs text-gray-500 mb-1">Pronto pago: pagar dentro de (días)</label>
                  <input type="number" min={0} value={form.pronto_pago_dias ?? ''} onChange={e => setForm({ ...form, pronto_pago_dias: e.target.value === '' ? null : parseInt(e.target.value) || 0 })} className={inputCls + ' w-full'} placeholder="ej: 10" />
                </div>
              </div>
              <p className="text-[11px] text-gray-400 mb-2">
                El <b>%</b> de pronto pago es el descuento tipo “pronto pago” de arriba{ppPctDe(form.descuentos) != null ? ` (${ppPctDe(form.descuentos)}%)` : ' (agregalo en Descuentos si falta)'}. Acá ponés en cuántos días hay que pagar para ganártelo.
              </p>

              <div className="rounded border border-gray-200 p-2.5 mb-2 bg-gray-50/60">
                <div className="text-[11px] text-gray-500 mb-1">…o si se paga en un <b>día fijo del mes</b> (ej. Nubo: el 15 del mes siguiente). Si cargás esto, se usa en vez del plazo en días.</div>
                <div className="flex items-center gap-2 flex-wrap text-sm">
                  <span className="text-gray-500 text-xs">Pagar el día</span>
                  <input type="number" min={1} max={31} value={form.pago_dia ?? ''} onChange={e => setForm({ ...form, pago_dia: e.target.value === '' ? null : parseInt(e.target.value) || 0 })} className={inputCls + ' w-16'} placeholder="—" />
                  <span className="text-gray-500 text-xs">del mes</span>
                  <select value={form.pago_mes_offset ?? 1} onChange={e => setForm({ ...form, pago_mes_offset: parseInt(e.target.value) })} className={inputCls} disabled={form.pago_dia == null}>
                    <option value={0}>de la compra</option>
                    <option value={1}>siguiente</option>
                    <option value={2}>subsiguiente</option>
                  </select>
                </div>
              </div>

              <label className={`flex items-center gap-2 text-sm rounded border px-3 py-2 mb-2 cursor-pointer ${form.pp_aplicado ? 'bg-green-50 border-green-300 text-green-800' : 'border-gray-200 text-gray-600'}`}>
                <input type="checkbox" checked={form.pp_aplicado} onChange={e => setForm({ ...form, pp_aplicado: e.target.checked })} />
                La factura ya viene con el pronto pago aplicado <span className="text-xs text-gray-400">(el monto del informe ya es el neto a pagar)</span>
              </label>

              <label className="block text-xs text-gray-500 mb-1">Regla especial <span className="text-gray-400">(opcional, casos raros)</span></label>
              <textarea value={form.regla_pago} onChange={e => setForm({ ...form, regla_pago: e.target.value })}
                className={inputCls + ' w-full resize-y min-h-12'} placeholder="Ej: Arcore paga por semana (lun–dom, hasta el miércoles siguiente) y no se puede arrastrar quincena..." />
            </div>

            <div className="flex justify-end gap-2 mt-4">
              <button onClick={() => setForm(null)} className="px-4 py-2 text-sm font-medium text-gray-600 hover:text-gray-900">Cancelar</button>
              <button onClick={guardar} disabled={saving} className="bg-gray-900 text-white px-5 py-2 rounded text-sm font-medium hover:bg-gray-800 disabled:opacity-50">
                {saving ? 'Guardando...' : 'Guardar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
