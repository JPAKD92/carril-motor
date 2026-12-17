import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { fmtMoney, fmtDate } from '../../lib/format'
import { Modal } from './ProOps'

interface Mod { id: string; nombre: string }
interface Cat { id: string; nombre: string }
interface Prog { id: string; modelo_id: string; activo: boolean; modalidad: string; alquileres_requeridos: number | null; vigencia_meses: number | null; categorias: string[] | null; duracion_min_periodos: number; cuenta_gratis: boolean; separacion_min_horas: number; tipo_entrega: string; importe_adicional: number; valor_adquisicion: number | null; periodos_para_opcion: number | null; condiciones: string | null }
interface Adq { id: string; programa_id: string; taller_id: string; modelo_id: string; estado: string; tipo_entrega: string; importe_adicional: number; nota: string | null; created_at: string }
interface Reco { taller_id: string; taller: string; categoria_actual: string; categoria_sugerida: string | null; categoria_sugerida_id: string | null; motivos: string[]; alertas: string[] }
const input = 'border border-gray-300 rounded px-2 py-1.5 text-sm w-full'

export function ProFidelizacion() {
  const [tab, setTab] = useState<'sol' | 'prog' | 'reco' | 'stats'>('sol')
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Alquilá y equipate</h1>
      <p className="text-sm text-gray-500">El cliente que alquila varias veces la misma herramienta se la termina quedando. Acá elegís qué herramientas participan y atendés los pedidos.</p>
      <div className="flex gap-1 border-b">{([['sol', 'Pedidos de clientes'], ['prog', 'Herramientas que participan'], ['reco', 'Subir de categoría'], ['stats', 'Números']] as const).map(([k, l]) =>
        <button key={k} onClick={() => setTab(k)} className={`px-4 py-2 text-sm -mb-px border-b-2 ${tab === k ? 'border-carril-orange font-semibold' : 'border-transparent text-gray-500'}`}>{l}</button>)}</div>
      {tab === 'sol' && <Solicitudes />}{tab === 'prog' && <Programas />}{tab === 'reco' && <Recomendaciones />}{tab === 'stats' && <Stats />}
    </div>
  )
}

