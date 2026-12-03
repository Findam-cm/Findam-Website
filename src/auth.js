import { createAuthClient } from '@neondatabase/neon-js/auth'

// Sign-in goes through this site (/api/auth, forwarded to Neon Auth by the worker), so the session
// cookie is first-party. Calling Neon's own domain directly needs third-party cookies, which Safari,
// iPhones and many in-app browsers block: sign-in "worked" but the session could never be read.
const sameSite = typeof window !== 'undefined' && window.location?.origin ? `${window.location.origin}/api/auth` : ''
export const AUTH_URL = sameSite || import.meta.env.VITE_NEON_AUTH_URL

export const authClient = createAuthClient(AUTH_URL)
