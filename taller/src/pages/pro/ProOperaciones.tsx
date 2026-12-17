import { useEffect, useState, useCallback } from 'react'
import { supabase } from '../../lib/supabase'
import { estadoAvisos, activarAvisos } from '../../lib/push'
import { Plus, AlertTriangle, Undo2 } from 'lucide-react'
import { EntregarModal, DevolverModal, CuentaModal, fmtDT } from './ProOps'
import { fmtMoney } from '../../lib/format'

interface Sal { alquiler_id: string; estado: string; devengado: number; bonificado: number; cargos: number; bonif_manual: number; cobrado: number; garantia_requerida: number; garantia_retenida: number }
interface Alq { id: string; taller_id: string; modelo_id: string; retirado_at: string; devolucion_prevista: string; pro_talleres: { nombre: string } | null; pro_unidades: { codigo: string } | null; pro_modelos: { nombre: string } | null }
interface Res { id: string; taller_id: string; modelo_id: string; retiro_desde: string; devolucion_prevista: string; estado: string; pro_talleres: { nombre: string } | null; pro_modelos: { nombre: string } | null }
interface Tab { modelo_id: string; nombre: string; unidades: number; apartadas: number; alquiladas: number; reservas: number; proxima_reserva: string | null; disp: { estado: string; libres: number; fecha?: string } }
interface Ext { id: string; nueva: string; anterior: string; motivo: string | null; alquiler_id: string; pro_alquileres: { pro_talleres: { nombre: string } | null; pro_unidades: { codigo: string } | null } | null }

