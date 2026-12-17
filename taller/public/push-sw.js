// Service worker mínimo de la suite: solo recibe avisos de Carril PRO.

// Avisos: muestra la notificación y, al tocarla, abre la pantalla que corresponde
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {} } catch (_) {}
  e.waitUntil(self.registration.showNotification(d.title || 'Carril Motor PRO', { body: d.body || '', icon: '/favicon.svg', data: { url: d.url || '/' } }))
})
self.addEventListener('notificationclick', e => {
  e.notification.close(); const url = (e.notification.data && e.notification.data.url) || '/'
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => { for (const c of cs) { if ('focus' in c) { c.navigate(url); return c.focus() } } return self.clients.openWindow(url) }))
})
