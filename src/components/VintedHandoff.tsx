import { useEffect, useMemo, useState } from 'react'
import { eur } from '../listing'
import { canShareFiles, copyText, downloadPhotos, sharePhotos } from '../publish'
import type { Item } from '../types'
import { VINTED_CONDITION_LABELS, VINTED_SELL_URL, buildTransfer, detectExtension, isMobileDevice, sendToExtension } from '../vinted'

interface Props {
  item: Item
  price: number | null
}

export default function VintedHandoff({ item, price }: Props) {
  const mobile = useMemo(() => isMobileDevice(), [])
  const [extensionVersion, setExtensionVersion] = useState<string | null | undefined>(undefined)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const transfer = buildTransfer(item, price)

  useEffect(() => {
    let alive = true
    detectExtension().then((version) => alive && setExtensionVersion(version))
    return () => {
      alive = false
    }
  }, [])

  const sendViaExtension = async () => {
    setSending(true)
    setError('')
    // La scheda va aperta subito, durante il tocco, altrimenti il browser la blocca.
    const tab = window.open('', '_blank')
    if (tab) tab.opener = null
    try {
      await sendToExtension(transfer)
      if (tab) tab.location.href = VINTED_SELL_URL
      else window.location.href = VINTED_SELL_URL
    } catch (e) {
      tab?.close()
      setError(e instanceof Error ? e.message : 'Non riesco a inviare l’annuncio all’estensione.')
    } finally {
      setSending(false)
    }
  }

  const extensionPanel = extensionVersion ? (
    <div className="vinted-publish">
      <div>
        <strong>{mobile ? 'Compila sul sito Vinted' : 'Invia a Vinted'}</strong>
        <p className="muted small">
          L’estensione Rivendo inserisce nel modulo di Vinted foto, titolo, descrizione, categoria, marca, taglia, condizioni e prezzo. Tu controlli e premi Carica.
        </p>
      </div>
      <button className="btn btn-primary" onClick={sendViaExtension} disabled={sending}>
        {sending ? 'Invio…' : 'Invia a Vinted ↗'}
      </button>
    </div>
  ) : null

  return (
    <div className="stack-sm">
      {mobile ? (
        <>
          <MobileHandoff item={item} price={price} />
          {extensionPanel}
          {extensionVersion === null && (
            <p className="muted small">
              Usi Vinted dal browser invece che dall’app? Con l’estensione Rivendo per Safari (iPhone e iPad) o per Firefox (Android) il modulo si compila da solo, foto comprese.
            </p>
          )}
        </>
      ) : (
        <>
          {extensionPanel ?? (
            <div className="vinted-publish">
              <div>
                <strong>Apri Vinted</strong>
                <p className="muted small">
                  {extensionVersion === undefined
                    ? 'Cerco l’estensione Rivendo…'
                    : 'Installa l’estensione Rivendo per Vinted (Chrome, Edge, Firefox, Safari) e il modulo si compilerà da solo, foto comprese. Senza estensione copia i testi qui sotto e carica le foto scaricate.'}
                </p>
              </div>
              <a className="btn btn-primary" href={VINTED_SELL_URL} target="_blank" rel="noopener noreferrer">
                Apri Vinted ↗
              </a>
            </div>
          )}
          <DesktopListing item={item} title={transfer.title} text={transfer.description} />
        </>
      )}
      {error && (
        <p className="error small" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

function DesktopListing({ item, title, text }: { item: Item; title: string; text: string }) {
  return (
    <div className="listing">
      <div className="listing-row">
        <p className="listing-title">{title || '—'}</p>
        <CopyButton text={title} label="Copia titolo" />
      </div>
      <pre className="listing-text">{text}</pre>
      <div className="listing-actions">
        <button className="btn btn-sm btn-ghost" disabled={!item.photos.length} onClick={() => downloadPhotos(item.photos, title)}>
          Scarica foto ({item.photos.length})
        </button>
        <CopyButton text={text} label="Copia descrizione" />
        <CopyButton text={`${title}\n\n${text}`} label="Copia tutto" primary />
      </div>
    </div>
  )
}

// Sul telefono l'app Vinted non accetta dati da altre app: si condividono le foto e si copia un campo alla volta.
function MobileHandoff({ item, price }: Props) {
  const transfer = buildTransfer(item, price)
  const canShare = useMemo(() => canShareFiles(), [])
  const [copied, setCopied] = useState<string[]>([])
  const [shared, setShared] = useState(false)
  const [shareError, setShareError] = useState('')

  const fields = [
    { key: 'title', label: 'Titolo', value: transfer.title },
    { key: 'description', label: 'Descrizione', value: transfer.description },
    { key: 'category', label: 'Categoria', value: transfer.category, hint: 'cercala in Vinted' },
    { key: 'brand', label: 'Marca', value: transfer.brand },
    { key: 'size', label: 'Taglia', value: transfer.size },
    { key: 'condition', label: 'Condizioni', value: VINTED_CONDITION_LABELS[item.condition], hint: 'scegli questa voce' },
    { key: 'price', label: 'Prezzo', value: price == null ? '' : String(price).replace('.', ','), display: eur(price) },
  ].filter((f) => f.value)

  const copy = async (key: string, value: string) => {
    await copyText(value)
    setCopied((prev) => (prev.includes(key) ? prev : [...prev, key]))
  }

  const share = async () => {
    setShareError('')
    try {
      if (await sharePhotos(item.photos, transfer.title)) setShared(true)
    } catch {
      setShareError('Condivisione non riuscita. Salva le foto e scegliele dalla galleria dentro Vinted.')
    }
  }

  return (
    <div className="handoff">
      <div className="handoff-step">
        <span className="step-n" aria-hidden>
          1
        </span>
        <div className="step-body">
          <strong>Manda le foto all’app Vinted</strong>
          <span className="muted small">
            Tocca il pulsante e scegli <b>Vinted</b>: si apre «Vendi» con le foto già allegate. Se Vinted non compare nell’elenco, salva le foto e sceglile dalla galleria dentro Vinted.
          </span>
          <div className="handoff-actions">
            {canShare && (
              <button className="btn btn-primary" disabled={!item.photos.length} onClick={share}>
                {shared ? 'Foto inviate ✓' : `Condividi ${item.photos.length} foto`}
              </button>
            )}
            <button className={`btn ${canShare ? 'btn-ghost' : 'btn-primary'}`} disabled={!item.photos.length} onClick={() => downloadPhotos(item.photos, transfer.title)}>
              Salva foto
            </button>
          </div>
          {shareError && <span className="error small">{shareError}</span>}
        </div>
      </div>

      <div className="handoff-step">
        <span className="step-n" aria-hidden>
          2
        </span>
        <div className="step-body">
          <strong>Copia e incolla un campo alla volta</strong>
          <span className="muted small">Tocca un campo, passa a Vinted e incollalo. Torna qui per il successivo: quelli già copiati restano spuntati.</span>
          <div className="copy-grid">
            {fields.map((field) => {
              const done = copied.includes(field.key)
              return (
                <button key={field.key} type="button" className={`copy-chip ${done ? 'is-copied' : ''}`} onClick={() => copy(field.key, field.value)}>
                  <span className="copy-chip-head">
                    <span>{field.label}</span>
                    <span className="copy-chip-state">{done ? 'Copiato ✓' : 'Copia'}</span>
                  </span>
                  <span className="copy-chip-value">{field.display ?? field.value}</span>
                  {field.hint && <span className="muted small">{field.hint}</span>}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      <div className="handoff-step">
        <span className="step-n" aria-hidden>
          3
        </span>
        <div className="step-body">
          <strong>Controlla e premi Carica</strong>
          <span className="muted small">Rivendo non pubblica mai al posto tuo.</span>
        </div>
      </div>
    </div>
  )
}

function CopyButton({ text, label, primary }: { text: string; label: string; primary?: boolean }) {
  const [done, setDone] = useState(false)
  return (
    <button
      type="button"
      className={`btn btn-sm ${primary ? 'btn-primary' : 'btn-ghost'}`}
      onClick={async () => {
        await copyText(text)
        setDone(true)
        setTimeout(() => setDone(false), 1500)
      }}
    >
      {done ? 'Copiato ✓' : label}
    </button>
  )
}
