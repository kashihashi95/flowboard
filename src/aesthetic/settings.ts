import { useSyncExternalStore } from 'react'

/** What a keystroke does while editing a shape's text. */
export type TypingEffect = 'glow' | 'rings' | 'waves' | 'dots' | 'echo' | 'water' | 'off'
/** What the board is drawn on. */
export type Background = 'dots' | 'koi' | 'pixel' | 'lake'
export type Strength = 'subtle' | 'medium' | 'bold'
export type Reach = 'near' | 'far' | 'whole'
export type Speed = 'slowest' | 'slower' | 'slow' | 'medium' | 'fast'

export interface Aesthetic {
  effect: TypingEffect
  background: Background
  strength: Strength
  reach: Reach
  speed: Speed
  /** Keep the shape's own glow on each key as well as the waves. */
  glow: boolean
}

export const EFFECTS: { id: TypingEffect; name: string; tag?: string; desc: string }[] = [
  { id: 'glow', name: 'Glow', tag: 'classic', desc: 'The shape itself glows a new color on each key.' },
  { id: 'rings', name: 'Rings', desc: 'Each key sends a thin ring of color out from the shape, like a drop in still water.' },
  { id: 'waves', name: 'Soft waves', desc: 'Wide, soft bands of color wash outward and blend where they overlap.' },
  { id: 'dots', name: 'Dot wave', desc: 'Nothing new is drawn. The grid dots light up and swell as each wave passes them.' },
  { id: 'echo', name: 'Shape echo', desc: 'Outlines of the shape itself spread outward, so a pill sends pill-shaped waves.' },
  { id: 'water', name: 'Water', desc: 'The grid dots are pushed aside and tinted as the wave passes, like a surface moving.' },
  { id: 'off', name: 'Off', desc: 'No effect while typing.' },
]

export const BACKGROUNDS: { id: Background; name: string; tag?: string; desc: string }[] = [
  { id: 'dots', name: 'Dots', tag: 'classic', desc: 'The plain dotted board.' },
  { id: 'koi', name: 'Koi pond', desc: 'Clear water over river stones, with koi swimming underneath. Each key makes a real ripple that bends the stones and the fish, and carries that key’s color.' },
  { id: 'pixel', name: 'Pixel koi pond', desc: 'The same pond and koi drawn as pixel art: big square pixels and fewer colors.' },
  { id: 'lake', name: 'Sky lake', desc: 'Still water mirroring the sky: stars in the dark theme, morning clouds in the light one. Each wave bends the reflection.' },
]

export const STRENGTH: Record<Strength, number> = { subtle: 0.55, medium: 1, bold: 1.7 }
/** How far a wave travels, in screen pixels; 0 means to the far corner of the window. */
export const REACH: Record<Reach, number> = { near: 260, far: 560, whole: 0 }
/** How fast a wave travels, in screen pixels per second. */
export const SPEED: Record<Speed, number> = { slowest: 60, slower: 120, slow: 230, medium: 400, fast: 680 }

/** Jeff's picks from the mockup (4 Dec 2026). The background stays the plain dots until chosen. */
export const DEFAULTS: Aesthetic = { effect: 'echo', background: 'dots', strength: 'subtle', reach: 'near', speed: 'slow', glow: true }

const KEY = 'flowboard.aesthetic'

function load(): Aesthetic {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Aesthetic>
    const a = { ...DEFAULTS, ...raw }
    if (!EFFECTS.some((e) => e.id === a.effect)) a.effect = DEFAULTS.effect
    if (!BACKGROUNDS.some((b) => b.id === a.background)) a.background = DEFAULTS.background
    if (!(a.strength in STRENGTH)) a.strength = DEFAULTS.strength
    if (!(a.reach in REACH)) a.reach = DEFAULTS.reach
    if (!(a.speed in SPEED)) a.speed = DEFAULTS.speed
    a.glow = !!a.glow
    return a
  } catch {
    return { ...DEFAULTS }
  }
}

let current = load()
const listeners = new Set<() => void>()

export function getAesthetic(): Aesthetic {
  return current
}

export function setAesthetic(patch: Partial<Aesthetic>) {
  current = { ...current, ...patch }
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch {
    /* not remembered */
  }
  for (const l of listeners) l()
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** The Aesthetic settings, kept per browser (not saved with the board). */
export function useAesthetic(): Aesthetic {
  return useSyncExternalStore(subscribe, getAesthetic, getAesthetic)
}

/* ---------- keystrokes ---------- */

/** One keystroke in a shape: the shape's box on the board (board units, not screen pixels) and the key's hue. */
export interface Keystroke {
  x: number
  y: number
  w: number
  h: number
  /** Corner radius on the board; half the short side for a pill or ellipse. */
  radius: number
  hue: number
}

const strokeListeners = new Set<(k: Keystroke) => void>()

export function onKeystroke(l: (k: Keystroke) => void) {
  strokeListeners.add(l)
  return () => {
    strokeListeners.delete(l)
  }
}

export function sendKeystroke(k: Keystroke) {
  for (const l of strokeListeners) l(k)
}

export const reducedMotion = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
