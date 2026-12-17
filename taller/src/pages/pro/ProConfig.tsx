import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'

interface Cat {
  id: string; nombre: string; orden: number; acceso_alquiler: boolean; garantia_tipo: string
  garantia_valor: number | null; max_simultaneos: number | null; max_reservas: number | null
  limite_exposicion: number | null; descuento_pct: number; activa: boolean
}
interface Fer { fecha: string; nombre: string }
interface Cfg { clave: string; valor: unknown; descripcion: string | null }

const GT = [['general', 'Hereda la general'], ['fija', 'Importe fijo'], ['porcentaje', '% del costo'], ['exenta', 'Exenta']]
const input = 'border border-gray-300 rounded px-2 py-1.5 text-sm w-full'

export function ProConfig() {
  const [cats, setCats] = useState<Cat[]>([])
  const [cfg, setCfg] = useState<Cfg[]>([])
  const [msg, setMsg] = useState('')
  const [fer, setFer] = useState<Fer[]>([]); const [nf, setNf] = useState({ fecha: '', nombre: '' })

  async function load() {
    const [c, g] = await Promise.all([
      supabase.from('pro_categorias').select('*').order('orden'),
      supabase.from('pro_config').select('*').order('clave'),
    ])
    setCats((c.data ?? []) as Cat[]); setCfg((g.data ?? []) as Cfg[])
    setFer(((await supabase.from('pro_feriados').select('*').gte('fecha', new Date().toISOString().slice(0, 10)).order('fecha')).data ?? []) as Fer[])
  }
  useEffect(() => { load() }, [])

  const flash = (m: string) => { setMsg(m); setTimeout(() => setMsg(''), 2000) }

  async function saveCat(c: Cat) {
    const { error } = await supabase.from('pro_categorias').update({
      nombre: c.nombre, acceso_alquiler: c.acceso_alquiler, garantia_tipo: c.garantia_tipo,
      garantia_valor: c.garantia_valor, max_simultaneos: c.max_simultaneos, max_reservas: c.max_reservas,
      limite_exposicion: c.limite_exposicion, descuento_pct: c.descuento_pct, activa: c.activa,
    }).eq('id', c.id)
    flash(error ? error.message : 'Guardado')
  }
  async function saveCfg(k: string, v: unknown) {
    const { error } = await supabase.from('pro_config').update({ valor: v, updated_at: new Date().toISOString() }).eq('clave', k)
    flash(error ? error.message : 'Guardado')
    if (!error) setCfg(cs => cs.map(c => c.clave === k ? { ...c, valor: v } : c))
  }
  const setCat = (id: string, patch: Partial<Cat>) => setCats(cs => cs.map(c => c.id === id ? { ...c, ...patch } : c))
  const num = (s: string) => s === '' ? null : Number(s)

  return (
    <div className="space-y-8">
      <div className="flex items-center gap-3">
        <h1 className="text-2xl font-bold text-gray-900">Ajustes de Carril PRO</h1>
        {msg && <span className="text-sm text-green-700">{msg}</span>}
      </div>

      <section>
        <h2 className="font-semibold text-gray-900 mb-1">Condiciones generales</h2>
        <p className="text-sm text-gray-500 mb-3">Valen para todas las herramientas, salvo las que tengan un precio o una garantía propios.</p>
        {(() => {
          const horas = Array.from({ length: 24 }, (_, h) => [String(h), `${h}:00`] as [string, string])
          const tipoGar = String(cfg.find(r => r.clave === 'garantia_tipo')?.valor ?? '').replace(/^"|"$/g, '')
          // [nombre, ayuda, unidad u opciones]
          const NOMBRES: Record<string, [string, string, string | [string, string][]]> = {
            tarifa_pct: ['Precio del alquiler por día', 'Porcentaje del costo de la herramienta (salvo que le pongas un precio propio)', '%'],
            redondeo_multiplo: ['Redondeo del precio', 'El precio se redondea a múltiplos de este importe', '$'],
            venta_pct: ['Precio de venta', 'Cuánto se le suma al costo para vender la herramienta. Con 0 no se ofrece la venta (salvo las que tengan un precio de venta propio).', '% sobre el costo'],
            garantia_tipo: ['Garantía: cómo se calcula', '', [['porcentaje', 'Un % del costo de la herramienta'], ['fija', 'Un importe fijo'], ['exenta', 'No se pide garantía']]],
            garantia_valor: [tipoGar === 'fija' ? 'Garantía: importe' : 'Garantía: porcentaje del costo', '', tipoGar === 'fija' ? '$' : '%'],
            horario_retiro_desde: ['Retiros desde las', '', horas],
            horario_retiro_hasta: ['Retiros hasta las', '', horas],
            duracion_maxima_dias: ['Máximo de días por alquiler', 'Contando las extensiones', 'días'],
            premio_remera: ['Regalo de bienvenida: remera', 'Muestra la remera para canjear en la app (una por persona)', [['true', 'Sí, ofrecerla'], ['false', 'No']]],
          }
          const AVANZ: Record<string, [string, string | [string, string][]]> = {
            tolerancia_retiro_horas: ['Si no retira la reserva, se libera después de', 'horas'],
            tolerancia_periodo_min: ['Tolerancia antes de cobrar otro día', 'minutos'],
            preparacion_horas: ['Tiempo para preparar la herramienta entre un alquiler y otro', 'horas'],
            inspeccion_obligatoria: ['Revisar siempre la herramienta antes de volver a alquilarla', [['true', 'Sí'], ['false', 'No']]],
            umbral_variacion_pct: ['Al actualizar costos, avisar si uno cambia más de', '%'],
            iva_pct: ['IVA para descontar de listas que lo incluyen', '%'],
            reco_min_alquileres: ['Subir de categoría: alquileres mínimos', 'alquileres'],
            reco_min_puntualidad_pct: ['Subir de categoría: devoluciones a tiempo, mínimo', '%'],
            reco_min_antiguedad_dias: ['Subir de categoría: antigüedad mínima', 'días'],
          }
          const fila = (r: Cfg, nombre: string, ayuda: string, tipo: string | [string, string][]) => {
            const actual = String(r.valor).replace(/^"|"$/g, '')
            return <div key={r.clave + actual} className="p-3 grid sm:grid-cols-[1fr_260px] gap-2 items-center">
              <div><div className="text-sm font-medium">{nombre}</div>{ayuda && <div className="text-xs text-gray-500">{ayuda}</div>}</div>
              {Array.isArray(tipo)
                ? <select className={input} value={actual} onChange={e => saveCfg(r.clave, e.target.value === 'true' ? true : e.target.value === 'false' ? false : isNaN(Number(e.target.value)) ? e.target.value : Number(e.target.value))}>
                    {!tipo.some(o => o[0] === actual) && <option value={actual}>{actual} (valor no válido, elegí uno)</option>}
                    {tipo.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                : <div className="flex items-center gap-2"><input className={input} type="number" min={0} defaultValue={actual}
                    onBlur={e => { const raw = e.target.value.trim(); if (raw === '' || isNaN(Number(raw))) { e.target.value = actual; return } if (Number(raw) !== Number(actual)) saveCfg(r.clave, Number(raw)) }} />
                    <span className="text-sm text-gray-500 w-24 shrink-0 leading-tight">{tipo}</span></div>}
            </div>
          }
          const orden = Object.keys(NOMBRES)
          const ppal = cfg.filter(r => NOMBRES[r.clave] && !(r.clave === 'garantia_valor' && tipoGar === 'exenta')).sort((a, b) => orden.indexOf(a.clave) - orden.indexOf(b.clave))
          const resto = cfg.filter(r => AVANZ[r.clave])
          return <>
            <div className="bg-white rounded-lg border border-gray-200 divide-y">{ppal.map(r => fila(r, ...NOMBRES[r.clave]))}</div>
            <details className="mt-3"><summary className="text-sm text-gray-500 cursor-pointer">Ajustes avanzados ({resto.length}) — normalmente no hace falta tocarlos</summary>
              <div className="bg-white rounded-lg border border-gray-200 divide-y mt-2">{resto.map(r => fila(r, AVANZ[r.clave][0], '', AVANZ[r.clave][1]))}</div></details>
          </>
        })()}
      </section>

      <section>
        <h2 className="font-semibold text-gray-900 mb-1">Feriados y días sin cobro</h2>
        <p className="text-sm text-gray-500 mb-3">Los domingos nunca se cobran. Acá cargás feriados y días especiales; ya vienen cargados solo los de fecha fija: revisá los trasladables y los puentes de cada año.</p>
        <div className="bg-white rounded-lg border border-gray-200 p-3 space-y-2">
          <div className="flex flex-wrap gap-2">
            {fer.map(f => <span key={f.fecha} className="inline-flex items-center gap-2 text-xs bg-gray-100 rounded-full pl-3 pr-1.5 py-1">{f.fecha.split('-').reverse().join('/')} · {f.nombre}
              <button onClick={async () => { await supabase.from('pro_feriados').delete().eq('fecha', f.fecha); load() }} className="hover:text-red-600">✕</button></span>)}
            {fer.length === 0 && <span className="text-sm text-gray-400">No hay feriados futuros cargados.</span>}
          </div>
          <div className="flex gap-2">
            <input type="date" className={input + ' w-44'} value={nf.fecha} onChange={e => setNf({ ...nf, fecha: e.target.value })} />
            <input className={input} placeholder="Nombre (ej: Feriado puente)" value={nf.nombre} onChange={e => setNf({ ...nf, nombre: e.target.value })} />
            <button disabled={!nf.fecha || !nf.nombre} onClick={async () => { const { error } = await supabase.from('pro_feriados').insert(nf); flash(error ? error.message : 'Agregado'); setNf({ fecha: '', nombre: '' }); load() }} className="bg-carril-blue text-white rounded px-3 text-sm disabled:opacity-50">Agregar</button>
          </div>
        </div>
      </section>

      <section>
        <h2 className="font-semibold text-gray-900 mb-1">Categorías de clientes</h2>
        <p className="text-sm text-gray-500 mb-3">Las categorías se asignan a mano. Dejá un límite vacío para “sin límite”.</p>
        <div className="grid lg:grid-cols-3 gap-4">
          {cats.map(c => (
            <div key={c.id} className="bg-white rounded-lg border border-gray-200 p-4 space-y-3">
              <input className={input + ' font-semibold'} value={c.nombre} onChange={e => setCat(c.id, { nombre: e.target.value })} />
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={c.acceso_alquiler} onChange={e => setCat(c.id, { acceso_alquiler: e.target.checked })} /> Puede alquilar</label>
              <div>
                <div className="text-xs text-gray-500 mb-1">Garantía</div>
                <div className="flex gap-2">
                  <select className={input} value={c.garantia_tipo} onChange={e => setCat(c.id, { garantia_tipo: e.target.value })}>
                    {GT.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                  {(c.garantia_tipo === 'fija' || c.garantia_tipo === 'porcentaje') &&
                    <input className={input} type="number" value={c.garantia_valor ?? ''} onChange={e => setCat(c.id, { garantia_valor: num(e.target.value) })} />}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs text-gray-500">Alquileres a la vez
                  <input className={input} type="number" value={c.max_simultaneos ?? ''} onChange={e => setCat(c.id, { max_simultaneos: num(e.target.value) })} /></label>
                <label className="text-xs text-gray-500">Reservas máx.
                  <input className={input} type="number" value={c.max_reservas ?? ''} onChange={e => setCat(c.id, { max_reservas: num(e.target.value) })} /></label>
                <label className="text-xs text-gray-500">Exposición máx. ($)
                  <input className={input} type="number" value={c.limite_exposicion ?? ''} onChange={e => setCat(c.id, { limite_exposicion: num(e.target.value) })} /></label>
                <label className="text-xs text-gray-500">Descuento %
                  <input className={input} type="number" value={c.descuento_pct} onChange={e => setCat(c.id, { descuento_pct: Number(e.target.value) })} /></label>
              </div>
              <button onClick={() => saveCat(c)} className="w-full bg-carril-blue text-white rounded py-2 text-sm font-medium hover:bg-carril-blue-dark">Guardar {c.nombre}</button>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
