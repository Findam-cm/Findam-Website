import { neon } from '@neondatabase/serverless'

let readyFor = ''

export function databaseName(databaseUrl) {
  const path = String(databaseUrl || '').split('?')[0]
  return path.split('/').pop() || 'neondb'
}

function client(databaseUrl) {
  return neon(databaseUrl, { fetchOptions: { signal: AbortSignal.timeout(20000) } })
}

export async function checkPostgres(databaseUrl) {
  if (!databaseUrl) return 'missing'
  try {
    const sql = client(databaseUrl)
    await ensureTables(sql, databaseUrl)
    await sql`SELECT 1 AS ok`
    return 'connected'
  } catch {
    return 'unavailable'
  }
}

async function ensureTables(sql, databaseUrl) {
  if (readyFor === databaseUrl) return
  await sql`
    CREATE TABLE IF NOT EXISTS users (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      email text UNIQUE NOT NULL,
      password_hash text NOT NULL,
      name text NOT NULL,
      role text NOT NULL DEFAULT 'seeker',
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `
  await sql`
    CREATE TABLE IF NOT EXISTS sessions (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
      token_hash text UNIQUE NOT NULL,
      expires_at timestamptz NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `
  await sql`
    CREATE TABLE IF NOT EXISTS activity (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      note text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `
  await sql`
    CREATE TABLE IF NOT EXISTS referrals (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id text NOT NULL,
      user_email text NOT NULL,
      kind text NOT NULL,
      contact_name text NOT NULL,
      phone text NOT NULL,
      phone_key text NOT NULL,
      city text NOT NULL,
      neighbourhood text NOT NULL,
      detail text NOT NULL DEFAULT '',
      credits int NOT NULL,
      status text NOT NULL DEFAULT 'pending',
      created_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (kind, phone_key)
    )
  `
  await sql`
    CREATE TABLE IF NOT EXISTS credit_ledger (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id text NOT NULL,
      delta int NOT NULL,
      reason text NOT NULL,
      referral_id uuid REFERENCES referrals (id),
      listing_id text,
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `
  await sql`
    CREATE TABLE IF NOT EXISTS listing_unlocks (
      user_id text NOT NULL,
      listing_id text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (user_id, listing_id)
    )
  `
  await sql`ALTER TABLE referrals ADD COLUMN IF NOT EXISTS referrer_phone text NOT NULL DEFAULT ''`
  await sql`
    CREATE TABLE IF NOT EXISTS access_passes (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id text NOT NULL,
      user_email text NOT NULL,
      amount int NOT NULL,
      hours int NOT NULL,
      status text NOT NULL DEFAULT 'pending',
      trx text UNIQUE NOT NULL,
      service text NOT NULL,
      payer_phone text NOT NULL,
      last_error text,
      created_at timestamptz NOT NULL DEFAULT now(),
      paid_at timestamptz,
      expires_at timestamptz
    )
  `
  await sql`CREATE INDEX IF NOT EXISTS access_passes_user ON access_passes (user_id, expires_at DESC)`
  await sql`ALTER TABLE access_passes ADD COLUMN IF NOT EXISTS max_homes int NOT NULL DEFAULT 4`
  await sql`ALTER TABLE access_passes ADD COLUMN IF NOT EXISTS tier text NOT NULL DEFAULT 'room'`
  await sql`ALTER TABLE access_passes ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'pass'`
  await sql`ALTER TABLE access_passes ADD COLUMN IF NOT EXISTS upgrades uuid`
  await sql`
    CREATE TABLE IF NOT EXISTS pass_unlocks (
      pass_id uuid NOT NULL REFERENCES access_passes (id),
      user_id text NOT NULL,
      listing_id text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (pass_id, listing_id)
    )
  `
  // Road-distance add-on: a separate charge with its own table, never mixed with access passes.
  await sql`
    CREATE TABLE IF NOT EXISTS road_passes (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id text NOT NULL,
      user_email text NOT NULL,
      amount int NOT NULL,
      hours int NOT NULL,
      status text NOT NULL DEFAULT 'pending',
      trx text UNIQUE NOT NULL,
      service text NOT NULL,
      payer_phone text NOT NULL,
      last_error text,
      created_at timestamptz NOT NULL DEFAULT now(),
      paid_at timestamptz,
      expires_at timestamptz
    )
  `
  await sql`
    CREATE TABLE IF NOT EXISTS referral_rewards (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      token text UNIQUE NOT NULL,
      referral_id uuid NOT NULL REFERENCES referrals (id),
      listing_id text NOT NULL,
      listing_title text NOT NULL DEFAULT '',
      amount int NOT NULL,
      landlord_phone text NOT NULL,
      referrer_phone text NOT NULL,
      referrer_email text NOT NULL DEFAULT '',
      status text NOT NULL DEFAULT 'requested',
      collect_attempts int NOT NULL DEFAULT 0,
      collect_trx text,
      collect_service text,
      payer_phone text,
      payout_attempts int NOT NULL DEFAULT 0,
      payout_trx text,
      payout_service text,
      last_error text,
      created_at timestamptz NOT NULL DEFAULT now(),
      paid_at timestamptz,
      completed_at timestamptz,
      UNIQUE (referral_id, listing_id)
    )
  `
  // Manual Mobile Money payments: the transaction ID from the customer's MoMo SMS, checked by an admin.
  await sql`ALTER TABLE access_passes ADD COLUMN IF NOT EXISTS momo_ref text`
  await sql`ALTER TABLE road_passes ADD COLUMN IF NOT EXISTS momo_ref text`
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS access_passes_momo_ref ON access_passes (momo_ref) WHERE momo_ref IS NOT NULL AND status <> 'failed'`
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS road_passes_momo_ref ON road_passes (momo_ref) WHERE momo_ref IS NOT NULL AND status <> 'failed'`
  // Tells a referrer when a tenant paid to reach a home of a landlord they referred (or the home was rented),
  // so they can ask that landlord for their reward. Findam itself does not pay referral rewards.
  await sql`
    CREATE TABLE IF NOT EXISTS referral_notices (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id text NOT NULL,
      referral_id uuid NOT NULL,
      landlord text NOT NULL DEFAULT '',
      listing_id text NOT NULL,
      listing_title text NOT NULL DEFAULT '',
      place text NOT NULL DEFAULT '',
      kind text NOT NULL,
      event_key text NOT NULL,
      seen boolean NOT NULL DEFAULT false,
      created_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (referral_id, event_key)
    )
  `
  await sql`
    CREATE TABLE IF NOT EXISTS search_alerts (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id text NOT NULL,
      filters jsonb NOT NULL,
      label text NOT NULL,
      seen_at timestamptz NOT NULL DEFAULT now(),
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `
  readyFor = databaseUrl
}

