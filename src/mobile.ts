import type { Item } from './types'

const SHARE_CACHE = 'rivendo-share'
const DRAFT_KEY = 'rivendo-mobile-draft'

export function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined)
  })
}

// Foto arrivate dal pulsante Condividi della galleria: le legge una volta e le cancella subito.
export async function takeSharedPhotos(): Promise<File[]> {
  const params = new URLSearchParams(window.location.search)
  if (!params.has('shared')) return []
  window.history.replaceState(null, '', window.location.pathname)
  if (!('caches' in window)) return []
  const cache = await caches.open(SHARE_CACHE)
  const requests = await cache.keys()
  const files = await Promise.all(
    requests.map(async (request, index) => {
      const response = await cache.match(request)
      const blob = await response!.blob()
      return new File([blob], `condivisa-${index + 1}.jpg`, { type: blob.type || 'image/jpeg' })
    }),
  )
  await caches.delete(SHARE_CACHE)
  return files
}

// Sul telefono, passando all'app Vinted, il browser può ricaricare la scheda: conserva solo i testi
// (mai le foto) finché la scheda resta aperta.
type DraftText = Omit<Item, 'photos'>

export function saveMobileDraft(item: Item) {
  try {
    const { photos: _photos, ...text } = item
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(text))
  } catch {
    // Spazio esaurito o navigazione privata: si continua senza bozza.
  }
}

export function loadMobileDraft(): DraftText | null {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY)
    return raw ? (JSON.parse(raw) as DraftText) : null
  } catch {
    return null
  }
}

export function clearMobileDraft() {
  try {
    sessionStorage.removeItem(DRAFT_KEY)
  } catch {
    // Niente da fare.
  }
}
