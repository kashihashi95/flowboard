import { memo } from 'react'
import type { GapMark } from './gapsnap'
import { edgeGeometry, headShape, lineHeight, measure, parallelogramSkew, SECTION_TITLE_SIZE, sectionTitleRect } from './geometry'
import { linkRects, nodeLines, textOrigin } from './richtext'
import { FONT, INK, PALETTE, type ArrowHead, type ColorKey, type EdgeEl, type NodeEl, type Pt } from './types'

export const strokeOf = (k: ColorKey) => (k === 'ink' ? INK : PALETTE[k].stroke)

/** Outline color, or undefined for none. Stickies, text and images have no
 *  outline unless one is chosen. */
export function outlineOf(n: NodeEl): string | undefined {
  if (n.outline === 'none') return undefined
  if (n.outline) return strokeOf(n.outline)
  if (n.kind === 'section') return n.color === 'ink' ? 'var(--section-line)' : PALETTE[n.color].stroke
  return n.kind === 'sticky' || n.kind === 'text' || n.kind === 'image' ? undefined : PALETTE[n.color].stroke
}

function ShapeOutline({ n }: { n: NodeEl }) {
  const pal = PALETTE[n.color]
  const sw = n.outlineWidth ?? 2
  const stroke = outlineOf(n) ?? 'none'
  const common = {
    fill: pal.fill,
    // Pinned onto an image (a box around a button in a screenshot): see-through, so the picture shows.
    fillOpacity: n.on ? (n.color === 'ink' ? 0 : 0.3) : undefined,
    stroke,
    strokeWidth: sw,
    strokeLinejoin: 'round' as const,
    strokeDasharray: n.outlineDashed ? `${sw * 4} ${sw * 3}` : undefined,
  }
  const strokeOnly = { fill: 'none', stroke, strokeWidth: sw, strokeDasharray: common.strokeDasharray }
  const { x, y, w, h } = n
  switch (n.kind) {
    case 'rect':
      return <rect x={x} y={y} width={w} height={h} rx={6} {...common} />
    case 'rounded':
      return <rect x={x} y={y} width={w} height={h} rx={Math.min(w, h) / 2} {...common} />
    case 'ellipse':
      return <ellipse cx={x + w / 2} cy={y + h / 2} rx={w / 2} ry={h / 2} {...common} />
    case 'diamond':
      return <polygon points={`${x + w / 2},${y} ${x + w},${y + h / 2} ${x + w / 2},${y + h} ${x},${y + h / 2}`} {...common} />
    case 'parallelogram': {
      const sk = parallelogramSkew(n)
      return <polygon points={`${x + sk},${y} ${x + w},${y} ${x + w - sk},${y + h} ${x},${y + h}`} {...common} />
    }
    case 'hexagon': {
      const k = Math.min(w * 0.2, h * 0.5)
      return (
        <polygon
          points={`${x + k},${y} ${x + w - k},${y} ${x + w},${y + h / 2} ${x + w - k},${y + h} ${x + k},${y + h} ${x},${y + h / 2}`}
          {...common}
        />
      )
    }
    case 'cylinder': {
      const ry = Math.min(h * 0.15, 16)
      const rx = w / 2
      return (
        <g {...common}>
          <path
            d={`M${x},${y + ry} A${rx},${ry} 0 0 1 ${x + w},${y + ry} L${x + w},${y + h - ry} A${rx},${ry} 0 0 1 ${x},${y + h - ry} Z`}
          />
          <path d={`M${x},${y + ry} A${rx},${ry} 0 0 0 ${x + w},${y + ry}`} fill="none" />
        </g>
      )
    }
    case 'sticky':
      return (
        <>
          <rect x={x} y={y} width={w} height={h} rx={2} fill={pal.sticky} filter="url(#fb-sticky-shadow)" />
          {stroke !== 'none' && <rect x={x} y={y} width={w} height={h} rx={2} {...strokeOnly} />}
        </>
      )
    case 'text':
      return <rect x={x} y={y} width={w} height={h} fill="transparent" stroke={stroke} strokeWidth={sw} strokeDasharray={common.strokeDasharray} />
    case 'section':
      return (
        <rect
          x={x}
          y={y}
          width={w}
          height={h}
          rx={10}
          fill={n.color === 'ink' ? 'var(--section)' : pal.fill}
          fillOpacity={n.color === 'ink' || n.color === 'black' ? 1 : 0.55}
          stroke={stroke}
          strokeWidth={n.outline ? sw : 1.5}
          strokeDasharray={common.strokeDasharray}
        />
      )
    case 'image':
      return (
        <>
          {n.src ? (
            <image href={n.src} x={x} y={y} width={w} height={h} preserveAspectRatio="none" />
          ) : (
            <rect x={x} y={y} width={w} height={h} fill={pal.fill} />
          )}
          {stroke !== 'none' && <rect x={x} y={y} width={w} height={h} {...strokeOnly} />}
        </>
      )
  }
}

