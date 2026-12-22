// Service worker do Estoque Inteligente: só recebe os avisos (push) e abre o sistema ao tocar.
// Não guarda nada em cache e não intercepta pedidos de rede.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('push', (event) => {
  let dados = {}
  try { dados = event.data ? event.data.json() : {} } catch { dados = { titulo: 'Estoque Inteligente', mensagem: event.data ? event.data.text() : '' } }
  const titulo = String(dados.titulo || 'Estoque Inteligente').slice(0, 120)
  event.waitUntil(
    self.registration.showNotification(titulo, {
      body: String(dados.mensagem || '').slice(0, 300),
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: dados.tag || undefined,
      renotify: Boolean(dados.tag),
      vibrate: [200, 100, 200],
      data: { url: typeof dados.url === 'string' && dados.url.startsWith('/') ? dados.url : '/notificacoes' },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const destino = new URL(event.notification.data?.url || '/notificacoes', self.location.origin).href
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((janelas) => {
      for (const j of janelas) {
        if (j.url.startsWith(self.location.origin) && 'focus' in j) {
          return j.navigate(destino).then(() => j.focus()).catch(() => j.focus())
        }
      }
      return self.clients.openWindow(destino)
    }),
  )
})
