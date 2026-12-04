import type { TypingEffect } from './settings'

/** One wave on screen: where it started (CSS px), the shape it came from, its color and start time. */
export interface Ripple {
  x: number
  y: number
  w: number
  h: number
  rad: number
  /** Where the round waves start, so they leave from the shape's edge rather than its middle. */
  r0: number
  hue: number
  rgb: [number, number, number]
  t0: number
}

/** Colors of the board in the current theme. */
export interface Palette {
  dark: boolean
  bg: string
  dot: [number, number, number]
  shape: string
  ink: string
  /** Lightness used for wave colors: brighter on a dark board. */
  L: number
}

export interface FxOptions {
  /** Size factor for line widths and wave bands (1 on the board, smaller in the popup previews). */
  k: number
  /** Dot grid: spacing and where the first dot sits, as the board's own grid. */
  spacing: number
  ox: number
  oy: number
  dotR: number
  strength: number
  reach: number
  speed: number
  /** Always paint the board color and dots (the previews); otherwise only while a dot effect is moving. */
  fill: boolean
}

const TAU = Math.PI * 2

export function hsl2rgb(h: number, s: number, l: number): [number, number, number] {
  s /= 100
  l /= 100
  const k = (n: number) => (n + h / 30) % 12
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))
  return [f(0) * 255, f(8) * 255, f(4) * 255]
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  r = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

let probe: CanvasRenderingContext2D | null = null
/** A CSS color as [r, g, b]. */
export function parseColor(c: string): [number, number, number] {
  probe ??= document.createElement('canvas').getContext('2d')
  if (!probe) return [128, 128, 128]
  probe.fillStyle = '#808080'
  probe.fillStyle = c
  const v = String(probe.fillStyle)
  if (v.startsWith('#')) return [parseInt(v.slice(1, 3), 16), parseInt(v.slice(3, 5), 16), parseInt(v.slice(5, 7), 16)]
  const m = v.match(/[\d.]+/g)
  return m ? [+m[0], +m[1], +m[2]] : [128, 128, 128]
}

/** The board's colors, read from its CSS variables. */
export function readPalette(el: Element): Palette {
  const cs = getComputedStyle(el)
  const v = (n: string, d: string) => cs.getPropertyValue(n).trim() || d
  const bg = v('--canvas', '#f6f6f3')
  const [r, g, b] = parseColor(bg)
  const dark = r * 0.3 + g * 0.59 + b * 0.11 < 110
  return { dark, bg, dot: parseColor(v('--dots', '#d6d5cf')), shape: v('--shape', '#fff'), ink: v('--ink', '#1e1e1e'), L: dark ? 62 : 52 }
}

/** How strong a wave is at progress p (0 to 1): a quick rise, then a slow fade. */
export const envelope = (p: number) => Math.min(1, p / 0.05) * Math.pow(1 - p, 1.5)

