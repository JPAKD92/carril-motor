// Alta de cliente PRO: solo admins. Crea (o reutiliza) taller + usuario de auth + pro_cuentas.
// NO crea fila en profiles: el cliente nunca es "personal" de la suite.
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' }
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const url = Deno.env.get('SUPABASE_URL')!
  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } })
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

  const { data: { user } } = await caller.auth.getUser()
  if (!user) return json({ error: 'No autenticado' }, 401)
  const { data: prof } = await admin.from('profiles').select('role').eq('id', user.id).maybeSingle()
  if (prof?.role !== 'admin') return json({ error: 'Solo administradores' }, 403)

  const b = await req.json().catch(() => ({}))
  const email = String(b.email ?? '').trim().toLowerCase()
  const password = String(b.password ?? '')
  const nombre = String(b.nombre ?? '').trim()
  if (!email || password.length < 6 || !nombre) return json({ error: 'Faltan email, nombre o contraseña (mín. 6)' }, 400)

  let tallerId: string | undefined = b.taller_id
  let tallerCreado = false
  if (!tallerId) {
    const t = b.taller ?? {}
    if (!t.nombre) return json({ error: 'Falta el nombre del taller' }, 400)
    const { data, error } = await admin.from('pro_talleres').insert({
      nombre: t.nombre, telefono: t.telefono ?? null, whatsapp: t.whatsapp ?? null, email,
      localidad: t.localidad ?? null, categoria_id: b.categoria_id ?? null,
    }).select('id').single()
    if (error) return json({ error: error.message }, 400)
    tallerId = data.id; tallerCreado = true
  }

  const { data: created, error: e1 } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (e1 || !created.user) {
    if (tallerCreado) await admin.from('pro_talleres').delete().eq('id', tallerId)
    return json({ error: e1?.message ?? 'No se pudo crear el usuario' }, 400)
  }
  const { error: e2 } = await admin.from('pro_cuentas').insert({
    user_id: created.user.id, taller_id: tallerId, nombre, rol: b.rol === 'empleado' ? 'empleado' : 'titular',
  })
  if (e2) {
    await admin.auth.admin.deleteUser(created.user.id)
    if (tallerCreado) await admin.from('pro_talleres').delete().eq('id', tallerId)
    return json({ error: e2.message }, 400)
  }
  return json({ ok: true, user_id: created.user.id, taller_id: tallerId })
})
