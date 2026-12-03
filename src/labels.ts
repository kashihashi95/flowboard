// Where connector labels are drawn, and which ones stack.
//
// Connectors that share a trunk often carry the same label ("Opt", "Yes"…),
// which used to repeat all the way down the shared line. Labels with the same
// text on connectors that run together from the same point are drawn once, as
// a stack, on the stretch they share.

import { dist, edgeGeometry, edgePolyline, laneKey, lineHeight, measure, polylineAt } from './geometry'
import { LABEL_FONT } from './render'
import type { EdgeEl, NodeEl, Pt, Rect } from './types'

/** A label as drawn: one connector's own, or a stack standing for several. */
export interface LabelSpot {
  /** The connector the label is drawn for (the first of a stack). */
  id: string
  at: Pt
  /** Every connector a stacked label stands for, in board order. */
  members: string[]
  /** The line the label can slide along, measured from `from`'s end of each
   *  member (see `reversed`). For a stack, the stretch all members share. */
  track: Pt[]
  /** Per member: its full length, and whether `track` runs from its far end. */
  lines: { id: string; total: number; reversed: boolean }[]
}

/** Shortest shared stretch that counts as "on the same trunk". */
const MIN_SHARED = 24

export function lengthOf(pts: Pt[]): number {
  let total = 0
  for (let i = 1; i < pts.length; i++) total += dist(pts[i - 1], pts[i])
  return total
}

/** The point `s` along a polyline, by length. */
export function pointAtLength(pts: Pt[], s: number): Pt {
  const total = lengthOf(pts)
  return total > 0 ? polylineAt(pts, s / total) : pts[0]
}

/** The first `len` of a polyline. */
function prefix(pts: Pt[], len: number): Pt[] {
  const out: Pt[] = [pts[0]]
  let left = len
  for (let i = 1; i < pts.length && left > 0; i++) {
    const seg = dist(pts[i - 1], pts[i])
    if (seg >= left) {
      const k = left / seg
      out.push({ x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * k, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * k })
      return out
    }
    out.push(pts[i])
    left -= seg
  }
  return out
}

/** How far two lines that start at the same point run together. */
function sharedLength(a: Pt[], b: Pt[]): number {
  const max = Math.min(lengthOf(a), lengthOf(b))
  let ok = 0
  for (let s = 2; s <= max; s += 2) {
    if (dist(pointAtLength(a, s), pointAtLength(b, s)) > 1.5) break
    ok = s
  }
  return ok
}

/** The nearest point on a polyline to `p`, as a distance along it. */
export function projectOnto(pts: Pt[], p: Pt): number {
  let best = { d: Infinity, s: 0 }
  let run = 0
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]
    const b = pts[i]
    const seg = dist(a, b)
    const k = seg > 0 ? Math.min(Math.max(((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / (seg * seg), 0), 1) : 0
    const q = { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }
    const d = dist(p, q)
    if (d < best.d) best = { d, s: run + seg * k }
    run += seg
  }
  return best.s
}

