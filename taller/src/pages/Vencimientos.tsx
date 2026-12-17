import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import * as XLSX from 'xlsx'
import { supabase } from '../lib/supabase'
import { fmtMoney } from '../lib/format'
import { calcVencimiento } from '../lib/vencimiento'
import { Upload, ChevronDown, ChevronRight, Settings, CalendarClock, Percent, Check } from 'lucide-react'

interface Factura { id: string; proveedor: string; nro: string | null; fecha_emision: string | null; total: number | null; deuda: number | null }
interface Desc {
  id: string; proveedor: string; descuentos: { pct: number; tipo: string }[]; observaciones: string | null
  nombre_erp: string | null; plazo_dias: number | null; pronto_pago_dias: number | null; pp_aplicado: boolean; regla_pago: string | null
  pago_dia: number | null; pago_mes_offset: number | null
}

type Filtro = 'semana' | 'mes' | 'vencidas' | 'sin_plazo' | 'todo'

const parseD = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
const toISO = (dt: Date) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
const hoy = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d }
const addDays = (dt: Date, n: number) => { const d = new Date(dt); d.setDate(d.getDate() + n); return d }
const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
const fFecha = (iso: string | null) => iso ? `${parseD(iso).getDate()} ${MES[parseD(iso).getMonth()]}` : '—'
const num = (v: unknown) => { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/\./g, '').replace(',', '.')); return isNaN(n) ? 0 : n }
const prontoPct = (d?: Desc) => d?.descuentos?.find(x => /pronto/i.test(x.tipo))?.pct ?? null

function toISODate(v: unknown): string | null {
  if (v instanceof Date) return toISO(new Date(v.getFullYear(), v.getMonth(), v.getDate()))
  const s = String(v ?? '').trim()
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10)
  const m = s.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/)
  if (m) { const [, d, mo, y] = m; const yy = y.length === 2 ? '20' + y : y; return `${yy}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}` }
  return null
}