function Solicitudes() {
  const [rows, setRows] = useState<Adq[]>([]); const [mods, setMods] = useState<Mod[]>([]); const [tal, setTal] = useState<Record<string, { nombre: string; wa: string | null }>>({})
  const [uni, setUni] = useState<{ id: string; modelo_id: string; codigo: string; estado_fisico: string }[]>([]); const [sel, setSel] = useState<Adq | null>(null)
  async function load() {
    const [a, m, t, c, u] = await Promise.all([supabase.from('pro_adquisiciones').select('*').order('created_at', { ascending: false }), supabase.from('pro_modelos').select('id,nombre'), supabase.from('pro_talleres').select('id,nombre'),
      supabase.from('pro_cuentas').select('*'), supabase.from('pro_unidades').select('id,modelo_id,codigo,estado_fisico').is('deleted_at', null)])
    setRows((a.data ?? []) as Adq[]); setMods((m.data ?? []) as Mod[]); setUni((u.data ?? []) as never)
    const wa: Record<string, string> = {}; ;((c.data ?? []) as { taller_id: string; whatsapp?: string; telefono?: string }[]).forEach(x => { wa[x.taller_id] = x.whatsapp || x.telefono || '' })
    setTal(Object.fromEntries(((t.data ?? []) as { id: string; nombre: string }[]).map(x => [x.id, { nombre: x.nombre, wa: wa[x.id] || null }])))
  }
  useEffect(() => { load() }, [])
  const modelo = (id: string) => mods.find(m => m.id === id)?.nombre ?? ''
  const waLink = (a: Adq) => { const n = (tal[a.taller_id]?.wa ?? '').replace(/\D/g, ''); if (!n) return null
    const txt = a.estado === 'aprobada' ? `Hola! Tu ${modelo(a.modelo_id)} de Carril Motor PRO ya está aprobada. Pasá cuando quieras a retirarla.` : `Hola! Te escribimos de Carril Motor PRO por tu solicitud de ${modelo(a.modelo_id)}.`
    return `https://wa.me/${n}?text=${encodeURIComponent(txt)}` }
  return (
    <div className="space-y-2">
      {rows.length === 0 && <div className="bg-white border rounded-lg p-6 text-center text-gray-500">Ningún cliente pidió quedarse con una herramienta todavía.</div>}
      {rows.map(a => <div key={a.id} className="bg-white border rounded-lg p-3 flex gap-3 items-center">
        <div className="flex-1 min-w-0"><b>{tal[a.taller_id]?.nombre}</b> · {modelo(a.modelo_id)}
          <div className="text-xs text-gray-500">{fmtDate(a.created_at)} · {a.tipo_entrega === 'nueva' ? 'se le da una nueva' : 'se le da una de las usadas'}{a.importe_adicional > 0 ? ` · paga ${fmtMoney(a.importe_adicional)}` : ''}{a.nota ? ` · ${a.nota}` : ''}</div></div>
        <span className={`text-xs rounded px-2 py-0.5 ${a.estado === 'solicitada' ? 'bg-amber-100 text-amber-800' : a.estado === 'aprobada' ? 'bg-blue-100 text-blue-800' : a.estado === 'entregada' ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-600'}`}>{({ solicitada: 'La pidió', aprobada: 'Aprobada, falta entregar', entregada: 'Entregada', rechazada: 'Rechazada' } as Record<string, string>)[a.estado] ?? a.estado}</span>
        {waLink(a) && (a.estado === 'solicitada' || a.estado === 'aprobada') && <a href={waLink(a)!} target="_blank" rel="noreferrer" className="text-xs border rounded px-2 py-1">WhatsApp</a>}
        {(a.estado === 'solicitada' || a.estado === 'aprobada') && <button onClick={() => setSel(a)} className="text-xs bg-carril-blue text-white rounded px-2.5 py-1.5">{a.estado === 'solicitada' ? 'Responder' : 'Entregar'}</button>}
      </div>)}
      {sel && <Resolver a={sel} nombre={modelo(sel.modelo_id)} unidades={uni.filter(u => u.modelo_id === sel.modelo_id && !['vendida', 'retirada', 'extraviada'].includes(u.estado_fisico))} onClose={() => { setSel(null); load() }} />}
    </div>
  )
}

function Resolver({ a, nombre, unidades, onClose }: { a: Adq; nombre: string; unidades: { id: string; codigo: string }[]; onClose: () => void }) {
  const [nota, setNota] = useState(''); const [unidad, setUnidad] = useState(unidades.length === 1 ? unidades[0].id : ''); const [cobrado, setCobrado] = useState(String(a.importe_adicional || '')); const [medio, setMedio] = useState('efectivo'); const [err, setErr] = useState(''); const [rech, setRech] = useState(false)
  async function run(accion: string) {
    setErr(''); const { error } = await supabase.rpc('pro_resolver_adquisicion', { p_id: a.id, p_accion: accion, p_unidad: unidad || null, p_nota: nota || null, p_cobrado: cobrado ? Number(cobrado) : null, p_medio: medio })
    if (error) setErr(error.message); else onClose()
  }
  const pill = (on: boolean) => `flex-1 rounded-lg border py-2 text-sm ${on ? 'bg-carril-blue text-white border-carril-blue' : 'bg-white'}`
  return <Modal title={nombre} onClose={onClose}>
    {rech ? <>
      <label className="block text-sm">¿Por qué no? (el cliente recupera su avance)<input className={input + ' mt-1'} autoFocus value={nota} onChange={e => setNota(e.target.value)} /></label>
      {err && <div className="text-sm text-red-600">{err}</div>}
      <div className="flex gap-2"><button onClick={() => setRech(false)} className="flex-1 border rounded-lg py-2 text-sm">Volver</button><button disabled={!nota.trim()} onClick={() => run('rechazar')} className="flex-1 bg-red-600 text-white rounded-lg py-2 text-sm font-semibold disabled:opacity-50">Rechazar pedido</button></div>
    </> : <>
      <p className="text-sm">El cliente cumplió y pide quedarse con la herramienta. {a.tipo_entrega === 'nueva' ? 'Se le entrega una nueva.' : 'Se le entrega una de las que alquilás.'}</p>
      {a.tipo_entrega === 'usada' && unidades.length > 1 && <label className="block text-sm">¿Cuál le das?<select className={input + ' mt-1'} value={unidad} onChange={e => setUnidad(e.target.value)}><option value="">Elegí…</option>{unidades.map(u => <option key={u.id} value={u.id}>{u.codigo}</option>)}</select></label>}
      {(a.importe_adicional > 0 || Number(cobrado) > 0) && <div><label className="block text-sm">¿Cuánto te pagó? ($)<input className={input + ' mt-1'} type="number" value={cobrado} onChange={e => setCobrado(e.target.value)} /></label>
        <div className="flex gap-2 mt-2"><button className={pill(medio === 'efectivo')} onClick={() => setMedio('efectivo')}>Efectivo</button><button className={pill(medio === 'transferencia')} onClick={() => setMedio('transferencia')}>Transferencia</button></div></div>}
      {a.tipo_entrega === 'usada' && <p className="text-xs text-gray-500">Al entregarla deja de aparecer para alquilar.</p>}
      {err && <div className="text-sm text-red-600">{err}</div>}
      <button onClick={() => run('entregar')} disabled={a.tipo_entrega === 'usada' && !unidad} className="w-full bg-carril-orange text-white rounded-lg py-2.5 text-sm font-semibold disabled:opacity-50">Ya se la entregué</button>
      <div className="flex gap-2">{a.estado === 'solicitada' && <button onClick={() => run('aprobar')} className="flex-1 border rounded-lg py-2 text-sm">Aprobar, entrego después</button>}<button onClick={() => setRech(true)} className="flex-1 border rounded-lg py-2 text-sm text-red-700">Rechazar</button></div>
    </>}
  </Modal>
}

