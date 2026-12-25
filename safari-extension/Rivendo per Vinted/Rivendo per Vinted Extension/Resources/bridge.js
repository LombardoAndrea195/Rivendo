// Ponte tra la pagina di Rivendo e l'estensione: riceve l'annuncio preparato e lo conserva
// nello spazio dell'estensione, così la scheda Vinted può leggerlo senza passare dagli appunti.
(() => {
  const extension = globalThis.browser || globalThis.chrome
  const VERSION = extension.runtime.getManifest().version
  const MAX_PHOTOS = 20
  const MAX_PHOTO_LENGTH = 8 * 1024 * 1024
  const CONDITION_IDS = [6, 1, 2, 3, 4]

  const text = (value, max) => (typeof value === 'string' ? value.slice(0, max) : '')

  const sanitize = (data) => {
    if (!data || data.version !== 2) throw new Error('Formato non riconosciuto.')
    const photos = Array.isArray(data.photos)
      ? data.photos.filter((p) => typeof p === 'string' && p.startsWith('data:image/') && p.length <= MAX_PHOTO_LENGTH).slice(0, MAX_PHOTOS)
      : []
    const price = typeof data.price === 'number' && Number.isFinite(data.price) && data.price > 0 ? data.price : null
    return {
      version: 2,
      origin: 'rivendo',
      title: text(data.title, 200),
      description: text(data.description, 5000),
      price,
      brand: text(data.brand, 200),
      size: text(data.size, 200),
      category: text(data.category, 300),
      conditionId: CONDITION_IDS.includes(data.conditionId) ? data.conditionId : null,
      photos,
      createdAt: Date.now(),
    }
  }

  const reply = (message) => window.postMessage({ source: 'rivendo-extension', version: VERSION, ...message }, window.location.origin)

  window.addEventListener('message', async (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return
    const message = event.data
    if (message?.source !== 'rivendo-app') return
    if (message.type === 'ping') {
      reply({ type: 'pong' })
      return
    }
    if (message.type !== 'transfer') return
    try {
      const pendingTransfer = sanitize(message.data)
      await extension.storage.local.set({ pendingTransfer })
      reply({ type: 'transfer-saved', id: message.id, ok: true, photos: pendingTransfer.photos.length })
    } catch (error) {
      reply({ type: 'transfer-saved', id: message.id, ok: false, error: error instanceof Error ? error.message : String(error) })
    }
  })

  reply({ type: 'ready' })
})()
