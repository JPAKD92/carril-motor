import { useEffect, useState, useCallback } from 'react'
import { supabase, money } from '../lib/supabase'

interface R { id: string; modelo: string; retiro_desde: string; devolucion_prevista: string; estado: string; estimado: string | null }
interface A { id: string; modelo: string; unidad: string; retirado_at: string; devolucion_prevista: string; devuelto_at: string | null; estado: string; tarifa_24h: number; garantia_monto: string | null; periodos_facturables: number | null; importe_devengado: number | null; extension_pendiente: string | null; bonificado: number; cobrado: number; garantia_retenida: number; saldo: number; promo_pendiente: string | null; promo_aplicada: boolean }

const fmt = (iso: string) => new Date(iso).toLocaleString('es-AR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
const ESTADO_RES: Record<string, string> = { confirmada: 'Confirmada', condicionada: 'Confirmada (depende de una devolución)', cumplida: 'Retirada', cancelada: 'Cancelada', vencida: 'Vencida' }

export function MisAlquileres() {
  const [res, setRes] = useState<R[] | null>(null); const [alq, setAlq] = useState<A[] | null>(null)
  const [msg, setMsg] = useState('')
  const load = useCallback(async () => {
    const [r, a] = await Promise.all([
      supabase.from('pro_mis_reservas').select('*').order('retiro_desde', { ascending: false }),
      supabase.from('pro_mis_alquileres').select('*').order('retirado_at', { ascending: false }),
    ])
    setRes((r.data ?? []) as R[]); setAlq((a.data ?? []) as A[])
  }, [])
  useEffect(() => { load() }, [load])

  async function cancelar(id: string) {
    if (!confirm('¿Cancelar esta reserva?')) return
    const { error } = await supabase.rpc('pro_cancelar_reserva', { p_reserva: id }); setMsg(error ? error.message : 'Reserva cancelada'); load()
  }
  async function extender(a: A) {
    const nueva = new Date(new Date(a.devolucion_prevista).getTime() + 24 * 3600e3)
    if (!confirm(`¿Extender un día más? Nueva devolución: ${fmt(nueva.toISOString())}`)) return
    const { data, error } = await supabase.rpc('pro_solicitar_extension', { p_alquiler: a.id, p_nueva: nueva.toISOString() })
    setMsg(error ? error.message : (data as { mensaje: string }).mensaje); load()
  }
  const vigentes = (res ?? []).filter(r => r.estado === 'confirmada' || r.estado === 'condicionada')
  const activos = (alq ?? []).filter(a => a.estado === 'activo')
  const historial = (alq ?? []).filter(a => a.estado !== 'activo')
  const card = 'bg-white rounded-2xl border border-gray-200 p-4 space-y-2'
  const vacio = res && alq && vigentes.length === 0 && activos.length === 0 && historial.length === 0

  return (
    <div className="p-4 space-y-5">
      <h1 className="font-display text-3xl font-bold text-blue">Mis alquileres</h1>
      {msg && <div className="rounded-xl bg-blue/10 text-blue text-sm p-3">{msg}</div>}
      {(res === null || alq === null) && <p className="text-center text-gray-400 py-10">Cargando…</p>}
      {vacio && <p className="text-center text-gray-500 py-10">Todavía no tenés reservas ni alquileres. Elegí una herramienta y reservala en 3 toques.</p>}

      {activos.length > 0 && <section className="space-y-3"><h2 className="font-semibold">En tu taller ahora</h2>
        {activos.map(a => { const vencido = new Date(a.devolucion_prevista).getTime() < Date.now(); return (
          <div key={a.id} className={card + (vencido ? ' border-red-300' : '')}>
            <div className="font-semibold">{a.modelo}</div>
            <div className="text-sm text-gray-600">Retirada {fmt(a.retirado_at)} · Devolvés {fmt(a.devolucion_prevista)}</div>
            {vencido && <div className="text-sm text-red-700 font-medium">Pasó la fecha de devolución. Pasá a devolverla cuanto antes.</div>}
            <div className="text-sm text-gray-600">Tarifa {money(a.tarifa_24h)} / 24 h{a.garantia_monto && Number(a.garantia_monto) > 0 ? ` · Garantía ${money(Number(a.garantia_monto))}` : ''}</div>
            {a.promo_pendiente && !a.promo_aplicada && <div className="text-sm text-amber-800 bg-amber-50 rounded-lg p-2">Promo “{a.promo_pendiente}”: la confirmamos en el local con tu comprobante.</div>}
            {a.extension_pendiente ? <div className="text-sm text-amber-800 bg-amber-50 rounded-lg p-2">Pediste una extensión: la estamos revisando.</div>
              : <button onClick={() => extender(a)} className="w-full rounded-xl border border-blue text-blue py-3 font-semibold active:bg-blue/5">Extender un día</button>}
          </div>) })}</section>}

      {vigentes.length > 0 && <section className="space-y-3"><h2 className="font-semibold">Reservas</h2>
        {vigentes.map(r => <div key={r.id} className={card}>
          <div className="flex items-start gap-2"><div className="flex-1 font-semibold">{r.modelo}</div>
            <span className={`text-xs rounded-full px-2 py-0.5 ${r.estado === 'condicionada' ? 'bg-amber-100 text-amber-800' : 'bg-green-100 text-green-800'}`}>{ESTADO_RES[r.estado]}</span></div>
          <div className="text-sm text-gray-600">Retirás {fmt(r.retiro_desde)} · Devolvés {fmt(r.devolucion_prevista)}</div>
          {r.estimado && <div className="text-sm text-gray-600">Estimado {money(Number(r.estimado))}</div>}
          <button onClick={() => cancelar(r.id)} className="w-full rounded-xl border border-gray-300 py-3 text-gray-700 active:bg-gray-50">Cancelar reserva</button>
        </div>)}</section>}

      {historial.length > 0 && <section className="space-y-2"><h2 className="font-semibold">Historial</h2>
        {historial.map(a => <div key={a.id} className="bg-white rounded-xl border border-gray-200 p-3 text-sm flex gap-3">
          <div className="flex-1"><div className="font-medium">{a.modelo}</div><div className="text-gray-500">{fmt(a.retirado_at)} → {a.devuelto_at ? fmt(a.devuelto_at) : ''}</div>
            {a.bonificado > 0 && <div className="text-green-700 text-xs">Promo: − {money(a.bonificado)}</div>}
            {a.garantia_retenida > 0 && <div className="text-xs text-gray-500">Garantía en nuestro poder: {money(a.garantia_retenida)}</div>}</div>
          <div className="text-right text-gray-700">{a.importe_devengado != null ? money(a.importe_devengado) : ''}<div className="text-xs text-gray-400">{a.periodos_facturables} día(s)</div>
            {a.saldo > 0 ? <div className="text-xs font-semibold text-red-700">Saldo {money(a.saldo)}</div> : <div className="text-xs text-green-700">Al día</div>}</div></div>)}</section>}
    </div>
  )
}
