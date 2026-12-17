import { useEffect, useMemo, useState } from 'react'
import * as XLSX from 'xlsx'
import { supabase } from '../../lib/supabase'
import { fmtMoney, fmtDate } from '../../lib/format'
import { Upload, Undo2 } from 'lucide-react'

interface Modelo { id: string; codigo: string; codigo_proveedor: string | null; codigo_fabricante: string | null; nombre: string; costo_reposicion: number; tarifa_estrategia: string; tarifa_valor: number | null }
interface Imp { id: string; proveedor: string | null; archivo: string | null; filas: number; estado: string; created_at: string }
interface Mapeo { codCol: string; buscarPor: 'cualquiera' | 'codigo' | 'codigo_proveedor' | 'codigo_fabricante'; costoCol: string; descCol: string; descFijo: string; ivaIncluido: boolean; moneda: 'ARS' | 'USD'; tc: string; header: number }
interface Fila { n: number; codigo: string; modelo?: Modelo; costoNuevo: number | null; error?: string; dup: boolean; var: number | null; tarifaNueva: number | null; extraordinaria: boolean; protegida: boolean; incluir: boolean }
const input = 'border border-gray-300 rounded px-2 py-1.5 text-sm w-full'
const MAPEO0: Mapeo = { codCol: '', buscarPor: 'cualquiera', costoCol: '', descCol: '', descFijo: '', ivaIncluido: false, moneda: 'ARS', tc: '', header: 1 }

/** Número con formato argentino (1.234,56) o plano. */
export function parseAR(v: unknown): number | null {
  if (typeof v === 'number') return isFinite(v) ? v : null
  let s = String(v ?? '').replace(/[^\d.,-]/g, '')
  if (!s) return null
  if (s.includes('.') && s.includes(',')) s = s.replace(/\./g, '').replace(',', '.')
  else if (s.includes(',')) s = s.replace(',', '.')
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '')
  const n = Number(s); return isFinite(n) ? n : null
}

