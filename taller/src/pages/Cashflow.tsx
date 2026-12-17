import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { fmtMoney } from '../lib/format'
import { Plus, Trash2, Check, Pencil, X, ArrowDownRight, ArrowUpRight, RotateCcw, Search, ChevronDown, ChevronRight } from 'lucide-react'
import { calcVencimiento } from '../lib/vencimiento'

type Flujo = 'egreso' | 'ingreso'
type Estado = 'pendiente' | 'cumplido'

interface Mov {
  id: string
  tipo_flujo: Flujo
  concepto: string
  contraparte: string
  monto: number
  fecha: string // YYYY-MM-DD
  categoria: string
  echeq_nro: string
  banco: string
  estado: Estado
  serie_id: string | null
}

const CATS: Record<Flujo, string[]> = {
  egreso: ['Echeq', 'Cuota', 'Impuesto', 'Servicio', 'Manual'],
  ingreso: ['Tarjeta', 'Transferencia', 'Cheque a cobrar', 'Manual'],
}

// --- fechas (sin zona horaria, trabajamos con YYYY-MM-DD) ---
const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
const parseD = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
const toISO = (dt: Date) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
const hoy = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d }
const mondayOf = (dt: Date) => { const d = new Date(dt); const off = (d.getDay() + 6) % 7; d.setDate(d.getDate() - off); d.setHours(0, 0, 0, 0); return d }
const addDays = (dt: Date, n: number) => { const d = new Date(dt); d.setDate(d.getDate() + n); return d }
const addMonths = (dt: Date, n: number) => {
  const d = new Date(dt); const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n)
  const dim = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
  d.setDate(Math.min(day, dim)); return d
}
const fLarga = (dt: Date) => `${dt.getDate()} ${MES[dt.getMonth()]}`
const inRange = (f: string, a: Date, b: Date) => { const d = parseD(f); return d >= a && d <= b }

// Busqueda: normaliza (minusculas, sin acentos) y busca el termino en varios campos
const norm = (s: string) => (s ?? '').toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '')
const movMatches = (m: Mov, term: string) =>
  !term || [m.concepto, m.contraparte, m.categoria, m.echeq_nro, m.banco].some(v => norm(v).includes(term))

interface FormState {
  id: string | null
  tipo_flujo: Flujo
  concepto: string
  contraparte: string
  monto: string
  fecha: string
  categoria: string
  echeq_nro: string
  banco: string
  recurrente: boolean
  meses: number
}

const emptyForm = (): FormState => ({
  id: null, tipo_flujo: 'egreso', concepto: '', contraparte: '', monto: '',
  fecha: toISO(hoy()), categoria: 'Echeq', echeq_nro: '', banco: '', recurrente: false, meses: 12,
})

