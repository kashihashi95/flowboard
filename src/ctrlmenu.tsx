import { useEffect, useRef, useState } from 'react'
import type React from 'react'
import type { Side } from './types'

/**
 * Hold-Ctrl pop-up menu, in two steps. With something selected, holding Ctrl
 * on its own shows four arrows around the pointer:
 *
 * 1. Pick the side the connectors leave from (up, right, down, left).
 * 2. Then pick what to connect to:
 *    - Up: a new shape on that side of the selection.
 *    - Down: connectors follow the pointer; a click on a shape connects them all to it.
 *
 * Step 1 is picked by moving onto an arrow (or clicking it); step 2 then opens
 * where the pointer is. Step 2 is picked by moving up or down and letting go
 * of Ctrl, or by clicking a choice.
 *
 * To keep Ctrl's other jobs (Ctrl+Z/C/V/F/D…, Ctrl+click, Ctrl+scroll zoom)
 * working, the menu only appears after Ctrl has been held alone for a
 * moment, and any other key, a click elsewhere, a scroll, or moving far away
 * closes it for the rest of that hold.
 */

export type CtrlChoice = 'up' | 'down'

export interface CtrlMenuState {
  /** Centre of the current step, in screen pixels. */
  x: number
  y: number
  /** Set once step 1 is done: the side the connectors leave from. */
  side: Side | null
  /** What the pointer is on: an arrow in step 1, a choice in step 2. */
  hot: Side | CtrlChoice | null
}

/** How long Ctrl must be held alone before the menu shows. */
export const CTRL_MENU_DELAY = 350
/** Pointer movement (px) that still counts as "nothing picked". */
const DEAD_ZONE = 16
/** In step 1, moving this far toward an arrow picks it. */
const SIDE_PICK = 44
/** Moving further than this from the centre closes the menu. */
const REACH = 120
/** Distance of each item from the centre. */
const SIDE_OFFSET = 46
const CHOICE_OFFSET = 58

interface Options {
  /** Whether the menu may open now, with the pointer at this screen point. */
  canOpen: (at: { x: number; y: number }) => boolean
  /** at: where the menu first opened. */
  onPick: (side: Side, choice: CtrlChoice, at: { x: number; y: number }) => void
}

function sideOf(dx: number, dy: number): Side {
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'bottom' : 'top'
}

