import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useCart } from '../contexts/CartContext'
import { MEDIDA_CONFIG, matchMedidas } from '../lib/medidas'
import type { MedidaValues } from '../lib/medidas'
import { PresupuestoPanel } from '../components/PresupuestoPanel'
import { MovimientosPanel } from '../components/MovimientosPanel'
import { Search, Image, Plus, ShoppingCart, NotebookPen, ArrowUp, ArrowDown } from 'lucide-react'

interface Row {
  codigo: string
  descripcion: string
  precio: number
  stock: number
  rubro_cod: string
  rubro: string
  subrubro_cod: string
  subrubro: string
  proveedor: string
}

interface Opt {
  cod: string
  nombre: string
}

const PAGE_SIZE = 100
const SORT_FIELDS = [
  { field: 'stock', label: 'Stock' },
  { field: 'precio', label: 'Precio' },
  { field: 'codigo', label: 'Código' },
  { field: 'descripcion', label: 'Descripción' },
]

/** Etiqueta "código – nombre" para tipear el código de memoria */
const optLabel = (o: Opt) => `${o.cod} – ${o.nombre}`

/** Resuelve lo tipeado a un código: exacto, etiqueta del datalist, o nombre parcial */
function resolveOpt(input: string, opts: Opt[]): string | null {
  const v = input.trim()
  if (!v) return null
  const exact = opts.find(o => o.cod === v)
  if (exact) return exact.cod
  const mLabel = v.match(/^(\S+)\s+–/)
  if (mLabel && opts.some(o => o.cod === mLabel[1])) return mLabel[1]
  const lc = v.toLowerCase()
  const partial = opts.find(o => o.nombre.toLowerCase().includes(lc) || optLabel(o).toLowerCase().includes(lc))
  return partial ? partial.cod : null
}