function Programas() {
  const [progs, setProgs] = useState<Prog[]>([]); const [mods, setMods] = useState<Mod[]>([]); const [cats, setCats] = useState<Cat[]>([]); const [edit, setEdit] = useState<Partial<Prog> | null>(null)
  async function load() {
    const [p, m, c] = await Promise.all([supabase.from('pro_programas').select('*'), supabase.from('pro_modelos').select('id,nombre').is('deleted_at', null).order('nombre'), supabase.from('pro_categorias').select('id,nombre').order('orden')])
    setProgs((p.data ?? []) as Prog[]); setMods((m.data ?? []) as Mod[]); setCats((c.data ?? []) as Cat[])
  }
  useEffect(() => { load() }, [])
  return <div className="space-y-3">
    <button onClick={() => setEdit({ modalidad: 'contador', alquileres_requeridos: 10, vigencia_meses: 12, duracion_min_periodos: 1, tipo_entrega: 'nueva', importe_adicional: 0, separacion_min_horas: 0, cuenta_gratis: false, activo: true })} className="bg-carril-orange text-white rounded px-3 py-2 text-sm font-semibold">Agregar herramienta al plan</button>
    {progs.length === 0 && <div className="bg-white border rounded-lg p-6 text-center text-gray-500">Todavía no participa ninguna herramienta.</div>}
    {progs.map(p => <div key={p.id} className="bg-white border rounded-lg p-3 flex gap-3 items-center"><div className="flex-1"><b>{mods.find(m => m.id === p.modelo_id)?.nombre}</b>
      <div className="text-xs text-gray-500">{p.modalidad === 'contador' ? `Alquilándola ${p.alquileres_requeridos} veces${p.vigencia_meses ? ` en ${p.vigencia_meses} meses` : ''} se la queda${p.importe_adicional > 0 ? ` pagando ${fmtMoney(p.importe_adicional)}` : ' sin pagar extra'}` : `Puede comprarla a ${fmtMoney(p.valor_adquisicion ?? 0)} después de ${p.periodos_para_opcion} días de alquiler`} · {p.tipo_entrega === 'nueva' ? 'se le da una nueva' : 'se le da una usada'}</div></div>
      <span className={`text-xs rounded px-2 py-0.5 ${p.activo ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-500'}`}>{p.activo ? 'Activa' : 'Pausada'}</span>
      <button onClick={() => setEdit(p)} className="text-xs border rounded px-2 py-1">Editar</button></div>)}
    {edit && <EditarProg p={edit} mods={mods.filter(m => !progs.some(x => x.modelo_id === m.id) || m.id === edit.modelo_id)} cats={cats} onClose={() => { setEdit(null); load() }} />}
  </div>
}

