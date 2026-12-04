/* GLSL for the water backgrounds. The water is a height-field simulation in two float
   textures swapped each step, the approach of Evan Wallace's WebGL Water (MIT,
   github.com/evanw/webgl-water). Every shader here was written for Flowboard; no images are loaded. */
export const VS = `#version 300 es
in vec2 aP; out vec2 vUv;
void main(){ vUv = aP * .5 + .5; gl_Position = vec4(aP, 0., 1.); }`;

// One simulation step: r = height, g = velocity.
export const SIM = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o;
uniform sampler2D uS; uniform vec2 uT; uniform float uK, uD;
void main(){
  vec4 s = texture(uS, vUv);
  float a = (texture(uS, vUv + vec2(uT.x, 0.)).r + texture(uS, vUv - vec2(uT.x, 0.)).r
           + texture(uS, vUv + vec2(0., uT.y)).r + texture(uS, vUv - vec2(0., uT.y)).r) * .25;
  float v = (s.g + (a - s.r) * uK) * uD;
  float h = (s.r + v) * mix(1., uD, .5);
  vec2 b = min(vUv, 1. - vUv);
  float edge = mix(.9, 1., smoothstep(0., .05, min(b.x, b.y)));   // waves die at the edge instead of bouncing back
  o = vec4(h * edge, v * edge, 0., 1.);
}`;

// Push the surface: a round drop, or a band along a rounded-box outline.
export const DROP = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o;
uniform sampler2D uS; uniform vec2 uRes; uniform vec4 uC; uniform vec4 uP;
void main(){
  vec4 s = texture(uS, vUv);
  vec2 e = vec2(vUv.x, 1. - vUv.y) * uRes - uC.xy;
  float d;
  if (uP.w < .5) d = length(e);
  else { vec2 q = abs(e) - uC.zw + uP.x; d = abs(length(max(q, 0.)) + min(max(q.x, q.y), 0.) - uP.x); }
  s.r += uP.z * exp(-d * d / (uP.y * uP.y));
  o = s;
}`;

export const NOISE = `
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 17.; a *= .5; } return s; }`;

