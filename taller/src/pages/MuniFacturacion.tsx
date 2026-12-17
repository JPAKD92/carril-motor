import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { fmtMoney } from '../lib/format'
import { Landmark, Pencil, Trash2, X, ChevronRight, AlertTriangle, CalendarClock, ExternalLink } from 'lucide-react'

type Etapa = 'presupuesto' | 'cotizacion' | 'orden_compra' | 'facturado' | 'cobrado'

interface Ficha {
  id: string
  work_order_id: string | null
  etapa: Etapa
  cliente: string | null
  order_number: number | null
  presupuesto_nro: string | null
  presupuesto_fecha: string | null
  monto: number | null
  cotizacion_nro: string | null
  cotizacion_fecha: string | null
  oc_nro: string | null
  oc_fecha_facturacion: string | null
  factura_nro: string | null
  factura_fecha: string | null
  fecha_prevista_cobro: string | null
  observaciones: string | null
  created_at: string
  work_orders: { vehicle_brand: string; vehicle_model: string; engine: string } | null
}

const ETAPAS: { key: Etapa; label: string; head: string; dot: string; stripe: string }[] = [
  { key: 'presupuesto', label: 'Presupuesto', head: 'bg-slate-50 text-slate-700 border-slate-200', dot: 'bg-slate-400', stripe: 'bg-slate-400' },
  { key: 'cotizacion', label: 'Pedido de cotización', head: 'bg-amber-50 text-amber-800 border-amber-200', dot: 'bg-amber-400', stripe: 'bg-amber-400' },
  { key: 'orden_compra', label: 'Orden de compra', head: 'bg-blue-50 text-blue-800 border-blue-200', dot: 'bg-blue-500', stripe: 'bg-blue-500' },
  { key: 'facturado', label: 'Facturado', head: 'bg-violet-50 text-violet-800 border-violet-200', dot: 'bg-violet-500', stripe: 'bg-violet-500' },
  { key: 'cobrado', label: 'Cobrado', head: 'bg-green-50 text-green-800 border-green-200', dot: 'bg-green-500', stripe: 'bg-green-500' },
]
const idxDe = (e: Etapa) => ETAPAS.findIndex(x => x.key === e)

const parseD = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
function fmtFecha(f: string | null) {
  if (!f) return null
  const d = parseD(f)
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0)
  const diff = Math.round((d.getTime() - hoy.getTime()) / 86400000)
  const base = d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: '2-digit' })
  if (diff === 0) return { txt: `hoy · ${base}`, tone: 'text-red-600 font-semibold', alerta: true }
  if (diff < 0) return { txt: `${base} · hace ${-diff} d`, tone: 'text-red-600 font-semibold', alerta: true }
  if (diff <= 3) return { txt: `${base} · en ${diff} d`, tone: 'text-orange-600 font-medium', alerta: false }
  return { txt: base, tone: 'text-gray-600', alerta: false }
}

const emptyEdit = (f: Ficha) => ({
  etapa: f.etapa,
  presupuesto_nro: f.presupuesto_nro ?? '', presupuesto_fecha: f.presupuesto_fecha ?? '', monto: f.monto != null ? String(f.monto) : '',
  cotizacion_nro: f.cotizacion_nro ?? '', cotizacion_fecha: f.cotizacion_fecha ?? '',
  oc_nro: f.oc_nro ?? '', oc_fecha_facturacion: f.oc_fecha_facturacion ?? '',
  factura_nro: f.factura_nro ?? '', factura_fecha: f.factura_fecha ?? '',
  fecha_prevista_cobro: f.fecha_prevista_cobro ?? '',
  observaciones: f.observaciones ?? '',
})

