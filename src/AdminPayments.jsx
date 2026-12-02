import { useEffect, useState } from 'react'
import { authHeadersFor } from './Refer.jsx'
import { formatFcfa } from './price.js'
import { dialCode } from './MomoPay.jsx'

const WHAT = { room: 'Rooms pass', studio: 'Studio pass', apartment: 'Apartment pass', road: 'Distance from road (add-on)' }
const when = (value) => (value ? new Date(value).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '')
const spaced = (number) => String(number || '').replace(/^(\d{3})(\d{3})(\d{3})$/, '$1 $2 $3')

// Manual MTN MoMo payments: the number customers pay, and the payments waiting to be checked.
export function MomoPanel({ member, onMessage, onError }) {
  const [state, setState] = useState({ loading: true, settings: null, pending: [], recent: [] })
  const [form, setForm] = useState(null)
  const [busy, setBusy] = useState('')

  const load = async () => {
    try {
      const response = await fetch('/api/admin/momo', { headers: authHeadersFor(member) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Could not load payments.')
      setState({ loading: false, ...data })
      setForm((current) => current || { number: data.settings.number, name: data.settings.name, ussd: data.settings.ussd })
    } catch (loadError) {
      setState((current) => ({ ...current, loading: false }))
      onError(loadError.message)
    }
  }
  useEffect(() => {
    load()
    const timer = window.setInterval(load, 30000)
    return () => window.clearInterval(timer)
  }, [member?.token])

  const decide = async (item, action) => {
    if (action === 'reject' && !window.confirm(`Reject the payment with transaction ID ${item.momo_ref}? The customer will be asked to check it and send it again.`)) return
    setBusy(item.id)
    onError('')
    try {
      const response = await fetch(`/api/admin/momo/${item.source}/${item.id}/${action}`, { method: 'POST', headers: authHeadersFor(member) })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || 'Could not update this payment.')
      onMessage(action === 'confirm' ? `Confirmed ${formatFcfa(item.amount)} from ${spaced(item.payer_phone)}. ${item.source === 'road' ? 'Road distances are now on for 48 hours.' : 'The pass is now active.'}` : 'Payment rejected. The customer has been asked to check the transaction ID.')
      await load()
    } catch (decideError) { onError(decideError.message) } finally { setBusy('') }
  }

  const save = async (event) => {
    event.preventDefault()
    setBusy('settings')
    onError('')
    try {
      const response = await fetch('/api/admin/momo/settings', { method: 'POST', headers: authHeadersFor(member), body: JSON.stringify(form) })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || 'Could not save.')
      setForm({ number: data.settings.number, name: data.settings.name, ussd: data.settings.ussd })
      onMessage('Mobile Money details saved. Customers now pay this number.')
      await load()
    } catch (saveError) { onError(saveError.message) } finally { setBusy('') }
  }

  return <div className="momo-admin">
    <h2>Mobile Money payments to check <span>{state.pending.length}</span></h2>
    <p className="muted">Customers pay Findam’s MTN MoMo number with the *126# code, then send their transaction ID. Check the MoMo SMS on the Findam phone: if the same transaction ID and amount arrived, press <b>Confirm</b>. The pass or add-on starts at that moment.</p>
    {state.loading ? <p>Loading payments…</p> : state.pending.length ? state.pending.map((item) => <article key={`${item.source}-${item.id}`} className="momo-claim">
      <div>
        <b>{formatFcfa(item.amount)} · {item.kind === 'upgrade' ? `Upgrade to ${WHAT[item.tier]}` : WHAT[item.tier] || 'Access pass'}</b>
        <p>Transaction ID <code>{item.momo_ref}</code> · from {spaced(item.payer_phone)}</p>
        <small>{item.user_email} · sent {when(item.created_at)}</small>
      </div>
      <div className="admin-actions">
        <button className="primary" type="button" disabled={busy === item.id} onClick={() => decide(item, 'confirm')}>Confirm</button>
        <button className="secondary" type="button" disabled={busy === item.id} onClick={() => decide(item, 'reject')}>Not received</button>
      </div>
    </article>) : <p>No payments are waiting to be checked.</p>}

    {state.recent.length ? <details className="momo-recent">
      <summary>Recent payments ({state.recent.length})</summary>
      <ul>{state.recent.map((item) => <li key={`${item.source}-${item.id}`}>{when(item.created_at)} · {formatFcfa(item.amount)} · {item.kind === 'upgrade' ? 'upgrade' : WHAT[item.tier]} · <code>{item.momo_ref}</code> · {item.user_email} · <b>{item.status === 'failed' ? 'rejected' : 'confirmed'}</b></li>)}</ul>
    </details> : null}

    {form ? <form className="momo-settings" onSubmit={save}>
      <h3>Findam’s MoMo number</h3>
      <label>MTN Mobile Money number<input required type="tel" inputMode="tel" value={form.number} onChange={(event) => setForm({ ...form, number: event.target.value })} placeholder="6XX XXX XXX" /></label>
      <label>Name on the MoMo account<input value={form.name} maxLength="60" onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="As shown when someone pays" /></label>
      <label>Dial code<input value={form.ussd} onChange={(event) => setForm({ ...form, ussd: event.target.value })} placeholder="*126*9*{number}*{amount}#" spellCheck="false" />
        <small>{'{number}'} and {'{amount}'} are filled in for each payment. Example for 10,000 FCFA: <code>{dialCode({ number: form.number.replace(/\D/g, '').slice(-9), ussd: form.ussd }, 10000)}</code>. Test it once from another MTN phone.</small></label>
      <button className="secondary" disabled={busy === 'settings'}>{busy === 'settings' ? 'Saving…' : 'Save'}</button>
    </form> : null}
  </div>
}
