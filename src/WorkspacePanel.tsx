import type { WorkspaceFile } from './workspace'
import type { CloudFile, ProviderId } from './cloud/types'

/** What the Workspace panel needs to show cloud storage. */
export interface CloudView {
  /** Sign-in needs the app on a web address (not a file opened from the computer). */
  possible: boolean
  providers: { id: ProviderId; name: string; ready: boolean }[]
  /** Connected service, or null. */
  connected: { id: ProviderId; name: string; folder: string; account: string } | null
  /** The cloud is the workspace in use (rather than the local folder). */
  active: boolean
  files: CloudFile[] | null
  current: string | null
  connecting: ProviderId | null
  onConnect: (id: ProviderId) => void
  onCancelConnect: () => void
  onDisconnect: () => void
  onUse: () => void
  onOpen: (f: CloudFile) => void
  onRefresh: () => void
}

const LETTER: Record<ProviderId, string> = { gdrive: 'G', onedrive: 'O', dropbox: 'D' }

export function CloudMark({ id }: { id: ProviderId }) {
  return (
    <span className={`cloud-mark cloud-${id}`} aria-hidden="true">
      {LETTER[id]}
    </span>
  )
}

/** The workspace: a folder on this computer or a cloud folder, its charts, and where the open chart is saved. */
export function WorkspacePanel({
  supported,
  folder,
  access,
  files,
  current,
  onChoose,
  onAllow,
  local,
  onOpenDialog,
  onOpen,
  onSave,
  onSaveAs,
  onRefresh,
  onClose,
  recent,
  onSwitch,
  onForget,
  cloud,
}: {
  recent: { name: string; current: boolean }[]
  onSwitch: (i: number) => void
  onForget: (i: number) => void
  supported: boolean
  folder: string | null
  access: boolean
  files: WorkspaceFile[] | null
  current: string | null
  onChoose: () => void
  onAllow: () => void
  /** Opened from the computer (file://), where Chrome can't give the folder back. */
  local: boolean
  onOpenDialog: () => void
  onOpen: (f: WorkspaceFile) => void
  onSave: () => void
  onSaveAs: () => void
  onRefresh: () => void
  onClose: () => void
  cloud: CloudView
}) {
  const when = (t: number) => {
    const d = new Date(t)
    return d.toDateString() === new Date().toDateString()
      ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
      : d.toLocaleDateString([], { month: 'short', day: 'numeric' })
  }
  const mod = navigator.platform.includes('Mac') ? '⌘' : 'Ctrl'
  const c = cloud.connected

  const connectButtons = (
    <>
      {cloud.providers
        .filter((p) => p.id !== c?.id)
        .map((p) =>
          cloud.connecting === p.id ? (
            <div key={p.id} className="cloudbtn waiting">
              <CloudMark id={p.id} />
              <span>Waiting for {p.name} sign-in…</span>
              <button className="textbtn" onClick={cloud.onCancelConnect}>
                Cancel
              </button>
            </div>
          ) : (
            <button
              key={p.id}
              className="cloudbtn"
              disabled={!p.ready || !cloud.possible || !!cloud.connecting}
              title={!cloud.possible ? 'Open Flowboard from its web address to connect cloud storage' : p.ready ? `Sign in to ${p.name} in a new window` : `${p.name} isn’t set up for this copy of Flowboard yet`}
              onClick={() => cloud.onConnect(p.id)}
            >
              <CloudMark id={p.id} />
              Connect {p.name}
              <small>{p.ready ? 'any browser' : 'not set up yet'}</small>
            </button>
          ),
        )}
      <p className="ws-fine">
        {cloud.possible
          ? 'Boards save as .md files in a Flowboard folder there. Flowboard only sees the files it made.'
          : 'Cloud storage works in Flowboard opened from its web address, not from a file on this computer.'}
      </p>
    </>
  )

  const cloudBody = c && (
    <>
      <div className="ws-folder">
        <span title={`Boards are saved in ${c.folder}`}>
          <CloudMark id={c.id} /> {c.folder}
        </span>
      </div>
      <div className="ws-account">
        <span>
          Signed in{c.account ? ' as ' : ''}
          <b>{c.account}</b>
        </span>
        <button className="textbtn" onClick={cloud.onDisconnect} title={`Sign out of ${c.name} here. Your boards stay in ${c.folder}.`}>
          Disconnect
        </button>
      </div>
      <div className="ws-actions">
        <button className="primary" onClick={onSave}>
          {cloud.current ? `Save to ${cloud.current}` : `Save to ${c.name}`}
        </button>
        <button className="textbtn" onClick={onSaveAs}>
          Save as…
        </button>
        <button className="textbtn" onClick={cloud.onRefresh}>
          Refresh
        </button>
      </div>
      {cloud.files === null ? (
        <p className="muted">Loading your boards…</p>
      ) : cloud.files.length === 0 ? (
        <p className="muted">No boards here yet. Save this one to start. Boards opened from {c.name} save themselves as you work.</p>
      ) : (
        <ul className="ws-files">
          {cloud.files.map((f) => (
            <li key={f.id}>
              <button className={f.name === cloud.current ? 'on' : ''} onClick={() => cloud.onOpen(f)} title={`Open ${f.name}`}>
                <span className="ws-name">{f.name}</span>
                <span className="ws-when">{when(f.modified)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  )

  const localBody = !supported ? null : folder === null ? (
    <>
      <p className="muted">Choose where your boards live. Flowboard lists the boards there and saves to it with {mod}+S.</p>
      <button className="primary wide" onClick={onChoose}>
        Open local folder…
      </button>
      <p className="ws-fine">A folder on this computer (Chrome or Edge).</p>
    </>
  ) : !access && local ? (
    <>
      <p className="muted">
        Chrome can't give a page opened from your computer access to <strong>{folder}</strong> again. Save and Open use your computer's own dialogs instead: after you save once, {mod}+S keeps saving to that file. Or use the{' '}
        <a href="https://kashihashi95.github.io/flowboard/" target="_blank" rel="noreferrer">
          live site
        </a>
        , which can keep the folder.
      </p>
      <div className="ws-actions">
        <button className="primary" onClick={onSave}>
          {current ? `Save to ${current}` : 'Save…'}
        </button>
        <button className="textbtn" onClick={onOpenDialog}>
          Open…
        </button>
        <button className="textbtn" onClick={onChoose}>
          Choose folder again…
        </button>
      </div>
    </>
  ) : !access ? (
    <>
      <p className="muted">
        Flowboard needs your OK to use <strong>{folder}</strong> again this visit.
      </p>
      <div className="ws-actions">
        <button className="primary" onClick={onAllow}>
          Allow access
        </button>
        <button className="textbtn" onClick={onChoose}>
          Choose another folder…
        </button>
      </div>
    </>
  ) : (
    <>
      <div className="ws-folder">
        <span title="Workspace folder">📁 {folder}</span>
        <button className="textbtn" onClick={onChoose}>
          Change…
        </button>
      </div>
      <div className="ws-actions">
        <button className="primary" onClick={onSave}>
          {current ? `Save to ${current}` : 'Save to workspace'}
        </button>
        <button className="textbtn" onClick={onSaveAs}>
          Save as…
        </button>
        <button className="textbtn" onClick={onRefresh}>
          Refresh
        </button>
      </div>
      {files === null ? (
        <p className="muted">Reading the folder…</p>
      ) : files.length === 0 ? (
        <p className="muted">No charts here yet. Save this one to start.</p>
      ) : (
        <ul className="ws-files">
          {files.map((f) => (
            <li key={f.path}>
              <button className={f.path === current ? 'on' : ''} onClick={() => onOpen(f)} title={`Open ${f.path}`}>
                <span className="ws-name">{f.path}</span>
                <span className="ws-when">{when(f.modified)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  )

  // The cloud shows when it's in use, or when there's no local folder to show.
  const showCloud = cloud.active || (!localBody && !!c)
  const localActive = !cloud.active && supported && folder !== null

  return (
    <div className="chrome help workspace" role="dialog" aria-label="Workspace">
      <div className="help-head">
        <strong>Workspace</strong>
        <button className="textbtn" onClick={onClose}>
          Close
        </button>
      </div>
      {showCloud ? cloudBody : localBody}
      {!supported && !c && <p className="muted">Save your boards to the cloud and open them on any device.</p>}

      {(supported && recent.length > 0) || c ? (
        <div className="ws-recent">
          <span className="ws-label">Workspaces</span>
          <ul className="ws-files">
            {c && (
              <li className="ws-row">
                <button className={cloud.active ? 'on' : ''} onClick={() => !cloud.active && cloud.onUse()} title={cloud.active ? 'Current workspace' : `Switch to ${c.name}`}>
                  <span className="ws-name">
                    <CloudMark id={c.id} /> {c.name}
                  </span>
                  <span className="ws-when">{cloud.active ? 'current' : ''}</span>
                </button>
              </li>
            )}
            {supported &&
              recent.map((r, i) => {
                const on = r.current && !cloud.active
                return (
                  <li key={`${r.name}-${i}`} className="ws-row">
                    <button className={on ? 'on' : ''} onClick={() => !on && onSwitch(i)} title={on ? 'Current workspace' : `Switch to ${r.name}`}>
                      <span className="ws-name">📁 {r.name}</span>
                      <span className="ws-when">{on ? 'current' : 'this computer'}</span>
                    </button>
                    {!r.current && (
                      <button className="ws-x" aria-label={`Remove ${r.name} from the list`} title="Remove from the list (the folder is not touched)" onClick={() => onForget(i)}>
                        ×
                      </button>
                    )}
                  </li>
                )
              })}
          </ul>
        </div>
      ) : null}

      {(!c || cloud.connecting) && (
        <>
          <div className="ws-or">{localActive || showCloud ? 'Add cloud storage' : supported ? 'or save to the cloud' : 'Save to the cloud'}</div>
          {connectButtons}
        </>
      )}
    </div>
  )
}
