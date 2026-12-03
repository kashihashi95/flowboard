import type { Doc, Pt, Rect } from './types'

/** A force layout in the spirit of Obsidian's graph view: connected shapes
 *  pull toward each other, every shape pushes the others away, and a gentle
 *  pull toward the middle keeps the board from drifting apart. Pinned shapes
 *  (being dragged or edited) push others but don't move.
 *
 *  With a home layout (the Tidy up arrangement), every shape and section also
 *  has a soft spring to its tidy spot. The graph forces then act only as a
 *  gentle wobble that fades as the board cools, so it always comes to rest in
 *  the tidy layout, and shapes dragged away spring back to their spot. */

export interface Sim {
  vel: Map<string, Pt>
  /** Energy left; forces scale with it and it cools every frame. */
  alpha: number
  /** Point the board is pulled toward (its middle when physics started). */
  anchor: Pt | null
  /** Where each shape and section comes to rest (top-left and size). */
  home: Map<string, Rect> | null
}

export const newSim = (home: Map<string, Rect> | null = null): Sim => ({ vel: new Map(), alpha: 1, anchor: null, home })

export const reheat = (sim: Sim, to = 0.6) => {
  sim.alpha = Math.max(sim.alpha, to)
}

const REPEL = 90000
const SPRING = 0.035
const GAP = 70
const GRAVITY = 0.0025
const DAMPING = 0.72
const MAX_SPEED = 40
const MARGIN = 18
/** Pull toward the home spot. With DAMPING this overshoots a little, so things wobble. */
const HOME = 0.04
/** How strong the graph forces are, next to the home springs. */
const SIDE = 0.3
/** How fast a shape grows or shrinks to its home size, per frame. */
const RESIZE = 0.18

/** What `step` changes on a node: position, and size while easing to its home size. */
export type Move = Pt & { w?: number; h?: number }

