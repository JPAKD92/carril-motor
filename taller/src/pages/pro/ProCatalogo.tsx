import { useEffect, useMemo, useState } from 'react'
import QRCode from 'qrcode'
import { supabase } from '../../lib/supabase'
import { compressImage } from '../../lib/compressImage'
import { fmtMoney } from '../../lib/format'
import { Plus, X, Printer, Star, Trash2, Camera } from 'lucide-react'

interface Modelo {
  id: string; codigo: string; nombre: string; marca: string | null; categoria: string | null; descripcion: string | null
  codigo_proveedor: string | null; codigo_fabricante: string | null
  costo_reposicion: number; precio_venta: number | null
  guia_texto: string | null; guia_url: string | null
  tarifa_estrategia: 'general' | 'pct_costo' | 'manual'; tarifa_valor: number | null
  garantia_tipo: string; garantia_valor: number | null; garantia_obligatoria: boolean; publicado: boolean
}
interface Unidad { id: string; modelo_id: string; codigo: string; qr_token: string; estado_fisico: string; ubicacion: string | null; costo_adquisicion: number | null; observaciones: string | null }
interface Foto { id: string; path: string; portada: boolean; orden: number }
interface App { id: string; marca_vehiculo: string | null; modelo_vehiculo: string | null; motor: string | null; anios: string | null; observaciones: string | null }
interface Comp { id: string; nombre: string; codigo: string | null; cantidad: number; valor_reposicion: number | null }

const ESTADOS: [string, string][] = [['operativa', 'Lista para alquilar'], ['pendiente_inspeccion', 'A revisar'], ['mantenimiento', 'En mantenimiento'], ['incompleta', 'Incompleta'], ['danada', 'Dañada'], ['extraviada', 'Extraviada'], ['vendida', 'Vendida'], ['retirada', 'Retirada']]
const input = 'border border-gray-300 rounded px-2 py-1.5 text-sm w-full'
const QR_BASE = 'https://carril-motor.vercel.app/pro/u/'
const pubUrl = (p: string) => supabase.storage.from('pro-publico').getPublicUrl(p).data.publicUrl

export function ProCatalogo() {
  const [modelos, setModelos] = useState<Modelo[]>([])
  const [unidades, setUnidades] = useState<Unidad[]>([])
  const [cfg, setCfg] = useState<Record<string, number>>({ tarifa_pct: 12, redondeo_multiplo: 500 })
  const [sel, setSel] = useState<string | null>(null)
  const [nuevo, setNuevo] = useState(false)
  const [q, setQ] = useState('')

  async function load() {
    const [m, u, c] = await Promise.all([
      supabase.from('pro_modelos').select('*').is('deleted_at', null).order('nombre'),
      supabase.from('pro_unidades').select('*').is('deleted_at', null).order('codigo'),
      supabase.from('pro_config').select('clave,valor'),
    ])
    setModelos((m.data ?? []) as Modelo[]); setUnidades((u.data ?? []) as Unidad[])
    const o: Record<string, number> = { tarifa_pct: 12, redondeo_multiplo: 500 }
    ;(c.data ?? []).forEach((r: { clave: string; valor: unknown }) => { if (!isNaN(Number(r.valor))) o[r.clave] = Number(r.valor) })
    setCfg(o)
  }
  useEffect(() => { load() }, [])

  const tarifa = (m: Modelo) => {
    if (m.tarifa_estrategia === 'manual') return m.tarifa_valor ?? 0
    const pct = m.tarifa_estrategia === 'pct_costo' ? (m.tarifa_valor ?? 0) : cfg.tarifa_pct
    const r = cfg.redondeo_multiplo || 1
    return Math.round((m.costo_reposicion * pct / 100) / r) * r
  }
  const filtrados = useMemo(() => modelos.filter(m => (m.nombre + m.codigo + (m.marca ?? '')).toLowerCase().includes(q.toLowerCase())), [modelos, q])
  const actual = modelos.find(m => m.id === sel)

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 flex-wrap">
        <h1 className="text-2xl font-bold text-gray-900 flex-1">Herramientas</h1>
        <input className="border border-gray-300 rounded px-3 py-2 text-sm w-56" placeholder="Buscar…" value={q} onChange={e => setQ(e.target.value)} />
        <button onClick={() => setNuevo(true)} className="flex items-center gap-1.5 bg-carril-orange text-white rounded px-3 py-2 text-sm font-semibold"><Plus size={16} /> Agregar herramienta</button>
      </div>
      <div className="bg-white rounded-lg border border-gray-200 divide-y">
        {filtrados.length === 0 && <div className="p-6 text-center text-gray-500">Todavía no cargaste herramientas.</div>}
        {filtrados.map(m => {
          const us = unidades.filter(u => u.modelo_id === m.id)
          const ops = us.filter(u => u.estado_fisico === 'operativa').length
          return (
            <button key={m.id} onClick={() => setSel(m.id)} className="w-full text-left p-3 flex items-center gap-3 hover:bg-gray-50">
              <div className="flex-1 min-w-0">
                <div className="font-medium text-gray-900 truncate">{m.nombre}</div>
                <div className="text-xs text-gray-500">{m.codigo}{m.marca ? ` · ${m.marca}` : ''}</div>
              </div>
              <div className="text-sm text-gray-600 w-28 text-right">{us.length} unidad{us.length === 1 ? '' : 'es'}{ops < us.length && <span className="text-xs text-amber-700"> · {us.length - ops} apartada{us.length - ops === 1 ? '' : 's'}</span>}</div>
              <div className="text-sm font-semibold w-28 text-right">{fmtMoney(tarifa(m))}<span className="text-xs font-normal text-gray-400"> por día</span></div>
              <span className={`text-xs px-2 py-0.5 rounded-full ${m.publicado ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-600'}`}>{m.publicado ? 'Visible' : 'Oculta'}</span>
            </button>
          )
        })}
      </div>
      {nuevo && <NuevoModelo onClose={() => setNuevo(false)} onCreated={id => { setNuevo(false); load().then(() => setSel(id)) }} />}
      {actual && <Ficha modelo={actual} unidades={unidades.filter(u => u.modelo_id === actual.id)} cfg={cfg} tarifa={tarifa(actual)} onClose={() => setSel(null)} reload={load} />}
    </div>
  )
}

