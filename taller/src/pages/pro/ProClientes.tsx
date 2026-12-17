import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { Plus, KeyRound, Ban, CheckCircle2, X } from 'lucide-react'

interface Taller {
  id: string; nombre: string; telefono: string | null; whatsapp: string | null; email: string | null
  localidad: string | null; categoria_id: string | null; estado: string; observaciones_internas: string | null
  excepciones: Record<string, unknown>; created_at: string
}
interface Cuenta { user_id: string; taller_id: string; nombre: string; rol: string; estado: string }
interface Cat { id: string; nombre: string }
const input = 'border border-gray-300 rounded px-2 py-1.5 text-sm w-full'

export function ProClientes() {
  const [talleres, setTalleres] = useState<Taller[]>([])
  const [cuentas, setCuentas] = useState<Cuenta[]>([])
  const [cats, setCats] = useState<Cat[]>([])
  const [nuevo, setNuevo] = useState(false)
  const [pass, setPass] = useState<Cuenta | null>(null)
  const [msg, setMsg] = useState('')

  async function load() {
    const [t, c, k] = await Promise.all([
      supabase.from('pro_talleres').select('*').order('created_at', { ascending: false }),
      supabase.from('pro_cuentas').select('*'),
      supabase.from('pro_categorias').select('id,nombre').order('orden'),
    ])
    setTalleres((t.data ?? []) as Taller[]); setCuentas((c.data ?? []) as Cuenta[]); setCats((k.data ?? []) as Cat[])
  }
  useEffect(() => { load() }, [])

  async function borrar(t: Taller) {
    if (!confirm(`¿Eliminar a “${t.nombre}”?\n\nSe borra el cliente, su usuario para entrar a la app y todo su historial (alquileres, pagos y beneficios). No se puede deshacer.\n\nSi solo querés que no pueda alquilar, suspendelo.`)) return
    const { error } = await supabase.rpc('pro_borrar_cliente', { p_taller: t.id })
    if (error) alert(error.message)
    load()
  }
  async function patchTaller(id: string, patch: Partial<Taller>) {
    const { error } = await supabase.from('pro_talleres').update(patch).eq('id', id)
    if (error) setMsg(error.message); else load()
  }
  const exenta = (t: Taller) => t.excepciones?.garantia_tipo === 'exenta'

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 flex-wrap">
        <h1 className="text-2xl font-bold text-gray-900 flex-1">Clientes</h1>
        {msg && <span className="text-sm text-red-600">{msg}</span>}
        <button onClick={() => setNuevo(true)} className="flex items-center gap-1.5 bg-carril-orange text-white rounded px-3 py-2 text-sm font-semibold hover:brightness-95"><Plus size={16} /> Nuevo cliente</button>
      </div>
      <p className="text-sm text-gray-500">Solo pueden entrar los clientes que vos cargues acá.</p>

      <div className="space-y-3">
        {talleres.length === 0 && <div className="bg-white rounded-lg border p-6 text-center text-gray-500">Todavía no hay clientes.</div>}
        {talleres.map(t => (
          <div key={t.id} className={`bg-white rounded-lg border p-4 ${t.estado === 'suspendido' ? 'border-red-200 bg-red-50/40' : 'border-gray-200'}`}>
            <div className="flex items-center gap-3 flex-wrap">
              <div className="flex-1 min-w-48">
                <div className="font-semibold text-gray-900">{t.nombre}{t.estado === 'suspendido' && <span className="ml-2 text-xs font-medium text-red-700 bg-red-100 rounded-full px-2 py-0.5">Suspendido</span>}</div>
                <div className="text-xs text-gray-500">{[cuentas.filter(c => c.taller_id === t.id).map(c => c.nombre).join(', '), t.whatsapp || t.telefono, t.email].filter(Boolean).join(' · ')}</div>
              </div>
              {cats.length > 1 && <span className="text-xs bg-gray-100 text-gray-700 rounded-full px-2.5 py-1">{cats.find(c => c.id === t.categoria_id)?.nombre ?? 'Sin categoría'}</span>}
              {exenta(t) && <span className="text-xs bg-amber-100 text-amber-800 rounded-full px-2.5 py-1">No deja garantía</span>}
            </div>
            {t.observaciones_internas && <div className="text-xs text-gray-500 mt-1">Nota: {t.observaciones_internas}</div>}
            <details className="mt-2 text-sm">
              <summary className="cursor-pointer text-carril-blue text-xs">Opciones</summary>
              <div className="mt-2 space-y-3 border-t pt-3">
                <div className="flex items-center gap-3 flex-wrap">
                  <label className="text-xs text-gray-500 flex items-center gap-2">Categoría
                    <select className="border border-gray-300 rounded px-2 py-1.5 text-sm" value={t.categoria_id ?? ''} onChange={e => patchTaller(t.id, { categoria_id: e.target.value || null })}>
                      <option value="">Sin categoría</option>
                      {cats.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                    </select></label>
                  <label className="text-xs flex items-center gap-1.5">
                    <input type="checkbox" checked={exenta(t)} onChange={e => patchTaller(t.id, { excepciones: e.target.checked ? { ...t.excepciones, garantia_tipo: 'exenta' } : Object.fromEntries(Object.entries(t.excepciones).filter(([k]) => k !== 'garantia_tipo')) })} />
                    No pedirle garantía
                  </label>
                </div>
                <textarea className={input} rows={1} placeholder="Nota interna (el cliente no la ve)" defaultValue={t.observaciones_internas ?? ''}
                  onBlur={e => e.target.value !== (t.observaciones_internas ?? '') && patchTaller(t.id, { observaciones_internas: e.target.value })} />
                <button onClick={() => borrar(t)} className="text-xs text-red-700 border border-red-200 rounded px-2.5 py-1.5 hover:bg-red-50">Eliminar cliente</button>
                <div className="flex flex-wrap gap-2">
                  {cuentas.filter(c => c.taller_id === t.id).map(c => (
                    <button key={c.user_id} onClick={() => setPass(c)} className="text-xs border border-gray-300 rounded px-2.5 py-1.5 flex items-center gap-1"><KeyRound size={13} /> Cambiar contraseña{cuentas.filter(x => x.taller_id === t.id).length > 1 ? ` de ${c.nombre}` : ''}</button>
                  ))}
                  <button onClick={() => { if (t.estado !== 'activo' || confirm(`¿Suspender a ${t.nombre}? No va a poder entrar ni reservar. No se borra nada.`)) patchTaller(t.id, { estado: t.estado === 'activo' ? 'suspendido' : 'activo' }) }}
                    className={`text-xs px-2.5 py-1.5 rounded border flex items-center gap-1 ${t.estado === 'activo' ? 'border-gray-300 text-gray-700' : 'border-green-300 text-green-700'}`}>
                    {t.estado === 'activo' ? <><Ban size={13} /> Suspender</> : <><CheckCircle2 size={13} /> Reactivar</>}
                  </button>
                </div>
              </div>
            </details>
          </div>
        ))}
      </div>
      {nuevo && <NuevoCliente cats={cats} onClose={() => { setNuevo(false); load() }} />}
      {pass && <CambiarPass cuenta={pass} onClose={() => setPass(null)} />}
    </div>
  )
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-lg w-full max-w-md p-5 space-y-3" onClick={e => e.stopPropagation()}>
        <div className="flex items-center"><h2 className="font-semibold flex-1">{title}</h2><button onClick={onClose}><X size={18} /></button></div>
        {children}
      </div>
    </div>
  )
}

