import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { drawFx, hsl2rgb, readPalette, roundRect, type Ripple } from './effects'
import { MODE, Pond } from './pond'
import { splash, tints } from './waves'
import { BACKGROUNDS, EFFECTS, STRENGTH, setAesthetic, reducedMotion, useAesthetic, type Aesthetic, type Background, type TypingEffect } from './settings'

const SEGMENTS: { key: 'strength' | 'reach' | 'speed'; label: string; options: [string, string][] }[] = [
  { key: 'strength', label: 'Strength', options: [['subtle', 'Subtle'], ['medium', 'Medium'], ['bold', 'Bold']] },
  { key: 'reach', label: 'Reach', options: [['near', 'Near'], ['far', 'Far'], ['whole', 'Whole board']] },
  {
    key: 'speed',
    label: 'Speed',
    options: [['slowest', 'Slowest'], ['slower', 'Slower'], ['slow', 'Slow'], ['medium', 'Medium'], ['fast', 'Fast']],
  },
]

interface Card {
  kind: 'fx' | 'bg'
  id: string
  canvas: HTMLCanvasElement
}

/** The Aesthetic popup: typing effects with fine-tuning, and the board's background. */
export function AestheticPanel() {
  const a = useAesthetic()
  const [tab, setTab] = useState<'fx' | 'style'>('fx')
  const [hover, setHover] = useState<string | null>(null)
  const cards = useRef(new Map<string, Card>())
  const rootRef = useRef<HTMLDivElement>(null)
  const plain = a.effect === 'glow' || a.effect === 'off'
  const latest = useRef(a)
  useLayoutEffect(() => {
    latest.current = a
  })

  // Live previews: every card replays its effect on a small shape every 0.7 s.
  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    let raf = 0
    let tPond: Pond | null = null
    const per = new Map<string, { rips: Ripple[]; last: number; hue: number }>()
    let pondRips: Ripple[] = []
    let pondAt = -1e9
    let pondHue = Math.random() * 360
    const draw = (now: number) => {
      const s = latest.current
      const th = readPalette(root)
      const d = Math.min(2, window.devicePixelRatio || 1)
      let pondUsed = 0
      let i = 0
      for (const c of cards.current.values()) {
        i++
        const cv = c.canvas
        const w = cv.clientWidth
        const h = cv.clientHeight
        if (!w || !h) continue
        if (cv.width !== Math.round(w * d)) {
          cv.width = Math.round(w * d)
          cv.height = Math.round(h * d)
        }
        const ctx = cv.getContext('2d')
        if (!ctx) continue
        ctx.setTransform(d, 0, 0, d, 0, 0)
        const sw = 40
        const sh = 18
        const x = w / 2
        const y = h / 2
        const st = per.get(c.id) ?? { rips: [], last: -1e9, hue: Math.random() * 360 }
        per.set(c.id, st)
        if (now - st.last > 640 + i * 23) {
          st.last = now
          st.hue = (st.hue + 137.5) % 360
          st.rips.push({ x, y, w: sw, h: sh, rad: 3, r0: sh * 0.35, hue: st.hue, rgb: hsl2rgb(st.hue, 90, th.L), t0: now })
        }
        const o = { k: 0.5, spacing: 11, ox: 5.5, oy: 5.5, dotR: 0.8, strength: STRENGTH[s.strength], reach: 84, speed: 78, fill: true }
        st.rips = st.rips.filter((r) => now - r.t0 < (o.reach / o.speed) * 1000)
        // Background cards show the typing effect that is chosen (rings if that one draws no waves).
        const fxid: TypingEffect | 'none' =
          c.kind === 'bg' ? (s.effect === 'glow' || s.effect === 'off' ? 'rings' : s.effect) : c.id === 'glow' ? 'none' : (c.id as TypingEffect)
        const mode = c.kind === 'bg' ? MODE[c.id as keyof typeof MODE] : undefined
        if (mode !== undefined) {
          tPond ??= new Pond(document.createElement('canvas'), { zoom: 0.42 })
          if (!tPond.ok) continue
          tPond.resize(w, h, d)
          if (!pondUsed && now - pondAt > 1300) {
            pondAt = now
            pondHue = (pondHue + 137.5) % 360
            splash(tPond, fxid as TypingEffect, 1, x, y, sw, sh, 3, 0.45)
            pondRips.push({ x, y, w: sw, h: sh, rad: 3, r0: sh * 0.35, hue: pondHue, rgb: hsl2rgb(pondHue, 90, th.L), t0: now })
            pondRips = pondRips.filter((r) => now - r.t0 < 1500)
          }
          tPond.frame(now, { mode, dark: th.dark, speed: 60, reach: 90, still: reducedMotion(), hold: pondUsed > 0, ripples: tints(pondRips, fxid as TypingEffect, 90, 60, 1, now) })
          pondUsed++
          ctx.drawImage(tPond.canvas, 0, 0, w, h)
        } else {
          drawFx(ctx, w, h, st.rips, fxid as TypingEffect, o, now, th)
        }
        // the little shape, glowing on each key for the Glow card
        ctx.save()
        if (c.kind === 'fx' && c.id === 'glow' && st.rips.length) {
          const r = st.rips[st.rips.length - 1]
          const p = Math.min(1, (now - r.t0) / 700)
          const al = p < 0.2 ? 0.4 + (p / 0.2) * 0.45 : 0.85 * (1 - (p - 0.2) / 0.8)
          ctx.shadowColor = `hsla(${r.hue.toFixed(0)},90%,62%,${Math.max(0, al).toFixed(3)})`
          ctx.shadowBlur = 9 * d
        }
        roundRect(ctx, x - sw / 2, y - sh / 2, sw, sh, 3)
        ctx.fillStyle = th.shape
        ctx.fill()
        ctx.fill()
        ctx.restore()
        ctx.lineWidth = 1
        ctx.strokeStyle = th.ink
        ctx.stroke()
        ctx.fillStyle = th.ink
        ctx.globalAlpha = 0.55
        ctx.fillRect(x - 10, y - 1, 20, 2)
        ctx.globalAlpha = 1
      }
      if (!reducedMotion()) raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => {
      cancelAnimationFrame(raf)
      tPond?.dispose()
    }
  }, [])

  const register = (kind: Card['kind'], id: string) => (cv: HTMLCanvasElement | null) => {
    const key = `${kind}:${id}`
    if (cv) cards.current.set(key, { kind, id, canvas: cv })
    else cards.current.delete(key)
  }

  const card = (kind: Card['kind'], item: { id: string; name: string; tag?: string }, on: boolean, pick: () => void) => (
    <button
      key={item.id}
      type="button"
      role="radio"
      aria-checked={on}
      className={`aesopt${item.id === 'off' ? ' wide' : ''}`}
      onClick={pick}
      onPointerEnter={() => setHover(item.id)}
      onPointerLeave={() => setHover(null)}
      onFocus={() => setHover(item.id)}
      onBlur={() => setHover(null)}
    >
      {item.id !== 'off' && <canvas ref={register(kind, item.id)} />}
      <span className="row">
        <span className="dot" />
        <span>{item.name}</span>
        {item.tag && <span className="tag">{item.tag}</span>}
      </span>
    </button>
  )

  const fxDesc = EFFECTS.find((e) => e.id === (tab === 'fx' && hover ? hover : a.effect))?.desc
  const bgDesc = BACKGROUNDS.find((b) => b.id === (tab === 'style' && hover ? hover : a.background))?.desc

  return (
    <div ref={rootRef} className="chrome aesmenu" role="dialog" aria-label="Aesthetic">
      <div className="aeshead">
        <b>Aesthetic</b>
        <div className="aestabs" role="tablist">
          <button role="tab" aria-selected={tab === 'fx'} onClick={() => setTab('fx')}>
            Effects
          </button>
          <button role="tab" aria-selected={tab === 'style'} onClick={() => setTab('style')}>
            Style
          </button>
        </div>
      </div>
      <div hidden={tab !== 'fx'}>
        <p className="aesgroup">Typing effect</p>
        <div className="aesgrid" role="radiogroup" aria-label="Typing effect">
          {EFFECTS.map((e) => card('fx', e, a.effect === e.id, () => setAesthetic({ effect: e.id })))}
        </div>
        <p className="aesdesc">{fxDesc}</p>
        <fieldset className={`aestune${plain ? ' dim' : ''}`} disabled={plain}>
          <p className="aesgroup">Fine-tune</p>
          {SEGMENTS.map((g) => (
            <div className="field" key={g.key}>
              <span>{g.label}</span>
              <div className="seg" role="radiogroup" aria-label={g.label}>
                {g.options.map(([v, label]) => (
                  <button key={v} type="button" role="radio" aria-checked={a[g.key] === v} onClick={() => setAesthetic({ [g.key]: v } as Partial<Aesthetic>)}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <label className="check">
            <input type="checkbox" checked={a.glow} onChange={() => setAesthetic({ glow: !a.glow })} /> Keep the shape glow with the waves
          </label>
        </fieldset>
      </div>
      <div hidden={tab !== 'style'}>
        <p className="aesgroup">Background</p>
        <div className="aesgrid" role="radiogroup" aria-label="Background">
          {BACKGROUNDS.map((b) => card('bg', b, a.background === b.id, () => setAesthetic({ background: b.id as Background })))}
        </div>
        <p className="aesdesc">{bgDesc}</p>
      </div>
    </div>
  )
}