export const MAX_ALERTS = 10

export async function listAlerts(databaseUrl, userId) {
  const sql = client(databaseUrl)
  await ensureTables(sql, databaseUrl)
  return sql`
    SELECT id, filters, label, seen_at, created_at
    FROM search_alerts
    WHERE user_id = ${userId}
    ORDER BY created_at DESC
  `
}

export async function addAlert(databaseUrl, userId, filters, label) {
  const sql = client(databaseUrl)
  await ensureTables(sql, databaseUrl)
  const rows = await sql`
    INSERT INTO search_alerts (user_id, filters, label)
    SELECT ${userId}, ${JSON.stringify(filters)}::jsonb, ${label}
    WHERE (SELECT count(*) FROM search_alerts WHERE user_id = ${userId}) < ${MAX_ALERTS}
    RETURNING id, filters, label, seen_at, created_at
  `
  if (!rows.length) return { error: `You can keep up to ${MAX_ALERTS} alerts. Delete one first.`, status: 409 }
  return { alert: rows[0] }
}

export async function deleteAlert(databaseUrl, userId, alertId) {
  const sql = client(databaseUrl)
  await ensureTables(sql, databaseUrl)
  const rows = await sql`DELETE FROM search_alerts WHERE id = ${String(alertId)} AND user_id = ${userId} RETURNING id`
  if (!rows.length) return { error: 'That alert was not found.', status: 404 }
  return { ok: true }
}