export function ProOperaciones() {
  const [alq, setAlq] = useState<Alq[]>([]); const [res, setRes] = useState<Res[]>([]); const [ext, setExt] = useState<Ext[]>([])
  const [entregar, setEntregar] = useState<{ reservaId?: string } | null>(null)
  const [devolver, setDevolver] = useState<Alq | null>(null)
  const [msg, setMsg] = useState(''); const [tab, setTab] = useState<Tab[]>([])
  const [canjes, setCanjes] = useState<{ id: string; talle: string | null; estado: string; created_at: string; entregado_at: string | null; pro_talleres: { nombre: string } | null }[]>([])
  const [sal, setSal] = useState<Record<string, Sal>>({}); const [hist, setHist] = useState<Alq[]>([]); const [cuenta, setCuenta] = useState<string | null>(null)

  const load = useCallback(async () => {
    const [a, r, e] = await Promise.all([
      supabase.from('pro_alquileres').select('*,pro_talleres(nombre),pro_unidades(codigo),pro_modelos(nombre)').eq('estado', 'activo').order('devolucion_prevista'),
      supabase.from('pro_reservas').select('*,pro_talleres(nombre),pro_modelos(nombre)').in('estado', ['confirmada', 'condicionada']).order('retiro_desde'),
      supabase.from('pro_extensiones').select('*,pro_alquileres(pro_talleres(nombre),pro_unidades(codigo))').eq('estado', 'pendiente'),
    ])
    supabase.rpc('pro_tablero').then(r => setTab((r.data ?? []) as Tab[]))
    supabase.from('pro_canjes').select('id,talle,estado,created_at,entregado_at,pro_talleres(nombre)').neq('estado', 'anulado').order('created_at').then(r => setCanjes((r.data ?? []) as never))
    const [sv, h] = await Promise.all([
      supabase.from('pro_saldos').select('*'),
      supabase.from('pro_alquileres').select('*,pro_talleres(nombre),pro_unidades(codigo),pro_modelos(nombre)').eq('estado', 'devuelto').gte('devuelto_at', new Date(Date.now() - 90 * 864e5).toISOString()).order('devuelto_at', { ascending: false }),
    ])
    setSal(Object.fromEntries(((sv.data ?? []) as Sal[]).map(x => [x.alquiler_id, x]))); setHist((h.data ?? []) as unknown as Alq[])
    setAlq((a.data ?? []) as unknown as Alq[]); setRes((r.data ?? []) as unknown as Res[]); setExt((e.data ?? []) as unknown as Ext[])
  }, [])
  useEffect(() => { load() }, [load])

  const now = Date.now()
  const saldoDe = (id: string) => { const x = sal[id]; return x ? x.devengado + x.cargos - x.bonificado - x.bonif_manual - x.cobrado : 0 }
  const porCobrar = hist.filter(a => saldoDe(a.id) > 0 || (sal[a.id]?.garantia_retenida ?? 0) > 0)
  const garPend = (id: string) => { const x = sal[id]; return x ? Math.max(0, x.garantia_requerida - x.garantia_retenida) : 0 }
  const vencidos = alq.filter(a => new Date(a.devolucion_prevista).getTime() < now)
  const hoyFin = new Date(); hoyFin.setHours(23, 59, 59, 999)
  const devHoy = alq.filter(a => { const t = new Date(a.devolucion_prevista).getTime(); return t >= now && t <= hoyFin.getTime() })
  // reservas comprometidas: un alquiler vencido o que vuelve después del retiro del mismo modelo
  const comprometidas = res.filter(r => alq.some(a => a.modelo_id === r.modelo_id && (new Date(a.devolucion_prevista).getTime() > new Date(r.retiro_desde).getTime() || new Date(a.devolucion_prevista).getTime() < now)))

  async function cancelar(id: string) { if (!confirm('¿Cancelar la reserva?')) return; const { error } = await supabase.rpc('pro_cancelar_reserva', { p_reserva: id }); setMsg(error ? error.message : ''); load() }
  async function resolver(id: string, aprobar: boolean) { const { error } = await supabase.rpc('pro_resolver_extension', { p_ext: id, p_aprobar: aprobar }); setMsg(error ? error.message : ''); load() }

  const Card = ({ title, children, tone }: { title: string; children: React.ReactNode; tone?: 'red' | 'amber' }) => (
    <section className={`bg-white rounded-lg border ${tone === 'red' ? 'border-red-300' : tone === 'amber' ? 'border-amber-300' : 'border-gray-200'}`}>
      <h2 className={`px-4 py-2.5 text-sm font-semibold border-b ${tone === 'red' ? 'text-red-700' : tone === 'amber' ? 'text-amber-700' : 'text-gray-800'}`}>{title}</h2>
      <div className="divide-y">{children}</div>
    </section>
  )
  const Row = ({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) => <div className="px-4 py-2.5 flex items-center gap-3 text-sm"><div className="flex-1 min-w-0">{children}</div>{action}</div>
  const Vacio = ({ t }: { t: string }) => <div className="px-4 py-3 text-sm text-gray-400">{t}</div>

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 flex-wrap">
        <h1 className="text-2xl font-bold text-gray-900 flex-1">Alquileres</h1>
        {msg && <span className="text-sm text-red-600">{msg}</span>}
        <button onClick={() => setEntregar({})} className="flex items-center gap-1.5 bg-carril-orange text-white rounded px-3 py-2 text-sm font-semibold"><Plus size={16} /> Nuevo alquiler</button>
      </div>

      {(vencidos.length > 0 || comprometidas.length > 0 || ext.length > 0) && (
        <div className="space-y-3">
          {vencidos.length > 0 && <Card tone="red" title={`Vencidos sin devolver (${vencidos.length})`}>
            {vencidos.map(a => <Row key={a.id} action={<button onClick={() => setDevolver(a)} className="text-xs border rounded px-2 py-1">Devolver</button>}>
              <b>{a.pro_talleres?.nombre}</b> · {a.pro_modelos?.nombre} <span className="font-mono text-xs">{a.pro_unidades?.codigo}</span> · debía volver {fmtDT(a.devolucion_prevista)}</Row>)}</Card>}
          {comprometidas.length > 0 && <Card tone="amber" title={`Reservas en riesgo: la herramienta todavía no volvió (${comprometidas.length})`}>
            {comprometidas.map(r => <Row key={r.id}><AlertTriangle size={14} className="inline text-amber-600 mr-1" /><b>{r.pro_talleres?.nombre}</b> · {r.pro_modelos?.nombre} · retira {fmtDT(r.retiro_desde)} — revisá si hay otra unidad o avisá al cliente</Row>)}</Card>}
          {ext.length > 0 && <Card tone="amber" title="Piden quedársela más días">
            {ext.map(e => <Row key={e.id} action={<div className="flex gap-1"><button onClick={() => resolver(e.id, true)} className="text-xs bg-green-600 text-white rounded px-2 py-1">Aprobar</button><button onClick={() => resolver(e.id, false)} className="text-xs border rounded px-2 py-1">Rechazar</button></div>}>
              <b>{e.pro_alquileres?.pro_talleres?.nombre}</b> · {e.pro_alquileres?.pro_unidades?.codigo} · de {fmtDT(e.anterior)} a {fmtDT(e.nueva)}</Row>)}</Card>}
        </div>
      )}

      <Novedades />

      {(() => { const pend = canjes.filter(c => c.estado === 'pedido'); const dadas = canjes.filter(c => c.estado === 'entregado'); return (
      <Card title={`Remeras de regalo · ${pend.length} para entregar · ${dadas.length} entregadas`}>
        {canjes.length === 0 && <p className="text-sm text-gray-500 p-3">Todavía nadie pidió la remera. Cuando un cliente toque “Canjear” en la app, aparece acá con su talle.</p>}
        {pend.map(c => <Row key={c.id} action={<button onClick={async () => { await supabase.from('pro_canjes').update({ estado: 'entregado', entregado_at: new Date().toISOString() }).eq('id', c.id); load() }} className="text-xs bg-carril-blue text-white rounded px-2.5 py-1.5">Ya se la di</button>}>
          <b>{c.pro_talleres?.nombre}</b> · talle <b>{c.talle}</b><div className="text-xs text-gray-500">La pidió el {fmtDT(c.created_at)}</div></Row>)}
        {dadas.length > 0 && <details className="px-3 py-2 text-sm"><summary className="cursor-pointer text-gray-500">Ver las {dadas.length} ya entregadas</summary>
          {dadas.map(c => <div key={c.id} className="py-1.5 text-gray-600">{c.pro_talleres?.nombre} · talle {c.talle}{c.entregado_at ? ` · entregada el ${fmtDT(c.entregado_at)}` : ''}</div>)}</details>}
      </Card>) })()}

      <Card title="Cómo está cada herramienta hoy">
        {tab.length === 0 && <Vacio t="Todavía no cargaste herramientas." />}
        {tab.map(t => <Row key={t.modelo_id} action={<span className={`text-xs font-semibold rounded-full px-2.5 py-1 whitespace-nowrap ${t.disp.estado === 'disponible' ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'}`}>
            {t.disp.estado === 'disponible' ? `${t.disp.libres} libre${t.disp.libres === 1 ? '' : 's'}` : t.disp.fecha ? `Se libera el ${new Date(t.disp.fecha + 'T12:00:00').toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'numeric' })}` : 'Sin fecha libre'}</span>}>
          <b>{t.nombre}</b>
          <div className="text-xs text-gray-500">{t.unidades} unidad{t.unidades === 1 ? '' : 'es'} · {t.alquiladas} alquilada{t.alquiladas === 1 ? '' : 's'} · {t.reservas} reservada{t.reservas === 1 ? '' : 's'}{t.proxima_reserva ? ` (próximo retiro ${fmtDT(t.proxima_reserva)})` : ''}{t.apartadas > 0 ? ` · ${t.apartadas} apartada${t.apartadas === 1 ? '' : 's'} para revisar` : ''}</div></Row>)}
        <div className="px-4 py-2 text-xs text-gray-400 bg-gray-50">“Libres” ya descuenta lo alquilado y lo reservado: es lo que se puede entregar hoy sin dejar a nadie sin su reserva.</div>
      </Card>

      <div className="grid lg:grid-cols-2 gap-4">
        <Card title={`En alquiler (${alq.length})`}>
          {alq.length === 0 && <Vacio t="No hay herramientas entregadas." />}
          {alq.map(a => <Row key={a.id} action={<div className="flex gap-1"><button onClick={() => setCuenta(a.id)} className="text-xs border rounded px-2 py-1 hover:bg-gray-50">Cuenta</button><button onClick={() => setDevolver(a)} className="flex items-center gap-1 text-xs border rounded px-2 py-1 hover:bg-gray-50"><Undo2 size={12} /> Devolver</button></div>}>
            <b>{a.pro_talleres?.nombre}</b>{garPend(a.id) > 0 && <span className="ml-2 text-[11px] bg-amber-100 text-amber-800 rounded px-1.5">falta la garantía {fmtMoney(garPend(a.id))}</span>}<div className="text-xs text-gray-500">{a.pro_modelos?.nombre} · <span className="font-mono">{a.pro_unidades?.codigo}</span> · vuelve {fmtDT(a.devolucion_prevista)}</div></Row>)}
          {devHoy.length > 0 && <div className="px-4 py-2 text-xs text-gray-500 bg-gray-50">Devuelven hoy: {devHoy.length}</div>}
        </Card>
        <Card title={`Reservas (${res.length})`}>
          {res.length === 0 && <Vacio t="No hay reservas vigentes." />}
          {res.map(r => <Row key={r.id} action={<div className="flex gap-1"><button onClick={() => setEntregar({ reservaId: r.id })} className="text-xs bg-carril-blue text-white rounded px-2 py-1">Entregar</button><button onClick={() => cancelar(r.id)} className="text-xs border rounded px-2 py-1">Cancelar</button></div>}>
            <b>{r.pro_talleres?.nombre}</b> {r.estado === 'condicionada' && <span className="text-[11px] bg-amber-100 text-amber-800 rounded px-1.5">depende de una devolución</span>}
            <div className="text-xs text-gray-500">{r.pro_modelos?.nombre} · retira {fmtDT(r.retiro_desde)} · devuelve {fmtDT(r.devolucion_prevista)}</div></Row>)}
        </Card>
      </div>
      <Card title={`Falta cobrar o devolver garantía (${porCobrar.length})`}>
        {porCobrar.length === 0 && <Vacio t="Nada pendiente." />}
        {porCobrar.map(a => <Row key={a.id} action={<button onClick={() => setCuenta(a.id)} className="text-xs bg-carril-blue text-white rounded px-2 py-1">Cuenta</button>}>
          <b>{a.pro_talleres?.nombre}</b> · {a.pro_modelos?.nombre} <span className="font-mono text-xs">{a.pro_unidades?.codigo}</span>
          <div className="text-xs">{saldoDe(a.id) > 0 && <span className="text-red-700 mr-3">Falta cobrar {fmtMoney(saldoDe(a.id))}</span>}{(sal[a.id]?.garantia_retenida ?? 0) > 0 && <span className="text-amber-700">Garantía a devolver {fmtMoney(sal[a.id].garantia_retenida)}</span>}</div></Row>)}
      </Card>
      {cuenta && <CuentaModal alquilerId={cuenta} onClose={() => { setCuenta(null); load() }} />}
      {entregar && <EntregarModal reservaId={entregar.reservaId} onCuenta={id => { setEntregar(null); setCuenta(id); load() }} onClose={() => { setEntregar(null); load() }} />}
      {devolver && <DevolverModal alquilerId={devolver.id} label={`${devolver.pro_talleres?.nombre ?? ''} · ${devolver.pro_unidades?.codigo ?? ''}`} onCuenta={id => { setDevolver(null); setCuenta(id); load() }} onClose={() => { setDevolver(null); load() }} />}
    </div>
  )
}