export function textColorOf(n: NodeEl): string {
  const pal = PALETTE[n.color]
  if (n.kind === 'text') return pal.stroke
  if (n.kind === 'sticky') return n.color === 'black' ? '#ffffff' : '#1e1e1e'
  return pal.text
}

export const ShapeView = memo(function ShapeView({ n, hideText }: { n: NodeEl; hideText?: boolean }) {
  const hasText = !hideText && n.kind !== 'image' && n.kind !== 'section' && (n.text || n.rich)
  return (
    <g data-node={n.id}>
      <ShapeOutline n={n} />
      {hasText && <NodeText n={n} />}
      {n.kind === 'section' && !hideText && <SectionTitle n={n} />}
    </g>
  )
})

function NodeText({ n }: { n: NodeEl }) {
  const size = n.fontSize
  const lh = lineHeight(size)
  const lines = nodeLines(n)
  const color = textColorOf(n)
  const { left, top } = textOrigin(n, lines.length)
  const marks = [...linkRects(n).values()].flat()
  const decorations: { x1: number; x2: number; y: number; color: string }[] = []
  return (
    <g>
      {marks.map((r, i) => (
        <rect key={`l${i}`} x={r.x - 2} y={r.y + lh * 0.08} width={r.w + 4} height={lh * 0.84} rx={Math.min(4, lh / 5)} fill="var(--link-mark)" />
      ))}
      <text fontFamily={FONT} fontSize={size} fill={color} dominantBaseline="central" style={{ whiteSpace: 'pre' }}>
        {lines.map((line, i) => {
          const y = top + i * lh
          return [
            line.marker && (
              <tspan key={`m${i}`} x={left + line.marker.x} y={y}>
                {line.marker.text}
              </tspan>
            ),
            ...line.segs.map((seg, j) => {
              const c = seg.run.color ?? color
              if (seg.run.underline) decorations.push({ x1: left + seg.x, x2: left + seg.x + seg.w, y: y + size * 0.42, color: c })
              if (seg.run.strike) decorations.push({ x1: left + seg.x, x2: left + seg.x + seg.w, y: y + size * 0.04, color: c })
              return (
                <tspan
                  key={`${i}-${j}`}
                  x={left + seg.x}
                  y={y}
                  fontWeight={seg.run.bold ? 700 : undefined}
                  fontStyle={seg.run.italic ? 'italic' : undefined}
                  fill={seg.run.color}
                >
                  {seg.text}
                </tspan>
              )
            }),
          ]
        })}
      </text>
      {decorations.map((d, i) => (
        <line key={i} x1={d.x1} x2={d.x2} y1={d.y} y2={d.y} stroke={d.color} strokeWidth={Math.max(1, size / 14)} />
      ))}
    </g>
  )
}

function SectionTitle({ n }: { n: NodeEl }) {
  const r = sectionTitleRect(n)
  const dark = n.color === 'black'
  return (
    <g>
      <rect x={r.x} y={r.y} width={r.w} height={r.h} rx={7} fill={n.color === 'ink' ? 'var(--section-tab)' : dark ? '#2b2b2b' : PALETTE[n.color].stroke} />
      <text
        x={r.x + 10}
        y={r.y + r.h / 2}
        fontFamily={FONT}
        fontSize={SECTION_TITLE_SIZE}
        fontWeight={600}
        fill={n.color === 'ink' ? 'var(--section-tab-text)' : '#ffffff'}
        dominantBaseline="central"
      >
        {fitTitle(n.text || 'Section', r.w - 20)}
      </text>
    </g>
  )
}

