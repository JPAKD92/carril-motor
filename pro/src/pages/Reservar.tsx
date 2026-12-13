import { useEffect, useState } from 'react'
import { X, CheckCircle2, AlertCircle } from 'lucide-react'
import { Gift } from 'lucide-react'
import { supabase, money } from '../lib/supabase'
import { useAuth } from '../Auth'

interface Promo { id: string; nombre: string; tipo: string; valor: number | null; condicion_texto: string | null; requiere_compra: boolean; estimado_con_promo: number }
interface Ev { promociones?: Promo[]; ok: boolean; estado?: 'confirmada' | 'condicionada'; motivo?: string; aviso?: string; tarifa_24h?: number; periodos?: number; estimado?: number; garantia?: { monto: number; tipo: string }; reserva_id?: string }

const pad = (n: number) => String(n).padStart(2, '0')
const localInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
function siguienteHabil() { const d = new Date(Date.now() + 24 * 3600e3); d.setHours(9, 0, 0, 0); if (d.getDay() === 0) d.setDate(d.getDate() + 1); return d }

export function Reservar({ modeloId, nombre, foto, proxima, onClose, onDone }: { modeloId: string; nombre: string; foto?: string; proxima?: string; onClose: () => void; onDone: () => void }) {
  const [retiro, setRetiro] = useState(localInput(proxima ? new Date(proxima + 'T09:00:00') : siguienteHabil()))
  const [dias, setDias] = useState(1)
  const [ev, setEv] = useState<Ev | null>(null)
  const [acepta, setAcepta] = useState(false); const [promo, setPromo] = useState('')
  const [terminos, setTerminos] = useState(''); const [verT, setVerT] = useState(false)
  const { cuenta } = useAuth(); const [prog, setProg] = useState<{ completados: number; requeridos: number } | null>(null)
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [hecha, setHecha] = useState<Ev | null>(null)

  const dev = () => new Date(new Date(retiro).getTime() + dias * 24 * 3600e3)
  useEffect(() => { supabase.from('pro_terminos').select('texto').eq('vigente', true).order('version', { ascending: false }).limit(1).maybeSingle().then(r => setTerminos((r.data as { texto: string } | null)?.texto ?? '')) }, [])
  useEffect(() => { supabase.from('pro_mi_progreso').select('completados,requeridos').eq('modelo_id', modeloId).eq('modalidad', 'contador').maybeSingle().then(r => setProg(r.data as never)) }, [modeloId])
  useEffect(() => {
    setEv(null); setAcepta(false); setPromo('')
    if (!retiro) return
    const t = setTimeout(async () => {
      const { data, error } = await supabase.rpc('pro_cotizar', { p_modelo: modeloId, p_retiro: new Date(retiro).toISOString(), p_dev: dev().toISOString() })
      if (error) setErr(error.message); else { setErr(''); setEv(data as Ev) }
    }, 300)
    return () => clearTimeout(t)
  }, [retiro, dias, modeloId])

  async function confirmar() {
    setBusy(true); setErr('')
    const { data, error } = await supabase.rpc('pro_reservar', { p_modelo: modeloId, p_retiro: new Date(retiro).toISOString(), p_dev: dev().toISOString(), p_acepta: acepta, p_promocion: promo || null })
    setBusy(false)
    if (error) { setErr(error.message); return }
    const r = data as Ev
    if (!r.ok) { setEv(r); return }
    setHecha(r); onDone()
  }
  const fmt = (d: Date) => d.toLocaleString('es-AR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
  const f = 'w-full rounded-xl border border-gray-300 bg-white px-4 py-3.5 text-base outline-none focus:border-blue'

  return (
    <div className="fixed inset-0 z-40 bg-black/50 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div className="bg-white w-full max-w-lg rounded-t-3xl sm:rounded-3xl p-5 pb-safe max-h-[92dvh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="flex items-start mb-1"><div className="flex-1 text-xs font-semibold tracking-wider text-gray-400 uppercase">Confirmá tu reserva</div><button onClick={onClose} aria-label="Cerrar" className="p-1 -mt-1"><X size={22} /></button></div>
        <div className="flex gap-3 items-center pb-4 mb-4 border-b border-gray-200">
          <div className="w-20 h-20 rounded-2xl bg-gray-100 overflow-hidden shrink-0 grid place-items-center">{foto ? <img src={foto} alt="" className="w-full h-full object-cover" /> : <Gift size={24} className="text-gray-300" />}</div>
          <div className="min-w-0"><h2 className="font-display text-xl font-bold text-blue leading-tight">{nombre}</h2>
            {ev && <div className={`text-sm font-medium ${ev.ok ? (ev.estado === 'condicionada' ? 'text-amber-700' : 'text-green-700') : 'text-red-700'}`}>{ev.ok ? (ev.estado === 'condicionada' ? 'Sujeta a una devolución previa' : 'Disponible para esas fechas') : 'No disponible para esas fechas'}</div>}
</div>
        </div>

        {hecha ? (
          <div className="text-center py-6 space-y-3">
            <CheckCircle2 className="mx-auto text-green-600" size={48} />
            <h3 className="font-display text-2xl font-bold text-blue">{hecha.estado === 'condicionada' ? 'Reserva registrada' : '¡Reserva confirmada!'}</h3>
            <p className="text-gray-700">Retirás el {fmt(new Date(retiro))}. Te esperamos en el local con tu herramienta lista.</p>
            {hecha.aviso && <p className="text-sm text-amber-800 bg-amber-50 rounded-xl p-3">{hecha.aviso}</p>}
            <button onClick={onClose} className="w-full rounded-xl bg-blue text-white py-3.5 font-semibold">Listo</button>
          </div>
        ) : (<>
          <div className="space-y-3">
            <label className="block text-sm font-medium">¿Cuándo la retirás?<input type="datetime-local" className={f + ' mt-1'} value={retiro} onChange={e => setRetiro(e.target.value)} /></label>
            <div><div className="text-sm font-medium mb-1">¿Cuántos días la necesitás?</div>
              <div className="flex items-center gap-3"><button onClick={() => setDias(d => Math.max(1, d - 1))} className="w-12 h-12 rounded-xl border border-gray-300 text-2xl" aria-label="Menos">−</button>
                <div className="flex-1 text-center font-display text-3xl font-bold text-blue">{dias}</div>
                <button onClick={() => setDias(d => Math.min(10, d + 1))} className="w-12 h-12 rounded-xl border border-gray-300 text-2xl" aria-label="Más">+</button></div>
              <div className="text-xs text-gray-500 mt-1 text-center">Devolvés el {fmt(dev())}</div></div>
          </div>

          <div className="mt-4 min-h-24">
            {!ev && !err && <p className="text-center text-gray-400 py-6">Calculando…</p>}
            {ev && !ev.ok && <div className="flex gap-2 rounded-xl bg-red-50 text-red-800 p-3 text-sm"><AlertCircle size={18} className="shrink-0 mt-0.5" />{ev.motivo}</div>}
            {ev && !ev.ok && proxima && retiro.slice(0, 10) < proxima && <button onClick={() => setRetiro(proxima + 'T09:00')} className="mt-2 w-full rounded-xl border border-blue text-blue py-3 text-sm font-semibold">Se libera el {new Date(proxima + 'T12:00:00').toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'numeric' })} · usar esa fecha</button>}
            {ev?.ok && <div className="space-y-3">
              <div className="rounded-xl bg-gray-50 border border-gray-200 divide-y divide-gray-200 text-sm">
                <div className="flex justify-between p-3"><span className="text-gray-600">Retiro</span><b className="capitalize">{fmt(new Date(retiro))} hs</b></div>
                <div className="flex justify-between p-3"><span className="text-gray-600">Devolución</span><b className="capitalize">{fmt(dev())} hs</b></div>
                <div className="flex justify-between p-3"><span className="text-gray-600">Tarifa por 24 h</span><b>{money(ev.tarifa_24h ?? 0)}</b></div>
                <div className="flex justify-between p-3"><span className="text-gray-600">Días a cobrar</span><b>{ev.periodos}</b></div>
                <div className="flex justify-between p-3"><span className="text-gray-600">Estimado</span><b className="text-blue text-base">{money(ev.estimado ?? 0)}</b></div>
                <div className="flex justify-between p-3"><span className="text-gray-600">Garantía</span><b>{ev.garantia && ev.garantia.monto > 0 ? money(ev.garantia.monto) : 'Exenta'}</b></div>
                {cuenta?.categoria && <div className="flex justify-between p-3"><span className="text-gray-600">Categoría</span><b>{cuenta.categoria}</b></div>}
              </div>
              {prog && prog.requeridos > 0 && <div className="rounded-xl bg-gray-900 text-white p-3 space-y-1.5">
                <div className="flex items-center gap-2 font-semibold text-sm"><Gift size={16} className="text-orange" /> Alquilá y equipate</div>
                <div className="text-xs text-gray-300">Este alquiler computa para tu beneficio si cumple las condiciones del programa.</div>
                <div className="h-2 bg-white/20 rounded-full overflow-hidden"><div className="h-full bg-orange" style={{ width: Math.min(100, prog.completados * 100 / prog.requeridos) + '%' }} /></div>
                <div className="text-xs">Actualmente tenés {Math.min(prog.completados, prog.requeridos)} de {prog.requeridos} alquileres completados.</div></div>}
              {ev.promociones && ev.promociones.length > 0 && <div className="space-y-2">
                <div className="text-sm font-medium">Promociones</div>
                <label className={`flex items-start gap-3 rounded-xl border p-3 text-sm ${promo === '' ? 'border-blue bg-blue/5' : 'border-gray-200'}`}><input type="radio" className="mt-1" checked={promo === ''} onChange={() => setPromo('')} /><span>Sin promoción · {money(ev.estimado ?? 0)}</span></label>
                {ev.promociones.map(p => <label key={p.id} className={`flex items-start gap-3 rounded-xl border p-3 text-sm ${promo === p.id ? 'border-orange bg-orange/5' : 'border-gray-200'}`}><input type="radio" className="mt-1" checked={promo === p.id} onChange={() => setPromo(p.id)} />
                  <span><b>{p.nombre}</b>{p.condicion_texto ? ` — ${p.condicion_texto}` : ''}<br /><span className="text-gray-600">Con la promo: {p.estimado_con_promo > 0 ? money(p.estimado_con_promo) : 'alquiler gratis'}.{p.requiere_compra ? ' Se confirma en el local con tu comprobante de compra; si no, se cobra la tarifa normal.' : ''} La garantía se cobra igual.</span></span></label>)}</div>}
              <div className="rounded-xl border border-gray-200 p-3 text-sm space-y-1.5">
                <div className="font-semibold">Cómo se cobra</div>
                <ul className="list-disc pl-5 space-y-1 text-gray-700">
                  <li>Se cobra por <b>día completo de 24 h</b>, contado desde que la retirás.</li>
                  <li><b>Si te pasás del horario de devolución, se cobra otro día entero</b>: pasadas las 24 h se cobran 48, pasadas las 48 se cobran 72, y así sucesivamente. Hay 1 hora de tolerancia.</li>
                  <li>Domingos y feriados no se cobran.</li>
                  <li>Pagás en el local al devolverla.</li>
                </ul>
              </div>
              {ev.estado === 'condicionada' && <div className="flex gap-2 rounded-xl bg-amber-50 text-amber-900 p-3 text-sm"><AlertCircle size={18} className="shrink-0 mt-0.5" />{ev.aviso}</div>}
              <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-1 w-5 h-5" checked={acepta} onChange={e => setAcepta(e.target.checked)} />
                <span>Acepto las <button type="button" className="text-blue underline" onClick={() => setVerT(v => !v)}>condiciones del alquiler</button>.</span></label>
              {verT && <div className="text-xs text-gray-600 bg-gray-50 rounded-xl p-3 whitespace-pre-line">{terminos}</div>}
              <button disabled={!acepta || busy} onClick={confirmar} className="w-full rounded-xl bg-orange text-white py-4 text-base font-semibold active:bg-orange-dark disabled:opacity-50">{busy ? 'Reservando…' : ev.estado === 'condicionada' ? 'Reservar igual' : 'Confirmar reserva'}</button>
            </div>}
            {err && <p className="text-sm text-red-600 mt-2">{err}</p>}
          </div>
        </>)}
      </div>
    </div>
  )
}
