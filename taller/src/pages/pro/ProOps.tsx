import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { fmtMoney } from '../../lib/format'
import { X } from 'lucide-react'

const input = 'border border-gray-300 rounded px-2 py-1.5 text-sm w-full'
export const fmtDT = (iso: string) => new Date(iso).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Argentina/Buenos_Aires' })
export const toLocalInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-[60] bg-black/50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-lg w-full max-w-lg p-5 space-y-3 max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="flex items-center"><h2 className="font-semibold flex-1">{title}</h2><button onClick={onClose}><X size={18} /></button></div>
        {children}
      </div>
    </div>
  )
}

interface Taller { id: string; nombre: string }
interface Modelo { id: string; nombre: string; codigo: string }
interface Unidad { id: string; codigo: string; modelo_id: string; estado_fisico: string }
interface Reserva { id: string; modelo_id: string; retiro_desde: string; devolucion_prevista: string; estado: string; taller_id: string }

/** Entrega: cliente + herramienta + cuántos días. La unidad se elige sola (salvo que haya varias). */
export function EntregarModal({ onClose, onCuenta, unidadId, tallerId, reservaId }: { onClose: () => void; onCuenta?: (alquilerId: string) => void; unidadId?: string; tallerId?: string; reservaId?: string }) {
  const [talleres, setTalleres] = useState<Taller[]>([]); const [modelos, setModelos] = useState<Modelo[]>([])
  const [unidades, setUnidades] = useState<Unidad[]>([]); const [ocupadas, setOcupadas] = useState<string[]>([]); const [reservas, setReservas] = useState<Reserva[]>([])
  const [taller, setTaller] = useState(tallerId ?? ''); const [unidad, setUnidad] = useState(unidadId ?? '')
  const [modelo, setModelo] = useState(''); const [reserva, setReserva] = useState(reservaId ?? '')
  const [dias, setDias] = useState(1); const [dev, setDev] = useState(toLocalInput(new Date(Date.now() + 24 * 3600 * 1000))); const [exc, setExc] = useState(''); const [pideExc, setPideExc] = useState(false)
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [ok, setOk] = useState<string | null>(null)

  useEffect(() => {
    (async () => {
      const [t, m, u, a, r] = await Promise.all([
        supabase.from('pro_talleres').select('id,nombre').eq('estado', 'activo').order('nombre'),
        supabase.from('pro_modelos').select('id,nombre,codigo').is('deleted_at', null).order('nombre'),
        supabase.from('pro_unidades').select('id,codigo,modelo_id,estado_fisico').is('deleted_at', null).order('codigo'),
        supabase.from('pro_alquileres').select('unidad_id').eq('estado', 'activo'),
        supabase.from('pro_reservas').select('*').in('estado', ['confirmada', 'condicionada']),
      ])
      setTalleres((t.data ?? []) as Taller[]); setModelos((m.data ?? []) as Modelo[]); setUnidades((u.data ?? []) as Unidad[])
      setOcupadas(((a.data ?? []) as { unidad_id: string }[]).map(x => x.unidad_id)); setReservas((r.data ?? []) as Reserva[])
    })()
  }, [])
  useEffect(() => { // si retira una reserva: cliente, herramienta y fecha ya vienen dados
    const r = reservas.find(x => x.id === reserva)
    if (r) { setTaller(r.taller_id); setModelo(r.modelo_id); setDev(toLocalInput(new Date(r.devolucion_prevista))); setDias(Math.max(1, Math.round((new Date(r.devolucion_prevista).getTime() - Date.now()) / 864e5))) }
  }, [reserva, reservas])
  useEffect(() => { const u = unidades.find(x => x.id === unidadId); if (u) setModelo(u.modelo_id) }, [unidades, unidadId])

  const libres = unidades.filter(u => u.modelo_id === modelo && u.estado_fisico === 'operativa' && !ocupadas.includes(u.id))
  useEffect(() => { if (!unidadId) setUnidad(libres[0]?.id ?? '') }, [modelo, unidades.length, ocupadas.length]) // eslint-disable-line react-hooks/exhaustive-deps
  const delTaller = reservas.filter(r => r.taller_id === taller)
  const rSel = reservas.find(x => x.id === reserva)
  const cambiarDias = (n: number) => { const d = Math.max(1, Math.min(30, n)); setDias(d); setDev(toLocalInput(new Date(Date.now() + d * 864e5))) }

  async function entregar() {
    setBusy(true); setErr('')
    const { data, error } = await supabase.rpc('pro_entregar', { p_taller: taller, p_unidades: [unidad], p_dev: new Date(dev).toISOString(), p_reserva: reserva || null, p_excepcion: exc || null })
    setBusy(false)
    if (error) { setErr(error.message); if (/excepci/i.test(error.message)) setPideExc(true); return }
    setOk(((data as { alquileres?: string[] })?.alquileres ?? [])[0] ?? '')
  }
  if (ok !== null) return (
    <Modal title="Entregada" onClose={onClose}>
      <p className="text-sm">Listo. Tiene que volver el <b>{fmtDT(new Date(dev).toISOString())}</b>.</p>
      {ok && onCuenta && <button onClick={() => onCuenta(ok)} className="w-full bg-carril-orange text-white rounded-lg py-2.5 text-sm font-semibold">Recibir la garantía</button>}
      <button onClick={onClose} className="w-full border rounded-lg py-2 text-sm">Cerrar</button>
    </Modal>
  )
  const big = 'border border-gray-300 rounded-lg px-3 py-2.5 text-sm w-full bg-white'
  return (
    <Modal title={rSel ? 'Entregar reserva' : 'Nuevo alquiler'} onClose={onClose}>
      {rSel ? (
        <div className="rounded-lg bg-gray-50 p-3 text-sm"><b>{talleres.find(t => t.id === taller)?.nombre}</b><div className="text-gray-600">{modelos.find(m => m.id === modelo)?.nombre}</div></div>
      ) : <>
        <label className="block text-sm font-medium">¿A quién?
          <select className={big + ' mt-1'} value={taller} onChange={e => { setTaller(e.target.value); setReserva('') }}><option value="">Elegí el cliente…</option>{talleres.map(t => <option key={t.id} value={t.id}>{t.nombre}</option>)}</select></label>
        {delTaller.length > 0 && <div className="rounded-lg bg-amber-50 p-2.5 text-sm space-y-1.5"><div>Este cliente tiene {delTaller.length === 1 ? 'una reserva' : 'reservas'}:</div>
          {delTaller.map(r => <button key={r.id} onClick={() => setReserva(r.id)} className="w-full text-left bg-white border rounded-lg px-3 py-2">{modelos.find(m => m.id === r.modelo_id)?.nombre} · retira {fmtDT(r.retiro_desde)} <span className="text-carril-blue font-medium">→ usar esta</span></button>)}</div>}
        {!unidadId && <label className="block text-sm font-medium">¿Qué herramienta?
          <select className={big + ' mt-1'} value={modelo} onChange={e => setModelo(e.target.value)}><option value="">Elegí la herramienta…</option>{modelos.map(m => <option key={m.id} value={m.id}>{m.nombre}</option>)}</select></label>}
      </>}
      {modelo && !unidadId && libres.length === 0 && <div className="text-sm text-amber-700 bg-amber-50 rounded-lg p-2.5">No hay ninguna libre de esta herramienta ahora.</div>}
      {modelo && !unidadId && libres.length > 1 && <div><div className="text-xs text-gray-500 mb-1">Hay {libres.length} libres. Entregás la:</div>
        <div className="flex gap-1.5 flex-wrap">{libres.map(u => <button key={u.id} onClick={() => setUnidad(u.id)} className={`rounded-lg border px-3 py-1.5 text-sm font-mono ${unidad === u.id ? 'bg-carril-blue text-white border-carril-blue' : 'bg-white'}`}>{u.codigo}</button>)}</div></div>}
      <div><div className="text-sm font-medium mb-1">¿Por cuántos días?</div>
        <div className="flex items-center gap-3"><button onClick={() => cambiarDias(dias - 1)} className="w-11 h-11 rounded-lg border text-xl">−</button><div className="flex-1 text-center text-2xl font-bold text-carril-blue">{dias}</div><button onClick={() => cambiarDias(dias + 1)} className="w-11 h-11 rounded-lg border text-xl">+</button></div>
        <div className="text-xs text-gray-500 text-center mt-1">Vuelve el {fmtDT(new Date(dev).toISOString())}</div>
        <details className="text-xs text-gray-500 mt-1"><summary className="cursor-pointer">Poner otra fecha u hora</summary><input type="datetime-local" className={input + ' mt-1'} value={dev} onChange={e => setDev(e.target.value)} /></details></div>
      {pideExc && <label className="block text-sm text-amber-800">Todas están reservadas para esos días. Si igual la entregás, escribí por qué:
        <input className={input + ' mt-1'} placeholder="Motivo" value={exc} onChange={e => setExc(e.target.value)} /></label>}
      {err && !pideExc && <div className="text-sm text-red-600">{err}</div>}
      <button disabled={busy || !taller || !unidad || (pideExc && !exc.trim())} onClick={entregar} className="w-full bg-carril-orange text-white rounded-lg py-3 text-sm font-semibold disabled:opacity-50">{busy ? 'Registrando…' : 'Entregar'}</button>
    </Modal>
  )
}

