export type ProviderId = 'gdrive' | 'onedrive' | 'dropbox'

/** A board file in the cloud folder. `rev` changes whenever the file does. */
export interface CloudFile {
  id: string
  name: string
  modified: number
  rev: string
}

/** A signed-in account, kept in this browser. */
export interface Session {
  provider: ProviderId
  access: string
  /** When the access token stops working (ms since 1970). */
  expires: number
  /** Gets a new access token without a pop-up (OneDrive, Dropbox). */
  refresh?: string
  account?: string
}

export type Tokens = Pick<Session, 'access' | 'expires' | 'refresh'>

/** offline: no connection. auth: signed out or token expired. conflict: the file changed elsewhere. */
export type CloudErrorKind = 'offline' | 'auth' | 'conflict' | 'popup' | 'cancelled' | 'other'

export class CloudError extends Error {
  kind: CloudErrorKind
  constructor(kind: CloudErrorKind, message: string) {
    super(message)
    this.kind = kind
  }
}

export interface Provider {
  id: ProviderId
  name: string
  /** Short name for the status chip: "Saved to Drive". */
  short: string
  /** Where boards live, as the person sees it in that service. */
  folder: string
  clientId: string
  /** The sign-in address for the pop-up. `challenge` is the PKCE challenge. */
  authorizeUrl(redirect: string, state: string, challenge: string): string
  /** Turn what the pop-up brought back into tokens. */
  finish(back: { code?: string; access_token?: string; expires_in?: string }, verifier: string, redirect: string): Promise<Tokens>
  refreshTokens?(refresh: string): Promise<Tokens>
  account(s: Session): Promise<string>
  list(s: Session): Promise<CloudFile[]>
  read(s: Session, id: string): Promise<string>
  /** Create (no id) or update a file. With `rev`, fails with a conflict if the file changed since. */
  write(s: Session, text: string, target: { id?: string; name: string; rev?: string }): Promise<CloudFile>
}
