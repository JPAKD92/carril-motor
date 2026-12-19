import {
  Search, ClipboardList, DollarSign, Truck, Wrench, Users, PenLine, LayoutGrid, History, Upload, Sparkles, Image, ListTodo,
  Wallet, Percent, Home, Landmark, CalendarClock, MessageCircle, Package, Settings2, SlidersHorizontal, Tv,
} from 'lucide-react'

export interface NavItem {
  to: string
  label: string
  icon: typeof Search
  adminOnly?: boolean
  /** rutas extra que también marcan este ítem como activo */
  alsoActive?: string[]
  exact?: boolean
  badge?: number
  /** no se puede ocultar (para no quedarse sin entrada) */
  fijo?: boolean
}

/** Menú lateral de la suite. La clave de cada sección para ocultar/mostrar es su ruta (`to`). */
export const MENU: { title: string | null; items: NavItem[] }[] = [
  { title: null, items: [
    { to: '/inicio', label: 'Inicio', icon: Home, fijo: true },
    { to: '/buscador', label: 'Buscador', icon: Search },
    { to: '/oraculo', label: 'Oráculo', icon: Sparkles },
    { to: '/tareas', label: 'Tareas', icon: ListTodo },
    { to: '/logistica', label: 'Logística', icon: Truck },
    { to: '/tv', label: 'TV', icon: Tv },
  ] },
  { title: 'Taller', items: [
    { to: '/', label: 'Órdenes', icon: ClipboardList, exact: true, alsoActive: ['/orders'] },
    { to: '/payments', label: 'Pagos', icon: DollarSign },
    { to: '/muni', label: 'Municipalidad', icon: Landmark },
    { to: '/providers', label: 'Proveedores', icon: Truck },
    { to: '/templates', label: 'Plantillas', icon: Wrench, adminOnly: true },
  ] },
  { title: 'Pedidos', items: [
    { to: '/pedidos', label: 'Anotar', icon: PenLine, exact: true },
    { to: '/pedidos/panel', label: 'Panel', icon: LayoutGrid },
    { to: '/pedidos/historial', label: 'Historial', icon: History },
    { to: '/descuentos', label: 'Descuentos y plazos', icon: Percent },
    { to: '/vencimientos', label: 'Vencimientos', icon: CalendarClock },
    { to: '/asistente-pagos', label: 'Asistente de pagos', icon: MessageCircle },
    { to: '/pedidos/proveedores', label: 'Proveedores', icon: Truck, adminOnly: true },
    { to: '/pedidos/importar', label: 'Importar', icon: Upload, adminOnly: true },
  ] },
  { title: 'Carril PRO', items: [
    { to: '/pro/operaciones', label: 'Alquileres', icon: ClipboardList },
    { to: '/pro/herramientas', label: 'Herramientas', icon: Package, adminOnly: true, alsoActive: ['/pro/importar', '/pro/venta'] },
    { to: '/pro/clientes', label: 'Clientes y beneficios', icon: Users, adminOnly: true, alsoActive: ['/pro/promociones', '/pro/fidelizacion'] },
    { to: '/pro/config', label: 'Ajustes', icon: Settings2, adminOnly: true },
  ] },
  { title: 'Administración', items: [
    { to: '/cashflow', label: 'Flujo de caja', icon: Wallet, adminOnly: true },
    { to: '/users', label: 'Usuarios', icon: Users, adminOnly: true },
    { to: '/sitio', label: 'Sitio web', icon: Image, adminOnly: true },
    { to: '/menu', label: 'Menú y accesos', icon: SlidersHorizontal, adminOnly: true, fijo: true },
  ] },
]

export function coincide(item: NavItem, p: string) {
  if (item.exact) return p === item.to || (item.alsoActive ?? []).some(a => p === a || p.startsWith(a + '/'))
  if (p === item.to || p.startsWith(item.to + '/')) return true
  return (item.alsoActive ?? []).some(a => p === a || p.startsWith(a + '/'))
}