export async function markAlertsSeen(databaseUrl, userId) {
  const sql = client(databaseUrl)
  await ensureTables(sql, databaseUrl)
  await sql`UPDATE search_alerts SET seen_at = now() WHERE user_id = ${userId}`
  return { ok: true }
}

function phoneKey(phone) {
  return String(phone || '').replace(/\D/g, '')
}

// A member's landlord referrals and their review status. (The old credit system has been removed.)
export async function memberAccount(databaseUrl, userId) {
  const sql = client(databaseUrl)
  await ensureTables(sql, databaseUrl)
  const referrals = await sql`
    SELECT r.id, r.kind, r.contact_name, r.phone, r.city, r.neighbourhood, r.detail, r.status, r.created_at,
      coalesce((
        SELECT json_agg(json_build_object('amount', w.amount, 'status', w.status, 'listing', w.listing_title, 'completed_at', w.completed_at) ORDER BY w.created_at)
        FROM referral_rewards w WHERE w.referral_id = r.id AND w.status <> 'cancelled'
      ), '[]'::json) AS rewards
    FROM referrals r
    WHERE r.user_id = ${userId}
    ORDER BY r.created_at DESC
  `
  return { referrals }
}

// ---- Access passes: a paid pass unlocks contacts and exact locations for a limited time ----
const PASS_COLUMNS = 'id, user_id, user_email, amount, hours, max_homes, tier, kind, upgrades, status, trx, service, payer_phone, momo_ref, last_error, created_at, paid_at, expires_at'
const TIER_RANK = "CASE a.tier WHEN 'apartment' THEN 3 WHEN 'studio' THEN 2 ELSE 1 END"

// Active passes with the homes each one has unlocked (a member may hold more than one).
export async function activePassesWithHomes(databaseUrl, userId) {
  const sql = client(databaseUrl)
  await ensureTables(sql, databaseUrl)
  return sql`
    SELECT a.id, a.amount, a.hours, a.max_homes, a.tier, a.expires_at, a.paid_at,
      coalesce((SELECT array_agg(u.listing_id ORDER BY u.created_at) FROM pass_unlocks u WHERE u.pass_id = a.id), '{}') AS homes
    FROM access_passes a
    WHERE a.user_id = ${userId} AND a.kind = 'pass' AND a.status = 'active' AND a.expires_at > now()
    ORDER BY a.expires_at ASC
  `
}

// Unlocks one home on an active pass that has a free slot AND a high enough level for the home's
// category (rank 1 room, 2 studio, 3 apartment). Uses the lowest suitable level, soonest-expiring first.
// Serialised per member with an advisory lock so two quick taps can never exceed the limit.
export async function unlockHome(databaseUrl, userId, listingId, needRank = 1) {
  const sql = client(databaseUrl)
  await ensureTables(sql, databaseUrl)
  const id = String(listingId)
  const results = await sql.transaction([
    sql`SELECT pg_advisory_xact_lock(hashtext(${'unlock:' + userId}))`,
    sql`
      INSERT INTO pass_unlocks (pass_id, user_id, listing_id)
      SELECT a.id, ${userId}, ${id}
      FROM access_passes a
      WHERE a.user_id = ${userId} AND a.kind = 'pass' AND a.status = 'active' AND a.expires_at > now()
        AND ${sql.unsafe(TIER_RANK)} >= ${Number(needRank)}
        AND NOT EXISTS (
          SELECT 1 FROM pass_unlocks u JOIN access_passes b ON b.id = u.pass_id
          WHERE u.user_id = ${userId} AND u.listing_id = ${id} AND b.status = 'active' AND b.expires_at > now()
        )
        AND (SELECT count(*) FROM pass_unlocks u WHERE u.pass_id = a.id) < a.max_homes
      ORDER BY ${sql.unsafe(TIER_RANK)} ASC, a.expires_at ASC
      LIMIT 1
      RETURNING pass_id
    `,
  ])
  return results[1][0]?.pass_id || null
}