interface Resumen { bonificado: number; a_cobrar: number; periodos: number; importe_devengado: number; horas_ocupacion: number; unidad_estado: string; sin_dias_facturables: boolean }

/** Devolución: ¿volvió bien? → cuánto hay que cobrar → cobrar. */
export function DevolverModal({ alquilerId, label, onClose, onCuenta }: { alquilerId: string; label: string; onClose: () => void; onCuenta?: (alquilerId: string) => void }) {
  const [res, setRes] = useState<'ok' | 'incompleta' | 'danada' | null>(null); const [notas, setNotas] = useState('')
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [out, setOut] = useState<Resumen | null>(null)
  async function go(r: 'ok' | 'incompleta' | 'danada') {
    setBusy(true); setErr('')
    const { data, error } = await supabase.rpc('pro_devolver', { p_alquiler: alquilerId, p_resultado: r, p_notas: notas || null })
    setBusy(false)
    if (error) setErr(error.message); else setOut(data as Resumen)
  }
  if (out) return (
    <Modal title="Devuelta" onClose={onClose}>
      <div className="rounded-lg bg-gray-50 p-4 text-center">
        <div className="text-xs text-gray-500">Hay que cobrar</div>
        <div className="text-3xl font-bold text-carril-blue">{fmtMoney(out.a_cobrar)}</div>
        <div className="text-xs text-gray-500 mt-1">{out.periodos} día(s){out.sin_dias_facturables ? ' · solo pasó por domingo o feriado' : ''}{out.bonificado > 0 ? ` · promo − ${fmtMoney(out.bonificado)}` : ''}</div>
      </div>
      {out.unidad_estado !== 'operativa' && <div className="text-sm text-amber-800 bg-amber-50 rounded-lg p-2.5">La herramienta quedó apartada para revisar. No se puede alquilar hasta que la marques como lista en Herramientas.</div>}
      {onCuenta && <button onClick={() => onCuenta(alquilerId)} className="w-full bg-carril-orange text-white rounded-lg py-2.5 text-sm font-semibold">Cobrar y devolver la garantía</button>}
      <button onClick={onClose} className="w-full border rounded-lg py-2 text-sm">Cerrar</button>
    </Modal>
  )
  return (
    <Modal title={`Devolución · ${label}`} onClose={onClose}>
      <div className="text-sm font-medium">¿Cómo volvió?</div>
      <button disabled={busy} onClick={() => go('ok')} className="w-full bg-green-600 text-white rounded-lg py-3 text-sm font-semibold disabled:opacity-50">Volvió completa y bien</button>
      <div className="grid grid-cols-2 gap-2">
        <button onClick={() => setRes('incompleta')} className={`rounded-lg border py-2.5 text-sm ${res === 'incompleta' ? 'border-amber-500 bg-amber-50' : ''}`}>Le falta algo</button>
        <button onClick={() => setRes('danada')} className={`rounded-lg border py-2.5 text-sm ${res === 'danada' ? 'border-red-500 bg-red-50' : ''}`}>Volvió dañada</button>
      </div>
      {res && res !== 'ok' && <>
        <textarea className={input} rows={2} placeholder={res === 'incompleta' ? '¿Qué falta?' : '¿Qué se dañó?'} value={notas} onChange={e => setNotas(e.target.value)} />
        <div className="text-xs text-gray-500">La herramienta queda apartada hasta que la revises. El cobro extra, si corresponde, se carga después desde Cuenta.</div>
        <button disabled={busy || !notas.trim()} onClick={() => go(res)} className="w-full bg-carril-blue text-white rounded-lg py-2.5 text-sm font-semibold disabled:opacity-50">Registrar devolución</button>
      </>}
      {err && <div className="text-sm text-red-600">{err}</div>}
    </Modal>
  )
}

