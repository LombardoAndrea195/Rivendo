// Service worker minimo: rende Rivendo installabile e riceve le foto condivise dalla galleria (Android).
// Non mette in cache le pagine e non conserva nulla oltre al passaggio delle foto condivise.
const SHARE_CACHE = 'rivendo-share'

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'POST' || url.origin !== self.location.origin || url.pathname !== '/share-target') return

  event.respondWith(
    (async () => {
      const form = await event.request.formData()
      const files = form
        .getAll('photos')
        .filter((file) => file instanceof File && file.type.startsWith('image/'))
        .slice(0, 12)
      await caches.delete(SHARE_CACHE)
      const cache = await caches.open(SHARE_CACHE)
      await Promise.all(files.map((file, index) => cache.put(`/shared/${index}`, new Response(file, { headers: { 'Content-Type': file.type } }))))
      return Response.redirect(`/?shared=${files.length}`, 303)
    })(),
  )
})