export function ProImportar() {
  const [modelos, setModelos] = useState<Modelo[]>([]); const [cfg, setCfg] = useState({ tarifa_pct: 12, redondeo: 500, umbral: 30, iva: 21 })
  const [hist, setHist] = useState<Imp[]>([]); const [saved, setSaved] = useState<{ proveedor: string; mapeo: Mapeo }[]>([])
  const [wb, setWb] = useState<XLSX.WorkBook | null>(null); const [archivo, setArchivo] = useState(''); const [hoja, setHoja] = useState('')
  const [proveedor, setProveedor] = useState(''); const [m, setM] = useState<Mapeo>(MAPEO0)
  const [filas, setFilas] = useState<Fila[] | null>(null); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false)

  async function load() {
    const [a, c, h, s] = await Promise.all([supabase.from('pro_modelos').select('id,codigo,codigo_proveedor,codigo_fabricante,nombre,costo_reposicion,tarifa_estrategia,tarifa_valor').is('deleted_at', null),
      supabase.from('pro_config').select('clave,valor'), supabase.from('pro_importaciones').select('*').order('created_at', { ascending: false }).limit(20), supabase.from('pro_import_configs').select('proveedor,mapeo')])
    setModelos((a.data ?? []) as Modelo[]); setHist((h.data ?? []) as Imp[]); setSaved((s.data ?? []) as { proveedor: string; mapeo: Mapeo }[])
    const o = { tarifa_pct: 12, redondeo: 500, umbral: 30, iva: 21 }
    ;((c.data ?? []) as { clave: string; valor: unknown }[]).forEach(r => { const n = Number(r.valor); if (r.clave === 'tarifa_pct') o.tarifa_pct = n; if (r.clave === 'redondeo_multiplo') o.redondeo = n; if (r.clave === 'umbral_variacion_pct') o.umbral = n; if (r.clave === 'iva_pct') o.iva = n })
    setCfg(o)
  }
  useEffect(() => { load() }, [])

  async function leer(file: File) {
    const buf = await file.arrayBuffer()
    const w = XLSX.read(buf, { type: 'array', raw: file.name.toLowerCase().endsWith('.csv') })
    setWb(w); setArchivo(file.name); setHoja(w.SheetNames[0]); setFilas(null)
  }
  const matrices = useMemo(() => {
    if (!wb || !hoja) return null
    const ws = wb.Sheets[hoja]
    return { txt: XLSX.utils.sheet_to_json<string[]>(ws, { header: 1, raw: false, defval: '' }), raw: XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: '' }) }
  }, [wb, hoja])
  const cabeceras = matrices ? (matrices.txt[m.header - 1] ?? []).map((h, i) => ({ i: String(i), label: `${XLSX.utils.encode_col(i)} · ${String(h).slice(0, 28) || '(vacía)'}` })) : []

  function tarifaDe(mo: Modelo, costo: number) {
    if (mo.tarifa_estrategia === 'manual') return mo.tarifa_valor ?? 0
    const pct = mo.tarifa_estrategia === 'pct_costo' ? (mo.tarifa_valor ?? 0) : cfg.tarifa_pct
    return Math.round((costo * pct / 100) / cfg.redondeo) * cfg.redondeo
  }

  function previsualizar() {
    if (!matrices) return
    const idx = (k: 'cualquiera' | 'codigo' | 'codigo_proveedor' | 'codigo_fabricante', code: string) => {
      const c = code.trim().toLowerCase(); if (!c) return undefined
      return modelos.find(mo => (k === 'cualquiera' || k === 'codigo') && mo.codigo.toLowerCase() === c) ?? modelos.find(mo => (k === 'cualquiera' || k === 'codigo_proveedor') && (mo.codigo_proveedor ?? '').toLowerCase() === c)
        ?? modelos.find(mo => (k === 'cualquiera' || k === 'codigo_fabricante') && (mo.codigo_fabricante ?? '').toLowerCase() === c)
    }
    const cc = Number(m.codCol), kc = Number(m.costoCol), dc = m.descCol === '' ? -1 : Number(m.descCol)
    const tc = m.moneda === 'USD' ? parseAR(m.tc) : 1
    const out: Fila[] = []
    for (let r = m.header; r < matrices.txt.length; r++) {
      const codigo = String(matrices.txt[r][cc] ?? '').trim()
      if (!codigo && matrices.txt[r].every(x => !String(x).trim())) continue
      const rawCosto = matrices.raw[r]?.[kc]; const crudo = parseAR(rawCosto === '' || rawCosto === undefined ? matrices.txt[r][kc] : rawCosto)
      const desc = dc >= 0 ? (parseAR(matrices.raw[r]?.[dc] ?? matrices.txt[r][dc]) ?? 0) : (parseAR(m.descFijo) ?? 0)
      const modelo = idx(m.buscarPor, codigo)
      let error: string | undefined; let costo: number | null = null
      if (!modelo) error = 'Código desconocido'
      else if (crudo === null || String(rawCosto ?? '').trim() === '' && !String(matrices.txt[r][kc]).trim()) error = 'Sin costo (no se modifica)'
      else if (crudo <= 0) error = 'Costo inválido'
      else if (m.moneda === 'USD' && !tc) error = 'Falta el tipo de cambio'
      else costo = Math.round(crudo * (1 - desc / 100) / (m.ivaIncluido ? 1 + cfg.iva / 100 : 1) * (tc ?? 1) * 100) / 100
      const v = modelo && costo !== null && modelo.costo_reposicion > 0 ? (costo - modelo.costo_reposicion) / modelo.costo_reposicion * 100 : null
      out.push({ n: r + 1, codigo, modelo, costoNuevo: costo, error, dup: false, var: v, tarifaNueva: modelo && costo !== null ? tarifaDe(modelo, costo) : null,
        extraordinaria: v !== null && Math.abs(v) > cfg.umbral, protegida: modelo?.tarifa_estrategia === 'manual', incluir: false })
    }
    const cnt: Record<string, number> = {}; out.forEach(f => { if (f.modelo) cnt[f.modelo.id] = (cnt[f.modelo.id] ?? 0) + 1 })
    out.forEach(f => { f.dup = !!f.modelo && cnt[f.modelo.id] > 1; if (f.dup) f.error = 'Código repetido en el archivo'; f.incluir = !f.error && f.costoNuevo !== null && f.costoNuevo !== f.modelo?.costo_reposicion && !f.extraordinaria })
    setFilas(out)
  }

  async function aplicar() {
    if (!filas) return
    const sel = filas.filter(f => f.incluir && f.modelo && f.costoNuevo !== null)
    if (!confirm(`¿Aplicar ${sel.length} cambios de costo?`)) return
    setBusy(true)
    const { error } = await supabase.rpc('pro_aplicar_importacion', { p_meta: { proveedor, archivo, tipo_cambio: m.moneda === 'USD' ? m.tc : null, mapeo: m }, p_items: sel.map(f => ({ modelo_id: f.modelo!.id, costo_nuevo: f.costoNuevo })) })
    setBusy(false)
    if (error) { setMsg(error.message); return }
    setMsg(`Se actualizaron ${sel.length} costos.`); setFilas(null); setWb(null); load()
  }
  async function guardarMapeo() { if (!proveedor) return; const { error } = await supabase.from('pro_import_configs').upsert({ proveedor, mapeo: m, updated_at: new Date().toISOString() }, { onConflict: 'proveedor' }); setMsg(error ? error.message : 'Configuración del proveedor guardada'); load() }
  async function revertir(i: Imp) {
    if (!confirm('¿Revertir esta importación? Solo se revierten los costos que no cambiaron después.')) return
    const { data, error } = await supabase.rpc('pro_revertir_importacion', { p_id: i.id })
    setMsg(error ? error.message : `Revertidos ${(data as { revertidos: number }).revertidos}; omitidos por cambios posteriores: ${(data as { omitidos_por_cambios_posteriores: number }).omitidos_por_cambios_posteriores}`); load()
  }
  function exportar() {
    const ws = XLSX.utils.aoa_to_sheet([['codigo', 'codigo_proveedor', 'codigo_fabricante', 'nombre', 'costo_reposicion'], ...modelos.map(x => [x.codigo, x.codigo_proveedor ?? '', x.codigo_fabricante ?? '', x.nombre, x.costo_reposicion])])
    const w = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(w, ws, 'Costos'); XLSX.writeFile(w, 'plantilla_costos_pro.xlsx')
  }

  const resumen = filas ? { total: filas.length, ok: filas.filter(f => f.incluir).length, desconocidos: filas.filter(f => f.error === 'Código desconocido').length, errores: filas.filter(f => f.error && f.error !== 'Código desconocido').length, extra: filas.filter(f => f.extraordinaria).length } : null
  const sel = 'border border-gray-300 rounded px-2 py-1.5 text-sm w-full bg-white'
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3 flex-wrap"><h1 className="text-2xl font-bold flex-1">Actualizar costos</h1><button onClick={exportar} className="text-sm border rounded px-3 py-2">Descargar plantilla / catálogo actual</button></div>
      {msg && <div className="text-sm bg-blue-50 text-blue-900 rounded p-3">{msg}</div>}

      <section className="bg-white border rounded-lg p-4 space-y-3">
        <div className="flex items-center gap-3 flex-wrap">
          <label className="flex items-center gap-2 border-2 border-dashed rounded-lg px-4 py-3 text-sm cursor-pointer hover:bg-gray-50"><Upload size={16} /> {archivo || 'Elegí un Excel (.xlsx) o CSV'}<input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={e => e.target.files?.[0] && leer(e.target.files[0])} /></label>
          {wb && <select className={sel + ' w-48'} value={hoja} onChange={e => { setHoja(e.target.value); setFilas(null) }}>{wb.SheetNames.map(n => <option key={n}>{n}</option>)}</select>}
        </div>
        {wb && matrices && <>
          <div className="grid sm:grid-cols-3 gap-2">
            <label className="text-xs text-gray-500">Proveedor<input className={input} list="provs" value={proveedor} onChange={e => { setProveedor(e.target.value); const s = saved.find(x => x.proveedor === e.target.value); if (s) setM({ ...MAPEO0, ...s.mapeo }) }} /><datalist id="provs">{saved.map(s => <option key={s.proveedor} value={s.proveedor} />)}</datalist></label>
            <label className="text-xs text-gray-500">Fila de encabezados<input className={input} type="number" min={1} value={m.header} onChange={e => setM({ ...m, header: Number(e.target.value) || 1 })} /></label>
            <label className="text-xs text-gray-500">Identificar por<select className={sel} value={m.buscarPor} onChange={e => setM({ ...m, buscarPor: e.target.value as Mapeo['buscarPor'] })}><option value="cualquiera">Cualquier código</option><option value="codigo">Código interno</option><option value="codigo_proveedor">Código de proveedor</option><option value="codigo_fabricante">Código de fabricante</option></select></label>
            <label className="text-xs text-gray-500">Columna del código<select className={sel} value={m.codCol} onChange={e => setM({ ...m, codCol: e.target.value })}><option value="">Elegí…</option>{cabeceras.map(c => <option key={c.i} value={c.i}>{c.label}</option>)}</select></label>
            <label className="text-xs text-gray-500">Columna del costo<select className={sel} value={m.costoCol} onChange={e => setM({ ...m, costoCol: e.target.value })}><option value="">Elegí…</option>{cabeceras.map(c => <option key={c.i} value={c.i}>{c.label}</option>)}</select></label>
            <label className="text-xs text-gray-500">Descuento del proveedor<div className="flex gap-1"><select className={sel} value={m.descCol} onChange={e => setM({ ...m, descCol: e.target.value })}><option value="">Fijo →</option>{cabeceras.map(c => <option key={c.i} value={c.i}>{c.label}</option>)}</select>{m.descCol === '' && <input className={input + ' w-20'} placeholder="%" value={m.descFijo} onChange={e => setM({ ...m, descFijo: e.target.value })} />}</div></label>
            <label className="text-xs text-gray-500">Moneda<select className={sel} value={m.moneda} onChange={e => setM({ ...m, moneda: e.target.value as 'ARS' | 'USD' })}><option value="ARS">Pesos (ARS)</option><option value="USD">Dólares (USD)</option></select></label>
            {m.moneda === 'USD' && <label className="text-xs text-gray-500">Tipo de cambio (queda registrado)<input className={input} value={m.tc} onChange={e => setM({ ...m, tc: e.target.value })} placeholder="ej: 1250,50" /></label>}
            <label className="flex items-center gap-2 text-sm self-end pb-2"><input type="checkbox" checked={m.ivaIncluido} onChange={e => setM({ ...m, ivaIncluido: e.target.checked })} /> La lista trae IVA incluido (se quita el {cfg.iva}%)</label>
          </div>
          <div className="flex gap-2"><button disabled={!m.codCol || !m.costoCol} onClick={previsualizar} className="bg-carril-blue text-white rounded px-4 py-2 text-sm disabled:opacity-50">Previsualizar cambios</button><button disabled={!proveedor || !m.codCol || !m.costoCol} onClick={guardarMapeo} className="border rounded px-3 py-2 text-sm disabled:opacity-50">Guardar configuración de “{proveedor || 'proveedor'}”</button></div>
          <p className="text-xs text-gray-400">No se crean herramientas nuevas, las celdas vacías no pisan costos y los códigos se leen como texto (se conservan los ceros iniciales).</p>
        </>}
      </section>

      {filas && resumen && <section className="bg-white border rounded-lg">
        <div className="p-3 border-b flex flex-wrap gap-4 text-sm items-center">
          <span><b>{resumen.total}</b> filas</span><span className="text-green-700"><b>{resumen.ok}</b> a aplicar</span><span className="text-gray-500">{resumen.desconocidos} desconocidos</span><span className="text-red-600">{resumen.errores} con error</span>
          {resumen.extra > 0 && <span className="text-amber-700">{resumen.extra} variaciones &gt; {cfg.umbral}% (revisalas y tildalas a mano)</span>}
          <div className="flex-1" /><button disabled={busy || resumen.ok === 0} onClick={aplicar} className="bg-carril-orange text-white rounded px-4 py-2 text-sm font-semibold disabled:opacity-50">{busy ? 'Aplicando…' : `Aplicar ${resumen.ok} cambios`}</button>
        </div>
        <div className="overflow-x-auto max-h-[28rem]"><table className="w-full text-sm"><thead className="bg-gray-50 text-xs text-gray-500 sticky top-0"><tr><th className="p-2"></th><th className="p-2 text-left">Fila</th><th className="p-2 text-left">Código</th><th className="p-2 text-left">Herramienta</th><th className="p-2 text-right">Costo actual</th><th className="p-2 text-right">Costo nuevo</th><th className="p-2 text-right">Var.</th><th className="p-2 text-right">Tarifa resultante</th><th className="p-2 text-left">Aviso</th></tr></thead>
          <tbody>{filas.map((f, i) => <tr key={i} className={`border-t ${f.error ? 'bg-gray-50 text-gray-400' : f.extraordinaria ? 'bg-amber-50' : ''}`}>
            <td className="p-2"><input type="checkbox" disabled={!!f.error || f.costoNuevo === null} checked={f.incluir} onChange={e => setFilas(fs => fs!.map((x, j) => j === i ? { ...x, incluir: e.target.checked } : x))} /></td>
            <td className="p-2">{f.n}</td><td className="p-2 font-mono">{f.codigo}</td><td className="p-2">{f.modelo?.nombre ?? '—'}</td>
            <td className="p-2 text-right">{f.modelo ? fmtMoney(f.modelo.costo_reposicion) : ''}</td><td className="p-2 text-right">{f.costoNuevo !== null ? fmtMoney(f.costoNuevo) : ''}</td>
            <td className={`p-2 text-right ${f.extraordinaria ? 'text-amber-700 font-semibold' : ''}`}>{f.var !== null ? `${f.var > 0 ? '+' : ''}${f.var.toFixed(1)}%` : ''}</td>
            <td className="p-2 text-right">{f.tarifaNueva !== null ? fmtMoney(f.tarifaNueva) : ''}</td>
            <td className="p-2 text-xs">{f.error ?? (f.protegida ? 'Tarifa manual protegida: no cambia' : f.extraordinaria ? 'Variación extraordinaria' : f.costoNuevo === f.modelo?.costo_reposicion ? 'Sin cambios' : '')}</td></tr>)}</tbody></table></div>
      </section>}

      <section className="bg-white border rounded-lg"><h2 className="px-4 py-2.5 text-sm font-semibold border-b">Historial de importaciones</h2>
        {hist.length === 0 && <div className="px-4 py-3 text-sm text-gray-400">Todavía no hay importaciones.</div>}
        {hist.map(i => <div key={i.id} className="px-4 py-2.5 flex items-center gap-3 text-sm border-b last:border-0"><div className="flex-1"><b>{i.proveedor || 'Sin proveedor'}</b> · {i.archivo}<div className="text-xs text-gray-500">{fmtDate(i.created_at)} · {i.filas} costos · {i.estado.replace('_', ' ')}</div></div>
          {i.estado !== 'revertida' && <button onClick={() => revertir(i)} className="flex items-center gap-1 text-xs border rounded px-2 py-1"><Undo2 size={12} /> Revertir</button>}</div>)}
      </section>
    </div>
  )
}
