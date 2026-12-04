import { DRAW, DROP, FLOOR, SIM, VS } from './shaders'
import { koiDraw, koiMake, koiStep, rnd, type Koi } from './koi'

/** The pictures this renderer paints. */
export const MODE = { koi: 0, pixel: 1, lake: 2 } as const

interface Prog {
  p: WebGLProgram
  u: Record<string, WebGLUniformLocation | null>
}
interface Target {
  t: WebGLTexture
  f: WebGLFramebuffer
  w: number
  h: number
}
/** A colored wave front for the picture, in CSS px. box: half width, half height and corner radius of the shape it follows. */
export interface Tint {
  x: number
  y: number
  front: number
  alpha: number
  rgb: [number, number, number]
  box: [number, number, number] | null
}
export interface FrameOptions {
  mode: number
  dark: boolean
  /** How fast and how far waves travel, in CSS px. */
  speed: number
  reach: number
  /** Reduced motion: no fish movement and no drifting surface. */
  still: boolean
  /** Draw the same moment again (another preview) without moving anything on. */
  hold?: boolean
  ripples: Tint[]
}

/** A live water background drawn with WebGL2. `ok` is false where the browser can't run it. */
export class Pond {
  readonly canvas: HTMLCanvasElement
  ok = false
  private gl: WebGL2RenderingContext | null
  private zoom: number
  private koiLen: [number, number]
  private koiPer: number
  private W = 0
  private H = 0
  private acc = 0
  private last = 0
  private drops: number[][] = []
  private koi: Koi[] = []
  private floorKey = ''
  private pSim!: Prog
  private pDrop!: Prog
  private pFloor!: Prog
  private pDraw!: Prog
  private koiCv!: HTMLCanvasElement
  private kctx!: CanvasRenderingContext2D
  private koiTex!: WebGLTexture
  private a: Target | null = null
  private b: Target | null = null
  private floor: Target | null = null

