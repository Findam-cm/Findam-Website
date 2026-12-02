import { useEffect, useRef, useState } from 'react'
import { formatFcfa } from './price.js'
import { MomoPay, MomoWaiting } from './MomoPay.jsx'

export function timeLeft(expiresAt, now = Date.now()) {
  const ms = Date.parse(expiresAt || '') - now
  if (!(ms > 0)) return null
  const minutes = Math.ceil(ms / 60000)
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return h ? `${h} h ${String(m).padStart(2, '0')} min` : `${m} min`
}

// Re-renders every 30 seconds so countdowns stay current, and tells the app when a pass runs out.
export function useClock(expiresAt, onExpire) {
  const [now, setNow] = useState(Date.now())
  const fired = useRef(false)
  useEffect(() => {
    fired.current = false
    if (!expiresAt) return undefined
    const tick = () => {
      const current = Date.now()
      setNow(current)
      if (!fired.current && Date.parse(expiresAt) <= current) { fired.current = true; onExpire?.() }
    }
    const timer = window.setInterval(tick, 30000)
    const ms = Date.parse(expiresAt) - Date.now()
    const exact = ms > 0 && ms < 2 ** 31 ? window.setTimeout(tick, ms + 500) : null
    return () => { window.clearInterval(timer); if (exact) window.clearTimeout(exact) }
  }, [expiresAt])
  return now
}

const TIERS = [
  { id: 'room', name: 'Rooms pass', covers: 'Rooms and self-contained units' },
  { id: 'studio', name: 'Studio pass', covers: 'Studios, rooms and self-contained units' },
  { id: 'apartment', name: 'Apartment pass', covers: 'Apartments, houses and everything smaller' },
]
const RANK = { room: 1, studio: 2, apartment: 3 }

// mode 'buy': choose a level (levels below `minTier` are hidden). mode 'upgrade': pay the difference to raise a pass.
export function PassModal({ member, settings, onClose, onActive, minTier = 'room', mode = 'buy', upgradeFrom }) {
  const fees = settings?.fees || { room: settings?.fee || 10000, studio: 15000, apartment: 20000 }
  const options = TIERS.filter((tier) => RANK[tier.id] >= RANK[minTier] && (mode !== 'upgrade' || RANK[tier.id] > RANK[upgradeFrom || 'room']))
  const [tier, setTier] = useState(options[0]?.id || 'room')
  const price = mode === 'upgrade' ? Math.max(0, fees[tier] - fees[upgradeFrom || 'room']) : fees[tier]
  const [pending, setPending] = useState(settings?.pending || null)

  useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const hours = settings?.hours || 48
  const homes = settings?.homes || 4
  return <div className="modal-backdrop">
    <div className="modal pass-modal" role="dialog" aria-modal="true" aria-labelledby="pass-title" onClick={(event) => event.stopPropagation()}>
      <button type="button" className="modal-x" onClick={onClose} aria-label="Close">×</button>
      <div className="modal-icon lock" aria-hidden="true">🔓</div>
      <h2 id="pass-title">{mode === 'upgrade' ? 'Upgrade your pass' : `Unlock ${homes} homes for ${hours} hours`}</h2>
      <p>{mode === 'upgrade'
        ? <>Pay only the difference to raise your pass. The homes you already unlocked stay unlocked, and your pass keeps the same end time.</>
        : <>Choose up to <b>{homes} homes</b> you like best and see each landlord’s phone number and the exact location of the house. After {hours} hours, all of them lock again.</>}</p>
      <div className="tier-options" role="radiogroup" aria-label="Pass level">
        {options.map((item) => <label key={item.id} className={`tier${tier === item.id ? ' selected' : ''}`}>
          <input type="radio" name="pass-tier" value={item.id} checked={tier === item.id} onChange={() => setTier(item.id)} />
          <span className="tier-name">{item.name}</span>
          <span className="tier-price">{formatFcfa(mode === 'upgrade' ? Math.max(0, fees[item.id] - fees[upgradeFrom || 'room']) : fees[item.id])}{mode === 'upgrade' ? ' more' : ''}</span>
          <span className="tier-covers">{item.covers}{mode === 'upgrade' ? '' : ` · ${homes} homes · ${hours} h`}</span>
        </label>)}
      </div>
      {pending
        ? <MomoWaiting member={member} statusUrl="/api/pass" pending={pending} onDone={(data) => onActive(data)} onClose={(retry) => (retry ? setPending(null) : onClose())} />
        : <MomoPay key={tier} member={member} amount={price} momo={settings?.momo} endpoint="/api/pass" body={{ tier, upgrade: mode === 'upgrade' }}
          onPending={(data) => setPending(data.pending || data.pass)}
          onActive={(data) => onActive({ ...settings, active: data.active || null })} />}
      <p className="pay-secure">Once your payment is confirmed, open a home and press “Unlock this home”.</p>
    </div>
  </div>
}
