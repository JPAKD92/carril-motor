// Envía notificaciones a los dispositivos que activaron los avisos.
// Solo la base de datos puede llamarla (con la clave compartida); no se usa desde el navegador.
import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'

Deno.serve(async (req) => {
  if (req.headers.get('x-push-secret') !== Deno.env.get('PUSH_SECRET')) return new Response('no', { status: 401 })
  const b = await req.json().catch(() => ({}))
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  webpush.setVapidDetails('mailto:avisos@carrilmotor.com.ar', Deno.env.get('VAPID_PUBLIC')!, Deno.env.get('VAPID_PRIVATE')!)

  let users: string[] = Array.isArray(b.users) ? b.users : []
  if (b.staff) {
    const { data } = await admin.from('profiles').select('id').in('role', ['admin', 'operator'])
    users = users.concat((data ?? []).map((p: { id: string }) => p.id))
  }
  if (users.length === 0) return Response.json({ enviados: 0 })
  const { data: subs } = await admin.from('pro_push_subs').select('id, endpoint, p256dh, auth').in('user_id', users)
  const payload = JSON.stringify({ title: String(b.title ?? 'Carril Motor PRO'), body: String(b.body ?? ''), url: String(b.url ?? '/') })
  let enviados = 0
  await Promise.all((subs ?? []).map(async (s: { id: string; endpoint: string; p256dh: string; auth: string }) => {
    try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload); enviados++ }
    catch (e) { const c = (e as { statusCode?: number }).statusCode; if (c === 404 || c === 410) await admin.from('pro_push_subs').delete().eq('id', s.id) }
  }))
  return Response.json({ enviados })
})
