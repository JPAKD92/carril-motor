import { BrowserRouter, Routes, Route, Navigate, NavLink, Outlet } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { House, UserRound, CalendarClock, Gift } from 'lucide-react'
import { supabase } from './lib/supabase'
import { AuthProvider, useAuth } from './Auth'
import { Login } from './pages/Login'
import { Catalogo } from './pages/Catalogo'
import { Home } from './pages/Home'
import { Venta } from './pages/Venta'
import { Ficha } from './pages/Ficha'
import { MisAlquileres } from './pages/MisAlquileres'
import { Cuenta } from './pages/Cuenta'
import { Beneficios } from './pages/Beneficios'

function Shell() {
  const { session, cuenta, loading, denied, signOut } = useAuth()
  const [sinLeer, setSinLeer] = useState(0); const [hayBenef, setHayBenef] = useState(false)
  useEffect(() => {
    if (!cuenta) return
    const f = () => supabase.from('pro_mis_avisos').select('id', { count: 'exact', head: true }).is('leida_at', null).then(r => setSinLeer(r.count ?? 0))
    f(); window.addEventListener('avisos', f)
    Promise.all([supabase.from('pro_mi_progreso').select('programa_id', { count: 'exact', head: true }), supabase.from('pro_mis_avisos').select('id', { count: 'exact', head: true })]).then(([p, a]) => setHayBenef((p.count ?? 0) + (a.count ?? 0) > 0))
   ; return () => window.removeEventListener('avisos', f)
  }, [cuenta])
  if (loading) return <div className="h-dvh grid place-items-center text-gray-500">Cargando…</div>
  if (!session) return <Navigate to="/login" replace />
  if (denied || !cuenta) return (
    <div className="h-dvh grid place-items-center p-6 text-center">
      <div className="max-w-xs space-y-4">
        <img src="/logo-claro.png" className="h-12 mx-auto" alt="Carril Motor" />
        <p className="text-gray-700">Esta cuenta no tiene acceso a Carril Motor PRO. Si creés que es un error, escribinos por WhatsApp.</p>
        <button onClick={signOut} className="w-full rounded-xl bg-blue text-white py-3.5 font-semibold">Salir</button>
      </div>
    </div>
  )
  const tab = ({ isActive }: { isActive: boolean }) => `flex-1 flex flex-col items-center justify-center gap-0.5 py-2 text-xs font-medium ${isActive ? 'text-orange' : 'text-gray-500'}`
  return (
    <div className="min-h-dvh flex flex-col">
      <header className="barra border-b pt-safe sticky top-0 z-20">
        <div className="h-14 px-4 flex items-center max-w-2xl mx-auto w-full">
          <img src="/logo-claro.png" className="h-8" alt="Carril Motor" />
          <span className="ml-2 font-display font-bold tracking-wide text-orange text-lg leading-none mt-1">PRO</span>
        </div>
      </header>
      <main className="flex-1 w-full max-w-2xl mx-auto pb-24"><Outlet /></main>
      <nav className="barra fixed bottom-0 inset-x-0 border-t pb-safe z-20">
        <div className="max-w-2xl mx-auto flex">
          <NavLink to="/" end className={tab}><House size={22} />Inicio</NavLink>
          <NavLink to="/alquileres" className={tab}><CalendarClock size={22} />Mis alquileres</NavLink>
          {hayBenef && <NavLink to="/beneficios" className={tab}><span className="relative"><Gift size={22} />{sinLeer > 0 && <span className="absolute -top-1 -right-2 bg-orange text-white rounded-full text-[10px] min-w-4 h-4 px-1 grid place-items-center">{sinLeer}</span>}</span>Beneficios</NavLink>}
          <NavLink to="/cuenta" className={tab}><UserRound size={22} />Mi cuenta</NavLink>
        </div>
      </nav>
    </div>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route element={<Shell />}>
            <Route index element={<Home />} />
            <Route path="alquiler" element={<Catalogo />} />
            <Route path="venta" element={<Venta />} />
            <Route path="herramienta/:id" element={<Ficha />} />
            <Route path="alquileres" element={<MisAlquileres />} />
            <Route path="beneficios" element={<Beneficios />} />
            <Route path="cuenta" element={<Cuenta />} />
          </Route>
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}