function EditarProg({ p, mods, cats, onClose }: { p: Partial<Prog>; mods: Mod[]; cats: Cat[]; onClose: () => void }) {
  const [f, setF] = useState<Partial<Prog>>(p); const [err, setErr] = useState('')
  const set = (k: keyof Prog, v: unknown) => setF({ ...f, [k]: v })
  const num = (v: string) => v === '' ? null : Number(v)
  async function guardar() {
    setErr(''); const { id, ...rest } = f as Prog
    const { error } = id ? await supabase.from('pro_programas').update(rest).eq('id', id) : await supabase.from('pro_programas').insert(rest)
    if (error) setErr(error.message); else onClose()
  }
  const cont = f.modalidad === 'contador'
  return <Modal title={f.id ? 'Editar' : 'Agregar herramienta al plan'} onClose={onClose}>
    <label className="block text-sm">¿Qué herramienta?<select className={input + ' mt-1'} disabled={!!f.id} value={f.modelo_id ?? ''} onChange={e => set('modelo_id', e.target.value)}><option value="">Elegí…</option>{mods.map(m => <option key={m.id} value={m.id}>{m.nombre}</option>)}</select></label>
    {cont ? <>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-sm">¿Cuántas veces la tiene que alquilar?<input className={input + ' mt-1'} type="number" value={f.alquileres_requeridos ?? ''} onChange={e => set('alquileres_requeridos', num(e.target.value))} /></label>
        <label className="text-sm">¿En cuántos meses? (vacío = sin límite)<input className={input + ' mt-1'} type="number" value={f.vigencia_meses ?? ''} onChange={e => set('vigencia_meses', num(e.target.value))} /></label>
      </div>
      <label className="block text-sm">¿Paga algo extra al final? ($, 0 = nada)<input className={input + ' mt-1'} type="number" value={f.importe_adicional ?? 0} onChange={e => set('importe_adicional', Number(e.target.value) || 0)} /></label>
    </> : <div className="grid grid-cols-2 gap-2">
      <label className="text-sm">Precio al que la puede comprar ($)<input className={input + ' mt-1'} type="number" value={f.valor_adquisicion ?? ''} onChange={e => set('valor_adquisicion', num(e.target.value))} /></label>
      <label className="text-sm">Después de cuántos días de alquiler<input className={input + ' mt-1'} type="number" value={f.periodos_para_opcion ?? ''} onChange={e => set('periodos_para_opcion', num(e.target.value))} /></label></div>}
    <div><div className="text-sm mb-1">¿Qué se le entrega?</div><div className="flex gap-2">
      {([['nueva', 'Una nueva'], ['usada', 'Una de las que alquilo']] as const).map(([v, l]) => <button key={v} onClick={() => set('tipo_entrega', v)} className={`flex-1 rounded-lg border py-2 text-sm ${f.tipo_entrega === v ? 'bg-carril-blue text-white border-carril-blue' : 'bg-white'}`}>{l}</button>)}</div></div>
    {cont && <div className="rounded-lg bg-gray-50 p-2.5 text-sm">El cliente va a ver: <b>Alquilala {f.alquileres_requeridos ?? '…'} veces{f.vigencia_meses ? ` en ${f.vigencia_meses} meses` : ''} y es tuya{(f.importe_adicional ?? 0) > 0 ? ` pagando ${fmtMoney(f.importe_adicional ?? 0)}` : ''}.</b></div>}
    <details className="text-sm"><summary className="cursor-pointer text-gray-500">Más opciones</summary><div className="space-y-2 mt-2">
      <label className="flex items-center gap-2"><input type="checkbox" checked={!!f.activo} onChange={e => set('activo', e.target.checked)} /> Activa (si la desmarcás queda pausada)</label>
      {cont && <>
        <label className="flex items-center gap-2"><input type="checkbox" checked={!!f.cuenta_gratis} onChange={e => set('cuenta_gratis', e.target.checked)} /> También cuentan los alquileres que le salieron gratis por una promo</label>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs text-gray-500">Cada alquiler tiene que durar al menos (días)<input className={input} type="number" value={f.duracion_min_periodos ?? 1} onChange={e => set('duracion_min_periodos', Number(e.target.value) || 1)} /></label>
          <label className="text-xs text-gray-500">Horas mínimas entre un alquiler y el siguiente<input className={input} type="number" value={f.separacion_min_horas ?? 0} onChange={e => set('separacion_min_horas', Number(e.target.value) || 0)} /></label>
        </div></>}
      <label className="block text-xs text-gray-500">Otra forma del plan<select className={input} value={f.modalidad} onChange={e => set('modalidad', e.target.value)}><option value="contador">Alquilarla varias veces y quedársela</option><option value="continuo">Poder comprarla durante un alquiler largo</option></select></label>
      {cats.length > 1 && <div><div className="text-xs text-gray-500 mb-1">Solo para estas categorías de cliente (ninguna marcada = todos)</div><div className="flex gap-3 flex-wrap">{cats.map(c => <label key={c.id} className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={!!f.categorias?.includes(c.id)} onChange={e => { const cur = f.categorias ?? []; const n = e.target.checked ? [...cur, c.id] : cur.filter(x => x !== c.id); set('categorias', n.length ? n : null) }} />{c.nombre}</label>)}</div></div>}
      <label className="block text-xs text-gray-500">Aclaraciones para el cliente (opcional)<textarea className={input} rows={2} value={f.condiciones ?? ''} onChange={e => set('condiciones', e.target.value || null)} /></label>
    </div></details>
    <p className="text-xs text-gray-400">Solo cuentan los alquileres pagados y devueltos en buen estado. Si cambiás las condiciones, no afecta a quien ya llegó a la meta.</p>
    {err && <div className="text-sm text-red-600">{err}</div>}
    <button disabled={!f.modelo_id} onClick={guardar} className="w-full bg-carril-orange text-white rounded-lg py-2.5 text-sm font-semibold disabled:opacity-50">Guardar</button>
  </Modal>
}