  /** zoom: size of everything (stones, fish, waves) relative to the board; small in the popup previews. */
  constructor(canvas: HTMLCanvasElement, opt: { zoom?: number } = {}) {
    this.canvas = canvas
    this.zoom = opt.zoom ?? 1
    this.koiLen = [95, 150]
    this.koiPer = 150000
    const gl = (this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, powerPreference: 'high-performance' }))
    if (!gl || !(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) return
    try {
      this.pSim = this.prog(SIM)
      this.pDrop = this.prog(DROP)
      this.pFloor = this.prog(FLOOR)
      this.pDraw = this.prog(DRAW)
    } catch (e) {
      console.warn('Flowboard: water background unavailable', e)
      return
    }
    const buf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    this.koiCv = document.createElement('canvas')
    const kctx = this.koiCv.getContext('2d')
    if (!kctx) return
    this.kctx = kctx
    this.koiTex = this.tex(gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, 1, 1, gl.LINEAR)
    this.ok = true
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault()
      this.ok = false
    })
  }

  /** Frees the graphics memory now instead of waiting for garbage collection. */
  dispose() {
    this.ok = false
    this.gl?.getExtension('WEBGL_lose_context')?.loseContext()
  }

  private prog(fs: string): Prog {
    const gl = this.gl!
    const p = gl.createProgram()
    for (const [type, src] of [
      [gl.VERTEX_SHADER, VS],
      [gl.FRAGMENT_SHADER, fs],
    ] as const) {
      const s = gl.createShader(type)!
      gl.shaderSource(s, src)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader')
      gl.attachShader(p, s)
    }
    gl.bindAttribLocation(p, 0, 'aP')
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'program')
    const u: Prog['u'] = {}
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number
    for (let i = 0; i < n; i++) {
      const name = gl.getActiveUniform(p, i)!.name.replace(/\[0\]$/, '')
      u[name] = gl.getUniformLocation(p, name)
    }
    return { p, u }
  }

  private tex(internal: number, format: number, type: number, w: number, h: number, filter: number) {
    const gl = this.gl!
    const t = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, null)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    return t
  }

  private target(internal: number, format: number, type: number, w: number, h: number, filter: number): Target {
    const gl = this.gl!
    const t = this.tex(internal, format, type, w, h, filter)
    const f = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, f)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0)
    gl.clearColor(0, 0, 0, 1)
    gl.clear(gl.COLOR_BUFFER_BIT)
    return { t, f, w, h }
  }

  /** Size in CSS px; scale is device pixels per CSS px for the picture. */
  resize(W: number, H: number, scale: number) {
    if (!this.ok) return
    const gl = this.gl!
    W = Math.max(8, Math.round(W))
    H = Math.max(8, Math.round(H))
    const pw = Math.round(W * scale)
    const ph = Math.round(H * scale)
    if (W === this.W && H === this.H && this.canvas.width === pw) return
    const first = !this.W
    this.W = W
    this.H = H
    this.canvas.width = pw
    this.canvas.height = ph
    // The simulation grid is about 4 px per cell, at most 420 cells across.
    const cell = Math.max(4 * Math.min(1, this.zoom * 2), W / 420)
    const sw = Math.max(16, Math.round(W / cell))
    const sh = Math.max(16, Math.round(H / cell))
    for (const t of [this.a, this.b, this.floor]) {
      if (!t) continue
      gl.deleteTexture(t.t)
      gl.deleteFramebuffer(t.f)
    }
    this.a = this.target(gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, sw, sh, gl.LINEAR)
    this.b = this.target(gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, sw, sh, gl.LINEAR)
    this.floor = this.target(gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, pw, ph, gl.LINEAR)
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      this.ok = false
      return
    }
    this.floorKey = ''
    this.koiCv.width = W
    this.koiCv.height = H
    // Fish that are still in the pond stay; the count follows the pond's size.
    const want = Math.max(2, Math.min(9, Math.round((W * H) / (this.koiPer * this.zoom * this.zoom))))
    this.koi = first ? [] : this.koi.filter((k) => k.x > 0 && k.x < W && k.y > 0 && k.y < H).slice(0, want)
    while (this.koi.length < want) this.koi.push(koiMake(W, H, rnd(this.koiLen[0], this.koiLen[1]) * this.zoom, this.koi.length + ((Math.random() * 6) | 0)))
  }

  /** Push the water: kind 0 a round drop, kind 1 a band along a rounded-box outline. Positions in CSS px. */
  drop(x: number, y: number, hw: number, hh: number, rad: number, sigma: number, amp: number, kind: 0 | 1) {
    if (this.ok && this.drops.length < 24) this.drops.push([x, y, hw, hh, rad, sigma, amp, kind])
  }

  /** Fish close to a splash dart away from it. */
  startle(x: number, y: number) {
    for (const k of this.koi) {
      const d = Math.hypot(k.x - x, k.y - y)
      const r = 260 * this.zoom
      if (d >= r) continue
      k.boost = Math.max(k.boost, k.v * 3 * (1 - d / r))
      let t = Math.atan2(k.y - y, k.x - x) - k.a
      t = Math.atan2(Math.sin(t), Math.cos(t))
      k.a += t * 0.35 * (1 - d / r)
    }
  }

  private pass(prog: Prog, target: Target | null) {
    const gl = this.gl!
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.f : null)
    gl.viewport(0, 0, target ? target.w : this.canvas.width, target ? target.h : this.canvas.height)
    gl.useProgram(prog.p)
  }

  private bind(unit: number, t: WebGLTexture) {
    const gl = this.gl!
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, t)
  }

  frame(now: number, o: FrameOptions) {
    if (!this.ok || !this.a || !this.b || !this.floor) return
    const gl = this.gl!
    const { W, H } = this
    const z = this.zoom
    const adv = !o.hold
    const dt = adv ? Math.min(0.05, this.last ? (now - this.last) / 1000 : 0.016) : 0
    if (adv) this.last = now
    if (this.floorKey !== `${o.dark}`) {
      this.floorKey = `${o.dark}`
      this.pass(this.pFloor, this.floor)
      gl.uniform2f(this.pFloor.u.uRes, W, H)
      gl.uniform1f(this.pFloor.u.uZoom, z)
      gl.uniform1f(this.pFloor.u.uDark, o.dark ? 1 : 0)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    // Koi: move, leave small wakes, and paint into their own layer.
    if (o.mode !== MODE.lake && adv) {
      const c = this.kctx
      c.clearRect(0, 0, W, H)
      for (const k of this.koi) {
        if (!o.still) {
          koiStep(k, dt, W, H)
          k.wake -= dt * (0.6 + k.boost / k.v)
          if (k.wake < 0) {
            k.wake = rnd(0.5, 1.1)
            this.drop(k.x, k.y, 0, 0, 0, 9 * z, 0.05 + (0.04 * k.boost) / k.v, 0)
          }
        }
        koiDraw(c, k)
      }
      this.bind(2, this.koiTex)
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.koiCv)
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    }
    // Splashes.
    if (adv) {
      for (const d of this.drops) {
        this.pass(this.pDrop, this.b)
        this.bind(0, this.a.t)
        gl.uniform1i(this.pDrop.u.uS, 0)
        gl.uniform2f(this.pDrop.u.uRes, W, H)
        gl.uniform4f(this.pDrop.u.uC, d[0], d[1], d[2], d[3])
        gl.uniform4f(this.pDrop.u.uP, d[4], d[5], d[6], d[7])
        gl.drawArrays(gl.TRIANGLES, 0, 3)
        ;[this.a, this.b] = [this.b, this.a]
      }
      this.drops.length = 0
    }
    // Waves: 60 steps a second, split into smaller steps when the waves are fast so the simulation stays stable.
    const cellPx = W / this.a.w
    const c = o.speed / (cellPx * 60)
    const sub = Math.max(1, Math.ceil(c / 0.62))
    const K = 4 * (c / sub) * (c / sub)
    const steps = (o.reach / o.speed) * 60 * sub
    const D = Math.max(0.9, Math.exp(Math.log(0.12) / steps))
    this.acc = adv ? Math.min(this.acc + dt * 60, 4) : 0
    while (this.acc >= 1) {
      this.acc -= 1
      for (let s = 0; s < sub; s++) {
        this.pass(this.pSim, this.b)
        this.bind(0, this.a.t)
        gl.uniform1i(this.pSim.u.uS, 0)
        gl.uniform2f(this.pSim.u.uT, 1 / this.a.w, 1 / this.a.h)
        gl.uniform1f(this.pSim.u.uK, K)
        gl.uniform1f(this.pSim.u.uD, D)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
        ;[this.a, this.b] = [this.b, this.a]
      }
    }
    // The picture.
    const u = this.pDraw.u
    this.pass(this.pDraw, null)
    this.bind(0, this.a.t)
    this.bind(1, this.floor.t)
    this.bind(2, this.koiTex)
    gl.uniform1i(u.uS, 0)
    gl.uniform1i(u.uBot, 1)
    gl.uniform1i(u.uKoi, 2)
    gl.uniform2f(u.uRes, W, H)
    gl.uniform2f(u.uTex, 1 / this.a.w, 1 / this.a.h)
    gl.uniform1f(u.uTime, o.still ? 0 : (now / 1000) % 10000)
    gl.uniform1f(u.uDark, o.dark ? 1 : 0)
    gl.uniform1f(u.uZoom, z)
    gl.uniform1f(u.uPix, o.mode === MODE.pixel ? Math.max(2, Math.round(6 * z)) : 0)
    gl.uniform1f(u.uGain, 5.5 * z)
    gl.uniform1i(u.uMode, o.mode)
    const rs = o.ripples.slice(-16)
    const rip = new Float32Array(64)
    const box = new Float32Array(64)
    const col = new Float32Array(48)
    rs.forEach((r, i) => {
      rip.set([r.x, r.y, r.front, r.alpha], i * 4)
      if (r.box) box.set([r.box[0], r.box[1], r.box[2], 1], i * 4)
      col.set([r.rgb[0] / 255, r.rgb[1] / 255, r.rgb[2] / 255], i * 3)
    })
    gl.uniform1i(u.uN, rs.length)
    gl.uniform4fv(u.uRip, rip)
    gl.uniform4fv(u.uBox, box)
    gl.uniform3fv(u.uCol, col)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
}
