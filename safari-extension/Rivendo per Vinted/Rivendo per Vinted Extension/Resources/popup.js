const extension = globalThis.browser || globalThis.chrome
const VINTED_URLS = ['https://www.vinted.it/*', 'https://www.vinted.com/*']
const DEFAULT_ORIGIN = 'https://www.vinted.it'

const $ = (id) => document.getElementById(id)

const el = (tag, props = {}, ...children) => {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(props)) {
    if (key === 'class') node.className = value
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value)
    else if (value != null && value !== false) node.setAttribute(key, value === true ? '' : value)
  }
  node.append(...children.filter((c) => c != null && c !== false))
  return node
}

const setStatus = (id, message, error = false) => {
  $(id).textContent = message
  $(id).className = `status${error ? ' error' : ''}`
}

const eur = (n) => (n == null ? '—' : n.toLocaleString('it-IT', { style: 'currency', currency: 'EUR' }))

const vintedTab = async () => {
  const tabs = await extension.tabs.query({ url: VINTED_URLS })
  const [current] = await extension.tabs.query({ active: true, currentWindow: true })
  return tabs.find((t) => t.id === current?.id) || tabs.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0] || null
}

const originOf = (tab) => {
  try {
    return new URL(tab.url).origin
  } catch {
    return DEFAULT_ORIGIN
  }
}

const send = async (tab, message) => {
  try {
    return await extension.tabs.sendMessage(tab.id, message)
  } catch {
    return { ok: false, error: 'Ricarica la pagina di Vinted e riprova.' }
  }
}

// Su telefono il popup è una pagina a parte: chiudilo dopo aver portato l'utente su Vinted.
const openOnVinted = async (path) => {
  const tab = await vintedTab()
  if (tab) await extension.tabs.update(tab.id, { url: `${originOf(tab)}${path}`, active: true })
  else await extension.tabs.create({ url: `${DEFAULT_ORIGIN}${path}` })
  window.close()
}

// ---------- annuncio in attesa ----------

const renderTransfer = async () => {
  const { pendingTransfer: transfer } = await extension.storage.local.get('pendingTransfer')
  const body = $('transfer-body')
  body.replaceChildren()
  if (!transfer) {
    body.append(el('p', { class: 'muted small' }, 'Nessun annuncio in attesa. Preparalo su Rivendo e premi “Invia a Vinted”.'))
    return
  }
  const photos = transfer.photos?.length || 0
  body.append(
    el('p', {}, el('strong', {}, transfer.title || 'Annuncio senza titolo')),
    el('p', { class: 'muted small' }, `${photos} foto · ${eur(transfer.price)}`),
    el('div', { class: 'actions' },
      el('button', { onclick: fillNow }, 'Compila su Vinted'),
      el('button', { class: 'ghost', onclick: async () => { await extension.storage.local.remove('pendingTransfer'); renderTransfer() } }, 'Scarta'),
    ),
  )
}

const fillNow = async () => {
  const tab = await vintedTab()
  if (tab && /\/items\/new\/?$/.test(new URL(tab.url).pathname)) {
    setStatus('transfer-status', 'Compilo…')
    const result = await send(tab, { type: 'RIVENDO_FILL_PENDING' })
    if (!result?.ok) return setStatus('transfer-status', result?.error || 'Compilazione non riuscita.', true)
    setStatus('transfer-status', 'Fatto. Controlla l’annuncio su Vinted e premi Carica.')
    renderTransfer()
    return
  }
  await openOnVinted('/items/new')
}

// ---------- monitor ----------

const ageText = (days) => (days === 0 ? 'oggi' : days === 1 ? '1 giorno' : `${days} giorni`)

const dropPrice = (price) => {
  const lower = Math.floor(price * 0.9)
  return Math.max(1, lower < price ? lower : price - 1)
}

const itemCard = (item, origin) => {
  const stats = [`online da ${ageText(item.ageDays)}`, `${item.views} visite`, `${item.favourites} preferiti`]
  if (item.newViews != null && item.daysSinceCheck) stats.push(`+${item.newViews} visite in ${ageText(item.daysSinceCheck)}`)
  const actions = el('div', { class: 'actions' })
  const confirmBox = el('div')

  if (item.canDropPrice) {
    const next = dropPrice(item.price)
    actions.append(el('button', {
      class: 'sm',
      onclick: async () => {
        await extension.storage.local.set({ pendingEdit: { itemId: item.id, price: next, createdAt: Date.now() } })
        await openOnVinted(`/items/${item.id}/edit`)
      },
    }, `Ribassa a ${eur(next)}`))
  }
  actions.append(el('button', { class: 'ghost sm', onclick: () => openOnVinted(`/items/${item.id}/edit`) }, 'Modifica'))
  if (item.canRelist) {
    actions.append(el('button', {
      class: 'ghost sm',
      onclick: () => {
        confirmBox.replaceChildren(el('div', { class: 'warn' },
          el('p', {}, 'Rivendo crea una copia nelle tue bozze di Vinted (foto comprese), poi elimina l’annuncio vecchio e ti apre la bozza: sarai tu a premere Carica. Perderai visite e preferiti.'),
          el('p', {}, 'Vinted vieta di ripubblicare lo stesso articolo più volte: usalo di rado. Il rischio per l’account è tuo.'),
          el('div', { class: 'actions' },
            el('button', { class: 'danger sm', onclick: (event) => relistItem(item, event.currentTarget) }, 'Sì, ripubblica'),
            el('button', { class: 'ghost sm', onclick: () => confirmBox.replaceChildren() }, 'Annulla'),
          ),
        ))
      },
    }, 'Ripubblica…'))
  }

  return el('div', { class: 'card' },
    item.photo ? el('img', { src: item.photo, alt: '' }) : el('img', { alt: '' }),
    el('div', { class: 'card-body' },
      el('div', { class: 'card-title' },
        el('a', { href: item.url.startsWith('http') ? item.url : `${origin}${item.url}`, target: '_blank', rel: 'noreferrer' }, item.title),
      ),
      el('div', { class: 'small' }, eur(item.price), item.stale ? el('span', { class: 'badge' }, 'fermo') : null),
      el('div', { class: 'muted small' }, stats.join(' · ')),
      !item.canRelist && item.relistReason && item.stale ? el('div', { class: 'muted small' }, `Ripubblica: ${item.relistReason}`) : null,
      item.lastPriceDropDays != null ? el('div', { class: 'muted small' }, item.lastPriceDropDays === 0 ? 'Ribassato oggi' : `Ultimo ribasso ${ageText(item.lastPriceDropDays)} fa`) : null,
      actions,
      confirmBox,
    ),
  )
}

