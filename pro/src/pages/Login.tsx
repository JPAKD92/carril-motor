import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../Auth'

export function Login() {
  const { session, signIn } = useAuth()
  const [email, setEmail] = useState(''); const [pass, setPass] = useState('')
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  if (session) return <Navigate to="/" replace />
  async function go(e: React.FormEvent) { e.preventDefault(); setBusy(true); setErr(''); const r = await signIn(email, pass); setBusy(false); if (r) setErr(r) }
  const f = 'w-full rounded-xl border border-gray-300 bg-white px-4 py-3.5 text-base outline-none focus:border-blue focus:ring-2 focus:ring-blue/20'
  return (
    <div className="min-h-dvh flex flex-col justify-center px-6 pt-safe pb-safe max-w-sm mx-auto">
      <img src="/logo-claro.png" className="h-16 mx-auto mb-3" alt="Carril Motor" />
      <h1 className="text-center font-display font-bold text-3xl text-blue mb-1">Carril Motor <span className="text-orange">PRO</span></h1>
      <p className="text-center text-gray-500 mb-8">Una extensión de tu taller</p>
      <form onSubmit={go} className="space-y-3">
        <input className={f} type="email" inputMode="email" autoComplete="username" placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} />
        <input className={f} type="password" autoComplete="current-password" placeholder="Contraseña" value={pass} onChange={e => setPass(e.target.value)} />
        {err && <p className="text-sm text-red-600">{err}</p>}
        <button disabled={busy || !email || !pass} className="w-full rounded-xl bg-orange text-white py-4 text-base font-semibold active:bg-orange-dark disabled:opacity-50">{busy ? 'Entrando…' : 'Ingresar'}</button>
      </form>
      <p className="text-center text-sm text-gray-500 mt-8">¿Todavía no tenés acceso? Escribinos por WhatsApp y te damos de alta.</p>
    </div>
  )
}
