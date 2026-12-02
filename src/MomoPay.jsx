import { useEffect, useState } from 'react'
import { authHeadersFor } from './Refer.jsx'
import { formatFcfa } from './price.js'

// Manual MTN Mobile Money payment (until the merchant SIM is ready):
// 1. "Pay now" shows a *126# code that sends the exact amount to Findam's MoMo number.
// 2. The customer pays on their phone and gets an SMS with a transaction ID.
// 3. They send us that ID; an admin checks it and the purchase starts.

export function dialCode(momo, amount) {
  if (!momo?.number) return ''
  return (momo.ussd || '*126*9*{number}*{amount}#').replace('{number}', momo.number).replace('{amount}', String(Math.round(amount)))
}

const spaced = (number) => String(number || '').replace(/^(\d{3})(\d{3})(\d{3})$/, '$1 $2 $3')

export function MomoPay({ member, amount, momo, endpoint, body = {}, onPending, onActive, onCancel, cancelLabel = 'Not now' }) {
  const [open, setOpen] = useState(false)
  const [phone, setPhone] = useState('')
  const [reference, setReference] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const code = dialCode(momo, amount)

  if (!momo?.number) return <>
    <p className="form-message warn">Mobile Money payments are being set up. Please try again a little later.</p>
    {onCancel ? <div className="modal-actions"><button type="button" className="secondary" onClick={onCancel}>Close</button></div> : null}
  </>

  const copy = async () => {
    try { await navigator.clipboard.writeText(code); setCopied(true); window.setTimeout(() => setCopied(false), 2500) } catch {}
  }

  const submit = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const response = await fetch(endpoint, { method: 'POST', headers: authHeadersFor(member), body: JSON.stringify({ ...body, phone, reference }) })
      const data = await response.json().catch(() => ({}))
      if (response.status === 409 && data.pass?.status === 'pending') { onPending(data); return }
      if (!response.ok) throw new Error(data.error || 'Your payment details could not be sent. Please try again.')
      if (data.pass?.status === 'pending') { onPending(data); return }
      onActive(data)
    } catch (sendError) {
      setError(sendError.message)
    } finally {
      setBusy(false)
    }
  }

  if (!open) return <div className="momo-start">
    <button type="button" className="primary block" onClick={() => setOpen(true)}>Pay now · {formatFcfa(amount)}</button>
    <p className="pay-secure">Pay with MTN Mobile Money. You never share your PIN with Findam.</p>
    {onCancel ? <button type="button" className="text-button" onClick={onCancel}>{cancelLabel}</button> : null}
  </div>

  return <div className="momo-pay">
    <ol className="momo-steps">
      <li>
        <b>Dial this code on your MTN phone</b>
        <div className="momo-code" aria-label={`Dial code ${code}`}>{code}</div>
        <div className="momo-code-actions">
          <a className="primary" href={`tel:${code.replace(/#/g, '%23')}`}>📞 Dial now</a>
          <button type="button" className="secondary" onClick={copy}>{copied ? 'Copied ✓' : 'Copy code'}</button>
        </div>
        <small>It sends <b>{formatFcfa(amount)}</b> to Findam’s MoMo number <b>{spaced(momo.number)}</b>{momo.name ? <> (<b>{momo.name}</b>)</> : null}. Check that this name appears before you enter your PIN.</small>
        <small className="muted">If the code does not open: dial <b>*126#</b>, choose <b>Transfer money</b>, send {formatFcfa(amount)} to {spaced(momo.number)}.</small>
      </li>
      <li><b>Enter your MoMo PIN to confirm.</b> MTN then sends you an SMS with a <b>transaction ID</b>.</li>
      <li>
        <b>Send us the payment details</b>
        <form className="momo-form" onSubmit={submit}>
          <label>MTN number you paid from
            <input type="tel" inputMode="tel" required value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="6XX XXX XXX" autoComplete="tel" />
          </label>
          <label>Transaction ID from the SMS
            <input required value={reference} onChange={(event) => setReference(event.target.value)} placeholder="e.g. 7845123690" autoComplete="off" spellCheck="false" />
          </label>
          {error ? <p className="form-message warn" role="alert">{error}</p> : null}
          <button className="primary block" disabled={busy}>{busy ? 'Sending…' : 'I have paid'}</button>
        </form>
      </li>
    </ol>
    {onCancel ? <button type="button" className="text-button" onClick={onCancel} disabled={busy}>{cancelLabel}</button> : null}
  </div>
}

// Shown while an admin checks the payment. Asks the server every 15 seconds.
export function MomoWaiting({ member, statusUrl, pending, onDone, onClose }) {
  // Confirmed = no longer pending and not the payment that was just rejected.
  const isDone = (data) => !data.pending && !(data.lastFailed && data.lastFailed.id === pending?.id)
  const [failed, setFailed] = useState('')
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (failed) return undefined
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(statusUrl, { headers: authHeadersFor(member) })
        const data = await response.json()
        if (isDone(data)) { onDone(data); return }
        if (!data.pending) { setFailed(data.lastFailed?.error || 'We could not confirm this payment. Check the transaction ID and send it again, or contact Findam.'); return }
      } catch {}
      setTick((n) => n + 1)
    }, 15000)
    return () => window.clearTimeout(timer)
  }, [tick, failed])

  if (failed) return <div className="momo-wait failed" role="alert">
    <b>Payment not confirmed</b>
    <p>{failed}</p>
    <button type="button" className="primary" onClick={() => onClose(true)}>Try again</button>
  </div>
  return <div className="momo-wait" role="status" aria-live="polite">
    <span className="spinner" aria-hidden="true" />
    <div>
      <b>Thank you. We are checking your payment</b>
      <p>{pending?.amount ? `${formatFcfa(pending.amount)} · ` : ''}transaction ID {pending?.reference || '…'}. This usually takes a few minutes during the day. You can close this window; it unlocks by itself once confirmed.</p>
      <button type="button" className="text-button" onClick={() => onClose(false)}>Close</button>
    </div>
  </div>
}