/** Shorten a section name with an ellipsis so it fits its tab. */
function fitTitle(text: string, maxW: number) {
  if (measure(text, SECTION_TITLE_SIZE, 600) <= maxW) return text
  let t = text
  while (t.length > 1 && measure(`${t}…`, SECTION_TITLE_SIZE, 600) > maxW) t = t.slice(0, -1)
  return `${t}…`
}

function Head({ head, tip, dir, width, color }: { head: ArrowHead; tip: Pt; dir: Pt; width: number; color: string }) {
  const shape = headShape(head, tip, dir, width)
  if (!shape) return null
  return shape.filled ? (
    <path d={shape.d} fill={color} stroke={color} strokeWidth={1} strokeLinejoin="round" />
  ) : (
    <path d={shape.d} fill="none" stroke={color} strokeWidth={width} strokeLinejoin="round" strokeLinecap="round" />
  )
}

/** Small preview of an arrowhead for menus. */
export function HeadIcon({ head, flip }: { head: ArrowHead; flip?: boolean }) {
  const tip = flip ? { x: 4, y: 8 } : { x: 32, y: 8 }
  const dir = flip ? { x: -1, y: 0 } : { x: 1, y: 0 }
  const inset = head === 'none' ? 0 : head === 'triangle' ? 7 : head === 'triangle-open' ? 9 : head === 'diamond' ? 12 : head === 'circle' || head === 'circle-open' ? 7 : 0
  const x1 = flip ? 4 + inset : 4
  const x2 = flip ? 32 : 32 - inset
  return (
    <svg width="36" height="16" viewBox="0 0 36 16" aria-hidden="true">
      <line x1={x1} x2={x2} y1={8} y2={8} stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" />
      <Head head={head} tip={tip} dir={dir} width={1.6} color="currentColor" />
    </svg>
  )
}

export const LABEL_FONT = 14

export const EdgeView = memo(function EdgeView({
  e,
  nodes,
  hideLabel,
  color: shownColor,
  trunk,
}: {
  e: EdgeEl
  nodes: Map<string, NodeEl>
  hideLabel?: boolean
  /** Overrides the connector's own color (crossing connectors get their own). */
  color?: string
  /** Where it shares a trunk with its siblings (see bundleTrunks); none when left out. */
  trunk?: number
}) {
  const g = edgeGeometry(e, nodes, trunk ?? null)
  const color = shownColor ?? strokeOf(e.color)
  return (
    <g data-edge={e.id}>
      <path d={g.d} fill="none" stroke="transparent" strokeWidth={16} data-hit="" />
      <path
        d={g.d}
        fill="none"
        stroke={color}
        strokeWidth={e.width}
        strokeDasharray={e.dashed ? `${e.width * 4} ${e.width * 3}` : undefined}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Head head={e.startHead} tip={g.start} dir={g.startDir} width={e.width} color={color} />
      <Head head={e.endHead} tip={g.end} dir={g.endDir} width={e.width} color={color} />
      {/* A dot marks an end pinned to a spot inside an image, unless an arrowhead already does. */}
      {e.from.spot && e.startHead === 'none' && <circle cx={g.start.x} cy={g.start.y} r={e.width + 2.5} fill={color} stroke="#fff" strokeWidth={1.5} />}
      {e.to.spot && e.endHead === 'none' && <circle cx={g.end.x} cy={g.end.y} r={e.width + 2.5} fill={color} stroke="#fff" strokeWidth={1.5} />}
      {!hideLabel && e.label && <EdgeLabel e={e} at={g.mid} color={color} />}
    </g>
  )
})

/** A connector's label. With `stack`, it stands for that many connectors that
 *  share a trunk and the same text: drawn once, with card edges behind it and
 *  a count badge. `data-label` makes it draggable along its connector. */
