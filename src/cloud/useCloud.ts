/** Cloud storage as a workspace: sign in to Google Drive, OneDrive or Dropbox,
 *  list the boards in the Flowboard folder there, open them, and save back.
 *
 *  A board opened from (or saved to) the cloud saves itself a couple of seconds
 *  after each change. Edits always land in this browser first (the usual
 *  autosave), so when the connection drops nothing is lost: the save waits and
 *  goes through when the browser is back online. A file changed somewhere else
 *  since it was opened is never overwritten without asking. */

import { useCallback, useEffect, useRef, useState } from 'react'
import { cancelSignIn, pkce, randomString, redirectUri, signInPopup } from './oauth'
import { PROVIDERS, PROVIDER_LIST } from './providers'
import { CloudError, type CloudFile, type ProviderId, type Session } from './types'

export type SyncState = 'saved' | 'saving' | 'offline' | 'conflict' | 'signin' | 'error'

const KEY = 'flowboard-cloud'
interface Stored {
  session: Session | null
  active: boolean
  current: CloudFile | null
  /** A change that hasn't reached the cloud yet. */
  pending: boolean
}

function load(): Stored {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (s && typeof s === 'object') return { session: s.session ?? null, active: !!s.active && !!s.session, current: s.current ?? null, pending: !!s.pending }
  } catch {
    /* nothing stored */
  }
  return { session: null, active: false, current: null, pending: false }
}
function store(s: Stored) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    /* still works for this visit */
  }
}

const AUTOSAVE_MS = 2000
const RETRY_MS = 30_000