function NuevoModelo({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const [f, setF] = useState({ codigo: '', nombre: '', costo: '', unidades: '1' })
  const [err, setErr] = useState('')
  // el código se arma solo con el nombre (se puede cambiar en "Más datos")
  const auto = f.nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9 ]/g, '').split(/\s+/).filter(w => w.length > 1 && !['DE', 'LA', 'EL', 'PARA', 'CON', 'PUESTA', 'PUNTO'].includes(w)).slice(0, 3).join('-').slice(0, 16)
  const codigo = (f.codigo.trim() || auto || 'HERR')
  async function crear() {
    setErr('')
    let cod = codigo; let data: { id: string } | null = null
    for (let k = 0; k < 5 && !data; k++) {
      const r = await supabase.from('pro_modelos').insert({ codigo: cod, nombre: f.nombre.trim(), costo_reposicion: Number(f.costo) || 0 }).select('id').single()
      if (r.error) { if (/duplicate|unique/i.test(r.error.message) && !f.codigo.trim()) { cod = `${codigo}-${k + 2}`; continue } setErr(r.error.message); return }
      data = r.data
    }
    if (!data) { setErr('No se pudo crear: probá con otro nombre.'); return }
    const n = Math.max(0, Math.min(20, Number(f.unidades) || 0))
    if (n) await supabase.from('pro_unidades').insert(Array.from({ length: n }, (_, i) => ({ modelo_id: data!.id, codigo: `${cod}-${String(i + 1).padStart(3, '0')}`, costo_adquisicion: Number(f.costo) || null })))
    onCreated(data.id)
  }
  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-lg w-full max-w-md p-5 space-y-3" onClick={e => e.stopPropagation()}>
        <h2 className="font-semibold">Agregar herramienta</h2>
        <L t="Nombre"><input className={input} autoFocus placeholder="Ej: Puesta a punto Renault K4M" value={f.nombre} onChange={e => setF({ ...f, nombre: e.target.value })} /></L>
        <div className="grid grid-cols-2 gap-2">
          <L t="¿Cuánto cuesta reponerla? ($)"><input className={input} type="number" value={f.costo} onChange={e => setF({ ...f, costo: e.target.value })} /></L>
          <L t="¿Cuántas tenés?"><input className={input} type="number" value={f.unidades} onChange={e => setF({ ...f, unidades: e.target.value })} /></L>
        </div>
        <p className="text-xs text-gray-500">El precio por día y la garantía se calculan solos con ese costo. Después le agregás la foto y, si querés, le ponés un precio propio.</p>
        {err && <div className="text-sm text-red-600">{err}</div>}
        <div className="flex gap-2">
          <button onClick={onClose} className="flex-1 border rounded py-2 text-sm">Cancelar</button>
          <button disabled={!f.nombre.trim()} onClick={crear} className="flex-1 bg-carril-orange text-white rounded py-2 text-sm font-semibold disabled:opacity-50">Crear</button>
        </div>
      </div>
    </div>
  )
}