const renderItems = async () => {
  const { lastScan } = await extension.storage.local.get('lastScan')
  const list = $('items')
  list.replaceChildren()
  if (!lastScan) return
  const tab = await vintedTab()
  const origin = tab ? originOf(tab) : DEFAULT_ORIGIN
  const showAll = $('show-all').checked
  const items = [...lastScan.items].sort((a, b) => Number(b.stale) - Number(a.stale) || b.ageDays - a.ageDays)
  const visibleItems = showAll ? items : items.filter((i) => i.stale)
  const staleCount = items.filter((i) => i.stale).length
  $('scan-info').textContent = `${items.length} annunci attivi, ${staleCount} fermi da almeno 14 giorni con pochi preferiti. Ultimo controllo: ${new Date(lastScan.at).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' })}.`
  if (!visibleItems.length) list.append(el('p', { class: 'muted small' }, showAll ? 'Nessun annuncio attivo.' : 'Nessun annuncio fermo. Ottimo!'))
  for (const item of visibleItems) list.append(itemCard(item, origin))
}

const scan = async () => {
  const tab = await vintedTab()
  if (!tab) {
    setStatus('scan-status', 'Apri www.vinted.it in una scheda, accedi e riprova.', true)
    return
  }
  $('scan').disabled = true
  setStatus('scan-status', 'Leggo i tuoi annunci…')
  const result = await send(tab, { type: 'RIVENDO_SCAN' })
  $('scan').disabled = false
  if (!result?.ok) return setStatus('scan-status', result?.error || 'Controllo non riuscito.', true)
  setStatus('scan-status', '')
  renderItems()
}

const relistItem = async (item, button) => {
  const tab = await vintedTab()
  if (!tab) return setStatus('scan-status', 'Apri Vinted in una scheda e riprova.', true)
  button.disabled = true
  setStatus('scan-status', 'Creo la copia nelle bozze, poi elimino l’annuncio vecchio… (circa un minuto)')
  const result = await send(tab, { type: 'RIVENDO_RELIST', itemId: item.id })
  if (!result?.ok) {
    button.disabled = false
    return setStatus('scan-status', result?.error || 'Ripubblicazione non riuscita: l’annuncio non è stato eliminato.', true)
  }
  setStatus('scan-status', 'Fatto. Si apre la bozza: controllala e premi Carica. La trovi anche tra le bozze del tuo profilo.')
  setTimeout(() => window.close(), 1500)
}

// ---------- copie salvate ----------

const renderBackups = async () => {
  const { backups = {} } = await extension.storage.local.get('backups')
  const entries = Object.values(backups).sort((a, b) => b.savedAt - a.savedAt)
  $('backups').hidden = !entries.length
  const list = $('backup-list')
  list.replaceChildren()
  for (const backup of entries) {
    list.append(el('div', { class: 'card' },
      backup.transfer.photos?.[0] ? el('img', { src: backup.transfer.photos[0], alt: '' }) : null,
      el('div', { class: 'card-body' },
        el('div', { class: 'card-title' }, backup.title),
        el('div', { class: 'muted small' }, `Salvata il ${new Date(backup.savedAt).toLocaleDateString('it-IT')} · ${backup.transfer.photos?.length || 0} foto`),
        el('div', { class: 'actions' },
          el('button', {
            class: 'sm',
            onclick: async () => {
              await extension.storage.local.set({ pendingTransfer: { ...backup.transfer, createdAt: Date.now() } })
              await openOnVinted('/items/new')
            },
          }, 'Riapri il modulo'),
          el('button', {
            class: 'ghost sm',
            onclick: async () => {
              const { backups: current = {} } = await extension.storage.local.get('backups')
              delete current[backup.itemId]
              await extension.storage.local.set({ backups: current })
              renderBackups()
            },
          }, 'Elimina copia'),
        ),
      ),
    ))
  }
}

$('scan').addEventListener('click', scan)
$('show-all').addEventListener('change', renderItems)
renderTransfer()
renderItems()
renderBackups()