export function EdgeLabel({ e, at, color, stack = 1 }: { e: EdgeEl; at: Pt; color: string; stack?: number }) {
  const lh = lineHeight(LABEL_FONT)
  const lines = e.label.split('\n')
  const w = Math.max(...lines.map((l) => measure(l, LABEL_FONT)), 0) + 14
  const h = lines.length * lh + 6
  const x = at.x - w / 2
  const y = at.y - h / 2
  const badge = String(stack)
  const bw = Math.max(16, measure(badge, 10) + 8)
  return (
    <g data-edge={e.id} data-label="">
      {stack > 1 &&
        [6, 3].map((o) => (
          <rect key={o} x={x + o} y={y - o} width={w} height={h} rx={4} fill="var(--canvas)" stroke={color} strokeOpacity={o === 3 ? 0.7 : 0.45} strokeWidth={1} />
        ))}
      <rect x={x} y={y} width={w} height={h} rx={4} fill="var(--canvas)" stroke={stack > 1 ? color : undefined} strokeWidth={stack > 1 ? 1.25 : undefined} />
      <text fontFamily={FONT} fontSize={LABEL_FONT} fill={color} textAnchor="middle" dominantBaseline="central">
        {lines.map((l, i) => (
          <tspan key={i} x={at.x} y={at.y - ((lines.length - 1) * lh) / 2 + i * lh}>
            {l}
          </tspan>
        ))}
      </text>
      {stack > 1 && (
        <g>
          <rect x={x + w + 6 - bw / 2} y={y - 6 - 8} width={bw} height={16} rx={8} fill={color} />
          <text x={x + w + 6} y={y - 6} fontFamily={FONT} fontSize={10} fontWeight={700} fill="var(--canvas)" textAnchor="middle" dominantBaseline="central">
            {badge}
          </text>
        </g>
      )}
    </g>
  )
}

export function SvgDefs() {
  return (
    <defs>
      <filter id="fb-sticky-shadow" x="-10%" y="-10%" width="130%" height="140%">
        <feDropShadow dx="0" dy="3" stdDeviation="4" floodColor="#000" floodOpacity="0.14" />
      </filter>
    </defs>
  )
}

/** FigJam-style equal-spacing marker: a line across the gap with end caps and its size. */
export function GapMarker({ m, zoom }: { m: GapMark; zoom: number }) {
  const s = (n: number) => n / zoom
  const len = Math.round(m.b - m.a)
  const label = String(len)
  const lw = s(8 + label.length * 6.5)
  const lh = s(16)
  const v = m.axis === 'y'
  const [x1, y1, x2, y2] = v ? [m.at, m.a, m.at, m.b] : [m.a, m.at, m.b, m.at]
  const cap = s(4)
  const cx = (x1 + x2) / 2
  const cy = (y1 + y2) / 2
  const showLabel = Math.abs(m.b - m.a) * zoom > 4
  // Label sits beside a vertical gap and below a horizontal one, so it never covers the line.
  const lx = v ? cx + s(6) : cx - lw / 2
  const ly = v ? cy - lh / 2 : cy + s(6)
  return (
    <g className="gap-mark">
      <line x1={x1} y1={y1} x2={x2} y2={y2} strokeWidth={s(1)} />
      {v ? (
        <>
          <line x1={x1 - cap} y1={y1} x2={x1 + cap} y2={y1} strokeWidth={s(1)} />
          <line x1={x2 - cap} y1={y2} x2={x2 + cap} y2={y2} strokeWidth={s(1)} />
        </>
      ) : (
        <>
          <line x1={x1} y1={y1 - cap} x2={x1} y2={y1 + cap} strokeWidth={s(1)} />
          <line x1={x2} y1={y2 - cap} x2={x2} y2={y2 + cap} strokeWidth={s(1)} />
        </>
      )}
      {showLabel && (
        <>
          <rect x={lx} y={ly} width={lw} height={lh} rx={s(3)} />
          <text x={lx + lw / 2} y={ly + lh / 2} fontSize={s(11)} dominantBaseline="central" textAnchor="middle">
            {label}
          </text>
        </>
      )}
    </g>
  )
}
