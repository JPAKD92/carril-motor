import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { fmtMoney } from '../lib/format'
import { Package, Upload, AlertTriangle, CheckCircle2, ArrowDownRight, ArrowUpRight, Landmark, CalendarClock } from 'lucide-react'

interface Mov { tipo_flujo: 'egreso' | 'ingreso'; monto: number; fecha: string; estado: string }
interface MuniFicha {
  etapa: string; oc_fecha_facturacion: string | null; cliente: string | null; order_number: number | null
  work_orders?: { vehicle_brand: string; vehicle_model: string; engine: string } | null
}
const MUNI_ETAPAS: { key: string; label: string }[] = [
  { key: 'presupuesto', label: 'Presup.' },
  { key: 'cotizacion', label: 'Cotiz.' },
  { key: 'orden_compra', label: 'OC' },
  { key: 'facturado', label: 'Factura' },
  { key: 'cobrado', label: 'Cobrado' },
]

// Catálogo desactualizado si pasó más de este tiempo desde el último import
const DIAS_CAT_VIEJO = 14

const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
const parseD = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
const toISO = (dt: Date) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
const hoy = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d }
const addDays = (dt: Date, n: number) => { const d = new Date(dt); d.setDate(d.getDate() + n); return d }
const DOW = ['do', 'lu', 'ma', 'mi', 'ju', 'vi', 'sá']

function haceCuanto(iso: string) {
  const dias = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000)
  if (dias <= 0) return 'hoy'
  if (dias === 1) return 'ayer'
  if (dias < 30) return `hace ${dias} días`
  const meses = Math.floor(dias / 30)
  return `hace ${meses} ${meses === 1 ? 'mes' : 'meses'}`
}
const fechaLarga = (iso: string) => new Date(iso).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' })

