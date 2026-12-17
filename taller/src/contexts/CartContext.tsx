import { createContext, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'

export interface CartItem {
  cod: string
  desc: string
  precio: number
  qty: number
  /** precio editado a mano o ítem personalizado: no se le aplica descuento de lista */
  custom?: boolean
  proveedor?: string
}

export type Lista = 'PLI' | 'TM' | 'TE'

export const DESCUENTOS: Record<Lista, number> = { PLI: 0, TM: 0.03, TE: 0.07 }
export const RECARGOS_PAGO: Record<string, number> = { TC3P: 0.11, TC6P: 0.22 }

export const MEDIOS_PAGO = [
  { value: 'EFECTIVO', label: 'EFECTIVO' },
  { value: 'MERCADOPAGO', label: 'MERCADOPAGO' },
  { value: 'FACTURA EN CUENTA', label: 'FACTURA EN CUENTA' },
  { value: 'TARJETA DE DEBITO', label: 'TARJETA DE DEBITO' },
  { value: 'TARJETA DE CREDITO 1P', label: 'TARJETA DE CREDITO 1P' },
  { value: 'TC3P', label: 'TARJETA DE CREDITO 3P (+11%)' },
  { value: 'TC6P', label: 'TARJETA DE CREDITO 6P (+22%)' },
]

/** Precio unitario final de un ítem según lista y medio de pago (misma cuenta que el buscador viejo) */
export function precioUnitario(item: CartItem, lista: Lista, medioPago: string) {
  const desc = DESCUENTOS[lista]
  const recargo = RECARGOS_PAGO[medioPago] ?? 0
  const precioFinal = item.custom ? item.precio : Math.round(item.precio * (1 - desc))
  return Math.round(precioFinal * (1 + recargo))
}

interface CartContextType {
  items: CartItem[]
  count: number
  clientName: string
  lista: Lista
  medioPago: string
  descPie: number
  obs: string
  add: (item: Omit<CartItem, 'qty'>, qty?: number) => void
  addCustom: (desc: string, precio: number, qty: number) => void
  setPrice: (cod: string, precio: number) => void
  setQty: (cod: string, qty: number) => void
  remove: (cod: string) => void
  clear: () => void
  setClientName: (v: string) => void
  setLista: (v: Lista) => void
  setMedioPago: (v: string) => void
  setDescPie: (v: number) => void
  setObs: (v: string) => void
}

const CartContext = createContext<CartContextType>(null!)

const KEY = 'carril_suite_presup'

interface Persisted {
  items: CartItem[]
  clientName: string
  lista: Lista
  medioPago: string
  descPie: number
  obs: string
}

function load(): Persisted {
  const def: Persisted = { items: [], clientName: '', lista: 'PLI', medioPago: 'EFECTIVO', descPie: 0, obs: '' }
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return def
    const p = JSON.parse(raw)
    return {
      items: Array.isArray(p.items) ? p.items : [],
      clientName: typeof p.clientName === 'string' ? p.clientName : '',
      lista: ['PLI', 'TM', 'TE'].includes(p.lista) ? p.lista : 'PLI',
      medioPago: typeof p.medioPago === 'string' ? p.medioPago : 'EFECTIVO',
      descPie: typeof p.descPie === 'number' ? p.descPie : 0,
      obs: typeof p.obs === 'string' ? p.obs : '',
    }
  } catch {
    return def
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Persisted>(load)

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* sin espacio */ }
  }, [state])

  const patch = (p: Partial<Persisted>) => setState(s => ({ ...s, ...p }))

  const add: CartContextType['add'] = (item, qty = 1) => {
    setState(s => {
      const existing = s.items.find(i => i.cod === item.cod)
      if (existing) {
        return { ...s, items: s.items.map(i => i.cod === item.cod ? { ...i, qty: i.qty + qty } : i) }
      }
      return { ...s, items: [...s.items, { ...item, qty }] }
    })
  }

  const addCustom = (desc: string, precio: number, qty: number) => {
    const cod = 'AA-' + Date.now().toString(36).toUpperCase()
    setState(s => ({ ...s, items: [...s.items, { cod, desc, precio, qty, custom: true }] }))
  }

  const setPrice = (cod: string, precio: number) => {
    setState(s => ({ ...s, items: s.items.map(i => i.cod === cod ? { ...i, precio, custom: true } : i) }))
  }

  const setQty = (cod: string, qty: number) => {
    setState(s => ({ ...s, items: s.items.map(i => i.cod === cod ? { ...i, qty: Math.max(1, qty) } : i) }))
  }

  const remove = (cod: string) => {
    setState(s => ({ ...s, items: s.items.filter(i => i.cod !== cod) }))
  }

  const clear = () => setState(s => ({ ...s, items: [], clientName: '', descPie: 0, obs: '' }))

  return (
    <CartContext.Provider value={{
      items: state.items,
      count: state.items.length,
      clientName: state.clientName,
      lista: state.lista,
      medioPago: state.medioPago,
      descPie: state.descPie,
      obs: state.obs,
      add, addCustom, setPrice, setQty, remove, clear,
      setClientName: v => patch({ clientName: v }),
      setLista: v => patch({ lista: v }),
      setMedioPago: v => patch({ medioPago: v }),
      setDescPie: v => patch({ descPie: v }),
      setObs: v => patch({ obs: v }),
    }}>
      {children}
    </CartContext.Provider>
  )
}

export const useCart = () => useContext(CartContext)
