import { Suspense, lazy, useEffect, useState } from 'react'
import { authHeadersFor } from './Refer.jsx'
import { priceLine } from './price.js'
import { MomoPanel } from './AdminPayments.jsx'
import { formatRoad } from './RoadDistance.jsx'

const LocationPicker = lazy(() => import('./LocationPicker.jsx'))

// Lets the admin pin a listing's exact house. Visitors only ever see the pin.
function PinEditor({ item, member, onSaved, onError }) {
  const [open, setOpen] = useState(false)
  const [point, setPoint] = useState(item.exact && item.lat != null ? { lat: item.lat, lng: item.lng } : null)
  const [saving, setSaving] = useState(false)
  // Public listing data no longer includes the exact pin, so fetch it (admins are always allowed).
  useEffect(() => {
    if (!open || !item.exact || point) return
    fetch(`/api/listings/${encodeURIComponent(item.id)}/details`, { headers: authHeadersFor(member) })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => { if (data?.exact && data.lat != null) setPoint({ lat: data.lat, lng: data.lng }) })
      .catch(() => {})
  }, [open])
  const save = async (clear) => {
    setSaving(true)
    onError('')
    try {
      const response = await fetch(`/api/admin/listings/${encodeURIComponent(item.id)}/location`, {
        method: 'POST',
        headers: authHeadersFor(member),
        body: JSON.stringify(clear ? { clear: true } : point),
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error || 'The location could not be saved.')
      setOpen(false)
      await onSaved(clear ? `Exact pin removed from "${item.title}".` : `Exact location saved for "${item.title}".`)
    } catch (saveError) {
      onError(saveError.message)
    } finally {
      setSaving(false)
    }
  }
  return <div className="pin-editor">
    <span className={`status-pill ${item.exact ? 'live' : 'pending'}`}>{item.exact ? 'Exact pin set' : 'Neighbourhood only'}</span>
    <button type="button" className="text-button" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? 'Close map' : item.exact ? 'Move pin' : 'Set exact location'}</button>
    {open ? <div className="pin-panel">
      <Suspense fallback={<p className="muted">Loading the map…</p>}><LocationPicker value={point} onChange={setPoint} city={item.city} /></Suspense>
      <div className="pin-actions">
        <button type="button" className="primary" disabled={!point || saving} onClick={() => save(false)}>{saving ? 'Saving…' : 'Save location'}</button>
        {item.exact ? <button type="button" className="secondary" disabled={saving} onClick={() => save(true)}>Use neighbourhood only</button> : null}
      </div>
    </div> : null}
  </div>
}

// Distance from the main road (shown only to visitors who pay the separate road-distance add-on).
function RoadEditor({ item, current, member, onSaved, onError }) {
  const [meters, setMeters] = useState(current?.meters ? String(current.meters) : '')
  const [minutes, setMinutes] = useState(current?.minutes ? String(current.minutes) : '')
  const [road, setRoad] = useState(current?.road || '')
  const [busy, setBusy] = useState(false)
  useEffect(() => { setMeters(current?.meters ? String(current.meters) : ''); setMinutes(current?.minutes ? String(current.minutes) : ''); setRoad(current?.road || '') }, [current?.meters, current?.minutes, current?.road])
  const save = async (clear) => {
    setBusy(true)
    onError('')
    try {
      const response = await fetch(`/api/admin/listings/${encodeURIComponent(item.id)}/road`, { method: 'POST', headers: authHeadersFor(member), body: JSON.stringify(clear ? { clear: true } : { meters, minutes, road }) })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error || 'The distance could not be saved.')
      await onSaved(clear ? `Distance from the road removed for "${item.title}".` : `"${item.title}": ${formatRoad(payload.roadDistance)}.`)
    } catch (saveError) { onError(saveError.message) } finally { setBusy(false) }
  }
  return <form className="road-edit" onSubmit={(event) => { event.preventDefault(); save(false) }}>
    <span>🛣 Distance from the main road (paid add-on)</span>
    <input type="number" inputMode="numeric" min="1" max="20000" required value={meters} onChange={(event) => setMeters(event.target.value)} placeholder="metres" aria-label="Metres to the main road" />
    <input type="number" inputMode="numeric" min="1" max="300" required value={minutes} onChange={(event) => setMinutes(event.target.value)} placeholder="min walk" aria-label="Minutes of walking from the main road" />
    <input maxLength="80" value={road} onChange={(event) => setRoad(event.target.value)} placeholder="Road name (optional)" aria-label="Road name" />
    <button className="secondary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
    {current ? <button type="button" className="text-button" disabled={busy} onClick={() => save(true)}>Remove</button> : null}
  </form>
}

