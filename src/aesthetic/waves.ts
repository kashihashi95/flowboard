import { envelope, type Ripple } from './effects'
import type { Pond, Tint } from './pond'
import type { TypingEffect } from './settings'

/** Colored wave fronts for the water picture. */
export function tints(rips: Ripple[], effect: TypingEffect, reach: number, speed: number, strength: number, now: number): Tint[] {
  const life = (reach / speed) * 1000
  const out: Tint[] = []
  for (const r of rips) {
    const p = (now - r.t0) / life
    if (p < 0 || p >= 1) continue
    const box = effect === 'echo'
    out.push({
      x: r.x,
      y: r.y,
      rgb: r.rgb,
      box: box ? [r.w / 2, r.h / 2, r.rad] : null,
      front: box ? p * reach : r.r0 + p * reach,
      alpha: envelope(p) * Math.min(1.3, strength),
    })
  }
  return out
}

/** Splash the water for one key: along the shape's outline for Shape echo, a wide swell for Soft waves, a drop otherwise. */
export function splash(pond: Pond, effect: TypingEffect, strength: number, x: number, y: number, w: number, h: number, rad: number, k = 1) {
  if (effect === 'echo') pond.drop(x, y, w / 2, h / 2, rad, 7 * k, 0.45 * strength, 1)
  else if (effect === 'waves') pond.drop(x, y, 0, 0, 0, Math.min(w, h) * 0.5 + 22 * k, 0.8 * strength, 0)
  else pond.drop(x, y, 0, 0, 0, 16 * k, 1.2 * strength, 0)
  pond.startle(x, y)
}
