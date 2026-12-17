import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { Plus, Pencil, Trash2 } from 'lucide-react'
import { Modal } from './ProOps'

interface Promo { id: string; nombre: string; tipo: string; valor: number | null; activa: boolean; desde: string | null; hasta: string | null; categorias: string[] | null; requiere_compra: boolean; condicion_texto: string | null; monto_minimo: number | null; max_periodos: number | null; usos_por_compra: number }
interface Mod { id: string; nombre: string }
interface Cat { id: string; nombre: string }
const input = 'border border-gray-300 rounded px-2 py-1.5 text-sm w-full'
const describe = (p: Promo) => p.tipo === 'gratis' ? 'Alquiler gratis' + (p.max_periodos ? ` (hasta ${p.max_periodos} días)` : '') : p.tipo === 'pct' ? `${p.valor}% de descuento` : p.tipo === 'fijo' ? `$${p.valor} de descuento` : `${p.valor} día${p.valor === 1 ? '' : 's'} gratis`

export function ProPromociones() {
  const [promos, setPromos] = useState<Promo[]>([]); const [mods, setMods] = useState<Mod[]>([]); const [cats, setCats] = useState<Cat[]>([]); const [pm, setPm] = useState<{ promocion_id: string; modelo_id: string }[]>([])
  const [nuevo, setNuevo] = useState(false); const [edit, setEdit] = useState<Promo | null>(null); const [msg, setMsg] = useState('')
  async function borrar(p: Promo) {
    if (!confirm(`¿Eliminar la promoción “${p.nombre}”? No se puede deshacer.`)) return
    const { error } = await supabase.from('pro_promociones').delete().eq('id', p.id)
    setMsg(!error ? '' : error.code === '23503' ? `“${p.nombre}” ya se usó en algún alquiler, así que no se puede eliminar. Pausala para que no se ofrezca más.` : error.message)
    load()
  }
  async function load() {
    const [p, m, c, x] = await Promise.all([supabase.from('pro_promociones').select('*').order('created_at', { ascending: false }), supabase.from('pro_modelos').select('id,nombre').is('deleted_at', null).order('nombre'),
      supabase.from('pro_categorias').select('id,nombre').order('orden'), supabase.from('pro_promocion_modelos').select('*')])
    setPromos((p.data ?? []) as Promo[]); setMods((m.data ?? []) as Mod[]); setCats((c.data ?? []) as Cat[]); setPm((x.data ?? []) as { promocion_id: string; modelo_id: string }[])
  }
  useEffect(() => { load() }, [])
  const hoy = new Date().toISOString().slice(0, 10)
  const vigente = (p: Promo) => p.activa && (!p.desde || p.desde <= hoy) && (!p.hasta || p.hasta >= hoy)
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3"><h1 className="text-2xl font-bold flex-1">Promociones</h1>
        <button onClick={() => setNuevo(true)} className="flex items-center gap-1.5 bg-carril-orange text-white rounded px-3 py-2 text-sm font-semibold"><Plus size={16} /> Nueva promoción</button></div>
      <p className="text-sm text-gray-500">El cliente ve la promo antes de reservar. Si es “comprando repuestos”, la aplicás vos desde Cuenta cuando te muestra la compra.</p>
      {msg && <div className="rounded-lg bg-amber-50 text-amber-800 text-sm p-3">{msg}</div>}
      <div className="space-y-3">
        {promos.length === 0 && <div className="bg-white border rounded-lg p-6 text-center text-gray-500">Todavía no creaste promociones.</div>}
        {promos.map(p => {
          const ms = pm.filter(x => x.promocion_id === p.id).map(x => mods.find(m => m.id === x.modelo_id)?.nombre).filter(Boolean)
          return <div key={p.id} className="bg-white border rounded-lg p-4 flex gap-3 items-start">
            <div className="flex-1 min-w-0"><div className="font-semibold">{p.nombre} <span className={`text-[11px] rounded px-1.5 py-0.5 ml-1 ${vigente(p) ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-500'}`}>{vigente(p) ? 'Activa' : p.activa ? 'Fuera de fecha' : 'Pausada'}</span></div>
              {(() => { const d = describe(p) + (p.condicion_texto ? ` ${p.condicion_texto}` : ''); return <div className="text-sm text-gray-600">{d.toLowerCase() !== p.nombre.toLowerCase() ? d : ''}{!p.requiere_compra && ' · se aplica sola, sin compra'}</div> })()}
              <div className="text-xs text-gray-500">{ms.length === 0 ? 'Sin herramientas' : ms.length === mods.length && mods.length > 1 ? 'Todas las herramientas' : ms.join(', ')}{p.categorias ? ` · solo ${p.categorias.map(id => cats.find(c => c.id === id)?.nombre).join(', ')}` : ''}{p.desde || p.hasta ? ` · ${p.desde ? 'desde ' + p.desde.split('-').reverse().join('/') : ''}${p.hasta ? ' hasta ' + p.hasta.split('-').reverse().join('/') : ''}` : ' · sin fecha de fin'}{p.monto_minimo ? ` · compra mín. $${p.monto_minimo}` : ''}</div></div>
            <button onClick={async () => { await supabase.from('pro_promociones').update({ activa: !p.activa }).eq('id', p.id); load() }} className="text-xs border rounded px-2.5 py-1.5">{p.activa ? 'Pausar' : 'Activar'}</button>
            <button onClick={() => setEdit(p)} className="text-xs border rounded px-2.5 py-1.5 flex items-center gap-1"><Pencil size={13} /> Editar</button>
            <button onClick={() => borrar(p)} title="Eliminar" className="text-xs border border-red-200 text-red-700 rounded px-2.5 py-1.5 flex items-center gap-1"><Trash2 size={13} /> Eliminar</button>
          </div>
        })}
      </div>
      {nuevo && <Nueva mods={mods} cats={cats} onClose={() => { setNuevo(false); load() }} />}
      {edit && <Nueva key={edit.id} promo={edit} promoMods={pm.filter(x => x.promocion_id === edit.id).map(x => x.modelo_id)} mods={mods} cats={cats} onClose={() => { setEdit(null); load() }} />}
    </div>
  )
}

