import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarClock, ShoppingBag, ChevronRight, BellRing } from 'lucide-react'
import { supabase, fotoUrl } from '../lib/supabase'
import { useAuth } from '../Auth'
import { RemeraCard, usePremio } from '../Remera'
import { estadoAvisos, activarAvisos } from '../lib/push'

/** Inicio: accesos grandes a cada sección, como recuadros con foto. */
export function Home() {
  const { cuenta } = useAuth()
  const { premio, setPremio } = usePremio()
  const [alq, setAlq] = useState<{ foto: string | null; n: number }>({ foto: null, n: 0 })
  const [ven, setVen] = useState<{ foto: string | null; n: number }>({ foto: null, n: 0 })
  useEffect(() => {
    supabase.from('pro_catalogo').select('foto_portada', { count: 'exact' }).not('foto_portada', 'is', null).limit(1)
      .then(r => supabase.from('pro_catalogo').select('id', { count: 'exact', head: true }).then(t => setAlq({ foto: (r.data?.[0] as { foto_portada: string } | undefined)?.foto_portada ?? null, n: t.count ?? 0 })))
    supabase.from('pro_venta_catalogo').select('foto').not('foto', 'is', null).limit(1)
      .then(r => supabase.from('pro_venta_catalogo').select('id', { count: 'exact', head: true }).then(t => setVen({ foto: (r.data?.[0] as { foto: string } | undefined)?.foto ?? null, n: t.count ?? 0 })))
  }, [])
  const [avisos, setAvisos] = useState<string>('no')
  useEffect(() => { estadoAvisos().then(setAvisos) }, [])
  const verRemera = !!premio && (premio.activo || !!premio.estado)
  return (
    <div className="p-4 space-y-5">
      <div>
        <h1 className="font-display text-3xl font-bold text-blue leading-tight">Hola, {cuenta?.nombre.split(' ')[0]}</h1>
        <p className="text-gray-500 text-sm">{cuenta?.taller}{cuenta?.categoria ? ` · ${cuenta.categoria}` : ''}</p>
      </div>
      {verRemera && !premio!.estado && <RemeraCard banda premio={premio!} onChange={setPremio} />}
      <div className="grid grid-cols-2 gap-3">
        <Acceso to="/alquiler" foto={alq.foto} icono={<CalendarClock size={40} />} titulo="Alquiler de herramientas" detalle={alq.n > 0 ? `${alq.n} para reservar por día` : 'Reservá por día'} />
        <Acceso to="/venta" foto={ven.foto} icono={<ShoppingBag size={40} />} titulo="Venta de herramientas" detalle={ven.n > 0 ? `${ven.n} para tener la tuya` : 'Muy pronto'} />
      </div>
      {(avisos === 'pendiente' || avisos === 'error') && <button onClick={async () => setAvisos(await activarAvisos())} className="card-pro rounded-2xl p-4 w-full text-left flex items-center gap-3">
        <BellRing size={26} className="text-orange shrink-0" />
        <div className="flex-1 leading-tight"><div className="font-semibold">Activá los avisos</div><div className="text-xs text-gray-500 mt-0.5">{avisos === 'error' ? 'No se pudo activar. Tocá para probar de nuevo.' : 'Te recordamos el retiro y la devolución, y te avisamos cuando ganás un beneficio.'}</div></div>
        <span className="rounded-xl bg-orange text-white px-4 py-2 text-sm font-semibold shrink-0">Activar</span>
      </button>}
      {avisos === 'bloqueado' && <p className="text-xs text-gray-500 text-center">Los avisos están bloqueados en este teléfono. Para recibirlos, habilitá las notificaciones de Carril PRO en los ajustes.</p>}
      {verRemera && !!premio!.estado && <RemeraCard banda premio={premio!} onChange={setPremio} />}
    </div>
  )
}

function Acceso({ to, foto, icono, titulo, detalle }: { to: string; foto: string | null; icono: React.ReactNode; titulo: string; detalle: string }) {
  return (
    <Link to={to} className="card-pro rounded-2xl overflow-hidden active:scale-[.98] transition-transform flex flex-col">
      <div className="relative aspect-[4/3] bg-[#fff] grid place-items-center overflow-hidden">
        {foto ? <img src={fotoUrl(foto)} alt="" className="absolute inset-0 w-full h-full object-cover" /> : <span className="text-[#12356b]">{icono}</span>}
      </div>
      <div className="p-3 flex-1 flex flex-col">
        <div className="font-display font-bold text-lg leading-tight flex-1">{titulo}</div>
        <div className="mt-1.5 text-xs text-gray-500 flex items-center justify-between gap-1"><span>{detalle}</span><ChevronRight size={16} className="text-orange shrink-0" /></div>
      </div>
    </Link>
  )
}