// An upgrade payment that succeeded raises the level of the pass it belongs to. Guarded: applied once.
export async function applyUpgrade(databaseUrl, upgradeId) {
  const sql = client(databaseUrl)
  await ensureTables(sql, databaseUrl)
  const rows = await sql`
    WITH u AS (
      UPDATE access_passes SET status = 'applied', paid_at = now(), last_error = NULL
      WHERE id = ${String(upgradeId)} AND kind = 'upgrade' AND status = 'pending'
      RETURNING upgrades, tier
    )
    UPDATE access_passes p SET tier = u.tier FROM u
    WHERE p.id = u.upgrades
      AND (CASE u.tier WHEN 'apartment' THEN 3 WHEN 'studio' THEN 2 ELSE 1 END) > (CASE p.tier WHEN 'apartment' THEN 3 WHEN 'studio' THEN 2 ELSE 1 END)
    RETURNING p.id, p.tier
  `
  return rows[0] || null
}

export async function activePass(databaseUrl, userId) {
  const sql = client(databaseUrl)
  await ensureTables(sql, databaseUrl)
  const rows = await sql`
    SELECT ${sql.unsafe(PASS_COLUMNS)} FROM access_passes
    WHERE user_id = ${userId} AND status = 'active' AND expires_at > now()
    ORDER BY expires_at DESC LIMIT 1
  `
  return rows[0] || null
}

export async function latestPass(databaseUrl, userId) {
  const sql = client(databaseUrl)
  await ensureTables(sql, databaseUrl)
  const rows = await sql`SELECT ${sql.unsafe(PASS_COLUMNS)} FROM access_passes WHERE user_id = ${userId} ORDER BY created_at DESC LIMIT 1`
  return rows[0] || null
}

export async function createPass(databaseUrl, input) {
  const sql = client(databaseUrl)
  await ensureTables(sql, databaseUrl)
  const rows = await sql`
    INSERT INTO access_passes (user_id, user_email, amount, hours, max_homes, tier, kind, upgrades, trx, service, payer_phone, momo_ref)
    VALUES (${input.userId}, ${input.email}, ${input.amount}, ${input.hours}, ${input.maxHomes}, ${input.tier || 'room'}, ${input.kind || 'pass'}, ${input.upgrades || null}, ${input.trx}, ${input.service}, ${input.phone}, ${input.momoRef || null})
    RETURNING ${sql.unsafe(PASS_COLUMNS)}
  `
  return rows[0]
}

// pending -> active (starts the clock) | failed. Guarded so a pass is only activated once.
export async function settlePass(databaseUrl, id, outcome, message) {
  const sql = client(databaseUrl)
  await ensureTables(sql, databaseUrl)
  const rows = outcome === 'active'
    ? await sql`
        UPDATE access_passes SET status = 'active', paid_at = now(), expires_at = now() + make_interval(hours => hours), last_error = NULL
        WHERE id = ${String(id)} AND status = 'pending' AND kind = 'pass'
        RETURNING ${sql.unsafe(PASS_COLUMNS)}`
    : outcome === 'failed'
      ? await sql`
        UPDATE access_passes SET status = 'failed', last_error = ${String(message || '').slice(0, 300)}
        WHERE id = ${String(id)} AND status = 'pending'
        RETURNING ${sql.unsafe(PASS_COLUMNS)}`
      : await sql`UPDATE access_passes SET last_error = ${String(message || '').slice(0, 300)} WHERE id = ${String(id)} AND status = 'pending' RETURNING ${sql.unsafe(PASS_COLUMNS)}`
  return rows[0] || null
}

// ---- Road-distance add-on (separate from access passes) ----
const ROAD_COLUMNS = 'id, user_id, user_email, amount, hours, status, trx, service, payer_phone, momo_ref, last_error, created_at, paid_at, expires_at'