const sanitizeTerm = (t: string) => t.replace(/[,()"\\]/g, '')

export function BuscadorCatalogo() {
  const cart = useCart()
  const [search, setSearch] = useState('')
  const [rubroInput, setRubroInput] = useState('')
  const [subrubroInput, setSubrubroInput] = useState('')
  const [stockF, setStockF] = useState('')
  const [sortCriteria, setSortCriteria] = useState<{ field: string; dir: 'asc' | 'desc' }[]>([])
  const [page, setPage] = useState(0)
  const [rows, setRows] = useState<Row[]>([])
  const [total, setTotal] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState('')
  const [rubros, setRubros] = useState<Opt[]>([])
  const [subrubros, setSubrubros] = useState<Opt[]>([])
  const [medidaVals, setMedidaVals] = useState<MedidaValues>({})
  const [tolerancia, setTolerancia] = useState('0.5')
  const [qtyMap, setQtyMap] = useState<Record<string, string>>({})
  const [flashCod, setFlashCod] = useState('')
  const [tab, setTab] = useState<'productos' | 'carrito' | 'mov'>('productos')
  const [panelTab, setPanelTab] = useState<'carrito' | 'mov'>('carrito')
  const reqId = useRef(0)

  useEffect(() => {
    supabase.from('catalogo_rubros').select('rubro_cod,rubro').then(({ data }) => {
      if (data) setRubros(data.map(r => ({ cod: r.rubro_cod as string, nombre: r.rubro as string })))
    })
    supabase.from('catalogo_subrubros').select('subrubro_cod,subrubro').then(({ data }) => {
      if (data) setSubrubros(data.map(r => ({ cod: r.subrubro_cod as string, nombre: r.subrubro as string })))
    })
  }, [])

  const activeRubro = useMemo(() => resolveOpt(rubroInput, rubros), [rubroInput, rubros])
  const activeSubrubro = useMemo(() => resolveOpt(subrubroInput, subrubros), [subrubroInput, subrubros])
  const medidaConfig = activeRubro ? MEDIDA_CONFIG[activeRubro] : undefined
  const medidasActive = !!medidaConfig && medidaConfig.fields.some(f => (medidaVals[f.id] ?? '').trim() !== '')

  // al cambiar de rubro se limpian las medidas
  useEffect(() => { setMedidaVals({}) }, [activeRubro])

  const filterKey = JSON.stringify([search, activeRubro, activeSubrubro, stockF, sortCriteria, medidaVals, tolerancia])
  useEffect(() => { setPage(0) }, [filterKey])

  const runQuery = useCallback(async () => {
    const id = ++reqId.current
    setLoading(true)
    setErrorMsg('')

    const buildBase = (withCount: boolean) => {
      let q = supabase.from('pedido_catalogo')
        .select('codigo,descripcion,precio,stock,rubro_cod,rubro,subrubro_cod,subrubro,proveedor',
          withCount ? { count: 'exact' } : undefined)
      const terms = search.toLowerCase().trim().split(/\s+/).map(sanitizeTerm).filter(Boolean)
      for (const t of terms) {
        const parts = [`codigo.ilike.*${t}*`, `descripcion.ilike.*${t}*`]
        // atajo: un número que coincide con un código de rubro/subrubro también filtra por ahí
        if (/^\d+$/.test(t)) {
          if (rubros.some(o => o.cod === t)) parts.push(`rubro_cod.eq.${t}`)
          if (subrubros.some(o => o.cod === t)) parts.push(`subrubro_cod.eq.${t}`)
        }
        q = q.or(parts.join(','))
      }
      if (activeRubro) q = q.eq('rubro_cod', activeRubro)
      if (activeSubrubro) q = q.eq('subrubro_cod', activeSubrubro)
      if (stockF === 'pos') q = q.gt('stock', 0)
      if (stockF === 'zero') q = q.lte('stock', 0)
      for (const s of sortCriteria) q = q.order(s.field, { ascending: s.dir === 'asc' })
      q = q.order('codigo', { ascending: true })
      return q
    }

    try {
      if (medidasActive) {
        // filtro por medidas: se bajan todas las filas del rubro (acotado) y se filtra acá
        const all: Row[] = []
        for (let i = 0; i < 5; i++) {
          const { data, error } = await buildBase(false).range(i * 1000, i * 1000 + 999)
          if (error) throw error
          all.push(...(data as Row[]))
          if (!data || data.length < 1000) break
        }
        if (id !== reqId.current) return
        const tol = isNaN(parseFloat(tolerancia)) ? 0.5 : parseFloat(tolerancia)
        const filtered = all.filter(r => matchMedidas(r.descripcion, r.rubro_cod, medidaVals, tol))
        setTotal(filtered.length)
        setRows(filtered.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE))
      } else {
        const { data, count, error } = await buildBase(true).range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1)
        if (error) throw error
        if (id !== reqId.current) return
        setRows((data as Row[]) ?? [])
        setTotal(count ?? 0)
      }
    } catch (e) {
      if (id !== reqId.current) return
      setRows([]); setTotal(0)
      setErrorMsg('Error al buscar: ' + (e instanceof Error ? e.message : String(e)))
    }
    if (id === reqId.current) setLoading(false)
  }, [search, activeRubro, activeSubrubro, stockF, sortCriteria, medidasActive, medidaVals, tolerancia, page, rubros, subrubros])

  useEffect(() => {
    const t = setTimeout(runQuery, 250)
    return () => clearTimeout(t)
  }, [runQuery])

  function toggleSort(field: string) {
    setSortCriteria(prev => {
      const i = prev.findIndex(s => s.field === field)
      if (i >= 0) {
        if (prev[i].dir === 'asc') return prev.map((s, j) => j === i ? { ...s, dir: 'desc' as const } : s)
        return prev.filter((_, j) => j !== i)
      }
      return [...prev, { field, dir: 'asc' as const }]
    })
  }

  function addToCart(r: Row) {
    const qty = parseInt(qtyMap[r.codigo] ?? '1') || 1
    cart.add({ cod: r.codigo, desc: r.descripcion, precio: r.precio, proveedor: r.proveedor }, qty)
    setQtyMap(m => ({ ...m, [r.codigo]: '1' }))
    setFlashCod(r.codigo)
    setTimeout(() => setFlashCod(c => c === r.codigo ? '' : c), 800)
  }

  function limpiarFiltros() {
    setSearch(''); setRubroInput(''); setSubrubroInput(''); setStockF('')
    setSortCriteria([]); setMedidaVals({})
  }

  const totalPages = total ? Math.ceil(total / PAGE_SIZE) : 0
  const pStart = Math.max(0, page - 3)
  const pEnd = Math.min(totalPages, page + 4)

  const productos = (
    <div className="min-w-0 flex-1">
      {/* Filtros */}
      <div className="bg-white border border-gray-200 rounded-lg p-3 space-y-2">
        <div className="relative">
          <Search size={16} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text" value={search} onChange={e => setSearch(e.target.value)} autoFocus
            placeholder="Buscar por código o descripción... (también códigos de rubro, ej: 1035 98 puma)"
            className="w-full border border-gray-300 rounded pl-8 pr-3 py-2 text-sm"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            type="text" value={rubroInput} onChange={e => setRubroInput(e.target.value)} list="rubroOpts"
            placeholder="Rubro (código o nombre)..."
            className={`flex-1 min-w-36 border rounded px-2.5 py-1.5 text-sm ${rubroInput && !activeRubro ? 'border-red-300' : 'border-gray-300'}`}
          />
          <datalist id="rubroOpts">
            {rubros.map(o => <option key={o.cod} value={optLabel(o)} />)}
          </datalist>
          <input
            type="text" value={subrubroInput} onChange={e => setSubrubroInput(e.target.value)} list="subrubroOpts"
            placeholder="Subrubro (código o marca)..."
            className={`flex-1 min-w-36 border rounded px-2.5 py-1.5 text-sm ${subrubroInput && !activeSubrubro ? 'border-red-300' : 'border-gray-300'}`}
          />
          <datalist id="subrubroOpts">
            {subrubros.map(o => <option key={o.cod} value={optLabel(o)} />)}
          </datalist>
          <select value={stockF} onChange={e => setStockF(e.target.value)}
            className="border border-gray-300 rounded px-2 py-1.5 text-sm">
            <option value="">Todo stock</option>
            <option value="pos">Con stock</option>
            <option value="zero">Sin stock</option>
          </select>
          <button onClick={limpiarFiltros} className="text-sm text-gray-600 border border-gray-300 rounded px-3 py-1.5 hover:bg-gray-100">
            Limpiar filtros
          </button>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap text-sm">
          <span className="text-gray-500 text-xs">Ordenar:</span>
          {SORT_FIELDS.map(f => {
            const s = sortCriteria.find(x => x.field === f.field)
            return (
              <button key={f.field} onClick={() => toggleSort(f.field)}
                className={`flex items-center gap-0.5 border rounded px-2 py-1 text-xs font-medium ${
                  s ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-600 border-gray-300 hover:border-gray-500'
                }`}>
                {f.label}
                {s && (s.dir === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
              </button>
            )
          })}
          {sortCriteria.length > 0 && (
            <button onClick={() => setSortCriteria([])} className="text-xs text-gray-500 underline">Limpiar</button>
          )}
        </div>
        {medidaConfig && (
          <div className="bg-blue-50 border border-blue-200 rounded p-2.5">
            <div className="text-xs font-bold text-blue-900 mb-1.5 flex items-center gap-2 flex-wrap">
              {medidaConfig.title}
              <span className="font-normal text-gray-600">Tolerancia:</span>
              <input type="text" value={tolerancia} onChange={e => setTolerancia(e.target.value)}
                className="w-12 border border-blue-300 rounded px-1 py-0.5 text-center text-xs" /> mm
            </div>
            <div className="flex flex-wrap gap-2">
              {medidaConfig.fields.map(f => (
                <label key={f.id} className="flex items-center gap-1 text-xs text-gray-700">
                  {f.label}:
                  <input type="text" value={medidaVals[f.id] ?? ''} placeholder={f.placeholder}
                    onChange={e => setMedidaVals(v => ({ ...v, [f.id]: e.target.value }))}
                    className="w-16 border border-gray-300 rounded px-1.5 py-1" />
                </label>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Info */}
      <div className="text-sm text-gray-600 py-2">
        {loading ? 'Buscando...' : total !== null ? `${total.toLocaleString('es-AR')} productos encontrados` : ''}
      </div>
      {errorMsg && (
        <div className="bg-red-50 border border-red-200 text-red-800 text-sm p-3 rounded mb-2">{errorMsg}</div>
      )}

      {/* Tabla */}
      <div className="bg-white border border-gray-200 rounded-lg overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-gray-500 border-b border-gray-200 bg-gray-50 text-xs">
              <th className="px-2.5 py-2 font-medium">Código</th>
              <th className="px-2.5 py-2 font-medium">Descripción</th>
              <th className="px-2.5 py-2 font-medium text-center">Stk</th>
              <th className="px-2.5 py-2 font-medium text-right">Precio</th>
              <th className="px-2.5 py-2 font-medium">Cant.</th>
              <th className="px-2.5 py-2"></th>
              <th className="px-2.5 py-2"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map(r => (
              <tr key={r.codigo} className={r.stock <= 0 ? 'text-gray-400' : ''}>
                <td className="px-2.5 py-1.5 font-mono text-xs font-semibold whitespace-nowrap">{r.codigo}</td>
                <td className="px-2.5 py-1.5" title={`${r.rubro_cod} ${r.rubro} · ${r.subrubro_cod} ${r.subrubro} · ${r.proveedor}`}>
                  {r.descripcion}
                </td>
                <td className={`px-2.5 py-1.5 text-center font-semibold ${r.stock > 0 ? 'text-green-700' : 'text-red-400'}`}>
                  {r.stock}
                </td>
                <td className="px-2.5 py-1.5 text-right whitespace-nowrap text-gray-900 font-medium">
                  ${r.precio.toLocaleString('es-AR')}
                </td>
                <td className="px-2.5 py-1.5">
                  <input type="number" min={1} value={qtyMap[r.codigo] ?? '1'}
                    onChange={e => setQtyMap(m => ({ ...m, [r.codigo]: e.target.value }))}
                    className="w-14 border border-gray-300 rounded px-1.5 py-1 text-xs" />
                </td>
                <td className="px-1 py-1.5">
                  <button onClick={() => addToCart(r)}
                    className={`flex items-center gap-1 rounded px-2 py-1 text-xs font-semibold whitespace-nowrap ${
                      flashCod === r.codigo ? 'bg-green-600 text-white' : 'bg-gray-900 text-white hover:bg-gray-700'
                    }`}>
                    <Plus size={12} /> {flashCod === r.codigo ? 'Agregado' : 'Agregar'}
                  </button>
                </td>
                <td className="px-1 py-1.5 pr-2.5">
                  <button
                    onClick={() => window.open('https://www.google.com/search?tbm=isch&q=' + encodeURIComponent(r.codigo + ' ' + r.descripcion), '_blank')}
                    className="flex items-center gap-1 border border-gray-300 rounded px-2 py-1 text-xs text-gray-600 hover:bg-gray-100"
                    title="Buscar imágenes">
                    <Image size={12} /> IMG
                  </button>
                </td>
              </tr>
            ))}
            {!loading && rows.length === 0 && !errorMsg && (
              <tr><td colSpan={7} className="text-center text-gray-400 py-8">Sin resultados</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Paginación */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-1 py-3 flex-wrap">
          <button disabled={page === 0} onClick={() => setPage(p => p - 1)}
            className="border border-gray-300 rounded px-2.5 py-1 text-sm disabled:opacity-40 hover:bg-gray-100">◀</button>
          {pStart > 0 && (
            <>
              <button onClick={() => setPage(0)} className="border border-gray-300 rounded px-2.5 py-1 text-sm hover:bg-gray-100">1</button>
              <span className="text-gray-400 text-sm">...</span>
            </>
          )}
          {Array.from({ length: pEnd - pStart }, (_, i) => pStart + i).map(i => (
            <button key={i} onClick={() => setPage(i)}
              className={`border rounded px-2.5 py-1 text-sm ${i === page ? 'bg-gray-900 text-white border-gray-900' : 'border-gray-300 hover:bg-gray-100'}`}>
              {i + 1}
            </button>
          ))}
          {pEnd < totalPages && (
            <>
              <span className="text-gray-400 text-sm">...</span>
              <button onClick={() => setPage(totalPages - 1)} className="border border-gray-300 rounded px-2.5 py-1 text-sm hover:bg-gray-100">
                {totalPages}
              </button>
            </>
          )}
          <button disabled={page >= totalPages - 1} onClick={() => setPage(p => p + 1)}
            className="border border-gray-300 rounded px-2.5 py-1 text-sm disabled:opacity-40 hover:bg-gray-100">▶</button>
        </div>
      )}
    </div>
  )

  const panel = (
    <div className="bg-white border border-gray-200 rounded-lg overflow-hidden flex flex-col h-[calc(100vh-6rem)]">
      <div className="grid grid-cols-2 border-b border-gray-200 shrink-0">
        <button onClick={() => setPanelTab('carrito')}
          className={`flex items-center justify-center gap-1.5 py-2 text-sm font-semibold ${
            panelTab === 'carrito' ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
          }`}>
          <ShoppingCart size={15} /> Carrito
          {cart.count > 0 && (
            <span className="bg-amber-500 text-gray-900 text-[11px] font-bold rounded-full min-w-4.5 h-4.5 px-1 flex items-center justify-center">
              {cart.count}
            </span>
          )}
        </button>
        <button onClick={() => setPanelTab('mov')}
          className={`flex items-center justify-center gap-1.5 py-2 text-sm font-semibold ${
            panelTab === 'mov' ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
          }`}>
          <NotebookPen size={15} /> Movimientos
        </button>
      </div>
      <div className="flex-1 min-h-0">
        {panelTab === 'carrito' ? <PresupuestoPanel /> : <MovimientosPanel />}
      </div>
    </div>
  )

  return (
    <div>
      {/* Tabs mobile */}
      <div className="lg:hidden grid grid-cols-3 gap-1 mb-3">
        {([
          ['productos', 'Productos'],
          ['carrito', cart.count > 0 ? `Carrito (${cart.count})` : 'Carrito'],
          ['mov', 'Movimientos'],
        ] as const).map(([t, label]) => (
          <button key={t} onClick={() => setTab(t)}
            className={`rounded px-2 py-2 text-sm font-semibold ${
              tab === t ? 'bg-gray-900 text-white' : 'bg-white border border-gray-300 text-gray-600'
            }`}>
            {label}
          </button>
        ))}
      </div>

      {/* Mobile: una vista por vez */}
      <div className="lg:hidden">
        {tab === 'productos' && productos}
        {tab === 'carrito' && <div className="bg-white border border-gray-200 rounded-lg overflow-hidden h-[calc(100vh-10rem)]"><PresupuestoPanel /></div>}
        {tab === 'mov' && <div className="bg-white border border-gray-200 rounded-lg overflow-hidden h-[calc(100vh-10rem)]"><MovimientosPanel /></div>}
      </div>

      {/* Desktop: productos + panel lateral */}
      <div className="hidden lg:flex gap-4 items-start">
        {productos}
        <div className="w-[360px] shrink-0 sticky top-6">
          {panel}
        </div>
      </div>
    </div>
  )
}
