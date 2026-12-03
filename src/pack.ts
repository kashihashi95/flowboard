// Lines that run side by side are drawn touching, like the lines on a transit
// map: no gap between them whatever their widths, and where they turn together
// each one bends around the one inside it.

import { baseRoutePoints, CORNER, cornerKey, laneKey, type Packed } from './geometry'
import type { EdgeEl, NodeEl, Pt } from './types'

/** Lines whose centers are at most this far apart (beyond touching) count as side by side. */
const SLACK = 8
/** Tidy up keeps parallel lines this far apart; those always count as side by side. */
const TIDY_LANE = 12.5

interface Seg {
  line: number
  k: number
  horiz: boolean
  c: number
  lo: number
  hi: number
  w: number
  key: string
  /** Breaks ties between lanes on the same spot: their order along the side. */
  tie: number
}

function find(parent: number[], i: number): number {
  while (parent[i] !== i) i = parent[i] = parent[parent[i]]
  return i
}

export function packLanes(edges: EdgeEl[], nodes: Map<string, NodeEl>): Map<string, Packed> {
  const lines = edges.filter((e) => e.route === 'elbow').map((e) => ({ e, from: baseRoutePoints(e, nodes) }))
  const out = new Map<string, Packed>()
  if (lines.length < 2) return out
  const moved = lines.map((l) => l.from.map((p) => ({ ...p })))

  const segOf = (line: number, k: number, pts: Pt[], tie = 0): Seg | undefined => {
    const a = pts[k]
    const b = pts[k + 1]
    const horiz = Math.abs(a.y - b.y) < 0.01
    if (!horiz && Math.abs(a.x - b.x) >= 0.01) return undefined
    const e = lines[line].e
    return { line, k, horiz, c: horiz ? a.y : a.x, lo: horiz ? Math.min(a.x, b.x) : Math.min(a.y, b.y), hi: horiz ? Math.max(a.x, b.x) : Math.max(a.y, b.y), w: e.width, key: laneKey(e), tie }
  }

  /** Slide groups of side-by-side stretches together until they touch. `splitKeys`:
   *  stretches on the very same spot still part when they belong to different lines. */
  const pack = (segs: Seg[], splitKeys: boolean, fits: (g: Seg[], c: Map<Seg, number>) => boolean) => {
    const parent = segs.map((_, i) => i)
    for (let i = 0; i < segs.length; i++)
      for (let j = i + 1; j < segs.length; j++) {
        const A = segs[i]
        const B = segs[j]
        if (A.line === B.line || A.horiz !== B.horiz) continue
        if (Math.abs(A.c - B.c) > Math.max(TIDY_LANE, (A.w + B.w) / 2 + SLACK)) continue
        if (Math.min(A.hi, B.hi) - Math.max(A.lo, B.lo) <= (splitKeys ? -0.5 : 4)) continue
        parent[find(parent, i)] = find(parent, j)
      }
    const groups = new Map<number, Seg[]>()
    segs.forEach((s, i) => {
      const r = find(parent, i)
      groups.set(r, [...(groups.get(r) ?? []), s])
    })
    for (const g of groups.values()) {
      if (new Set(g.map((s) => s.line)).size < 2) continue
      // Lanes: stretches on (nearly) the same line are one lane (a shared trunk).
      const sorted = [...g].sort((a, b) => Math.round(a.c * 2) / 2 - Math.round(b.c * 2) / 2 || (splitKeys ? a.tie - b.tie : 0))
      const lanes: Seg[][] = []
      for (const s of sorted) {
        const last = lanes[lanes.length - 1]
        const prev = last?.[last.length - 1]
        if (prev && Math.abs(s.c - prev.c) < 0.75 && (!splitKeys || s.key === prev.key)) last.push(s)
        else lanes.push([s])
      }
      if (lanes.length < 2) continue
      const widths = lanes.map((l) => Math.max(...l.map((s) => s.w)))
      const total = widths.reduce((a, b) => a + b, 0)
      const center = (lanes[0][0].c + lanes[lanes.length - 1][0].c) / 2
      let at = center - total / 2
      const place = new Map<Seg, number>()
      lanes.forEach((lane, i) => {
        for (const s of lane) place.set(s, at + widths[i] / 2)
        at += widths[i]
      })
      if (!fits(g, place)) continue
      for (const [s, c] of place) {
        const p = moved[s.line]
        if (s.horiz) p[s.k].y = p[s.k + 1].y = c
        else p[s.k].x = p[s.k + 1].x = c
      }
    }
  }

  // ---- stretches between two corners ----
  const inner: Seg[] = []
  lines.forEach((l, line) => {
    for (let k = 1; k + 2 < l.from.length; k++) {
      const s = segOf(line, k, l.from)
      if (s) inner.push(s)
    }
  })
  pack(inner, false, () => true)

  // ---- stretches into a shape: each lane gets its own spot along the side ----
  // So a bundle stays a band of lines all the way to the box instead of
  // closing up into one point. Lanes are ordered to nest around their corner.
  const outer: Seg[] = []
  lines.forEach((_, line) => {
    const p = moved[line]
    // A straight line has no corner to nest around: it keeps the middle (tie 0).
    if (p.length === 2) {
      const s = segOf(line, 0, p, 0)
      if (s) outer.push(s)
      return
    }
    for (const k of [0, p.length - 2]) {
      const [c0, c1, c2] = k === 0 ? [p[0], p[1], p[2]] : [p[k - 1], p[k], p[k + 1]]
      const a = { x: Math.sign(c1.x - c0.x), y: Math.sign(c1.y - c0.y) }
      const b = { x: Math.sign(c2.x - c1.x), y: Math.sign(c2.y - c1.y) }
      const horiz = Math.abs(p[k].y - p[k + 1].y) < 0.01
      // Position across the stretch, of the corner beside it, weighted by which way it turns.
      const u = { x: b.x - a.x, y: b.y - a.y }
      const tie = (horiz ? c1.x : c1.y) * u.x * u.y
      const s = segOf(line, k, p, tie)
      if (s) outer.push(s)
    }
  })
  pack(outer, true, (g, place) =>
    g.every((s) => {
      // The end must stay on its shape's side.
      const e = lines[s.line].e
      const last = moved[s.line].length - 2
      const c = place.get(s)!
      return [...(s.k === 0 ? [e.from] : []), ...(s.k === last ? [e.to] : [])].every((atEnd) => {
        const n = atEnd.nodeId ? nodes.get(atEnd.nodeId) : undefined
        if (!n) return true
        return s.horiz ? c >= n.y + 2 && c <= n.y + n.h - 2 : c >= n.x + 2 && c <= n.x + n.w - 2
      })
    }),
  )

  // A slide that would fold a line back on itself is undone for that line.
  lines.forEach((l, i) => {
    const a = l.from
    const b = moved[i]
    for (let k = 1; k < a.length; k++) {
      const d0 = { x: Math.sign(Math.round((a[k].x - a[k - 1].x) * 100)), y: Math.sign(Math.round((a[k].y - a[k - 1].y) * 100)) }
      const d1 = { x: Math.sign(Math.round((b[k].x - b[k - 1].x) * 100)), y: Math.sign(Math.round((b[k].y - b[k - 1].y) * 100)) }
      if (d0.x !== d1.x || d0.y !== d1.y || Math.hypot(b[k].x - b[k - 1].x, b[k].y - b[k - 1].y) < 1) {
        moved[i] = a.map((p) => ({ ...p }))
        break
      }
    }
  })

  // ---- corners turning together: the outer ones bend around the inner ones ----
  interface Corner { line: number; p: Pt; a: Pt; b: Pt; turn: string }
  const corners: Corner[] = []
  moved.forEach((p, line) => {
    for (let k = 1; k + 1 < p.length; k++) {
      const a = { x: Math.sign(p[k].x - p[k - 1].x), y: Math.sign(p[k].y - p[k - 1].y) }
      const b = { x: Math.sign(p[k + 1].x - p[k].x), y: Math.sign(p[k + 1].y - p[k].y) }
      if ((a.x && a.y) || (b.x && b.y) || (a.x === b.x && a.y === b.y)) continue
      corners.push({ line, p: p[k], a, b, turn: `${a.x},${a.y}|${b.x},${b.y}` })
    }
  })
  const cp = corners.map((_, i) => i)
  for (let i = 0; i < corners.length; i++)
    for (let j = i + 1; j < corners.length; j++) {
      const A = corners[i]
      const B = corners[j]
      if (A.line === B.line || A.turn !== B.turn) continue
      const dx = Math.abs(A.p.x - B.p.x)
      const dy = Math.abs(A.p.y - B.p.y)
      // Nested corners sit diagonally from each other.
      if (dx > 60 || dy > 60 || Math.abs(dx - dy) > 1 || dx < 0.5) continue
      cp[find(cp, i)] = find(cp, j)
    }
  const radii = lines.map(() => new Map<string, number>())
  const cg = new Map<number, Corner[]>()
  corners.forEach((c, i) => {
    const r = find(cp, i)
    cg.set(r, [...(cg.get(r) ?? []), c])
  })
  for (const g of cg.values()) {
    if (g.length < 2) continue
    // The inside of the turn is toward b - a; the innermost corner is furthest that way.
    const u = { x: g[0].b.x - g[0].a.x, y: g[0].b.y - g[0].a.y }
    const s = g.map((c) => c.p.x * u.x + c.p.y * u.y)
    const inner = Math.max(...s)
    g.forEach((c, i) => {
      const d = (inner - s[i]) / 2
      if (d > 0.25) radii[c.line].set(cornerKey(c.p), CORNER + d)
    })
  }

  lines.forEach((l, i) => {
    const changed = moved[i].some((p, k) => Math.abs(p.x - l.from[k].x) > 0.01 || Math.abs(p.y - l.from[k].y) > 0.01)
    if (changed || radii[i].size) out.set(l.e.id, { from: l.from, pts: moved[i], radii: radii[i] })
  })
  return out
}
