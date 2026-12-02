// Access pass: a member pays once with MTN Mobile Money and can then unlock the contact and exact
// location of up to N homes of their choice, until the pass expires.
//
// Payments are manual for now (see momo.js): the member dials the *126# code, sends us the MoMo
// transaction ID, and the pass starts when an admin confirms the money arrived.
//
// Levels (see src/category.js): Rooms 10,000 / Studio 15,000 / Apartment 20,000 FCFA by default.
// A pass covers its own category and smaller ones; it can be upgraded later by paying the difference.
//
// Settings (Worker vars or secrets): ACCESS_PASS_FCFA, ACCESS_PASS_STUDIO_FCFA, ACCESS_PASS_APARTMENT_FCFA,
// ACCESS_PASS_HOURS (default 48), ACCESS_PASS_HOMES (default 4).
import { readPaymentClaim } from './momo.js'
import { activePassesWithHomes, applyUpgrade, createPass, latestPass, momoRefUsed, settlePass } from './db.js'
import { CATEGORIES, passFees } from '../src/category.js'

export function passSettings(env) {
  const hours = Math.round(Number(env.ACCESS_PASS_HOURS))
  const homes = Math.round(Number(env.ACCESS_PASS_HOMES))
  const fees = passFees(env)
  return {
    fee: fees.room,
    fees,
    hours: Number.isFinite(hours) && hours >= 1 && hours <= 24 * 31 ? hours : 48,
    homes: Number.isFinite(homes) && homes >= 1 && homes <= 100 ? homes : 4,
  }
}

export function passView(pass) {
  if (!pass) return null
  return { id: pass.id, status: pass.status, kind: pass.kind, tier: pass.tier, amount: pass.amount, hours: pass.hours, maxHomes: pass.max_homes, expiresAt: pass.expires_at, paidAt: pass.paid_at, reference: pass.momo_ref || null, createdAt: pass.created_at, error: pass.last_error }
}

// Summary of everything the member can see right now: unlocked homes, free slots per level, and when passes end.
export async function passSummary(db, userId) {
  const passes = await activePassesWithHomes(db, userId)
  if (!passes.length) return null
  const list = passes.map((p) => ({ id: p.id, tier: p.tier, expiresAt: p.expires_at, homes: p.homes || [], maxHomes: p.max_homes, free: Math.max(0, p.max_homes - (p.homes || []).length) }))
  // Free slots that can open a home of each category (a higher level also opens smaller homes).
  const slotsFor = {}
  for (const [category, info] of Object.entries(CATEGORIES)) slotsFor[category] = list.filter((p) => (CATEGORIES[p.tier]?.rank || 1) >= info.rank).reduce((sum, p) => sum + p.free, 0)
  const best = list.reduce((top, p) => ((CATEGORIES[p.tier]?.rank || 1) > (CATEGORIES[top]?.rank || 1) ? p.tier : top), 'room')
  return {
    status: 'active',
    homes: list.flatMap((p) => p.homes),
    slotsLeft: list.reduce((sum, p) => sum + p.free, 0),
    slotsFor,
    maxHomes: list.reduce((sum, p) => sum + p.maxHomes, 0),
    tier: best,
    expiresAt: list[list.length - 1].expiresAt,
    passes: list,
  }
}

export const NOT_FOUND_MESSAGE = 'We could not find this Mobile Money payment. Check the transaction ID in your MoMo SMS and send it again, or contact Findam.'

// Checks done before any payment claim: payment number set, valid details, nothing already waiting,
// and a transaction ID that has not been used before.
async function checkClaim(db, momo, input, latest) {
  if (!momo?.number) return { error: 'Mobile Money payments are being set up. Please try again a little later.', status: 503 }
  const claim = readPaymentClaim(input)
  if (claim.error) return claim
  if (latest?.status === 'pending') return { error: 'Your last payment is still being checked. You will see it here as soon as it is confirmed.', status: 409, pass: latest }
  if (await momoRefUsed(db, claim.ref)) return { error: 'This transaction ID has already been sent. Each MoMo payment can only be used once.', status: 409 }
  return claim
}

export async function buyPass(env, db, user, { phone, reference, tier }, momo) {
  const level = CATEGORIES[tier] ? tier : 'room'
  // Do not take a payment while the member still has free home slots at this level or higher.
  const current = await passSummary(db, user.id)
  if (current && current.slotsFor[level] > 0) return { pass: { status: 'active', expires_at: current.expiresAt }, alreadyActive: true }
  const claim = await checkClaim(db, momo, { phone, reference }, await latestPass(db, user.id))
  if (claim.error) return claim
  const { fees, hours, homes } = passSettings(env)
  const trx = `ap${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`
  const pass = await createPass(db, { userId: user.id, email: user.email, amount: fees[level], hours, maxHomes: homes, tier: level, kind: 'pass', trx, service: 'MTN', phone: claim.payer, momoRef: claim.ref })
  return { pass }
}

// Raises an active pass (one with free slots) to a higher level for the price difference.
export async function upgradePass(env, db, user, { phone, reference, tier }, momo) {
  if (!CATEGORIES[tier] || tier === 'room') return { error: 'Choose the Studio or Apartment pass.', status: 400 }
  const current = await passSummary(db, user.id)
  const target = current?.passes.filter((p) => p.free > 0 && (CATEGORIES[p.tier]?.rank || 1) < CATEGORIES[tier].rank).sort((a, b) => Date.parse(b.expiresAt) - Date.parse(a.expiresAt))[0]
  if (!target) return { error: 'You have no pass with free homes to upgrade. Buy a new pass instead.', status: 409 }
  const { fees } = passSettings(env)
  const amount = Math.max(0, fees[tier] - fees[target.tier])
  if (amount < 50) return { error: 'This upgrade has no price difference.', status: 400 }
  const claim = await checkClaim(db, momo, { phone, reference }, await latestPass(db, user.id))
  if (claim.error) return claim
  const trx = `up${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`
  const upgrade = await createPass(db, { userId: user.id, email: user.email, amount, hours: 0, maxHomes: 0, tier, kind: 'upgrade', upgrades: target.id, trx, service: 'MTN', phone: claim.payer, momoRef: claim.ref })
  return { pass: upgrade }
}

// Admin decision on a payment claim: 'confirm' starts the pass (or applies the upgrade), 'reject' fails it.
export async function decidePass(db, pass, action) {
  if (!pass || pass.status !== 'pending') return null
  if (action === 'reject') return settlePass(db, pass.id, 'failed', NOT_FOUND_MESSAGE)
  if (pass.kind === 'upgrade') {
    const applied = await applyUpgrade(db, pass.id)
    return applied ? { ...pass, status: 'applied' } : null
  }
  return settlePass(db, pass.id, 'active')
}
