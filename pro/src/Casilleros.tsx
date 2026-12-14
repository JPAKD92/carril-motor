import { Check, Lock } from 'lucide-react'

/** Progreso de "Alquilá y equipate": un casillero por alquiler. */
export function Casilleros({ hechos, total, mini }: { hechos: number; total: number; mini?: boolean }) {
  const h = Math.min(hechos, total)
  if (mini) return <div className="flex gap-1">{Array.from({ length: total }, (_, i) => <div key={i} className={`casillero mini flex-1 ${i < h ? 'ok' : ''}`} />)}</div>
  if (total > 12) return <div className="h-3 rounded-full overflow-hidden bg-white/10"><div className="h-full bg-orange" style={{ width: (h * 100 / total) + '%' }} /></div>
  return (
    <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(total, 6)}, minmax(0, 1fr))` }}>
      {Array.from({ length: total }, (_, i) => <div key={i} className={`casillero ${i < h ? 'ok' : ''}`} style={i < h ? { animationDelay: `${i * 110}ms` } : undefined}>{i < h ? <Check size={18} strokeWidth={3} /> : <Lock size={15} />}</div>)}
    </div>
  )
}

export function ProgresoTexto({ hechos, total }: { hechos: number; total: number }) {
  const h = Math.min(hechos, total); const f = total - h
  return <div className="text-center">
    <div className="font-display font-bold text-2xl tracking-wide text-white">{h} / {total} ALQUILERES</div>
    <div className="text-orange font-semibold text-sm">{f === 0 ? '¡Llegaste! Ya podés pedirla.' : h === 0 ? `Alquilala ${total} veces y es tuya.` : `Estás a ${f} alquiler${f === 1 ? '' : 'es'} de tenerla.`}</div>
  </div>
}