/** One frame. Returns new top-left positions for shapes that moved, or null when settled. */
export function step(doc: Doc, sim: Sim, pinned: Set<string>): Map<string, Move> | null {
  const home = sim.home
  // Shapes pinned onto an image ride along with it. Sections only take part when they have a home.
  const bodies = doc.nodes.filter((n) => n.kind !== 'section' && !n.on)
  const sections = home ? doc.nodes.filter((n) => n.kind === 'section' && home.has(n.id)) : []
  if ((!bodies.length && !sections.length) || sim.alpha < 0.004) return null
  const c = bodies.map((n) => ({ x: n.x + n.w / 2, y: n.y + n.h / 2 }))
  const r = bodies.map((n) => Math.hypot(n.w, n.h) / 2)
  if (!sim.anchor) sim.anchor = { x: c.reduce((s, p) => s + p.x, 0) / c.length, y: c.reduce((s, p) => s + p.y, 0) / c.length }
  const index = new Map(bodies.map((n, i) => [n.id, i]))
  const f = bodies.map(() => ({ x: 0, y: 0 }))
  // With a home, the graph forces are a secondary wobble that dies away completely as it
  // cools, leaving only the home springs for the last stretch so nothing rests a little off.
  const a = home ? sim.alpha * SIDE * Math.min(1, Math.max(0, (sim.alpha - 0.03) / 0.2)) : sim.alpha
  const floor = (v: number) => (home ? a : Math.max(a, v))

  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      let dx = c[j].x - c[i].x
      let dy = c[j].y - c[i].y
      if (dx === 0 && dy === 0) {
        dx = Math.random() - 0.5
        dy = Math.random() - 0.5
      }
      const d = Math.max(Math.hypot(dx, dy), 1)
      const ux = dx / d
      const uy = dy / d
      // Repulsion falls off with distance, measured between the shapes' edges.
      const gap = Math.max(d - (r[i] + r[j]) * 0.6, 20)
      const rep = (REPEL * a) / (gap * gap)
      f[i].x -= ux * rep
      f[i].y -= uy * rep
      f[j].x += ux * rep
      f[j].y += uy * rep
      // Overlapping boxes are pushed straight apart.
      const ox = (bodies[i].w + bodies[j].w) / 2 + MARGIN - Math.abs(dx)
      const oy = (bodies[i].h + bodies[j].h) / 2 + MARGIN - Math.abs(dy)
      if (ox > 0 && oy > 0) {
        const push = home ? Math.min(0.25, a) : 0.25
        if (ox < oy) {
          const s = Math.sign(dx) * ox * push
          f[i].x -= s
          f[j].x += s
        } else {
          const s = Math.sign(dy) * oy * push
          f[i].y -= s
          f[j].y += s
        }
      }
    }
  }

  // A connector to a pinned shape pulls on its image.
  const holder = new Map(doc.nodes.filter((n) => n.on).map((n) => [n.id, n.on!.id]))
  const body = (id?: string) => (id ? index.get(holder.get(id) ?? id) : undefined)
  for (const e of doc.edges) {
    const i = body(e.from.nodeId)
    const j = body(e.to.nodeId)
    if (i === undefined || j === undefined || i === j) continue
    const dx = c[j].x - c[i].x
    const dy = c[j].y - c[i].y
    const d = Math.max(Math.hypot(dx, dy), 1)
    const rest = (r[i] + r[j]) * 0.8 + GAP
    // Long connectors in a tidy layout are meant to be long: only nudge, however far apart.
    const stretch = home ? Math.max(-150, Math.min(150, d - rest)) : d - rest
    const k = stretch * SPRING * floor(0.15)
    f[i].x += (dx / d) * k
    f[i].y += (dy / d) * k
    f[j].x -= (dx / d) * k
    f[j].y -= (dy / d) * k
  }

  const out = new Map<string, Move>()
  let energy = 0
  // Moves one shape or section by its velocity, easing its size toward home.
  const advance = (n: Doc['nodes'][number], fx: number, fy: number) => {
    const h = home?.get(n.id)
    const cx = n.x + n.w / 2
    const cy = n.y + n.h / 2
    if (h) {
      fx += (h.x + h.w / 2 - cx) * HOME
      fy += (h.y + h.h / 2 - cy) * HOME
    }
    const v = sim.vel.get(n.id) ?? { x: 0, y: 0 }
    let vx = (v.x + fx) * DAMPING
    let vy = (v.y + fy) * DAMPING
    const speed = Math.hypot(vx, vy)
    if (speed > MAX_SPEED) {
      vx *= MAX_SPEED / speed
      vy *= MAX_SPEED / speed
    }
    sim.vel.set(n.id, { x: vx, y: vy })
    energy = Math.max(energy, Math.abs(vx), Math.abs(vy))
    let w = n.w
    let hh = n.h
    if (h && (w !== h.w || hh !== h.h)) {
      w = Math.abs(h.w - w) < 0.5 ? h.w : w + (h.w - w) * RESIZE
      hh = Math.abs(h.h - hh) < 0.5 ? h.h : hh + (h.h - hh) * RESIZE
      energy = Math.max(energy, 0.1)
    }
    const sized = w !== n.w || hh !== n.h
    if (Math.abs(vx) + Math.abs(vy) > 0.01 || sized)
      out.set(n.id, sized ? { x: cx + vx - w / 2, y: cy + vy - hh / 2, w, h: hh } : { x: n.x + vx, y: n.y + vy })
  }
  bodies.forEach((n, i) => {
    if (pinned.has(n.id)) {
      sim.vel.set(n.id, { x: 0, y: 0 })
      return
    }
    // The home springs keep the board in place, so it needs no pull to the middle.
    if (!home) {
      f[i].x += (sim.anchor!.x - c[i].x) * GRAVITY * Math.max(a, 0.2)
      f[i].y += (sim.anchor!.y - c[i].y) * GRAVITY * Math.max(a, 0.2)
    }
    advance(n, f[i].x, f[i].y)
  })
  for (const n of sections) {
    if (pinned.has(n.id)) sim.vel.set(n.id, { x: 0, y: 0 })
    else advance(n, 0, 0)
  }
  sim.alpha *= 0.985
  // Settled: stop until something stirs it again.
  if (!home) {
    if (energy < 0.03 && sim.alpha < 0.3) sim.alpha = 0
    return out.size ? out : null
  }
  // With a home, wait until the wobble has died away, then put everything exactly on its spot.
  // (Or once it has cooled right down regardless, so a slow last creep can't leave it a pixel off.)
  if ((energy < 0.05 && sim.alpha < 0.05) || sim.alpha < 0.005) {
    sim.alpha = 0
    for (const n of [...bodies, ...sections]) {
      const h = home.get(n.id)
      if (!h || pinned.has(n.id)) continue
      sim.vel.set(n.id, { x: 0, y: 0 })
      if (n.x !== h.x || n.y !== h.y || n.w !== h.w || n.h !== h.h) out.set(n.id, { ...h })
    }
  }
  return out.size ? out : null
}

/** True when every shape and section with a home is resting exactly on it. */
export function atHome(doc: Doc, sim: Sim): boolean {
  if (!sim.home) return false
  return doc.nodes.every((n) => {
    const h = sim.home!.get(n.id)
    return !h || (n.x === h.x && n.y === h.y && n.w === h.w && n.h === h.h)
  })
}
