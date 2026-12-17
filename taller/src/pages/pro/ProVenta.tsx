import { useEffect, useMemo, useState } from 'react'
import * as XLSX from 'xlsx'
import { Plus, Upload, Pencil, Trash2, Search, ImageOff } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { Modal } from './ProOps'

interface Prod {
  id: string; codigo: string; nombre: string; marca: string | null; categoria: string | null; descripcion: string | null
  precio: number | null; foto: string | null; con_stock: boolean; publicado: boolean
}
const input = 'border border-gray-300 rounded px-2 py-1.5 text-sm w-full'
const pubUrl = (p: string) => supabase.storage.from('pro-publico').getPublicUrl(p).data.publicUrl
const money = (n: number) => n.toLocaleString('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 })
const L = ({ t, children }: { t: string; children: React.ReactNode }) => <label className="block text-xs text-gray-500">{t}{children}</label>

/** Herramientas que se venden (no se alquilan). Se cargan de a una o subiendo una lista en Excel. */
export function ProVenta() {
  const [prods, setProds] = useState<Prod[] | null>(null)
  const [q, setQ] = useState(''); const [edit, setEdit] = useState<Prod | 'nuevo' | null>(null); const [lista, setLista] = useState(false)
  const load = () => supabase.from('pro_venta').select('*').order('nombre').then(r => setProds((r.data ?? []) as Prod[]))
  useEffect(() => { load() }, [])
  const f = (prods ?? []).filter(p => (p.nombre + ' ' + p.codigo + ' ' + (p.marca ?? '') + ' ' + (p.categoria ?? '')).toLowerCase().includes(q.toLowerCase()))
  async function borrar(p: Prod) {
    if (!confirm(`¿Eliminar “${p.nombre}” de la venta?`)) return
    if (p.foto) await supabase.storage.from('pro-publico').remove([p.foto])
    await supabase.from('pro_venta').delete().eq('id', p.id); load()
  }
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 flex-wrap">
        <h1 className="text-2xl font-bold flex-1">Herramientas en venta</h1>
        <button onClick={() => setLista(true)} className="text-sm border rounded px-3 py-2 flex items-center gap-1.5"><Upload size={15} /> Cargar una lista</button>
        <button onClick={() => setEdit('nuevo')} className="text-sm bg-carril-orange text-white rounded px-3 py-2 flex items-center gap-1.5 font-medium"><Plus size={16} /> Agregar una</button>
      </div>
      <p className="text-sm text-gray-500">Lo que cargues acá aparece en la app, en “Venta de herramientas”. El cliente ve el precio y te consulta por WhatsApp; la venta la cerrás vos.</p>
      <div className="relative max-w-md">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
        <input className={input + ' pl-9'} placeholder="Buscar por nombre, código, marca…" value={q} onChange={e => setQ(e.target.value)} />
      </div>
      {prods === null && <p className="text-gray-400">Cargando…</p>}
      {prods && prods.length === 0 && <div className="bg-white border rounded-lg p-6 text-center text-gray-500 text-sm">Todavía no cargaste ninguna herramienta para vender. Agregá una o subí tu lista en Excel.</div>}
      {f.length > 0 && <div className="bg-white border border-gray-200 rounded-lg divide-y">
        {f.map(p => (
          <div key={p.id} className={`flex items-center gap-3 p-3 ${p.publicado ? '' : 'opacity-60'}`}>
            <div className="w-14 h-14 rounded bg-gray-100 grid place-items-center overflow-hidden shrink-0">{p.foto ? <img src={pubUrl(p.foto)} className="w-full h-full object-cover" alt="" /> : <ImageOff size={18} className="text-gray-300" />}</div>
            <div className="flex-1 min-w-0">
              <div className="font-medium text-gray-900 truncate">{p.nombre}</div>
              <div className="text-xs text-gray-500 truncate">{[p.codigo, p.marca, p.categoria].filter(Boolean).join(' · ')}</div>
            </div>
            <div className="text-right shrink-0">
              <div className="font-semibold">{p.precio != null ? money(p.precio) : <span className="text-gray-400 font-normal text-sm">Sin precio</span>}</div>
              <div className="text-xs">{!p.publicado ? <span className="text-gray-500">Oculta</span> : p.con_stock ? <span className="text-green-700">Con stock</span> : <span className="text-amber-700">Sin stock</span>}</div>
            </div>
            <button onClick={() => setEdit(p)} title="Editar" className="p-2 border rounded text-gray-600"><Pencil size={15} /></button>
            <button onClick={() => borrar(p)} title="Eliminar" className="p-2 border border-red-200 rounded text-red-700"><Trash2 size={15} /></button>
          </div>
        ))}
      </div>}
      {edit && <Editar prod={edit === 'nuevo' ? null : edit} onClose={() => { setEdit(null); load() }} />}
      {lista && <CargarLista existentes={prods ?? []} onClose={() => { setLista(false); load() }} />}
    </div>
  )
}