export default function Admin({ member, authReady, access, onPublished }) {
  const [roadDistances, setRoadDistances] = useState({})
  const [referrals, setReferrals] = useState([])
  const [listings, setListings] = useState([])
  const [published, setPublished] = useState([])
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const headers = authHeadersFor(member)
      const [referralResponse, listingResponse, publicResponse] = await Promise.all([
        fetch('/api/admin/referrals', { headers }),
        fetch('/api/admin/listings', { headers }),
        fetch('/api/listings'),
      ])
      const [referralPayload, listingPayload, publicPayload] = await Promise.all([
        referralResponse.json(),
        listingResponse.json(),
        publicResponse.json().catch(() => ({})),
      ])
      if (!referralResponse.ok) throw new Error(referralPayload.error || 'Could not load referral reviews.')
      if (!listingResponse.ok) throw new Error(listingPayload.error || 'Could not load listing reviews.')
      setReferrals(referralPayload.referrals || [])
      setListings(listingPayload.listings || [])
      setPublished(publicPayload.listings || [])
      fetch('/api/road-distances', { headers }).then((response) => response.ok ? response.json() : {}).then((payload) => setRoadDistances(payload.distances || {})).catch(() => {})
      setRefreshKey((n) => n + 1)
    } catch (loadError) {
      setError(loadError.message || 'The admin dashboard could not be loaded.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (access === 'admin') load()
  }, [member?.token, access])

  const setAvailable = async (item) => {
    setBusy(String(item.id))
    setMessage('')
    setError('')
    try {
      const response = await fetch(`/api/listings/${encodeURIComponent(item.id)}/availability`, {
        method: 'POST',
        headers: authHeadersFor(member),
        body: JSON.stringify({ available: item.available === false }),
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error || 'The listing could not be updated.')
      setMessage(payload.available ? `"${item.title}" is available again.` : `"${item.title}" is marked as taken and hidden from search.`)
      await load()
      await onPublished?.()
    } catch (updateError) {
      setError(updateError.message || 'The listing could not be updated.')
    } finally {
      setBusy('')
    }
  }

  const review = async (kind, id, decision) => {
    const endpoint = kind === 'listing' ? 'listings' : 'referrals'
    setBusy(id)
    setMessage('')
    setError('')
    try {
      const response = await fetch(`/api/admin/${endpoint}/${encodeURIComponent(id)}`, {
        method: 'POST',
        headers: authHeadersFor(member),
        body: JSON.stringify({ decision }),
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error || 'The review could not be saved.')
      setMessage(kind === 'listing'
        ? decision === 'accepted' ? 'Listing accepted and published.' : 'Listing declined and kept off the public site.'
        : decision === 'accepted' ? 'Landlord referral accepted. Remember to reward the referrer when the landlord’s homes are let.' : 'Landlord referral declined.')
      await load()
      if (kind === 'listing' && decision === 'accepted') {
        try {
          await onPublished?.()
        } catch (refreshError) {
          setError(`The listing was published, but the public listings could not be refreshed: ${refreshError.message}`)
        }
      }
    } catch (reviewError) {
      setError(reviewError.message || 'The review could not be saved.')
    } finally {
      setBusy('')
    }
  }

  return <section className="shell section">
    <p className="kicker">ADMINISTRATION</p>
    <h1 className="page-title">Admin dashboard</h1>
    <p className="lead">This area is for the Findam team.</p>
    {!authReady || access === 'checking' ? <p role="status">Checking your access…</p> : !member ? (
      <div className="admin-setup">
        <h2>Sign in to continue</h2>
        <p>Sign in with the Findam administrator account to review listings and referrals.</p>
        <button className="primary" onClick={() => { window.location.href = '/account?mode=signin' }}>Sign in</button>
      </div>
    ) : access === 'unavailable' ? (
      <div className="admin-setup" role="alert">
        <h2>We could not check your access</h2>
        <p>Please reload the page in a moment.</p>
      </div>
    ) : access !== 'admin' ? (
      <div className="admin-setup" role="status">
        <h2>This page is for administrators</h2>
        <p>You are signed in as {member.email}, which does not have administrator access.</p>
        <button className="secondary" onClick={() => { window.location.href = '/homes' }}>Browse homes</button>
      </div>
    ) : (
      <>
        <div className="admin-toolbar">
          <p>Signed in as <b>{member.email}</b></p>
          <button className="secondary" type="button" disabled={loading} onClick={load}>{loading ? 'Refreshing…' : 'Refresh queues'}</button>
        </div>
        {message ? <p className="admin-message" role="status">{message}</p> : null}
        {error ? <p className="admin-error" role="alert">{error}</p> : null}
        <div className="admin-queue">
          <MomoPanel member={member} onMessage={setMessage} onError={setError} />
          <h2>Listings waiting for review <span>{listings.length}</span></h2>
          {loading && !listings.length ? <p>Loading listings…</p> : listings.length ? listings.map((item) => <article key={item.id}>
            <div>
              <b>{item.title}</b>
              <p>{item.neighbourhood}, {item.city} · {item.type} · {priceLine(item)}{item.beds ? ` · ${item.beds} beds` : ''}</p>
              <p>{item.phone}</p>
              <small>Submitted by {item.submittedEmail || 'unknown account'}</small>
              {item.description ? <p>{item.description}</p> : null}
              {item.roadDistance?.meters ? <p>🛣 {formatRoad(item.roadDistance)}</p> : null}
              {item.photos?.length ? <div className="admin-photos">{item.photos.map((src) => <a key={src} href={src} target="_blank" rel="noreferrer"><img src={src} alt="" loading="lazy" /></a>)}</div> : null}
              <PinEditor item={item} member={member} onSaved={async (text) => { setMessage(text); await load(); await onPublished?.() }} onError={setError} />
            </div>
            <div className="admin-actions">
              <button className="primary" type="button" disabled={busy === item.id} onClick={() => review('listing', item.id, 'accepted')}>Accept</button>
              <button className="secondary" type="button" disabled={busy === item.id} onClick={() => review('listing', item.id, 'rejected')}>Decline</button>
            </div>
          </article>) : <p>No property listings are waiting for review.</p>}

          <h2>Landlord referrals waiting for review <span>{referrals.length}</span></h2>
          {loading && !referrals.length ? <p>Loading referrals…</p> : referrals.length ? referrals.map((item) => <article key={item.id}>
            <div>
              <b>{item.kind === 'landlord' ? 'Landlord' : 'Property'} · {item.contact_name}</b>
              <p>{item.neighbourhood}, {item.city} · {item.phone}</p>
              <p>{item.detail}</p>
              <small>Referred by {item.user_email}{item.referrer_phone ? ` · ${item.referrer_phone}` : ''}</small>
            </div>
            <div className="admin-actions">
              <button className="primary" type="button" disabled={busy === item.id} onClick={() => review('referral', item.id, 'accepted')}>Accept</button>
              <button className="secondary" type="button" disabled={busy === item.id} onClick={() => review('referral', item.id, 'rejected')}>Decline</button>
            </div>
          </article>) : <p>No referrals are waiting for review.</p>}

          <p className="muted">Referral rewards are paid by landlords directly to the people who referred them. Findam only notifies the referrer automatically when a tenant pays to unlock one of that landlord’s homes, or when the home is marked as taken.</p>

          <h2>Published homes <span>{published.length}</span></h2>
          <p className="muted">Mark a home as taken once it is rented or sold. It disappears from search and alerts, and its contact closes.</p>
          {published.map((item) => <article key={item.id}>
            <div>
              <b>{item.title}{item.sample ? ' (sample)' : ''}</b>
              <p>{item.neighbourhood}, {item.city} · {priceLine(item)}</p>
              <span className={`status-pill ${item.available === false ? 'taken' : 'live'}`}>{item.available === false ? 'Taken' : 'Available'}</span>
              <PinEditor item={item} member={member} onSaved={async (text) => { setMessage(text); await load(); await onPublished?.() }} onError={setError} />
              <RoadEditor item={item} current={roadDistances[String(item.id)]} member={member} onSaved={async (text) => { setMessage(text); await load(); await onPublished?.() }} onError={setError} />
              <label className="category-edit">Kind of home (decides the pass price)
                <select value={item.category || 'room'} disabled={busy === `cat-${item.id}`} onChange={async (event) => {
                  const category = event.target.value
                  setBusy(`cat-${item.id}`)
                  setError('')
                  try {
                    const response = await fetch(`/api/admin/listings/${encodeURIComponent(item.id)}/category`, { method: 'POST', headers: authHeadersFor(member), body: JSON.stringify({ category }) })
                    const payload = await response.json().catch(() => ({}))
                    if (!response.ok) throw new Error(payload.error || 'The category could not be saved.')
                    setMessage(`"${item.title}" is now listed as ${category === 'room' ? 'a room' : category === 'studio' ? 'a studio' : 'an apartment'}.`)
                    await load()
                    await onPublished?.()
                  } catch (categoryError) { setError(categoryError.message) } finally { setBusy('') }
                }}>
                  <option value="room">Room / self-contained (Rooms pass)</option>
                  <option value="studio">Studio (Studio pass)</option>
                  <option value="apartment">Apartment / house (Apartment pass)</option>
                </select>
              </label>
            </div>
            <div className="admin-actions">
              <button className={item.available === false ? 'primary' : 'secondary'} type="button" disabled={busy === String(item.id)} onClick={() => setAvailable(item)}>{busy === String(item.id) ? 'Saving…' : item.available === false ? 'Mark available' : 'Mark as taken'}</button>
            </div>
          </article>)}
        </div>
      </>
    )}
  </section>
}