function Recomendaciones() {
  const [rows, setRows] = useState<Reco[]>([]); const [msg, setMsg] = useState('')
  async function load() { const { data, error } = await supabase.rpc('pro_recomendaciones'); if (error) setMsg(error.message); setRows((data ?? []) as Reco[]) }
  useEffect(() => { load() }, [])
  return <div className="space-y-2">
    <p className="text-sm text-gray-500">Clientes que vienen alquilando bien (devuelven a tiempo, sin deudas ni faltantes) y podrían pasar a una categoría mejor. Vos decidís.</p>
    {msg && <div className="text-sm text-red-600">{msg}</div>}
    {rows.length === 0 && <div className="bg-white border rounded-lg p-6 text-center text-gray-500">Nada para revisar por ahora.</div>}
    {rows.map(r => <div key={r.taller_id} className="bg-white border rounded-lg p-3 space-y-1">
      <div className="flex items-center gap-3"><b className="flex-1">{r.taller}</b><span className="text-xs text-gray-500">{r.categoria_actual}</span>
        {r.categoria_sugerida_id && <button onClick={async () => { if (confirm(`¿Pasar a ${r.categoria_sugerida}?`)) { await supabase.from('pro_talleres').update({ categoria_id: r.categoria_sugerida_id }).eq('id', r.taller_id); load() } }} className="text-xs bg-carril-blue text-white rounded px-2.5 py-1.5">Subir a {r.categoria_sugerida}</button>}</div>
      {r.motivos.length > 0 && <ul className="text-xs text-green-800 list-disc ml-4">{r.motivos.map((m, i) => <li key={i}>{m}</li>)}</ul>}
      {r.alertas.length > 0 && <ul className="text-xs text-amber-800 list-disc ml-4">{r.alertas.map((m, i) => <li key={i}>{m}</li>)}</ul>}
    </div>)}
  </div>
}