function Editar({ prod, onClose }: { prod: Prod | null; onClose: () => void }) {
  const [f, setF] = useState({ codigo: prod?.codigo ?? '', nombre: prod?.nombre ?? '', marca: prod?.marca ?? '', categoria: prod?.categoria ?? '', descripcion: prod?.descripcion ?? '',
    precio: prod?.precio != null ? String(prod.precio) : '', con_stock: prod?.con_stock ?? true, publicado: prod?.publicado ?? true })
  const [foto, setFoto] = useState<string | null>(prod?.foto ?? null); const [file, setFile] = useState<File | null>(null)
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  async function guardar() {
    if (!f.nombre.trim()) { setErr('Poné el nombre.'); return }
    setBusy(true); setErr('')
    const datos = { codigo: f.codigo.trim() || 'V-' + Date.now().toString(36).toUpperCase(), nombre: f.nombre.trim(), marca: f.marca.trim() || null, categoria: f.categoria.trim() || null,
      descripcion: f.descripcion.trim() || null, precio: f.precio ? Number(f.precio) : null, con_stock: f.con_stock, publicado: f.publicado, updated_at: new Date().toISOString() }
    let id = prod?.id
    if (prod) { const { error } = await supabase.from('pro_venta').update(datos).eq('id', prod.id); if (error) { setBusy(false); setErr(msg(error)); return } }
    else { const { data, error } = await supabase.from('pro_venta').insert(datos).select('id').single(); if (error) { setBusy(false); setErr(msg(error)); return } id = data.id }
    if (file && id) {
      const path = `venta/${id}/foto-${Date.now()}.${(file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '')}`
      const up = await supabase.storage.from('pro-publico').upload(path, file, { contentType: file.type })
      if (up.error) { setBusy(false); setErr('Se guardó, pero la foto no se pudo subir: ' + up.error.message); return }
      await supabase.from('pro_venta').update({ foto: path }).eq('id', id)
      if (prod?.foto) await supabase.storage.from('pro-publico').remove([prod.foto])
    } else if (prod?.foto && !foto) {
      await supabase.from('pro_venta').update({ foto: null }).eq('id', prod.id); await supabase.storage.from('pro-publico').remove([prod.foto])
    }
    onClose()
  }
  return (
    <Modal title={prod ? 'Editar herramienta en venta' : 'Nueva herramienta en venta'} onClose={onClose}>
      <div className="space-y-3">
        <L t="Nombre"><input className={input} autoFocus value={f.nombre} onChange={e => setF({ ...f, nombre: e.target.value })} placeholder="Ej: Torquímetro 1/2” 40-210 Nm" /></L>
        <div className="grid grid-cols-2 gap-3">
          <L t="Precio de venta ($) — vacío = consultar"><input className={input} type="number" value={f.precio} onChange={e => setF({ ...f, precio: e.target.value })} /></L>
          <L t="Código (si no ponés, se arma solo)"><input className={input} value={f.codigo} onChange={e => setF({ ...f, codigo: e.target.value })} /></L>
          <L t="Marca"><input className={input} value={f.marca} onChange={e => setF({ ...f, marca: e.target.value })} /></L>
          <L t="Rubro"><input className={input} value={f.categoria} onChange={e => setF({ ...f, categoria: e.target.value })} placeholder="Ej: Medición" /></L>
        </div>
        <L t="Descripción (lo que ve el cliente)"><textarea className={input} rows={3} value={f.descripcion} onChange={e => setF({ ...f, descripcion: e.target.value })} /></L>
        <div className="flex items-center gap-3">
          <div className="w-20 h-20 rounded bg-gray-100 grid place-items-center overflow-hidden shrink-0">{file ? <img src={URL.createObjectURL(file)} className="w-full h-full object-cover" alt="" /> : foto ? <img src={pubUrl(foto)} className="w-full h-full object-cover" alt="" /> : <ImageOff size={20} className="text-gray-300" />}</div>
          <label className="text-xs border rounded px-2.5 py-1.5 cursor-pointer hover:bg-gray-50">{foto || file ? 'Cambiar la foto' : 'Subir una foto'}<input type="file" accept="image/*" className="hidden" onChange={e => setFile(e.target.files?.[0] ?? null)} /></label>
          {(foto || file) && <button onClick={() => { setFile(null); setFoto(null) }} className="text-xs text-red-700">Quitar</button>}
        </div>
        <div className="flex gap-5 text-sm">
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={f.con_stock} onChange={e => setF({ ...f, con_stock: e.target.checked })} />Tengo stock</label>
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={f.publicado} onChange={e => setF({ ...f, publicado: e.target.checked })} />Mostrarla en la app</label>
        </div>
        {err && <div className="text-sm text-red-600">{err}</div>}
        <button disabled={busy} onClick={guardar} className="w-full bg-carril-orange text-white rounded py-2.5 font-medium disabled:opacity-50">{busy ? 'Guardando…' : prod ? 'Guardar cambios' : 'Agregar'}</button>
      </div>
    </Modal>
  )
}
const msg = (e: { code?: string; message: string }) => e.code === '23505' ? 'Ya hay otra herramienta en venta con ese código.' : e.message

