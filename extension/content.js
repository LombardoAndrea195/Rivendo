(() => {
  if (window.__rivendoVinted) return
  window.__rivendoVinted = true

  const extension = globalThis.browser || globalThis.chrome
  // In Firefox le richieste fatte con content.fetch partono come quelle della pagina (stessi cookie e intestazioni).
  const pageFetch = globalThis.content?.fetch ? globalThis.content.fetch.bind(globalThis.content) : globalThis.fetch.bind(globalThis)

  const DAY = 24 * 60 * 60 * 1000
  const TRANSFER_TTL = 2 * 60 * 60 * 1000
  const EDIT_TTL = 30 * 60 * 1000
  const BLOCK_PAUSE = 60 * 60 * 1000
  const MAX_WARDROBE_PAGES = 5
  // Limiti volutamente prudenti: i termini di Vinted vietano di eliminare e ripubblicare lo stesso articolo più volte o in blocco.
  const RULES = { staleDays: 14, priceDropEveryDays: 7, relistMinAgeDays: 30, relistEveryDays: 30, relistsPerDay: 2, maxFavouritesForRelist: 2 }
  const FALLBACK_CSRF = '75f6c9fa-dc8e-4e52-a000-e09dd4084b3e'

  // ID di Vinted per le condizioni (6 nuovo con cartellino, 1 nuovo senza cartellino, 2 ottime, 3 buone, 4 discrete).
  const CONDITION_LABELS = {
    6: ['nuovo con cartellino', 'nuovo con etichetta', 'new with tags'],
    1: ['nuovo senza cartellino', 'nuovo senza etichetta', 'new without tags'],
    2: ['ottime condizioni', 'ottime', 'ottimo', 'very good'],
    3: ['buone condizioni', 'buone', 'buono', 'good'],
    4: ['discrete condizioni', 'discrete', 'discreto', 'satisfactory'],
  }

  // ---------- utilità ----------

  const normalise = (value) => (value || '').toLowerCase().replace(/\s+/g, ' ').trim()
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const pause = (min = 900, max = 2400) => wait(min + Math.random() * (max - min))
  const visible = (element) => Boolean(element && (element.offsetParent || element.getClientRects().length))
  const days = (ms) => Math.floor(ms / DAY)

  const waitFor = async (find, timeout = 5000, step = 200) => {
    const end = Date.now() + timeout
    while (Date.now() < end) {
      const found = find()
      if (found) return found
      await wait(step)
    }
    return null
  }

  const storage = {
    get: async (key, fallback) => (await extension.storage.local.get(key))[key] ?? fallback,
    set: (values) => extension.storage.local.set(values),
    remove: (key) => extension.storage.local.remove(key),
  }

  class VintedError extends Error {
    constructor(message, { status = 0, blocked = false } = {}) {
      super(message)
      this.status = status
      this.blocked = blocked
    }
  }

  // ---------- rete Vinted (solo dalla scheda dell'utente, mai da un server) ----------

  const cookie = (name) => document.cookie.split('; ').find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1)
  const locale = () => (location.hostname.endsWith('.it') ? 'it-IT' : document.documentElement.lang || 'en-US')
  const csrfToken = () => document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || FALLBACK_CSRF

  const assertNotBlocked = async () => {
    const until = await storage.get('blockedUntil', 0)
    if (until > Date.now()) {
      const minutes = Math.ceil((until - Date.now()) / 60000)
      throw new VintedError(`Vinted ha chiesto una verifica poco fa. Per sicurezza Rivendo resta fermo per altri ${minutes} minuti.`, { blocked: true })
    }
  }

  const api = async (path, { method = 'GET', body, form, uploadForm = false } = {}) => {
    const headers = { Accept: 'application/json, text/plain, */*', 'X-CSRF-Token': csrfToken(), Locale: locale() }
    const anonId = cookie('anon_id')
    if (anonId) headers['X-Anon-Id'] = decodeURIComponent(anonId)
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    if (uploadForm) headers['X-Upload-Form'] = 'true'
    const response = await pageFetch(`${location.origin}/api/v2${path}`, {
      method,
      headers,
      credentials: 'include',
      body: form ?? (body === undefined ? undefined : JSON.stringify(body)),
    })
    const isJson = (response.headers.get('content-type') || '').includes('json')
    if (!isJson) {
      if (response.status === 403 || response.status === 429) {
        await storage.set({ blockedUntil: Date.now() + BLOCK_PAUSE })
        throw new VintedError('Vinted ha chiesto una verifica di sicurezza. Completa il controllo nella pagina e riprova tra un’ora.', { status: response.status, blocked: true })
      }
      throw new VintedError(`Vinted ha risposto con un errore (${response.status}).`, { status: response.status })
    }
    const data = await response.json()
    if (response.status === 401) throw new VintedError('Accedi a Vinted in questa scheda e riprova.', { status: 401 })
    if (!response.ok || (typeof data?.code === 'number' && data.code !== 0)) {
      throw new VintedError(data?.message || `Vinted ha rifiutato la richiesta (${response.status}).`, { status: response.status })
    }
    return data
  }

  const priceValue = (price) => {
    const raw = typeof price === 'object' && price ? price.amount : price
    const value = Number.parseFloat(String(raw ?? '').replace(',', '.'))
    return Number.isFinite(value) ? value : null
  }

  const timestamp = (value) => {
    if (value == null || value === '') return null
    if (typeof value === 'number') return value < 1e12 ? value * 1000 : value
    const parsed = Date.parse(value)
    return Number.isNaN(parsed) ? null : parsed
  }

  const createdAt = (item) =>
    timestamp(item.created_at_ts) ?? timestamp(item.created_at) ?? timestamp(item.photo?.high_resolution?.timestamp) ?? timestamp(item.photos?.[0]?.high_resolution?.timestamp)

  const isActive = (item) =>
    item.is_draft !== true && item.is_closed !== true && item.is_reserved !== true && item.is_hidden !== true && item.is_processing !== true && item.item_closing_action == null

  const relistKey = (title) => normalise(title).replace(/[^a-z0-9à-ú]+/g, ' ').trim()

  // ---------- compilazione del modulo ----------

  const setNativeValue = (element, value) => {
    element.focus?.()
    if (element.isContentEditable) {
      element.textContent = value
      element.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value }))
    } else {
      const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
      Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(element, value)
      element.dispatchEvent(new Event('input', { bubbles: true }))
    }
    element.dispatchEvent(new Event('change', { bubbles: true }))
    element.dispatchEvent(new Event('blur', { bubbles: true }))
  }

  const fieldContext = (field) => {
    const aria = field.getAttribute('aria-label') || ''
    const placeholder = field.getAttribute('placeholder') || ''
    const name = field.getAttribute('name') || ''
    const id = field.id ? document.querySelector(`label[for="${CSS.escape(field.id)}"]`)?.textContent || '' : ''
    return normalise(`${aria} ${placeholder} ${name} ${id} ${field.closest('label')?.textContent || ''}`)
  }

  // Prima i segnali certi (etichetta, aria, placeholder), poi il testo del contenitore più vicino purché breve,
  // per non scambiare un campo con un altro che sta nello stesso modulo.
  const fieldFor = (labels) => {
    const fields = [...document.querySelectorAll('input:not([type="hidden"]):not([type="file"]):not([type="search"]), textarea, [contenteditable="true"]')].filter(visible)
    return (
      fields.find((field) => labels.some((label) => fieldContext(field).includes(label))) ||
      fields.find((field) => {
        const box = normalise(field.closest('[data-testid], div')?.textContent)
        return box.length < 160 && labels.some((label) => box.includes(label))
      })
    )
  }

  // Elemento visibile più interno il cui testo coincide con una delle etichette.
  const leafWithText = (texts, root = document.body, accept = () => true) => {
    const wanted = texts.map(normalise)
    return [...root.querySelectorAll('*')].find((element) => {
      if (!visible(element) || !accept(element)) return false
      const text = normalise(element.textContent)
      if (!wanted.includes(text)) return false
      return ![...element.children].some((child) => wanted.includes(normalise(child.textContent)))
    })
  }

  const clickable = (element) => element.closest('button, a, label, [role="button"], [role="option"], [role="menuitem"], [role="radio"], [role="combobox"], li, [data-testid]') || element

  const outsideChrome = (element) => !element.closest('header, nav, footer, #rivendo-vinted-notice')

  const openControl = async (labels) => {
    const label = leafWithText(labels, document.body, outsideChrome)
    if (!label) return null
    const control = clickable(label)
    control.click()
    await wait(350)
    return control
  }

  const fillText = async (labels, value) => {
    if (!value) return false
    let field = fieldFor(labels)
    if (!field) {
      // Vinted mostra alcuni campi come righe cliccabili finché l’editor non viene aperto.
      await openControl(labels)
      field = await waitFor(() => fieldFor(labels), 1500)
    }
    if (!field) return false
    setNativeValue(field, value)
    return true
  }

  // Cerca le opzioni prima dentro finestre e menu aperti, poi nel resto del modulo.
  const optionScopes = () => [
    ...document.querySelectorAll('[role="dialog"], [role="listbox"], [role="menu"], [class*="dropdown" i], [class*="modal" i], [class*="sheet" i]'),
    document.querySelector('main') || document.body,
  ].filter(visible)

  const findOption = (candidates) => {
    const wanted = candidates.map(normalise).filter(Boolean)
    for (const scope of optionScopes()) {
      const exact = leafWithText(wanted, scope, outsideChrome)
      if (exact) return clickable(exact)
      const loose = [...scope.querySelectorAll('[role="option"], [role="menuitem"], [role="radio"], li, button')].filter(visible).filter(outsideChrome).find((element) => {
        const text = normalise(element.textContent)
        return wanted.some((target) => text === target || text.startsWith(`${target} `) || target.startsWith(`${text} `))
      })
      if (loose) return loose
    }
    return null
  }

  const chooseOption = async (labels, candidates) => {
    if (!candidates.some(Boolean)) return false
    if (!(await openControl(labels))) return false
    const option = await waitFor(() => findOption(candidates), 2000)
    if (!option) {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      return false
    }
    option.click()
    await wait(300)
    return true
  }

  const searchInput = () =>
    [...document.querySelectorAll('input[type="search"], input[placeholder]')]
      .filter(visible)
      .find((input) => /cerca|search|trova/i.test(input.getAttribute('placeholder') || input.getAttribute('aria-label') || ''))

  const chooseBrand = async (brand) => {
    if (!brand) return false
    if (!(await openControl(['marca', 'brand']))) return false
    const input = await waitFor(searchInput, 1500)
    if (input) {
      setNativeValue(input, brand)
      await wait(900)
    }
    const option = await waitFor(() => findOption([brand]), 2500)
    if (!option) {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      return false
    }
    option.click()
    await wait(300)
    return true
  }

  // ---------- categoria tramite l'albero delle categorie di Vinted ----------

  let catalogPromise
  const catalogTree = () => {
    catalogPromise ??= api('/item_upload/catalogs')
      .then((data) => data.catalogs || data.data?.catalogs || [])
      .catch(() => [])
    return catalogPromise
  }
  const childrenOf = (node) => node.catalogs || node.children || []

  const pathById = (nodes, id, trail = []) => {
    for (const node of nodes) {
      const next = [...trail, node]
      if (node.id === id) return next
      const found = pathById(childrenOf(node), id, next)
      if (found) return found
    }
    return null
  }

  const leafPaths = (nodes, trail = [], out = []) => {
    for (const node of nodes) {
      const next = [...trail, node]
      const kids = childrenOf(node)
      if (kids.length) leafPaths(kids, next, out)
      else out.push(next)
    }
    return out
  }

  const bestPathForText = (nodes, text) => {
    // Radice approssimata per l'italiano: "giacca" deve trovare "Giacche".
    const stems = normalise(text)
      .split(/[^a-z0-9à-ú]+/)
      .filter((t) => t.length > 2)
      .map((t) => t.slice(0, Math.max(4, t.length - 2)))
    if (!stems.length) return null
    let best = null
    let bestScore = 0
    for (const path of leafPaths(nodes)) {
      const leaf = normalise(path[path.length - 1].title)
      const ancestors = path.slice(0, -1).map((n) => normalise(n.title)).join(' ')
      let score = leaf === normalise(text) ? 6 : 0
      for (const stem of stems) {
        if (leaf.includes(stem)) score += 3
        else if (ancestors.includes(stem)) score += 1
      }
      if (score > bestScore) {
        best = path
        bestScore = score
      }
    }
    return bestScore >= 3 ? best : null
  }

  const chooseCategory = async ({ catalogId, category }) => {
    if (!catalogId && !category) return false
    const nodes = await catalogTree()
    const path = catalogId ? pathById(nodes, catalogId) : bestPathForText(nodes, category)
    if (!path) return false
    if (!(await openControl(['categoria', 'category']))) return false
    for (const node of path) {
      const option = await waitFor(() => findOption([node.title]), 2500)
      if (!option) return false
      option.click()
      await wait(450)
    }
    return true
  }

  // ---------- foto ----------

  const dataUrlToFile = (dataUrl, name) => {
    const [head, base64] = dataUrl.split(',')
    const type = head.slice(5, head.indexOf(';')) || 'image/jpeg'
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
    return new File([bytes], name, { type })
  }

  const blobToDataUrl = (blob) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result)
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(blob)
    })

  const attachPhotos = async (photos) => {
    if (!photos?.length) return 0
    const files = photos.map((photo, index) => dataUrlToFile(photo, `rivendo-${index + 1}.jpg`))
    const transfer = new DataTransfer()
    files.forEach((file) => transfer.items.add(file))

    const input = await waitFor(() => [...document.querySelectorAll('input[type="file"]')].find((i) => !i.accept || i.accept.includes('image')), 8000)
    if (input) {
      input.files = transfer.files
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.dispatchEvent(new Event('change', { bubbles: true }))
      return files.length
    }
    const zone = leafWithText(['carica foto', 'aggiungi foto', 'upload photos', 'add photos'], document.body, outsideChrome)
    if (!zone) return 0
    const target = clickable(zone)
    for (const type of ['dragenter', 'dragover', 'drop']) {
      target.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: transfer }))
    }
    return files.length
  }

  // ---------- avvisi nella pagina ----------

  const showNotice = (message, { error = false, timeout = 12000 } = {}) => {
    document.getElementById('rivendo-vinted-notice')?.remove()
    const notice = document.createElement('div')
    notice.id = 'rivendo-vinted-notice'
    notice.setAttribute('role', 'status')
    notice.textContent = message
    Object.assign(notice.style, {
      position: 'fixed', left: '12px', right: '12px', bottom: 'calc(12px + env(safe-area-inset-bottom))', marginLeft: 'auto', zIndex: '2147483647', maxWidth: '380px', padding: '12px 14px',
      borderRadius: '10px', color: '#fff', background: error ? '#b4382f' : '#1f6f50', font: '14px/1.4 system-ui, sans-serif', boxShadow: '0 6px 20px rgb(0 0 0 / .25)', whiteSpace: 'pre-line',
    })
    notice.addEventListener('click', () => notice.remove())
    document.body.append(notice)
    if (timeout) setTimeout(() => notice.remove(), timeout)
  }

  // ---------- nuovo annuncio ----------

  let filling = false

  const pendingTransfer = async () => {
    const transfer = await storage.get('pendingTransfer')
    if (!transfer) return null
    if (Date.now() - (transfer.createdAt || 0) > TRANSFER_TTL) {
      await storage.remove('pendingTransfer')
      return null
    }
    return transfer
  }

  const fillNewListing = async (transfer) => {
    if (filling) return { ok: false, error: 'Compilazione già in corso.' }
    filling = true
    try {
      const ready = await waitFor(() => document.querySelector('input[type="file"]') || fieldFor(['titolo', 'title']) || leafWithText(['titolo', 'title']), 15000)
      if (!ready) return { ok: false, error: 'Il modulo di Vinted non è ancora pronto: attendi e riprova.' }

      const done = []
      const missing = []
      const step = async (label, action) => {
        try {
          if (await action()) done.push(label)
          else missing.push(label)
        } catch {
          missing.push(label)
        }
      }

      const photoCount = await attachPhotos(transfer.photos)
      if (photoCount) {
        done.push(`${photoCount} foto`)
        await wait(2000)
      } else if (transfer.photos?.length) missing.push('Foto')

      await step('Titolo', () => fillText(['titolo', 'title'], transfer.title))
      await step('Descrizione', () => fillText(['descrizione', 'description'], transfer.description))
      await step('Categoria', () => chooseCategory(transfer))
      if (transfer.brand) await step('Marca', () => chooseBrand(transfer.brand))
      if (transfer.size) await step('Taglia', () => chooseOption(['taglia', 'misura', 'size'], [transfer.size]))
      if (transfer.conditionId) await step('Condizioni', () => chooseOption(['condizioni', 'stato', 'condition'], CONDITION_LABELS[transfer.conditionId] || []))
      if (transfer.price != null) await step('Prezzo', () => fillText(['prezzo', 'price'], String(transfer.price).replace('.', ',')))

      if (!done.length) return { ok: false, error: 'Non ho trovato i campi di Vinted: ricarica la pagina e riprova.' }
      await storage.remove('pendingTransfer')
      const lines = [`Rivendo ha inserito: ${done.join(', ')}.`]
      if (missing.length) lines.push(`Da completare a mano: ${missing.join(', ')}.`)
      lines.push(transfer.origin === 'relist' ? 'È la copia dell’annuncio eliminato: controllala e premi Carica. La copia resta salvata nell’estensione finché non la elimini.' : 'Controlla tutto e premi Carica.')
      showNotice(lines.join('\n'), { timeout: 20000 })
      return { ok: true, done, missing }
    } finally {
      filling = false
    }
  }

  // ---------- modifica (ribasso) ----------

  const applyPendingEdit = async (itemId) => {
    const edit = await storage.get('pendingEdit')
    if (!edit || String(edit.itemId) !== itemId || Date.now() - edit.createdAt > EDIT_TTL) return
    await storage.remove('pendingEdit')
    const field = await waitFor(() => fieldFor(['prezzo', 'price']), 15000)
    if (!field) {
      showNotice(`Non trovo il campo prezzo. Inserisci tu ${edit.price} € e salva.`, { error: true })
      return
    }
    setNativeValue(field, String(edit.price).replace('.', ','))
    const history = await storage.get('history', { priceDrops: {}, relists: [] })
    history.priceDrops[itemId] = Date.now()
    await storage.set({ history })
    showNotice(`Nuovo prezzo ${edit.price} € inserito. Controlla e premi Salva.\nUn annuncio modificato mantiene visite e preferiti.`)
  }

  // ---------- monitor degli annunci ----------

  const relistEligibility = (history, { key, ageDays, favourites }) => {
    const now = Date.now()
    const recent = history.relists.filter((r) => now - r.at < DAY)
    const sameItem = history.relists.find((r) => r.key === key && now - r.at < RULES.relistEveryDays * DAY)
    if (ageDays < RULES.relistMinAgeDays) return { canRelist: false, relistReason: `possibile tra ${RULES.relistMinAgeDays - ageDays} giorni (serve essere online da almeno ${RULES.relistMinAgeDays}).` }
    if (favourites > RULES.maxFavouritesForRelist) return { canRelist: false, relistReason: 'ha già dei preferiti, conviene ribassare invece di ripubblicare.' }
    if (sameItem) return { canRelist: false, relistReason: `già ripubblicato negli ultimi ${RULES.relistEveryDays} giorni.` }
    if (recent.length >= RULES.relistsPerDay) return { canRelist: false, relistReason: `raggiunto il limite di ${RULES.relistsPerDay} ripubblicazioni al giorno.` }
    return { canRelist: true, relistReason: '' }
  }

  const scanWardrobe = async () => {
    await assertNotBlocked()
    const { user } = await api('/users/current')
    if (!user?.id) throw new VintedError('Accedi a Vinted in questa scheda e riprova.')

    const items = []
    for (let page = 1; page <= MAX_WARDROBE_PAGES; page += 1) {
      const data = await api(`/wardrobe/${user.id}/items?page=${page}&per_page=96&order=relevance`)
      const batch = data.items || []
      items.push(...batch)
      const totalPages = data.pagination?.total_pages ?? 1
      if (!batch.length || page >= totalPages) break
      await pause(1200, 2600)
    }

    const now = Date.now()
    const monitor = await storage.get('monitor', {})
    const history = await storage.get('history', { priceDrops: {}, relists: [] })
    const nextMonitor = {}
    const result = items.filter(isActive).map((item) => {
      const id = String(item.id)
      const previous = monitor[id]
      const views = Number(item.view_count) || 0
      const favourites = Number(item.favourite_count ?? item.favourites_count) || 0
      const listedAt = createdAt(item) ?? previous?.listedAt ?? previous?.firstSeen ?? now
      nextMonitor[id] = { firstSeen: previous?.firstSeen ?? now, listedAt, views, favourites, checkedAt: now }
      const ageDays = days(now - listedAt)
      const lastDrop = history.priceDrops[id]
      const stale = ageDays >= RULES.staleDays && favourites < 3
      const price = priceValue(item.price)
      return {
        id,
        title: item.title || 'Senza titolo',
        price,
        photo: item.photo?.thumbnails?.find((t) => t.type === 'thumb150x210')?.url || item.photo?.url || item.photos?.[0]?.url || '',
        url: item.url || `${location.origin}/items/${id}`,
        views,
        favourites,
        ageDays,
        newViews: previous ? Math.max(0, views - previous.views) : null,
        daysSinceCheck: previous ? Math.max(0, days(now - previous.checkedAt)) : null,
        stale,
        canDropPrice: stale && price != null && price > 1 && (!lastDrop || now - lastDrop >= RULES.priceDropEveryDays * DAY),
        lastPriceDropDays: lastDrop ? days(now - lastDrop) : null,
        ...relistEligibility(history, { key: relistKey(item.title), ageDays, favourites }),
      }
    })
    await storage.set({ monitor: nextMonitor, lastScan: { at: now, user: { id: user.id, login: user.login }, items: result } })
    return { at: now, items: result }
  }

  // ---------- ripubblicazione manuale di un solo articolo ----------
  // 1) copia testo e foto, 2) crea la copia nelle bozze di Vinted, 3) solo se la bozza esiste elimina l'originale,
  // 4) apre la bozza: il pulsante Carica lo preme l'utente.

  const conditionFrom = (item) => item.status_id ?? item.item_attributes?.find((a) => a.code === 'condition')?.ids?.[0] ?? null
  const brandTitle = (item) => item.brand_dto?.title || (typeof item.brand === 'string' ? item.brand : item.brand?.title) || ''

  const itemAttributes = (item) => {
    if (Array.isArray(item.item_attributes) && item.item_attributes.length) return item.item_attributes.map((a) => ({ code: a.code, ids: a.ids }))
    const condition = conditionFrom(item)
    return [condition && { code: 'condition', ids: [condition] }, item.size_id && { code: 'size', ids: [item.size_id] }].filter(Boolean)
  }

  const draftBody = (item, photoIds, uploadId) => ({
    id: null,
    currency: (typeof item.price === 'object' && item.price?.currency_code) || item.currency || 'EUR',
    temp_uuid: uploadId,
    title: item.title,
    description: item.description || '',
    brand_id: item.brand_id ?? item.brand_dto?.id ?? null,
    brand: brandTitle(item),
    catalog_id: item.catalog_id ?? null,
    isbn: item.isbn ?? null,
    price: String(priceValue(item.price) ?? ''),
    package_size_id: item.package_size_id ?? null,
    shipment_prices: item.shipment_prices ?? { domestic: null, international: null },
    color_ids: item.color_ids ?? [item.color1_id, item.color2_id].filter(Boolean),
    assigned_photos: photoIds.map((id) => ({ id, orientation: 0 })),
    measurement_length: item.measurement_length ?? null,
    measurement_width: item.measurement_width ?? null,
    item_attributes: itemAttributes(item),
    manufacturer: item.manufacturer ?? null,
    manufacturer_labelling: item.manufacturer_labelling ?? null,
  })

  const relist = async (itemId) => {
    await assertNotBlocked()
    const history = await storage.get('history', { priceDrops: {}, relists: [] })
    const monitor = await storage.get('monitor', {})
    const known = monitor[itemId]
    if (!known) throw new VintedError('Aggiorna prima l’elenco dei tuoi annunci.')

    const data = await api(`/item_upload/items/${itemId}`)
    const item = data.item || data
    if (!item?.title) throw new VintedError('Non riesco a leggere l’annuncio: potrebbe essere in revisione.')
    const check = relistEligibility(history, { key: relistKey(item.title), ageDays: days(Date.now() - known.listedAt), favourites: known.favourites })
    if (!check.canRelist) throw new VintedError(check.relistReason)

    // 1) Copia di testo e foto anche nell'estensione, per poter ricostruire l'annuncio in ogni caso.
    const sources = (item.photos || []).map((p) => p.full_size_url || p.url).filter(Boolean)
    if (!sources.length) throw new VintedError('L’annuncio non ha foto leggibili: non lo tocco.')
    const blobs = []
    for (const source of sources.slice(0, 20)) {
      await pause(300, 900)
      const response = await pageFetch(source, { credentials: 'omit' })
      const blob = await response.blob()
      if (!response.ok || !blob.type.startsWith('image/')) throw new VintedError('Non riesco a scaricare le foto: l’annuncio non è stato toccato.')
      blobs.push(blob)
    }
    const transfer = {
      version: 2,
      origin: 'relist',
      title: item.title,
      description: item.description || '',
      price: priceValue(item.price),
      brand: brandTitle(item),
      size: item.size_title || (typeof item.size === 'string' ? item.size : item.size?.title) || '',
      category: '',
      catalogId: item.catalog_id ?? null,
      conditionId: conditionFrom(item),
      photos: await Promise.all(blobs.map(blobToDataUrl)),
      createdAt: Date.now(),
    }
    const backups = await storage.get('backups', {})
    backups[itemId] = { itemId, title: item.title, savedAt: Date.now(), transfer }
    await storage.set({ backups })

    // 2) Copia nelle bozze di Vinted, con le foto ricaricate.
    const uploadId = crypto.randomUUID()
    const photoIds = []
    for (const [index, blob] of blobs.entries()) {
      await pause()
      const form = new FormData()
      form.append('photo[type]', 'item')
      form.append('photo[temp_uuid]', uploadId)
      form.append('photo[file]', blob, `foto-${index + 1}.jpg`)
      const photo = await api('/photos', { method: 'POST', form })
      const id = photo.id ?? photo.photo?.id
      if (!id) throw new VintedError('Vinted non ha accettato le foto: l’annuncio non è stato toccato.')
      photoIds.push(id)
    }
    await pause()
    const draftResponse = await api('/item_upload/drafts', { method: 'POST', body: { draft: draftBody(item, photoIds, uploadId), parcel: null, upload_session_id: uploadId } })
    const draftId = draftResponse.draft?.id ?? draftResponse.item?.id ?? draftResponse.id
    if (!draftId) throw new VintedError('Vinted non ha creato la bozza: l’annuncio non è stato toccato.')

    // 3) Solo ora elimina l'originale, così non ci sono mai due annunci uguali online.
    await pause(1500, 3200)
    await api(`/items/${itemId}/delete`, { method: 'POST', body: {} })

    history.relists.push({ key: relistKey(item.title), at: Date.now(), title: item.title })
    history.relists = history.relists.filter((r) => Date.now() - r.at < 90 * DAY)
    await storage.set({ history, pendingDraft: { draftId: String(draftId), title: item.title, createdAt: Date.now() } })
    return { ok: true, draftId: String(draftId) }
  }

  const showDraftNotice = async (itemId) => {
    const draft = await storage.get('pendingDraft')
    if (!draft || draft.draftId !== itemId) return
    await storage.remove('pendingDraft')
    showNotice(`Questa è la nuova copia di «${draft.title}», salvata nelle tue bozze. L’annuncio vecchio è stato eliminato.\nControlla e premi Carica per pubblicarla. Se chiudi la pagina, la ritrovi tra le bozze del tuo profilo.`, { timeout: 0 })
  }

  // ---------- instradamento ----------

  const route = async () => {
    const path = location.pathname
    if (/\/items\/new\/?$/.test(path)) {
      const transfer = await pendingTransfer()
      if (transfer) {
        const result = await fillNewListing(transfer)
        if (!result.ok) showNotice(result.error, { error: true })
      }
      return
    }
    const edit = path.match(/\/items\/(\d+)\/edit\/?$/)
    if (edit) {
      await showDraftNotice(edit[1])
      await applyPendingEdit(edit[1])
    }
  }

  extension.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    const handlers = {
      RIVENDO_FILL_PENDING: async () => {
        const transfer = await pendingTransfer()
        if (!transfer) return { ok: false, error: 'Nessun annuncio in attesa.' }
        return fillNewListing(transfer)
      },
      RIVENDO_SCAN: async () => ({ ok: true, ...(await scanWardrobe()) }),
      RIVENDO_RELIST: async () => {
        const result = await relist(String(message.itemId))
        setTimeout(() => location.assign(`${location.origin}/items/${result.draftId}/edit`), 300)
        return result
      },
    }
    const handler = handlers[message?.type]
    if (!handler) return false
    handler()
      .then(sendResponse)
      .catch((error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : String(error), blocked: Boolean(error?.blocked) }))
    return true
  })

  // Vinted è un'app a pagina singola: segui i cambi di indirizzo senza ricaricare.
  let lastPath = ''
  const watch = () => {
    if (location.pathname === lastPath) return
    lastPath = location.pathname
    route()
  }
  watch()
  setInterval(watch, 1000)
})()