/** Where every visible connector label goes. Connectors in `skip` get none. */
export function layoutLabels(edges: EdgeEl[], nodes: Map<string, NodeEl>, skip: Set<string>): LabelSpot[] {
  const labeled = edges.filter((e) => e.label.trim() && !skip.has(e.id))
  const lines = new Map(labeled.map((e) => [e.id, edgePolyline(e, nodes)]))
  const order = new Map(labeled.map((e, i) => [e.id, i]))
  const stacked = new Set<string>()
  const out: LabelSpot[] = []

  const pass = (end: 'from' | 'to') => {
    const groups = new Map<string, EdgeEl[]>()
    for (const e of labeled) {
      const pts = lines.get(e.id)!
      if (stacked.has(e.id) || !e[end].nodeId || pts.length < 2) continue
      const p = end === 'from' ? pts[0] : pts[pts.length - 1]
      const key = `${e[end].nodeId}|${Math.round(p.x)},${Math.round(p.y)}|${laneKey(e)}`
      groups.set(key, [...(groups.get(key) ?? []), e])
    }
    for (let g of groups.values()) {
      // Seed a stack with the first connector and take in the others that run
      // along with it; whoever is left over can form another stack.
      while (g.length >= 2) {
        const seq = (e: EdgeEl) => (end === 'from' ? lines.get(e.id)! : [...lines.get(e.id)!].reverse())
        const seed = g[0]
        const seedPts = seq(seed)
        let shared = Infinity
        const members = [seed]
        const rest: EdgeEl[] = []
        for (const e of g.slice(1)) {
          const s = sharedLength(seedPts, seq(e))
          if (s >= MIN_SHARED) {
            members.push(e)
            shared = Math.min(shared, s)
          } else rest.push(e)
        }
        if (members.length >= 2) {
          members.sort((a, b) => order.get(a.id)! - order.get(b.id)!)
          const track = prefix(seedPts, shared)
          const memberLines = members.map((e) => ({ id: e.id, total: lengthOf(lines.get(e.id)!), reversed: end === 'to' }))
          // The first connector's own label position, slid onto the shared stretch;
          // the middle of that stretch when none has been set.
          const lead = members[0]
          const s = lead.labelAt === undefined ? shared / 2 : projectOnto(track, polylineAt(lines.get(lead.id)!, lead.labelAt))
          out.push({ id: lead.id, at: pointAtLength(track, s), members: members.map((e) => e.id), track, lines: memberLines })
          for (const e of members) stacked.add(e.id)
        }
        g = rest
      }
    }
  }
  pass('from')
  pass('to')

  for (const e of labeled) {
    if (stacked.has(e.id)) continue
    const pts = lines.get(e.id)!
    out.push({ id: e.id, at: edgeGeometry(e, nodes).mid, members: [e.id], track: pts, lines: [{ id: e.id, total: lengthOf(pts), reversed: false }] })
  }
  return spreadOut(out, edges, nodes)
}

/** The box a label draws in (see EdgeLabel). */
function labelBox(label: string, at: Pt): Rect {
  const lines = label.split('\n')
  const w = Math.max(...lines.map((l) => measure(l, LABEL_FONT)), 0) + 14
  const h = lines.length * lineHeight(LABEL_FONT) + 6
  return { x: at.x - w / 2, y: at.y - h / 2, w, h }
}

const overlaps = (a: Rect, b: Rect, pad = 2) => a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad

/** Labels never draw on top of each other: one that would is slid along its
 *  own line to the nearest free spot, keeping off shapes where it can. Only
 *  where it's drawn changes, not the saved label-at. */
function spreadOut(spots: LabelSpot[], edges: EdgeEl[], nodes: Map<string, NodeEl>): LabelSpot[] {
  const byId = new Map(edges.map((e) => [e.id, e]))
  const shapes = [...nodes.values()].filter((n) => n.kind !== 'section')
  const placed: Rect[] = []
  return spots.map((spot) => {
    const label = byId.get(spot.id)?.label ?? ''
    const len = lengthOf(spot.track)
    const s0 = projectOnto(spot.track, spot.at)
    const free = (r: Rect) => !placed.some((p) => overlaps(r, p))
    const box0 = labelBox(label, spot.at)
    if (free(box0) || len < 1) {
      placed.push(box0)
      return spot
    }
    const step = 6
    const edge = Math.min(12, len / 4)
    let best: { at: Pt; box: Rect } | undefined
    for (let k = 1; k * step < len; k++) {
      for (const s of [s0 + k * step, s0 - k * step]) {
        if (s < edge || s > len - edge) continue
        const at = pointAtLength(spot.track, s)
        const box = labelBox(label, at)
        if (!free(box)) continue
        if (!shapes.some((n) => overlaps(box, n, 0))) {
          placed.push(box)
          return { ...spot, at }
        }
        best ??= { at, box }
      }
    }
    if (best) {
      placed.push(best.box)
      return { ...spot, at: best.at }
    }
    placed.push(box0)
    return spot
  })
}

/** Each member's `labelAt` for a label slid to `s` along its track; undefined
 *  puts it back in its default spot (the middle). */
export function labelAtFor(spot: LabelSpot, s: number, toDefault: boolean): Map<string, number | undefined> {
  const out = new Map<string, number | undefined>()
  for (const l of spot.lines) {
    if (toDefault || l.total <= 0) {
      out.set(l.id, undefined)
      continue
    }
    const t = Math.min(Math.max(s / l.total, 0), 1)
    out.set(l.id, Math.round((l.reversed ? 1 - t : t) * 1000) / 1000)
  }
  return out
}