export async function activeRoadPass(databaseUrl, userId) {
  const sql = client(databaseUrl)
  await ensureTables(sql, databaseUrl)
  const rows = await sql`SELECT ${sql.unsafe(ROAD_COLUMNS)} FROM road_passes WHERE user_id = ${userId} AND status = 'active' AND expires_at > now() ORDER BY expires_at DESC LIMIT 1`
  return rows[0] || null
}

export async function latestRoadPass(databaseUrl, userId) {
  const sql = client(databaseUrl)
  await ensureTables(sql, databaseUrl)
  const rows = await sql`SELECT ${sql.unsafe(ROAD_COLUMNS)} FROM road_passes WHERE user_id = ${userId} ORDER BY created_at DESC LIMIT 1`
  return rows[0] || null
}

export async function createRoadPass(databaseUrl, input) {
  const sql = client(databaseUrl)
  await ensureTables(sql, databaseUrl)
  const rows = await sql`
    INSERT INTO road_passes (user_id, user_email, amount, hours, trx, service, payer_phone, momo_ref)
    VALUES (${input.userId}, ${input.email}, ${input.amount}, ${input.hours}, ${input.trx}, ${input.service}, ${input.phone}, ${input.momoRef || null})
    RETURNING ${sql.unsafe(ROAD_COLUMNS)}
  `
  return rows[0]
}

// pending -> active (the 48 hours start at payment) | failed. Guarded so it is activated once.
export async function settleRoadPass(databaseUrl, id, outcome, message) {
  const sql = client(databaseUrl)
  await ensureTables(sql, databaseUrl)
  const rows = outcome === 'active'
    ? await sql`UPDATE road_passes SET status = 'active', paid_at = now(), expires_at = now() + make_interval(hours => hours), last_error = NULL WHERE id = ${String(id)} AND status = 'pending' RETURNING ${sql.unsafe(ROAD_COLUMNS)}`
    : outcome === 'failed'
      ? await sql`UPDATE road_passes SET status = 'failed', last_error = ${String(message || '').slice(0, 300)} WHERE id = ${String(id)} AND status = 'pending' RETURNING ${sql.unsafe(ROAD_COLUMNS)}`
      : await sql`UPDATE road_passes SET last_error = ${String(message || '').slice(0, 300)} WHERE id = ${String(id)} AND status = 'pending' RETURNING ${sql.unsafe(ROAD_COLUMNS)}`
  return rows[0] || null
}

// ---- Manual Mobile Money payments waiting for an admin to check them ----
export async function momoRefUsed(databaseUrl, ref) {
  const sql = client(databaseUrl)
  await ensureTables(sql, databaseUrl)
  const rows = await sql`
    SELECT 1 FROM access_passes WHERE momo_ref = ${ref} AND status <> 'failed'
    UNION ALL SELECT 1 FROM road_passes WHERE momo_ref = ${ref} AND status <> 'failed'
    LIMIT 1`
  return rows.length > 0
}

export async function pendingMomoPayments(databaseUrl) {
  const sql = client(databaseUrl)
  await ensureTables(sql, databaseUrl)
  return sql`
    SELECT 'pass' AS source, id, user_email, amount, hours, tier, kind, payer_phone, momo_ref, created_at FROM access_passes WHERE status = 'pending' AND momo_ref IS NOT NULL
    UNION ALL
    SELECT 'road' AS source, id, user_email, amount, hours, 'road' AS tier, 'road' AS kind, payer_phone, momo_ref, created_at FROM road_passes WHERE status = 'pending' AND momo_ref IS NOT NULL
    ORDER BY created_at ASC
    LIMIT 200`
}

export async function recentMomoPayments(databaseUrl) {
  const sql = client(databaseUrl)
  await ensureTables(sql, databaseUrl)
  return sql`
    SELECT 'pass' AS source, id, user_email, amount, tier, kind, status, payer_phone, momo_ref, created_at, paid_at FROM access_passes WHERE status <> 'pending' AND momo_ref IS NOT NULL
    UNION ALL
    SELECT 'road' AS source, id, user_email, amount, 'road' AS tier, 'road' AS kind, status, payer_phone, momo_ref, created_at, paid_at FROM road_passes WHERE status <> 'pending' AND momo_ref IS NOT NULL
    ORDER BY created_at DESC
    LIMIT 30`
}

