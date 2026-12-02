// Manual MTN Mobile Money payments (used until the merchant SIM / payment API is ready).
//
// The customer presses "Pay now", dials a *126# code that sends the amount to Findam's MoMo number,
// then sends us the transaction ID from their MoMo SMS. An admin checks the money arrived on the
// Findam phone and confirms it; only then does the pass or add-on start.
//
// The number, the account name and the dial code are set by an admin (Admin → Payments) and saved
// in R2 as payment-settings.json. Worker vars MOMO_NUMBER, MOMO_NAME and MOMO_USSD are used as defaults.

const SETTINGS_KEY = 'payment-settings.json'
// MTN Cameroon direct transfer: *126*9*<number>*<amount>#. Admins can change it if MTN changes the menu.
export const DEFAULT_USSD = '*126*9*{number}*{amount}#'

export function localNumber(phone) {
  let digits = String(phone || '').replace(/\D/g, '')
  if (digits.length === 12 && digits.startsWith('237')) digits = digits.slice(3)
  if (digits.length === 13 && digits.startsWith('00237')) digits = digits.slice(5)
  return /^6\d{8}$/.test(digits) ? digits : null
}

export async function readPaymentSettings(env) {
  let saved = {}
  try {
    const stored = await env.LISTINGS?.get(SETTINGS_KEY)
    if (stored) saved = await stored.json()
  } catch {}
  const number = localNumber(saved.momoNumber ?? env.MOMO_NUMBER) || ''
  return {
    number,
    name: String(saved.momoName ?? env.MOMO_NAME ?? '').trim().slice(0, 60),
    ussd: cleanTemplate(saved.ussd ?? env.MOMO_USSD) || DEFAULT_USSD,
    updatedAt: saved.updatedAt || null,
  }
}

function cleanTemplate(value) {
  const text = String(value || '').replace(/\s+/g, '')
  return /^[*#0-9]*\{number\}[*#0-9]*\{amount\}[*#0-9]*#$/.test(text) || /^[*#0-9]*\{amount\}[*#0-9]*\{number\}[*#0-9]*#$/.test(text) ? text : ''
}

export async function savePaymentSettings(env, input, adminEmail) {
  const number = localNumber(input.number)
  if (!number) return { error: 'Enter the MTN Mobile Money number, for example 677 12 34 56.', status: 400 }
  const ussd = input.ussd ? cleanTemplate(input.ussd) : DEFAULT_USSD
  if (!ussd) return { error: 'The dial code must contain {number} and {amount} and end with #, for example *126*9*{number}*{amount}#.', status: 400 }
  const settings = { momoNumber: number, momoName: String(input.name || '').trim().slice(0, 60), ussd, updatedAt: new Date().toISOString(), updatedBy: adminEmail }
  await env.LISTINGS.put(SETTINGS_KEY, JSON.stringify(settings), { httpMetadata: { contentType: 'application/json' } })
  return { settings: await readPaymentSettings(env) }
}

// What the customer sees: the number, the name on the account and the dial code for this amount.
export function payInstructions(settings, amount) {
  if (!settings.number) return null
  return {
    number: settings.number,
    name: settings.name,
    amount,
    ussd: settings.ussd.replace('{number}', settings.number).replace('{amount}', String(Math.round(amount))),
  }
}

// Public part of the settings sent with /api/pass and /api/road-pass.
export function momoPublic(settings) {
  return settings.number ? { number: settings.number, name: settings.name, ussd: settings.ussd } : null
}

// Checks the payer number and the MoMo transaction ID the customer typed from their SMS.
export function readPaymentClaim(input) {
  const payer = localNumber(input.phone)
  if (!payer) return { error: 'Enter the MTN Mobile Money number you paid from, for example 677 12 34 56.', status: 400 }
  const ref = String(input.reference || '').replace(/[\s.:-]/g, '').toUpperCase()
  if (!/^[A-Z0-9]{6,30}$/.test(ref)) return { error: 'Enter the transaction ID from the MoMo SMS you received after paying (letters and numbers only).', status: 400 }
  return { payer, ref }
}