type Tab = 'general' | 'unidades' | 'aplic'

function Ficha({ modelo, unidades, cfg, tarifa, onClose, reload }: { modelo: Modelo; unidades: Unidad[]; cfg: Record<string, number>; tarifa: number; onClose: () => void; reload: () => void }) {
  const [tab, setTab] = useState<Tab>('general')
  const [m, setM] = useState(modelo)
  const [msg, setMsg] = useState('')
  useEffect(() => setM(modelo), [modelo])
  const set = (p: Partial<Modelo>) => setM(s => ({ ...s, ...p }))

  const [subiendo, setSubiendo] = useState(false)
  async function subirGuia(f: File) {
    if (f.size > 15 * 1024 * 1024) { alert('El archivo pesa más de 15 MB. Achicalo o pegá un enlace.'); return }
    setSubiendo(true)
    const ext = (f.name.split('.').pop() || 'pdf').toLowerCase().replace(/[^a-z0-9]/g, '')
    const path = `modelos/${m.id}/guia-${Date.now()}.${ext}`
    const up = await supabase.storage.from('pro-publico').upload(path, f, { contentType: f.type })
    setSubiendo(false)
    if (up.error) { alert(up.error.message); return }
    const url = pubUrl(path)
    set({ guia_url: url })
    await supabase.from('pro_modelos').update({ guia_url: url }).eq('id', m.id)
  }
  async function guardar() {
    const { id, ...rest } = m
    const { error } = await supabase.from('pro_modelos').update(rest).eq('id', id)
    setMsg(error ? error.message : 'Guardado'); if (!error) reload(); setTimeout(() => setMsg(''), 2000)
  }
  async function archivar() {
    if (!confirm('¿Dar de baja este modelo? El historial se conserva.')) return
    await supabase.from('pro_modelos').update({ deleted_at: new Date().toISOString(), publicado: false }).eq('id', m.id)
    reload(); onClose()
  }
  const tabs: [Tab, string][] = [['general', 'Datos y precio'], ['unidades', `Unidades (${unidades.length})`], ['aplic', 'Para qué motores sirve']]

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={onClose}>
      <div className="bg-gray-50 w-full max-w-2xl h-full overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="sticky top-0 bg-white border-b px-4 py-3 flex items-center gap-3 z-10">
          <div className="flex-1 min-w-0"><div className="font-semibold truncate">{m.nombre}</div><div className="text-xs text-gray-500">{m.codigo}</div></div>
          {msg && <span className="text-xs text-green-700">{msg}</span>}
          <label className="text-xs flex items-center gap-1.5"><input type="checkbox" checked={m.publicado} onChange={e => set({ publicado: e.target.checked })} /> Visible para clientes</label>
          <button onClick={guardar} className="bg-carril-blue text-white rounded px-3 py-1.5 text-sm">Guardar</button>
          <button onClick={onClose}><X size={20} /></button>
        </div>
        <div className="flex gap-1 px-4 pt-3 overflow-x-auto">
          {tabs.map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={`px-3 py-1.5 text-sm rounded-t whitespace-nowrap ${tab === k ? 'bg-white border border-b-0 font-medium text-carril-blue' : 'text-gray-500'}`}>{l}</button>)}
        </div>
        <div className="bg-white border-t mx-0 p-4 space-y-4 min-h-96">
          {tab === 'general' && <>
            <L t="Nombre"><input className={input} value={m.nombre} onChange={e => set({ nombre: e.target.value })} /></L>
            <L t="Descripción (lo que ve el cliente)"><textarea className={input} rows={3} value={m.descripcion ?? ''} onChange={e => set({ descripcion: e.target.value })} /></L>
            <div><div className="text-xs text-gray-500 mb-1">Fotos (la de la estrella es la principal)</div><Fotos modeloId={m.id} /></div>
            <div className="rounded-lg border p-3 space-y-3">
              <div><div className="text-sm font-medium text-gray-800">Cómo se hace la puesta a punto</div>
                <div className="text-xs text-gray-500">El cliente lo ve en la app, dentro de la herramienta. Podés escribir los pasos, subir un PDF o una foto, o pegar un enlace. Todo es opcional.</div></div>
              <L t="Pasos (uno por renglón)"><textarea className={input} rows={5} placeholder={'1. Girar el motor hasta el punto muerto superior del cilindro 1\n2. Trabar el cigüeñal con el perno\n3. …'} value={m.guia_texto ?? ''} onChange={e => set({ guia_texto: e.target.value || null })} /></L>
              <L t="Instructivo: enlace a una página o archivo"><input className={input} placeholder="https://…" value={m.guia_url ?? ''} onChange={e => set({ guia_url: e.target.value.trim() || null })} /></L>
              <div className="flex items-center gap-3 flex-wrap text-xs">
                <label className="border rounded px-2.5 py-1.5 cursor-pointer hover:bg-gray-50">{subiendo ? 'Subiendo…' : 'Subir un PDF o una foto'}
                  <input type="file" accept="application/pdf,image/*" className="hidden" disabled={subiendo} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) subirGuia(f) }} /></label>
                {m.guia_url && <a href={m.guia_url} target="_blank" rel="noreferrer" className="text-carril-blue underline">Ver el instructivo cargado</a>}
                {m.guia_url && <button onClick={() => set({ guia_url: null })} className="text-red-700">Quitar</button>}
              </div>
            </div>
            <div className="rounded-lg border p-3 space-y-3">
              <L t="¿Cuánto cuesta reponerla? ($)"><input className={input} type="number" value={m.costo_reposicion} onChange={e => set({ costo_reposicion: Number(e.target.value) })} /></L>
              <div><div className="text-xs text-gray-500 mb-1">Precio por día</div>
                <div className="flex gap-2 items-center flex-wrap">
                  <button onClick={() => set({ tarifa_estrategia: 'general', tarifa_valor: null })} className={`rounded-lg border px-3 py-1.5 text-sm ${m.tarifa_estrategia === 'general' ? 'bg-carril-blue text-white border-carril-blue' : ''}`}>Automático ({cfg.tarifa_pct}% del costo)</button>
                  <button onClick={() => set({ tarifa_estrategia: 'manual', tarifa_valor: m.tarifa_estrategia === 'manual' ? m.tarifa_valor : tarifa })} className={`rounded-lg border px-3 py-1.5 text-sm ${m.tarifa_estrategia !== 'general' ? 'bg-carril-blue text-white border-carril-blue' : ''}`}>Lo pongo yo</button>
                  {m.tarifa_estrategia === 'manual' && <input className={input + ' w-32'} type="number" placeholder="$ por día" value={m.tarifa_valor ?? ''} onChange={e => set({ tarifa_valor: e.target.value === '' ? null : Number(e.target.value) })} />}
                  {m.tarifa_estrategia === 'pct_costo' && <span className="flex items-center gap-1 text-sm"><input className={input + ' w-20'} type="number" value={m.tarifa_valor ?? ''} onChange={e => set({ tarifa_valor: e.target.value === '' ? null : Number(e.target.value) })} />% del costo</span>}
                </div>
                <div className="text-sm mt-1.5">El cliente paga <b>{fmtMoney(tarifa)}</b> por día.{m.tarifa_estrategia === 'manual' && ' Este precio no cambia aunque actualices el costo.'}</div></div>
              <div><div className="text-xs text-gray-500 mb-1">Garantía que deja el cliente</div>
                <div className="flex gap-2 items-center flex-wrap">
                  <select className={input + ' w-auto'} value={m.garantia_tipo} onChange={e => set({ garantia_tipo: e.target.value, garantia_valor: e.target.value === 'general' || e.target.value === 'exenta' ? null : m.garantia_valor })}>
                    <option value="general">La general (Ajustes)</option><option value="fija">Un importe fijo</option><option value="porcentaje">Un % del costo</option><option value="exenta">No se pide garantía</option>
                  </select>
                  {(m.garantia_tipo === 'fija' || m.garantia_tipo === 'porcentaje') && <input className={input + ' w-32'} type="number" placeholder={m.garantia_tipo === 'fija' ? '$' : '%'} value={m.garantia_valor ?? ''} onChange={e => set({ garantia_valor: e.target.value === '' ? null : Number(e.target.value) })} />}
                </div></div>
              <L t={`Precio de venta ($) — vacío = automático${cfg.venta_pct > 0 ? `: costo + ${cfg.venta_pct}% = ${fmtMoney(Math.round(m.costo_reposicion * (1 + cfg.venta_pct / 100) / (cfg.redondeo_multiplo || 1)) * (cfg.redondeo_multiplo || 1))}` : ' (hoy la venta está apagada en Ajustes)'}`}><input className={input + ' w-40'} type="number" value={m.precio_venta ?? ''} onChange={e => set({ precio_venta: e.target.value === '' ? null : Number(e.target.value) })} /></L>
              <p className="text-xs text-gray-400">El costo nunca lo ve el cliente.</p>
            </div>
            <details className="text-sm"><summary className="cursor-pointer text-gray-500">Más datos (opcionales)</summary>
              <div className="grid grid-cols-2 gap-3 mt-2">
                <L t="Código interno"><input className={input} value={m.codigo} onChange={e => set({ codigo: e.target.value })} /></L>
                <L t="Marca"><input className={input} value={m.marca ?? ''} onChange={e => set({ marca: e.target.value })} /></L>
                <L t="Tipo (ej: Puesta a punto)"><input className={input} value={m.categoria ?? ''} onChange={e => set({ categoria: e.target.value })} /></L>
                <L t="Código del proveedor (para actualizar costos)"><input className={input} value={m.codigo_proveedor ?? ''} onChange={e => set({ codigo_proveedor: e.target.value })} /></L>
                <L t="Código del fabricante"><input className={input} value={m.codigo_fabricante ?? ''} onChange={e => set({ codigo_fabricante: e.target.value })} /></L>
              </div>
              <div className="flex gap-4 flex-wrap mt-2 text-xs">
                <label className="flex items-center gap-1.5"><input type="checkbox" checked={m.garantia_obligatoria} onChange={e => set({ garantia_obligatoria: e.target.checked })} /> Pedir garantía siempre, aunque el cliente esté exento</label>
                <button className="text-carril-blue underline" onClick={() => set({ tarifa_estrategia: 'pct_costo', tarifa_valor: cfg.tarifa_pct })}>Usar otro % del costo para el precio</button>
              </div>
              <button onClick={archivar} className="text-xs text-red-600 mt-3">Dar de baja esta herramienta</button>
            </details>
          </>}
          {tab === 'aplic' && <Aplicaciones modeloId={m.id} />}
          {tab === 'unidades' && <Unidades modelo={m} unidades={unidades} reload={reload} />}
        </div>
      </div>
    </div>
  )
}

