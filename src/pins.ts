import type { Doc, ImagePin, NodeEl, Rect } from './types'

/** Shapes pinned onto an image (NodeEl.on) move and resize with it, like a
 *  box drawn over a button in a screenshot. A shape is pinned when it is
 *  placed wholly inside an image drawn below it, and unpinned when moved off. */

const r4 = (v: number) => Math.round(v * 10000) / 10000

export const canPin = (n: NodeEl) => n.kind !== 'section' && n.kind !== 'image'

/** Where a pinned shape sits on the board, from its image. */
export const pinnedRect = (img: Rect, on: Rect): Rect => ({
  x: img.x + on.x * img.w,
  y: img.y + on.y * img.h,
  w: Math.max(on.w * img.w, 4),
  h: Math.max(on.h * img.h, 4),
})

/** The pin for `n` placed where it is now: the topmost image below it that holds it wholly. */
export function pinFor(nodes: NodeEl[], n: NodeEl): ImagePin | undefined {
  if (!canPin(n)) return undefined
  const at = nodes.indexOf(n)
  for (let i = (at < 0 ? nodes.length : at) - 1; i >= 0; i--) {
    const img = nodes[i]
    if (img.kind !== 'image' || img.w <= 0 || img.h <= 0) continue
    if (n.x >= img.x - 0.5 && n.y >= img.y - 0.5 && n.x + n.w <= img.x + img.w + 0.5 && n.y + n.h <= img.y + img.h + 0.5)
      return { id: img.id, x: r4((n.x - img.x) / img.w), y: r4((n.y - img.y) / img.h), w: r4(n.w / img.w), h: r4(n.h / img.h) }
  }
  return undefined
}

const sameRect = (a: Rect, b: Rect) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h
const samePin = (a?: ImagePin, b?: ImagePin) => (!a || !b ? a === b : a.id === b.id && sameRect(a, b))
const unpin = (n: NodeEl): NodeEl => {
  const { on: _, ...rest } = n
  return rest
}

/** Bring `next` in line with its pins after an edit from `prev`: shapes on an
 *  image that moved or resized follow it. With `repin`, shapes that were
 *  placed, moved or resized themselves are pinned to the image they now sit on
 *  (or unpinned). Returns `next` itself when nothing changes. */
export function syncPins(prev: Doc, next: Doc, repin: boolean): Doc {
  if (prev === next) return next
  if (!next.nodes.some((n) => n.kind === 'image' || n.on)) return next
  const before = new Map(prev.nodes.map((n) => [n.id, n]))
  const byId = new Map(next.nodes.map((n) => [n.id, n]))
  let changed = false
  const nodes = next.nodes.map((n) => {
    if (!canPin(n)) return n
    const was = before.get(n.id)
    if (repin && (!was || !sameRect(was, n))) {
      const on = pinFor(next.nodes, n)
      if (samePin(on, n.on)) return n
      changed = true
      return on ? { ...n, on } : unpin(n)
    }
    if (!n.on) return n
    const img = byId.get(n.on.id)
    if (!img || img.kind !== 'image') {
      changed = true
      return unpin(n)
    }
    // Follow the image only when it moved and the shape didn't move on its own
    // (dragged along with it, or by hand).
    const imgWas = before.get(img.id)
    if ((imgWas && sameRect(imgWas, img)) || (was && !sameRect(was, n))) return n
    const r = pinnedRect(img, n.on)
    if (sameRect(r, n)) return n
    changed = true
    return { ...n, ...r }
  })
  return changed ? { ...next, nodes } : next
}

/** Every pinned shape put back on its image (after a layout moved the images). */
export function followPins(doc: Doc): Doc {
  const byId = new Map(doc.nodes.map((n) => [n.id, n]))
  let changed = false
  const nodes = doc.nodes.map((n) => {
    const img = n.on && byId.get(n.on.id)
    if (!n.on) return n
    changed = true
    return img && img.kind === 'image' ? { ...n, ...pinnedRect(img, n.on) } : unpin(n)
  })
  return changed ? { ...doc, nodes } : doc
}

/** The board as a layout sees it: pinned shapes left out (they ride on their
 *  image), and connectors to them treated as connectors to the image. */
export function withoutPinned(doc: Doc): Doc {
  const pinned = new Map<string, string>()
  for (const n of doc.nodes) if (n.on && doc.nodes.some((i) => i.id === n.on!.id)) pinned.set(n.id, n.on.id)
  if (!pinned.size) return doc
  const end = <E extends { nodeId?: string; textId?: string; spot?: unknown }>(e: E): E =>
    e.nodeId && pinned.has(e.nodeId) ? { ...e, nodeId: pinned.get(e.nodeId), textId: undefined, spot: undefined } : e
  return {
    nodes: doc.nodes.filter((n) => !pinned.has(n.id)),
    edges: doc.edges.map((e) => ({ ...e, from: end(e.from), to: end(e.to) })).filter((e) => !e.from.nodeId || e.from.nodeId !== e.to.nodeId),
  }
}
