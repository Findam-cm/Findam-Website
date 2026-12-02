import { createContext, useContext, useState } from 'react'
import { formatFcfa } from './price.js'
import { MomoPay, MomoWaiting } from './MomoPay.jsx'

// { active, distances: { [listingId]: { meters, road } } } for the road-distance add-on.
export const RoadContext = createContext({ active: false, distances: {} })

function lengthText(m) {
  return m >= 1000 ? `${(m / 1000).toFixed(m >= 10000 ? 0 : 1)} km` : `${Math.round(m)} m`
}

// Walking minutes given by the landlord; older entries without them get an estimate (about 80 m a minute).
export function walkMinutes(distance) {
  return distance?.minutes || Math.max(1, Math.round((distance?.meters || 0) / 80))
}

// e.g. "5 m · 3 min walk from the main road (Commercial Avenue)"
export function formatRoad(distance) {
  if (!distance?.meters) return ''
  const w = walkMinutes(distance)
  return `${lengthText(distance.meters)} · ${w} ${w === 1 ? 'minute' : 'minutes'} walk from the main road${distance.road ? ` (${distance.road})` : ''}`
}

// Small label used on listing cards and the property page.
export function RoadChip({ listingId, detail = false }) {
  const road = useContext(RoadContext)
  if (!road.active) return null
  const distance = road.distances[String(listingId)]
  if (!distance) return detail ? <span className="road-chip none">Distance from road not measured yet</span> : null
  return <span className="road-chip" title="Distance from the main road">🛣 {detail ? formatRoad(distance) : `${lengthText(distance.meters)} · ${walkMinutes(distance)} min walk from road`}</span>
}

// The question asked before a visitor sees listings, and the separate 1,000 FCFA payment.
export function RoadPrompt({ member, settings, startAtPay = false, onDecline, onActive, onSignIn, onClose }) {
  const [stage, setStage] = useState(startAtPay && member ? 'pay' : 'ask')
  const [pending, setPending] = useState(settings?.pending || null)
  const fee = formatFcfa(settings?.fee || 1000)
  const hours = settings?.hours || 48

  const yes = () => { if (!member) onSignIn(); else setStage('pay') }

  return <div className="modal-backdrop">
    <div className="modal road-modal" role="dialog" aria-modal="true" aria-labelledby="road-title" onClick={(event) => event.stopPropagation()}>
      <div className="modal-icon road" aria-hidden="true">🛣</div>
      <h2 id="road-title">See how far each home is from the main road?</h2>
      <p>For <b>{fee}</b>, every listing shows its distance from the main road, with the walking time, for <b>{hours} hours</b> from when you pay. It is a small extra, separate from the access pass.</p>
      {stage === 'ask' ? <div className="modal-actions">
        <button className="primary" autoFocus onClick={yes}>{member ? `Yes, add it · ${fee}` : `Yes · sign in to add it (${fee})`}</button>
        <button className="secondary" onClick={onDecline}>No, thanks</button>
        <p className="pay-secure">If you choose no, distances are not shown on any listing. You can add them later from any home.</p>
      </div> : pending
        ? <MomoWaiting member={member} statusUrl="/api/road-pass" pending={pending} onDone={(data) => onActive(data)} onClose={(retry) => (retry ? setPending(null) : onClose())} />
        : <MomoPay member={member} amount={settings?.fee || 1000} momo={settings?.momo} endpoint="/api/road-pass"
          onPending={(data) => setPending(data.pending || data.pass)}
          onActive={(data) => onActive({ ...settings, active: data.pass })}
          onCancel={onClose} />}
    </div>
  </div>
}
