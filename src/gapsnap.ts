import type { Rect } from './types'

/** One equal-spacing marker: the gap from `a` to `b` along the axis, drawn across at `at`.
 *  axis 'y' is a vertical gap (shapes stacked), 'x' a horizontal one (shapes side by side). */
export interface GapMark {
  axis: 'x' | 'y'
  a: number
  b: number
  at: number
}

interface GapResult {
  /** How far to move along the axis to match a gap, when one is within reach. */
  d?: number
  marks: GapMark[]
}

const EQ = 0.5

/** Solve the vertical case; the horizontal one runs the same code on swapped rects. */
function snapAxis(r: Rect, others: Rect[], th: number): GapResult {
  const overlapX = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w
  const bottom = (o: Rect) => o.y + o.h
  const mid = r.y + r.h / 2

  // Gaps that already exist between neighbouring shapes, leaving out any the moving shape sits in.
  const pairs: { a: Rect; b: Rect; g: number }[] = []
  for (const a of others) {
    let best: Rect | undefined
    for (const b of others) {
      if (b === a || b.y < bottom(a) || !overlapX(a, b)) continue
      if (!best || b.y < best.y) best = b
    }
    if (!best) continue
    const inside = overlapX(r, a) && overlapX(r, best) && r.y < best.y && bottom(r) > bottom(a)
    if (!inside) pairs.push({ a, b: best, g: best.y - bottom(a) })
  }

  // The moving shape's nearest neighbours above and below.
  let above: Rect | undefined
  let below: Rect | undefined
  for (const o of others) {
    if (!overlapX(r, o)) continue
    if (bottom(o) <= mid && (!above || bottom(o) > bottom(above))) above = o
    if (o.y >= mid && (!below || o.y < below.y)) below = o
  }

  let d: number | undefined
  const consider = (y: number) => {
    const dd = y - r.y
    if (Math.abs(dd) <= th && (d === undefined || Math.abs(dd) < Math.abs(d))) d = dd
  }
  for (const { g } of pairs) {
    if (above) consider(bottom(above) + g)
    if (below) consider(below.y - g - r.h)
  }
  // Centred between the two neighbours, so both gaps match.
  if (above && below && below.y - bottom(above) >= r.h) consider((bottom(above) + below.y - r.h) / 2)

  // Markers for the moving shape's own gaps that match, plus every equal gap among the others.
  const marks: GapMark[] = []
  const y = r.y + (d ?? 0)
  const moved = { ...r, y }
  const mark = (a: Rect, b: Rect) => {
    const l = Math.max(a.x, b.x)
    const rr = Math.min(a.x + a.w, b.x + b.w)
    marks.push({ axis: 'y', a: bottom(a), b: b.y, at: (l + rr) / 2 })
  }
  const mine: { a: Rect; b: Rect; g: number }[] = []
  if (above && y - bottom(above) >= 0) mine.push({ a: above, b: moved, g: y - bottom(above) })
  if (below && below.y - bottom(moved) >= 0) mine.push({ a: moved, b: below, g: below.y - bottom(moved) })
  const matched = new Set<number>()
  for (const m of mine) {
    const same = pairs.filter((p) => Math.abs(p.g - m.g) < EQ)
    const twin = mine.some((o) => o !== m && Math.abs(o.g - m.g) < EQ)
    if (!same.length && !twin) continue
    mark(m.a, m.b)
    for (const p of same) matched.add(pairs.indexOf(p))
  }
  for (const i of matched) mark(pairs[i].a, pairs[i].b)
  return { d, marks }
}

const swap = (r: Rect): Rect => ({ x: r.y, y: r.x, w: r.h, h: r.w })
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

/** FigJam-style equal spacing: while `r` moves, nudge it so its gap to a neighbour
 *  matches a gap that already exists between nearby shapes. Only shapes in `view`
 *  (what's on screen) count. Returns the nudge per axis and the markers to draw. */
export function snapGaps(r: Rect, others: Rect[], view: Rect, th: number): { dx?: number; dy?: number; marks: GapMark[] } {
  const near = others.filter((o) => overlaps(o, view)).slice(0, 400)
  const v = snapAxis(r, near, th)
  const h = snapAxis(swap(r), near.map(swap), th)
  return { dx: h.d, dy: v.d, marks: [...v.marks, ...h.marks.map((m): GapMark => ({ ...m, axis: 'x' }))] }
}
