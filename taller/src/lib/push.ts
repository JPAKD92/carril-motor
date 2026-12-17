import { supabase } from './supabase'

// Clave pública de notificaciones (es pública: identifica al emisor, no da acceso a nada)
const VAPID = 'BJBUgCsziffU4q1_BnzSZwsUSOMEorIaE5_7vwIqJBPpRZ4fNnUhmEdem3fY9WMzFFZn2CXF9yphBBxpFK2-Qcc'
const b64 = (s: string) => Uint8Array.from(atob((s + '='.repeat((4 - s.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))

/** ¿Este teléfono puede recibir avisos? (en iPhone, solo con la app instalada en la pantalla de inicio) */
export const pushDisponible = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

/** 'activos' | 'pendiente' (se puede pedir) | 'bloqueado' (el usuario dijo que no) | 'no' (no se puede en este equipo) */
export async function estadoAvisos(): Promise<'activos' | 'pendiente' | 'bloqueado' | 'no'> {
  if (!pushDisponible()) return 'no'
  if (Notification.permission === 'denied') return 'bloqueado'
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = await reg?.pushManager.getSubscription()
  return sub && Notification.permission === 'granted' ? 'activos' : 'pendiente'
}

export async function activarAvisos(sw = '/sw.js'): Promise<'activos' | 'bloqueado' | 'error'> {
  try {
    if ((await Notification.requestPermission()) !== 'granted') return 'bloqueado'
    const reg = (await navigator.serviceWorker.getRegistration()) ?? await navigator.serviceWorker.register(sw)
    await navigator.serviceWorker.ready
    const sub = (await reg.pushManager.getSubscription()) ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(VAPID) })
    const j = sub.toJSON(); const { data: { user } } = await supabase.auth.getUser()
    if (!user || !j.endpoint || !j.keys) return 'error'
    const { error } = await supabase.from('pro_push_subs').upsert({ user_id: user.id, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth }, { onConflict: 'endpoint' })
    return error ? 'error' : 'activos'
  } catch { return 'error' }
}