export function useCtrlHoldMenu(options: Options) {
  const [menu, setMenu] = useState<CtrlMenuState | null>(null)
  const opts = useRef(options)
  opts.current = options
  const state = useRef({
    open: null as CtrlMenuState | null,
    origin: null as { x: number; y: number } | null,
    timer: 0,
    held: false,
    // Set once Ctrl has been used for something else during this hold.
    spoiled: false,
    pointer: null as { x: number; y: number } | null,
  })

  const show = (m: CtrlMenuState | null) => {
    state.current.open = m
    setMenu(m)
  }
  const close = () => {
    const s = state.current
    window.clearTimeout(s.timer)
    s.timer = 0
    if (s.open) show(null)
  }
  /** Step 1 done: step 2 opens at the pointer (or at the clicked arrow). */
  const pickSide = (side: Side, at?: { x: number; y: number }) => {
    const s = state.current
    const m = s.open
    if (!m || m.side) return
    const p = at ?? s.pointer ?? { x: m.x, y: m.y }
    show({ x: p.x, y: p.y, side, hot: null })
  }
  const pick = (choice: CtrlChoice) => {
    const s = state.current
    const m = s.open
    const origin = s.origin
    s.spoiled = true
    close()
    if (m?.side && origin) opts.current.onPick(m.side, choice, origin)
  }

  useEffect(() => {
    const s = state.current
    const down = (e: KeyboardEvent) => {
      if (e.key === 'Control') {
        if (e.repeat) return
        s.held = true
        s.spoiled = e.shiftKey || e.altKey || e.metaKey
        window.clearTimeout(s.timer)
        if (s.spoiled) return
        s.timer = window.setTimeout(() => {
          s.timer = 0
          const p = s.pointer
          if (!s.held || s.spoiled || !p || !opts.current.canOpen(p)) return
          s.origin = { ...p }
          show({ x: p.x, y: p.y, side: null, hot: null })
        }, CTRL_MENU_DELAY)
        return
      }
      // Any other key means Ctrl is part of a shortcut: let that happen instead.
      s.spoiled = true
      if (s.open && e.key === 'Escape') {
        e.preventDefault()
        e.stopImmediatePropagation()
      }
      close()
    }
    const up = (e: KeyboardEvent) => {
      if (e.key !== 'Control') return
      s.held = false
      const m = s.open
      if (m?.side && (m.hot === 'up' || m.hot === 'down')) pick(m.hot)
      else close()
    }
    const move = (e: PointerEvent) => {
      s.pointer = { x: e.clientX, y: e.clientY }
      const m = s.open
      if (!m) return
      const dx = e.clientX - m.x
      const dy = e.clientY - m.y
      const d = Math.hypot(dx, dy)
      if (d > REACH) {
        s.spoiled = true
        return close()
      }
      if (!m.side) {
        const side = d < DEAD_ZONE ? null : sideOf(dx, dy)
        if (side && d >= SIDE_PICK) return pickSide(side)
        if (side !== m.hot) show({ ...m, hot: side })
        return
      }
      const hot: CtrlChoice | null = d < DEAD_ZONE || Math.abs(dy) < Math.abs(dx) ? null : dy < 0 ? 'up' : 'down'
      if (hot !== m.hot) show({ ...m, hot })
    }
    const press = (e: PointerEvent) => {
      // Clicks on the menu itself are handled by its buttons.
      if ((e.target as Element | null)?.closest?.('.ctrlmenu')) return
      // Ctrl+click (add to selection) or anything else: step aside for this hold.
      if (s.held) s.spoiled = true
      close()
    }
    const quit = () => {
      s.held = false
      s.spoiled = true
      close()
    }
    const wheel = () => {
      if (s.held) s.spoiled = true
      close()
    }
    // Capture phase, so Escape can be kept from also clearing the selection.
    window.addEventListener('keydown', down, true)
    window.addEventListener('keyup', up, true)
    window.addEventListener('pointermove', move, true)
    window.addEventListener('pointerdown', press, true)
    window.addEventListener('wheel', wheel, true)
    window.addEventListener('blur', quit)
    return () => {
      window.clearTimeout(s.timer)
      window.removeEventListener('keydown', down, true)
      window.removeEventListener('keyup', up, true)
      window.removeEventListener('pointermove', move, true)
      window.removeEventListener('pointerdown', press, true)
      window.removeEventListener('wheel', wheel, true)
      window.removeEventListener('blur', quit)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return { menu, pick, pickSide }
}

const SIDES: { side: Side; label: string; dx: number; dy: number; rot: number }[] = [
  { side: 'top', label: 'Up', dx: 0, dy: -1, rot: 0 },
  { side: 'right', label: 'Right', dx: 1, dy: 0, rot: 90 },
  { side: 'bottom', label: 'Down', dx: 0, dy: 1, rot: 180 },
  { side: 'left', label: 'Left', dx: -1, dy: 0, rot: 270 },
]

const CHOICES: { choice: CtrlChoice; label: string; title: string }[] = [
  { choice: 'up', label: 'New shape', title: 'Connect the selection to a new shape on that side' },
  { choice: 'down', label: 'Connect to…', title: 'Pull connectors from the selection, then click a shape to connect them to it' },
]

const SIDE_WORD: Record<Side, string> = { top: 'up', right: 'right', bottom: 'down', left: 'left' }

export function CtrlMenu({
  menu,
  count,
  onSide,
  onPick,
}: {
  menu: CtrlMenuState
  count: number
  onSide: (side: Side, at: { x: number; y: number }) => void
  onPick: (c: CtrlChoice) => void
}) {
  const press = (e: React.PointerEvent, run: () => void) => {
    e.preventDefault()
    e.stopPropagation()
    run()
  }
  return (
    <div className="ctrlmenu" style={{ left: menu.x, top: menu.y }} role="menu" aria-label="Connect the selection">
      {!menu.side ? (
        <>
          <div className="ctrlmenu-hub" aria-hidden>
            {count > 1 ? count : ''}
          </div>
          {SIDES.map(({ side, label, dx, dy, rot }) => (
            <button
              key={side}
              type="button"
              role="menuitem"
              aria-label={`Connectors leave ${label.toLowerCase()}`}
              title={`Connectors leave from the ${side} side`}
              className={`ctrlmenu-side${menu.hot === side ? ' on' : ''}`}
              style={{ transform: `translate(-50%, -50%) translate(${dx * SIDE_OFFSET}px, ${dy * SIDE_OFFSET}px)` }}
              onPointerDown={(e) => press(e, () => onSide(side, { x: e.clientX, y: e.clientY }))}
            >
              <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden style={{ transform: `rotate(${rot}deg)` }}>
                <path d="M10 16 V4 M5 9 L10 4 L15 9" />
              </svg>
            </button>
          ))}
        </>
      ) : (
        <>
          <div className="ctrlmenu-hub small" aria-hidden title={`Leaving ${SIDE_WORD[menu.side]}`}>
            <svg viewBox="0 0 20 20" width="12" height="12" style={{ transform: `rotate(${SIDES.find((s) => s.side === menu.side)!.rot}deg)` }}>
              <path d="M10 16 V4 M5 9 L10 4 L15 9" />
            </svg>
          </div>
          {CHOICES.map(({ choice, label, title }) => (
            <button
              key={choice}
              type="button"
              role="menuitem"
              className={`ctrlmenu-choice ${choice}${menu.hot === choice ? ' on' : ''}`}
              style={{ transform: `translate(-50%, -50%) translateY(${choice === 'up' ? -CHOICE_OFFSET : CHOICE_OFFSET}px)` }}
              title={title}
              onPointerDown={(e) => press(e, () => onPick(choice))}
            >
              <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden>
                {choice === 'up' ? (
                  <>
                    <path d="M4 16 L10 9" />
                    <path d="M16 16 L10 9" />
                    <rect x="5" y="2" width="10" height="7" rx="1.5" />
                  </>
                ) : (
                  <>
                    <path d="M4 3 L10 13" />
                    <path d="M16 3 L10 13" />
                    <path d="M7 12 L10 16 L13 12" />
                  </>
                )}
              </svg>
              {label}
            </button>
          ))}
        </>
      )}
    </div>
  )
}
