import { useEffect, useLayoutEffect, useRef } from 'react'
import type { View } from '../types'
import { drawFx, hsl2rgb, readPalette, type Palette, type Ripple } from './effects'
import { MODE, Pond } from './pond'
import { splash, tints } from './waves'
import { REACH, SPEED, STRENGTH, getAesthetic, onKeystroke, reducedMotion, useAesthetic, type Aesthetic } from './settings'

/** A keystroke wave, kept in board units so it follows the board when you pan or zoom. */
interface BoardRipple {
  x: number
  y: number
  w: number
  h: number
  rad: number
  hue: number
  t0: number
}

const MAX_RIPPLES = 48

/** How far and how fast waves go right now, in screen pixels. */
function motion(a: Aesthetic, W: number, H: number) {
  return { reach: REACH[a.reach] || Math.hypot(W, H), speed: SPEED[a.speed], strength: STRENGTH[a.strength] }
}

/**
 * Everything drawn behind the board's shapes: the typing waves and, when one is
 * chosen, a live water background. Sits inside the stage, under the SVG canvas.
 */
export function AestheticLayer({ view, gridSize }: { view: View; gridSize: number }) {
  const a = useAesthetic()
  const glRef = useRef<HTMLCanvasElement>(null)
  const fxRef = useRef<HTMLCanvasElement>(null)
  const viewRef = useRef({ view, gridSize })
  useLayoutEffect(() => {
    viewRef.current = { view, gridSize }
  })
  const ripples = useRef<BoardRipple[]>([])
  const pondRef = useRef<Pond | null>(null)
  const palette = useRef<Palette | null>(null)
  const raf = useRef(0)
  const size = useRef({ W: 0, H: 0, dpr: 1 })
  const kick = useRef<() => void>(() => {})

  const live = a.background !== 'dots'

  // The water renderer lives only while a water background is chosen.
  useEffect(() => {
    const cv = glRef.current
    if (!live || !cv) return
    const pond = new Pond(cv)
    if (!pond.ok) return
    pondRef.current = pond
    const { W, H, dpr } = size.current
    if (W) pond.resize(W, H, Math.min(dpr, 1.25))
    kick.current()
    return () => {
      pondRef.current = null
      pond.dispose()
    }
  }, [live])

  useEffect(() => {
    const fx = fxRef.current
    const gl = glRef.current
    const stage = fx?.parentElement
    if (!fx || !gl || !stage) return
    const ctx = fx.getContext('2d')
    if (!ctx) return
    palette.current = readPalette(stage)

    let lastDraw = 0
    const tick = (now: number) => {
      raf.current = 0
      const s = getAesthetic()
      // A calm pond (no waves from typing) is drawn at about 30 frames a second to spare the battery.
      if (s.background !== 'dots' && !ripples.current.length && now - lastDraw < 30 && !reducedMotion()) {
        raf.current = requestAnimationFrame(tick)
        return
      }
      lastDraw = now
      const { W, H } = size.current
      const pal = (palette.current ??= readPalette(stage))
      const { view: v } = viewRef.current
      const z = v.zoom
      const m = motion(s, W, H)
      const life = (m.reach / m.speed) * 1000
      ripples.current = ripples.current.filter((r) => now - r.t0 < life)
      const rips: Ripple[] = ripples.current.map((r) => {
        const w = r.w * z
        const h = r.h * z
        return { x: v.x + r.x * z, y: v.y + r.y * z, w, h, rad: r.rad * z, r0: Math.min(w, h) * 0.35, hue: r.hue, rgb: hsl2rgb(r.hue, 90, pal.L), t0: r.t0 }
      })
      const pond = pondRef.current
      const water = !!pond?.ok && s.background !== 'dots'
      stage.classList.toggle('livebg', water)
      gl.style.display = water ? 'block' : 'none'
      const fxOn = s.effect !== 'glow' && s.effect !== 'off'
      if (water && pond) {
        ctx.clearRect(0, 0, W, H)
        pond.frame(now, {
          mode: MODE[s.background as keyof typeof MODE],
          dark: pal.dark,
          speed: m.speed,
          reach: m.reach,
          still: reducedMotion(),
          ripples: fxOn ? tints(rips, s.effect, m.reach, m.speed, m.strength, now) : [],
        })
      } else {
        const { gridSize: g } = viewRef.current
        drawFx(ctx, W, H, fxOn ? rips : [], s.effect, { k: 1, spacing: g, ox: v.x + g / 2, oy: v.y + g / 2, dotR: 1.2, strength: m.strength, reach: m.reach, speed: m.speed, fill: false }, now, pal)
      }
      if (ripples.current.length || (water && !reducedMotion())) raf.current = requestAnimationFrame(tick)
    }
    kick.current = () => {
      if (!raf.current) raf.current = requestAnimationFrame(tick)
    }

    const resize = () => {
      const r = stage.getBoundingClientRect()
      const W = Math.max(1, r.width)
      const H = Math.max(1, r.height)
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      size.current = { W, H, dpr }
      fx.width = Math.round(W * dpr)
      fx.height = Math.round(H * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      pondRef.current?.resize(W, H, Math.min(dpr, 1.25))
      kick.current()
    }
    const ro = new ResizeObserver(resize)
    ro.observe(stage)
    resize()

    const mq = window.matchMedia?.('(prefers-color-scheme: dark)')
    const onScheme = () => {
      palette.current = null
      kick.current()
    }
    mq?.addEventListener?.('change', onScheme)

    const off = onKeystroke((k) => {
      const s = getAesthetic()
      if (s.effect === 'glow' || s.effect === 'off') return
      palette.current = readPalette(stage)
      const now = performance.now()
      ripples.current.push({ x: k.x + k.w / 2, y: k.y + k.h / 2, w: k.w, h: k.h, rad: k.radius, hue: k.hue, t0: now })
      if (ripples.current.length > MAX_RIPPLES) ripples.current.shift()
      const pond = pondRef.current
      if (pond?.ok && s.background !== 'dots') {
        const { view: v } = viewRef.current
        const z = v.zoom
        splash(pond, s.effect, STRENGTH[s.strength], v.x + (k.x + k.w / 2) * z, v.y + (k.y + k.h / 2) * z, k.w * z, k.h * z, k.radius * z)
      }
      kick.current()
    })

    return () => {
      off()
      ro.disconnect()
      mq?.removeEventListener?.('change', onScheme)
      cancelAnimationFrame(raf.current)
      raf.current = 0
      stage.classList.remove('livebg')
    }
  }, [])

  // Redraw once when the settings or the view change (waves follow the board).
  useEffect(() => {
    kick.current()
  }, [a, view.x, view.y, view.zoom])

  return (
    <>
      <canvas ref={glRef} className="aes-layer" aria-hidden="true" style={{ display: 'none' }} />
      <canvas ref={fxRef} className="aes-layer" aria-hidden="true" />
    </>
  )
}