// ───────── Cuenta del alquiler: cobros, garantía, cargos y promoción ─────────
import { useAuth } from '../../contexts/AuthContext'

interface Saldo { devengado: number; bonificado: number; cargos: number; bonif_manual: number; cobrado: number; garantia_requerida: number; garantia_retenida: number; estado: string }
interface Mov { id: string; tipo: string; monto: number; medio: string | null; referencia: string | null; nota: string | null; anulado_at: string | null; anulado_motivo: string | null; created_at: string }
interface AlqInfo { id: string; modelo_id: string; promocion_id: string | null; compra_id: string | null; condiciones: { promocion_pendiente?: { id: string; nombre: string; condicion_texto: string | null } }; pro_talleres: { nombre: string } | null; pro_unidades: { codigo: string } | null; pro_modelos: { nombre: string } | null }
interface Promo { id: string; nombre: string; condicion_texto: string | null; requiere_compra: boolean }
const TIPOS: [string, string][] = [['cobro', 'Cobré el alquiler'], ['cobro_garantia', 'Recibí la garantía'], ['devolucion_garantia', 'Devolví la garantía'], ['aplicacion_garantia', 'Descontar la deuda de la garantía (admin)'], ['cargo', 'Cobro extra (daño, faltante, otro)'], ['bonificacion', 'Descuento']]
const TIPO_LABEL = Object.fromEntries(TIPOS)

