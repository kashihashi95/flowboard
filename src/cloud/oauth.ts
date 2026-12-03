/** Signing in to a cloud service in a pop-up window.
 *
 *  The pop-up goes to the service's own sign-in page, which sends it back to
 *  Flowboard's own address with a code (or, for Google, a short-lived token).
 *  That copy of Flowboard sees it is a sign-in pop-up (handleSignInReturn,
 *  run before the app starts), hands the result to the main window over a
 *  BroadcastChannel, and closes. The main window never sees a password. */

import { CloudError } from './types'

const PENDING = 'flowboard-signin-pending'
const CHANNEL = 'flowboard-signin'

export interface SignInReturn {
  state: string
  code?: string
  access_token?: string
  expires_in?: string
  error?: string
  error_description?: string
}

/** Where every service sends the pop-up back to: this page, without query or hash. */
export const redirectUri = () => location.origin + location.pathname

/** Sign-in needs a real web address; a board opened from a file on the computer has none. */
export const signInPossible = () => /^https?:$/.test(location.protocol) && !!window.crypto?.subtle

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')

export function randomString(n = 32) {
  return b64url(crypto.getRandomValues(new Uint8Array(n)))
}

/** A PKCE pair: the verifier stays here, the challenge goes in the sign-in address. */
export async function pkce() {
  const verifier = randomString(48)
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  return { verifier, challenge: b64url(new Uint8Array(hash)) }
}

let cancelWait: (() => void) | null = null

/** Stop waiting for a pop-up the person closed or gave up on. */
export function cancelSignIn() {
  cancelWait?.()
}

/** Open the service's sign-in page and wait for it to come back (must run from a click).
 *  The window opens straight away, before the address is ready, so the browser
 *  still counts it as coming from the click. */
export function signInPopup(makeUrl: () => Promise<string>, state: string): Promise<SignInReturn> {
  try {
    localStorage.setItem(PENDING, state)
  } catch {
    /* the pop-up still works when its state matches below */
  }
  const w = window.open('', 'flowboard-signin', 'popup,width=520,height=680')
  if (!w) return Promise.reject(new CloudError('popup', 'Your browser blocked the sign-in window. Allow pop-ups for Flowboard and try again.'))
  void makeUrl().then(
    (url) => w.location.replace(url),
    () => w.close(),
  )
  return new Promise((resolve, reject) => {
    const ch = 'BroadcastChannel' in window ? new BroadcastChannel(CHANNEL) : null
    const done = () => {
      ch?.close()
      window.removeEventListener('storage', onStorage)
      cancelWait = null
      try {
        localStorage.removeItem(PENDING)
      } catch {
        /* nothing to clean */
      }
    }
    const take = (r: SignInReturn) => {
      if (r?.state !== state) return
      done()
      if (r.error) reject(new CloudError(r.error === 'access_denied' ? 'cancelled' : 'other', r.error_description || r.error))
      else resolve(r)
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key === CHANNEL && e.newValue) take(JSON.parse(e.newValue))
    }
    if (ch) ch.onmessage = (e) => take(e.data)
    window.addEventListener('storage', onStorage)
    cancelWait = () => {
      done()
      reject(new CloudError('cancelled', 'Sign-in cancelled'))
    }
  })
}

/** Run first thing: if this window is a sign-in pop-up coming back, pass the result on and close. */
export function handleSignInReturn(): boolean {
  let pending: string | null = null
  try {
    pending = localStorage.getItem(PENDING)
  } catch {
    return false
  }
  if (!pending) return false
  const params = new URLSearchParams(location.search)
  const hash = new URLSearchParams(location.hash.replace(/^#/, ''))
  const state = params.get('state') ?? hash.get('state')
  if (state !== pending) return false
  const pick = (k: string) => params.get(k) ?? hash.get(k) ?? undefined
  const r: SignInReturn = {
    state,
    code: pick('code'),
    access_token: pick('access_token'),
    expires_in: pick('expires_in'),
    error: pick('error'),
    error_description: pick('error_description'),
  }
  try {
    const ch = new BroadcastChannel(CHANNEL)
    ch.postMessage(r)
    ch.close()
  } catch {
    /* the storage event below covers it */
  }
  try {
    localStorage.setItem(CHANNEL, JSON.stringify(r))
    localStorage.removeItem(CHANNEL)
  } catch {
    /* already sent */
  }
  history.replaceState(null, '', location.pathname)
  document.body.innerHTML =
    '<p style="font:15px system-ui,sans-serif;padding:24px">Signed in. You can close this window and go back to Flowboard.</p>'
  setTimeout(() => window.close(), 300)
  return true
}

/** POST a form to a token endpoint. */
export async function tokenRequest(url: string, body: Record<string, string>) {
  let res: Response
  try {
    res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) })
  } catch {
    throw new CloudError('offline', 'No connection')
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new CloudError(res.status === 400 || res.status === 401 ? 'auth' : 'other', data.error_description || data.error || `Sign-in failed (${res.status})`)
  return data as { access_token: string; expires_in?: number; refresh_token?: string }
}