const L = ({ t, children }: { t: string; children: React.ReactNode }) => <label className="block text-xs text-gray-500">{t}{children}</label>

function Fotos({ modeloId }: { modeloId: string }) {
  const [fotos, setFotos] = useState<Foto[]>([]); const [busy, setBusy] = useState(false)
  const load = async () => setFotos(((await supabase.from('pro_modelo_fotos').select('*').eq('modelo_id', modeloId).order('orden')).data ?? []) as Foto[])
  useEffect(() => { load() }, [modeloId])
  async function subir(files: FileList | null) {
    if (!files) return; setBusy(true)
    let orden = fotos.length
    for (const f of Array.from(files)) {
      const c = await compressImage(f); const path = `modelos/${modeloId}/${crypto.randomUUID()}.jpg`
      const up = await supabase.storage.from('pro-publico').upload(path, c, { contentType: c.type })
      if (!up.error) await supabase.from('pro_modelo_fotos').insert({ modelo_id: modeloId, path, orden: orden++, portada: fotos.length === 0 && orden === 1 })
    }
    setBusy(false); load()
  }
  async function portada(id: string) { await supabase.from('pro_modelo_fotos').update({ portada: false }).eq('modelo_id', modeloId); await supabase.from('pro_modelo_fotos').update({ portada: true }).eq('id', id); load() }
  async function borrar(f: Foto) { await supabase.storage.from('pro-publico').remove([f.path]); await supabase.from('pro_modelo_fotos').delete().eq('id', f.id); load() }
  return (
    <div className="space-y-3">
      <label className="flex items-center justify-center gap-2 border-2 border-dashed rounded-lg p-4 text-sm text-gray-600 cursor-pointer hover:bg-gray-50">
        <Camera size={18} /> {busy ? 'Subiendo…' : 'Sacar o elegir fotos'}
        <input type="file" accept="image/*" multiple className="hidden" onChange={e => subir(e.target.files)} />
      </label>
      <div className="grid grid-cols-3 gap-2">
        {fotos.map(f => (
          <div key={f.id} className="relative group">
            <img src={pubUrl(f.path)} className={`w-full aspect-square object-cover rounded ${f.portada ? 'ring-2 ring-carril-orange' : ''}`} />
            <div className="absolute top-1 right-1 flex gap-1">
              <button title="Portada" onClick={() => portada(f.id)} className="bg-white/90 rounded p-1"><Star size={14} className={f.portada ? 'fill-carril-orange text-carril-orange' : ''} /></button>
              <button title="Eliminar" onClick={() => borrar(f)} className="bg-white/90 rounded p-1"><Trash2 size={14} /></button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function Aplicaciones({ modeloId }: { modeloId: string }) {
  const [apps, setApps] = useState<App[]>([]); const [comps, setComps] = useState<Comp[]>([])
  const [a, setA] = useState({ marca_vehiculo: '', modelo_vehiculo: '', motor: '', anios: '' }); const [c, setC] = useState({ nombre: '', codigo: '', cantidad: '1' })
  const load = async () => {
    setApps(((await supabase.from('pro_modelo_aplicaciones').select('*').eq('modelo_id', modeloId)).data ?? []) as App[])
    setComps(((await supabase.from('pro_componentes').select('*').eq('modelo_id', modeloId).order('orden')).data ?? []) as Comp[])
  }
  useEffect(() => { load() }, [modeloId])
  return (
    <div className="space-y-6">
      <div><h3 className="font-medium text-sm mb-2">Vehículos y motores compatibles</h3>
        {apps.map(x => <div key={x.id} className="flex items-center text-sm py-1 border-b"><span className="flex-1">{[x.marca_vehiculo, x.modelo_vehiculo, x.motor, x.anios].filter(Boolean).join(' · ')}</span><button onClick={async () => { await supabase.from('pro_modelo_aplicaciones').delete().eq('id', x.id); load() }}><Trash2 size={14} /></button></div>)}
        <div className="grid grid-cols-5 gap-1 mt-2">
          {(['marca_vehiculo', 'modelo_vehiculo', 'motor', 'anios'] as const).map(k => <input key={k} className={input} placeholder={{ marca_vehiculo: 'Marca', modelo_vehiculo: 'Modelo', motor: 'Motor', anios: 'Años' }[k]} value={a[k]} onChange={e => setA({ ...a, [k]: e.target.value })} />)}
          <button className="bg-carril-blue text-white rounded text-sm" onClick={async () => { if (!a.marca_vehiculo && !a.motor) return; await supabase.from('pro_modelo_aplicaciones').insert({ modelo_id: modeloId, ...a }); setA({ marca_vehiculo: '', modelo_vehiculo: '', motor: '', anios: '' }); load() }}>Agregar</button>
        </div>
        <p className="text-xs text-gray-400 mt-1">Cargá solo compatibilidades confirmadas.</p>
      </div>
      <div><h3 className="font-medium text-sm mb-2">Qué trae el estuche (para controlar que vuelva completo)</h3>
        {comps.map(x => <div key={x.id} className="flex items-center text-sm py-1 border-b"><span className="flex-1">{x.cantidad}× {x.nombre}{x.codigo ? ` (${x.codigo})` : ''}</span><button onClick={async () => { await supabase.from('pro_componentes').delete().eq('id', x.id); load() }}><Trash2 size={14} /></button></div>)}
        <div className="grid grid-cols-4 gap-1 mt-2">
          <input className={input + ' col-span-2'} placeholder="Componente" value={c.nombre} onChange={e => setC({ ...c, nombre: e.target.value })} />
          <input className={input} type="number" placeholder="Cant." value={c.cantidad} onChange={e => setC({ ...c, cantidad: e.target.value })} />
          <button className="bg-carril-blue text-white rounded text-sm" onClick={async () => { if (!c.nombre) return; await supabase.from('pro_componentes').insert({ modelo_id: modeloId, nombre: c.nombre, cantidad: Number(c.cantidad) || 1, codigo: c.codigo || null, orden: comps.length }); setC({ nombre: '', codigo: '', cantidad: '1' }); load() }}>Agregar</button>
        </div>
      </div>
    </div>
  )
}

function Unidades({ modelo, unidades, reload }: { modelo: Modelo; unidades: Unidad[]; reload: () => void }) {
  const [n, setN] = useState('1')
  async function agregar() {
    const cant = Math.max(1, Math.min(20, Number(n) || 1))
    let max = unidades.reduce((a, u) => Math.max(a, Number(u.codigo.split('-').pop()) || 0), 0)
    const rows = Array.from({ length: cant }, () => ({ modelo_id: modelo.id, codigo: `${modelo.codigo}-${String(++max).padStart(3, '0')}`, costo_adquisicion: modelo.costo_reposicion || null }))
    await supabase.from('pro_unidades').insert(rows); reload()
  }
  async function estado(u: Unidad, v: string) { await supabase.from('pro_unidades').update({ estado_fisico: v }).eq('id', u.id); reload() }
  async function etiquetas(us: Unidad[]) {
    const w = window.open('', '_blank'); if (!w) return
    const imgs = await Promise.all(us.map(u => QRCode.toDataURL(QR_BASE + u.qr_token, { margin: 0, width: 220 })))
    const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
    w.document.write(`<html><head><title>Etiquetas</title><style>body{font-family:Arial;margin:8mm}.e{display:inline-flex;align-items:center;gap:3mm;border:1px dashed #999;padding:3mm;margin:1mm;width:70mm;height:30mm}.e img{width:24mm;height:24mm}.t{font-weight:700;font-size:13pt;color:#133b75}.n{font-size:8pt;color:#333}.b{font-size:7pt;color:#f57c00;font-weight:700}</style></head><body>${us.map((u, i) => `<div class="e"><img src="${imgs[i]}"><div><div class="b">CARRIL MOTOR PRO</div><div class="t">${esc(u.codigo)}</div><div class="n">${esc(modelo.nombre.slice(0, 32))}</div></div></div>`).join('')}<script>setTimeout(()=>print(),300)</script></body></html>`)
    w.document.close()
  }
  return (
    <div className="space-y-3">
      <div className="flex gap-2 items-center">
        <input className={input + ' w-20'} type="number" value={n} onChange={e => setN(e.target.value)} />
        <button onClick={agregar} className="bg-carril-blue text-white rounded px-3 py-1.5 text-sm">Agregar</button>
        <div className="flex-1" />

      </div>
      {unidades.map(u => (
        <div key={u.id} className="flex items-center gap-2 border rounded p-2">
          <span className="font-mono text-sm w-28">{u.codigo}</span>
          <select className="border rounded px-2 py-1 text-sm flex-1" value={u.estado_fisico} onChange={e => estado(u, e.target.value)}>{ESTADOS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>

        </div>
      ))}
      <p className="text-xs text-gray-500">Cada unidad es una herramienta física. Si una vuelve rota o incompleta queda apartada; cuando la arregles, volvé a ponerla en “Lista para alquilar”.</p>
      <details className="text-xs text-gray-500"><summary className="cursor-pointer">Etiquetas con código QR (opcional)</summary><button onClick={() => etiquetas(unidades)} disabled={!unidades.length} className="mt-2 flex items-center gap-1 border rounded px-3 py-1.5 text-sm"><Printer size={14} /> Imprimir etiquetas</button></details>
    </div>
  )
}
