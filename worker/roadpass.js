// Road-distance add-on: a member pays a small separate fee (MeSomb collect) to see every listing's
// distance from the main road for a limited time. It is its own charge, its own table and its own
// MeSomb product line, never combined with the access pass.
//
// Settings (Worker vars or secrets): ROAD_PASS_FCFA (default 1000), ROAD_PASS_HOURS (default 48).
import { checkTransactions, collect, localNumber, mesombConfigured, transactionStatus } from './mesomb.js'
import { activeRoadPass, createRoadPass, latestRoadPass, settleRoadPass } from './db.js'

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
  return { id: pass.id, status: pass.status, amount: pass.amount, hours: pass.hours, expiresAt: pass.expires_at, paidAt: pass.paid_at, error: pass.last_error }
}

async function applyResult(db, pass, status, message) {
  if (status === 'SUCCESS') return (await settleRoadPass(db, pass.id, 'active')) || pass
  if (status === 'FAILED') return (await settleRoadPass(db, pass.id, 'failed', message || 'The payment was not approved.')) || pass
  return pass
}

export async function buyRoadPass(env, db, user, { service, phone }) {
  if (!mesombConfigured(env)) return { error: 'Mobile Money payments are not switched on yet. Please try again later.', status: 503 }
  const payer = localNumber(phone)
  if (!payer) return { error: 'Enter a Cameroon Mobile Money number, for example 677 12 34 56.', status: 400 }
  if (service !== 'MTN' && service !== 'ORANGE') return { error: 'Choose MTN Mobile Money or Orange Money.', status: 400 }
  const current = await activeRoadPass(db, user.id)
  if (current) return { pass: current, alreadyActive: true }
  const pending = await latestRoadPass(db, user.id)
  if (pending?.status === 'pending' && Date.now() - Date.parse(pending.created_at) < 3 * 60 * 1000) {
    return { error: 'A payment is already waiting for your approval. Check your phone.', status: 409, pass: pending }
  }
  const { fee, hours } = roadSettings(env)
  const trx = `rd${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`
  const pass = await createRoadPass(db, { userId: user.id, email: user.email, amount: fee, hours, trx, service, phone: payer })
  const result = await collect(env, {
    amount: fee,
    service,
    payer,
    trxID: trx,
    products: [{ name: `Findam distance from road (${hours} hours)`, category: 'Road distance add-on', quantity: 1, amount: fee }],
  })
  if (!result.ok) {
    if (result.status >= 400 && result.status < 500) return { pass: await applyResult(db, pass, 'FAILED', result.error) }
    return { pass: (await settleRoadPass(db, pass.id, 'pending', result.error)) || pass }
  }
  return { pass: await applyResult(db, pass, transactionStatus(result.data), result.data?.message || result.data?.transaction?.message) }
}

export async function refreshRoadPass(env, db, pass) {
  if (!pass || pass.status !== 'pending' || !mesombConfigured(env)) return pass
  const result = await checkTransactions(env, [pass.trx])
  if (!result.ok) return pass
  const list = Array.isArray(result.data) ? result.data : result.data?.results || []
  const found = list.find((item) => [item.trxID, item.external_id, item.reference].includes(pass.trx)) || (list.length === 1 ? list[0] : null)
  if (!found) {
    if (Date.now() - Date.parse(pass.created_at) > 15 * 60 * 1000) return (await settleRoadPass(db, pass.id, 'failed', 'The payment was not completed.')) || pass
    return pass
  }
  return applyResult(db, pass, transactionStatus(found), found.message)
}

// Validates a distance entered by a landlord or admin: metres (1 to 20,000) and an optional road name.
export function readRoadDistance(meters, road) {
  const text = String(meters ?? '').trim()
  if (!text) return { value: null }
  const m = Math.round(Number(text.replace(/[^\d.]/g, '')))
  if (!Number.isFinite(m) || m < 1 || m > 20000) return { error: 'Distance to the main road must be between 1 and 20,000 metres.' }
  return { value: { meters: m, road: String(road || '').trim().slice(0, 80) } }
}
