/** Google Drive, OneDrive and Dropbox, each behind the same small Provider
 *  interface (types.ts). Every one asks for the narrowest access its service
 *  offers: Google Drive's drive.file (only files Flowboard created), and the
 *  app folder on OneDrive (Apps/Flowboard) and Dropbox (Apps/Flowboard). */

import { CLIENT_IDS } from './config'
import { tokenRequest } from './oauth'
import { CloudError, type CloudFile, type Provider, type Session, type Tokens } from './types'

const BOARD = /\.(md|markdown)$/i

async function call(s: Session, url: string, init: RequestInit = {}): Promise<Response> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new CloudError('offline', 'No connection')
  let res: Response
  try {
    res = await fetch(url, { ...init, headers: { Authorization: `Bearer ${s.access}`, ...(init.headers as Record<string, string>) } })
  } catch {
    throw new CloudError('offline', 'No connection')
  }
  if (res.ok) return res
  const body = await res.text().catch(() => '')
  if (res.status === 401) throw new CloudError('auth', 'Signed out')
  if (res.status === 412 || (res.status === 409 && /conflict/i.test(body))) throw new CloudError('conflict', 'The file changed somewhere else')
  throw new CloudError('other', `${res.status} ${body.slice(0, 200)}`)
}

const expiresAt = (secs?: number | string) => Date.now() + (Number(secs) || 3600) * 1000
const tokens = (t: { access_token: string; expires_in?: number; refresh_token?: string }, keep?: string): Tokens => ({
  access: t.access_token,
  expires: expiresAt(t.expires_in),
  refresh: t.refresh_token ?? keep,
})

// ---------- Google Drive ----------

const GD = 'https://www.googleapis.com/drive/v3'
const GD_UP = 'https://www.googleapis.com/upload/drive/v3'
const FOLDER_MIME = 'application/vnd.google-apps.folder'
let gdFolder: { access: string; id: string } | null = null