type F = { tipo: string; valor: string; requiere_compra: boolean; condicion_texto: string }
/** Nombre que ve el cliente, armado con lo elegido: "Alquiler gratis comprando el kit + bomba de agua". */
const autoDe = (f: F) => (f.tipo === 'gratis' ? 'Alquiler gratis' : f.tipo === 'pct' ? `${f.valor || '…'}% de descuento` : f.tipo === 'fijo' ? `$${f.valor || '…'} de descuento` : `${f.valor || '…'} día${f.valor === '1' ? '' : 's'} gratis`)
  + (f.requiere_compra ? ' ' + (f.condicion_texto.trim() || 'comprando repuestos') : '')

function Nueva({ mods, cats, onClose, promo, promoMods }: { mods: Mod[]; cats: Cat[]; onClose: () => void; promo?: Promo; promoMods?: string[] }) {
  const n2s = (v: number | null | undefined) => v == null ? '' : String(v)
  const [f, setF] = useState(promo ? { nombre: promo.nombre, tipo: promo.tipo, valor: n2s(promo.valor), condicion_texto: promo.condicion_texto ?? '', desde: promo.desde ?? '', hasta: promo.hasta ?? '', monto_minimo: n2s(promo.monto_minimo), max_periodos: n2s(promo.max_periodos), usos: String(promo.usos_por_compra || 1), requiere_compra: promo.requiere_compra }
    : { nombre: '', tipo: 'gratis', valor: '', condicion_texto: 'comprando repuestos en Carril Motor', desde: '', hasta: '', monto_minimo: '', max_periodos: '', usos: '1', requiere_compra: true })
  useEffect(() => { if (promo && (promo.nombre === autoDe(f) || /comprando repuestos$/.test(promo.nombre))) setF(x => ({ ...x, nombre: '' })) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const [sm, setSm] = useState<string[]>(promo ? (promoMods ?? []) : mods.map(m => m.id)); const [sc, setSc] = useState<string[]>(promo?.categorias ?? []); const [err, setErr] = useState('')
  const tg = (arr: string[], set: (a: string[]) => void, id: string) => set(arr.includes(id) ? arr.filter(x => x !== id) : [...arr, id])
  const needsValor = f.tipo !== 'gratis'
  // el nombre se arma solo; se puede cambiar en "Más opciones"
  const auto = autoDe(f)
  async function crear() {
    setErr('')
    const datos = { nombre: f.nombre.trim() || auto, tipo: f.tipo, valor: f.valor ? Number(f.valor) : null, condicion_texto: f.requiere_compra ? (f.condicion_texto || null) : null, desde: f.desde || null, hasta: f.hasta || null,
      monto_minimo: f.monto_minimo ? Number(f.monto_minimo) : null, max_periodos: f.max_periodos ? Number(f.max_periodos) : null, usos_por_compra: Number(f.usos) || 1, requiere_compra: f.requiere_compra, categorias: sc.length ? sc : null }
    let id = promo?.id
    if (promo) { const { error } = await supabase.from('pro_promociones').update(datos).eq('id', promo.id); if (error) { setErr(error.message); return } }
    else { const { data, error } = await supabase.from('pro_promociones').insert(datos).select('id').single(); if (error) { setErr(error.message); return } id = data.id }
    if (promo) await supabase.from('pro_promocion_modelos').delete().eq('promocion_id', promo.id)
    if (sm.length) { const { error } = await supabase.from('pro_promocion_modelos').insert(sm.map(m => ({ promocion_id: id, modelo_id: m }))); if (error) { setErr(error.message); return } }
    onClose()
  }
  const pill = (on: boolean) => `rounded-lg border px-3 py-2 text-sm ${on ? 'bg-carril-blue text-white border-carril-blue' : 'bg-white'}`
  return (
    <Modal title={promo ? 'Editar promoción' : 'Nueva promoción'} onClose={onClose}>
      <div><div className="text-sm font-medium mb-1">¿Qué le das al cliente?</div>
        <div className="flex gap-2 flex-wrap">
          <button className={pill(f.tipo === 'gratis')} onClick={() => setF({ ...f, tipo: 'gratis', valor: '' })}>Alquiler gratis</button>
          <button className={pill(f.tipo === 'pct')} onClick={() => setF({ ...f, tipo: 'pct', valor: '50' })}>Un % de descuento</button>
          <button className={pill(f.tipo === 'periodos_gratis')} onClick={() => setF({ ...f, tipo: 'periodos_gratis', valor: '1' })}>Días gratis</button>
        </div>
        {needsValor && <label className="flex items-center gap-2 text-sm mt-2">{f.tipo === 'pct' ? '¿Qué porcentaje?' : f.tipo === 'fijo' ? '¿Cuántos pesos?' : '¿Cuántos días?'}<input className={input + ' w-24'} type="number" value={f.valor} onChange={e => setF({ ...f, valor: e.target.value })} /></label>}</div>
      <div><div className="text-sm font-medium mb-1">¿Con qué condición?</div>
        <div className="flex gap-2 flex-wrap">
          <button className={pill(f.requiere_compra)} onClick={() => setF({ ...f, requiere_compra: true })}>Si compra repuestos</button>
          <button className={pill(!f.requiere_compra)} onClick={() => setF({ ...f, requiere_compra: false })}>Ninguna, se aplica sola</button>
        </div>
        {f.requiere_compra && <label className="block text-xs text-gray-500 mt-2">¿Comprando qué? Escribilo como lo va a leer el cliente
          <input className={input + ' mt-1'} placeholder="comprando el kit + bomba de agua" value={f.condicion_texto} onChange={e => setF({ ...f, condicion_texto: e.target.value })} /></label>}</div>
      <div><div className="flex items-center text-sm font-medium mb-1"><span className="flex-1">¿Para qué herramientas?</span>
          <button className="text-xs text-carril-blue underline font-normal" onClick={() => setSm(sm.length === mods.length ? [] : mods.map(m => m.id))}>{sm.length === mods.length ? 'Desmarcar todas' : 'Marcar todas'}</button></div>
        <div className="max-h-32 overflow-y-auto border rounded p-2 space-y-1">{mods.map(m => <label key={m.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={sm.includes(m.id)} onChange={() => tg(sm, setSm, m.id)} />{m.nombre}</label>)}</div></div>
      <div className="rounded-lg bg-gray-50 p-2.5 text-sm">El cliente va a ver: <b>{f.nombre.trim() || auto}</b></div>
      <details className="text-sm"><summary className="cursor-pointer text-gray-500">Más opciones (fechas, límites, nombre)</summary><div className="space-y-2 mt-2">
        <label className="block text-xs text-gray-500">Nombre de la promo (si lo dejás vacío se usa el de arriba)<input className={input} value={f.nombre} onChange={e => setF({ ...f, nombre: e.target.value })} /></label>
        <div className="grid grid-cols-2 gap-2"><label className="text-xs text-gray-500">Empieza el<input type="date" className={input} value={f.desde} onChange={e => setF({ ...f, desde: e.target.value })} /></label><label className="text-xs text-gray-500">Termina el<input type="date" className={input} value={f.hasta} onChange={e => setF({ ...f, hasta: e.target.value })} /></label></div>
        <div className="grid grid-cols-2 gap-2">
          {f.requiere_compra && <label className="text-xs text-gray-500">Compra mínima ($)<input className={input} type="number" value={f.monto_minimo} onChange={e => setF({ ...f, monto_minimo: e.target.value })} /></label>}
          {f.tipo === 'gratis' && <label className="text-xs text-gray-500">Gratis hasta (días)<input className={input} type="number" value={f.max_periodos} onChange={e => setF({ ...f, max_periodos: e.target.value })} /></label>}
          <button className="text-xs text-carril-blue underline text-left self-end pb-2" onClick={() => setF({ ...f, tipo: 'fijo', valor: '' })}>Descuento en pesos en vez de %</button>
        </div>
        {cats.length > 1 && <div><div className="text-xs text-gray-500 mb-1">Solo para estas categorías de cliente (ninguna marcada = todos)</div><div className="flex gap-3 flex-wrap">{cats.map(c => <label key={c.id} className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={sc.includes(c.id)} onChange={() => tg(sc, setSc, c.id)} />{c.nombre}</label>)}</div></div>}
      </div></details>
      <p className="text-xs text-gray-400">La garantía se pide igual, aunque el alquiler sea gratis.{promo ? ' Los cambios no afectan alquileres donde ya se aplicó.' : ''}</p>
      {err && <div className="text-sm text-red-600">{err}</div>}
      <button disabled={sm.length === 0 || (needsValor && !f.valor)} onClick={crear} className="w-full bg-carril-orange text-white rounded py-2.5 text-sm font-semibold disabled:opacity-50">{promo ? 'Guardar cambios' : 'Crear promoción'}</button>
    </Modal>
  )
}