export function Cashflow() {
  const [movs, setMovs] = useState<Mov[]>([])
  const [loading, setLoading] = useState(true)
  const [verCumplidos, setVerCumplidos] = useState(false)
  const [q, setQ] = useState('')
  const [form, setForm] = useState<FormState | null>(null)
  const [saving, setSaving] = useState(false)
  const [delTarget, setDelTarget] = useState<Mov | null>(null)
  const [facturasP, setFacturasP] = useState<{ proveedor: string; fecha_emision: string | null; deuda: number | null }[]>([])
  const [descsP, setDescsP] = useState<{ proveedor: string; nombre_erp: string | null; plazo_dias: number | null; regla_pago: string | null; pago_dia: number | null; pago_mes_offset: number | null }[]>([])
  const [verProv, setVerProv] = useState(false)

  async function load() {
    const [{ data }, { data: fp }, { data: dp }] = await Promise.all([
      supabase.from('cashflow').select('*').order('fecha'),
      supabase.from('facturas_proveedor').select('proveedor, fecha_emision, deuda'),
      supabase.from('proveedor_descuentos').select('proveedor, nombre_erp, plazo_dias, regla_pago, pago_dia, pago_mes_offset'),
    ])
    setMovs((data ?? []) as Mov[])
    setFacturasP(fp ?? [])
    setDescsP(dp ?? [])
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  const pendientes = useMemo(() => movs.filter(m => m.estado === 'pendiente'), [movs])
  const term = norm(q.trim())

  // Totales por período (sobre pendientes)
  const periodo = (a: Date, b: Date) => {
    const en = pendientes.filter(m => inRange(m.fecha, a, b))
    const sale = en.filter(m => m.tipo_flujo === 'egreso').reduce((s, m) => s + m.monto, 0)
    const entra = en.filter(m => m.tipo_flujo === 'ingreso').reduce((s, m) => s + m.monto, 0)
    return { sale, entra, neto: entra - sale }
  }
  const h = hoy()
  const finMes = new Date(h.getFullYear(), h.getMonth() + 1, 0)
  const iniMesQV = new Date(h.getFullYear(), h.getMonth() + 1, 1)
  const finMesQV = new Date(h.getFullYear(), h.getMonth() + 2, 0)
  const t7 = periodo(h, addDays(h, 7))
  const tMes = periodo(h, finMes)
  const tQV = periodo(iniMesQV, finMesQV)

  // Proveedores (estimado): vencimientos por período, agregados. No crea filas; es proyección.
  const prov = useMemo(() => {
    const byErp = new Map<string, typeof descsP[number]>()
    for (const d of descsP) { if (d.nombre_erp) byErp.set(d.nombre_erp.trim().toUpperCase(), d); byErp.set(d.proveedor.trim().toUpperCase(), d) }
    const conVenc: { proveedor: string; venc: string; deuda: number }[] = []
    const sinFechaMap = new Map<string, { total: number; regla: string | null }>()
    for (const f of facturasP) {
      const d = byErp.get((f.proveedor ?? '').trim().toUpperCase())
      const venc = calcVencimiento(f.fecha_emision, d)
      if (venc) {
        conVenc.push({ proveedor: f.proveedor, venc, deuda: f.deuda ?? 0 })
      } else {
        const cur = sinFechaMap.get(f.proveedor) ?? { total: 0, regla: d?.regla_pago ?? null }
        cur.total += f.deuda ?? 0
        sinFechaMap.set(f.proveedor, cur)
      }
    }
    const sumaEn = (a: Date, b: Date) => conVenc.filter(x => inRange(x.venc, a, b)).reduce((s, x) => s + x.deuda, 0)
    const porProv = new Map<string, { total: number; prox: string }>()
    for (const x of conVenc.filter(x => inRange(x.venc, h, finMes))) {
      const cur = porProv.get(x.proveedor) ?? { total: 0, prox: x.venc }
      cur.total += x.deuda; if (x.venc < cur.prox) cur.prox = x.venc
      porProv.set(x.proveedor, cur)
    }
    const sinFecha = [...sinFechaMap.entries()].map(([proveedor, v]) => ({ proveedor, ...v })).sort((a, b) => b.total - a.total)
    return {
      t7: sumaEn(h, addDays(h, 7)), tMes: sumaEn(h, finMes), tQV: sumaEn(iniMesQV, finMesQV),
      sinFecha, sinFechaTotal: sinFecha.reduce((s, x) => s + x.total, 0),
      porProv: [...porProv.entries()].map(([proveedor, v]) => ({ proveedor, ...v })).sort((a, b) => a.prox.localeCompare(b.prox)),
    }
  }, [facturasP, descsP, h, finMes, iniMesQV, finMesQV])

  // Línea de tiempo: egresos por semana (6 semanas desde la actual)
  const semanas = useMemo(() => {
    const start = mondayOf(h)
    const arr = Array.from({ length: 6 }, (_, i) => {
      const wa = addDays(start, i * 7); const wb = addDays(wa, 6)
      const en = pendientes.filter(m => inRange(m.fecha, wa, wb))
      return {
        a: wa, b: wb,
        sale: en.filter(m => m.tipo_flujo === 'egreso').reduce((s, m) => s + m.monto, 0),
        entra: en.filter(m => m.tipo_flujo === 'ingreso').reduce((s, m) => s + m.monto, 0),
      }
    })
    return arr
  }, [pendientes])
  // escala común para ingresos y egresos (barra divergente)
  const maxFlujo = Math.max(1, ...semanas.flatMap(s => [s.sale, s.entra]))

  // Vencidas: pendientes con fecha anterior a hoy (van a una sección aparte, arriba)
  const hoyMs = h.getTime()
  const vencidas = useMemo(
    () => pendientes.filter(m => parseD(m.fecha).getTime() < hoyMs && movMatches(m, term)).sort((a, b) => a.fecha.localeCompare(b.fecha)),
    [pendientes, hoyMs, term],
  )
  const vencSale = vencidas.filter(m => m.tipo_flujo === 'egreso').reduce((s, m) => s + m.monto, 0)
  const vencEntra = vencidas.filter(m => m.tipo_flujo === 'ingreso').reduce((s, m) => s + m.monto, 0)

  // Agenda: agrupada por semana. Excluye las pendientes vencidas (esas van arriba).
  const visibles = verCumplidos ? movs : pendientes
  const grupos = useMemo(() => {
    const items = visibles.filter(m => !(m.estado === 'pendiente' && parseD(m.fecha).getTime() < hoyMs) && movMatches(m, term))
    const map = new Map<string, { a: Date; items: Mov[] }>()
    for (const m of [...items].sort((x, y) => x.fecha.localeCompare(y.fecha))) {
      const mon = mondayOf(parseD(m.fecha))
      const key = toISO(mon)
      if (!map.has(key)) map.set(key, { a: mon, items: [] })
      map.get(key)!.items.push(m)
    }
    return [...map.values()]
  }, [visibles, hoyMs, term])

  function openNew() { setForm(emptyForm()) }
  function openEdit(m: Mov) {
    setForm({
      id: m.id, tipo_flujo: m.tipo_flujo, concepto: m.concepto, contraparte: m.contraparte,
      monto: String(m.monto), fecha: m.fecha, categoria: m.categoria,
      echeq_nro: m.echeq_nro, banco: m.banco, recurrente: false, meses: 12,
    })
  }

  async function guardar() {
    if (!form) return
    const concepto = form.concepto.trim()
    const monto = parseFloat(form.monto.replace(',', '.')) || 0
    if (!concepto) { alert('Falta el concepto'); return }
    if (monto <= 0) { alert('El monto tiene que ser mayor a 0'); return }
    if (!form.fecha) { alert('Falta la fecha'); return }
    setSaving(true)
    const base = {
      tipo_flujo: form.tipo_flujo, concepto, contraparte: form.contraparte.trim(),
      monto, categoria: form.categoria, echeq_nro: form.echeq_nro.trim(), banco: form.banco.trim(),
    }
    if (form.id) {
      await supabase.from('cashflow').update({ ...base, fecha: form.fecha }).eq('id', form.id)
    } else if (form.recurrente) {
      const cuotas = Math.min(120, Math.max(1, Math.round(form.meses) || 1))
      const serie = crypto.randomUUID()
      const start = parseD(form.fecha)
      const rows = Array.from({ length: cuotas }, (_, i) => ({
        ...base, fecha: toISO(addMonths(start, i)), estado: 'pendiente', serie_id: serie,
      }))
      await supabase.from('cashflow').insert(rows)
    } else {
      await supabase.from('cashflow').insert({ ...base, fecha: form.fecha, estado: 'pendiente' })
    }
    setSaving(false); setForm(null); load()
  }

  async function toggleEstado(m: Mov) {
    await supabase.from('cashflow').update({ estado: m.estado === 'pendiente' ? 'cumplido' : 'pendiente' }).eq('id', m.id)
    load()
  }
  async function borrar(m: Mov) {
    if (m.serie_id) { setDelTarget(m); return } // serie: elegir alcance en el modal
    if (!confirm('¿Borrar este movimiento?')) return
    await supabase.from('cashflow').delete().eq('id', m.id); load()
  }
  async function borrarSerie(m: Mov, alcance: 'una' | 'siguientes' | 'todas') {
    if (alcance === 'todas') await supabase.from('cashflow').delete().eq('serie_id', m.serie_id!)
    else if (alcance === 'siguientes') await supabase.from('cashflow').delete().eq('serie_id', m.serie_id!).gte('fecha', m.fecha)
    else await supabase.from('cashflow').delete().eq('id', m.id)
    setDelTarget(null); load()
  }

  const inputCls = 'w-full border border-gray-300 rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-gray-800'

  // Fila de un movimiento (se usa en la agenda y en la sección de vencidas)
  const fila = (m: Mov, overdue = false) => {
    const eg = m.tipo_flujo === 'egreso'
    const done = m.estado === 'cumplido'
    const d = parseD(m.fecha)
    const dias = overdue ? Math.floor((hoyMs - d.getTime()) / 86400000) : 0
    return (
      <div key={m.id} className={`flex items-center gap-3 px-4 py-2.5 ${done ? 'opacity-50' : ''}`}>
        <div className="w-9 text-center shrink-0 leading-none">
          <div className="text-base font-bold text-gray-900">{d.getDate()}</div>
          <div className="text-[10px] uppercase text-gray-500">{MES[d.getMonth()]}</div>
        </div>
        <span className={`shrink-0 ${eg ? 'text-red-500' : 'text-green-600'}`}>
          {eg ? <ArrowDownRight size={16} /> : <ArrowUpRight size={16} />}
        </span>
        <div className="flex-1 min-w-0">
          <div className={`text-sm font-medium flex items-center gap-1.5 flex-wrap ${done ? 'line-through' : 'text-gray-900'}`}>
            {m.concepto}
            <span className="text-[10.5px] font-semibold bg-slate-100 text-slate-600 rounded px-1.5 py-0.5">{m.categoria}</span>
            {m.serie_id && <span className="text-[10.5px] font-semibold bg-blue-50 text-blue-700 rounded px-1.5 py-0.5">🔁 mensual</span>}
            {overdue && <span className="text-[10.5px] font-semibold bg-red-100 text-red-700 rounded px-1.5 py-0.5">hace {dias} d</span>}
          </div>
          <div className="text-xs text-gray-500">
            {m.contraparte}{m.echeq_nro ? `${m.contraparte ? ' · ' : ''}Echeq ${m.echeq_nro}` : ''}{m.banco ? ` · ${m.banco}` : ''}
          </div>
        </div>
        <div className={`font-bold whitespace-nowrap ${eg ? 'text-red-700' : 'text-green-700'}`}>
          {eg ? '−' : '+'} {fmtMoney(m.monto)}
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          <button onClick={() => toggleEstado(m)} className={`p-1 ${done ? 'text-gray-400 hover:text-gray-800' : 'text-gray-400 hover:text-green-700'}`} title={done ? 'Reabrir' : 'Marcar cumplido'}>
            {done ? <RotateCcw size={15} /> : <Check size={15} />}
          </button>
          <button onClick={() => openEdit(m)} className="p-1 text-gray-400 hover:text-gray-800" title="Editar"><Pencil size={15} /></button>
          <button onClick={() => borrar(m)} className="p-1 text-gray-400 hover:text-red-600" title="Borrar"><Trash2 size={15} /></button>
        </div>
      </div>
    )
  }

  // Fila compacta para el panel angosto de vencidas (concepto arriba, monto+acciones abajo)
  const filaVencida = (m: Mov) => {
    const eg = m.tipo_flujo === 'egreso'
    const d = parseD(m.fecha)
    const dias = Math.floor((hoyMs - d.getTime()) / 86400000)
    return (
      <div key={m.id} className="px-3 py-2.5">
        <div className="flex items-start gap-2">
          <span className={`shrink-0 mt-0.5 ${eg ? 'text-red-500' : 'text-green-600'}`}>
            {eg ? <ArrowDownRight size={15} /> : <ArrowUpRight size={15} />}
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium text-gray-900 leading-snug">{m.concepto}</div>
            <div className="text-[11px] text-gray-500 mt-0.5">
              venció el {d.getDate()} {MES[d.getMonth()]} · {m.categoria}{m.contraparte ? ` · ${m.contraparte}` : ''}
            </div>
          </div>
        </div>
        <div className="flex items-center justify-between gap-2 mt-1.5 pl-6">
          <span className="text-[10.5px] font-semibold bg-red-100 text-red-700 rounded px-1.5 py-0.5 shrink-0">hace {dias} d</span>
          <div className="flex items-center gap-1.5">
            <span className={`font-bold text-sm whitespace-nowrap ${eg ? 'text-red-700' : 'text-green-700'}`}>{eg ? '−' : '+'} {fmtMoney(m.monto)}</span>
            <div className="flex gap-0.5 shrink-0">
              <button onClick={() => toggleEstado(m)} className="p-1 text-gray-400 hover:text-green-700" title="Marcar cumplido"><Check size={15} /></button>
              <button onClick={() => openEdit(m)} className="p-1 text-gray-400 hover:text-gray-800" title="Editar"><Pencil size={15} /></button>
              <button onClick={() => borrar(m)} className="p-1 text-gray-400 hover:text-red-600" title="Borrar"><Trash2 size={15} /></button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (loading) return <div className="text-center text-gray-500 py-12">Cargando...</div>

  const netoCls = (n: number) => n >= 0 ? 'text-green-700' : 'text-red-700'
  const tile = (lbl: string, p: { sale: number; entra: number; neto: number }, alert = false) => (
    <div className={`rounded-lg border p-3 ${alert ? 'border-red-300 bg-red-50' : 'border-gray-200 bg-white'}`}>
      <div className="text-[11px] uppercase tracking-wide text-gray-500">{lbl}</div>
      <div className={`text-xl font-bold ${netoCls(p.neto)}`}>{p.neto >= 0 ? '+' : '−'} {fmtMoney(Math.abs(p.neto)).replace('-', '')}</div>
      <div className="text-[11px] text-gray-500">sale {fmtMoney(p.sale)} · entra {fmtMoney(p.entra)}</div>
    </div>
  )

  return (
    <div className="max-w-5xl">
      <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Flujo de caja</h1>
          <p className="text-sm text-gray-500">Egresos e ingresos futuros — para anticiparte a fondear el banco.</p>
        </div>
        <button onClick={openNew} className="flex items-center gap-1.5 bg-gray-900 text-white rounded-lg px-4 py-2.5 text-sm font-semibold hover:bg-gray-800">
          <Plus size={16} /> Nuevo movimiento
        </button>
      </div>

      <div className="relative mb-5">
        <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
        <input value={q} onChange={e => setQ(e.target.value)}
          placeholder="Buscar por concepto, beneficiario, banco, Nº de echeq..."
          className="w-full border border-gray-300 rounded-lg pl-10 pr-9 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-gray-800" />
        {q && (
          <button onClick={() => setQ('')} title="Limpiar"
            className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700"><X size={16} /></button>
        )}
      </div>

      <div className="bg-white border border-gray-200 rounded-lg p-4 mb-5">
        <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
          <div className="text-xs uppercase tracking-wide text-gray-500">Balance por semana</div>
          <div className="flex items-center gap-3 text-[11px] text-gray-500">
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-green-400" /> entra</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-red-400" /> sale</span>
          </div>
        </div>
        <div className="flex gap-2.5">
          {semanas.map((s, i) => {
            const neto = s.entra - s.sale
            const kf = (n: number) => Math.round(n / 1000).toLocaleString('es-AR') + 'k'
            return (
              <div key={i} className="flex-1 flex flex-col items-center gap-1.5 min-w-0">
                {/* barra divergente: entra arriba (verde), sale abajo (rojo) */}
                <div className="w-full flex flex-col h-28">
                  <div className="flex-1 flex items-end">
                    {s.entra > 0 && (
                      <div className="w-full rounded-t bg-green-400" title={`Entra ${fmtMoney(s.entra)}`}
                        style={{ height: `${Math.max(6, (s.entra / maxFlujo) * 100)}%` }} />
                    )}
                  </div>
                  <div className="h-px bg-gray-300" />
                  <div className="flex-1 flex items-start">
                    {s.sale > 0 && (
                      <div className="w-full rounded-b bg-red-400" title={`Sale ${fmtMoney(s.sale)}`}
                        style={{ height: `${Math.max(6, (s.sale / maxFlujo) * 100)}%` }} />
                    )}
                  </div>
                </div>
                {/* saldo de la semana */}
                <div className={`text-[11px] font-bold ${neto > 0 ? 'text-green-700' : neto < 0 ? 'text-red-700' : 'text-gray-400'}`}>
                  {neto !== 0 ? (neto > 0 ? '+' : '−') + kf(Math.abs(neto)) : '—'}
                </div>
                {(s.entra > 0 || s.sale > 0) && (
                  <div className="text-[9px] leading-tight text-center space-x-1">
                    {s.entra > 0 && <span className="text-green-700">+{kf(s.entra)}</span>}
                    {s.sale > 0 && <span className="text-red-600">−{kf(s.sale)}</span>}
                  </div>
                )}
                <div className="text-[10px] text-gray-500 text-center leading-tight">{fLarga(s.a)}<br />{fLarga(s.b)}</div>
              </div>
            )
          })}
        </div>
      </div>

      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-5 lg:items-start">
        {/* Panel lateral (sticky en desktop): totales + vencidas */}
        <aside className="mb-4 lg:mb-0 lg:order-2 lg:sticky lg:top-4 space-y-3">
          <div className="grid grid-cols-3 lg:grid-cols-1 gap-3">
            {tile('Próximos 7 días', t7, t7.neto < 0)}
            {tile('Resto del mes', tMes)}
            {tile('Mes que viene', tQV)}
          </div>

          {/* Proveedores a pagar (estimado) — proyección agregada, no son movimientos reales */}
          {(prov.t7 > 0 || prov.tMes > 0 || prov.tQV > 0 || prov.sinFecha.length > 0) && (
            <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
              <button onClick={() => setVerProv(v => !v)} className="w-full flex items-center justify-between px-3 py-2 bg-gray-50 border-b border-gray-100 text-xs">
                <span className="font-semibold uppercase tracking-wide text-gray-500">Proveedores a pagar <span className="normal-case font-normal text-gray-400">(estimado)</span></span>
                {verProv ? <ChevronDown size={14} className="text-gray-400" /> : <ChevronRight size={14} className="text-gray-400" />}
              </button>
              <div className="px-3 py-2 space-y-1 text-sm">
                <div className="text-[10px] uppercase tracking-wide text-gray-400">Con fecha (por plazo)</div>
                <div className="flex justify-between"><span className="text-gray-500">Próx. 7 días</span><span className="font-bold text-red-700">{fmtMoney(prov.t7)}</span></div>
                <div className="flex justify-between"><span className="text-gray-500">Resto del mes</span><span className="font-semibold text-gray-800">{fmtMoney(prov.tMes)}</span></div>
                <div className="flex justify-between"><span className="text-gray-500">Mes que viene</span><span className="font-semibold text-gray-800">{fmtMoney(prov.tQV)}</span></div>
                {prov.sinFecha.length > 0 && (
                  <div className="flex justify-between pt-1.5 mt-1 border-t border-gray-100">
                    <span className="text-gray-500">Sin fecha fija (por regla)</span>
                    <span className="font-semibold text-amber-700">{fmtMoney(prov.sinFechaTotal)}</span>
                  </div>
                )}
              </div>
              {verProv && (
                <div className="border-t border-gray-100 px-3 py-2 space-y-2">
                  {prov.porProv.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-[10px] uppercase tracking-wide text-gray-400">Con fecha, hasta fin de mes</div>
                      {prov.porProv.map(p => (
                        <div key={p.proveedor} className="flex justify-between text-xs">
                          <span className="text-gray-600 truncate pr-2">{p.proveedor} <span className="text-gray-400">· {fLarga(parseD(p.prox))}</span></span>
                          <span className="font-medium text-gray-800 whitespace-nowrap">{fmtMoney(p.total)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {prov.sinFecha.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-[10px] uppercase tracking-wide text-amber-600">Sin fecha fija — se pagan por regla</div>
                      {prov.sinFecha.map(p => (
                        <div key={p.proveedor} className="flex justify-between text-xs">
                          <span className="text-gray-600 truncate pr-2" title={p.regla ?? ''}>{p.proveedor}</span>
                          <span className="font-medium text-amber-700 whitespace-nowrap">{fmtMoney(p.total)}</span>
                        </div>
                      ))}
                      <div className="text-[10px] text-gray-400 pt-0.5">La fecha exacta se define por la regla de cada uno — consultala en el Asistente de pagos.</div>
                    </div>
                  )}
                </div>
              )}
              <div className="border-t border-gray-100 px-3 py-1.5 text-[11px] text-gray-400">
                Estimado según plazos/reglas. No es un movimiento cargado — cuando le pagás a un proveedor, cargá el echeq/transferencia real.
              </div>
            </div>
          )}

          {vencidas.length > 0 && (
            <div className="bg-white border border-red-300 rounded-lg overflow-hidden">
              <div className="flex items-center justify-between px-4 py-2 bg-red-50 border-b border-red-100 text-xs">
                <span className="font-semibold uppercase tracking-wide text-red-700">⚠ Vencidas — sin pagar ({vencidas.length})</span>
                <span>
                  {vencSale > 0 && <span className="font-bold text-red-700">− {fmtMoney(vencSale)}</span>}
                  {vencSale > 0 && vencEntra > 0 && ' · '}
                  {vencEntra > 0 && <span className="font-bold text-green-700">+ {fmtMoney(vencEntra)}</span>}
                </span>
              </div>
              <div className="divide-y divide-gray-100">
                {vencidas.map(m => filaVencida(m))}
              </div>
            </div>
          )}
        </aside>

        {/* Columna principal: agenda */}
        <div className="lg:order-1 min-w-0">
          <div className="flex items-center justify-between mb-2">
            <div className="text-sm font-semibold text-gray-700">Agenda</div>
            <label className="flex items-center gap-1.5 text-xs text-gray-500 cursor-pointer">
              <input type="checkbox" checked={verCumplidos} onChange={e => setVerCumplidos(e.target.checked)} />
              Ver cumplidos
            </label>
          </div>

          {grupos.length === 0 && vencidas.length === 0 ? (
            <div className="text-center text-gray-400 py-12 bg-white border border-gray-200 rounded-lg">
              {term ? `No hay movimientos que coincidan con "${q.trim()}".` : 'No hay movimientos cargados.'}
            </div>
          ) : grupos.map(g => {
        const sale = g.items.filter(m => m.tipo_flujo === 'egreso' && m.estado === 'pendiente').reduce((s, m) => s + m.monto, 0)
        const entra = g.items.filter(m => m.tipo_flujo === 'ingreso' && m.estado === 'pendiente').reduce((s, m) => s + m.monto, 0)
        return (
          <div key={toISO(g.a)} className="bg-white border border-gray-200 rounded-lg mb-3 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-2 bg-gray-50 border-b border-gray-100 text-xs">
              <span className="font-semibold uppercase tracking-wide text-gray-500">{fLarga(g.a)} – {fLarga(addDays(g.a, 6))}</span>
              <span className="text-gray-600">
                {sale > 0 && <span className="text-red-700">− {fmtMoney(sale)}</span>}
                {sale > 0 && entra > 0 && ' · '}
                {entra > 0 && <span className="text-green-700">+ {fmtMoney(entra)}</span>}
              </span>
            </div>
            <div className="divide-y divide-gray-100">
              {g.items.map(m => fila(m))}
            </div>
          </div>
        )
      })}
        </div>
      </div>

      {form && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-40 p-4" onClick={() => setForm(null)}>
          <div className="bg-white rounded-lg shadow-xl w-full max-w-md p-5 max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-bold text-gray-900">{form.id ? 'Editar movimiento' : 'Nuevo movimiento'}</h2>
              <button onClick={() => setForm(null)} className="text-gray-400 hover:text-gray-600"><X size={18} /></button>
            </div>

            <div className="grid grid-cols-2 gap-1 mb-3">
              {(['egreso', 'ingreso'] as Flujo[]).map(tf => (
                <button key={tf} onClick={() => setForm({ ...form, tipo_flujo: tf, categoria: CATS[tf][0] })}
                  className={`rounded px-2 py-2 text-sm font-semibold border ${
                    form.tipo_flujo === tf
                      ? (tf === 'egreso' ? 'bg-red-600 text-white border-red-600' : 'bg-green-600 text-white border-green-600')
                      : 'bg-white text-gray-600 border-gray-300'
                  }`}>
                  {tf === 'egreso' ? 'Sale (egreso)' : 'Entra (ingreso)'}
                </button>
              ))}
            </div>

            <div className="space-y-2.5">
              <div>
                <label className="block text-xs text-gray-500 mb-1">Concepto *</label>
                <input value={form.concepto} onChange={e => setForm({ ...form, concepto: e.target.value })} className={inputCls}
                  placeholder={form.tipo_flujo === 'egreso' ? 'Ej: Cuota préstamo Banco Nación' : 'Ej: Liquidación Visa'} />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs text-gray-500 mb-1">Monto *</label>
                  <input type="text" inputMode="decimal" value={form.monto} onChange={e => setForm({ ...form, monto: e.target.value })} className={inputCls} placeholder="0" />
                </div>
                <div>
                  <label className="block text-xs text-gray-500 mb-1">Fecha *</label>
                  <input type="date" value={form.fecha} onChange={e => setForm({ ...form, fecha: e.target.value })} className={inputCls} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs text-gray-500 mb-1">Tipo</label>
                  <select value={form.categoria} onChange={e => setForm({ ...form, categoria: e.target.value })} className={inputCls}>
                    {CATS[form.tipo_flujo].map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-gray-500 mb-1">{form.tipo_flujo === 'egreso' ? 'Beneficiario' : 'Origen'}</label>
                  <input value={form.contraparte} onChange={e => setForm({ ...form, contraparte: e.target.value })} className={inputCls}
                    placeholder={form.tipo_flujo === 'egreso' ? 'Proveedor...' : 'Tarjeta / cliente...'} />
                </div>
              </div>
              {form.categoria === 'Echeq' && (
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs text-gray-500 mb-1">Nº de echeq</label>
                    <input value={form.echeq_nro} onChange={e => setForm({ ...form, echeq_nro: e.target.value })} className={inputCls} />
                  </div>
                  <div>
                    <label className="block text-xs text-gray-500 mb-1">Banco / cuenta</label>
                    <input value={form.banco} onChange={e => setForm({ ...form, banco: e.target.value })} className={inputCls} />
                  </div>
                </div>
              )}
              {!form.id && (
                <div className={`rounded border p-2.5 ${form.recurrente ? 'bg-blue-50 border-blue-300' : 'border-gray-200'}`}>
                  <label className={`flex items-center gap-2 text-sm cursor-pointer ${form.recurrente ? 'text-blue-800' : 'text-gray-600'}`}>
                    <input type="checkbox" checked={form.recurrente} onChange={e => setForm({ ...form, recurrente: e.target.checked })} />
                    🔁 Se repite todos los meses (ej: cuotas de un préstamo)
                  </label>
                  {form.recurrente && (
                    <div className="flex items-center gap-2 mt-2.5 text-sm text-blue-900">
                      <span>Cantidad de cuotas / meses:</span>
                      <input type="number" min={1} max={120} value={form.meses}
                        onChange={e => setForm({ ...form, meses: parseInt(e.target.value) || 1 })}
                        className="w-16 border border-blue-300 rounded px-2 py-1 text-sm text-center" />
                      <span className="text-xs text-blue-700">
                        → hasta {(() => { const d = addMonths(parseD(form.fecha), (Math.max(1, form.meses) - 1)); return `${MES[d.getMonth()]} ${d.getFullYear()}` })()}
                      </span>
                    </div>
                  )}
                </div>
              )}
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

      {delTarget && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-40 p-4" onClick={() => setDelTarget(null)}>
          <div className="bg-white rounded-lg shadow-xl w-full max-w-sm p-5" onClick={e => e.stopPropagation()}>
            <h2 className="font-bold text-gray-900 mb-1">Borrar movimiento recurrente</h2>
            <p className="text-sm text-gray-500 mb-4">
              «{delTarget.concepto}» del {parseD(delTarget.fecha).getDate()} {MES[parseD(delTarget.fecha).getMonth()]} {parseD(delTarget.fecha).getFullYear()} se repite. ¿Qué querés borrar?
            </p>
            <div className="space-y-2">
              <button onClick={() => borrarSerie(delTarget, 'una')}
                className="w-full text-left px-3 py-2.5 rounded border border-gray-200 hover:bg-gray-50 text-sm">
                <b>Solo esta</b> — el mes {MES[parseD(delTarget.fecha).getMonth()]} {parseD(delTarget.fecha).getFullYear()}
              </button>
              <button onClick={() => borrarSerie(delTarget, 'siguientes')}
                className="w-full text-left px-3 py-2.5 rounded border border-gray-200 hover:bg-gray-50 text-sm">
                <b>Esta y las siguientes</b> — desde este mes en adelante
              </button>
              <button onClick={() => borrarSerie(delTarget, 'todas')}
                className="w-full text-left px-3 py-2.5 rounded border border-red-200 text-red-700 hover:bg-red-50 text-sm">
                <b>Toda la serie</b> — todas las cuotas
              </button>
            </div>
            <div className="flex justify-end mt-4">
              <button onClick={() => setDelTarget(null)} className="px-4 py-2 text-sm font-medium text-gray-600 hover:text-gray-900">Cancelar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
