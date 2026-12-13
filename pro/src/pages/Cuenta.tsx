import { useAuth } from '../Auth'

export function Cuenta() {
  const { cuenta, signOut } = useAuth()
  if (!cuenta) return null
  const row = (k: string, v: string | null) => v ? <div className="flex justify-between gap-4 py-3"><dt className="text-gray-500 text-sm">{k}</dt><dd className="text-right text-sm font-medium">{v}</dd></div> : null
  return (
    <div className="p-4 space-y-5">
      <h1 className="font-display text-3xl font-bold text-blue">Mi cuenta</h1>
      <dl className="bg-white rounded-2xl border border-gray-200 divide-y divide-gray-100 px-4">
        {row('Nombre', cuenta.nombre)}{row('Taller', cuenta.taller)}{row('Categoría', cuenta.categoria)}
        {row('Email', cuenta.email)}{row('WhatsApp', cuenta.whatsapp || cuenta.telefono)}{row('Localidad', cuenta.localidad)}
      </dl>
      <button onClick={signOut} className="w-full rounded-xl border border-gray-300 bg-white py-3.5 font-semibold text-gray-700 active:bg-gray-50">Cerrar sesión</button>
    </div>
  )
}
