// Road-distance add-on: a member pays a small separate fee to see every listing's distance from the
// main road for a limited time. It is its own charge, its own table and its own payment, never
// combined with the access pass. Paid by manual MTN Mobile Money (see momo.js) and confirmed by an admin.
//
// Settings (Worker vars or secrets): ROAD_PASS_FCFA (default 1000), ROAD_PASS_HOURS (default 48).
import { readPaymentClaim } from './momo.js'
import { activeRoadPass, createRoadPass, latestRoadPass, momoRefUsed, settleRoadPass } from './db.js'
import { NOT_FOUND_MESSAGE } from './passes.js'

export function roadSettings(env) {
  const fee = Math.round(Number(env.ROAD_PASS_FCFA))
  const hours = Math.round(Number(env.ROAD_PASS_HOURS))
  return {
    fee: Number.isFinite(fee) && fee >= 50 ? fee : 1000,
    hours: Number.isFinite(hours) && hours >= 1 && hours <= 24 * 31 ? hours : 48,
  }
}

export function roadView(pass) {
  if (!pass) return null
  return { id: pass.id, status: pass.status, amount: pass.amount, hours: pass.hours, expiresAt: pass.expires_at, paidAt: pass.paid_at, reference: pass.momo_ref || null, createdAt: pass.created_at, error: pass.last_error }
}

export async function buyRoadPass(env, db, user, { phone, reference }, momo) {
  if (!momo?.number) return { error: 'Mobile Money payments are being set up. Please try again a little later.', status: 503 }
  const current = await activeRoadPass(db, user.id)
  if (current) return { pass: current, alreadyActive: true }
  const claim = readPaymentClaim({ phone, reference })
  if (claim.error) return claim
  const latest = await latestRoadPass(db, user.id)
  if (latest?.status === 'pending') return { error: 'Your last payment is still being checked. You will see it here as soon as it is confirmed.', status: 409, pass: latest }
  if (await momoRefUsed(db, claim.ref)) return { error: 'This transaction ID has already been sent. Each MoMo payment can only be used once.', status: 409 }
  const { fee, hours } = roadSettings(env)
  const trx = `rd${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`
  const pass = await createRoadPass(db, { userId: user.id, email: user.email, amount: fee, hours, trx, service: 'MTN', phone: claim.payer, momoRef: claim.ref })
  return { pass }
}

// Admin decision: 'confirm' starts the 48 hours from now, 'reject' fails the claim.
export async function decideRoadPass(db, pass, action) {
  if (!pass || pass.status !== 'pending') return null
  return settleRoadPass(db, pass.id, action === 'reject' ? 'failed' : 'active', action === 'reject' ? NOT_FOUND_MESSAGE : undefined)
}

// Validates the distance from the main road entered by a landlord or admin:
// metres (1 to 20,000), approximate walking minutes (1 to 300) and an optional road name.
// With `required`, both numbers must be given (new listings).
export function readRoadDistance(meters, minutes, road, required = false) {
  const text = String(meters ?? '').trim()
  const walkText = String(minutes ?? '').trim()
  if (!text && !walkText) return required ? { error: 'Say how far the home is from the main road, in metres and minutes of walking.' } : { value: null }
  const m = Math.round(Number(text.replace(/[^\d.]/g, '')))
  if (!text || !Number.isFinite(m) || m < 1 || m > 20000) return { error: 'Distance from the main road must be between 1 and 20,000 metres.' }
  const w = Math.round(Number(walkText.replace(/[^\d.]/g, '')))
  if (!walkText || !Number.isFinite(w) || w < 1 || w > 300) return { error: 'Enter the approximate walk from the main road in minutes (1 to 300).' }
  return { value: { meters: m, minutes: w, road: String(road || '').trim().slice(0, 80) } }
}
