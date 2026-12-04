/* Koi for the pond backgrounds. Each body is a chain of joints kept a fixed distance apart:
   the head sways and the rest is pulled along behind it, which makes the swimming wave.
   This follows the approach of argonaut's animal-proc-anim (MIT, github.com/argonautcode/animal-proc-anim);
   the drawing and patterns were written for Flowboard. */

interface Kind { base: string; fin: string; spots: string[]; n: [number, number]; r: [number, number]; ink?: string }
interface Spot { at: number; lat: number; r: number; c: string; sq: number }
export interface Koi {
  x: number; y: number; a: number; v: number; L: number; ph: number; turn: number; boost: number
  kind: Kind; spots: Spot[]; j: { x: number; y: number }[]; wake: number
}

/** Half-width of the body at each spine joint, as a share of the fish's length. */
const WIDTH = [0.086, 0.118, 0.132, 0.136, 0.130, 0.118, 0.100, 0.082, 0.063, 0.046, 0.032, 0.022];
const KINDS: Kind[] = [
  { base: '#f7f2e8', fin: 'rgba(255,250,240,.55)', spots: ['#e2452a', '#ee5c31'], n: [3, 5], r: [0.10, 0.17] },                         // kohaku
  { base: '#f7f2e8', fin: 'rgba(255,250,240,.55)', spots: ['#e2452a', '#e85630'], n: [3, 4], r: [0.09, 0.15], ink: '#1b1a1d' },          // sanke
  { base: '#f3b33b', fin: 'rgba(255,214,130,.6)', spots: ['#f7cd68'], n: [2, 3], r: [0.07, 0.11] },                                       // ogon
  { base: '#232227', fin: 'rgba(70,66,72,.6)', spots: ['#e2452a', '#f4efe6', '#e85630'], n: [4, 6], r: [0.09, 0.15] },                    // showa
  { base: '#ef7f27', fin: 'rgba(255,205,160,.55)', spots: ['#f8f1e4'], n: [2, 4], r: [0.08, 0.14] },                                      // orange and white
  { base: '#f7f2e8', fin: 'rgba(255,250,240,.55)', spots: ['#f1b545', '#e9a236'], n: [3, 5], r: [0.09, 0.15] },                           // yellow and white
];
export const rnd = (a: number, b: number) => a + Math.random() * (b - a);
export function koiMake(W: number, H: number, L: number, i: number): Koi {
  const kind = KINDS[i % KINDS.length], spots: Spot[] = [];
  const n = Math.round(rnd(kind.n[0], kind.n[1]));
  for (let s = 0; s < n; s++) spots.push({ at: rnd(0.3, 9.5), lat: rnd(-0.7, 0.7), r: rnd(kind.r[0], kind.r[1]), c: kind.spots[s % kind.spots.length], sq: rnd(1.1, 1.7) });
  if (kind.ink) for (let s = 0; s < 4; s++) spots.push({ at: rnd(1, 9), lat: rnd(-0.8, 0.8), r: rnd(0.03, 0.06), c: kind.ink, sq: 1.2 });
  const k: Koi = { x: rnd(0.15, 0.85) * W, y: rnd(0.15, 0.85) * H, a: rnd(0, 6.28), v: rnd(15, 30) * L / 110, L, ph: rnd(0, 6), turn: 0, boost: 0, kind, spots, j: [], wake: rnd(0, 1) };
  for (let s = 0; s < WIDTH.length; s++) k.j.push({ x: k.x - Math.cos(k.a) * s * L * 0.075, y: k.y - Math.sin(k.a) * s * L * 0.075 });
  return k;
}
export function koiStep(k: Koi, dt: number, W: number, H: number) {
  const L = k.L, v = k.v + k.boost;
  k.ph += dt * (2.2 + v / L * 14);
  k.turn = (k.turn + (Math.random() - 0.5) * dt * 2.4) * (1 - dt * 0.6);
  const m = L * 0.7;
  let tx = 0, ty = 0;
  if (k.x < m) tx = 1; else if (k.x > W - m) tx = -1;
  if (k.y < m) ty = 1; else if (k.y > H - m) ty = -1;
  if (tx || ty) { let d = Math.atan2(ty, tx) - k.a; d = Math.atan2(Math.sin(d), Math.cos(d)); k.a += d * dt * 1.4; }
  k.a += k.turn * dt;
  k.boost *= Math.exp(-dt * 1.4);
  k.x += Math.cos(k.a) * v * dt; k.y += Math.sin(k.a) * v * dt;
  // The head sways; every joint behind is pulled along at a fixed distance, which makes the swimming wave.
  const sway = Math.sin(k.ph) * L * 0.035 * Math.min(1.6, 0.6 + v / (L * 0.25));
  const j = k.j, seg = L * 0.075;
  j[0].x = k.x - Math.sin(k.a) * sway; j[0].y = k.y + Math.cos(k.a) * sway;
  for (let i = 1; i < j.length; i++) {
    let dx = j[i].x - j[i - 1].x, dy = j[i].y - j[i - 1].y; const d = Math.hypot(dx, dy) || 1;
    j[i].x = j[i - 1].x + dx / d * seg; j[i].y = j[i - 1].y + dy / d * seg;
  }
}
function smooth(c: CanvasRenderingContext2D, pts: number[][]) {
  for (let i = 0; i < pts.length - 1; i++) c.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
  const l = pts[pts.length - 1]; c.lineTo(l[0], l[1]);
}
export function koiDraw(c: CanvasRenderingContext2D, k: Koi) {
  const j = k.j, n = j.length, L = k.L, A: number[] = [], Lp: number[][] = [], Rp: number[][] = [];
  for (let i = 0; i < n; i++) {
    const a = i === 0 ? Math.atan2(j[0].y - j[1].y, j[0].x - j[1].x) : Math.atan2(j[i - 1].y - j[i].y, j[i - 1].x - j[i].x);
    A.push(a);
    const w = WIDTH[i] * L, nx = -Math.sin(a), ny = Math.cos(a);
    Lp.push([j[i].x + nx * w, j[i].y + ny * w]); Rp.push([j[i].x - nx * w, j[i].y - ny * w]);
  }
  const fin = (i: number, side: number, len: number, wid: number, back: number) => {
    const a = A[i] + side * (Math.PI / 2 + back + Math.sin(k.ph + i) * 0.18), w = WIDTH[i] * L * 0.8;
    const bx = j[i].x - Math.sin(A[i]) * side * w, by = j[i].y + Math.cos(A[i]) * side * w;
    const tx = bx + Math.cos(a) * len, ty = by + Math.sin(a) * len, px = -Math.sin(a) * wid, py = Math.cos(a) * wid;
    const g = c.createLinearGradient(bx, by, tx, ty);
    g.addColorStop(0, k.kind.fin); g.addColorStop(1, k.kind.fin.replace(/[\d.]+\)$/, '0.12)'));
    c.fillStyle = g;
    c.beginPath(); c.moveTo(bx, by);
    c.quadraticCurveTo(bx + (tx - bx) * 0.5 + px, by + (ty - by) * 0.5 + py, tx, ty);
    c.quadraticCurveTo(bx + (tx - bx) * 0.5 - px, by + (ty - by) * 0.5 - py, bx, by);
    c.fill();
  };
  fin(2, 1, L * 0.21, L * 0.075, 0.85); fin(2, -1, L * 0.21, L * 0.075, 0.85);
  fin(6, 1, L * 0.11, L * 0.04, 1.0); fin(6, -1, L * 0.11, L * 0.04, 1.0);
  // tail: two soft lobes that lag behind the last joints
  {
    const e = j[n - 1], a = A[n - 1] + Math.PI + (A[n - 1] - A[n - 3]) * 1.6, len = L * 0.27;
    const g = c.createLinearGradient(e.x, e.y, e.x + Math.cos(a) * len, e.y + Math.sin(a) * len);
    g.addColorStop(0, k.kind.fin.replace(/[\d.]+\)$/, '0.8)')); g.addColorStop(1, k.kind.fin.replace(/[\d.]+\)$/, '0.1)'));
    c.fillStyle = g;
    c.beginPath(); c.moveTo(e.x, e.y);
    for (const s of [1, -1]) {
      const t = a + s * 0.42, tx = e.x + Math.cos(t) * len, ty = e.y + Math.sin(t) * len;
      const o = a + s * 0.95, ox = e.x + Math.cos(o) * len * 0.45, oy = e.y + Math.sin(o) * len * 0.45;
      const ix = e.x + Math.cos(a) * len * 0.5, iy = e.y + Math.sin(a) * len * 0.5;
      c.quadraticCurveTo(ox, oy, tx, ty); c.quadraticCurveTo(ix + (tx - ix) * 0.3, iy + (ty - iy) * 0.3, ix, iy);
      c.lineTo(e.x, e.y);
    }
    c.fill();
  }
  // body
  const fx = Math.cos(A[0]), fy = Math.sin(A[0]), w0 = WIDTH[0] * L;
  c.beginPath();
  c.moveTo(Rp[0][0], Rp[0][1]);
  c.bezierCurveTo(Rp[0][0] + fx * w0 * 1.25, Rp[0][1] + fy * w0 * 1.25, Lp[0][0] + fx * w0 * 1.25, Lp[0][1] + fy * w0 * 1.25, Lp[0][0], Lp[0][1]);
  smooth(c, Lp.slice(1));
  smooth(c, Rp.slice(1).reverse());
  c.closePath();
  c.fillStyle = k.kind.base; c.fill();
  c.save(); c.clip();
  for (const s of k.spots) {
    const i = Math.min(n - 2, Math.floor(s.at)), f = s.at - i, w = WIDTH[i] * L;
    const x = j[i].x + (j[i + 1].x - j[i].x) * f - Math.sin(A[i]) * s.lat * w, y = j[i].y + (j[i + 1].y - j[i].y) * f + Math.cos(A[i]) * s.lat * w;
    c.fillStyle = s.c; c.beginPath(); c.ellipse(x, y, s.r * L * s.sq, s.r * L, A[i], 0, 6.2832); c.fill();
  }
  // round the body: darker flanks, a soft light stripe down the back
  c.lineJoin = c.lineCap = 'round';
  c.strokeStyle = 'rgba(30,14,4,.20)'; c.lineWidth = L * 0.05; c.stroke();
  c.strokeStyle = 'rgba(255,255,255,.10)'; c.lineWidth = L * 0.11;
  c.beginPath(); c.moveTo(j[0].x + fx * w0 * 0.5, j[0].y + fy * w0 * 0.5); for (let i = 1; i < n - 2; i++) c.lineTo(j[i].x, j[i].y); c.stroke();
  c.strokeStyle = 'rgba(255,255,255,.20)'; c.lineWidth = L * 0.045; c.stroke();
  c.restore();
  // eyes
  c.fillStyle = 'rgba(20,18,20,.85)';
  for (const s of [1, -1]) { c.beginPath(); c.arc(j[0].x + fx * w0 * 0.25 - Math.sin(A[0]) * s * w0 * 0.78, j[0].y + fy * w0 * 0.25 + Math.cos(A[0]) * s * w0 * 0.78, L * 0.013, 0, 6.2832); c.fill(); }
}