export function Vencimientos() {
  const [facturas, setFacturas] = useState<Factura[]>([])
  const [descs, setDescs] = useState<Desc[]>([])
  const [loading, setLoading] = useState(true)
  const [filtro, setFiltro] = useState<Filtro>('semana')
  const [importing, setImporting] = useState(false)
  const [abiertos, setAbiertos] = useState<Record<string, boolean>>({})
  const fileRef = useRef<HTMLInputElement>(null)

  async function load() {
    const [{ data: f }, { data: p }] = await Promise.all([
      supabase.from('facturas_proveedor').select('*').order('fecha_emision'),
      supabase.from('proveedor_descuentos').select('*'),
    ])
    setFacturas((f ?? []) as Factura[])
    setDescs((p ?? []) as Desc[])
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  // mapa por nombre ERP (y por nombre corto como fallback)
  const byErp = useMemo(() => {
    const m = new Map<string, Desc>()
    for (const d of descs) { if (d.nombre_erp) m.set(d.nombre_erp.trim().toUpperCase(), d); m.set(d.proveedor.trim().toUpperCase(), d) }
    return m
  }, [descs])
  const descDe = (proveedorErp: string) => byErp.get(proveedorErp.trim().toUpperCase())

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (fileRef.current) fileRef.current.value = ''
    if (!file) return
    setImporting(true)
    try {
      const buf = await file.arrayBuffer()
      const wb = XLSX.read(buf, { cellDates: true })
      const ws = wb.Sheets[wb.SheetNames[0]]
      const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true })
      const hi = rows.findIndex(r => Array.isArray(r) && r.some(c => String(c).trim().toUpperCase() === 'PROVEEDOR'))
      if (hi < 0) { alert('No encontré la fila de encabezados (FECHA / PROVEEDOR / ...).'); setImporting(false); return }
      const header = (rows[hi] as unknown[]).map(c => String(c).trim().toUpperCase())
      const ix = { fecha: header.indexOf('FECHA'), prov: header.indexOf('PROVEEDOR'), desc: header.findIndex(h => h.startsWith('DESCRIPCI')), total: header.indexOf('TOTAL'), deuda: header.indexOf('DEUDA') }
      const parsed = (rows.slice(hi + 1) as unknown[][])
        .filter(r => r[ix.prov] && String(r[ix.prov]).trim().toUpperCase() !== 'TOTAL:')
        .map(r => ({ proveedor: String(r[ix.prov]).trim(), fecha_emision: toISODate(r[ix.fecha]), nro: String(r[ix.desc] ?? '').replace(/^factura\s+/i, '').trim() || null, total: num(r[ix.total]), deuda: num(r[ix.deuda]) }))
      if (parsed.length === 0) { alert('No se leyeron facturas del archivo.'); setImporting(false); return }
      await supabase.from('facturas_proveedor').delete().neq('id', '00000000-0000-0000-0000-000000000000')
      for (let i = 0; i < parsed.length; i += 200) {
        const { error } = await supabase.from('facturas_proveedor').insert(parsed.slice(i, i + 200))
        if (error) { alert('Error al cargar: ' + error.message); setImporting(false); return }
      }
      // dar de alta en el maestro los proveedores nuevos (sin match por nombre ERP)
      const nuevos = [...new Set(parsed.map(p => p.proveedor))].filter(n => !descDe(n))
      if (nuevos.length) await supabase.from('proveedor_descuentos').insert(nuevos.map(n => ({ proveedor: n, nombre_erp: n, descuentos: [] })))
      await load()
      alert(`Listo: ${parsed.length} facturas cargadas.${nuevos.length ? ` ${nuevos.length} proveedor(es) nuevo(s) agregados al maestro.` : ''}`)
    } catch (err) {
      alert('Error al leer el archivo: ' + (err as Error).message)
    }
    setImporting(false)
  }

  const h = hoy(); const hoyISO = toISO(h)
  const finSemana = toISO(addDays(h, (7 - h.getDay()) % 7))
  const finMes = toISO(new Date(h.getFullYear(), h.getMonth() + 1, 0))

  const calc = useMemo(() => facturas.map(f => {
    const d = descDe(f.proveedor)
    const emi = f.fecha_emision
    const venc = calcVencimiento(emi, d)
    const ppPct = prontoPct(d)
    const ppFecha = (emi && d?.pronto_pago_dias != null) ? toISO(addDays(parseD(emi), d.pronto_pago_dias)) : null
    const ppVigente = !d?.pp_aplicado && !!ppFecha && hoyISO <= ppFecha && ppPct != null
    return { f, d, venc, ppPct, ppFecha, ppVigente, ppAplicado: !!d?.pp_aplicado, regla: d?.regla_pago ?? null, sinPlazo: !venc }
  }), [facturas, descs, hoyISO]) // eslint-disable-line react-hooks/exhaustive-deps

  const filtradas = useMemo(() => calc.filter(c => {
    if (filtro === 'sin_plazo') return c.sinPlazo
    if (filtro === 'todo') return true
    if (!c.venc) return false
    if (filtro === 'vencidas') return c.venc < hoyISO
    if (filtro === 'semana') return c.venc >= hoyISO && c.venc <= finSemana
    if (filtro === 'mes') return c.venc >= hoyISO && c.venc <= finMes
    return true
  }), [calc, filtro, hoyISO, finSemana, finMes])

  const grupos = useMemo(() => {
    const m = new Map<string, typeof filtradas>()
    for (const c of filtradas) { const a = m.get(c.f.proveedor) ?? []; a.push(c); m.set(c.f.proveedor, a) }
    return [...m.entries()]
      .map(([prov, arr]) => ({ prov, d: arr[0]?.d, arr: arr.slice().sort((a, b) => (a.venc ?? a.f.fecha_emision ?? '').localeCompare(b.venc ?? b.f.fecha_emision ?? '')), deuda: arr.reduce((s, c) => s + (c.f.deuda ?? 0), 0) }))
      .sort((a, b) => (a.arr[0]?.venc ?? '9999').localeCompare(b.arr[0]?.venc ?? '9999'))
  }, [filtradas])

  const totalFiltrado = filtradas.reduce((s, c) => s + (c.f.deuda ?? 0), 0)
  const sinPlazoCount = calc.filter(c => c.sinPlazo).length

  if (loading) return <div className="text-center text-gray-500 py-12">Cargando...</div>

  const FILTROS: [Filtro, string][] = [['semana', 'Esta semana'], ['mes', 'Este mes'], ['vencidas', 'Vencidas'], ['sin_plazo', `Sin plazo (${sinPlazoCount})`], ['todo', 'Todas']]

  return (
    <div className="max-w-5xl">
      <div className="flex items-center justify-between mb-1 flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <CalendarClock className="text-gray-700" size={22} />
          <h1 className="text-xl font-bold text-gray-900">Vencimientos de proveedores</h1>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/descuentos" className="flex items-center gap-1.5 border border-gray-300 text-gray-700 rounded-lg px-3 py-2 text-sm font-medium hover:bg-gray-50">
            <Settings size={15} /> Descuentos y plazos
          </Link>
          <button onClick={() => fileRef.current?.click()} disabled={importing}
            className="flex items-center gap-1.5 bg-gray-900 text-white rounded-lg px-4 py-2 text-sm font-semibold hover:bg-gray-800 disabled:opacity-50">
            <Upload size={15} /> {importing ? 'Cargando...' : 'Subir informe'}
          </button>
          <input ref={fileRef} type="file" accept=".xls,.xlsx,.csv" onChange={onFile} className="hidden" />
        </div>
      </div>
      <p className="text-sm text-gray-500 mb-4">
        {facturas.length > 0 ? `${facturas.length} facturas adeudadas cargadas.` : 'Subí el informe de “facturas sin cancelar” del ERP.'}
        {sinPlazoCount > 0 && <span className="text-amber-700"> · {sinPlazoCount} sin plazo (cargá el plazo en “Descuentos y plazos”).</span>}
      </p>

      <div className="flex items-center gap-1.5 mb-3 flex-wrap">
        {FILTROS.map(([k, lbl]) => (
          <button key={k} onClick={() => setFiltro(k)}
            className={`px-3 py-1.5 rounded text-sm font-medium ${filtro === k ? 'bg-gray-900 text-white' : 'bg-white border border-gray-300 text-gray-600 hover:bg-gray-50'}`}>{lbl}</button>
        ))}
        <span className="ml-auto text-sm text-gray-600">A pagar: <b className="text-gray-900">{fmtMoney(totalFiltrado)}</b></span>
      </div>

      {grupos.length === 0 ? (
        <div className="text-center text-gray-400 py-12 bg-white border border-gray-200 rounded-lg">
          {filtro === 'sin_plazo' ? 'Todos los proveedores con facturas tienen plazo cargado 👍' : 'Nada en este período.'}
        </div>
      ) : (
        <div className="space-y-3">
          {grupos.map(g => {
            const abierto = abiertos[g.prov] ?? true
            const d = g.d
            return (
              <div key={g.prov} className="bg-white border border-gray-200 rounded-lg overflow-hidden">
                <button onClick={() => setAbiertos(a => ({ ...a, [g.prov]: !abierto }))} className="w-full flex items-center gap-2 px-4 py-2.5 bg-gray-50 border-b border-gray-100 text-left">
                  {abierto ? <ChevronDown size={15} className="text-gray-400" /> : <ChevronRight size={15} className="text-gray-400" />}
                  <span className="font-bold text-gray-900">{d?.proveedor ?? g.prov}</span>
                  {d?.plazo_dias != null && <span className="text-[11px] text-gray-500">{d.plazo_dias}d</span>}
                  {d?.pp_aplicado && prontoPct(d) != null && <span className="text-[11px] bg-green-100 text-green-700 rounded px-1.5 py-0.5">PP {prontoPct(d)}% aplicado</span>}
                  <span className="ml-auto text-sm font-bold text-red-600">{fmtMoney(g.deuda)}</span>
                </button>
                {abierto && (
                  <div className="divide-y divide-gray-50">
                    {g.arr.map(c => {
                      const vencido = c.venc && c.venc <= hoyISO
                      return (
                        <div key={c.f.id} className="flex items-center gap-3 px-4 py-2 text-sm flex-wrap">
                          <span className="font-mono text-xs text-gray-500 w-32 truncate" title={c.f.nro ?? ''}>{c.f.nro ?? '—'}</span>
                          <span className="text-gray-500 text-xs w-20">emit {fFecha(c.f.fecha_emision)}</span>
                          <span className={`text-xs w-28 ${vencido ? 'text-red-600 font-semibold' : 'text-gray-700'}`}>
                            {c.venc ? `vence ${fFecha(c.venc)}` : c.regla ? <span className="text-amber-600" title={c.regla}>según regla</span> : <span className="text-amber-600">sin plazo</span>}
                          </span>
                          {c.ppAplicado && c.ppPct != null && (
                            <span className="inline-flex items-center gap-1 text-[11px] bg-green-50 text-green-700 border border-green-200 rounded px-1.5 py-0.5 whitespace-nowrap"><Check size={10} /> ya con {c.ppPct}%</span>
                          )}
                          {c.ppVigente && (
                            <span className="inline-flex items-center gap-1 text-[11px] bg-green-50 text-green-700 border border-green-200 rounded px-1.5 py-0.5 whitespace-nowrap" title={`Pagando antes del ${fFecha(c.ppFecha)} aplicás ${c.ppPct}%`}>
                              <Percent size={10} /> hasta {fFecha(c.ppFecha)} ({c.ppPct}%)
                            </span>
                          )}
                          <span className="ml-auto font-semibold text-gray-900 whitespace-nowrap">{fmtMoney(c.f.deuda ?? 0)}</span>
                        </div>
                      )
                    })}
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
