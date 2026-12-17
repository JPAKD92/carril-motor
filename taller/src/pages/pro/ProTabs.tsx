import type { ReactNode } from 'react'
import { NavLink } from 'react-router-dom'

const GRUPOS = {
  herramientas: [['/pro/herramientas', 'En alquiler'], ['/pro/venta', 'En venta'], ['/pro/importar', 'Actualizar costos']],
  clientes: [['/pro/clientes', 'Clientes'], ['/pro/promociones', 'Promociones'], ['/pro/fidelizacion', 'Alquilá y equipate']],
} as const

/** Sub-navegación de las secciones de Carril PRO: pocas entradas en el menú, pestañas adentro. */
export function ProTabs({ grupo, children }: { grupo: keyof typeof GRUPOS; children: ReactNode }) {
  return (
    <div>
      <div className="flex gap-1 mb-4 bg-white border border-gray-200 rounded-xl p-1 w-fit max-w-full overflow-x-auto">
        {GRUPOS[grupo].map(([to, label]) => (
          <NavLink key={to} to={to} className={({ isActive }) => `px-3.5 py-1.5 rounded-lg text-sm font-medium whitespace-nowrap ${isActive ? 'bg-carril-blue text-white' : 'text-gray-600 hover:bg-gray-100'}`}>{label}</NavLink>
        ))}
      </div>
      {children}
    </div>
  )
}