export function CuentaModal({ alquilerId, onClose }: { alquilerId: string; onClose: () => void }) {
  const { isAdmin } = useAuth()
  const [a, setA] = useState<AlqInfo | null>(null); const [s, setS] = useState<Saldo | null>(null); const [movs, setMovs] = useState<Mov[]>([]); const [promos, setPromos] = useState<Promo[]>([])
  const [f, setF] = useState({ tipo: 'cobro', monto: '', medio: 'efectivo', ref: '', nota: '' }); const [idem, setIdem] = useState(crypto.randomUUID())
  const [pv, setPv] = useState({ promo: '', comp: '', cod: '', monto: '' })
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)

  async function load() {
    const [x, sa, mv] = await Promise.all([
      supabase.from('pro_alquileres').select('id,modelo_id,promocion_id,compra_id,condiciones,pro_talleres(nombre),pro_unidades(codigo),pro_modelos(nombre)').eq('id', alquilerId).single(),
      supabase.from('pro_saldos').select('*').eq('alquiler_id', alquilerId).single(),
      supabase.from('pro_movimientos').select('*').eq('alquiler_id', alquilerId).order('created_at'),
    ])
    const al = x.data as unknown as AlqInfo; setA(al); setS(sa.data as unknown as Saldo); setMovs((mv.data ?? []) as Mov[])
    if (al && !al.promocion_id) {
      const pm = await supabase.from('pro_promocion_modelos').select('promocion_id').eq('modelo_id', al.modelo_id)
      const ids = ((pm.data ?? []) as { promocion_id: string }[]).map(r => r.promocion_id)
      if (ids.length) { const p = await supabase.from('pro_promociones').select('id,nombre,condicion_texto,requiere_compra').in('id', ids).eq('activa', true); setPromos((p.data ?? []) as Promo[]); setPv(v => ({ ...v, promo: al.condiciones?.promocion_pendiente?.id ?? (p.data as Promo[] | null)?.[0]?.id ?? '' })) }
    }
  }
  useEffect(() => { load() }, [alquilerId])

  const saldo = s ? s.devengado + s.cargos - s.bonificado - s.bonif_manual - s.cobrado : 0
  async function registrar() {
    setBusy(true); setErr('')
    const needsMedio = ['cobro', 'cobro_garantia', 'devolucion_garantia'].includes(f.tipo)
    const { error } = await supabase.rpc('pro_registrar_movimiento', { p_alquiler: alquilerId, p_tipo: f.tipo, p_monto: Number(f.monto), p_medio: needsMedio ? f.medio : null, p_ref: f.ref || null, p_nota: f.nota || null, p_idem: idem })
    setBusy(false)
    if (error) { setErr(error.message); return }
    setF({ ...f, monto: '', ref: '', nota: '' }); setIdem(crypto.randomUUID()); load()
  }
  async function rapido(tipo: string, monto: number) {
    setBusy(true); setErr('')
    const { error } = await supabase.rpc('pro_registrar_movimiento', { p_alquiler: alquilerId, p_tipo: tipo, p_monto: monto, p_medio: f.medio, p_ref: null, p_nota: null, p_idem: idem })
    setBusy(false); if (error) { setErr(error.message); return }
    setIdem(crypto.randomUUID()); load()
  }
  async function anular(m: Mov) { const motivo = prompt('Motivo de la anulación'); if (!motivo) return; const { error } = await supabase.rpc('pro_anular_movimiento', { p_id: m.id, p_motivo: motivo }); if (error) setErr(error.message); load() }
  async function validar() {
    setBusy(true); setErr('')
    const { error } = await supabase.rpc('pro_validar_compra', { p_alquiler: alquilerId, p_promocion: pv.promo, p_comprobante: pv.comp, p_codigo: pv.cod || null, p_monto: pv.monto ? Number(pv.monto) : null })
    setBusy(false); if (error) setErr(error.message); else load()
  }
  async function anularCompra() { const motivo = prompt('Motivo (compra devuelta / anulada)'); if (!motivo || !a?.compra_id) return; const { error } = await supabase.rpc('pro_anular_compra', { p_compra: a.compra_id, p_motivo: motivo }); if (error) setErr(error.message); load() }

  if (!a || !s) return <Modal title="Cuenta" onClose={onClose}><p className="text-sm text-gray-500">Cargando…</p></Modal>
  const devuelto = s.estado === 'devuelto'
  const pend = a.condiciones?.promocion_pendiente
  const garFalta = devuelto ? 0 : Math.max(0, s.garantia_requerida - s.garantia_retenida)
  return (
    <Modal title={`${a.pro_talleres?.nombre} · ${a.pro_unidades?.codigo}`} onClose={onClose}>
      <div className="grid grid-cols-2 gap-2">
        <div className={`rounded-lg p-3 ${saldo > 0 ? 'bg-red-50' : 'bg-green-50'}`}><div className="text-xs text-gray-600">{devuelto ? 'Falta cobrar' : 'Alquiler'}</div>
          <div className={`text-xl font-bold ${saldo > 0 ? 'text-red-700' : 'text-green-700'}`}>{devuelto || saldo > 0 ? fmtMoney(Math.max(0, saldo)) : 'Se calcula al devolver'}</div>{devuelto && saldo <= 0 && <div className="text-xs text-green-700">Al día</div>}</div>
        <div className={`rounded-lg p-3 ${garFalta > 0 ? 'bg-amber-50' : 'bg-gray-50'}`}><div className="text-xs text-gray-600">Garantía en nuestro poder</div>
          <div className="text-xl font-bold">{fmtMoney(s.garantia_retenida)}</div>{garFalta > 0 && <div className="text-xs text-amber-700">Falta recibir {fmtMoney(garFalta)}</div>}</div>
      </div>

      {(garFalta > 0 || saldo > 0 || (devuelto && s.garantia_retenida > 0)) && <div className="space-y-2">
        <div className="flex gap-1 text-sm">{(['efectivo', 'transferencia'] as const).map(m => <button key={m} onClick={() => setF({ ...f, medio: m })} className={`flex-1 rounded-lg py-1.5 border ${f.medio === m ? 'bg-carril-blue text-white border-carril-blue' : 'bg-white text-gray-600'}`}>{m === 'efectivo' ? 'Efectivo' : 'Transferencia'}</button>)}</div>
        {garFalta > 0 && <button disabled={busy} onClick={() => rapido('cobro_garantia', garFalta)} className="w-full bg-carril-orange text-white rounded-lg py-2.5 font-semibold disabled:opacity-50">Recibí la garantía · {fmtMoney(garFalta)}</button>}
        {saldo > 0 && <button disabled={busy} onClick={() => rapido('cobro', saldo)} className="w-full bg-carril-orange text-white rounded-lg py-2.5 font-semibold disabled:opacity-50">Cobré el alquiler · {fmtMoney(saldo)}</button>}
        {devuelto && s.garantia_retenida > 0 && <button disabled={busy || saldo > 0} onClick={() => rapido('devolucion_garantia', s.garantia_retenida)} className="w-full border-2 border-carril-blue text-carril-blue rounded-lg py-2.5 font-semibold disabled:opacity-40">Devolví la garantía · {fmtMoney(s.garantia_retenida)}</button>}
        {devuelto && s.garantia_retenida > 0 && saldo > 0 && <div className="text-xs text-gray-500">Primero cobrá el alquiler (o descontalo de la garantía en “Más opciones”).</div>}
      </div>}
      {err && <div className="text-sm text-red-600">{err}</div>}

      {(promos.length > 0 || (a.promocion_id && a.compra_id)) && <div className="rounded border p-3 space-y-2">
        <div className="text-sm font-semibold">Promoción por compra de repuestos</div>
        {a.promocion_id && a.compra_id
          ? <div className="text-sm flex items-center gap-2"><span className="flex-1">Aplicada. {s.bonificado > 0 ? `Descuenta ${fmtMoney(s.bonificado)}.` : 'El descuento se calcula al devolver.'}</span>{isAdmin && <button onClick={anularCompra} className="text-xs border rounded px-2 py-1">Anular compra</button>}</div>
          : <>
            {pend && <div className="text-xs bg-amber-50 text-amber-800 rounded p-2">El cliente reservó con “{pend.nombre}”{pend.condicion_texto ? ` ${pend.condicion_texto}` : ''}: falta validar la compra.</div>}
            <select className={input} value={pv.promo} onChange={e => setPv({ ...pv, promo: e.target.value })}>{promos.map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select>
            <div className="grid grid-cols-3 gap-2"><input className={input} placeholder="Nº comprobante" value={pv.comp} onChange={e => setPv({ ...pv, comp: e.target.value })} /><input className={input} placeholder="Código producto" value={pv.cod} onChange={e => setPv({ ...pv, cod: e.target.value })} /><input className={input} type="number" placeholder="Monto compra" value={pv.monto} onChange={e => setPv({ ...pv, monto: e.target.value })} /></div>
            <button disabled={busy || !pv.promo} onClick={validar} className="w-full bg-carril-blue text-white rounded py-1.5 text-sm disabled:opacity-50">Validar compra y aplicar</button>
            <div className="text-[11px] text-gray-400">La compra se confirma a mano con el comprobante; no hay verificación automática con el ERP.</div></>}
      </div>}

      <details className="rounded border p-3">
        <summary className="text-sm text-gray-600 cursor-pointer">Más opciones (pago parcial, cargo por daño, descuento…)</summary>
        <div className="space-y-2 mt-3">
        <select className={input} value={f.tipo} onChange={e => setF({ ...f, tipo: e.target.value })}>{TIPOS.filter(([v]) => v !== 'aplicacion_garantia' || isAdmin).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <div className="grid grid-cols-2 gap-2">
          <input className={input} type="number" placeholder="Importe $" value={f.monto} onChange={e => setF({ ...f, monto: e.target.value })} />
          {['cobro', 'cobro_garantia', 'devolucion_garantia'].includes(f.tipo) && <select className={input} value={f.medio} onChange={e => setF({ ...f, medio: e.target.value })}><option value="efectivo">Efectivo</option><option value="transferencia">Transferencia</option><option value="otro">Otro</option></select>}
        </div>
        <input className={input} placeholder="Referencia (nº de transferencia, recibo…)" value={f.ref} onChange={e => setF({ ...f, ref: e.target.value })} />
        {['cargo', 'bonificacion', 'aplicacion_garantia'].includes(f.tipo) && <input className={input} placeholder="Motivo (obligatorio)" value={f.nota} onChange={e => setF({ ...f, nota: e.target.value })} />}
        <button disabled={busy || !Number(f.monto)} onClick={registrar} className="w-full bg-carril-orange text-white rounded py-2 text-sm font-semibold disabled:opacity-50">Registrar</button>
        </div>
      </details>

      {movs.length > 0 && <div className="text-xs space-y-1"><div className="text-gray-400 uppercase tracking-wide text-[10px]">Movimientos</div>
        {movs.map(m => <div key={m.id} className={`flex items-center gap-2 border-b py-1 ${m.anulado_at ? 'line-through text-gray-400' : ''}`}>
          <span className="flex-1">{new Date(m.created_at).toLocaleDateString('es-AR')} · {TIPO_LABEL[m.tipo]}{m.medio ? ` (${m.medio})` : ''}{m.referencia ? ` · ${m.referencia}` : ''}{m.nota ? ` · ${m.nota}` : ''}{m.anulado_motivo ? ` — anulado: ${m.anulado_motivo}` : ''}</span>
          <b>{fmtMoney(m.monto)}</b>{isAdmin && !m.anulado_at && <button onClick={() => anular(m)} className="text-red-600">anular</button>}</div>)}</div>}
    </Modal>
  )
}