// The pond floor, painted once per size and theme: big stones over gravel, lit from the top left.
export const FLOOR = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o;
uniform vec2 uRes; uniform float uZoom, uDark;
${NOISE}
// One layer of rounded river stones. Returns color and coverage; sh is the soft shadow it throws on what lies below.
vec4 stones(vec2 p, float size, float seed, float keep, out float sh){
  vec2 q = p / size, i = floor(q), f = fract(q);
  float best = -1.; vec4 res = vec4(0.); sh = 0.;
  float wob = (noise(q * 2.7 + seed) - .5) * .22;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 c = vec2(x, y), id = i + c; float hs = hash(id + seed);
    if (hs < keep) continue;
    vec2 ctr = c + .5 + (vec2(hash(id + seed + 1.7), hash(id + seed + 31.7)) - .5) * .55;
    float r = .36 + .2 * hash(id + seed + 4.2), ang = hash(id + seed + 9.1) * 3.1416, ca = cos(ang), sa = sin(ang);
    vec2 dw = f - ctr, d = vec2(ca * dw.x - sa * dw.y, sa * dw.x + ca * dw.y); d.x *= 1. + .55 * hash(id + seed + 6.6);
    float dd = length(d) / r + wob;
    vec2 ds = dw - vec2(.10, .13); ds = vec2(ca * ds.x - sa * ds.y, sa * ds.x + ca * ds.y); ds.x *= 1. + .55 * hash(id + seed + 6.6);
    sh = max(sh, smoothstep(1.3, .75, length(ds) / r + wob));
    if (dd < 1.) {
      float hgt = sqrt(max(0., 1. - dd * dd));
      if (hgt + hs * .02 > best) {
        best = hgt + hs * .02;
        vec3 n = normalize(vec3(dw / r * .95, hgt * 1.1 + .25));
        float lit = max(dot(n, normalize(vec3(-.5, -.62, .62))), 0.);
        float tone = hash(id + seed + 3.1), warm = hash(id + seed + 8.3);
        vec3 col = mix(vec3(.40, .39, .37), vec3(.78, .75, .69), tone);
        col = mix(col, vec3(.66, .50, .38), smoothstep(.70, 1., warm) * .75);
        col = mix(col, vec3(.33, .37, .37), smoothstep(.82, 1., hash(id + seed + 12.9)) * .7);
        col *= .88 + .24 * noise(p * .45 + seed) ;
        col *= .34 + .82 * lit;
        col += .10 * pow(lit, 12.);
        res = vec4(col, smoothstep(1., .9, dd));
      }
    }
  }
  return res;
}
void main(){
  vec2 p = vec2(vUv.x, 1. - vUv.y) * uRes / uZoom;
  p += 6. * vec2(noise(p * .01), noise(p * .01 + 5.));
  vec3 c = mix(vec3(.42, .39, .33), vec3(.60, .56, .47), fbm(p * .02)) * (.8 + .4 * noise(p * 1.1));   // sand
  float s1, s2, s3;
  vec4 g = stones(p, 17., 40., .10, s1), m = stones(p + 300., 36., 7., .22, s2), b = stones(p + 90., 78., 1., .50, s3);
  c *= 1. - .45 * s1; c = mix(c, g.rgb, g.a);
  c *= 1. - .5 * s2 * (1. - m.a); c = mix(c, m.rgb, m.a);
  c *= 1. - .55 * s3 * (1. - b.a); c = mix(c, b.rgb, b.a);
  c *= .78 + .42 * fbm(p * .0035 + 5.);                                                 // slow change in depth
  c = mix(c, c * vec3(.55, .70, .45), smoothstep(.52, .8, fbm(p * .011 + 40.)) * .55);  // patches of algae
  c = mix(c, vec3(dot(c, vec3(.33))), .12);
  vec3 day = mix(c, vec3(.55, .60, .56), .22) * vec3(.80, 1.0, .97) * 1.02;
  vec3 night = mix(c, vec3(.5, .55, .52), .15) * vec3(.24, .42, .44) + vec3(0., .014, .02);
  o = vec4(mix(day, night, uDark), 1.);
}`;

export const DRAW = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o;
uniform sampler2D uS, uBot, uKoi;
uniform vec2 uRes, uTex;
uniform float uTime, uDark, uZoom, uPix, uGain;
uniform int uMode, uN;
uniform vec4 uRip[16]; uniform vec4 uBox[16]; uniform vec3 uCol[16];
${NOISE}
vec2 T(vec2 px){ return vec2(px.x / uRes.x, 1. - px.y / uRes.y); }
// The always-moving surface: a few crossing swells, bent by slow noise so they never line up.
void swell(vec2 p, float t, out vec2 g, out float lap){
  g = vec2(0.); lap = 0.;
  p += 26. * vec2(noise(p * .0045 + t * .04), noise(p * .0045 + 7. - t * .035));
  for (int i = 0; i < 7; i++) {
    float fi = float(i), ang = fi * 2.399 + .6, k = .017 * pow(1.36, fi), s = .034 / (1. + .22 * fi);
    vec2 d = vec2(cos(ang), sin(ang));
    float ph = dot(d, p) * k + t * (.45 + .2 * fi) + fi * 1.7;
    g += s * d * cos(ph); lap -= s * k * sin(ph);
  }
}
float stars(vec2 p, float cell, float keep, float t){
  vec2 c = floor(p / cell), f = fract(p / cell) - .5;
  float h = hash(c + cell);
  vec2 off = (vec2(hash(c + 1.3), hash(c + 2.7)) - .5) * .7;
  float d = length(f - off) * cell;
  float tw = .65 + .35 * sin(t * (1. + h * 2.) + h * 60.);
  float size = .7 + 1.6 * hash(c + 4.1);
  return step(keep, h) * tw * (smoothstep(size, 0., d) + .25 * exp(-d * d / (size * size * 9.)));
}
void main(){
  vec2 px = vec2(vUv.x, 1. - vUv.y) * uRes;
  if (uPix > 0.) px = (floor(px / uPix) + .5) * uPix;
  vec2 suv = T(px), tp = uTex * uRes;
  float h = texture(uS, suv).r;
  float hL = texture(uS, suv - vec2(uTex.x, 0.)).r, hR = texture(uS, suv + vec2(uTex.x, 0.)).r;
  float hU = texture(uS, suv + vec2(0., uTex.y)).r, hD = texture(uS, suv - vec2(0., uTex.y)).r;
  vec2 gS = vec2(hR - hL, hD - hU) / (2. * tp) * uGain;
  float lapS = (hL + hR + hU + hD - 4. * h) / (tp.x * tp.x) * uGain;
  vec2 gA; float lapA; swell(px / uZoom, uTime, gA, lapA); lapA /= uZoom;

  // Each key's color rides its own wave front.
  vec3 tint = vec3(0.);
  for (int i = 0; i < 16; i++) {
    if (i >= uN) break;
    vec2 e = px - uRip[i].xy; float d;
    if (uBox[i].w > .5) { vec2 q = abs(e) - uBox[i].xy + uBox[i].z; d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - uBox[i].z; }
    else d = length(e);
    float ph = (d - uRip[i].z) / (30. * uZoom);
    tint += uCol[i] * exp(-ph * ph) * uRip[i].w;
  }
  vec3 col;
  if (uMode < 2) {
    // Koi pond: look down through the surface at the floor and the fish.
    vec2 g = gS + gA; float lap = lapS * .45 + lapA;
    float D = 150. * uZoom;
    vec2 bp = px - g * D;
    col = texture(uBot, T(bp)).rgb;
    vec2 so = vec2(10., 15.) * uZoom; float bl = 5. * uZoom;
    float sh = (texture(uKoi, T(bp - so)).a + texture(uKoi, T(bp - so + vec2(bl, 0.))).a + texture(uKoi, T(bp - so - vec2(bl, 0.))).a
              + texture(uKoi, T(bp - so + vec2(0., bl))).a + texture(uKoi, T(bp - so - vec2(0., bl))).a) * .2;
    col *= 1. - .55 * sh;
    float ca = 1. / max(.2, 1. + lap * D * 2.4);         // light gathers where the surface curves like a lens
    ca = min(ca, 3.2);
    col *= mix(1., ca, mix(.38, .5, uDark));
    vec4 k = texture(uKoi, T(px - g * D * .55));
    col = col * (1. - k.a) + k.rgb * mix(1., ca, .3) * mix(.96, .8, uDark);
    vec3 body = mix(vec3(.62, .84, .82), vec3(.02, .09, .11), uDark);
    col = mix(col, body, mix(.10, .16, uDark));
    vec3 n = normalize(vec3(-g * 3.2, 1.)), hv = normalize(vec3(-.34, -.46, 1.5));
    float nh = max(dot(n, hv), 0.);
    float sun = pow(nh, 260.), sheen = pow(nh, 14.);
    vec3 sky = mix(vec3(.86, .93, 1.), vec3(.30, .44, .58), uDark);
    float fr = clamp(length(g) * 2.2, 0., 1.); fr *= fr;
    col = mix(col, sky, fr * .3) + sky * sheen * mix(.05, .07, uDark) + vec3(1., .98, .92) * sun * mix(.8, .6, uDark);
    col += tint * (.09 + .10 * max(ca - 1., 0.) + .9 * fr + .6 * sun);
  } else {
    // Sky lake: the sky mirrored in still water, so every wave bends the stars.
    vec2 g = gS * 1.4 + gA * .35;
    vec2 rp = (px - g * 260. * uZoom) / uZoom;
    float y = px.y / uRes.y;
    vec3 nightSky = mix(vec3(.035, .05, .13), vec3(.012, .016, .045), y);
    float neb = fbm(rp * .0032 + vec2(3., uTime * .004));
    nightSky += vec3(.10, .07, .20) * smoothstep(.45, .8, neb) + vec3(.02, .09, .10) * smoothstep(.5, .9, fbm(rp * .0021 + 20.));
    float st = stars(rp, 23., .55, uTime) * .55 + stars(rp + 77., 61., .5, uTime) * 1.25;
    nightSky += vec3(.85, .9, 1.) * st;
    vec3 dawn = mix(vec3(.80, .86, .97), vec3(.99, .90, .86), y);
    float cl = smoothstep(.42, .78, fbm(rp * .0035 + vec2(uTime * .006, 2.)));
    dawn = mix(dawn, vec3(1.), cl * .75) - vec3(.20, .18, .08) * st * .5;
    col = mix(dawn, nightSky, uDark);
    float fr = clamp(length(g) * 3., 0., 1.);
    col += mix(vec3(-.05), vec3(.10, .13, .20), uDark) * fr;
    col += tint * (.10 + 1.2 * fr) * mix(.6, 1., uDark);
  }
  if (uPix > 0.) {                                   // pixel art: few colors, checker dither between them
    float dth = mod(floor(px.x / uPix) + floor(px.y / uPix), 2.) * .24 - .12;
    col = floor(col * 8. + .5 + dth) / 8.;
  }
  o = vec4(col, 1.);
}`;