export function useCloud(o: {
  flash: (msg: string) => void
  /** The board as the text of a file with this name. */
  boardText: (name: string) => string
  /** Load a board from text; false if it isn't one. */
  openText: (text: string, name: string) => Promise<boolean>
  docRef: { current: unknown }
  doc: unknown
  title: string
  safeName: (s: string) => string
}) {
  const initial = useRef(load()).current
  const [session, setSession] = useState<Session | null>(initial.session)
  const [active, setActiveState] = useState(initial.active)
  const [current, setCurrent] = useState<CloudFile | null>(initial.active ? initial.current : null)
  const [files, setFiles] = useState<CloudFile[] | null>(null)
  const [sync, setSync] = useState<SyncState | null>(initial.active && initial.current ? (initial.pending ? 'saving' : 'saved') : null)
  const [connecting, setConnecting] = useState<ProviderId | null>(null)

  // The latest of everything, for callbacks that outlive a render.
  const live = useRef({ session, active, current, files, sync, o })
  live.current = { session, active, current, files, sync, o }
  const pending = useRef(initial.pending)
  const saved = useRef({ doc: o.docRef.current, title: o.title })
  const timer = useRef(0)
  const busy = useRef<Promise<void> | null>(null)
  const again = useRef(false)

  useEffect(() => {
    store({ session, active, current, pending: pending.current })
  }, [session, active, current, sync])

  const provider = session ? PROVIDERS[session.provider] : null

  /** A session whose token still works, refreshed if it can be. */
  const fresh = useCallback(async (force = false): Promise<Session> => {
    const s = live.current.session
    if (!s) throw new CloudError('auth', 'Not signed in')
    if (!force && s.expires - 60_000 > Date.now()) return s
    const p = PROVIDERS[s.provider]
    if (!s.refresh || !p.refreshTokens) throw new CloudError('auth', 'Sign-in expired')
    const next = { ...s, ...(await p.refreshTokens(s.refresh)) }
    live.current.session = next
    setSession(next)
    return next
  }, [])

  /** Call the service, refreshing the token once if it was turned down. */
  const run = useCallback(
    async <T,>(fn: (s: Session) => Promise<T>): Promise<T> => {
      try {
        return await fn(await fresh())
      } catch (err) {
        const s = live.current.session
        if ((err as CloudError).kind === 'auth' && s?.refresh) return fn(await fresh(true))
        throw err
      }
    },
    [fresh],
  )

  const refresh = useCallback(async () => {
    const s = live.current.session
    if (!s) return
    setFiles(null)
    try {
      setFiles(await run((x) => PROVIDERS[x.provider].list(x)))
    } catch (err) {
      setFiles([])
      const e = err as CloudError
      if (e.kind === 'auth') setSync('signin')
      live.current.o.flash(e.kind === 'offline' ? 'Offline. The list of boards will load when you’re back online.' : e.kind === 'auth' ? `Sign in to ${PROVIDERS[s.provider].name} again to see your boards.` : `Couldn’t list your boards: ${e.message}`)
    }
  }, [run])

  // ---------- saving ----------

  const saveNow = useCallback(
    async (opts: { asName?: string; force?: boolean; quiet?: boolean } = {}): Promise<void> => {
      window.clearTimeout(timer.current)
      const { session: s, current: cur, files: list, o: opt } = live.current
      if (!s) return
      // One save at a time; a change during a save is saved right after it.
      if (busy.current) {
        again.current = true
        return busy.current
      }
      const p = PROVIDERS[s.provider]
      let target: { id?: string; name: string; rev?: string }
      if (opts.asName) {
        const same = list?.find((f) => f.name === opts.asName)
        target = same ? { id: same.id, name: same.name } : { name: opts.asName }
      } else if (cur) target = { id: cur.id, name: cur.name, rev: opts.force ? undefined : cur.rev }
      else {
        const name = `${opt.safeName(opt.title)}.md`
        const same = list?.find((f) => f.name === name)
        if (same && !window.confirm(`${name} already exists in ${p.folder}. Replace it?`)) return
        target = same ? { id: same.id, name } : { name }
      }
      const doc = opt.docRef.current
      const title = opt.title
      const text = opt.boardText(target.name)
      setSync('saving')
      pending.current = true
      busy.current = (async () => {
        try {
          const f = await run((x) => p.write(x, text, target))
          saved.current = { doc, title }
          pending.current = doc !== live.current.o.docRef.current || title !== live.current.o.title
          live.current.current = f
          setCurrent(f)
          setFiles((fs) => (fs ? [f, ...fs.filter((x) => x.id !== f.id)] : fs))
          setSync('saved')
          if (!opts.quiet && (opts.asName || !cur)) opt.flash(`Saved to ${p.folder} › ${f.name}`)
        } catch (err) {
          const e = err as CloudError
          setSync(e.kind === 'offline' ? 'offline' : e.kind === 'conflict' ? 'conflict' : e.kind === 'auth' ? 'signin' : 'error')
          if (e.kind === 'other') opt.flash(`Couldn’t save to ${p.name}: ${e.message}`)
        } finally {
          busy.current = null
        }
      })()
      await busy.current
      if (again.current) {
        again.current = false
        if (live.current.sync === 'saved' || pending.current) await saveNow({ quiet: true })
      }
    },
    [run],
  )

  // Save a cloud board a moment after each change.
  useEffect(() => {
    if (!active || !session || !current) return
    if (o.doc === saved.current.doc) {
      // Just opened: the title arrives with the board, so it counts as saved too.
      if (saved.current.title === '') saved.current.title = o.title
      if (o.title === saved.current.title) return
    }
    pending.current = true
    if (sync === 'conflict' || sync === 'signin') return
    setSync('saving')
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => void saveNow({ quiet: true }), AUTOSAVE_MS)
    // Only a change to the board itself starts a save.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [o.doc, o.title])

  // Back online (or a change left over from last visit): send what's waiting.
  useEffect(() => {
    const retry = () => {
      const l = live.current
      if (l.active && l.current && pending.current && (l.sync === 'offline' || l.sync === 'error' || l.sync === 'saving')) void saveNow({ quiet: true })
    }
    window.addEventListener('online', retry)
    const t = window.setInterval(retry, RETRY_MS)
    if (pending.current) window.setTimeout(retry, 500)
    return () => {
      window.removeEventListener('online', retry)
      window.clearInterval(t)
    }
  }, [saveNow])

  // List the boards once on load when the cloud is the workspace.
  useEffect(() => {
    if (initial.active && initial.session) void refresh()
  }, [initial, refresh])

  // ---------- connecting ----------

  const connect = useCallback(
    async (id: ProviderId) => {
      const p = PROVIDERS[id]
      const flash = live.current.o.flash
      if (!p.clientId) return flash(`${p.name} isn’t set up for this copy of Flowboard yet.`)
      const reconnect = live.current.session?.provider === id
      const state = randomString()
      let verifier = ''
      setConnecting(id)
      try {
        const back = await signInPopup(async () => {
          const pair = await pkce()
          verifier = pair.verifier
          return p.authorizeUrl(redirectUri(), state, pair.challenge)
        }, state)
        const tokens = await p.finish(back, verifier, redirectUri())
        const s: Session = { provider: id, ...tokens }
        s.account = await p.account(s).catch(() => '')
        live.current.session = s
        setSession(s)
        setActiveState(true)
        live.current.active = true
        if (!reconnect) {
          setCurrent(null)
          live.current.current = null
          setSync(null)
          flash(`Connected to ${p.name}. Boards save to ${p.folder}.`)
        } else if (pending.current && live.current.current) void saveNow({ quiet: true })
        else setSync(live.current.current ? 'saved' : null)
        await refresh()
      } catch (err) {
        const e = err as CloudError
        if (e.kind !== 'cancelled') flash(e.kind === 'popup' ? e.message : `Couldn’t connect to ${p.name}: ${e.message}`)
      } finally {
        setConnecting(null)
      }
    },
    [refresh, saveNow],
  )

  const disconnect = useCallback(() => {
    const s = live.current.session
    if (!s) return
    const p = PROVIDERS[s.provider]
    if (pending.current && !window.confirm(`Some changes haven’t reached ${p.name} yet. Disconnect anyway? (They stay on this board in this browser.)`)) return
    window.clearTimeout(timer.current)
    pending.current = false
    setSession(null)
    setActiveState(false)
    setCurrent(null)
    setFiles(null)
    setSync(null)
    live.current.o.flash(`Disconnected from ${p.name}. Your boards stay in ${p.folder}.`)
  }, [])

  // ---------- the rest of the workspace ----------

  const open = useCallback(
    async (f: CloudFile) => {
      const s = live.current.session
      if (!s) return
      try {
        const text = await run((x) => PROVIDERS[x.provider].read(x, f.id))
        if (!(await live.current.o.openText(text, f.name))) return
        saved.current = { doc: live.current.o.docRef.current, title: '' }
        pending.current = false
        setCurrent(f)
        live.current.current = f
        setSync('saved')
      } catch (err) {
        const e = err as CloudError
        live.current.o.flash(e.kind === 'offline' ? `Offline. ${f.name} can be opened when you’re back online.` : `Couldn’t open ${f.name}: ${e.message}`)
      }
    },
    [run],
  )
  const saveAs = useCallback(
    async (name: string) => {
      const n = /\.(md|markdown)$/i.test(name) ? name : `${name}.md`
      const l = live.current
      if (n !== l.current?.name && l.files?.some((f) => f.name === n) && !window.confirm(`${n} already exists. Replace it?`)) return
      await saveNow({ asName: n })
    },
    [saveNow],
  )

  /** The status chip was clicked: deal with whatever it says. */
  const resolve = useCallback(async () => {
    const { sync: st, session: s, current: cur } = live.current
    if (!s) return
    const p = PROVIDERS[s.provider]
    if (st === 'conflict' && cur) {
      const replace = window.confirm(
        `${cur.name} was changed somewhere else since you opened it.\n\nOK: replace it with the board you have here.\nCancel: keep both. Yours is saved as a new file next to it.`,
      )
      if (replace) await saveNow({ force: true })
      else await saveNow({ asName: cur.name.replace(/(\.(md|markdown))?$/i, ' (my copy).md') })
    } else if (st === 'signin') await connect(s.provider)
    else if (st === 'offline' || st === 'error' || st === 'saving') await saveNow()
    else live.current.o.flash(`${cur?.name ?? 'This board'} is saved in ${p.folder}.`)
  }, [connect, saveNow])

  /** The board on screen no longer comes from the cloud file (new board, or opened from elsewhere). */
  const forgetCurrent = useCallback(() => {
    window.clearTimeout(timer.current)
    pending.current = false
    setCurrent(null)
    live.current.current = null
    setSync(null)
  }, [])

  /** Use the cloud (true) or the local folder (false) as the workspace. */
  const setActive = useCallback(
    (on: boolean) => {
      if (on === live.current.active) return
      if (!on) forgetCurrent()
      setActiveState(on)
      live.current.active = on
      if (on) void refresh()
    },
    [forgetCurrent, refresh],
  )

  return {
    providers: PROVIDER_LIST,
    provider,
    session,
    active: active && !!session,
    files,
    current,
    sync,
    connecting,
    connect,
    cancelConnect: cancelSignIn,
    disconnect,
    refresh,
    open,
    save: () => saveNow(),
    saveAs,
    resolve,
    forgetCurrent,
    setActive,
  }
}

export type Cloud = ReturnType<typeof useCloud>