// ── Carga desde Excel ────────────────────────────────────────────────────────
type Campo = 'codigo' | 'nombre' | 'precio' | 'marca' | 'categoria' | 'descripcion'
const CAMPOS: [Campo, string, boolean, RegExp][] = [
  ['codigo', 'Código', true, /^(c[oó]d|sku|art[ií]culo|art\.?$|ref)/i],
  ['nombre', 'Nombre', true, /^(nombre|producto|detalle|descripci[oó]n corta|t[ií]tulo|denominaci)/i],
  ['precio', 'Precio de venta', false, /(precio|pvp|importe|venta|\$)/i],
  ['marca', 'Marca', false, /^marca/i],
  ['categoria', 'Rubro', false, /^(rubro|categor|familia|l[ií]nea)/i],
  ['descripcion', 'Descripción', false, /^(descripci[oó]n|observ|caracter)/i],
]
/** "1.234,50" / "$ 1234" / 1234.5 → número */
function aNumero(v: unknown): number | null {
  if (typeof v === 'number') return isFinite(v) ? v : null
  let s = String(v ?? '').replace(/[^\d.,-]/g, ''); if (!s) return null
  if (s.includes(',') && s.includes('.')) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '')
  else if (s.includes(',')) s = s.replace(',', '.')
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '')
  const n = Number(s); return isFinite(n) ? n : null
}