export function Inicio() {
  const { isAdmin, profile } = useAuth()
  const [catTotal, setCatTotal] = useState<number | null>(null)
  const [catUlt, setCatUlt] = useState<string | null>(null)
  const [movs, setMovs] = useState<Mov[]>([])
  const [muni, setMuni] = useState<MuniFicha[]>([])
  const [vencUlt, setVencUlt] = useState<string | null>(null)
  const [vencCount, setVencCount] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [calRef, setCalRef] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1) })

  useEffect(() => {
    (async () => {
      const { count } = await supabase.from('pedido_catalogo').select('*', { count: 'exact', head: true })
      const { data } = await supabase.from('pedido_catalogo').select('updated_at').order('updated_at', { ascending: false }).limit(1)
      setCatTotal(count ?? null)
      setCatUlt(data?.[0]?.updated_at ?? null)
      const { data: mf } = await supabase.from('muni_facturacion')
        .select('etapa, oc_fecha_facturacion, cliente, order_number, work_orders(vehicle_brand, vehicle_model, engine)')
      setMuni((mf ?? []) as unknown as MuniFicha[])
      const { count: fc } = await supabase.from('facturas_proveedor').select('*', { count: 'exact', head: true })
      const { data: fd } = await supabase.from('facturas_proveedor').select('created_at').order('created_at', { ascending: false }).limit(1)
      setVencCount(fc ?? null); setVencUlt(fd?.[0]?.created_at ?? null)
      if (isAdmin) {
        const { data: cf } = await supabase.from('cashflow').select('tipo_flujo, monto, fecha, estado').eq('estado', 'pendiente')
        setMovs((cf ?? []) as Mov[])
      }
      setLoading(false)
    })()
  }, [isAdmin])

  const h = hoy()
  const hoyISO = toISO(h)
  const hoyMs = h.getTime()

  // Próximos 7 días (hoy incluido) para la mini gráfica
  const dias = useMemo(() => Array.from({ length: 7 }, (_, i) => {
    const d = addDays(h, i)
    const iso = toISO(d)
    const delDia = movs.filter(m => m.fecha === iso)
    return {
      d, iso,
      sale: delDia.filter(m => m.tipo_flujo === 'egreso').reduce((s, m) => s + m.monto, 0),
      entra: delDia.filter(m => m.tipo_flujo === 'ingreso').reduce((s, m) => s + m.monto, 0),
    }
  }), [movs, hoyMs])
  const maxFlujo = Math.max(1, ...dias.flatMap(x => [x.sale, x.entra]))

  // Hoy
  const hoyData = dias[0]
  const netoHoy = hoyData.entra - hoyData.sale

  // Vencidas sin pagar (pendientes con fecha < hoy)
  const venc = movs.filter(m => parseD(m.fecha).getTime() < hoyMs)
  const vencSale = venc.filter(m => m.tipo_flujo === 'egreso').reduce((s, m) => s + m.monto, 0)

  const catViejo = catUlt ? Math.floor((Date.now() - new Date(catUlt).getTime()) / 86400000) >= DIAS_CAT_VIEJO : false
  const kf = (n: number) => Math.round(n / 1000).toLocaleString('es-AR') + 'k'

  // Muni: fichas por etapa + las que hay que facturar ya (OC con fecha <= hoy)
  const muniCount = (k: string) => muni.filter(m => m.etapa === k).length
  const muniAFacturar = muni.filter(m => m.etapa === 'orden_compra' && m.oc_fecha_facturacion && parseD(m.oc_fecha_facturacion).getTime() <= hoyMs)

  // Calendario de facturación: fichas con fecha de facturación por día
  const factPorDia = useMemo(() => {
    const m = new Map<string, MuniFicha[]>()
    for (const f of muni) {
      if (!f.oc_fecha_facturacion) continue
      const arr = m.get(f.oc_fecha_facturacion) ?? []
      arr.push(f); m.set(f.oc_fecha_facturacion, arr)
    }
    return m
  }, [muni])
  const calCells = useMemo(() => {
    const first = new Date(calRef.getFullYear(), calRef.getMonth(), 1)
    const off = (first.getDay() + 6) % 7 // lunes = 0
    const start = addDays(first, -off)
    return Array.from({ length: 42 }, (_, i) => addDays(start, i))
  }, [calRef])
  const nombreFicha = (f: MuniFicha) => {
    const v = f.work_orders ? [f.work_orders.vehicle_brand, f.work_orders.vehicle_model].filter(Boolean).join(' ') : ''
    const base = v || f.cliente || 'Trabajo'
    return `OT #${f.order_number ?? '—'} · ${f.work_orders?.engine ? base + ' / ' + f.work_orders.engine : base}`
  }

  if (loading) return <div className="text-center text-gray-500 py-12">Cargando...</div>

  return (
    <div className="max-w-5xl">
      <div className="rounded-2xl bg-gradient-to-r from-carril-blue-dark to-carril-blue text-white px-5 py-4 mb-5 flex items-center gap-4 shadow-sm">
        <div className="flex-1 min-w-0">
          <div className="font-display text-3xl font-bold leading-tight">{new Date().getHours() < 13 ? 'Buen día' : new Date().getHours() < 20 ? 'Buenas tardes' : 'Buenas noches'}{profile?.name ? `, ${profile.name.trim().split(/\s+/)[0]}` : ''}</div>
          <div className="text-sm text-white/70 capitalize">{new Date().toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })} · lo importante de un vistazo</div>
        </div>
        <div className="hidden sm:block h-1.5 w-16 rounded-full bg-carril-orange" />
      </div>

      <div className="grid gap-4 md:grid-cols-2 items-start">

        {/* Última actualización del catálogo */}
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <div className="flex items-center gap-2 text-xs font-bold text-gray-400 uppercase tracking-wide mb-3">
            <Package size={14} /> Catálogo de productos
          </div>
          {catUlt ? (
            <>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-bold text-gray-900">{haceCuanto(catUlt)}</span>
                <span className="text-sm text-gray-500">última actualización</span>
              </div>
              <div className="text-sm text-gray-500 mt-1">
                {fechaLarga(catUlt)} · {catTotal?.toLocaleString('es-AR') ?? '—'} productos
              </div>
              {catViejo && (
                <div className="flex items-center gap-1.5 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-1.5 mt-3">
                  <AlertTriangle size={13} className="shrink-0" />
                  Hace más de {DIAS_CAT_VIEJO} días que no se actualiza. Conviene reimportar el CSV del ERP.
                </div>
              )}
              {isAdmin && (
                <Link to="/pedidos/importar" className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-700 hover:text-gray-900 mt-3">
                  <Upload size={14} /> Actualizar catálogo
                </Link>
              )}
            </>
          ) : (
            <div className="text-sm text-gray-400">Sin datos de catálogo todavía.</div>
          )}
        </div>

        {/* Última actualización de vencimientos de proveedores */}
        <div className="bg-white border border-gray-200 rounded-lg p-4">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2 text-xs font-bold text-gray-400 uppercase tracking-wide">
              <CalendarClock size={14} /> Vencimientos proveedores
            </div>
            <Link to="/vencimientos" className="text-xs text-gray-400 hover:text-gray-700">ver →</Link>
          </div>
          {vencUlt ? (
            <>
              <div className="flex items-baseline gap-2">
                <span className="text-lg font-bold text-gray-900">{haceCuanto(vencUlt)}</span>
                <span className="text-sm text-gray-500">última carga del informe</span>
              </div>
              <div className="text-xs text-gray-500 mt-0.5">{fechaLarga(vencUlt)} · {vencCount?.toLocaleString('es-AR') ?? '—'} facturas</div>
            </>
          ) : (
            <div className="text-sm text-gray-400">Todavía no subiste el informe de vencimientos.</div>
          )}
        </div>

        {/* Facturación Municipalidad */}
        {muni.length > 0 && (
          <div className="bg-white border border-gray-200 rounded-lg p-3">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2 text-xs font-bold text-gray-400 uppercase tracking-wide">
                <Landmark size={14} /> Facturación Muni
              </div>
              <Link to="/muni" className="text-xs text-gray-400 hover:text-gray-700">ver tablero →</Link>
            </div>
            {muniAFacturar.length > 0 && (
              <div className="flex items-center gap-1.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded px-2 py-1.5 mb-3">
                <AlertTriangle size={13} className="shrink-0" />
                <span><b>{muniAFacturar.length}</b> para facturar ya: {muniAFacturar.map(m => `#${m.order_number ?? ''}`).join(', ')}</span>
              </div>
            )}
            <div className="grid grid-cols-5 gap-1.5">
              {MUNI_ETAPAS.map(e => (
                <Link key={e.key} to="/muni" className="flex items-center justify-center gap-1 rounded bg-gray-50 hover:bg-gray-100 py-1">
                  <span className="text-sm font-bold text-gray-900">{muniCount(e.key)}</span>
                  <span className="text-[9px] text-gray-500 leading-tight">{e.label}</span>
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* Mini calendario de facturación */}
        {muni.length > 0 && (
          <div className="bg-white border border-gray-200 rounded-lg p-4">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2 text-xs font-bold text-gray-400 uppercase tracking-wide">Calendario de facturación</div>
              <div className="flex items-center gap-1">
                <button onClick={() => setCalRef(c => new Date(c.getFullYear(), c.getMonth() - 1, 1))} className="text-gray-400 hover:text-gray-800 px-1">‹</button>
                <span className="text-xs font-medium text-gray-600 w-20 text-center">{MES[calRef.getMonth()]} {calRef.getFullYear()}</span>
                <button onClick={() => setCalRef(c => new Date(c.getFullYear(), c.getMonth() + 1, 1))} className="text-gray-400 hover:text-gray-800 px-1">›</button>
              </div>
            </div>
            <div className="border border-gray-200 rounded-md overflow-hidden">
              <div className="grid grid-cols-7">
                {['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'].map((d, i) => (
                  <div key={i} className="text-[9px] text-gray-500 font-semibold text-center py-1 bg-gray-50 border-b border-r border-gray-200 last:border-r-0">{d}</div>
                ))}
                {calCells.map((d, i) => {
                  const iso = toISO(d)
                  const inMonth = d.getMonth() === calRef.getMonth()
                  const isToday = iso === hoyISO
                  const facts = factPorDia.get(iso)
                  let cellBg = ''; let numTone = inMonth ? 'text-gray-700' : 'text-gray-300'; let dot = ''
                  if (facts) {
                    const pend = facts.some(f => f.etapa === 'orden_compra')
                    if (pend && iso <= hoyISO) { cellBg = 'bg-red-50'; numTone = 'text-red-700 font-bold'; dot = 'bg-red-500' }
                    else if (pend) { cellBg = 'bg-amber-50'; numTone = 'text-amber-800 font-bold'; dot = 'bg-amber-400' }
                    else { cellBg = 'bg-green-50'; numTone = 'text-green-700 font-bold'; dot = 'bg-green-500' }
                  }
                  return (
                    <div key={i} title={facts ? facts.map(nombreFicha).join('\n') : undefined}
                      className={`relative min-h-[2.1rem] border-b border-r border-gray-100 p-1 ${cellBg} ${(i + 1) % 7 === 0 ? 'border-r-0' : ''}`}>
                      <span className={`text-[11px] leading-none ${numTone} ${isToday ? 'inline-flex items-center justify-center w-4 h-4 rounded-full bg-gray-900 text-white' : ''}`}>
                        {d.getDate()}
                      </span>
                      {dot && <span className={`absolute bottom-1 right-1 w-1.5 h-1.5 rounded-full ${dot}`} />}
                    </div>
                  )
                })}
              </div>
            </div>
            <div className="flex items-center gap-3 mt-2 text-[10px] text-gray-500">
              <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-red-500" /> a facturar</span>
              <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-amber-400" /> próxima</span>
              <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-green-500" /> facturado</span>
            </div>
          </div>
        )}

        {/* El día a afrontar (solo admin, usa flujo de caja) */}
        {isAdmin && (
          <div className="bg-white border border-gray-200 rounded-lg p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2 text-xs font-bold text-gray-400 uppercase tracking-wide">
                El día a afrontar
              </div>
              <Link to="/cashflow" className="text-xs text-gray-400 hover:text-gray-700">ver flujo →</Link>
            </div>

            {/* Resumen de hoy */}
            {hoyData.sale === 0 && hoyData.entra === 0 ? (
              <div className="flex items-center gap-2 text-sm text-green-700">
                <CheckCircle2 size={16} /> Hoy no vence nada.
              </div>
            ) : (
              <div className="flex items-center gap-4 flex-wrap">
                {hoyData.sale > 0 && (
                  <div>
                    <div className="text-[11px] text-gray-500 uppercase tracking-wide">Pagar hoy</div>
                    <div className="text-xl font-bold text-red-700">{fmtMoney(hoyData.sale)}</div>
                  </div>
                )}
                {hoyData.entra > 0 && (
                  <div>
                    <div className="text-[11px] text-gray-500 uppercase tracking-wide">Cobrar hoy</div>
                    <div className="text-xl font-bold text-green-700">{fmtMoney(hoyData.entra)}</div>
                  </div>
                )}
                <div>
                  <div className="text-[11px] text-gray-500 uppercase tracking-wide">Saldo del día</div>
                  <div className={`text-xl font-bold ${netoHoy >= 0 ? 'text-green-700' : 'text-red-700'}`}>
                    {netoHoy >= 0 ? '+' : '−'} {fmtMoney(Math.abs(netoHoy))}
                  </div>
                </div>
              </div>
            )}

            {vencSale > 0 && (
              <div className="flex items-center gap-1.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded px-2 py-1.5 mt-3">
                <AlertTriangle size={13} className="shrink-0" />
                Vencido sin pagar: <b>{fmtMoney(vencSale)}</b>
              </div>
            )}

            {/* Mini gráfica próximos 7 días */}
            <div className="mt-4">
              <div className="flex items-center gap-3 text-[10px] text-gray-400 mb-1.5">
                <span className="uppercase tracking-wide">Próximos 7 días</span>
                <span className="inline-flex items-center gap-1"><ArrowUpRight size={11} className="text-green-600" />entra</span>
                <span className="inline-flex items-center gap-1"><ArrowDownRight size={11} className="text-red-500" />sale</span>
              </div>
              <div className="flex gap-1.5">
                {dias.map((x, i) => {
                  const esHoy = x.iso === hoyISO
                  return (
                    <div key={i} className="flex-1 flex flex-col items-center gap-1 min-w-0">
                      <div className="w-full flex flex-col h-16">
                        <div className="flex-1 flex items-end">
                          {x.entra > 0 && <div className="w-full rounded-t bg-green-400" title={`Entra ${fmtMoney(x.entra)}`} style={{ height: `${Math.max(8, (x.entra / maxFlujo) * 100)}%` }} />}
                        </div>
                        <div className={`h-px ${esHoy ? 'bg-gray-800' : 'bg-gray-300'}`} />
                        <div className="flex-1 flex items-start">
                          {x.sale > 0 && <div className="w-full rounded-b bg-red-400" title={`Sale ${fmtMoney(x.sale)}`} style={{ height: `${Math.max(8, (x.sale / maxFlujo) * 100)}%` }} />}
                        </div>
                      </div>
                      <div className={`text-[10px] leading-none ${esHoy ? 'font-bold text-gray-900' : 'text-gray-500'}`}>
                        {esHoy ? 'hoy' : DOW[x.d.getDay()]}
                      </div>
                      <div className="text-[9px] text-gray-400 leading-none">{x.d.getDate()} {MES[x.d.getMonth()]}</div>
                      <div className="text-[9px] leading-none h-3">
                        {(x.sale > 0 || x.entra > 0) && (
                          <span className={x.entra - x.sale >= 0 ? 'text-green-700' : 'text-red-600'}>
                            {x.entra - x.sale >= 0 ? '+' : '−'}{kf(Math.abs(x.entra - x.sale))}
                          </span>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
