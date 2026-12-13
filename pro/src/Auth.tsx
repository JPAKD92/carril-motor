import { createContext, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'

export interface Cuenta { user_id: string; nombre: string; rol: string; taller_id: string; taller: string; telefono: string | null; whatsapp: string | null; email: string | null; domicilio: string | null; localidad: string | null; categoria: string | null }
interface Ctx { session: Session | null; cuenta: Cuenta | null; loading: boolean; denied: boolean; signIn: (e: string, p: string) => Promise<string | null>; signOut: () => Promise<void> }
const C = createContext<Ctx>(null!)
export const useAuth = () => useContext(C)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [cuenta, setCuenta] = useState<Cuenta | null>(null)
  const [loading, setLoading] = useState(true)
  const [denied, setDenied] = useState(false)

  async function cargar(s: Session | null) {
    setSession(s)
    if (!s) { setCuenta(null); setDenied(false); setLoading(false); return }
    const { data } = await supabase.from('pro_mi_cuenta').select('*').maybeSingle()
    setCuenta((data as Cuenta) ?? null); setDenied(!data); setLoading(false)
  }
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => cargar(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => { setTimeout(() => cargar(s), 0) })
    return () => sub.subscription.unsubscribe()
  }, [])

  return <C.Provider value={{
    session, cuenta, loading, denied,
    signIn: async (email, password) => { const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password }); return error ? 'Mail o contraseña incorrectos' : null },
    signOut: async () => { await supabase.auth.signOut() },
  }}>{children}</C.Provider>
}
