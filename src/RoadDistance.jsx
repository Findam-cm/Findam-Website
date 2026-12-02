import { createContext, useContext, useEffect, useState } from 'react'
import { authHeadersFor } from './Refer.jsx'
import { formatFcfa } from './price.js'

// { active, distances: { [listingId]: { meters, road } } } for the road-distance add-on.
export const RoadContext = createContext({ active: false, distances: {} })

export function formatRoad(distance) {
  if (!distance?.meters) return ''
  const m = distance.meters
  const length = m >= 1000 ? `${(m / 1000).toFixed(m >= 10000 ? 0 : 1)} km` : `${Math.round(m)} m`
  const walk = Math.max(1, Math.round(m / 80))
  return `${length} from the main road · about ${walk} min walk${distance.road ? ` (${distance.road})` : ''}`
}

// Small label used on listing cards and the property page.
export function RoadChip({ listingId, detail = false }) {
  const road = useContext(RoadContext)
  if (!road.active) return null
  const distance = road.distances[String(listingId)]
  if (!distance) return detail ? <span className="road-chip none">Distance from road not measured yet</span> : null
  return <span className="road-chip" title="Distance from the main road">🛣 {detail ? formatRoad(distance) : `${distance.meters >= 1000 ? `${(distance.meters / 1000).toFixed(1)} km` : `${distance.meters} m`} to road`}</span>
}

const NETWORKS = [
  { id: 'MTN', name: 'MTN Mobile Money' },
  { id: 'ORANGE', name: 'Orange Money' },
]

// The question asked before a visitor sees listings, and the separate 1,000 FCFA payment.
export function RoadPrompt({ member, settings, startAtPay = false, onDecline, onActive, onSignIn, onClose }) {
  const [stage, setStage] = useState(startAtPay && member ? 'pay' : 'ask')
  const [service, setService] = useState('')
  const [phone, setPhone] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [waiting, setWaiting] = useState(false)
  const [waited, setWaited] = useState(0)
  const fee = formatFcfa(settings?.fee || 1000)
  const hours = settings?.hours || 48

  useEffect(() => {
    if (!waiting) return undefined
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch('/api/road-pass', { headers: authHeadersFor(member) })
        const data = await response.json()
        if (data.active) { onActive(data); return }
        if (!data.pending) { setWaiting(false); setError(data.lastFailed?.error ? `The payment did not go through: ${data.lastFailed.error}` : 'The payment did not go through. You can try again.'); return }
      } catch {}
      setWaited((n) => n + 5)
    }, 5000)
    return () => window.clearTimeout(timer)
  }, [waiting, waited])

  const yes = () => { if (!member) onSignIn(); else setStage('pay') }

  const pay = async (event) => {
    event.preventDefault()
    if (!service) { setError('Choose MTN Mobile Money or Orange Money.'); return }
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/road-pass', { method: 'POST', headers: authHeadersFor(member), body: JSON.stringify({ service, phone }) })
      const data = await response.json().catch(() => ({}))
      if (response.status === 409 && data.pass?.status === 'pending') { setWaiting(true); return }
      if (!response.ok) throw new Error(data.error || 'The payment could not be started.')
      if (data.pass?.status === 'active') { onActive({ ...settings, active: data.pass }); return }
      if (data.pass?.status === 'failed') throw new Error(`The payment did not go through: ${data.pass.error || 'it was not approved.'}`)
      setWaited(0)
      setWaiting(true)
    } catch (payError) {
      setError(payError.message)
    } finally {
      setBusy(false)
    }
  }

  return <div className="modal-backdrop" onClick={() => { if (!busy && stage === 'pay') onClose() }}>
    <div className="modal road-modal" role="dialog" aria-modal="true" aria-labelledby="road-title" onClick={(event) => event.stopPropagation()}>
      <div className="modal-icon road" aria-hidden="true">🛣</div>
      <h2 id="road-title">See how far each home is from the main road?</h2>
      <p>For <b>{fee}</b>, every listing shows its distance from the main road, with the walking time, for <b>{hours} hours</b> from when you pay. It is a small extra, separate from the access pass.</p>
      {stage === 'ask' ? <div className="modal-actions">
        <button className="primary" autoFocus onClick={yes}>{member ? `Yes, add it · ${fee}` : `Yes · sign in to add it (${fee})`}</button>
        <button className="secondary" onClick={onDecline}>No, thanks</button>
        <p className="pay-secure">If you choose no, distances are not shown on any listing. You can add them later from any home.</p>
      </div> : !settings?.configured ? <>
        <p className="form-message warn">Mobile Money payments are being switched on. Please try again a little later.</p>
        <div className="modal-actions"><button className="secondary" onClick={onClose}>Close</button></div>
      </> : waiting ? <div className="pay-wait compact" role="status" aria-live="polite">
        <span className="spinner" aria-hidden="true" />
        <div><b>Approve the payment on your phone</b><p>Enter your Mobile Money PIN to confirm {fee}. This window updates by itself.</p>
          {waited >= 45 ? <p className="muted">No prompt? Open your Mobile Money menu (MTN: *126#, Orange: #150#) and approve the pending payment.</p> : null}</div>
      </div> : <form className="pay-form" onSubmit={pay}>
        <fieldset className="pay-networks">
          <legend>Pay with</legend>
          {NETWORKS.map((item) => <label key={item.id} className={`network ${item.id.toLowerCase()}${service === item.id ? ' selected' : ''}`}>
            <input type="radio" name="road-network" value={item.id} checked={service === item.id} onChange={() => setService(item.id)} />
            <span className="network-dot" aria-hidden="true" />{item.name}
          </label>)}
        </fieldset>
        <label className="pay-phone">Mobile Money number
          <input type="tel" inputMode="tel" required value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="6XX XXX XXX" autoFocus />
        </label>
        {error ? <p className="form-message warn" role="alert">{error}</p> : null}
        <button className="primary block" disabled={busy}>{busy ? 'Sending the request to your phone…' : `Pay ${fee}`}</button>
        <button type="button" className="text-button" onClick={onClose} disabled={busy}>Not now</button>
      </form>}
      {error && waiting ? <p className="form-message warn" role="alert">{error}</p> : null}
    </div>
  </div>
}