function Stats() {
  const [d, setD] = useState<{ alq: { modelo_id: string; taller_id: string; estado: string; importe_devengado: number | null; importe_bonificado: number; periodos_facturables: number | null; retirado_at: string }[]; mods: Mod[]; tal: { id: string; nombre: string }[]; unid: { modelo_id: string }[] } | null>(null)
  useEffect(() => { (async () => {
    const [a, m, t, u] = await Promise.all([supabase.from('pro_alquileres').select('modelo_id,taller_id,estado,importe_devengado,importe_bonificado,periodos_facturables,retirado_at'), supabase.from('pro_modelos').select('id,nombre'), supabase.from('pro_talleres').select('id,nombre'), supabase.from('pro_unidades').select('modelo_id').is('deleted_at', null)])
    setD({ alq: (a.data ?? []) as never, mods: (m.data ?? []) as Mod[], tal: (t.data ?? []) as never, unid: (u.data ?? []) as never })
  })() }, [])
  if (!d) return <div className="text-gray-500 text-sm">Cargando…</div>
  const dev = d.alq.filter(x => x.estado === 'devuelto'); const ingreso = dev.reduce((s, x) => s + (x.importe_devengado ?? 0) - x.importe_bonificado, 0); const bonif = dev.reduce((s, x) => s + x.importe_bonificado, 0)
  const porModelo = d.mods.map(m => { const xs = d.alq.filter(x => x.modelo_id === m.id); const un = d.unid.filter(u => u.modelo_id === m.id).length
    return { nombre: m.nombre, n: xs.length, per: xs.reduce((s, x) => s + (x.periodos_facturables ?? 0), 0), ingreso: xs.reduce((s, x) => s + (x.importe_devengado ?? 0) - x.importe_bonificado, 0), un } }).filter(x => x.n > 0 || x.un > 0).sort((a, b) => b.ingreso - a.ingreso)
  const porTaller = d.tal.map(t => ({ nombre: t.nombre, n: d.alq.filter(x => x.taller_id === t.id).length, ingreso: d.alq.filter(x => x.taller_id === t.id).reduce((s, x) => s + (x.importe_devengado ?? 0) - x.importe_bonificado, 0) })).filter(x => x.n > 0).sort((a, b) => b.ingreso - a.ingreso)
  const card = (l: string, v: string) => <div className="bg-white border rounded-lg p-4"><div className="text-xs text-gray-500">{l}</div><div className="text-2xl font-bold">{v}</div></div>
  return <div className="space-y-4">
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">{card('Alquileres totales', String(d.alq.length))}{card('En alquiler ahora', String(d.alq.filter(x => x.estado === 'activo').length))}{card('Ganado por alquileres', fmtMoney(ingreso))}{card('Descontado por promos', fmtMoney(bonif))}</div>
    <section className="bg-white border rounded-lg"><h2 className="px-4 py-2 text-sm font-semibold border-b">Por herramienta</h2><table className="w-full text-sm"><thead className="text-xs text-gray-500"><tr><th className="p-2 text-left">Herramienta</th><th className="p-2 text-right">Unidades</th><th className="p-2 text-right">Alquileres</th><th className="p-2 text-right">Días cobrados</th><th className="p-2 text-right">Ganado</th></tr></thead>
      <tbody>{porModelo.map(x => <tr key={x.nombre} className="border-t"><td className="p-2">{x.nombre}</td><td className="p-2 text-right">{x.un}</td><td className="p-2 text-right">{x.n}</td><td className="p-2 text-right">{x.per}</td><td className="p-2 text-right">{fmtMoney(x.ingreso)}</td></tr>)}</tbody></table></section>
    <section className="bg-white border rounded-lg"><h2 className="px-4 py-2 text-sm font-semibold border-b">Por cliente</h2>{porTaller.length === 0 && <div className="p-3 text-sm text-gray-400">Sin alquileres.</div>}{porTaller.map(x => <div key={x.nombre} className="px-4 py-2 border-t text-sm flex"><span className="flex-1">{x.nombre}</span><span className="mr-6">{x.n} alquileres</span><span>{fmtMoney(x.ingreso)}</span></div>)}</section>
  </div>
}