export async function getPassById(databaseUrl, id) {
  const sql = client(databaseUrl)
  await ensureTables(sql, databaseUrl)
  const rows = await sql`SELECT ${sql.unsafe(PASS_COLUMNS)} FROM access_passes WHERE id = ${String(id)}`
  return rows[0] || null
}

export async function getRoadPassById(databaseUrl, id) {
  const sql = client(databaseUrl)
  await ensureTables(sql, databaseUrl)
  const rows = await sql`SELECT ${sql.unsafe(ROAD_COLUMNS)} FROM road_passes WHERE id = ${String(id)}`
  return rows[0] || null
}

// ---- Referral notices (the referrer then asks the landlord for their reward) ----
export async function addReferralNotice(databaseUrl, { referral, listing, kind, eventKey }) {
  const sql = client(databaseUrl)
  await ensureTables(sql, databaseUrl)
  const rows = await sql`
    INSERT INTO referral_notices (user_id, referral_id, landlord, listing_id, listing_title, place, kind, event_key)
    VALUES (${referral.user_id}, ${referral.id}, ${referral.contact_name || ''}, ${String(listing.id)}, ${String(listing.title || '').slice(0, 120)},
      ${[listing.neighbourhood, listing.city].filter(Boolean).join(', ').slice(0, 120)}, ${kind}, ${String(eventKey).slice(0, 120)})
    ON CONFLICT (referral_id, event_key) DO NOTHING
    RETURNING id`
  return rows[0] || null
}

export async function listReferralNotices(databaseUrl, userId) {
  const sql = client(databaseUrl)
  await ensureTables(sql, databaseUrl)
  return sql`
    SELECT id, referral_id, landlord, listing_id, listing_title, place, kind, seen, created_at
    FROM referral_notices WHERE user_id = ${userId}
    ORDER BY created_at DESC LIMIT 50`
}

export async function markReferralNoticesSeen(databaseUrl, userId) {
  const sql = client(databaseUrl)
  await ensureTables(sql, databaseUrl)
  await sql`UPDATE referral_notices SET seen = true WHERE user_id = ${userId} AND seen = false`
}

// ---- Referral rewards (older MeSomb flow; no longer offered, kept so past records still load) ----
const REWARD_COLUMNS = 'id, token, referral_id, listing_id, listing_title, amount, landlord_phone, referrer_phone, referrer_email, status, collect_attempts, collect_trx, collect_service, payer_phone, payout_attempts, payout_trx, payout_service, last_error, created_at, paid_at, completed_at'

export async function findAcceptedReferralByPhone(databaseUrl, phone) {
  const key = phoneKey(phone).replace(/^(00)?237(?=6\d{8}$)/, '')
  if (key.length < 8) return null
  const sql = client(databaseUrl)
  await ensureTables(sql, databaseUrl)
  const rows = await sql`
    SELECT id, user_id, user_email, contact_name, phone, city, neighbourhood, referrer_phone, status, created_at
    FROM referrals
    WHERE kind = 'landlord' AND status = 'accepted'
      AND (phone_key = ${key} OR phone_key = ${'237' + key} OR right(phone_key, 9) = ${key.slice(-9)})
    ORDER BY created_at ASC
    LIMIT 1
  `
  return rows[0] || null
}

export async function getReferral(databaseUrl, id) {
  const sql = client(databaseUrl)
  await ensureTables(sql, databaseUrl)
  const rows = await sql`SELECT id, user_email, contact_name, phone, referrer_phone, status FROM referrals WHERE id = ${String(id)}`
  return rows[0] || null
}

