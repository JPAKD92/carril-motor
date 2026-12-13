import { useEffect, useState } from 'react'
import { Gift, Bell } from 'lucide-react'
import { supabase } from '../lib/supabase'

interface Prog { programa_id: string; modelo: string; modalidad: string; requeridos: number | null; vigencia_meses: number | null; tipo_entrega: string; importe_adicional: number; valor_adquisicion: number | null; periodos_para_opcion: number | null; condiciones: string | null; duracion_min_periodos: number; completados: number; vence: string | null; alcanzado: boolean; adquisicion_estado: string | null }
interface Opc { alquiler_id: string; programa_id: string; modelo: string; periodos: number; requeridos: number; valor: number; alcanzada: boolean; solicitada: boolean }
interface Aviso { id: string; titulo: string; mensaje: string | null; leida_at: string | null; created_at: string }
const money = (n: number) => '$ ' + Math.round(n).toLocaleString('es-AR')
const ESTADO: Record<string, string> = { solicitada: 'Solicitud enviada, la revisamos pronto', aprobada: 'Aprobada: te avisamos cuando puedas retirarla', entregada: '¡Entregada!', rechazada: 'No pudimos aprobarla (mirá los avisos)' }

export function Beneficios() {
  const [progs, setProgs] = useState<Prog[]>([]); const [opcs, setOpcs] = useState<Opc[]>([]); const [avisos, setAvisos] = useState<Aviso[]>([])
  const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false)
  async function load() {
    const [p, o, a] = await Promise.all([supabase.from('pro_mi_progreso').select('*'), supabase.rpc('pro_mis_opciones'), supabase.from('pro_mis_avisos').select('*').order('created_at', { ascending: false }).limit(20)])
    setProgs((p.data ?? []) as Prog[]); setOpcs((o.data ?? []) as Opc[]); setAvisos((a.data ?? []) as Aviso[])
    if ((a.data ?? []).some((x: Aviso) => !x.leida_at)) setTimeout(() => supabase.rpc('pro_marcar_avisos_leidos').then(() => window.dispatchEvent(new Event('avisos'))), 2500)
  }
  useEffect(() => { load() }, [])
  async function pedir(programa: string, alquiler?: string) {
    setBusy(true); setMsg('')
    const { error } = await supabase.rpc('pro_solicitar_adquisicion', { p_programa: programa, p_alquiler: alquiler ?? null })
    setBusy(false); setMsg(error ? error.message : 'Listo, recibimos tu solicitud.'); load()
  }
  return (
    <div className="p-4 space-y-5">
      <h1 className="font-display text-3xl font-bold text-blue">Beneficios</h1>
      {msg && <div className="rounded-xl bg-blue/10 text-blue p-3 text-sm">{msg}</div>}

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-gray-600 flex items-center gap-1.5"><Gift size={16} /> Alquilá y equipate</h2>
        {progs.filter(p => p.modalidad === 'contador').length === 0 && opcs.length === 0 && <div className="rounded-2xl border border-gray-200 bg-white p-4 text-sm text-gray-500">Por ahora no hay programas activos para tu cuenta.</div>}
        {progs.filter(p => p.modalidad === 'contador').map(p => {
          const pct = Math.min(100, Math.round(p.completados * 100 / (p.requeridos ?? 1)))
          return <div key={p.programa_id} className="rounded-2xl border border-gray-200 bg-white p-4 space-y-2">
            <div className="font-semibold">{p.modelo}</div>
            <div className="text-sm text-gray-600">Completá {p.requeridos} alquileres y es tuya{p.importe_adicional > 0 ? ` (con un adicional de ${money(p.importe_adicional)})` : ''}. {p.tipo_entrega === 'nueva' ? 'Te entregamos una unidad nueva.' : 'Se entrega una unidad usada de nuestra flota.'}</div>
            <div className="h-3 bg-gray-100 rounded-full overflow-hidden"><div className="h-full bg-orange" style={{ width: pct + '%' }} /></div>
            <div className="text-sm"><b>{Math.min(p.completados, p.requeridos ?? 0)}</b> de {p.requeridos} alquileres{p.vence ? ` · el más viejo vence el ${new Date(p.vence).toLocaleDateString('es-AR')}` : ''}</div>
            <div className="text-xs text-gray-500">Cuentan los alquileres devueltos completos, sin faltantes ni saldo pendiente, de al menos {p.duracion_min_periodos} período(s) pagos. Los alquileres totalmente bonificados no suman. Las extensiones no suman alquileres.</div>
            {p.adquisicion_estado && p.adquisicion_estado !== 'rechazada' ? <div className="rounded-lg bg-green-50 text-green-800 text-sm p-2">{ESTADO[p.adquisicion_estado]}</div>
              : p.alcanzado ? <button disabled={busy} onClick={() => pedir(p.programa_id)} className="w-full rounded-xl bg-orange text-white py-3 font-semibold disabled:opacity-60">¡Lo logré! Pedir mi herramienta</button> : null}
            {p.condiciones && <details className="text-xs text-gray-500"><summary className="cursor-pointer">Condiciones</summary><p className="mt-1 whitespace-pre-line">{p.condiciones}</p></details>}
          </div>
        })}
        {opcs.map(o => <div key={o.alquiler_id} className="rounded-2xl border border-orange/40 bg-orange/5 p-4 space-y-2">
          <div className="font-semibold">Quedate con tu {o.modelo}</div>
          <div className="text-sm text-gray-700">Llevás {o.periodos} período(s). Con {o.requeridos} podés adquirirla por {money(o.valor)}.</div>
          {o.solicitada ? <div className="text-sm text-green-800">Ya enviaste la solicitud.</div> : o.alcanzada ? <button disabled={busy} onClick={() => pedir(o.programa_id, o.alquiler_id)} className="w-full rounded-xl bg-orange text-white py-3 font-semibold">Quiero adquirirla</button> : <div className="text-xs text-gray-500">Todavía no llegás al mínimo.</div>}
        </div>)}
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-gray-600 flex items-center gap-1.5"><Bell size={16} /> Avisos</h2>
        {avisos.length === 0 && <div className="text-sm text-gray-400">Sin avisos.</div>}
        {avisos.map(a => <div key={a.id} className={`rounded-xl border p-3 text-sm ${a.leida_at ? 'bg-white border-gray-200' : 'bg-blue/5 border-blue/30'}`}><div className="font-medium">{a.titulo}</div>{a.mensaje && <div className="text-gray-600">{a.mensaje}</div>}<div className="text-xs text-gray-400 mt-1">{new Date(a.created_at).toLocaleDateString('es-AR')}</div></div>)}
      </section>
    </div>
  )
}
