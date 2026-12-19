import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from './contexts/AuthContext'
import { CartProvider } from './contexts/CartContext'
import { Login } from './pages/Login'
import { Dashboard } from './pages/Dashboard'
import { OrderForm } from './pages/OrderForm'
import { Templates } from './pages/Templates'
import { TemplateForm } from './pages/TemplateForm'
import { Users } from './pages/Users'
import { Providers } from './pages/Providers'
import { Payments } from './pages/Payments'
import { BuscadorCatalogo } from './pages/BuscadorCatalogo'
import { Oraculo } from './pages/Oraculo'
import { SitioWeb } from './pages/SitioWeb'
import { Tareas } from './pages/Tareas'
import { Cashflow } from './pages/Cashflow'
import { Descuentos } from './pages/Descuentos'
import { Logistica } from './pages/Logistica'
import { TV } from './pages/TV'
import { Inicio } from './pages/Inicio'
import { MuniFacturacion } from './pages/MuniFacturacion'
import { Vencimientos } from './pages/Vencimientos'
import { AsistentePagos } from './pages/AsistentePagos'
import { Buscador as PedidosAnotar } from './pages/pedidos/Buscador'
import { Panel as PedidosPanel } from './pages/pedidos/Panel'
import { Historial as PedidosHistorial } from './pages/pedidos/Historial'
import { Proveedores as PedidosProveedores } from './pages/pedidos/Proveedores'
import { Importar as PedidosImportar } from './pages/pedidos/Importar'
import { ProCatalogo } from './pages/pro/ProCatalogo'
import { ProClientes } from './pages/pro/ProClientes'
import { ProConfig } from './pages/pro/ProConfig'
import { ProOperaciones } from './pages/pro/ProOperaciones'
import { ProUnidad } from './pages/pro/ProUnidad'
import { ProPromociones } from './pages/pro/ProPromociones'
import { ProFidelizacion } from './pages/pro/ProFidelizacion'
import { ProImportar } from './pages/pro/ProImportar'
import { ProVenta } from './pages/pro/ProVenta'
import { MenuAccesos } from './pages/MenuAccesos'
import { ProTabs } from './pages/pro/ProTabs'
import { Layout } from './components/Layout'
import type { ReactNode } from 'react'

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { session, loading } = useAuth()
  if (loading) return <div className="flex items-center justify-center h-screen text-gray-500">Cargando...</div>
  if (!session) return <Navigate to="/login" />
  return <>{children}</>
}

function AdminRoute({ children }: { children: ReactNode }) {
  const { session, profile, isAdmin, loading } = useAuth()
  if (loading || (session && !profile)) return null
  if (!isAdmin) return <Navigate to="/" />
  return <>{children}</>
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <CartProvider>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/" element={<ProtectedRoute><Layout /></ProtectedRoute>}>
              <Route index element={<Dashboard />} />
              <Route path="orders/new" element={<OrderForm />} />
              <Route path="orders/:id" element={<OrderForm />} />
              <Route path="templates" element={<AdminRoute><Templates /></AdminRoute>} />
              <Route path="templates/new" element={<AdminRoute><TemplateForm /></AdminRoute>} />
              <Route path="templates/:id" element={<AdminRoute><TemplateForm /></AdminRoute>} />
              <Route path="providers" element={<Providers />} />
              <Route path="payments" element={<Payments />} />
              <Route path="menu" element={<AdminRoute><MenuAccesos /></AdminRoute>} />
              <Route path="users" element={<AdminRoute><Users /></AdminRoute>} />
              <Route path="sitio" element={<AdminRoute><SitioWeb /></AdminRoute>} />
              <Route path="tareas" element={<Tareas />} />
              <Route path="logistica" element={<Logistica />} />
              <Route path="tv" element={<TV />} />
              <Route path="inicio" element={<Inicio />} />
              <Route path="muni" element={<MuniFacturacion />} />
              <Route path="vencimientos" element={<Vencimientos />} />
              <Route path="asistente-pagos" element={<AsistentePagos />} />
              <Route path="pro/operaciones" element={<ProOperaciones />} />
              <Route path="pro/u/:token" element={<ProUnidad />} />
              <Route path="pro/promociones" element={<AdminRoute><ProTabs grupo="clientes"><ProPromociones /></ProTabs></AdminRoute>} />
              <Route path="pro/fidelizacion" element={<AdminRoute><ProTabs grupo="clientes"><ProFidelizacion /></ProTabs></AdminRoute>} />
              <Route path="pro/venta" element={<AdminRoute><ProTabs grupo="herramientas"><ProVenta /></ProTabs></AdminRoute>} />
              <Route path="pro/importar" element={<AdminRoute><ProTabs grupo="herramientas"><ProImportar /></ProTabs></AdminRoute>} />
              <Route path="pro/herramientas" element={<AdminRoute><ProTabs grupo="herramientas"><ProCatalogo /></ProTabs></AdminRoute>} />
              <Route path="pro/clientes" element={<AdminRoute><ProTabs grupo="clientes"><ProClientes /></ProTabs></AdminRoute>} />
              <Route path="pro/config" element={<AdminRoute><ProConfig /></AdminRoute>} />
              <Route path="cashflow" element={<AdminRoute><Cashflow /></AdminRoute>} />
              <Route path="descuentos" element={<Descuentos />} />
              <Route path="buscador" element={<BuscadorCatalogo />} />
              <Route path="oraculo" element={<Oraculo />} />
              <Route path="pedidos" element={<PedidosAnotar />} />
              <Route path="pedidos/panel" element={<PedidosPanel />} />
              <Route path="pedidos/historial" element={<PedidosHistorial />} />
              <Route path="pedidos/proveedores" element={<AdminRoute><PedidosProveedores /></AdminRoute>} />
              <Route path="pedidos/importar" element={<AdminRoute><PedidosImportar /></AdminRoute>} />
            </Route>
          </Routes>
        </CartProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}
