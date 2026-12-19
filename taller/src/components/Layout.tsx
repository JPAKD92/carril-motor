import { useEffect, useState } from 'react'
import { Outlet, Link, Navigate, useLocation } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { MENU, coincide, type NavItem } from '../lib/menu'
import { useAuth } from '../contexts/AuthContext'
import { useCart } from '../contexts/CartContext'
import { AvisoFacturar } from './AvisoFacturar'
import { LogOut, Menu, X, PanelLeftClose, PanelLeftOpen } from 'lucide-react'

const COLLAPSE_KEY = 'carril_sidebar_collapsed'

export function Layout() {
  const { profile, isAdmin, signOut } = useAuth()
  const { count } = useCart()
  const location = useLocation()
  const [open, setOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem(COLLAPSE_KEY) === '1' } catch { return false }
  })

  function toggleCollapsed() {
    setCollapsed(c => {
      try { localStorage.setItem(COLLAPSE_KEY, c ? '0' : '1') } catch { /* sin espacio */ }
      return !c
    })
  }

  const isActive = (item: NavItem) => coincide(item, location.pathname)

  // Secciones ocultas: globales (para todos) y por usuario (no aplica a administradores)
  const [ocultas, setOcultas] = useState<{ g: string[]; u: string[] } | null>(null)
  useEffect(() => {
    if (!profile) return
    const f = async () => {
      const [g, u] = await Promise.all([
        supabase.from('suite_menu_global').select('ocultas').eq('id', 1).maybeSingle(),
        supabase.from('suite_menu_usuario').select('ocultas').eq('user_id', profile.id).maybeSingle(),
      ])
      setOcultas({ g: (g.data?.ocultas ?? []) as string[], u: (u.data?.ocultas ?? []) as string[] })
    }
    f(); window.addEventListener('menu-cambio', f); return () => window.removeEventListener('menu-cambio', f)
  }, [profile])
  const visible = (i: NavItem) => (!i.adminOnly || isAdmin) && (i.fijo || (!ocultas?.g.includes(i.to) && (isAdmin || !ocultas?.u.includes(i.to))))

  const primerNombre = (profile?.name ?? '').trim().split(/\s+/)[0] || 'equipo'
  const inicial = primerNombre.charAt(0).toUpperCase()

  const visibleGroups = MENU
    .map(g => ({ ...g, items: g.items.filter(visible).map(i => i.to === '/buscador' ? { ...i, badge: count } : i) }))
    .filter(g => g.items.length > 0)

  // Si alguien entra por dirección a una sección que tiene oculta, vuelve al inicio
  const actual = MENU.flatMap(g => g.items).filter(i => coincide(i, location.pathname)).sort((a, b) => b.to.length - a.to.length)[0]
  const bloqueada = !!ocultas && !!actual && !visible(actual) && (!actual.adminOnly || isAdmin)

  const nav = (mini: boolean) => (
    <nav className="flex flex-col h-full">
      <div className={`flex items-center h-16 shrink-0 border-b border-white/10 ${mini ? 'justify-center' : 'justify-between px-4'}`}>
        {!mini && (
          <Link to="/inicio" className="flex items-center gap-2 min-w-0" onClick={() => setOpen(false)}>
            <img src="/logo-claro.png" alt="Carril Motor" className="h-7" />
          </Link>
        )}
        <button
          onClick={toggleCollapsed}
          className="hidden md:block text-white/50 hover:text-white shrink-0"
          title={mini ? 'Expandir menú' : 'Colapsar menú'}
        >
          {mini ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
        </button>
      </div>
      <div className="flex-1 overflow-y-auto py-3 sidebar-scroll">
        {visibleGroups.map((g, gi) => (
          <div key={gi} className="mb-2">
            {g.title && !mini && (
              <div className="px-4 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-white/40">
                {g.title}
              </div>
            )}
            {g.title && mini && gi > 0 && <div className="border-t border-white/10 mx-2 my-2" />}
            {g.items.map(item => {
              const Icon = item.icon
              return (
                <Link
                  key={item.to + item.label}
                  to={item.to}
                  onClick={() => setOpen(false)}
                  title={mini ? item.label : undefined}
                  className={`relative flex items-center gap-2.5 mx-2 rounded-lg text-sm font-medium transition-colors ${
                    mini ? 'justify-center px-0 py-2.5' : 'px-2.5 py-2'
                  } ${
                    isActive(item)
                      ? 'bg-white/12 text-white shadow-[inset_3px_0_0_var(--color-carril-orange)]'
                      : 'text-white/70 hover:bg-white/8 hover:text-white'
                  }`}
                >
                  <Icon size={mini ? 18 : 16} className="shrink-0" />
                  {!mini && <span className="flex-1">{item.label}</span>}
                  {item.badge !== undefined && item.badge > 0 && (
                    mini ? (
                      <span className="absolute top-1 right-1.5 bg-carril-orange text-white text-[9px] font-bold rounded-full min-w-3.5 h-3.5 px-0.5 flex items-center justify-center">
                        {item.badge}
                      </span>
                    ) : (
                      <span className="bg-carril-orange text-white text-[11px] font-bold rounded-full min-w-5 h-5 px-1 flex items-center justify-center">
                        {item.badge}
                      </span>
                    )
                  )}
                </Link>
              )
            })}
          </div>
        ))}
      </div>
      <div className={`border-t border-white/10 p-3 flex items-center shrink-0 ${mini ? 'flex-col gap-2' : 'gap-2.5'}`}>
        <div className="w-8 h-8 rounded-full bg-carril-orange text-white grid place-items-center text-sm font-bold shrink-0" title={profile?.name ?? ''}>{inicial}</div>
        {!mini && <div className="flex-1 min-w-0 leading-tight"><div className="text-sm font-semibold text-white truncate">Hola, {primerNombre}</div><div className="text-[11px] text-white/50">{isAdmin ? 'Administrador' : 'Operador'}</div></div>}
        <button
          onClick={signOut}
          className="text-white/50 hover:text-white"
          title={mini ? `Cerrar sesión (${profile?.name ?? ''})` : 'Cerrar sesión'}
        >
          <LogOut size={18} />
        </button>
      </div>
    </nav>
  )

  return (
    <div className={`min-h-screen ${location.pathname.startsWith('/tv') ? 'bg-[#0b1626]' : ''}`}>
      {/* Sidebar desktop */}
      <aside className={`hidden md:block fixed inset-y-0 left-0 bg-gradient-to-b from-carril-blue-dark to-[#0a2040] text-white z-30 transition-[width] duration-150 ${collapsed ? 'w-14' : 'w-56'}`}>
        {nav(collapsed)}
      </aside>

      {/* Topbar mobile */}
      <div className="md:hidden sticky top-0 z-40 bg-carril-blue-dark text-white h-14 flex items-center px-3 gap-3">
        <button onClick={() => setOpen(true)} aria-label="Abrir menú">
          <Menu size={22} />
        </button>
        <img src="/logo-claro.png" alt="Carril Motor" className="h-6" />
      </div>

      {/* Drawer mobile (siempre expandido) */}
      {open && (
        <div className="md:hidden fixed inset-0 z-50">
          <div className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 bg-gradient-to-b from-carril-blue-dark to-[#0a2040] text-white shadow-xl">
            <button onClick={() => setOpen(false)} className="absolute top-5 right-3 text-white/50 hover:text-white" aria-label="Cerrar menú">
              <X size={20} />
            </button>
            {nav(false)}
          </aside>
        </div>
      )}

      <main className={`px-4 py-6 max-w-7xl transition-[margin] duration-150 ${collapsed ? 'md:ml-14' : 'md:ml-56'}`}>
        {bloqueada ? <Navigate to="/inicio" replace /> : <Outlet />}
      </main>

      <AvisoFacturar />
    </div>
  )
}