export function MuniFacturacion() {
  const [fichas, setFichas] = useState<Ficha[]>([])
  const [loading, setLoading] = useState(true)
  const [editId, setEditId] = useState<string | null>(null)
  const [edit, setEdit] = useState<ReturnType<typeof emptyEdit> | null>(null)
  const [saving, setSaving] = useState(false)

  async function load() {
    const { data } = await supabase.from('muni_facturacion')
      .select('*, work_orders(vehicle_brand, vehicle_model, engine)')
      .order('created_at', { ascending: false })
    setFichas((data ?? []) as Ficha[])
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  async function avanzar(f: Ficha) {
    const i = idxDe(f.etapa)
    if (i >= ETAPAS.length - 1) return
    const next = ETAPAS[i + 1].key
    setFichas(prev => prev.map(x => x.id === f.id ? { ...x, etapa: next } : x))
    await supabase.from('muni_facturacion').update({ etapa: next }).eq('id', f.id)
    load()
  }

  function abrirEdit(f: Ficha, etapaOverride?: Etapa) {
    setEditId(f.id)
    const e = emptyEdit(f)
    if (etapaOverride) e.etapa = etapaOverride
    setEdit(e)
  }

  async function guardar() {
    if (!editId || !edit) return
    if (edit.etapa === 'orden_compra' && !edit.oc_fecha_facturacion) {
      alert('Poné la fecha en que vas a facturar la orden de compra.')
      return
    }
    setSaving(true)
    const { error } = await supabase.from('muni_facturacion').update({
      etapa: edit.etapa,
      presupuesto_nro: edit.presupuesto_nro.trim() || null,
      presupuesto_fecha: edit.presupuesto_fecha || null,
      monto: edit.monto ? parseFloat(edit.monto.replace(/\./g, '').replace(',', '.')) : null,
      cotizacion_nro: edit.cotizacion_nro.trim() || null,
      cotizacion_fecha: edit.cotizacion_fecha || null,
      oc_nro: edit.oc_nro.trim() || null,
      oc_fecha_facturacion: edit.oc_fecha_facturacion || null,
      factura_nro: edit.factura_nro.trim() || null,
      factura_fecha: edit.factura_fecha || null,
      fecha_prevista_cobro: edit.fecha_prevista_cobro || null,
      observaciones: edit.observaciones.trim() || null,
    }).eq('id', editId)
    setSaving(false)
    if (error) { alert('Error al guardar: ' + error.message); return }
    setEditId(null); setEdit(null); load()
  }

  async function borrar(f: Ficha) {
    if (!confirm(`¿Borrar el seguimiento de la orden #${f.order_number ?? ''} (${f.cliente ?? ''})?`)) return
    await supabase.from('muni_facturacion').delete().eq('id', f.id)
    load()
  }

  const porEtapa = (e: Etapa) => fichas.filter(f => f.etapa === e)
  const aFacturar = useMemo(
    () => fichas.filter(f => f.etapa === 'orden_compra' && f.oc_fecha_facturacion && fmtFecha(f.oc_fecha_facturacion)?.alerta),
    [fichas],
  )

  if (loading) return <div className="text-center text-gray-500 py-12">Cargando...</div>

  const inputCls = 'w-full border border-gray-300 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-gray-800'

  const tarjeta = (f: Ficha) => {
    const col = idxDe(f.etapa)
    const st = ETAPAS[col]
    const ff = fmtFecha(f.oc_fecha_facturacion)
    const vehiculo = f.work_orders ? [f.work_orders.vehicle_brand, f.work_orders.vehicle_model].filter(Boolean).join(' ') : ''
    const motor = f.work_orders?.engine
    return (
      <div key={f.id} className="group bg-white border border-gray-200 rounded-lg shadow-sm overflow-hidden flex">
        <div className={`w-1.5 shrink-0 ${st.stripe}`} />
        <div className="flex-1 min-w-0 p-3">
          <div className="flex items-start gap-2">
            <div className="flex-1 min-w-0">
              <div className="font-semibold text-sm text-gray-900 truncate">
                {vehiculo || f.cliente || 'Sin vehículo'}
                {motor && <span className="text-blue-700"> / {motor}</span>}
              </div>
              <div className="flex items-center gap-1.5 text-xs text-gray-500 mt-0.5 min-w-0">
                {vehiculo && <span className="truncate">{f.cliente}</span>}
                {f.work_order_id ? (
                  <Link to={`/orders/${f.work_order_id}`} className="inline-flex items-center gap-0.5 hover:text-gray-800 shrink-0">
                    OT #{f.order_number ?? '—'} <ExternalLink size={11} />
                  </Link>
                ) : <span className="shrink-0">OT #{f.order_number ?? '—'}</span>}
              </div>
            </div>
            <div className="flex gap-0.5 shrink-0 opacity-0 group-hover:opacity-100">
              <button onClick={() => abrirEdit(f)} className="p-1 text-gray-400 hover:text-gray-800" title="Editar / cargar datos"><Pencil size={14} /></button>
              <button onClick={() => borrar(f)} className="p-1 text-gray-400 hover:text-red-600" title="Borrar"><Trash2 size={14} /></button>
            </div>
          </div>

          <div className="mt-2 space-y-0.5 text-xs text-gray-600">
            {f.monto != null && <div>Monto: <b className="text-gray-800">{fmtMoney(f.monto)}</b></div>}
            {f.presupuesto_nro && <div>Ppto #{f.presupuesto_nro}{f.presupuesto_fecha ? ` · ${parseD(f.presupuesto_fecha).toLocaleDateString('es-AR')}` : ''}</div>}
            {f.cotizacion_nro && <div>Cotiz. #{f.cotizacion_nro}{f.cotizacion_fecha ? ` · ${parseD(f.cotizacion_fecha).toLocaleDateString('es-AR')}` : ''}</div>}
            {f.oc_nro && <div>OC #{f.oc_nro}</div>}
            {f.factura_nro && <div>Factura #{f.factura_nro}{f.factura_fecha ? ` · ${parseD(f.factura_fecha).toLocaleDateString('es-AR')}` : ''}</div>}
          </div>

          {/* Fecha de facturación destacada (lo que no hay que perder) */}
          {f.etapa === 'orden_compra' && (
            <div className={`flex items-center gap-1.5 text-xs mt-2 rounded px-2 py-1 ${ff?.alerta ? 'bg-red-50 text-red-700 border border-red-200' : 'bg-blue-50 text-blue-700'}`}>
              {ff?.alerta ? <AlertTriangle size={12} className="shrink-0" /> : <CalendarClock size={12} className="shrink-0" />}
              {f.oc_fecha_facturacion ? <>Facturar: <b>{ff?.txt}</b></> : 'Falta la fecha de facturación'}
            </div>
          )}

          {/* Cobro previsto (crea ingreso en Flujo de caja) */}
          {(f.etapa === 'facturado' || f.etapa === 'cobrado') && (
            <div className={`flex items-center gap-1.5 text-xs mt-2 rounded px-2 py-1 ${
              f.etapa === 'cobrado' ? 'bg-green-50 text-green-700'
              : f.fecha_prevista_cobro ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
              : 'bg-gray-50 text-gray-500'
            }`}>
              <CalendarClock size={12} className="shrink-0" />
              {f.etapa === 'cobrado'
                ? <>Cobrado{f.fecha_prevista_cobro ? ` · ${parseD(f.fecha_prevista_cobro).toLocaleDateString('es-AR')}` : ''}</>
                : f.fecha_prevista_cobro
                  ? <>Cobro previsto: <b>{fmtFecha(f.fecha_prevista_cobro)?.txt}</b> → en Flujo</>
                  : 'Cargá fecha prevista de cobro'}
            </div>
          )}

          {f.observaciones && <div className="text-xs text-gray-500 mt-1.5 bg-gray-50 rounded px-2 py-1 whitespace-pre-wrap">{f.observaciones}</div>}

          {col < ETAPAS.length - 1 && (
            <button onClick={() => {
              const next = ETAPAS[col + 1].key
              if (next === 'orden_compra' && !f.oc_fecha_facturacion) abrirEdit(f, 'orden_compra')
              else avanzar(f)
            }} className="flex items-center gap-1 text-[11px] font-medium text-gray-700 hover:text-gray-900 mt-2 pt-2 border-t border-gray-100 w-full justify-end">
              Pasar a {ETAPAS[col + 1].label} <ChevronRight size={13} />
            </button>
          )}
        </div>
      </div>
    )
  }

  const f = fichas.find(x => x.id === editId)

  return (
    <div className="max-w-6xl">
      <div className="flex items-center gap-2 mb-1">
        <Landmark className="text-gray-700" size={22} />
        <h1 className="text-xl font-bold text-gray-900">Facturación Municipalidad</h1>
      </div>
      <p className="text-sm text-gray-500 mb-4">Seguimiento de cada trabajo entregado: presupuesto → pedido de cotización → orden de compra → factura.</p>

      {aFacturar.length > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-2.5 mb-4 text-sm text-red-800 flex items-start gap-2">
          <AlertTriangle size={16} className="shrink-0 mt-0.5" />
          <div>
            <b>Hay {aFacturar.length} orden(es) de compra para facturar ya:</b>{' '}
            {aFacturar.map(x => `#${x.order_number ?? ''} ${x.cliente ?? ''}`).join(', ')}.
          </div>
        </div>
      )}

      {fichas.length === 0 ? (
        <div className="text-center text-gray-400 py-16 bg-white border border-gray-200 rounded-lg">
          No hay trabajos en seguimiento todavía.<br />
          <span className="text-xs">Marcá una orden como <b>de la Municipalidad</b> y ponela en <b>Terminado</b> para que aparezca acá.</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
          {ETAPAS.map(st => {
            const lista = porEtapa(st.key)
            return (
              <div key={st.key} className="flex flex-col">
                <div className={`flex items-center gap-2 rounded-lg border px-3 py-2 mb-3 ${st.head}`}>
                  <span className={`w-2 h-2 rounded-full ${st.dot}`} />
                  <span className="font-semibold text-sm">{st.label}</span>
                  <span className="ml-auto text-xs font-medium opacity-70">{lista.length}</span>
                </div>
                <div className="space-y-3">
                  {lista.length === 0
                    ? <div className="text-center text-gray-300 text-xs py-6 border border-dashed border-gray-200 rounded-lg">—</div>
                    : lista.map(tarjeta)}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Modal de edición */}
      {editId && edit && f && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-40 p-4" onClick={() => { setEditId(null); setEdit(null) }}>
          <div className="bg-white rounded-lg shadow-xl w-full max-w-lg p-5 max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-bold text-gray-900 truncate pr-2">
                {[f.work_orders?.vehicle_brand, f.work_orders?.vehicle_model].filter(Boolean).join(' ') || f.cliente}
                {f.work_orders?.engine ? <span className="text-blue-700"> / {f.work_orders.engine}</span> : null}
                <span className="text-gray-400 font-normal text-sm"> · OT #{f.order_number ?? '—'}</span>
              </h2>
              <button onClick={() => { setEditId(null); setEdit(null) }} className="text-gray-400 hover:text-gray-600"><X size={18} /></button>
            </div>

            <label className="block text-xs text-gray-500 mb-1">Etapa</label>
            <select value={edit.etapa} onChange={e => setEdit({ ...edit, etapa: e.target.value as Etapa })} className={inputCls + ' mb-3'}>
              {ETAPAS.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>

            <div className="rounded border border-slate-200 p-2.5 mb-2">
              <div className="text-[11px] font-bold text-slate-600 uppercase mb-1.5">Presupuesto</div>
              <div className="grid grid-cols-3 gap-2">
                <div><label className="block text-[11px] text-gray-500 mb-0.5">Nº</label><input value={edit.presupuesto_nro} onChange={e => setEdit({ ...edit, presupuesto_nro: e.target.value })} className={inputCls} /></div>
                <div><label className="block text-[11px] text-gray-500 mb-0.5">Fecha</label><input type="date" value={edit.presupuesto_fecha} onChange={e => setEdit({ ...edit, presupuesto_fecha: e.target.value })} className={inputCls} /></div>
                <div><label className="block text-[11px] text-gray-500 mb-0.5">Monto</label><input value={edit.monto} onChange={e => setEdit({ ...edit, monto: e.target.value })} className={inputCls} placeholder="0" /></div>
              </div>
            </div>

            <div className="rounded border border-amber-200 p-2.5 mb-2">
              <div className="text-[11px] font-bold text-amber-700 uppercase mb-1.5">Pedido de cotización</div>
              <div className="grid grid-cols-2 gap-2">
                <div><label className="block text-[11px] text-gray-500 mb-0.5">Nº</label><input value={edit.cotizacion_nro} onChange={e => setEdit({ ...edit, cotizacion_nro: e.target.value })} className={inputCls} /></div>
                <div><label className="block text-[11px] text-gray-500 mb-0.5">Fecha recibido</label><input type="date" value={edit.cotizacion_fecha} onChange={e => setEdit({ ...edit, cotizacion_fecha: e.target.value })} className={inputCls} /></div>
              </div>
            </div>

            <div className="rounded border border-blue-200 p-2.5 mb-2">
              <div className="text-[11px] font-bold text-blue-700 uppercase mb-1.5">Orden de compra</div>
              <div className="grid grid-cols-2 gap-2">
                <div><label className="block text-[11px] text-gray-500 mb-0.5">Nº OC</label><input value={edit.oc_nro} onChange={e => setEdit({ ...edit, oc_nro: e.target.value })} className={inputCls} /></div>
                <div><label className="block text-[11px] text-gray-500 mb-0.5 font-semibold text-blue-700">Fecha a facturar ★</label><input type="date" value={edit.oc_fecha_facturacion} onChange={e => setEdit({ ...edit, oc_fecha_facturacion: e.target.value })} className={inputCls} /></div>
              </div>
            </div>

            <div className="rounded border border-violet-200 p-2.5 mb-2">
              <div className="text-[11px] font-bold text-violet-700 uppercase mb-1.5">Factura</div>
              <div className="grid grid-cols-2 gap-2">
                <div><label className="block text-[11px] text-gray-500 mb-0.5">Nº</label><input value={edit.factura_nro} onChange={e => setEdit({ ...edit, factura_nro: e.target.value })} className={inputCls} /></div>
                <div><label className="block text-[11px] text-gray-500 mb-0.5">Fecha</label><input type="date" value={edit.factura_fecha} onChange={e => setEdit({ ...edit, factura_fecha: e.target.value })} className={inputCls} /></div>
              </div>
            </div>

            <div className="rounded border border-green-200 p-2.5 mb-2">
              <div className="text-[11px] font-bold text-green-700 uppercase mb-1.5">Cobro</div>
              <label className="block text-[11px] text-gray-500 mb-0.5">Fecha prevista de cobro</label>
              <input type="date" value={edit.fecha_prevista_cobro} onChange={e => setEdit({ ...edit, fecha_prevista_cobro: e.target.value })} className={inputCls} />
              <p className="text-[11px] text-gray-400 mt-1">Al cargarla se crea un <b>ingreso</b> en Flujo de caja por el monto, en esa fecha. Al pasar a “Cobrado” queda como cumplido.</p>
            </div>

            <label className="block text-xs text-gray-500 mb-1">Observaciones</label>
            <textarea value={edit.observaciones} onChange={e => setEdit({ ...edit, observaciones: e.target.value })} rows={2} className={inputCls + ' resize-none mb-4'} />

            <div className="flex justify-end gap-2">
              <button onClick={() => { setEditId(null); setEdit(null) }} className="px-4 py-2 text-sm font-medium text-gray-600 hover:text-gray-900">Cancelar</button>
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