function CargarLista({ existentes, onClose }: { existentes: Prod[]; onClose: () => void }) {
  const [filas, setFilas] = useState<unknown[][] | null>(null); const [archivo, setArchivo] = useState('')
  const [col, setCol] = useState<Record<Campo, string>>({ codigo: '', nombre: '', precio: '', marca: '', categoria: '', descripcion: '' })
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [hecho, setHecho] = useState<{ nuevas: number; actualizadas: number } | null>(null)
  async function leer(file: File) {
    setErr(''); setHecho(null)
    try {
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' })
      const m = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' }).filter(r => r.some(x => String(x).trim()))
      if (m.length < 2) { setErr('La planilla está vacía o solo tiene los títulos.'); return }
      const cab = m[0].map(x => String(x).trim()); const usado = new Set<number>(); const c = { codigo: '', nombre: '', precio: '', marca: '', categoria: '', descripcion: '' } as Record<Campo, string>
      for (const [k, , , re] of CAMPOS) { const i = cab.findIndex((h, j) => !usado.has(j) && re.test(h)); if (i >= 0) { c[k] = String(i); usado.add(i) } }
      setArchivo(file.name); setFilas(m); setCol(c)
    } catch { setErr('No pude leer ese archivo. Tiene que ser Excel (.xlsx) o CSV.') }
  }
  const cab = filas ? filas[0].map((x, i) => ({ i: String(i), label: `${XLSX.utils.encode_col(i)} · ${String(x).slice(0, 30) || '(sin título)'}` })) : []
  const prev = useMemo(() => {
    if (!filas || !col.codigo || !col.nombre) return null
    const porCod = new Map(existentes.map(p => [p.codigo.toLowerCase(), p])); const vistos = new Set<string>()
    const ok: { codigo: string; nombre: string; precio: number | null; marca: string | null; categoria: string | null; descripcion: string | null; nueva: boolean }[] = []; let salteadas = 0
    const g = (r: unknown[], k: Campo) => col[k] === '' ? '' : String(r[Number(col[k])] ?? '').trim()
    for (const r of filas.slice(1)) {
      const codigo = g(r, 'codigo'); const nombre = g(r, 'nombre')
      if (!codigo || !nombre || vistos.has(codigo.toLowerCase())) { salteadas++; continue }
      vistos.add(codigo.toLowerCase())
      ok.push({ codigo, nombre, precio: col.precio === '' ? null : aNumero(r[Number(col.precio)]), marca: g(r, 'marca') || null, categoria: g(r, 'categoria') || null, descripcion: g(r, 'descripcion') || null, nueva: !porCod.has(codigo.toLowerCase()) })
    }
    return { ok, salteadas, nuevas: ok.filter(x => x.nueva).length }
  }, [filas, col, existentes])
  async function cargar() {
    if (!prev) return
    setBusy(true); setErr('')
    const porCod = new Map(existentes.map(p => [p.codigo.toLowerCase(), p]))
    const nuevas = prev.ok.filter(x => x.nueva).map(({ nueva: _n, ...x }) => x)
    for (let i = 0; i < nuevas.length; i += 200) { const { error } = await supabase.from('pro_venta').insert(nuevas.slice(i, i + 200)); if (error) { setBusy(false); setErr(error.message); return } }
    // las que ya estaban: se actualiza solo lo que la planilla trae (no se pisa con vacío ni se toca la foto)
    for (const x of prev.ok.filter(x => !x.nueva)) {
      const p = porCod.get(x.codigo.toLowerCase())!
      const cambios: Record<string, unknown> = { nombre: x.nombre, updated_at: new Date().toISOString() }
      if (x.precio != null) cambios.precio = x.precio
      if (x.marca) cambios.marca = x.marca; if (x.categoria) cambios.categoria = x.categoria; if (x.descripcion) cambios.descripcion = x.descripcion
      const { error } = await supabase.from('pro_venta').update(cambios).eq('id', p.id); if (error) { setBusy(false); setErr(error.message); return }
    }
    setBusy(false); setHecho({ nuevas: nuevas.length, actualizadas: prev.ok.length - nuevas.length })
  }
  function plantilla() {
    const ws = XLSX.utils.aoa_to_sheet([['Código', 'Nombre', 'Precio', 'Marca', 'Rubro', 'Descripción'], ['TQ-210', 'Torquímetro 1/2" 40-210 Nm', 185000, 'Bremen', 'Medición', 'Con estuche y certificado']])
    const w = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(w, ws, 'Venta'); XLSX.writeFile(w, 'plantilla_venta_pro.xlsx')
  }
  return (
    <Modal title="Cargar una lista de herramientas en venta" onClose={onClose}>
      {hecho ? <div className="space-y-4 text-center py-2">
        <p className="text-gray-800">Listo: <b>{hecho.nuevas}</b> nuevas y <b>{hecho.actualizadas}</b> actualizadas.</p>
        <p className="text-sm text-gray-500">Las fotos se suben después, entrando a cada una con el lápiz.</p>
        <button onClick={onClose} className="w-full bg-carril-orange text-white rounded py-2.5 font-medium">Cerrar</button>
      </div> : <div className="space-y-4">
        <p className="text-sm text-gray-600">Subí un Excel con una herramienta por renglón y los títulos en la primera fila. Hace falta <b>código</b> y <b>nombre</b>; precio, marca, rubro y descripción son opcionales. Si un código ya está cargado, se actualiza en vez de duplicarse.</p>
        <div className="flex items-center gap-3 flex-wrap">
          <label className="text-sm bg-carril-blue text-white rounded px-3 py-2 cursor-pointer">Elegir archivo<input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) leer(f) }} /></label>
          <button onClick={plantilla} className="text-sm text-carril-blue underline">Descargar una planilla de ejemplo</button>
        </div>
        {filas && <>
          <div className="text-xs text-gray-500">{archivo} · {filas.length - 1} renglones. Revisá que cada dato salga de la columna correcta:</div>
          <div className="grid grid-cols-2 gap-3">
            {CAMPOS.map(([k, label, req]) => <L key={k} t={label + (req ? ' (obligatorio)' : '')}><select className={input} value={col[k]} onChange={e => setCol({ ...col, [k]: e.target.value })}>
              <option value="">{req ? 'Elegí la columna…' : 'No tiene'}</option>{cab.map(c => <option key={c.i} value={c.i}>{c.label}</option>)}</select></L>)}
          </div>
          {prev && <div className="rounded-lg border text-sm">
            <div className="p-3 bg-gray-50 border-b"><b>{prev.nuevas}</b> nuevas · <b>{prev.ok.length - prev.nuevas}</b> que ya estaban y se actualizan{prev.salteadas > 0 && <> · <span className="text-amber-700">{prev.salteadas} renglones salteados (sin código o nombre, o código repetido)</span></>}</div>
            <div className="max-h-48 overflow-y-auto divide-y">{prev.ok.slice(0, 30).map(x => <div key={x.codigo} className="px-3 py-1.5 flex gap-3"><span className="font-mono text-xs text-gray-500 w-24 shrink-0 truncate">{x.codigo}</span><span className="flex-1 truncate">{x.nombre}</span><span className="shrink-0">{x.precio != null ? money(x.precio) : '—'}</span></div>)}</div>
            {prev.ok.length > 30 && <div className="px-3 py-1.5 text-xs text-gray-400 border-t">…y {prev.ok.length - 30} más</div>}
          </div>}
        </>}
        {err && <div className="text-sm text-red-600">{err}</div>}
        {prev && prev.ok.length > 0 && <button disabled={busy} onClick={cargar} className="w-full bg-carril-orange text-white rounded py-2.5 font-medium disabled:opacity-50">{busy ? 'Cargando…' : `Cargar ${prev.ok.length} herramientas`}</button>}
      </div>}
    </Modal>
  )
}
