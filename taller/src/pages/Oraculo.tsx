import { useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { fmtMoney } from '../lib/format'
import { Sparkles, Send, BookOpen } from 'lucide-react'

interface StockItem {
  ref: string
  codigo: string
  descripcion: string
  precio: number
  stock: number
  proveedor: string
}

interface Fuente {
  catalogo: string
  pagina: number
}

interface Consulta {
  pregunta: string
  respuesta: string
  fuentes: Fuente[]
  stock: StockItem[]
  error?: string
}

const EJEMPLOS = [
  '¿Qué junta de tapa lleva un Fiat Uno 1.5?',
  '¿Qué juego de juntas lleva un Duna diesel 1.7?',
  'Retén de bancada del Fiat 147, ¿qué medida es?',
]

export function Oraculo() {
  const [pregunta, setPregunta] = useState('')
  const [consultas, setConsultas] = useState<Consulta[]>([])
  const [cargando, setCargando] = useState(false)
  const listaRef = useRef<HTMLDivElement>(null)

  async function preguntar(texto?: string) {
    const q = (texto ?? pregunta).trim()
    if (!q || cargando) return
    setPregunta('')
    setCargando(true)
    try {
      const { data, error } = await supabase.functions.invoke('oraculo', { body: { pregunta: q } })
      if (error) {
        let msg = error.message
        const ctx = (error as { context?: Response }).context
        if (ctx) {
          try { msg = (await ctx.json()).error ?? msg } catch { /* sin json */ }
        }
        setConsultas(prev => [...prev, { pregunta: q, respuesta: '', fuentes: [], stock: [], error: msg }])
      } else {
        setConsultas(prev => [...prev, {
          pregunta: q,
          respuesta: data.respuesta ?? '',
          fuentes: data.fuentes ?? [],
          stock: data.stock ?? [],
        }])
      }
    } finally {
      setCargando(false)
      setTimeout(() => listaRef.current?.scrollTo({ top: listaRef.current.scrollHeight, behavior: 'smooth' }), 50)
    }
  }

  return (
    <div className="max-w-3xl">
      <div className="flex items-center gap-2 mb-1">
        <Sparkles size={20} className="text-amber-500" />
        <h1 className="text-xl font-bold text-gray-900">Oráculo</h1>
      </div>
      <p className="text-sm text-gray-500 mb-4">
        Consultá los catálogos técnicos en lenguaje natural. Responde citando el catálogo y cruza con tu stock.
        Por ahora conoce: <b>Taranto 14.20, sección FIAT</b> (piloto).
      </p>

      <div ref={listaRef} className="space-y-4 mb-4 max-h-[55vh] overflow-y-auto pr-1">
        {consultas.length === 0 && (
          <div className="bg-white border border-gray-200 rounded-lg p-4">
            <div className="text-sm text-gray-500 mb-2">Probá por ejemplo:</div>
            <div className="flex flex-wrap gap-2">
              {EJEMPLOS.map(e => (
                <button key={e} onClick={() => preguntar(e)}
                  className="text-sm border border-gray-300 rounded-full px-3 py-1.5 text-gray-700 hover:bg-gray-100">
                  {e}
                </button>
              ))}
            </div>
          </div>
        )}
        {consultas.map((c, i) => (
          <div key={i} className="bg-white border border-gray-200 rounded-lg overflow-hidden">
            <div className="bg-gray-50 border-b border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-800">
              {c.pregunta}
            </div>
            <div className="p-4">
              {c.error ? (
                <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded p-3">{c.error}</div>
              ) : (
                <>
                  <div className="text-sm text-gray-800 whitespace-pre-wrap leading-relaxed">{c.respuesta}</div>
                  {c.stock.length > 0 && (
                    <div className="mt-3 border border-green-200 bg-green-50 rounded p-3">
                      <div className="text-xs font-bold text-green-800 mb-1.5">En tu stock</div>
                      <div className="space-y-1">
                        {c.stock.map((s, j) => (
                          <div key={j} className="flex items-center gap-2 text-xs text-gray-800 flex-wrap">
                            <span className="font-mono font-semibold">{s.codigo}</span>
                            <span className="flex-1 min-w-40">{s.descripcion}</span>
                            <span className="font-semibold">{fmtMoney(s.precio)}</span>
                            <span className={s.stock > 0 ? 'text-green-700 font-semibold' : 'text-red-500'}>
                              stock {s.stock}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {c.fuentes.length > 0 && (
                    <div className="mt-2 flex items-center gap-1.5 text-xs text-gray-400">
                      <BookOpen size={12} />
                      Fuente: {[...new Set(c.fuentes.map(f => `${f.catalogo} pág. ${f.pagina}`))].slice(0, 4).join(' · ')}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        ))}
        {cargando && (
          <div className="bg-white border border-gray-200 rounded-lg p-4 text-sm text-gray-400">
            Consultando catálogos...
          </div>
        )}
      </div>

      <div className="flex gap-2">
        <input
          type="text" value={pregunta} onChange={e => setPregunta(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') preguntar() }}
          placeholder="Ej: ¿qué junta de tapa lleva un Uno 1.5?"
          className="flex-1 border border-gray-300 rounded-lg px-3.5 py-2.5 text-sm"
          disabled={cargando}
        />
        <button onClick={() => preguntar()} disabled={cargando || !pregunta.trim()}
          className="flex items-center gap-2 bg-gray-900 text-white rounded-lg px-4 py-2.5 text-sm font-semibold hover:bg-gray-800 disabled:opacity-50">
          <Send size={15} /> Preguntar
        </button>
      </div>
    </div>
  )
}