function NuevoCliente({ cats, onClose }: { cats: Cat[]; onClose: () => void }) {
  const [f, setF] = useState(() => ({ taller: '', nombre: '', email: '', password: 'carril' + String(crypto.getRandomValues(new Uint32Array(1))[0] % 9000 + 1000), whatsapp: '', localidad: '', categoria_id: cats[0]?.id ?? '' }))
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [ok, setOk] = useState(false); const [copiado, setCopiado] = useState(false)
  const set = (k: string, v: string) => setF(s => ({ ...s, [k]: v }))
  async function crear() {
    setBusy(true); setErr('')
    const { data, error } = await supabase.functions.invoke('pro-create-client', { body: {
      email: f.email, password: f.password, nombre: f.nombre, categoria_id: f.categoria_id || null,
      taller: { nombre: f.taller, whatsapp: f.whatsapp, localidad: f.localidad },
    } })
    setBusy(false)
    if (error || data?.error) {
      // el motivo real viene en la respuesta; sin esto solo se ve un mensaje genérico en inglés
      let motivo: string = data?.error ?? ''
      if (!motivo && error) { try { motivo = (await (error as { context?: Response }).context?.json())?.error ?? '' } catch { /* sin detalle */ } }
      if (/already.*registered|already exists|email_exists/i.test(motivo)) motivo = 'Ese email ya tiene un usuario en el sistema (puede ser de alguien del personal o de otro cliente). Usá otro email para este cliente.'
      setErr(motivo || error?.message || 'No se pudo crear el cliente'); return
    }
    setOk(true)
  }
  const mensaje = `¡Hola ${f.nombre.trim().split(/\s+/)[0]}! Bienvenido a Carril Motor PRO 🔧

Ya podés ver y reservar herramientas desde tu celular:
https://pro.carrilmotor.com.ar

Usuario: ${f.email}
Contraseña: ${f.password}

Cualquier duda, escribinos por acá.`
  if (ok) return (
    <Modal title="Cliente creado" onClose={onClose}>
      <p className="text-sm text-gray-600">Copiá este mensaje y mandáselo por WhatsApp:</p>
      <textarea readOnly className={input + ' font-mono text-xs'} rows={10} value={mensaje} onFocus={e => e.target.select()} />
      <button onClick={async () => { try { await navigator.clipboard.writeText(mensaje); setCopiado(true) } catch { setCopiado(false) } }} className="w-full bg-carril-orange text-white rounded py-2 text-sm font-semibold">{copiado ? '¡Copiado!' : 'Copiar mensaje'}</button>
      <p className="text-xs text-gray-400">La contraseña no se vuelve a mostrar después de cerrar. Si se pierde, se cambia desde la lista de clientes.</p>
      <button onClick={onClose} className="w-full border rounded py-2 text-sm">Listo</button>
    </Modal>
  )
  return (
    <Modal title="Nuevo cliente" onClose={onClose}>
      <label className="block text-xs text-gray-500">Nombre del taller<input className={input} autoFocus value={f.taller} onChange={e => set('taller', e.target.value)} /></label>
      <label className="block text-xs text-gray-500">Nombre de la persona<input className={input} value={f.nombre} onChange={e => set('nombre', e.target.value)} /></label>
      <label className="block text-xs text-gray-500">Email (va a ser su usuario)<input className={input} type="email" value={f.email} onChange={e => set('email', e.target.value)} /></label>
      <label className="block text-xs text-gray-500">WhatsApp (opcional)<input className={input} value={f.whatsapp} onChange={e => set('whatsapp', e.target.value)} /></label>
      <label className="block text-xs text-gray-500">Contraseña (ya viene una sugerida; podés cambiarla)<input className={input + ' font-mono'} value={f.password} onChange={e => set('password', e.target.value)} /></label>
      {cats.length > 1 && <details className="text-xs text-gray-500"><summary className="cursor-pointer">Más opciones</summary>
        <label className="block mt-2">Categoría<select className={input} value={f.categoria_id} onChange={e => set('categoria_id', e.target.value)}>{cats.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></label>
        <label className="block mt-2">Localidad<input className={input} value={f.localidad} onChange={e => set('localidad', e.target.value)} /></label></details>}
      {err && <div className="text-sm text-red-600">{err}</div>}
      <button disabled={busy || !f.taller || !f.nombre || !f.email || f.password.length < 6} onClick={crear} className="w-full bg-carril-orange text-white rounded py-2.5 text-sm font-semibold disabled:opacity-50">{busy ? 'Creando…' : 'Crear cliente'}</button>
      <p className="text-xs text-gray-400">Al crear te damos el mensaje listo para mandarle por WhatsApp.</p>
    </Modal>
  )
}

function CambiarPass({ cuenta, onClose }: { cuenta: Cuenta; onClose: () => void }) {
  const [p, setP] = useState(''); const [m, setM] = useState('')
  async function go() {
    const { data, error } = await supabase.functions.invoke('set-user-password', { body: { user_id: cuenta.user_id, password: p } })
    if (error || data?.error) setM(data?.error ?? error?.message ?? 'Error'); else { setM('Contraseña cambiada'); setTimeout(onClose, 900) }
  }
  return (
    <Modal title={`Contraseña de ${cuenta.nombre}`} onClose={onClose}>
      <input className={input} placeholder="Nueva contraseña (mín. 6)" value={p} onChange={e => setP(e.target.value)} />
      {m && <div className="text-sm">{m}</div>}
      <button disabled={p.length < 6} onClick={go} className="w-full bg-carril-blue text-white rounded py-2 text-sm disabled:opacity-50">Cambiar</button>
    </Modal>
  )
}