/** Draws every live wave for the 2D typing effects. Returns whether anything was drawn. */
export function drawFx(ctx: CanvasRenderingContext2D, W: number, H: number, rips: Ripple[], effect: TypingEffect, o: FxOptions, now: number, th: Palette) {
  const k = o.k
  const life = (o.reach / o.speed) * 1000
  ctx.globalCompositeOperation = 'source-over'
  ctx.clearRect(0, 0, W, H)
  const act: { r: Ripple; p: number; a: number; front: number }[] = []
  for (const r of rips) {
    const p = (now - r.t0) / life
    if (p < 0 || p >= 1) continue
    act.push({ r, p, a: envelope(p) * o.strength, front: r.r0 + p * o.reach })
  }
  const dotFx = effect === 'dots' || effect === 'water'
  if (o.fill || (dotFx && act.length)) {
    // The dot grid, redrawn here so single dots can light up or move. Dots near a wave front are drawn one by one.
    ctx.fillStyle = th.bg
    ctx.fillRect(0, 0, W, H)
    const sp = o.spacing
    const dr = o.dotR
    const [br, bg, bb] = th.dot
    const lit: number[] = []
    const x0 = ((o.ox % sp) + sp) % sp
    const y0 = ((o.oy % sp) + sp) % sp
    ctx.fillStyle = `rgb(${br},${bg},${bb})`
    ctx.beginPath()
    for (let y = y0; y < H + sp; y += sp) {
      for (let x = x0; x < W + sp; x += sp) {
        if (dotFx && act.length) {
          // Each dot takes the color of the strongest wave on it, so fast typing stays colorful.
          let ws = 0
          let top: [number, number, number] | null = null
          let dx = 0
          let dy = 0
          for (const q of act) {
            const ex = x - q.r.x
            const ey = y - q.r.y
            const d = Math.hypot(ex, ey) || 1
            const ph = d - q.front
            let w: number
            if (effect === 'dots') {
              const s = 26 * k
              if (Math.abs(ph) > s * 2.6) continue
              w = Math.exp(-(ph * ph) / (s * s)) * q.a
            } else {
              const s = 30 * k
              if (Math.abs(ph) > s * 2.6) continue
              const env = Math.exp(-(ph * ph) / (s * s)) * q.a
              const push = 7 * k * Math.sin(ph / (7.5 * k)) * env
              dx += (ex / d) * push
              dy += (ey / d) * push
              w = env * 0.9
            }
            if (w > ws) {
              ws = w
              top = q.r.rgb
            }
          }
          if (ws > 0.015 && top) {
            lit.push(x + dx, y + dy, ws, top[0], top[1], top[2])
            continue
          }
        }
        ctx.moveTo(x + dr, y)
        ctx.arc(x, y, dr, 0, TAU)
      }
    }
    ctx.fill()
    for (let i = 0; i < lit.length; i += 6) {
      const w = Math.min(1, lit[i + 2])
      const t = Math.min(1, w * 1.3)
      ctx.fillStyle = `rgb(${(br + (lit[i + 3] - br) * t) | 0},${(bg + (lit[i + 4] - bg) * t) | 0},${(bb + (lit[i + 5] - bb) * t) | 0})`
      ctx.beginPath()
      ctx.arc(lit[i], lit[i + 1], dr * (1 + (effect === 'dots' ? 1.9 : 0.9) * w), 0, TAU)
      ctx.fill()
    }
  }
  if (effect !== 'rings' && effect !== 'waves' && effect !== 'echo') return act.length > 0
  // Overlapping waves add up on a dark board and deepen on a light one.
  ctx.globalCompositeOperation = th.dark ? 'lighter' : 'multiply'
  const thin = Math.max(1, 1.6 * k)
  const wide = 7 * k
  for (const q of act) {
    const { x, y, w, h, rad, hue } = q.r
    const c = (al: number) => `hsla(${hue.toFixed(0)},90%,${th.L}%,${Math.max(0, Math.min(1, al)).toFixed(3)})`
    if (effect === 'rings') {
      for (const [off, m] of [[0, 1], [20 * k, 0.42]]) {
        const rr = q.front - off
        if (rr <= 1) continue
        ctx.beginPath()
        ctx.arc(x, y, rr, 0, TAU)
        ctx.lineWidth = wide
        ctx.strokeStyle = c(q.a * m * 0.16)
        ctx.stroke()
        ctx.lineWidth = thin
        ctx.strokeStyle = c(q.a * m * 0.9)
        ctx.stroke()
      }
    } else if (effect === 'waves') {
      const band = (34 + q.p * 80) * k
      const rr = q.front
      const g = ctx.createRadialGradient(x, y, Math.max(0, rr - band), x, y, rr + band)
      g.addColorStop(0, c(0))
      g.addColorStop(0.5, c(q.a * (th.dark ? 0.42 : 0.5)))
      g.addColorStop(1, c(0))
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(x, y, rr + band, 0, TAU)
      ctx.fill()
    } else {
      for (let j = 0; j < 3; j++) {
        const pj = q.p - j * 0.08
        if (pj <= 0) continue
        const off = pj * o.reach
        const al = envelope(pj) * o.strength * (1 - j * 0.3)
        roundRect(ctx, x - w / 2 - off, y - h / 2 - off, w + 2 * off, h + 2 * off, rad + off)
        ctx.lineWidth = wide
        ctx.strokeStyle = c(al * 0.16)
        ctx.stroke()
        ctx.lineWidth = thin
        ctx.strokeStyle = c(al * 0.9)
        ctx.stroke()
      }
    }
  }
  ctx.globalCompositeOperation = 'source-over'
  return act.length > 0
}
