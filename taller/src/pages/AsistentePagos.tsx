import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { MessageCircle, Send, AlertTriangle } from 'lucide-react'

// Renderiza negrita (**x**) y limpia restos de markdown para que el texto salga prolijo.
function inlineBold(text: string, kb: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).filter(Boolean).map((p, i) =>
    p.startsWith('**') && p.endsWith('**')
      ? <strong key={kb + i} className="font-semibold text-gray-900">{p.slice(2, -2)}</strong>
      : <span key={kb + i}>{p}</span>)
}
function renderTexto(t: string): ReactNode[] {
  return t.split('\n').map((raw, i) => {
    const line = raw.replace(/^#+\s*/, '').trimEnd()
    if (!line.trim()) return <div key={i} className="h-2" />
    const isTitle = /^[A-ZÁÉÍÓÚÑ0-9 ().,:/%—-]{3,}$/.test(line.trim()) && /[A-ZÁÉÍÓÚÑ]/.test(line)
    if (isTitle) return <div key={i} className="font-bold text-gray-900 uppercase text-[11px] tracking-wide mt-3 mb-0.5">{line.trim()}</div>
    const bullet = /^[-•*]\s+/.test(line.trim())
    const content = bullet ? line.trim().replace(/^[-•*]\s+/, '') : line
    return (
      <div key={i} className={bullet ? 'flex gap-1.5 pl-1' : ''}>
        {bullet && <span className="text-gray-400 shrink-0">•</span>}
        <span>{inlineBold(content, i + '-')}</span>
      </div>
    )
  })
}

interface Consulta {
  pregunta: string
  respuesta: string
  sinCondicion: string[]
  error?: string
}

const EJEMPLOS = [
  '¿Qué tengo que pagar esta semana?',
  '¿Cuánto le debo a Taranto y cuándo vence?',
  '¿En qué facturas llego al pronto pago?',
  '¿Qué está vencido sin pagar?',
]

export function AsistentePagos() {
  const [pregunta, setPregunta] = useState('')
  const [consultas, setConsultas] = useState<Consulta[]>([])
  const [cargando, setCargando] = useState(false)
  const listaRef = useRef<HTMLDivElement>(null)
  const initRef = useRef(false)

  async function preguntar(texto?: string, esPanorama = false) {
    const q = (texto ?? pregunta).trim()
    if (!q || cargando) return
    const primera = esPanorama || consultas.length === 0
    setPregunta('')
    setCargando(true)
    try {
      const { data, error } = await supabase.functions.invoke('vencimientos', { body: { pregunta: q, primera } })
      if (error) {
        let msg = error.message
        const ctx = (error as { context?: Response }).context
        if (ctx) { try { msg = (await ctx.json()).error ?? msg } catch { /* sin json */ } }
        setConsultas(prev => [...prev, { pregunta: q, respuesta: '', sinCondicion: [], error: msg }])
      } else {
        setConsultas(prev => [...prev, { pregunta: q, respuesta: data.respuesta ?? '', sinCondicion: data.sin_condicion ?? [] }])
      }
    } finally {
      setCargando(false)
      setTimeout(() => listaRef.current?.scrollTo({ top: listaRef.current.scrollHeight, behavior: 'smooth' }), 50)
    }
  }

  useEffect(() => {
    if (initRef.current) return
    initRef.current = true
    preguntar('Dame el panorama general de pagos por proveedor', true)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="max-w-3xl">
      <div className="flex items-center gap-2 mb-1">
        <MessageCircle size={20} className="text-gray-700" />
        <h1 className="text-xl font-bold text-gray-900">Asistente de pagos</h1>
      </div>
      <p className="text-sm text-gray-500 mb-4">
        Preguntale en criollo qué pagar, vencimientos y pronto pago. Cruza las facturas del informe con los plazos de{' '}
        <Link to="/descuentos" className="underline hover:text-gray-700">Descuentos y plazos</Link>.
      </p>

      <div ref={listaRef} className="space-y-4 mb-4 max-h-[55vh] overflow-y-auto pr-1">
        {consultas.length === 0 && (
          <div className="bg-white border border-gray-200 rounded-lg p-4">
            <div className="text-sm text-gray-500 mb-2">Probá por ejemplo:</div>
            <div className="flex flex-wrap gap-2">
              {EJEMPLOS.map(e => (
                <button key={e} onClick={() => preguntar(e)}
                  className="text-sm border border-gray-300 rounded-full px-3 py-1.5 text-gray-700 hover:bg-gray-100">{e}</button>
              ))}
            </div>
          </div>
        )}
        {consultas.map((c, i) => (
          <div key={i} className="bg-white border border-gray-200 rounded-lg overflow-hidden">
            <div className="bg-gray-50 border-b border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-800">{c.pregunta}</div>
            <div className="p-4">
              {c.error ? (
                <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded p-3">{c.error}</div>
              ) : (
                <>
                  <div className="text-sm text-gray-800 leading-relaxed">{renderTexto(c.respuesta)}</div>
                  {c.sinCondicion.length > 0 && (
                    <div className="mt-3 flex items-start gap-2 border border-amber-200 bg-amber-50 rounded p-3 text-xs text-amber-800">
                      <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                      <div>
                        Sin plazo/condición cargada: <b>{c.sinCondicion.join(', ')}</b>.{' '}
                        <Link to="/descuentos" className="underline">Cargalos en Descuentos y plazos</Link> para poder calcular sus vencimientos.
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        ))}
        {cargando && <div className="bg-white border border-gray-200 rounded-lg p-4 text-sm text-gray-400">Pensando...</div>}
      </div>

      <div className="flex gap-2">
        <input type="text" value={pregunta} onChange={e => setPregunta(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') preguntar() }}
          placeholder="Ej: ¿qué tengo que pagar esta semana?"
          className="flex-1 border border-gray-300 rounded-lg px-3.5 py-2.5 text-sm" disabled={cargando} />
        <button onClick={() => preguntar()} disabled={cargando || !pregunta.trim()}
          className="flex items-center gap-2 bg-gray-900 text-white rounded-lg px-4 py-2.5 text-sm font-semibold hover:bg-gray-800 disabled:opacity-50">
          <Send size={15} /> Preguntar
        </button>
      </div>
    </div>
  )
}
