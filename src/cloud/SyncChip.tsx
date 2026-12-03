import type React from 'react'
import type { SyncState } from './useCloud'

const ICON: Record<SyncState, React.ReactNode> = {
  saved: <path d="m4 12.5 5 5L20 6.5" />,
  saving: <path className="spin" d="M20 12a8 8 0 1 1-3-6.2" />,
  offline: <path d="M3 3l18 18M8.5 8.6A6 6 0 0 0 6 13a4 4 0 0 0 0 8h11M13 6.1A6 6 0 0 1 18 11a4 4 0 0 1 2.6 7" />,
  conflict: <path d="M12 8v5M12 16.5v.5M10.3 3.9 2.5 18a2 2 0 0 0 1.7 3h15.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />,
  signin: <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3" />,
  error: <path d="M12 8v5M12 16.5v.5M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z" />,
}

/** Where a cloud board stands, beside its name. Clicking it deals with whatever it says. */
export function SyncChip({ state, short, name, onClick }: { state: SyncState; short: string; name: string; onClick: () => void }) {
  const [label, tip, tone] = {
    saved: [`Saved to ${short}`, `${name} is saved in ${short}`, 'ok'],
    saving: ['Saving…', `Saving ${name} to ${short}`, ''],
    offline: ['Offline, will sync', 'No connection. Your edits are kept in this browser and go up when you’re back online. Click to try now.', 'warn'],
    conflict: [`Changed on ${short}`, `${name} was changed somewhere else. Click to replace it with yours or keep both.`, 'warn'],
    signin: ['Sign in to save', `Your ${short} sign-in has expired. Click to sign in again; your edits are kept.`, 'warn'],
    error: ['Not saved', `Couldn’t save to ${short}. Click to try again.`, 'warn'],
  }[state]
  return (
    <button className={`sync-chip ${tone}`} title={tip} aria-label={`${label}. ${tip}`} onClick={onClick}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        {ICON[state]}
      </svg>
      <span className="sync-label">{label}</span>
    </button>
  )
}