/** The Flowboard folder in My Drive (made on first use). drive.file only sees folders Flowboard made. */
async function gdFolderId(s: Session): Promise<string> {
  if (gdFolder?.access === s.access) return gdFolder.id
  const q = encodeURIComponent(`name = 'Flowboard' and mimeType = '${FOLDER_MIME}' and trashed = false`)
  const found = await (await call(s, `${GD}/files?q=${q}&fields=files(id)&spaces=drive`)).json()
  let id: string = found.files?.[0]?.id
  if (!id) {
    const made = await call(s, `${GD}/files?fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Flowboard', mimeType: FOLDER_MIME }),
    })
    id = (await made.json()).id
  }
  gdFolder = { access: s.access, id }
  return id
}

const gdFile = (f: { id: string; name: string; modifiedTime: string; version: string }): CloudFile => ({
  id: f.id,
  name: f.name,
  modified: Date.parse(f.modifiedTime),
  rev: String(f.version),
})
const GD_FIELDS = 'id,name,modifiedTime,version'

const gdrive: Provider = {
  id: 'gdrive',
  name: 'Google Drive',
  short: 'Drive',
  folder: 'My Drive › Flowboard',
  clientId: CLIENT_IDS.gdrive,
  // Google's browser flow gives a one-hour token and no refresh; signing in again is one click.
  authorizeUrl: (redirect, state) =>
    'https://accounts.google.com/o/oauth2/v2/auth?' +
    new URLSearchParams({
      client_id: CLIENT_IDS.gdrive,
      redirect_uri: redirect,
      response_type: 'token',
      scope: 'https://www.googleapis.com/auth/drive.file',
      include_granted_scopes: 'true',
      state,
    }),
  finish: async (back) => {
    if (!back.access_token) throw new CloudError('other', 'Google sent no access token')
    return { access: back.access_token, expires: expiresAt(back.expires_in) }
  },
  account: async (s) => {
    const r = await (await call(s, `${GD}/about?fields=user(emailAddress,displayName)`)).json()
    return r.user?.emailAddress ?? r.user?.displayName ?? ''
  },
  list: async (s) => {
    const folder = await gdFolderId(s)
    const q = encodeURIComponent(`'${folder}' in parents and trashed = false`)
    const r = await (await call(s, `${GD}/files?q=${q}&fields=files(${GD_FIELDS})&orderBy=modifiedTime desc&pageSize=500`)).json()
    return (r.files ?? []).filter((f: { name: string }) => BOARD.test(f.name)).map(gdFile)
  },
  read: async (s, id) => (await call(s, `${GD}/files/${id}?alt=media`)).text(),
  write: async (s, text, t) => {
    if (t.id) {
      // Drive has no "only if unchanged" upload, so compare the version first.
      if (t.rev) {
        const now = await (await call(s, `${GD}/files/${t.id}?fields=version,trashed`)).json()
        if (String(now.version) !== t.rev || now.trashed) throw new CloudError('conflict', 'The file changed somewhere else')
      }
      const r = await call(s, `${GD_UP}/files/${t.id}?uploadType=media&fields=${GD_FIELDS}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'text/markdown' },
        body: text,
      })
      return gdFile(await r.json())
    }
    const folder = await gdFolderId(s)
    const boundary = `flowboard${Math.random().toString(36).slice(2)}`
    const meta = JSON.stringify({ name: t.name, parents: [folder], mimeType: 'text/markdown' })
    const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: text/markdown\r\n\r\n${text}\r\n--${boundary}--`
    const r = await call(s, `${GD_UP}/files?uploadType=multipart&fields=${GD_FIELDS}`, {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    })
    return gdFile(await r.json())
  },
}

// ---------- OneDrive (Microsoft Graph) ----------

const MS_LOGIN = 'https://login.microsoftonline.com/common/oauth2/v2.0'
const MS_SCOPE = 'Files.ReadWrite.AppFolder offline_access User.Read'
const OD = 'https://graph.microsoft.com/v1.0/me/drive'

const odFile = (f: { id: string; name: string; lastModifiedDateTime: string; eTag: string }): CloudFile => ({
  id: f.id,
  name: f.name,
  modified: Date.parse(f.lastModifiedDateTime),
  rev: f.eTag,
})

const onedrive: Provider = {
  id: 'onedrive',
  name: 'OneDrive',
  short: 'OneDrive',
  folder: 'OneDrive › Apps › Flowboard',
  clientId: CLIENT_IDS.onedrive,
  authorizeUrl: (redirect, state, challenge) =>
    `${MS_LOGIN}/authorize?` +
    new URLSearchParams({
      client_id: CLIENT_IDS.onedrive,
      response_type: 'code',
      response_mode: 'query',
      redirect_uri: redirect,
      scope: MS_SCOPE,
      state,
      code_challenge: challenge,
      code_challenge_method: 'S256',
    }),
  finish: async (back, verifier, redirect) =>
    tokens(
      await tokenRequest(`${MS_LOGIN}/token`, {
        client_id: CLIENT_IDS.onedrive,
        grant_type: 'authorization_code',
        code: back.code ?? '',
        redirect_uri: redirect,
        code_verifier: verifier,
        scope: MS_SCOPE,
      }),
    ),
  refreshTokens: async (refresh) =>
    tokens(await tokenRequest(`${MS_LOGIN}/token`, { client_id: CLIENT_IDS.onedrive, grant_type: 'refresh_token', refresh_token: refresh, scope: MS_SCOPE }), refresh),
  account: async (s) => {
    const r = await (await call(s, 'https://graph.microsoft.com/v1.0/me?$select=mail,userPrincipalName')).json()
    return r.mail ?? r.userPrincipalName ?? ''
  },
  list: async (s) => {
    const r = await (await call(s, `${OD}/special/approot/children?$select=id,name,lastModifiedDateTime,eTag,file&$top=500`)).json()
    return (r.value ?? [])
      .filter((f: { file?: object; name: string }) => f.file && BOARD.test(f.name))
      .map(odFile)
      .sort((a: CloudFile, b: CloudFile) => b.modified - a.modified)
  },
  read: async (s, id) => (await call(s, `${OD}/items/${id}/content`)).text(),
  write: async (s, text, t) => {
    const url = t.id ? `${OD}/items/${t.id}/content` : `${OD}/special/approot:/${encodeURIComponent(t.name)}:/content`
    const headers: Record<string, string> = { 'Content-Type': 'text/plain' }
    if (t.id && t.rev) headers['If-Match'] = t.rev
    return odFile(await (await call(s, url, { method: 'PUT', headers, body: text })).json())
  },
}

// ---------- Dropbox ----------

const DB_API = 'https://api.dropboxapi.com'
const DB_CONTENT = 'https://content.dropboxapi.com/2'
/** Dropbox-API-Arg is a header, so anything outside ASCII must be escaped. */
const dbArg = (o: object) => JSON.stringify(o).replace(/[\u007f-￿]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)

const dbFile = (f: { id: string; name: string; server_modified: string; rev: string }): CloudFile => ({
  id: f.id,
  name: f.name,
  modified: Date.parse(f.server_modified),
  rev: f.rev,
})

const dropbox: Provider = {
  id: 'dropbox',
  name: 'Dropbox',
  short: 'Dropbox',
  folder: 'Dropbox › Apps › Flowboard',
  clientId: CLIENT_IDS.dropbox,
  authorizeUrl: (redirect, state, challenge) =>
    'https://www.dropbox.com/oauth2/authorize?' +
    new URLSearchParams({
      client_id: CLIENT_IDS.dropbox,
      response_type: 'code',
      redirect_uri: redirect,
      state,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      token_access_type: 'offline',
    }),
  finish: async (back, verifier, redirect) =>
    tokens(
      await tokenRequest(`${DB_API}/oauth2/token`, {
        client_id: CLIENT_IDS.dropbox,
        grant_type: 'authorization_code',
        code: back.code ?? '',
        redirect_uri: redirect,
        code_verifier: verifier,
      }),
    ),
  refreshTokens: async (refresh) =>
    tokens(await tokenRequest(`${DB_API}/oauth2/token`, { client_id: CLIENT_IDS.dropbox, grant_type: 'refresh_token', refresh_token: refresh }), refresh),
  account: async (s) => (await (await call(s, `${DB_API}/2/users/get_current_account`, { method: 'POST' })).json()).email ?? '',
  list: async (s) => {
    const r = await call(s, `${DB_API}/2/files/list_folder`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: '', limit: 2000 }),
    })
    return ((await r.json()).entries ?? [])
      .filter((f: { '.tag': string; name: string }) => f['.tag'] === 'file' && BOARD.test(f.name))
      .map(dbFile)
      .sort((a: CloudFile, b: CloudFile) => b.modified - a.modified)
  },
  read: async (s, id) => (await call(s, `${DB_CONTENT}/files/download`, { method: 'POST', headers: { 'Dropbox-API-Arg': dbArg({ path: id }) } })).text(),
  write: async (s, text, t) => {
    const mode = t.rev ? { '.tag': 'update', update: t.rev } : 'overwrite'
    const r = await call(s, `${DB_CONTENT}/files/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream', 'Dropbox-API-Arg': dbArg({ path: `/${t.name}`, mode, autorename: false, mute: true }) },
      body: new TextEncoder().encode(text),
    })
    return dbFile(await r.json())
  },
}

export const PROVIDERS: Record<string, Provider> = { gdrive, onedrive, dropbox }
export const PROVIDER_LIST: Provider[] = [gdrive, onedrive, dropbox]
