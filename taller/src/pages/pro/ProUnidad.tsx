import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { EntregarModal, DevolverModal, fmtDT } from './ProOps'

interface U { id: string; codigo: string; estado_fisico: string; ubicacion: string | null; pro_modelos: { nombre: string } | null }
interface A { id: string; devolucion_prevista: string; retirado_at: string; pro_talleres: { nombre: string } | null }

/** Destino del QR de la etiqueta: identifica la unidad y ofrece sus operaciones (solo personal). */
export function ProUnidad() {
  const { token } = useParams()
  const [u, setU] = useState<U | null | undefined>(undefined); const [a, setA] = useState<A | null>(null)
  const [modal, setModal] = useState<'entregar' | 'devolver' | null>(null)
  async function load() {
    const { data } = await supabase.from('pro_unidades').select('id,codigo,estado_fisico,ubicacion,pro_modelos(nombre)').eq('qr_token', token).maybeSingle()
    setU((data as unknown as U) ?? null)
    if (data) { const r = await supabase.from('pro_alquileres').select('id,devolucion_prevista,retirado_at,pro_talleres(nombre)').eq('unidad_id', (data as { id: string }).id).eq('estado', 'activo').maybeSingle(); setA((r.data as unknown as A) ?? null) }
  }
  useEffect(() => { load() }, [token])
  if (u === undefined) return <p className="text-gray-500">Cargando…</p>
  if (!u) return <p className="text-gray-700">No encontramos esa unidad.</p>
  return (
    <div className="max-w-md space-y-4">
      <div className="bg-white border rounded-lg p-4 space-y-1">
        <div className="text-xs text-gray-500">Unidad</div>
        <div className="font-mono text-xl font-bold text-carril-blue">{u.codigo}</div>
        <div className="text-sm">{u.pro_modelos?.nombre}</div>
        <div className="text-sm text-gray-600">Estado: <b>{u.estado_fisico.replace('_', ' ')}</b></div>
      </div>
      {a ? <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 space-y-3">
        <div className="text-sm">Entregada a <b>{a.pro_talleres?.nombre}</b> desde {fmtDT(a.retirado_at)}. Vuelve {fmtDT(a.devolucion_prevista)}.</div>
        <button onClick={() => setModal('devolver')} className="w-full bg-carril-blue text-white rounded py-3 font-semibold">Registrar devolución</button></div>
      : u.estado_fisico === 'operativa'
        ? <button onClick={() => setModal('entregar')} className="w-full bg-carril-orange text-white rounded py-3 font-semibold">Entregar a un cliente</button>
        : <div className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-3">Esta unidad no está lista para alquilar; no se puede entregar.</div>}
      {modal === 'entregar' && <EntregarModal unidadId={u.id} onClose={() => { setModal(null); load() }} />}
      {modal === 'devolver' && a && <DevolverModal alquilerId={a.id} label={u.codigo} onClose={() => { setModal(null); load() }} />}
    </div>
  )
}