/** Lo que hicieron los clientes desde la app (reservas, cancelaciones, remeras, pedidos de aviso). */
function Novedades() {
  const [items, setItems] = useState<{ id: string; titulo: string; mensaje: string | null; created_at: string; visto_at: string | null }[]>([])
  const [push, setPush] = useState('no')
  const load = () => supabase.from('pro_avisos_staff').select('*').order('created_at', { ascending: false }).limit(30).then(r => setItems((r.data ?? []) as never))
  useEffect(() => { load(); estadoAvisos().then(setPush); const t = setInterval(load, 60000); return () => clearInterval(t) }, [])
  const nuevas = items.filter(i => !i.visto_at)
  return (
    <div className="bg-white border border-gray-200 rounded-lg">
      <div className="p-3 flex items-center gap-3 flex-wrap">
        <div className="font-semibold text-gray-800 flex-1">Novedades de la app{nuevas.length > 0 && <span className="ml-2 text-xs bg-carril-orange text-white rounded-full px-2 py-0.5">{nuevas.length} sin ver</span>}</div>
        {(push === 'pendiente' || push === 'error') && <button onClick={async () => setPush(await activarAvisos('/push-sw.js'))} className="text-xs border border-carril-blue text-carril-blue rounded px-2.5 py-1.5">{push === 'error' ? 'No se pudo. Probar de nuevo' : 'Recibir avisos en este dispositivo'}</button>}
        {push === 'activos' && <span className="text-xs text-green-700">Avisos activados en este dispositivo</span>}
        {push === 'bloqueado' && <span className="text-xs text-gray-500">Avisos bloqueados en el navegador</span>}
        {nuevas.length > 0 && <button onClick={async () => { await supabase.from('pro_avisos_staff').update({ visto_at: new Date().toISOString() }).is('visto_at', null); load() }} className="text-xs border rounded px-2.5 py-1.5">Marcar como vistas</button>}
      </div>
      {items.length === 0 ? <p className="text-sm text-gray-500 px-3 pb-3">Cuando un cliente reserve, cancele o pida la remera desde la app, aparece acá.</p>
        : <div className="divide-y border-t max-h-64 overflow-y-auto">{items.map(i => <div key={i.id} className={`px-3 py-2 text-sm ${i.visto_at ? 'text-gray-500' : ''}`}>
            <span className={i.visto_at ? '' : 'font-semibold text-gray-900'}>{i.titulo}</span>{i.mensaje ? ' · ' + i.mensaje : ''}<span className="text-xs text-gray-400 ml-2">{fmtDT(i.created_at)}</span></div>)}</div>}
    </div>
  )
}
