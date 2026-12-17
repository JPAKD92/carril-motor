import { useEffect, useState } from 'react'
import { Printer, Trash2, X } from 'lucide-react'

function esc(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

interface Movimiento {
  tipo: 'PAGO' | 'COBRANZA' | 'OTRO'
  desc: string
  importe: number
  fecha: string
}

const KEY = 'carril_suite_mov'

function load(): Movimiento[] {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return []
    const p = JSON.parse(raw)
    return Array.isArray(p) ? p : []
  } catch {
    return []
  }
}

function fmtFecha() {
  const now = new Date()
  return String(now.getDate()).padStart(2, '0') + String(now.getMonth() + 1).padStart(2, '0') + String(now.getFullYear()).slice(-2)
}

const TIPO_COLORS: Record<Movimiento['tipo'], string> = {
  PAGO: 'bg-red-100 text-red-700',
  COBRANZA: 'bg-green-100 text-green-700',
  OTRO: 'bg-gray-200 text-gray-700',
}

export function MovimientosPanel() {
  const [movs, setMovs] = useState<Movimiento[]>(load)
  const [tipo, setTipo] = useState<Movimiento['tipo']>('PAGO')
  const [desc, setDesc] = useState('')
  const [importe, setImporte] = useState('')

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(movs)) } catch { /* sin espacio */ }
  }, [movs])

  // Imprime en una ventana nueva con el documento completo
  function imprimir() {
    if (movs.length === 0) return
    const filas = movs.map(m => `
      <tr>
        <td class="nw">${esc(m.fecha)}</td>
        <td>${esc(m.tipo)}</td>
        <td>${esc(m.desc)}</td>
        <td class="r">${m.importe ? '$' + m.importe.toLocaleString('es-AR') : '-'}</td>
      </tr>`).join('')
    const html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8">
      <title>Movimientos ${fmtFecha()}</title>
      <style>
        @page { margin: 16mm; }
        body { font-family: Arial, sans-serif; color: #1a1a2e; font-size: 13px; margin: 0; }
        h1 { font-size: 18px; border-bottom: 2px solid #1a1a2e; padding-bottom: 8px; margin: 0 0 14px; }
        table { width: 100%; border-collapse: collapse; }
        th { text-align: left; background: #f3f4f6; border-bottom: 2px solid #ddd; padding: 5px 8px; font-size: 11px; color: #555; }
        td { padding: 5px 8px; border-bottom: 1px solid #eee; }
        .r { text-align: right; white-space: nowrap; }
        .nw { white-space: nowrap; }
      </style></head><body>
        <h1>Carril Motor — Movimientos — ${new Date().toLocaleDateString('es-AR')}</h1>
        <table>
          <thead><tr><th>Fecha</th><th>Tipo</th><th>Detalle</th><th class="r">Importe</th></tr></thead>
          <tbody>${filas}</tbody>
        </table>
      </body></html>`
    const win = window.open('', '_blank')
    if (!win) { alert('El navegador bloqueó la ventana de impresión. Permití las ventanas emergentes para este sitio.'); return }
    win.document.write(html)
    win.document.close()
    win.onload = () => win.print()
  }

  function agregar() {
    const d = desc.trim()
    if (!d) { alert('Completá la descripción'); return }
    const now = new Date()
    const fecha = String(now.getDate()).padStart(2, '0') + '/' + String(now.getMonth() + 1).padStart(2, '0') + '/' + now.getFullYear() +
      ' ' + String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0')
    setMovs(m => [...m, { tipo, desc: d, importe: parseFloat(importe) || 0, fecha }])
    setDesc(''); setImporte('')
  }

  return (
    <div className="flex flex-col h-full bg-white">
      <div className="p-3 border-b border-gray-200 space-y-1.5">
        <div className="text-sm font-bold text-gray-900">Registro de movimientos</div>
        <div className="flex gap-1">
          <select value={tipo} onChange={e => setTipo(e.target.value as Movimiento['tipo'])}
            className="border border-gray-300 rounded px-1.5 py-1 text-xs">
            <option value="PAGO">PAGO</option>
            <option value="COBRANZA">COBRANZA</option>
            <option value="OTRO">OTRO</option>
          </select>
          <input type="text" value={desc} onChange={e => setDesc(e.target.value)} placeholder="Detalle..."
            onKeyDown={e => { if (e.key === 'Enter') agregar() }}
            className="flex-1 min-w-0 border border-gray-300 rounded px-2 py-1 text-xs" />
          <input type="number" value={importe} onChange={e => setImporte(e.target.value)} placeholder="$"
            onKeyDown={e => { if (e.key === 'Enter') agregar() }}
            className="w-18 border border-gray-300 rounded px-1.5 py-1 text-xs" />
          <button onClick={agregar} className="bg-blue-600 text-white rounded px-2.5 py-1 text-xs font-semibold hover:bg-blue-700">
            Registrar
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-gray-100">
        {movs.length === 0 && (
          <div className="text-center text-gray-400 text-sm py-10">Sin movimientos registrados</div>
        )}
        {movs.map((m, i) => (
          <div key={i} className="p-2.5 flex items-center gap-2 text-xs">
            <span className="text-gray-500 whitespace-nowrap">{m.fecha}</span>
            <span className={`px-1.5 py-0.5 rounded font-semibold ${TIPO_COLORS[m.tipo]}`}>{m.tipo}</span>
            <span className="flex-1 text-gray-800">{m.desc}</span>
            <span className="font-semibold text-gray-900 whitespace-nowrap">
              {m.importe ? '$' + m.importe.toLocaleString('es-AR') : '-'}
            </span>
            <button onClick={() => setMovs(list => list.filter((_, j) => j !== i))}
              className="text-gray-400 hover:text-red-600" title="Quitar">
              <X size={14} />
            </button>
          </div>
        ))}
      </div>

      <div className="border-t-2 border-gray-200 bg-gray-50 p-3 grid grid-cols-2 gap-1.5">
        <button onClick={imprimir} disabled={movs.length === 0}
          className="flex items-center justify-center gap-1.5 bg-blue-600 text-white rounded px-2 py-2 text-sm font-semibold hover:bg-blue-700 disabled:opacity-50">
          <Printer size={15} /> Imprimir
        </button>
        <button onClick={() => { if (confirm('¿Limpiar todos los movimientos?')) setMovs([]) }}
          className="flex items-center justify-center gap-1.5 bg-red-600 text-white rounded px-2 py-2 text-sm font-semibold hover:bg-red-700">
          <Trash2 size={15} /> Limpiar
        </button>
      </div>
    </div>
  )
}
