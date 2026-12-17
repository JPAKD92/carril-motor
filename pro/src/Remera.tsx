import { useEffect, useState } from 'react'
import { Gift, X, Check } from 'lucide-react'
import { supabase } from './lib/supabase'

export interface Premio { activo: boolean; estado: string | null; talle: string | null }
const TALLES = ['S', 'M', 'L', 'XL', 'XXL', 'XXXL']

/** Regalo de bienvenida. Devuelve el estado para que el listado decida dónde ubicar la tarjeta. */
export function usePremio() {
  const [premio, setPremio] = useState<Premio | null>(null)
  useEffect(() => { supabase.rpc('pro_mi_premio').then(r => setPremio((r.data as Premio) ?? null)) }, [])
  return { premio, setPremio }
}

/** Tarjeta de la remera, con el mismo formato que una herramienta. Canjeada queda en gris. */
export function RemeraCard({ premio, onChange, banda }: { premio: Premio; onChange: (p: Premio) => void; banda?: boolean }) {
  const [abrir, setAbrir] = useState(false)
  const canjeada = !!premio.estado
  // franja ancha para el inicio: foto a la izquierda, texto y botón a la derecha
  if (banda) return <>
    <button onClick={() => !canjeada && setAbrir(true)} disabled={canjeada}
      className={`card-pro rounded-2xl overflow-hidden text-left w-full flex items-stretch transition-transform ${canjeada ? 'opacity-60' : 'active:scale-[.99] ring-2 ring-orange'}`}>
      <div className="relative w-28 shrink-0 bg-[#fff]"><img src="/remera-frente.jpg" alt="Remera Carril Motor" className={`absolute inset-0 w-full h-full object-contain ${canjeada ? 'grayscale' : ''}`} /></div>
      <div className="p-3 flex-1 min-w-0">
        {!canjeada && <div className="text-[11px] font-semibold text-orange uppercase tracking-wider flex items-center gap-1"><Gift size={12} />Regalo de bienvenida</div>}
        <div className="font-display font-bold text-lg leading-tight">Remera Carril Motor</div>
        {canjeada
          ? <div className="mt-1 text-xs text-gray-500 flex items-start gap-1"><Check size={14} className="shrink-0 mt-px" />{premio.estado === 'entregado' ? 'Ya la retiraste' : `Canjeada · talle ${premio.talle}. Retirala en el local.`}</div>
          : <div className="mt-2 inline-block rounded-xl bg-orange text-white px-5 py-2 text-sm font-semibold">Canjear</div>}
      </div>
    </button>
    {abrir && <Canje onClose={() => setAbrir(false)} onDone={p => { onChange(p); setAbrir(false) }} />}
  </>
  return <>
    <button onClick={() => !canjeada && setAbrir(true)} disabled={canjeada}
      className={`card-pro rounded-2xl overflow-hidden text-left transition-transform ${canjeada ? 'opacity-60' : 'active:scale-[.98] ring-2 ring-orange'}`}>
      <div className="relative aspect-[4/3] bg-[#fff] overflow-hidden">
        <img src="/remera-frente.jpg" alt="Remera Carril Motor" className={`absolute inset-0 w-full h-full object-contain${canjeada ? 'grayscale' : ''}`} />
        {!canjeada && <span className="absolute top-2 left-2 rounded-full bg-orange text-white text-[11px] font-semibold px-2.5 py-1 flex items-center gap-1"><Gift size={12} />Regalo</span>}
      </div>
      <div className="p-3">
        <div className="font-semibold text-sm leading-snug min-h-10">Remera Carril Motor</div>
        {canjeada
          ? <div className="mt-1 text-xs text-gray-500 flex items-start gap-1"><Check size={14} className="shrink-0 mt-px" />{premio.estado === 'entregado' ? 'Ya la retiraste' : `Canjeada · talle ${premio.talle}. Retirala en el local.`}</div>
          : <div className="mt-2 rounded-xl bg-orange text-white text-center py-2 text-sm font-semibold">Canjear</div>}
      </div>
    </button>
    {abrir && <Canje onClose={() => setAbrir(false)} onDone={p => { onChange(p); setAbrir(false) }} />}
  </>
}

function Canje({ onClose, onDone }: { onClose: () => void; onDone: (p: Premio) => void }) {
  const [talle, setTalle] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [ok, setOk] = useState<Premio | null>(null)
  async function canjear() {
    setBusy(true); setErr('')
    const { data, error } = await supabase.rpc('pro_canjear_remera', { p_talle: talle })
    setBusy(false)
    if (error) setErr(error.message); else setOk(data as Premio)
  }
  return (
    <div className="fixed inset-0 z-40 bg-black/50 flex items-end sm:items-center justify-center" onClick={() => ok ? onDone(ok) : onClose()}>
      <div className="bg-white w-full max-w-lg rounded-t-3xl sm:rounded-3xl p-5 pb-safe max-h-[92dvh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="flex items-start mb-3"><div className="flex-1 text-xs font-semibold tracking-wider text-gray-400 uppercase">Regalo de bienvenida</div><button onClick={() => ok ? onDone(ok) : onClose()} aria-label="Cerrar" className="p-1 -mt-1"><X size={22} /></button></div>
        <img src="/remera.jpg" alt="Remera Carril Motor, frente y espalda" className="w-full rounded-2xl mb-4" />
        {ok ? <div className="space-y-4 text-center pb-2">
          <div className="mx-auto w-14 h-14 rounded-full bg-green-50 text-green-700 grid place-items-center"><Check size={30} /></div>
          <div><h2 className="font-display text-2xl font-bold text-blue">¡Es tuya!</h2><p className="text-gray-600 text-sm mt-1">Te guardamos una remera talle <b>{ok.talle}</b>. Pasá a retirarla por el local cuando quieras.</p></div>
          <button onClick={() => onDone(ok)} className="w-full rounded-xl bg-orange text-white py-3.5 font-semibold">Listo</button>
        </div> : <div className="space-y-4">
          <div><h2 className="font-display text-2xl font-bold text-blue leading-tight">Remera Carril Motor</h2><p className="text-gray-600 text-sm mt-1">Te la regalamos por sumarte a Carril Motor PRO. Elegí tu talle y retirala en el local.</p></div>
          <div><div className="text-sm font-medium mb-2">¿Qué talle usás?</div>
            <div className="grid grid-cols-6 gap-2">{TALLES.map(t => <button key={t} onClick={() => setTalle(t)} className={`rounded-xl border py-3 text-sm font-semibold ${talle === t ? 'bg-orange text-white border-orange' : 'border-gray-300'}`}>{t}</button>)}</div></div>
          {err && <div className="text-sm text-red-600">{err}</div>}
          <button disabled={!talle || busy} onClick={canjear} className="w-full rounded-xl bg-orange text-white py-4 text-base font-semibold disabled:opacity-50">{busy ? 'Canjeando…' : 'Canjear'}</button>
          <p className="text-xs text-gray-500 text-center">Una por persona. Sujeto a disponibilidad de talles.</p>
        </div>}
      </div>
    </div>
  )
}
