import { useEffect, useState } from 'react'
import { cities } from './data.js'
import { REFERRAL_PROGRAMME as P } from './referral.js'

const EMPTY = { contactName: '', phone: '', city: '', neighbourhood: '', detail: '', referrerPhone: '' }

export function authHeadersFor(member) {
  return member?.token ? { authorization: `Bearer ${member.token}`, 'content-type': 'application/json' } : { 'content-type': 'application/json' }
}

const STATUS = { pending: ['In review', 'pending'], accepted: ['Accepted', 'accepted'], rejected: ['Not accepted', 'rejected'] }

// Text of a referral notice: a tenant paid for a referred landlord's home, or the home was rented.
export function noticeText(notice) {
  const home = `“${notice.title}”${notice.place ? ` in ${notice.place}` : ''}`
  return notice.kind === 'rented'
    ? `${home}, a home of ${notice.landlord || 'a landlord you referred'}, has been rented. You can ask the landlord for your referral reward.`
    : `A tenant has paid on Findam to contact ${notice.landlord || 'a landlord you referred'} about ${home}. You can ask the landlord for your referral reward.`
}

export default function Refer({ member, go }) {
  const [referrals, setReferrals] = useState(null)
  const [notices, setNotices] = useState([])
  const [form, setForm] = useState(EMPTY)
  const [message, setMessage] = useState(null)
  const [busy, setBusy] = useState(false)
  const set = (patch) => setForm((current) => ({ ...current, ...patch }))

  useEffect(() => {
    if (!member?.token) { setReferrals(null); return }
    fetch('/api/account', { headers: authHeadersFor(member) })
      .then((response) => response.ok ? response.json() : Promise.reject())
      .then((payload) => { setReferrals((payload.referrals || []).filter((item) => item.kind === 'landlord')); setNotices(payload.notices || []) })
      .catch(() => setReferrals([]))
  }, [member?.token])

  const submit = async (event) => {
    event.preventDefault()
    if (!member?.token) { go('account'); return }
    setBusy(true)
    setMessage(null)
    try {
      const response = await fetch('/api/referrals', { method: 'POST', headers: authHeadersFor(member), body: JSON.stringify(form) })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error || 'The referral could not be sent.')
      setReferrals((payload.referrals || []).filter((item) => item.kind === 'landlord'))
      setForm((current) => ({ ...EMPTY, referrerPhone: current.referrerPhone }))
      setMessage({ tone: 'ok', text: 'Thank you. We will contact the landlord and list their homes. When a tenant pays to reach one of their homes, we notify you here so you can ask the landlord for your reward.' })
    } catch (error) {
      setMessage({ tone: 'warn', text: error.message })
    } finally {
      setBusy(false)
    }
  }

  return <section className="shell section">
    <p className="kicker">{P.name.toUpperCase()}</p>
    <h1 className="page-title">Refer a landlord to Findam</h1>
    <p className="lead refer-lead">{P.promise}</p>
    {P.reward ? <p className="reward-line">{P.reward}</p> : null}

    <ol className="programme-steps" aria-label="How the referral programme works">
      {P.steps.map(([title, text], index) => <li key={title}><span className="step-no">{index + 1}</span><div><b>{title}</b><p>{text}</p></div></li>)}
    </ol>

    <div className="refer-layout">
      <form className="refer-form" onSubmit={submit}>
        <fieldset>
          <legend>The landlord</legend>
          <div className="field-grid">
            <label>Landlord’s name<input required minLength="2" value={form.contactName} onChange={(event) => set({ contactName: event.target.value })} placeholder="e.g. Mr. Ndi" /></label>
            <label>Landlord’s phone<input required type="tel" inputMode="tel" value={form.phone} onChange={(event) => set({ phone: event.target.value })} placeholder="+237 6XX XXX XXX" /></label>
            <label>City<select required value={form.city} onChange={(event) => set({ city: event.target.value })}><option value="">Choose a city</option>{cities.map((city) => <option key={city}>{city}</option>)}</select></label>
            <label>Neighbourhood<input required minLength="2" value={form.neighbourhood} onChange={(event) => set({ neighbourhood: event.target.value })} placeholder="e.g. Molyko" /></label>
            <label className="span-2">What homes do they have? (optional)<textarea value={form.detail} onChange={(event) => set({ detail: event.target.value })} placeholder="e.g. Six self-contained rooms and a two-bedroom apartment near the junction" /></label>
          </div>
        </fieldset>
        <fieldset>
          <legend>You</legend>
          <div className="field-grid">
            <label className="span-2">Your phone number<input required type="tel" inputMode="tel" value={form.referrerPhone} onChange={(event) => set({ referrerPhone: event.target.value })} placeholder="6XX XXX XXX" autoComplete="tel" /><small>So Findam can contact you about this referral. It is not shown on the site.</small></label>
          </div>
        </fieldset>
        {message ? <p className={`form-message ${message.tone}`} role="status">{message.text}</p> : null}
        {member
          ? <button className="primary block" disabled={busy}>{busy ? 'Sending…' : 'Refer this landlord'}</button>
          : <button type="button" className="primary block" onClick={() => go('account')}>Create an account or sign in to refer</button>}
      </form>

      <aside className="refer-side">
        <h3>Programme rules</h3>
        <ul className="ticks">{P.rules.map((rule) => <li key={rule}>{rule}</li>)}</ul>
        {P.termsUrl ? <a className="secondary terms-link" href={P.termsUrl} target="_blank" rel="noreferrer">Read the full programme terms</a> : null}
        {member ? <>
          <h3>Your referral notifications</h3>
          {notices.length ? <ul className="notice-list">{notices.map((notice) => <li key={notice.id} className={notice.seen ? '' : 'unseen'}>
            <span aria-hidden="true">{notice.kind === 'rented' ? '🏠' : '💰'}</span>
            <div><p>{noticeText(notice)}</p><small>{new Date(notice.createdAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small></div>
          </li>)}</ul> : <p className="muted">When a tenant pays to reach a home of a landlord you referred, you will be told here and on the bell.</p>}
          <h3>Landlords you referred</h3>
          {referrals === null ? <p className="muted">Loading…</p> : referrals.length ? <ul className="referral-list">{referrals.map((item) => {
            const [label, tone] = STATUS[item.status] || STATUS.pending
            return <li key={item.id} className="referral-item">
              <span><b>{item.contact_name}</b> · {item.neighbourhood}, {item.city}</span>
              <span className={`status-pill ${tone}`}>{label}</span>
            </li>
          })}</ul> : <p className="muted">No referrals yet. Your first one will appear here.</p>}
        </> : null}
      </aside>
    </div>
  </section>
}
