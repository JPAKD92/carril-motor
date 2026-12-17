import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useCart, DESCUENTOS, RECARGOS_PAGO, MEDIOS_PAGO, precioUnitario } from '../contexts/CartContext'
import type { Lista } from '../contexts/CartContext'
import { Printer, Trash2, X, ClipboardList, Plus, ChevronDown, ChevronRight, Settings2 } from 'lucide-react'

function fmtFecha() {
  const now = new Date()
  const dd = String(now.getDate()).padStart(2, '0')
  const mm = String(now.getMonth() + 1).padStart(2, '0')
  const aa = String(now.getFullYear()).slice(-2)
  return dd + mm + aa
}

export function PresupuestoPanel() {
  const cart = useCart()
  const navigate = useNavigate()
  const [customDesc, setCustomDesc] = useState('')
  const [customPrecio, setCustomPrecio] = useState('')
  const [customQty, setCustomQty] = useState('1')
  // secciones colapsables para dar aire al listado de ítems
  const [showOpciones, setShowOpciones] = useState(false)
  const [showCustom, setShowCustom] = useState(false)
  const [showObs, setShowObs] = useState(false)

  const recargo = RECARGOS_PAGO[cart.medioPago] ?? 0
  const mpLabel = MEDIOS_PAGO.find(m => m.value === cart.medioPago)?.label ?? cart.medioPago

  const lineas = cart.items.map(item => {
    const pu = precioUnitario(item, cart.lista, cart.medioPago)
    return { item, pu, subtotal: pu * item.qty }
  })
  const total = lineas.reduce((a, l) => a + l.subtotal, 0)
  const descPie = cart.descPie > 0 && cart.descPie <= 100 ? cart.descPie : 0
  const totalFinal = descPie ? Math.round(total * (1 - descPie / 100)) : total

  function esc(s: string) {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  }

  // Imprime en una ventana nueva con el documento completo (evita que el panel lo recorte)
  function imprimir() {
    if (cart.items.length === 0) return
    const fecha = new Date().toLocaleDateString('es-AR')
    const cliente = cart.clientName.trim()
    const filas = lineas.map(({ item, pu, subtotal }) => `
      <tr>
        <td class="mono">${item.custom ? '' : esc(item.cod)}</td>
        <td>${esc(item.desc)}</td>
        <td class="r">${item.qty}</td>
        <td class="r">$${pu.toLocaleString('es-AR')}</td>
        <td class="r">$${subtotal.toLocaleString('es-AR')}</td>
      </tr>`).join('')
    const html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8">
      <base href="${window.location.origin}/">
      <title>${fmtFecha()} ${esc(cliente) || 'Presupuesto'}</title>
      <style>
        @page { margin: 16mm; }
        * { box-sizing: border-box; }
        body { font-family: Arial, sans-serif; color: #1a1a2e; font-size: 13px; margin: 0; }
        .head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #1a1a2e; padding-bottom: 10px; margin-bottom: 14px; }
        .head img { height: 46px; }
        .title { font-size: 20px; font-weight: bold; }
        .muted { color: #666; font-size: 12px; }
        table { width: 100%; border-collapse: collapse; margin-top: 6px; }
        th { text-align: left; background: #f3f4f6; border-bottom: 2px solid #ddd; padding: 5px 8px; font-size: 11px; color: #555; }
        td { padding: 5px 8px; border-bottom: 1px solid #eee; vertical-align: top; }
        .r { text-align: right; white-space: nowrap; }
        .mono { font-family: monospace; font-size: 11px; color: #555; white-space: nowrap; }
        .total { text-align: right; font-size: 18px; font-weight: bold; margin-top: 10px; }
        .obs { margin-top: 14px; white-space: pre-wrap; font-size: 12px; }
      </style></head><body>
        <div class="head">
          <img src="/logo.png" alt="Carril Motor" onerror="this.style.display='none'">
          <div style="text-align:right">
            <div class="title">Presupuesto</div>
            <div class="muted">${fecha}${cliente ? ' — ' + esc(cliente) : ''}</div>
          </div>
        </div>
        <table>
          <thead><tr><th>Código</th><th>Descripción</th><th class="r">Cant.</th><th class="r">P. unit.</th><th class="r">Subtotal</th></tr></thead>
          <tbody>${filas}</tbody>
        </table>
        <div class="muted" style="margin-top:10px">Forma de pago: ${esc(mpLabel)}</div>
        ${descPie > 0 ? `<div class="r muted">Subtotal: $${total.toLocaleString('es-AR')} — Dto: ${descPie}%</div>` : ''}
        <div class="total">TOTAL: $ ${totalFinal.toLocaleString('es-AR')}${recargo > 0 ? ` (rec. ${Math.round(recargo * 100)}%)` : ''}</div>
        ${cart.obs.trim() ? `<div class="obs"><b>Observaciones:</b> ${esc(cart.obs.trim())}</div>` : ''}
      </body></html>`
    const win = window.open('', '_blank')
    if (!win) { alert('El navegador bloqueó la ventana de impresión. Permití las ventanas emergentes para este sitio.'); return }
    win.document.write(html)
    win.document.close()
    win.onload = () => win.print()
  }

  function addCustom() {
    const d = customDesc.trim()
    const p = parseFloat(customPrecio)
    const q = parseInt(customQty) || 1
    if (!d || isNaN(p)) { alert('Completá descripción y precio'); return }
    cart.addCustom(d, p, q)
    setCustomDesc(''); setCustomPrecio(''); setCustomQty('1')
  }

  function crearOrden() {
    navigate('/orders/new', {
      state: {
        cartItems: cart.items.map(i => ({
          cod: i.cod, desc: i.desc, qty: i.qty,
          precio: precioUnitario(i, cart.lista, cart.medioPago),
          custom: !!i.custom,
        })),
        clientName: cart.clientName,
      },
    })
  }

  return (
    <div className="flex flex-col h-full bg-white">
      <div className="border-b border-gray-200 shrink-0">
        <input
          type="text" value={cart.clientName} onChange={e => cart.setClientName(e.target.value)}
          placeholder="Nombre del cliente..."
          className="w-full border-b border-gray-100 px-3 py-2 text-sm focus:outline-none"
        />
        <button onClick={() => setShowOpciones(v => !v)}
          className="w-full flex items-center gap-1.5 px-3 py-1.5 text-xs text-gray-600 hover:bg-gray-50">
          <Settings2 size={13} className="text-gray-400 shrink-0" />
          <span className="font-medium">Lista {cart.lista}</span>
          <span className="text-gray-400 truncate">· {mpLabel}{descPie > 0 ? ` · dto ${descPie}%` : ''}</span>
          {showOpciones ? <ChevronDown size={13} className="ml-auto shrink-0 text-gray-400" /> : <ChevronRight size={13} className="ml-auto shrink-0 text-gray-400" />}
        </button>
        {showOpciones && (
          <div className="px-3 pb-2.5 space-y-2">
            <div className="grid grid-cols-3 gap-1">
              {(['PLI', 'TM', 'TE'] as Lista[]).map(l => (
                <button key={l} onClick={() => cart.setLista(l)}
                  className={`rounded px-1 py-1.5 text-xs font-semibold border ${
                    cart.lista === l ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-700 border-gray-300 hover:border-gray-500'
                  }`}>
                  Lista {l}
                  <span className="block font-normal text-[10px] opacity-75">
                    {DESCUENTOS[l] > 0 ? `${Math.round(DESCUENTOS[l] * 100)}% dto` : 'Sin dto'}
                  </span>
                </button>
              ))}
            </div>
            <select value={cart.medioPago} onChange={e => cart.setMedioPago(e.target.value)}
              className="w-full border border-gray-300 rounded px-2 py-1.5 text-sm">
              {MEDIOS_PAGO.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
            </select>
            <div className="flex items-center gap-1.5 text-xs text-gray-600">
              <label>Dto. al pie:</label>
              <input type="number" min={0} max={100} value={cart.descPie}
                onChange={e => cart.setDescPie(parseFloat(e.target.value) || 0)}
                className="w-16 border border-gray-300 rounded px-1.5 py-1 text-center" />
              <span>%</span>
            </div>
          </div>
        )}
      </div>

      <div className="border-b border-orange-200 shrink-0">
        <button onClick={() => setShowCustom(v => !v)}
          className="w-full flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-orange-800 bg-orange-50 hover:bg-orange-100">
          <Plus size={13} className="shrink-0" /> Ítem personalizado (trabajo a medida)
          {showCustom ? <ChevronDown size={13} className="ml-auto" /> : <ChevronRight size={13} className="ml-auto" />}
        </button>
        {showCustom && (
          <div className="p-2.5 bg-orange-50 flex gap-1">
            <input type="text" value={customDesc} onChange={e => setCustomDesc(e.target.value)} placeholder="Descripción..."
              className="flex-1 min-w-0 border border-gray-300 rounded px-2 py-1 text-xs" />
            <input type="number" value={customPrecio} onChange={e => setCustomPrecio(e.target.value)} placeholder="Precio"
              className="w-16 border border-gray-300 rounded px-1.5 py-1 text-xs" />
            <input type="number" value={customQty} onChange={e => setCustomQty(e.target.value)} min={1}
              className="w-11 border border-gray-300 rounded px-1.5 py-1 text-xs" />
            <button onClick={addCustom} className="bg-orange-600 text-white rounded px-2 py-1 hover:bg-orange-700" title="Agregar">
              <Plus size={14} />
            </button>
          </div>
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-gray-100">
        {lineas.length === 0 && (
          <div className="text-center text-gray-400 text-sm py-10">Sin ítems en el presupuesto</div>
        )}
        {lineas.map(({ item, pu, subtotal }) => (
          <div key={item.cod} className="px-3 py-2 hover:bg-gray-50">
            <div className="flex items-start justify-between gap-2">
              <div className="text-xs text-gray-800 leading-snug flex-1" title={item.desc}>{item.desc}</div>
              <button onClick={() => cart.remove(item.cod)} className="text-gray-300 hover:text-red-600 shrink-0 mt-0.5" title="Quitar">
                <X size={14} />
              </button>
            </div>
            <div className="flex items-center justify-between gap-2 mt-1 text-xs">
              <span className="flex items-center gap-1 text-gray-500">
                {!item.custom && <span className="font-mono text-[11px] text-gray-400 mr-0.5">{item.cod}</span>}
                <input type="number" min={1} value={item.qty}
                  onChange={e => cart.setQty(item.cod, parseInt(e.target.value) || 1)}
                  className="w-10 border border-gray-300 rounded px-1 py-0.5 text-right" />
                <span className="text-gray-400">× $</span>
                <input type="number" value={pu}
                  onChange={e => { const v = parseFloat(e.target.value); if (!isNaN(v)) cart.setPrice(item.cod, v) }}
                  className="w-16 border border-gray-300 rounded px-1 py-0.5 text-right" />
              </span>
              <span className="font-semibold text-gray-900 shrink-0">${subtotal.toLocaleString('es-AR')}</span>
            </div>
          </div>
        ))}
      </div>

      <div className="border-t-2 border-gray-200 bg-gray-50 p-2.5 space-y-1.5 shrink-0">
        <div className="flex items-end justify-between gap-2">
          <span className="text-xs text-gray-500">{cart.items.length} ítems · Lista {cart.lista}</span>
          <div className="text-right">
            {descPie > 0 && <div className="text-[11px] text-gray-500">Subtotal ${total.toLocaleString('es-AR')} − {descPie}%</div>}
            <div className="text-xl font-bold text-gray-900 leading-none">
              $ {totalFinal.toLocaleString('es-AR')}{recargo > 0 && <span className="text-xs font-normal text-gray-500"> (rec. {Math.round(recargo * 100)}%)</span>}
            </div>
          </div>
        </div>

        <button onClick={() => setShowObs(v => !v)}
          className="w-full flex items-center gap-1.5 text-xs text-gray-500 hover:text-gray-800">
          {showObs ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          Observaciones{!showObs && cart.obs.trim() ? `: ${cart.obs.trim().slice(0, 22)}${cart.obs.trim().length > 22 ? '…' : ''}` : ''}
        </button>
        {showObs && (
          <textarea value={cart.obs} onChange={e => cart.setObs(e.target.value)} placeholder="Observaciones..."
            className="w-full border border-gray-300 rounded px-2 py-1.5 text-xs resize-y min-h-10" />
        )}

        <div className="grid grid-cols-2 gap-1.5">
          <button onClick={imprimir} disabled={cart.items.length === 0}
            className="flex items-center justify-center gap-1.5 bg-blue-600 text-white rounded px-2 py-2 text-sm font-semibold hover:bg-blue-700 disabled:opacity-50">
            <Printer size={15} /> Imprimir
          </button>
          <button onClick={() => { if (confirm('¿Limpiar el presupuesto?')) cart.clear() }}
            className="flex items-center justify-center gap-1.5 bg-red-600 text-white rounded px-2 py-2 text-sm font-semibold hover:bg-red-700">
            <Trash2 size={15} /> Limpiar
          </button>
        </div>
        <button onClick={crearOrden} disabled={cart.items.length === 0}
          className="w-full flex items-center justify-center gap-1.5 bg-gray-900 text-white rounded px-2 py-2 text-sm font-semibold hover:bg-gray-800 disabled:opacity-50">
          <ClipboardList size={15} /> Crear orden de trabajo
        </button>
      </div>
    </div>
  )
}
