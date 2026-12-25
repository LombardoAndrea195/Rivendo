import type { AccountType, FeePlatform } from './fees'

export type AiProvider = 'gemini' | 'openai'

// Le impostazioni restano solo in memoria, come la chiave API: nulla viene salvato nel browser.
export interface Settings {
  provider: AiProvider
  apiKey: string
  model: string
  accounts: Record<FeePlatform, AccountType>
  negotiation: Record<FeePlatform, number>
}

export const DEFAULT_MODELS: Record<AiProvider, string> = {
  gemini: 'gemini-helium',
  openai: 'gpt-6-luna',
}

export interface ModelOption {
  id: string
  label: string
  note: string
  free: boolean
}

// Modelli che leggono le immagini, verificati sulle pagine ufficiali di prezzi e modelli il 26 dicembre 2026.
// Nel piano gratuito di Google ogni modello ha un proprio limite giornaliero: quando uno si esaurisce,
// Rivendo passa da solo al successivo gratuito (vedi GEMINI_FREE_CHAIN in ai.ts).
export const MODEL_OPTIONS: Record<AiProvider, ModelOption[]> = {
  gemini: [
    { id: 'gemini-helium', label: 'Gemini Helium', note: 'Gratis · il più recente e preciso, poche analisi al giorno', free: true },
    { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite', note: 'Gratis · il più generoso: centinaia di analisi al giorno', free: true },
    { id: 'gemini-4-hydrogen', label: 'Gemini Hydrogen', note: 'Gratis · molto preciso, poche analisi al giorno', free: true },
    { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash', note: 'Gratis · poche analisi al giorno', free: true },
    { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash-Lite', note: 'Gratis · veloce, molte analisi al giorno', free: true },
    { id: 'gemini-4-neon', label: 'Gemini Neon', note: 'A pagamento · non incluso nel piano gratuito', free: false },
  ],
  openai: [
    { id: 'gpt-6-luna', label: 'GPT-6 Luna', note: 'Consigliato: il più economico', free: false },
    { id: 'gpt-6.1-terra', label: 'GPT-6.1 Terra', note: 'Più preciso, costa circa 10 volte Luna', free: false },
    { id: 'gpt-6.2-sol', label: 'GPT-6.2 Sol', note: 'Qualità alta, il più costoso tra questi', free: false },
  ],
}

// Modelli di testo e immagini indicati "Free of charge" nel piano gratuito dell'API Gemini.
const GEMINI_FREE = new Set([
  'gemini-helium',
  'gemini-4-hydrogen',
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-3-flash-preview',
  'gemini-2.5-flash-lite',
])

export function isFreeModel(provider: AiProvider, id: string) {
  return provider === 'gemini' && (GEMINI_FREE.has(id) || id.startsWith('gemma-4'))
}

// Modelli spenti dai fornitori: una chiave ricordata con uno di questi passa al modello predefinito.
const RETIRED = new Set(['gpt-5', 'gpt-5-mini', 'gpt-5-nano', 'gpt-5-pro', 'o3', 'o3-pro', 'gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash', 'gemini-2.0-flash-lite', 'gemini-3-pro-preview', 'gemini-3.1-flash-lite-preview'])

export function currentModel(provider: AiProvider, model?: string) {
  return model && !RETIRED.has(model) ? model : DEFAULT_MODELS[provider]
}

const NOT_FOR_LISTINGS = /tts|audio|realtime|live|image|embed|transcribe|search|codex|cyber|translate|omni|veo|lyria|imagen|aqa|research|antigravity|robotics|computer|moderation|dall-e|whisper|sora|banana|decision|genie|rosalind/

// Elenca i modelli disponibili per la chiave dell'utente, escludendo quelli che non servono a scrivere testi.
export async function fetchModels(provider: AiProvider, apiKey: string): Promise<string[]> {
  if (provider === 'gemini') {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000', { headers: { 'x-goog-api-key': apiKey } })
    if (!res.ok) throw new Error('Non riesco a leggere i modelli: controlla la chiave.')
    const json = (await res.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[] }
    return (json.models ?? [])
      .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
      .map((m) => m.name.replace(/^models\//, ''))
      .filter((id) => (id.startsWith('gemini') || id.startsWith('gemma-4')) && !NOT_FOR_LISTINGS.test(id))
      .sort()
      .reverse()
  }
  const res = await fetch('https://api.openai.com/v1/models', { headers: { Authorization: `Bearer ${apiKey}` } })
  if (!res.ok) throw new Error('Non riesco a leggere i modelli: controlla la chiave.')
  const json = (await res.json()) as { data?: { id: string }[] }
  return (json.data ?? [])
    .map((m) => m.id)
    .filter((id) => /^(gpt-[4-9]|o\d)/.test(id) && !NOT_FOR_LISTINGS.test(id))
    .sort()
    .reverse()
}

// Solo se l'utente lo chiede, la chiave resta nel suo browser: non arriva mai al sito.
const KEY_STORAGE = 'rivendo:api-key'

export function rememberedKey(): { provider: AiProvider; apiKey: string; model?: string } | null {
  try {
    const raw = localStorage.getItem(KEY_STORAGE)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

export function rememberKey(s: Settings | null) {
  if (s) localStorage.setItem(KEY_STORAGE, JSON.stringify({ provider: s.provider, apiKey: s.apiKey, model: s.model }))
  else localStorage.removeItem(KEY_STORAGE)
}

export const DEFAULT_SETTINGS: Settings = {
  provider: 'gemini',
  apiKey: '',
  model: DEFAULT_MODELS.gemini,
  accounts: { vinted: 'privato' },
  negotiation: { vinted: 10 },
}
