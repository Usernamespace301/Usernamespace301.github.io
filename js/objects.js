/* Lab objects, ray marched on their own canvas so they sit inside the photo:
   a metal robot hand standing on the desk, and a holographic brain receiving an AI chip.
   Both use the photo's own camera (pinhole, looking level), so they share its perspective and its desk plane. */
window.LabObjects = (() => {
"use strict";
// the photo's camera, in image pixels of the 1670 x 941 picture; lengths in metres
const CAM = { f: 900, cx: 808, cy: 465, h: 0.36 };          // h: eye height above the desk top
const HAND = { org: [-0.94, -CAM.h, -2.00], sc: 0.19 };       // base centre on the desk, metres per hand unit
const BRAIN = { org: [1.03, 0.03, -2.00], sc: 0.16 };        // centre of the brain, floating at eye level
const EMIT = [1.03, -CAM.h, -2.00];                          // the projector spot under the brain

const VS = "attribute vec2 p; varying vec2 uv; void main(){ uv = p; gl_Position = vec4(p, 0., 1.); }";

const HEAD = `precision highp float;
varying vec2 uv;
uniform float T, A, YAW, PXA, RH;
uniform vec3 RO;
uniform vec4 WIN;
vec3 ry(vec3 p, float a){ float c = cos(a), s = sin(a); return vec3(c*p.x + s*p.z, p.y, -s*p.x + c*p.z); }
`;

// ------------------------------------------------------------------ the metal hand
const HAND_FS = HEAD + `
uniform vec3 J[20];
uniform vec3 S[5];
uniform vec3 ORG;
uniform float SC;
float gM; vec3 gQ;
float box(vec3 q, vec3 b, float r){ vec3 e = abs(q) - b + r; return length(max(e, 0.)) + min(max(e.x, max(e.y, e.z)), 0.) - r; }
float cylY(vec3 p, float r, float h, float e){ vec2 d = vec2(length(p.xz) - r + e, abs(p.y) - h + e); return min(max(d.x, d.y), 0.) + length(max(d, 0.)) - e; }
float cylA(vec3 q, vec3 s, float r, float h){ float x = dot(q, s); vec2 d = vec2(length(q - s*x) - r + .012, abs(x) - h + .012); return min(max(d.x, d.y), 0.) + length(max(d, 0.)) - .012; }
float sdE(vec3 p, vec3 r){ float k0 = length(p/r), k1 = length(p/(r*r)); return k0*(k0 - 1.)/k1; }
float smin(float a, float b, float k){ float h = clamp(.5 + .5*(b - a)/k, 0., 1.); return mix(b, a, h) - k*h*(1. - h); }
float map(vec3 p){
  float d = 1e3, t; gM = 0.; gQ = p;
  t = cylY(p - vec3(0., .09, 0.), .62, .09, .03); if (t < d) { d = t; gM = 2.; }
  t = cylY(p - vec3(0., .215, 0.), .40, .04, .015); if (t < d) { d = t; gM = 1.; }
  { float r = mix(.275, .245, clamp((p.y - .26)/.75, 0., 1.)); vec2 e = vec2(length(p.xz) - r + .02, abs(p.y - .64) - .38 + .02);
    t = min(max(e.x, e.y), 0.) + length(max(e, 0.)) - .02; if (t < d) { d = t; gM = 3.; } }
  t = cylY(p - vec3(0., 1.045, 0.), .27, .04, .012); if (t < d) { d = t; gM = 1.; }
  t = length(p - vec3(0., 1.22, 0.)) - .215; if (t < d) { d = t; gM = 1.; }
  { vec3 q = p - vec3(0., 1.83, 0.); float k = mix(.76, 1., smoothstep(-.5, .05, q.y)); q.x /= k;
    float pb = box(q, vec3(.47, .50, .115), .09);
    pb = smin(pb, sdE(q - vec3(-.30, -.16, .06), vec3(.22, .34, .12)), .08);
    t = pb*k; if (t < d) { d = t; gM = 4.; gQ = q; }
    t = box(q - vec3(0., .02, -.12), vec3(.36, .38, .03), .025)*k; if (t < d) { d = t; gM = 8.; gQ = q; } }
  t = cylA(p - vec3(0., 2.36, 0.), vec3(1., 0., 0.), .095, .47); if (t < d) { d = t; gM = 1.; gQ = p; }
  float bd = length(p - vec3(-.12, 2.72, .35)) - 1.66;
  if (bd > .25) return min(d, bd);
  for (int i = 0; i < 5; i++) {
    vec3 s = S[i];
    for (int j = 0; j < 3; j++) {
      vec3 a = J[i*4 + j], b = J[i*4 + j + 1];
      float w = (i == 4 ? .100 : .088)*(1. - .07*float(j));
      t = cylA(p - a, s, w*.66, w*1.04); if (t < d) { d = t; gM = 1.; gQ = p; }
      vec3 dv = b - a; float L = length(dv); vec3 y = dv/L, z = cross(s, y);
      float g0 = .05, g1 = j == 2 ? -.02 : .05, hl = (L - g0 - g1)*.5;
      vec3 r = p - a - y*(g0 + hl);
      vec3 q = vec3(dot(r, s), dot(r, y), dot(r, z));
      t = box(q, vec3(w, hl, w*.92), j == 2 ? w*.86 : .046);
      if (t < d) { d = t; gM = 5. + float(j); gQ = q; }
    }
  }
  return d;
}
vec3 nrm(vec3 p){ vec2 e = vec2(.0015, -.0015); return normalize(e.xyy*map(p + e.xyy) + e.yyx*map(p + e.yyx) + e.yxy*map(p + e.yxy) + e.xxx*map(p + e.xxx)); }
float occ(vec3 p, vec3 n){ float o = 0., s = 1.; for (int i = 1; i <= 5; i++) { float h = .012 + .022*float(i*i); o += (h - map(p + n*h))*s; s *= .62; } return clamp(1. - 1.9*o, 0., 1.); }
// the room, as the metal sees it
vec3 env(vec3 d){
  float y = d.y, az = atan(d.x, d.z);
  vec3 c = mix(vec3(.50, .52, .57), vec3(.86, .88, .93), smoothstep(-.3, .45, y));
  c = mix(c, vec3(.95, .96, .98), smoothstep(-.12, -.7, y));
  c = mix(c, vec3(.98, .99, 1.), smoothstep(.55, .95, y));
  c += vec3(.60, .82, 1.20)*exp(-pow((y - .40)/.06, 2.))*.8;
  c *= .82 + .18*sin(az*3. + .8)*smoothstep(.9, .2, abs(y));
  c *= mix(1., .55, smoothstep(.2, .95, d.z)*smoothstep(.8, 0., abs(y - .05)));
  c += vec3(.04, .30, .85)*smoothstep(.6, .98, d.x)*smoothstep(.45, 0., abs(y - .12))*.55;
  c += vec3(.30, .75, 1.)*smoothstep(.78, 1., -d.x)*smoothstep(.5, 0., abs(y))*.35;
  c *= 1. - .42*exp(-pow((y + .03)/.03, 2.));
  return c;
}
vec3 shade(vec3 p, vec3 n, vec3 rdw, float m, vec3 q){
  vec3 nw = ry(n, YAW);
  vec3 F0 = vec3(.94, .95, .97), em = vec3(0.); float ro = .09;
  if (m < 1.5) { F0 = vec3(.30, .32, .36); ro = .34; }
  else if (m < 2.5) { F0 = vec3(.86, .88, .91); ro = .26; float a = atan(p.z, p.x);
    nw = normalize(nw + vec3(0., .05*sin(a*140.) + .03*sin(a*57.), 0.)*step(p.y, .17) + vec3(.04*sin(length(p.xz)*260.), 0., 0.)*step(.17, p.y)); }
  else if (m < 3.5) { float y = p.y, a = atan(p.z, p.x);
    if (y > .80 && y < .87) { F0 = vec3(.08, .09, .11); ro = .45; }
    if (y < .74 && y > .50 && abs(fract(a*.955 + .25) - .5) < .06) { F0 = vec3(.07, .08, .10); ro = .5; }
    em = vec3(.25, .85, 1.)*1.5*smoothstep(.013, .005, abs(y - .42)); }
  else if (m < 4.5) {
    if (q.z > .085) {
      float gr = 1e3, hh = clamp((q.y + .42)/.86, 0., 1.);       // tendon channels running to each finger
      gr = min(gr, abs(q.x + mix(.16, .36, hh)));
      gr = min(gr, abs(q.x + mix(.05, .12, hh)));
      gr = min(gr, abs(q.x - mix(.06, .12, hh)));
      gr = min(gr, abs(q.x - mix(.17, .36, hh)));
      gr = max(gr, max(q.y - .44, -.40 - q.y));
      gr = min(gr, max(abs(q.y - .30), abs(q.x) - .43));
      F0 *= 1. - .62*smoothstep(.011, .003, gr);
    }
  } else if (m > 7.5) { F0 = vec3(.10, .11, .13); ro = .42;
    F0 += .05*step(.5, fract(q.y*14.))*step(abs(q.x), .3);
  } else {
    if (m < 6.5) F0 *= 1. - .5*smoothstep(.007, .001, abs(q.y));
    F0 *= 1. - .35*smoothstep(.010, .004, abs(q.x))*step(0., q.z);
  }
  vec3 R = reflect(rdw, nw);
  vec3 refl = mix(env(R), mix(vec3(.52, .54, .60), vec3(.92, .94, .97), nw.y*.5 + .5), min(1., ro*1.4));
  float fr = pow(1. - max(dot(nw, -rdw), 0.), 5.);
  vec3 col = refl*(F0 + (1. - F0)*fr*(1. - ro));
  col += pow(max(dot(R, normalize(vec3(.35, .85, .45))), 0.), mix(600., 30., ro))*(1. - ro)*.9;
  return col + em;
}
void main(){
  vec3 rdw = normalize(vec3(WIN.x + uv.x*WIN.z, WIN.y + uv.y*WIN.w, -1.));
  vec3 ro = ry(RO, -YAW), rd = ry(rdw, -YAW);
  vec3 inv = 1./rd, t0 = (vec3(-1.62, 0., -.78) - ro)*inv, t1 = (vec3(.82, 3.9, 1.4) - ro)*inv, tmn = min(t0, t1), tmx = max(t0, t1);
  float tn = max(max(tmn.x, tmn.y), tmn.z), tf = min(min(tmx.x, tmx.y), tmx.z);
  vec4 o = vec4(0.);
  if (tf > tn) {
    bool hit = false; float t = max(tn, 0.), mr = 1e3, tm = t, cov = 1.;
    for (int i = 0; i < 96; i++) {
      float d = map(ro + rd*t);
      if (d < .0012) { hit = true; break; }
      float r = d/t; if (r < mr) { mr = r; tm = t; }
      t += d*.9; if (t > tf) break;
    }
    if (!hit && mr < PXA) { hit = true; t = tm; cov = 1. - mr/PXA; }
    if (hit) {
      vec3 p = ro + rd*t; map(p); float m = gM; vec3 q = gQ; vec3 n = nrm(p);
      o = vec4(shade(p, n, rdw, m, q)*mix(.30, 1., occ(p, n)), 1.)*cov;
    }
  }
  // the desk under it: a soft contact shadow and a faint glossy reflection, only on the desk top
  if (o.a < .995 && rd.y < -.001) {
    float tp = -ro.y/rd.y; vec3 pp = ro + rd*tp; float r = length(pp.xz);
    if (r < 1.7) {
      vec3 pw = ORG + ry(pp, YAW)*SC;
      vec2 dq = abs(vec2(pw.x + .005, -pw.z - 2.345)) - vec2(1.275, .485) + .1;
      float fade = smoothstep(1.7, .8, r)*smoothstep(0., -.03, length(max(dq, 0.)) + min(max(dq.x, dq.y), 0.) - .1);
      if (fade > .001) {
        vec3 l = ry(normalize(vec3(.1, 1., .25)), -YAW); float sh = 1., ts = .04;
        for (int i = 0; i < 14; i++) { float d = map(pp + l*ts); sh = min(sh, 5.*d/ts); ts += clamp(d, .05, .35); if (sh < .02) break; }
        float dark = (smoothstep(1.2, .66, r)*.30 + (1. - clamp(sh, 0., 1.))*.20)*fade;
        vec4 pl = vec4(vec3(.05, .07, .13), 1.)*dark;
        vec3 rr = reflect(rd, vec3(0., 1., 0.)); float tr = .02; bool rh = false;
        for (int i = 0; i < 40; i++) { float d = map(pp + rr*tr); if (d < .003) { rh = true; break; } tr += d; if (tr > 4.) break; }
        if (rh) { vec3 p2 = pp + rr*tr; map(p2); float m2 = gM; vec3 q2 = gQ;
          float ra = .26*fade*exp(-p2.y*1.6); pl = vec4(shade(p2, nrm(p2), ry(rr, YAW), m2, q2)*ra, ra) + pl*(1. - ra); }
        o += pl*(1. - o.a);
      }
    }
  }
  gl_FragColor = o*A;
}`;

// ------------------------------------------------------------------ the brain and the chip
const BRAIN_FS = HEAD + `
float hash(vec3 p){ p = fract(p*vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y)*p.z); }
float sdE(vec3 p, vec3 r){ float k0 = length(p/r), k1 = length(p/(r*r)); return k0*(k0 - 1.)/k1; }
float smin(float a, float b, float k){ float h = clamp(.5 + .5*(b - a)/k, 0., 1.); return mix(b, a, h) - k*h*(1. - h); }
float seg(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; return length(pa - ba*clamp(dot(pa, ba)/dot(ba, ba), 0., 1.)); }
float gPart;
float map(vec3 p){
  vec3 c = vec3(abs(p.x), p.y - .12, p.z);
  float d = sdE(c - vec3(.07, .0, -.03), vec3(.64, .70, 1.0));
  d = smin(d, sdE(c - vec3(.07, -.10, .52), vec3(.52, .50, .50)), .12);          // frontal lobe, a little lower in front
  d += .07*exp(-c.x*c.x*260.)*smoothstep(-.25, .25, c.y);
  d = -smin(-d, c.y + .46, .12);
  d = smin(d, sdE(c - vec3(.40, -.47, .20), vec3(.25, .21, .44)), .045);          // temporal lobe
  d += .012*sin(p.z*7. + 1.)*sin(p.y*6.);
  gPart = 0.;
  vec3 e = vec3(abs(p.x), p.y + .40, p.z + .63);
  float cb = sdE(e - vec3(.05, -.05, .02), vec3(.38, .24, .31)); if (cb < d) { d = cb; gPart = 1.; }
  vec3 a = vec3(0., -.28, -.22), pa = p - a, ba = vec3(0., -.74, -.11); float h = clamp(dot(pa, ba)/dot(ba, ba), 0., 1.);
  float st = length(pa - ba*h) - mix(.115, .08, h); if (st < d) { d = st; gPart = 2.; }
  return d;
}
float gy(vec3 p){
  vec3 q = p*vec3(20., 22., 18.);
  q += 2.2*sin(q.yzx*.27 + vec3(0., 2., 4.));
  q += .9*sin(q.zxy*.71 + 1.3);
  float g = dot(sin(q), cos(q.yzx));
  vec3 r = q*1.93 + 2.7; g += .30*dot(sin(r), cos(r.zxy));
  return g;
}
float fold(vec3 p){ return smoothstep(0., .55, abs(gy(p))); }
vec3 nrm(vec3 p){ vec2 e = vec2(.003, -.003); return normalize(e.xyy*map(p + e.xyy) + e.yyx*map(p + e.yyx) + e.yxy*map(p + e.yxy) + e.xxx*map(p + e.xxx)); }
void main(){
  vec3 rdw = normalize(vec3(WIN.x + uv.x*WIN.z, WIN.y + uv.y*WIN.w, -1.));
  vec3 ro = ry(RO, -YAW), rd = ry(rdw, -YAW);
  // the loop: the chip comes down, seats, the brain wakes, then it powers down
  float t = mod(T, 11.);
  float cy = mix(1.55, 0., smoothstep(.2, 2.4, t));
  float chipA = smoothstep(0., .5, t)*(1. - smoothstep(9.5, 10.3, t));
  float seat = smoothstep(2.4, 2.7, t)*(1. - smoothstep(9.1, 10.0, t));
  float grow = clamp((t - 2.45)/1.5, 0., 1.);
  float rw = (t - 2.45)*.9;
  float flash = exp(-pow((t - 2.52)/.2, 2.));
  vec3 cyan = vec3(.25, .9, 1.), violet = vec3(.42, .16, .95), blue = vec3(.06, .38, .98);

  // ---- outer surface
  float b = dot(ro, rd), cc = dot(ro, ro) - 1.21*1.21, disc = b*b - cc;
  bool hit = false; float th = 0., cov = 1.;
  if (disc > 0.) {
    float sq = sqrt(disc), tt = max(-b - sq, 0.), tf = -b + sq, mr = 1e3, tm = tt;
    for (int i = 0; i < 64; i++) {
      float d = map(ro + rd*tt);
      if (d < .002) { hit = true; break; }
      float r = d/tt; if (r < mr) { mr = r; tm = tt; }
      tt += d*.85; if (tt > tf) break;
    }
    if (!hit && mr < PXA) { hit = true; tt = tm; cov = 1. - mr/PXA; }
    th = tt;
  }
  vec4 shell = vec4(0.);
  if (hit) {
    vec3 p = ro + rd*th; map(p); float part = gPart; vec3 n = nrm(p);
    float fr = pow(1. - abs(dot(n, rd)), 1.8);
    vec3 L = normalize(-rd + vec3(0., .7, 0.));
    float hgt = smoothstep(-.55, .65, p.y*.8 + p.z*.55);
    vec3 body = mix(violet, blue, hgt), col; float a;
    float dist = length(p - vec3(0., .05, 0.));
    float act = seat*smoothstep(rw, rw - .25, dist);
    if (part < .5) {
      float g = gy(p), f = smoothstep(0., .55, abs(g)), line = 1. - smoothstep(0., .16, abs(g));
      vec2 e = vec2(.006, 0.);
      vec3 gr = vec3(fold(p + e.xyy) - f, fold(p + e.yxy) - f, fold(p + e.yyx) - f)/e.x;
      n = normalize(n - .10*(gr - n*dot(gr, n)));
      float dif = .5 + .5*dot(n, L);
      col = body*(.14 + .78*dif*dif)*mix(.30, 1.12, f);
      col += mix(vec3(.75, .6, 1.), vec3(.7, .95, 1.), hgt)*pow(max(dot(n, normalize(L - rd)), 0.), 22.)*f*.55;
      col += mix(vec3(.85, .55, 1.), vec3(.55, .9, 1.), hgt)*line*(.50 + .55*act*(.5 + .5*sin(dist*18. - T*4.)));
      a = .56 + .38*fr + .22*line;
      vec3 gc = floor(p*6.); float hs = hash(gc);
      if (hs > .58) {
        vec3 cen = (gc + .5 + (vec3(hash(gc + 1.7), hash(gc + 4.1), hash(gc + 9.3)) - .5)*.55)/6.;
        float dd = length(p - cen), tw = .45 + .55*sin(T*(2. + hs*6.) + hs*50.);
        float gl = exp(-dd*dd*650.)*tw*act;
        col += (hash(gc + 2.2) > .5 ? vec3(1., .35, .8) : vec3(.45, 1., 1.))*gl*2.4; a += gl*.6;
      }
    } else if (part < 1.5) {
      float dif = .5 + .5*dot(n, L), ln = smoothstep(.72, 1., sin(p.y*74. + sin(p.z*9.)*1.3));
      col = violet*(.18 + .5*dif*dif) + vec3(.7, .6, 1.)*ln*.5; a = .5 + .4*fr + .2*ln;
    } else {
      float dif = .5 + .5*dot(n, L), ln = smoothstep(.8, 1., sin(atan(p.x, p.z + .25)*9.));
      col = mix(violet, blue, .3)*(.18 + .5*dif*dif) + vec3(.6, .75, 1.)*ln*.35; a = .45 + .4*fr;
    }
    col += mix(vec3(.85, .45, 1.), cyan, hgt)*pow(fr, 1.5)*.9;
    col += vec3(.8, .97, 1.)*exp(-pow((dist - rw)/.07, 2.))*seat*step(rw, 1.5)*1.1;
    float sc = exp(-pow((p.y - (.85 - 2.1*fract(T*.11)))/.03, 2.)); col += vec3(.6, .95, 1.)*sc*.55; a += sc*.2;
    a = clamp(a, 0., .96)*cov;
    shell = vec4(col*a, a);
  }

  // ---- the mid plane between the hemispheres: slice outline, chip, traces
  vec4 inn = vec4(0.); float tP = -1.;
  if (abs(rd.x) > 1e-4) {
    tP = -ro.x/rd.x; vec3 pt = ro + rd*tP;
    vec2 q = vec2(-pt.z, pt.y);
    float mI = map(vec3(0., pt.y, pt.z)), inC = gPart < .5 ? smoothstep(-.02, -.07, mI) : 0.;
    vec3 col = vec3(0.); float a = 0.;
    if (tP > 0. && max(abs(q.x), abs(q.y - .3)) < 2.0) {
      // slice
      float ins = smoothstep(.0, -.03, mI);
      col += vec3(.04, .16, .55)*ins*.5; a = max(a, ins*.22);
      float ol = smoothstep(.016, .004, abs(mI + .012)); col += vec3(.5, .82, 1.)*ol*.75; a = max(a, ol*.6);
      vec2 s = q - vec2(0., .05);
      // target, before the chip is in
      float rs = length(s), ang = atan(s.y, s.x), tg = (1. - seat)*chipA;
      float ring = smoothstep(.012, .004, abs(rs - .30))*step(.35, fract(ang*1.91 + T*.4));
      ring += smoothstep(.008, .002, abs(rs - .36))*.5;
      ring += smoothstep(.006, .002, min(abs(s.x), abs(s.y)))*step(.36, rs)*step(rs, .44);
      col += cyan*ring*tg; a = max(a, ring*tg*.9);
      // guide line down to the seat
      float gl = smoothstep(.007, .002, abs(q.x))*step(.36, q.y)*step(q.y, cy + .05 - .27)*step(.5, fract(q.y*13. + T*2.5));
      col += vec3(.7, .95, 1.)*gl*tg; a = max(a, gl*tg*.8);
      // traces, grown outward from the pins once it is seated
      if (seat > .001) {
        vec2 as = abs(s); bool hz = as.x > as.y;
        float ao = hz ? as.x : as.y, lt = hz ? s.y*sign(s.x) : s.x*sign(s.y);
        float sid = hz ? (s.x > 0. ? 0. : 2.) : (s.y > 0. ? 1. : 3.);
        vec2 pt2 = vec2(ao, lt);
        float tr = 0., pu = 0., nd = 0., nh = 0.;
        for (int i = 0; i < 7; i++) {
          float k = float(i) - 3., ak = abs(k), sg = sign(k);
          float h1 = hash(vec3(k, sid, 1.)), h2 = hash(vec3(k, sid, 7.));
          vec2 p0 = vec2(.255, k*.05), p1 = vec2(.295 + .03*(3. - ak) + .02*h1, k*.05);
          float m = ak*.066 + step(.5, ak)*.02*h2;
          vec2 p2 = p1 + vec2(m, sg*m), p3 = vec2(p2.x + .08 + .34*h2, p2.y);
          float d = min(seg(pt2, p0, p1), min(seg(pt2, p1, p2), seg(pt2, p2, p3)));
          float u = ao - .255, vis = step(u, grow*.9);
          tr = max(tr, smoothstep(.010, .003, d)*vis);
          pu = max(pu, smoothstep(.018, 0., d)*exp(-pow(fract(u*1.5 - T*.85 + h1) - .5, 2.)*90.)*vis);
          float dn = length(pt2 - p3), nv = step(p3.x - .255, grow*.9);
          float rg = (smoothstep(.030, .022, dn) - smoothstep(.016, .010, dn)*.75)*nv;
          if (rg > nd) { nd = rg; nh = h1; }
        }
        float k = seat*inC;
        col += cyan*tr*.95*k + vec3(1.)*pu*k; a = max(a, max(tr*.9, pu)*k);
        col += (nh > .5 ? vec3(1., .4, .82) : vec3(.5, 1., 1.))*nd*1.3*k; a = max(a, nd*k);
      }
      // the chip itself
      vec2 c = q - vec2(0., cy + .05), ac = abs(c);
      float side = max(ac.x, ac.y), lat = min(ac.x, ac.y);
      float bd = length(max(ac - .17, 0.)) + min(max(ac.x, ac.y) - .17, 0.) - .02;
      float pin = step(.19, side)*step(side, .255)*step(abs(mod(lat + .025, .05) - .025), .011)*step(lat, .165);
      float bodyF = smoothstep(.004, -.004, bd), edge = smoothstep(.012, .003, abs(bd));
      float die = max(ac.x, ac.y) - .105, dieF = smoothstep(.004, -.004, die), dieE = smoothstep(.010, .003, abs(die));
      float tx = min(min(seg(c, vec2(-.064, -.05), vec2(-.036, .05)), seg(c, vec2(-.036, .05), vec2(-.008, -.05))), seg(c, vec2(-.053, -.014), vec2(-.019, -.014)));
      tx = min(tx, min(seg(c, vec2(.04, -.05), vec2(.04, .05)), min(seg(c, vec2(.022, .05), vec2(.058, .05)), seg(c, vec2(.022, -.05), vec2(.058, -.05)))));
      float txt = smoothstep(.013, .006, tx);
      float mark = smoothstep(.016, .010, length(c - vec2(-.145, .145)));
      vec3 cc2 = vec3(.02, .08, .30)*bodyF;
      cc2 = mix(cc2, mix(vec3(.05, .35, .85), vec3(.35, .9, 1.), .35 + .65*seat + .3*flash), dieF);
      cc2 += vec3(.75, .97, 1.)*(edge + dieE*.8 + pin + mark*.8) + vec3(1.)*txt;
      float ca = clamp(max(bodyF*.94, max(pin, edge)), 0., 1.);
      float halo = exp(-max(bd, 0.)*(7. - 3.*seat))*(.35 + .45*seat + .8*flash);
      col = mix(col, cc2, ca*chipA) + cyan*halo*chipA*(1. - ca); a = max(a*(1. - ca*chipA), 0.) + ca*chipA; a = max(a, halo*.55*chipA);
      a = clamp(a, 0., 1.);
      inn = vec4(col, a);
    }
  }

  // ---- composite: surface, inner plane, and a deep blue glow so the light reads against the pale wall
  vec4 o;
  if (hit && (tP < 0. || tP > th)) { o = shell; o.rgb += inn.rgb*(1. - shell.a*.45); o.a += (1. - o.a)*inn.a; }
  else { o = inn; o += shell*(1. - o.a); }
  float dl = length(cross(ro, rd) - vec3(0.));
  vec3 cp = ro - rd*dot(ro, rd);
  float hz = exp(-(cp.x*cp.x + cp.z*cp.z + (cp.y - .1)*(cp.y - .1)*1.3)*.95);
  o += vec4(vec3(.02, .11, .42), 1.)*(hz*.62*(1. - o.a));
  o *= .93 + .07*sin(uv.y*RH*1.3 + T*6.);
  gl_FragColor = o*A*(.96 + .04*sin(T*23.)*sin(T*7.3));
}`;

let gl = null, canvas = null, progs = {}, scale = 1.25, testMode = false;
function compile(fs){
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.error(gl.getShaderInfoLog(s)); return null; }
    gl.attachShader(p, s);
  }
  gl.bindAttribLocation(p, 0, "p"); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.error(gl.getProgramInfoLog(p)); return null; }
  const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name.replace("[0]", ""); u[name] = gl.getUniformLocation(p, name); }
  return { p, u };
}
function init(c, opts){
  canvas = c; testMode = !!(opts && opts.test);
  gl = c.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: testMode });
  if (!gl) return false;
  progs.hand = compile(HAND_FS); progs.brain = compile(BRAIN_FS);
  if (!progs.hand || !progs.brain) return false;
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.enable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0);
  return true;
}
function begin(w, h){
  const cw = Math.round(w*scale), ch = Math.round(h*scale);
  if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
  gl.viewport(0, 0, cw, ch); gl.scissor(0, 0, cw, ch); gl.clear(gl.COLOR_BUFFER_BIT);
}
function clear(){ gl.viewport(0, 0, canvas.width, canvas.height); gl.scissor(0, 0, canvas.width, canvas.height); gl.clear(gl.COLOR_BUFFER_BIT); }
const project = (P) => [CAM.cx + CAM.f*P[0]/-P[2], CAM.cy - CAM.f*P[1]/-P[2]];
const rotY = (p, a) => { const c = Math.cos(a), s = Math.sin(a); return [c*p[0] + s*p[2], p[1], -s*p[0] + c*p[2]]; };
// image-space rectangle around a set of local points
function frame(obj, yaw, pts, toScreen){
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const q of pts) { const r = rotY(q, yaw), [ix, iy] = project([obj.org[0] + r[0]*obj.sc, obj.org[1] + r[1]*obj.sc, obj.org[2] + r[2]*obj.sc]); x0 = Math.min(x0, ix); x1 = Math.max(x1, ix); y0 = Math.min(y0, iy); y1 = Math.max(y1, iy); }
  x0 -= 3; y0 -= 3; x1 += 3; y1 += 3;
  const a = toScreen(x0, y0), b = toScreen(x1, y1);
  return { win: [((x0 + x1)/2 - CAM.cx)/CAM.f, (CAM.cy - (y0 + y1)/2)/CAM.f, (x1 - x0)/2/CAM.f, (y1 - y0)/2/CAM.f], rect: [a[0], a[1], b[0] - a[0], b[1] - a[1]],
    ro: [-obj.org[0]/obj.sc, -obj.org[1]/obj.sc, -obj.org[2]/obj.sc] };
}
function use(pr, fr, yaw, time, alpha){
  const [x, y, w, h] = fr.rect, vx = Math.floor(x*scale), vw = Math.ceil(w*scale), vh = Math.ceil(h*scale), vy = canvas.height - Math.floor(y*scale) - vh;
  gl.viewport(vx, vy, vw, vh); gl.scissor(vx, vy, vw, vh);
  gl.useProgram(pr.p);
  gl.uniform1f(pr.u.T, time); gl.uniform1f(pr.u.A, alpha); gl.uniform1f(pr.u.YAW, yaw);
  gl.uniform1f(pr.u.PXA, 2*fr.win[3]/vh*1.4); gl.uniform1f(pr.u.RH, vh);
  gl.uniform3fv(pr.u.RO, fr.ro); gl.uniform4fv(pr.u.WIN, fr.win);
}
const box8 = (a, b) => { const o = []; for (const x of [a[0], b[0]]) for (const y of [a[1], b[1]]) for (const z of [a[2], b[2]]) o.push([x, y, z]); return o; };
const HAND_PTS = box8([-1.62, 0, -0.78], [0.82, 3.9, 1.4]).concat([[-1.7, 0, 0], [1.7, 0, 0], [0, 0, -1.7], [0, 0, 1.7]]);
const BRAIN_PTS = box8([-1.75, -1.4, -1.75], [1.75, 2.0, 1.75]);
const nrm = (v) => { const l = Math.hypot(v[0], v[1], v[2]); return [v[0]/l, v[1]/l, v[2]/l]; };
const crs = (a, b) => [a[1]*b[2] - a[2]*b[1], a[2]*b[0] - a[0]*b[2], a[0]*b[1] - a[1]*b[0]];
const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a)/(b - a))); return t*t*(3 - 2*t); };
const J = new Float32Array(60), S = new Float32Array(15);
// forward kinematics: fingers close one after another into a fist, hold, and open again
function pose(time){
  const P = time/7.5, curl = (q) => { q = ((q % 1) + 1) % 1; return sm(.02, .26, q)*(1 - sm(.50, .78, q)); };
  const xs = [-0.36, -0.12, 0.12, 0.36], ls = [0.93, 1.0, 0.94, 0.78];
  for (let i = 0; i < 4; i++) {
    const f = curl(P - (3 - i)*0.055)*0.95 + 0.035 + 0.02*Math.sin(time*1.1 + i*1.7);
    const sp = (i - 1.5)*0.05, ux = Math.sin(sp), uy = Math.cos(sp);
    S.set([Math.cos(sp), -Math.sin(sp), 0], i*3);
    let p = [xs[i], 2.36, 0], a = 0; J.set(p, i*12);
    const len = [0.56*ls[i], 0.37*ls[i], 0.28*ls[i]], ang = [f*1.30, f*1.60, f*1.05];
    for (let j = 0; j < 3; j++) { a += ang[j]; const c = Math.cos(a), s = Math.sin(a); p = [p[0] + ux*c*len[j], p[1] + uy*c*len[j], p[2] + s*len[j]]; J.set(p, i*12 + (j + 1)*3); }
  }
  const f = curl(P - 0.30)*0.9 + 0.05, d0 = nrm([-0.82, 0.50, 0.28]), ax = nrm(crs(d0, nrm([0.60, 0.15, 0.78]))), w = crs(ax, d0);
  S.set(ax, 12);
  let p = [-0.47, 1.62, 0.08], a = 0; J.set(p, 48);
  const len = [0.47, 0.37, 0.30], ang = [f*0.75, f*0.85 + 0.08, f*0.75 + 0.08];
  for (let j = 0; j < 3; j++) { a += ang[j]; const c = Math.cos(a), s = Math.sin(a); p = [p[0] + (d0[0]*c + w[0]*s)*len[j], p[1] + (d0[1]*c + w[1]*s)*len[j], p[2] + (d0[2]*c + w[2]*s)*len[j]]; J.set(p, 48 + (j + 1)*3); }
}
// toScreen(ix, iy): image pixel -> canvas CSS pixel
function hand(time, alpha, toScreen){
  const yaw = 0.46 + 0.42*Math.sin(time*0.33), pr = progs.hand, fr = frame(HAND, yaw, HAND_PTS, toScreen);
  use(pr, fr, yaw, time, alpha); pose(time);
  gl.uniform3fv(pr.u.J, J); gl.uniform3fv(pr.u.S, S); gl.uniform3fv(pr.u.ORG, HAND.org); gl.uniform1f(pr.u.SC, HAND.sc);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}
function brain(time, alpha, toScreen){
  const yaw = -2.06 + 0.40*Math.sin(time*0.27), pr = progs.brain, fr = frame(BRAIN, yaw, BRAIN_PTS, toScreen);
  use(pr, fr, yaw, time, alpha);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}
return { init, begin, clear, hand, brain, project, CAM, EMIT, BRAIN,
  get scale(){ return scale; }, set scale(v){ scale = v; } };
})();