export async function createReward(databaseUrl, input) {
  const sql = client(databaseUrl)
  await ensureTables(sql, databaseUrl)
  const token = Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, '0')).join('')
  try {
    const rows = await sql`
      INSERT INTO referral_rewards (token, referral_id, listing_id, listing_title, amount, landlord_phone, referrer_phone, referrer_email)
      VALUES (${token}, ${input.referralId}, ${input.listingId}, ${input.listingTitle}, ${input.amount}, ${input.landlordPhone}, ${input.referrerPhone}, ${input.referrerEmail})
      RETURNING ${sql.unsafe(REWARD_COLUMNS)}
    `
    return { reward: rows[0] }
  } catch (error) {
    if (error?.code === '23505') return { error: 'A reward has already been requested for this landlord and home.', status: 409 }
    throw error
  }
}

export async function listRewards(databaseUrl) {
  const sql = client(databaseUrl)
  await ensureTables(sql, databaseUrl)
  return sql`SELECT ${sql.unsafe(REWARD_COLUMNS)} FROM referral_rewards ORDER BY created_at DESC LIMIT 200`
}

export async function rewardsForListing(databaseUrl, listingId) {
  const sql = client(databaseUrl)
  await ensureTables(sql, databaseUrl)
  return sql`SELECT ${sql.unsafe(REWARD_COLUMNS)} FROM referral_rewards WHERE listing_id = ${String(listingId)} ORDER BY created_at DESC`
}

export async function getReward(databaseUrl, { id, token }) {
  const sql = client(databaseUrl)
  await ensureTables(sql, databaseUrl)
  const rows = token
    ? await sql`SELECT ${sql.unsafe(REWARD_COLUMNS)} FROM referral_rewards WHERE token = ${String(token)}`
    : await sql`SELECT ${sql.unsafe(REWARD_COLUMNS)} FROM referral_rewards WHERE id = ${String(id)}`
  return rows[0] || null
}

// Moves a reward to a new status only if it is currently in one of the allowed statuses (prevents double payments).
export async function transitionReward(databaseUrl, id, from, to, fields = {}) {
  const sql = client(databaseUrl)
  await ensureTables(sql, databaseUrl)
  const f = {
    collect_attempts: null, collect_trx: null, collect_service: null, payer_phone: null,
    payout_attempts: null, payout_trx: null, payout_service: null, last_error: undefined,
    paid_at: null, completed_at: null, ...fields,
  }
  const rows = await sql`
    UPDATE referral_rewards SET
      status = ${to},
      collect_attempts = coalesce(${f.collect_attempts}::int, collect_attempts),
      collect_trx = coalesce(${f.collect_trx}, collect_trx),
      collect_service = coalesce(${f.collect_service}, collect_service),
      payer_phone = coalesce(${f.payer_phone}, payer_phone),
      payout_attempts = coalesce(${f.payout_attempts}::int, payout_attempts),
      payout_trx = coalesce(${f.payout_trx}, payout_trx),
      payout_service = coalesce(${f.payout_service}, payout_service),
      last_error = ${f.last_error === undefined ? null : f.last_error},
      paid_at = coalesce(${f.paid_at}::timestamptz, paid_at),
      completed_at = coalesce(${f.completed_at}::timestamptz, completed_at)
    WHERE id = ${String(id)} AND status = ANY(${from})
    RETURNING ${sql.unsafe(REWARD_COLUMNS)}
  `
  return rows[0] || null
}

// Referral programme: members refer landlords. Findam reviews each one and rewards the member
// when the landlord's homes are listed or let through Findam.
export async function addReferral(databaseUrl, user, input) {
  const contactName = String(input.contactName || '').trim().slice(0, 80)
  const phone = String(input.phone || '').trim().slice(0, 20)
  const city = String(input.city || '').trim()
  const neighbourhood = String(input.neighbourhood || '').trim().slice(0, 80)
  const detail = String(input.detail || '').trim().slice(0, 300)
  const referrerPhone = String(input.referrerPhone || '').trim().slice(0, 20)
  const key = phoneKey(phone)
  if (contactName.length < 2 || key.length < 8 || !input.cities?.includes(city) || neighbourhood.length < 2) {
    return { error: 'Add the landlord’s name, a reachable phone number, the city and the neighbourhood.', status: 400 }
  }
  if (phoneKey(referrerPhone).length < 8) return { error: 'Add your own phone number so we can reach you about your reward.', status: 400 }
  const sql = client(databaseUrl)
  await ensureTables(sql, databaseUrl)
  let created
  try {
    created = await sql`
      INSERT INTO referrals (user_id, user_email, kind, contact_name, phone, phone_key, city, neighbourhood, detail, credits, referrer_phone)
      VALUES (${user.id}, ${user.email}, 'landlord', ${contactName}, ${phone}, ${key}, ${city}, ${neighbourhood}, ${detail}, 0, ${referrerPhone})
      RETURNING id, kind, contact_name, phone, city, neighbourhood, detail, status, created_at
    `
  } catch (error) {
    if (error?.code === '23505') return { error: 'This landlord has already been referred to Findam.', status: 409 }
    throw error
  }
  const account = await memberAccount(databaseUrl, user.id)
  return { referral: created[0], ...account }
}

