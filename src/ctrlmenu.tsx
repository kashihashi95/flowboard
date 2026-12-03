import { useEffect, useRef, useState } from 'react'

/**
 * Hold-Ctrl pop-up menu: with something selected, holding Ctrl on its own
 * shows two choices around the pointer.
 *
 * - Up: connect everything selected to a new shape at the pointer.
 * - Down: pull connectors from everything selected; a click on a shape
 *   connects them all to it.
 *
 * To keep Ctrl's other jobs (Ctrl+Z/C/V/F/D…, Ctrl+click, Ctrl+scroll zoom)
 * working, the menu only appears after Ctrl has been held alone for a
 * moment, and any other key, a click elsewhere, a scroll, or moving far away
 * closes it for the rest of that hold. Pick by moving up or down and letting
 * go of Ctrl, or by clicking a choice.
 */

export type CtrlChoice = 'up' | 'down'

export interface CtrlMenuState {
  /** Where it opened, in screen pixels. */
  x: number
  y: number
  /** The choice the pointer is on (picked when Ctrl is let go). */
  choice: CtrlChoice | null
}

/** How long Ctrl must be held alone before the menu shows. */
export const CTRL_MENU_DELAY = 350
/** Pointer movement (px) that still counts as "no choice". */
const DEAD_ZONE = 18
/** Moving further than this from the centre closes the menu. */
const REACH = 120
/** Distance of each choice from the centre. */
export const CHOICE_OFFSET = 58

interface Options {
  /** Whether the menu may open now, with the pointer at this screen point. */
  canOpen: (at: { x: number; y: number }) => boolean
  onPick: (choice: CtrlChoice, at: { x: number; y: number }) => void
}

export function useCtrlHoldMenu(options: Options) {
  const [menu, setMenu] = useState<CtrlMenuState | null>(null)
  const opts = useRef(options)
  opts.current = options
  const state = useRef({
    open: null as CtrlMenuState | null,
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
  const pick = (choice: CtrlChoice) => {
    const s = state.current
    const at = s.open
    s.spoiled = true
    close()
    if (at) opts.current.onPick(choice, { x: at.x, y: at.y })
  }

  useEffect(() => {
    const s = state.current
    const choiceAt = (x: number, y: number): CtrlChoice | null => {
      const m = s.open
      if (!m) return null
      const dx = x - m.x
      const dy = y - m.y
      if (Math.hypot(dx, dy) < DEAD_ZONE || Math.abs(dy) < Math.abs(dx)) return null
      return dy < 0 ? 'up' : 'down'
    }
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
          if (s.held && !s.spoiled && p && opts.current.canOpen(p)) show({ x: p.x, y: p.y, choice: null })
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
      const choice = s.open?.choice
      if (choice) pick(choice)
      else close()
    }
    const move = (e: PointerEvent) => {
      s.pointer = { x: e.clientX, y: e.clientY }
      const m = s.open
      if (!m) return
      if (Math.hypot(e.clientX - m.x, e.clientY - m.y) > REACH) {
        s.spoiled = true
        return close()
      }
      const choice = choiceAt(e.clientX, e.clientY)
      if (choice !== m.choice) show({ ...m, choice })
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

  return { menu, pick }
}

const CHOICES: { choice: CtrlChoice; label: string; title: string }[] = [
  { choice: 'up', label: 'New shape', title: 'Connect the selection to a new shape here' },
  { choice: 'down', label: 'Connect to…', title: 'Pull connectors from the selection, then click a shape to connect them to it' },
]

export function CtrlMenu({ menu, count, onPick }: { menu: CtrlMenuState; count: number; onPick: (c: CtrlChoice) => void }) {
  return (
    <div className="ctrlmenu" style={{ left: menu.x, top: menu.y }} role="menu" aria-label="Connect the selection">
      <div className="ctrlmenu-hub" aria-hidden>
        {count > 1 ? count : ''}
      </div>
      {CHOICES.map(({ choice, label, title }) => (
        <button
          key={choice}
          type="button"
          role="menuitem"
          className={`ctrlmenu-choice ${choice}${menu.choice === choice ? ' on' : ''}`}
          style={{ transform: `translate(-50%, -50%) translateY(${choice === 'up' ? -CHOICE_OFFSET : CHOICE_OFFSET}px)` }}
          title={title}
          onPointerDown={(e) => {
            e.preventDefault()
            e.stopPropagation()
            onPick(choice)
          }}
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
    </div>
  )
}
