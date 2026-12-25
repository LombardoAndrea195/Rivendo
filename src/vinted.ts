import { buildListing, conditionLabel } from './listing'
import type { Condition, Item } from './types'

export const VINTED_SELL_URL = 'https://www.vinted.it/items/new'

// ID usati da Vinted per le condizioni dell'articolo.
export const VINTED_CONDITION_IDS: Record<Condition, number> = {
  'nuovo-etichetta': 6,
  nuovo: 1,
  ottimo: 2,
  buono: 3,
  discreto: 4,
}

// Nomi delle condizioni come appaiono nel modulo Vinted, da copiare a mano sul telefono.
export const VINTED_CONDITION_LABELS: Record<Condition, string> = {
  'nuovo-etichetta': 'Nuovo con cartellino',
  nuovo: 'Nuovo senza cartellino',
  ottimo: 'Ottime',
  buono: 'Buone',
  discreto: 'Discrete',
}

export interface VintedTransfer {
  version: 2
  title: string
  description: string
  price: number | null
  brand: string
  size: string
  category: string
  conditionId: number
  conditionLabel: string
  photos: string[]
}

export function buildTransfer(item: Item, price: number | null): VintedTransfer {
  const listing = buildListing(item)
  return {
    version: 2,
    title: listing.title,
    description: listing.text,
    price,
    brand: item.brand.trim(),
    size: item.size.trim(),
    category: item.category.trim(),
    conditionId: VINTED_CONDITION_IDS[item.condition],
    conditionLabel: conditionLabel(item.condition),
    photos: item.photos,
  }
}

interface ExtensionMessage {
  source?: string
  type?: string
  id?: string
  ok?: boolean
  error?: string
  version?: string
}

const fromExtension = (event: MessageEvent): ExtensionMessage | null => {
  if (event.source !== window || event.origin !== window.location.origin) return null
  const data = event.data as ExtensionMessage
  return data?.source === 'rivendo-extension' ? data : null
}

// L'estensione risponde al ping dalla pagina: se non risponde, non è installata o non è attiva qui.
export function detectExtension(timeout = 800): Promise<string | null> {
  return new Promise((resolve) => {
    const onMessage = (event: MessageEvent) => {
      const message = fromExtension(event)
      if (message?.type !== 'pong' && message?.type !== 'ready') return
      cleanup()
      resolve(message.version ?? '0')
    }
    const timer = setTimeout(() => {
      cleanup()
      resolve(null)
    }, timeout)
    const cleanup = () => {
      clearTimeout(timer)
      window.removeEventListener('message', onMessage)
    }
    window.addEventListener('message', onMessage)
    window.postMessage({ source: 'rivendo-app', type: 'ping' }, window.location.origin)
  })
}

export function sendToExtension(transfer: VintedTransfer, timeout = 3000): Promise<void> {
  const id = crypto.randomUUID()
  return new Promise((resolve, reject) => {
    const onMessage = (event: MessageEvent) => {
      const message = fromExtension(event)
      if (message?.type !== 'transfer-saved' || message.id !== id) return
      cleanup()
      if (message.ok) resolve()
      else reject(new Error(message.error || 'L’estensione non ha accettato l’annuncio.'))
    }
    const timer = setTimeout(() => {
      cleanup()
      reject(new Error('L’estensione non risponde. Aggiornala o ricarica la pagina.'))
    }, timeout)
    const cleanup = () => {
      clearTimeout(timer)
      window.removeEventListener('message', onMessage)
    }
    window.addEventListener('message', onMessage)
    window.postMessage({ source: 'rivendo-app', type: 'transfer', id, data: transfer }, window.location.origin)
  })
}

export function isMobileDevice() {
  const coarse = window.matchMedia?.('(pointer: coarse)').matches
  return (coarse && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent))
}