export async function listPendingReferrals(databaseUrl) {
  const sql = client(databaseUrl)
  await ensureTables(sql, databaseUrl)
  return sql`
    SELECT id, kind, contact_name, phone, city, neighbourhood, detail, referrer_phone, user_email, created_at
    FROM referrals
    WHERE status = 'pending'
    ORDER BY created_at ASC
  `
}

export async function reviewReferral(databaseUrl, referralId, decision) {
  const id = String(referralId || '').trim()
  if (decision !== 'accepted' && decision !== 'rejected') return { error: 'Choose accept or reject.', status: 400 }
  const sql = client(databaseUrl)
  await ensureTables(sql, databaseUrl)
  const updated = await sql`UPDATE referrals SET status = ${decision} WHERE id = ${id} AND status = 'pending' RETURNING id`
  if (!updated.length) {
    const rows = await sql`SELECT id FROM referrals WHERE id = ${id}`
    return rows.length ? { error: 'This referral has already been reviewed.', status: 409 } : { error: 'That referral was not found.', status: 404 }
  }
  return { ok: true, status: decision }
}

export async function addActivity(databaseUrl, note) {
  const sql = client(databaseUrl)
  await ensureTables(sql, databaseUrl)
  const rows = await sql`INSERT INTO activity (note) VALUES (${note}) RETURNING id, note, created_at`
  const counts = await sql`SELECT count(*)::int AS count FROM activity`
  return { row: rows[0], count: counts[0].count }
}

export async function findAuthUserById(databaseUrl, userId) {
  const id = String(userId || '').trim()
  if (!databaseUrl || id.length < 8 || id.length > 80) return null
  const sql = client(databaseUrl)
  const rows = await sql`
    SELECT id, email, name
    FROM neon_auth."user"
    WHERE id = ${id}
      AND banned IS NOT TRUE
  `
  if (!rows[0]?.id || !rows[0]?.email) return null
  return { id: String(rows[0].id), email: String(rows[0].email), name: String(rows[0].name || '') }
}

export async function findAuthUser(databaseUrl, token) {
  const value = String(token || '').trim()
  if (!databaseUrl || value.length < 8) return null
  const candidates = [value]
  const dot = value.lastIndexOf('.')
  if (dot > 1) {
    const signature = value.slice(dot + 1)
    if (signature.length === 44 && signature.endsWith('=')) candidates.push(value.slice(0, dot))
  }
  const sql = client(databaseUrl)
  for (const candidate of candidates) {
    const rows = await sql`
      SELECT u.id, u.email, u.name
      FROM neon_auth.session s
      JOIN neon_auth."user" u ON u.id = s."userId"
      WHERE s.token = ${candidate}
        AND s."expiresAt" > now()
        AND u.banned IS NOT TRUE
    `
    if (rows[0]?.id && rows[0]?.email) {
      return { id: String(rows[0].id), email: String(rows[0].email), name: String(rows[0].name || '') }
    }
  }
  return null
}

export async function countAuthUsers(databaseUrl) {
  const sql = client(databaseUrl)
  const rows = await sql`SELECT count(*)::int AS count FROM neon_auth."user"`
  return rows[0]?.count ?? 0
}
