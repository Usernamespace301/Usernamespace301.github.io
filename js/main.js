(() => {
"use strict";
// ---------- two rooms (positions in image uv, 0..1) ----------
// 0 office: a real desk, nothing drawn on it.   1 lab: the holograms live here.
const SCENES = [ { src: "office", focus: [0.50, 0.47] }, { src: "lab", focus: [0.50, 0.50] } ];
const LAB = {
  screens: { scrT: [0.40, 0.262, 0.60, 0.385], scrC: [0.40, 0.393, 0.60, 0.565], scrL: [0.289, 0.393, 0.394, 0.565], scrR: [0.606, 0.393, 0.711, 0.565] },
  // holographic keyboard lying on the desk: back-left, back-right, front-right, front-left
  keyboard: [[0.416, 0.630], [0.584, 0.630], [0.596, 0.676], [0.404, 0.676]],
  bar: [0.41, 0.59, 0.621], beamTo: [0.289, 0.711, 0.565] };
const TRANS = { exit: [0.50, 0.275], enter: [0.50, 0.47] };      // office -> lab, through the wall above the monitor
const MARK = [0.50, 0.275];                                        // the LAB marker in the office

const GLOPT = { antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: location.hash === "#test" };
const glc = document.getElementById("gl"), gl = glc.getContext("webgl2", GLOPT) || glc.getContext("webgl", GLOPT);
if (!gl) { document.body.classList.add("nogl"); document.getElementById("cover").classList.add("gone"); return; }
const GL2 = typeof WebGL2RenderingContext !== "undefined" && gl instanceof WebGL2RenderingContext;
const fxc = document.getElementById("fx"), fx = fxc.getContext("2d");
const stage = document.getElementById("stage");
const mon = document.getElementById("mon"), credit = document.getElementById("credit"), mark = document.getElementById("mark"), backBtn = document.getElementById("back");
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
let W = 0, H = 0, DPR = 1;
const IMG_AR = 1672 / 941;

// ---------- WebGL ----------
const VS = `attribute vec2 p; varying vec2 v; void main(){ v = p*0.5+0.5; v.y = 1.0-v.y; gl_Position = vec4(p,0.,1.); }`;
const FS = `precision highp float;
varying vec2 v;
uniform sampler2D A, B;
uniform vec2 cov, off, fA, fB, fs;
uniform float sA, sB, mixv, blur, t, res, pA, pB;
float hash(vec2 p){ p = fract(p*vec2(443.897,441.423)); p += dot(p, p.yx+19.19); return fract((p.x+p.y)*p.x); }
vec2 mapUV(vec2 s, vec2 f, float sc, float pan){ vec2 base = 0.5 + (s-0.5)*cov/1.04 + off + vec2(pan, 0.); return clamp(f + (base-f)/sc, 0.001, 0.999); }
vec3 samp(vec2 s){
  vec3 a = texture2D(A, mapUV(s, fA, sA, pA)).rgb;
  if (mixv <= 0.0) return a;
  vec3 b = texture2D(B, mapUV(s, fB, sB, pB)).rgb;
  return mix(a, b, mixv);
}
void main(){
  vec2 s = v, d = s - fs;
  vec3 col = vec3(0.);
  float n = blur > 0.001 ? 10.0 : 1.0;
  float j = hash(s*res + t);
  for (int i = 0; i < 10; i++){
    if (float(i) >= n) break;
    vec2 ss = s - d*((float(i)+j)/10.0)*blur*0.22;
    vec2 ca = (ss-0.5)*(blur*0.006);
    col += vec3(samp(ss+ca).r, samp(ss).g, samp(ss-ca).b);
  }
  col /= n;
  vec2 q = v - 0.5; q.x *= 1.2;
  col *= mix(1.0, 0.52, smoothstep(0.25, 0.85, length(q)));
  col += blur*0.05*vec3(0.6,0.7,1.0)*(1.0-length(q));
  float g = hash(floor(v*res/1.5) + fract(t*13.7)*91.0) - 0.5;
  float l = dot(col, vec3(0.299,0.587,0.114));
  col += g*0.04*(1.0-l*0.6);
  col = col/(1.0+col*0.12)*1.08;
  gl_FragColor = vec4(col, 1.0);
}`;
function sh(type, src){ const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s)); return s; }
const prog = gl.createProgram();
gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
gl.linkProgram(prog); gl.useProgram(prog);
gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
const ap = gl.getAttribLocation(prog, "p"); gl.enableVertexAttribArray(ap); gl.vertexAttribPointer(ap, 2, gl.FLOAT, false, 0, 0);
const U = {}; ["A","B","cov","off","fA","fB","sA","sB","mixv","blur","t","res","fs","pA","pB"].forEach(k => U[k] = gl.getUniformLocation(prog, k));
gl.uniform1i(U.A, 0); gl.uniform1i(U.B, 1);

function makeTex(img){
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
  if (GL2) gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, GL2 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}

// ---------- layout ----------
let cov = [1, 1];
function resize(){
  DPR = Math.min(devicePixelRatio || 1, 2);
  W = stage.clientWidth; H = stage.clientHeight;
  const GD = DPR;
  gl.canvas.width = Math.round(W*GD); gl.canvas.height = Math.round(H*GD);
  fxc.width = Math.round(W*DPR); fxc.height = Math.round(H*DPR);
  gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
  const ar = W / H;
  cov = ar > IMG_AR ? [1, IMG_AR/ar] : [ar/IMG_AR, 1];
}
addEventListener("resize", resize);
function pan(){ const m = (1 - cov[0] / 1.04) / 2; return Math.max(-m, Math.min(m, 0)); }
let PAN = 0, OX = 0, OY = 0;
function toScreen(u, v, f, s){
  const bx = f[0] + (u - f[0]) * s, by = f[1] + (v - f[1]) * s;
  return [((bx - 0.5 - OX - PAN) * 1.04 / cov[0] + 0.5) * W, ((by - 0.5 - OY) * 1.04 / cov[1] + 0.5) * H];
}
function toImage(x, y, f, s){
  const bx = (x / W - 0.5) * cov[0] / 1.04 + 0.5 + OX + PAN, by = (y / H - 0.5) * cov[1] / 1.04 + 0.5 + OY;
  return [f[0] + (bx - f[0]) / s, f[1] + (by - f[1]) / s];
}

// ---------- camera: a slow push in on arrival, and a flight through the wall between the rooms ----------
let introStart = -1, cur = 0, anim = null, settledAt = 0;
const INTRO = reduce ? 0.01 : 2.4;
const easeOut = x => 1 - Math.pow(1 - x, 3);
const ease = x => x < 0.5 ? 4*x*x*x : 1 - Math.pow(-2*x+2, 3)/2;
const clamp01 = x => Math.max(0, Math.min(1, x));
function go(target){
  if (introStart < 0 || anim || target === cur) return;
  const dur = reduce ? 0.6 : 2.2;
  anim = target === 1 ? { t: 0, dir: 1, dur } : { t: 1, dir: -1, dur: dur * 0.85 };
}
function camera(now){
  if (anim) {
    const t = anim.t, e = ease(t); let m = clamp01((t - 0.42) / 0.26); m = m*m*(3 - 2*m);
    return { a: 0, b: 1, fA: TRANS.exit, fB: TRANS.enter, sA: Math.pow(9, e), sB: Math.pow(3.2, 1 - e), mix: m, blur: reduce ? 0 : Math.sin(Math.PI * t), moving: true, settled: false };
  }
  const t = introStart < 0 ? 0 : clamp01((now - introStart) / 1000 / INTRO), e = easeOut(t), f = SCENES[cur].focus, s = 1 + 0.35 * (1 - e);
  return { a: cur, b: cur, fA: f, fB: f, sA: s, sB: s, mix: 0, blur: reduce ? 0 : 0.55 * (1 - e) * (1 - e), moving: false, settled: t >= 1 };
}
// where a room is on screen right now (null when it is not visible)
function roomView(c, i){
  if (!c.moving) return cur === i ? { f: c.fA, s: c.sA, vis: 1 } : null;
  return i === 0 ? { f: c.fA, s: c.sA, vis: 1 - c.mix } : { f: c.fB, s: c.sB, vis: c.mix };
}

// ---------- input: the camera follows the pointer a little ----------
let mx = 0, my = 0, smx = 0, smy = 0;
stage.addEventListener("pointermove", e => { mx = e.clientX / W - 0.5; my = e.clientY / H - 0.5; });
addEventListener("wheel", e => e.preventDefault(), { passive: false });
addEventListener("keydown", e => { if (e.key === "Escape" && cur === 1) go(0); });
mark.addEventListener("click", e => { e.stopPropagation(); go(1); });
backBtn.addEventListener("click", e => { e.stopPropagation(); go(0); });

// ---------- ambient light ----------
const GLOWS = { 0: [ [0.915, 0.35, 0.04, "255,205,140", "steady"] ], 1: [ [0.895, 0.42, 0.07, "150,200,255", "slow"] ] };
function glowAt(x, y, R, rgb, a){
  const g = fx.createRadialGradient(x, y, 0, x, y, R);
  g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(1, `rgba(${rgb},0)`);
  fx.fillStyle = g; fx.fillRect(x - R, y - R, R*2, R*2);
}
function drawFX(c, time){
  fx.setTransform(DPR, 0, 0, DPR, 0, 0);
  fx.clearRect(0, 0, W, H);
  fx.globalCompositeOperation = "lighter";
  PAN = pan();
  for (const i of [0, 1]) {
    const v = roomView(c, i); if (!v || v.vis < 0.02) continue;
    for (const [u, w, r, rgb, kind] of GLOWS[i]) {
      const [x, y] = toScreen(u, w, v.f, v.s);
      const a = kind === "slow" ? 0.06 + 0.04*Math.sin(time*0.7 + u*9) : 0.07 + 0.015*Math.sin(time*1.3);
      glowAt(x, y, r * v.s * W / cov[0], rgb, a * v.vis);
    }
  }
  fx.globalCompositeOperation = "source-over";
}

// ---------- lab: four glass screens in a cross, edges shared exactly ----------
const scr = {}; ["scrT","scrC","scrL","scrR"].forEach(k => scr[k] = document.getElementById(k));
const LAYERS = ["Physics","Devices","Circuits","Power","Digital","Architecture","OS","Networks","Security","Algorithms","Deep learning","Robotics","BCI","Quantum"];
const stackEl = document.getElementById("stack"); stackEl.innerHTML = LAYERS.map(l => "<li>" + l + "</li>").join("");
// every screen is drawn in code: frame, light, grid and live instruments on a canvas behind its text
const hud = {};
for (const k in scr) { const c = document.createElement("canvas"); c.className = "hud"; scr[k].prepend(c); hud[k] = { c, x: c.getContext("2d") }; }
const CY = "150,235,255";
const rnd = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
function panelPath(g, w, h, u){
  const c = u * 1.5, s = u * 0.45, o = 1.5;
  g.beginPath(); g.moveTo(o + c, o); g.lineTo(w - o - s, o); g.lineTo(w - o, o + s); g.lineTo(w - o, h - o - c); g.lineTo(w - o - c, h - o);
  g.lineTo(o + s, h - o); g.lineTo(o, h - o - s); g.lineTo(o, o + c); g.closePath();
}
function hudFrame(g, w, h, u, t, tag){
  panelPath(g, w, h, u);
  const bg = g.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, "rgba(6,34,92,.80)"); bg.addColorStop(0.6, "rgba(8,58,140,.72)"); bg.addColorStop(1, "rgba(14,100,200,.66)");
  g.fillStyle = bg; g.fill();
  g.save(); g.clip();
  const gl = g.createRadialGradient(w / 2, h * 1.15, 0, w / 2, h * 1.15, h * 1.2);
  gl.addColorStop(0, "rgba(80,200,255,.45)"); gl.addColorStop(1, "rgba(80,200,255,0)"); g.fillStyle = gl; g.fillRect(0, 0, w, h);
  g.strokeStyle = `rgba(${CY},.07)`; g.lineWidth = 1; g.beginPath();
  for (let x = u * 1.2; x < w; x += u * 1.2) { g.moveTo(x, 0); g.lineTo(x, h); }
  for (let y = u * 1.2; y < h; y += u * 1.2) { g.moveTo(0, y); g.lineTo(w, y); }
  g.stroke();
  const sy = ((t * 0.12) % 1.4 - 0.2) * h, sg = g.createLinearGradient(0, sy - u * 3, 0, sy);
  sg.addColorStop(0, "rgba(160,240,255,0)"); sg.addColorStop(1, "rgba(160,240,255,.16)"); g.fillStyle = sg; g.fillRect(0, sy - u * 3, w, u * 3);
  g.fillStyle = "rgba(255,255,255,.035)"; for (let y = 0; y < h; y += 3) g.fillRect(0, y, w, 1);
  g.restore();
  // edges
  g.shadowColor = `rgba(${CY},.9)`; g.shadowBlur = u * 0.5;
  panelPath(g, w, h, u); g.strokeStyle = `rgba(${CY},.95)`; g.lineWidth = 1.2; g.stroke();
  g.shadowBlur = 0;
  g.save(); g.translate(u * 0.45, u * 0.45); panelPath(g, w - u * 0.9, h - u * 0.9, u * 0.8); g.restore();
  g.strokeStyle = `rgba(${CY},.22)`; g.lineWidth = 1; g.stroke();
  // accents: heavy chamfer strokes, status blocks, ticks, tag
  g.shadowBlur = u * 0.4; g.strokeStyle = `rgba(200,250,255,1)`; g.lineWidth = Math.max(2, u * 0.18);
  g.beginPath(); g.moveTo(1.5, u * 3.2); g.lineTo(1.5, 1.5 + u * 1.5); g.lineTo(1.5 + u * 1.5, 1.5); g.lineTo(u * 4.5, 1.5); g.stroke();
  g.beginPath(); g.moveTo(w - 1.5, h - u * 3.2); g.lineTo(w - 1.5, h - 1.5 - u * 1.5); g.lineTo(w - 1.5 - u * 1.5, h - 1.5); g.lineTo(w - u * 4.5, h - 1.5); g.stroke();
  g.shadowBlur = 0;
  for (let i = 0; i < 4; i++) { g.fillStyle = `rgba(${CY},${i === Math.floor(t * 2) % 4 ? 0.95 : 0.35})`; g.fillRect(w - u * (1.4 + i * 0.75), u * 0.75, u * 0.5, u * 0.28); }
  g.fillStyle = `rgba(${CY},.55)`;
  for (let x = u * 2; x < w * 0.45; x += u * 0.45) g.fillRect(x, h - u * 0.75, 1, (Math.round(x / u / 0.45) % 5 ? 0.22 : 0.45) * u);
  g.font = `${Math.max(6, u * 0.48)}px "JetBrains Mono", Consolas, monospace`; g.fillStyle = `rgba(${CY},.6)`; g.textAlign = "right";
  g.fillText(tag, w - u * 2.2, h - u * 0.55); g.textAlign = "left";
}
function glow(g, u, a){ g.shadowColor = `rgba(${CY},${a == null ? 0.9 : a})`; g.shadowBlur = u * 0.45; }
// rotating wireframe globe with a ring and orbiting nodes
function globe(g, cx, cy, r, t, u){
  const ay = t * 0.45, ax = 0.42, P = (x, y, z) => { const x1 = x * Math.cos(ay) + z * Math.sin(ay), z1 = -x * Math.sin(ay) + z * Math.cos(ay); const y1 = y * Math.cos(ax) - z1 * Math.sin(ax), z2 = y * Math.sin(ax) + z1 * Math.cos(ax); return [cx + x1 * r, cy + y1 * r, z2]; };
  const seg = (pts) => { for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], z = (a[2] + b[2]) / 2; g.strokeStyle = `rgba(${CY},${0.18 + 0.6 * (z + 1) / 2})`; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); } };
  g.lineWidth = 1; glow(g, u, 0.6);
  for (let la = -60; la <= 60; la += 30) { const L = la * Math.PI / 180, pts = []; for (let lo = 0; lo <= 360; lo += 12) { const O = lo * Math.PI / 180; pts.push(P(Math.cos(L) * Math.cos(O), Math.sin(L), Math.cos(L) * Math.sin(O))); } seg(pts); }
  for (let lo = 0; lo < 180; lo += 30) { const O = lo * Math.PI / 180, pts = []; for (let la = 0; la <= 360; la += 12) { const L = la * Math.PI / 180; pts.push(P(Math.cos(L) * Math.cos(O), Math.sin(L), Math.cos(L) * Math.sin(O))); } seg(pts); }
  for (let i = 0; i < 26; i++) { const th = rnd(i) * 6.283, ph = Math.acos(2 * rnd(i + 50) - 1); const [x, y, z] = P(Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th)); if (z > -0.1) { g.fillStyle = `rgba(220,252,255,${0.5 + 0.5 * z})`; g.fillRect(x - 1, y - 1, 2.2, 2.2); } }
  // ring
  const ring = []; for (let i = 0; i <= 64; i++) { const a = i / 64 * 6.283; ring.push([cx + Math.cos(a) * r * 1.35, cy + Math.sin(a) * r * 0.32 + r * 0.05]); }
  g.strokeStyle = `rgba(${CY},.75)`; g.beginPath(); ring.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.stroke();
  const ra = t * 1.3; g.fillStyle = "#e8fdff"; g.beginPath(); g.arc(cx + Math.cos(ra) * r * 1.35, cy + Math.sin(ra) * r * 0.32 + r * 0.05, u * 0.22, 0, 7); g.fill();
  // reticle
  g.shadowBlur = 0; g.strokeStyle = `rgba(${CY},.35)`; g.setLineDash([u * 0.25, u * 0.35]); g.beginPath(); g.arc(cx, cy, r * 1.12, 0, 7); g.stroke(); g.setLineDash([]);
  g.strokeStyle = `rgba(${CY},.8)`; for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + t * 0.2; g.beginPath(); g.arc(cx, cy, r * 1.22, a, a + 0.5); g.stroke(); }
}
// scrolling trace with heartbeat-like spikes
function trace(g, x0, y0, w, h, t, u, speed, phase){
  g.strokeStyle = `rgba(${CY},.15)`; g.lineWidth = 1; g.beginPath();
  for (let i = 0; i <= 4; i++) { const y = y0 + h * i / 4; g.moveTo(x0, y); g.lineTo(x0 + w, y); } g.stroke();
  const f = (p) => { const k = ((p % 1) + 1) % 1; let y = Math.sin(p * 18 + phase) * 0.04; if (k > 0.40 && k < 0.44) y -= (k - 0.40) / 0.02 * 0.18; if (k >= 0.44 && k < 0.48) y += -0.18 + (k - 0.44) / 0.04 * 1.0; if (k >= 0.48 && k < 0.52) y += 0.82 - (k - 0.48) / 0.04 * 1.3; if (k >= 0.52 && k < 0.56) y += -0.48 + (k - 0.52) / 0.04 * 0.48; if (k > 0.66 && k < 0.78) y -= Math.sin((k - 0.66) / 0.12 * Math.PI) * 0.16; return y; };
  const head = (t * speed) % 1;
  glow(g, u); g.lineWidth = Math.max(1.2, u * 0.12);
  for (let i = 0; i < w; i += 1.5) {
    const q = i / w, age = ((head - q) % 1 + 1) % 1; if (age > 0.85) continue;
    const y = y0 + h / 2 - f(q * 2.2 + phase) * h * 0.55, y2 = y0 + h / 2 - f((q + 1.5 / w) * 2.2 + phase) * h * 0.55;
    g.strokeStyle = `rgba(170,245,255,${(1 - age / 0.85) * 0.95})`; g.beginPath(); g.moveTo(x0 + i, y); g.lineTo(x0 + i + 1.5, y2); g.stroke();
  }
  const hy = y0 + h / 2 - f(head * 2.2 + phase) * h * 0.55; g.fillStyle = "#fff"; g.beginPath(); g.arc(x0 + head * w, hy, u * 0.2, 0, 7); g.fill(); g.shadowBlur = 0;
}
function drawHud(k, el, t){
  const H = hud[k], w = el.offsetWidth, h = el.offsetHeight; if (!w || !h) return;
  const cw = Math.round(w * DPR), ch = Math.round(h * DPR);
  if (H.c.width !== cw || H.c.height !== ch) { H.c.width = cw; H.c.height = ch; }
  const g = H.x, u = parseFloat(el.style.getPropertyValue("--u")) || 10;
  g.setTransform(DPR, 0, 0, DPR, 0, 0); g.clearRect(0, 0, w, h); g.lineCap = "round"; g.lineJoin = "round";
  const font = (s) => g.font = `${Math.max(6, u * s)}px "JetBrains Mono", Consolas, monospace`;
  if (k === "scrT") {
    hudFrame(g, w, h, u, t, "SYS//00 MAIN");
    globe(g, w * 0.80, h * 0.50, Math.min(h * 0.30, w * 0.11), t, u);
    // loading segments under the title
    const n = 24, sw = (w * 0.5) / n, on = Math.floor(t * 6) % (n + 8);
    for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${CY},${i < on ? 0.85 : 0.18})`; g.fillRect(w * 0.07 + i * sw, h * 0.86, sw * 0.7, u * 0.28); }
    font(0.48); g.fillStyle = `rgba(${CY},.7)`; g.fillText("NODE 0x2A  " + String(Math.floor(t * 10) % 1000).padStart(3, "0"), w * 0.63, h * 0.16);
  } else if (k === "scrL") {
    hudFrame(g, w, h, u, t, "SYS//01 STACK");
    const n = 14, x0 = w * 0.62, bw = (w * 0.3) / n, base = h * 0.84, top = h * 0.2, cur = Math.floor(t / 1.6) % n;
    glow(g, u, 0.7);
    for (let i = 0; i < n; i++) { const v = 0.35 + 0.55 * (0.5 + 0.5 * Math.sin(t * (1.1 + rnd(i) * 1.5) + i)); const bh = (base - top) * v;
      const gr = g.createLinearGradient(0, base - bh, 0, base); gr.addColorStop(0, i === cur ? "rgba(235,253,255,1)" : `rgba(${CY},.85)`); gr.addColorStop(1, `rgba(${CY},.15)`);
      g.fillStyle = gr; g.fillRect(x0 + i * bw, base - bh, bw * 0.62, bh); }
    g.shadowBlur = 0; g.strokeStyle = `rgba(${CY},.5)`; g.beginPath(); g.moveTo(x0 - u * 0.3, base + 1.5); g.lineTo(x0 + n * bw, base + 1.5); g.stroke();
    font(0.45); g.fillStyle = `rgba(${CY},.7)`; g.fillText("L" + String(cur + 1).padStart(2, "0") + "/14", x0, top - u * 0.5);
  } else if (k === "scrC") {
    hudFrame(g, w, h, u, t, "SYS//02 WORK");
    trace(g, w * 0.07, h * 0.86, w * 0.86, h * 0.07, t, u, 0.22, 0);
    // progress rings beside each item
    const items = el.querySelectorAll(".it"), er = el.getBoundingClientRect();
    items.forEach((it, i) => { const r = it.getBoundingClientRect(), ry = (r.top + r.bottom) / 2 - er.top, rx = w * 0.88, rr = Math.min(r.height * 0.32, u * 0.9); const p = i === 0 ? 0.08 + 0.02 * Math.sin(t) : 0.0;
      g.strokeStyle = `rgba(${CY},.25)`; g.lineWidth = Math.max(1.5, u * 0.16); g.beginPath(); g.arc(rx, ry, rr, 0, 7); g.stroke();
      glow(g, u); g.strokeStyle = "rgba(220,252,255,1)"; g.beginPath(); g.arc(rx, ry, rr, -Math.PI / 2 + t * (i ? 0.8 : 0), -Math.PI / 2 + t * (i ? 0.8 : 0) + Math.max(0.35, p * 6.283)); g.stroke(); g.shadowBlur = 0; });
  } else {
    hudFrame(g, w, h, u, t, "SYS//03 LINK");
    trace(g, w * 0.07, h * 0.52, w * 0.86, h * 0.26, t, u, 0.3, 1.3);
    font(0.48); g.fillStyle = `rgba(${CY},.8)`;
    const blink = Math.floor(t * 2) % 2;
    g.fillText("LINK " + (blink ? "●" : "○") + " ONLINE", w * 0.07, h * 0.46);
    g.textAlign = "right"; g.fillText((12 + Math.round(4 * Math.sin(t * 1.3))) + " ms", w * 0.93, h * 0.46); g.textAlign = "left";
  }
}
document.getElementById("date").textContent = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }).toUpperCase();
let kbA = 0, keyHit = [];
let labShown = false, monShown = false, arriveAt = 0, welcomeT = 0, greeted = false;
const welcome = document.getElementById("welcome");
// ---------- holographic keyboard, drawn in perspective on the desk ----------
const KROWS = [[1,1,1,1,1,1,1,1,1,1,1,1,1,2], [1.5,1,1,1,1,1,1,1,1,1,1,1,1,1.5], [1.8,1,1,1,1,1,1,1,1,1,1,1,2.2], [2.3,1,1,1,1,1,1,1,1,1,1,2.7], [1.5,1.2,1.2,6.2,1.2,1.2,1.5]];
function drawKeyboard(v, time, alpha){
  PAN = pan();
  const Q = LAB.keyboard.map(([u, w]) => toScreen(u, w, v.f, v.s));
  const P = (a, b) => {           // a: 0..1 left->right, b: 0..1 back->front
    const tx = Q[0][0] + (Q[1][0] - Q[0][0]) * a, ty = Q[0][1] + (Q[1][1] - Q[0][1]) * a;
    const bx = Q[3][0] + (Q[2][0] - Q[3][0]) * a, by = Q[3][1] + (Q[2][1] - Q[3][1]) * a;
    return [tx + (bx - tx) * b, ty + (by - ty) * b];
  };
  const quad = (a0, b0, a1, b1) => { const p = [P(a0, b0), P(a1, b0), P(a1, b1), P(a0, b1)]; fx.beginPath(); fx.moveTo(...p[0]); for (let i = 1; i < 4; i++) fx.lineTo(...p[i]); fx.closePath(); };
  fx.save(); fx.setTransform(DPR, 0, 0, DPR, 0, 0);
  const flick = Math.random() < 0.006 ? 0.7 : 1, A = alpha * flick;
  // projector bar on the back edge of the desk, and its beam up to the screens
  PAN = pan();
  const E0 = toScreen(LAB.bar[0], LAB.bar[2], v.f, v.s), E1 = toScreen(LAB.bar[1], LAB.bar[2], v.f, v.s);
  const B0 = toScreen(LAB.beamTo[0], LAB.beamTo[2], v.f, v.s), B1 = toScreen(LAB.beamTo[1], LAB.beamTo[2], v.f, v.s);
  const beam = fx.createLinearGradient(0, E0[1], 0, B0[1]);
  beam.addColorStop(0, `rgba(80,190,255,${0.32 * A})`); beam.addColorStop(1, `rgba(80,190,255,${0.04 * A})`);
  fx.fillStyle = beam; fx.beginPath(); fx.moveTo(...E0); fx.lineTo(...E1); fx.lineTo(...B1); fx.lineTo(...B0); fx.closePath(); fx.fill();
  fx.shadowColor = `rgba(60,180,255,${A})`; fx.shadowBlur = 12;
  fx.strokeStyle = `rgba(200,245,255,${0.95 * A})`; fx.lineWidth = 2; fx.beginPath(); fx.moveTo(...E0); fx.lineTo(...E1); fx.stroke();
  // soft blue light pooled on the desk under the keyboard
  const [cx, cy] = P(0.5, 0.5), R = Math.hypot(Q[2][0] - Q[3][0], Q[2][1] - Q[3][1]) * 0.8;
  fx.shadowBlur = 0;
  const pool = fx.createRadialGradient(cx, cy, 0, cx, cy, R); pool.addColorStop(0, `rgba(60,170,255,${0.30 * A})`); pool.addColorStop(1, "rgba(60,170,255,0)");
  fx.save(); fx.translate(cx, cy); fx.scale(1, 0.26); fx.translate(-cx, -cy); fx.fillStyle = pool; fx.fillRect(cx - R, cy - R, R * 2, R * 2); fx.restore();
  // glass plate
  quad(0, 0, 1, 1);
  const pg = fx.createLinearGradient(0, Q[0][1], 0, Q[3][1]);
  pg.addColorStop(0, `rgba(20,100,210,${0.34 * A})`); pg.addColorStop(1, `rgba(40,150,240,${0.48 * A})`);
  fx.fillStyle = pg; fx.fill();
  fx.shadowColor = `rgba(60,180,255,${A})`; fx.shadowBlur = 10; fx.lineWidth = 1.4; fx.strokeStyle = `rgba(170,240,255,${0.95 * A})`; fx.stroke();
  // typing: a few keys light up and fade
  if (Math.random() < 0.09) keyHit.push([Math.floor(Math.random() * 5), Math.random(), time]);
  keyHit = keyHit.filter(k => time - k[2] < 0.5);
  const pad = 0.03, padB = 0.09, gap = 0.007, gapB = 0.035, rh = (1 - 2 * padB - gapB * 4) / 5;
  const keys = [], lit = [];
  KROWS.forEach((row, r) => {
    const tot = row.reduce((x, y) => x + y, 0), kw = (1 - 2 * pad - gap * (row.length - 1)) / tot;
    let a = pad; const b0 = padB + r * (rh + gapB);
    row.forEach(w => {
      const a1 = a + w * kw, hit = keyHit.find(k => k[0] === r && k[1] >= a && k[1] < a1);
      keys.push([a, b0, a1, b0 + rh]); if (hit) lit.push([a, b0, a1, b0 + rh, 1 - (time - hit[2]) / 0.5]);
      a = a1 + gap;
    });
  });
  fx.beginPath();
  for (const [a0, b0, a1, b1] of keys) { const p = [P(a0, b0), P(a1, b0), P(a1, b1), P(a0, b1)]; fx.moveTo(...p[0]); for (let i = 1; i < 4; i++) fx.lineTo(...p[i]); fx.closePath(); }
  fx.shadowBlur = 0; fx.fillStyle = `rgba(110,210,255,${0.22 * A})`; fx.fill();
  fx.shadowColor = `rgba(70,190,255,${0.9 * A})`; fx.shadowBlur = 5; fx.lineWidth = 0.9; fx.strokeStyle = `rgba(185,245,255,${0.9 * A})`; fx.stroke();
  for (const [a0, b0, a1, b1, h] of lit) { quad(a0, b0, a1, b1); fx.shadowBlur = 10; fx.fillStyle = `rgba(210,250,255,${0.85 * h * A})`; fx.fill(); }
  fx.restore();
}
// ---------- on the desk: a metal robot hand (left) and a brain hologram with its emitter (right) ----------
const objc = document.getElementById("obj"), LO = window.LabObjects;
const OBJ = LO && LO.init(objc, { test: location.hash === "#test" }) ? LO : null;
const IMG_W = 1670, IMG_H = 941;                                   // the lab picture, in the pixels LabObjects works in
let objOn = false, slow = 0, slowN = 0;
if (OBJ) OBJ.scale = Math.min(devicePixelRatio || 1, 1.5);
function drawObjects(c, time, dt){
  if (!OBJ) return;
  const v = roomView(c, 1);
  if (!v || v.vis < 0.02) { if (objOn) { OBJ.clear(); objOn = false; } return; }
  objOn = true; PAN = pan();
  const m = (ix, iy) => toScreen(ix / IMG_W, iy / IMG_H, v.f, v.s);
  OBJ.begin(W, H);
  OBJ.hand(time, v.vis * v.vis, m);
  if (kbA > 0.01) OBJ.brain(time, kbA * v.vis, m);
  // keep it smooth on slower graphics: render the objects a little coarser when frames run long
  if (!c.moving && c.settled && location.hash !== "#test") {
    slow += dt; slowN++;
    if (slowN >= 45) { if (slow / slowN > 0.024 && OBJ.scale > 0.6) OBJ.scale = Math.max(0.6, OBJ.scale - 0.25); slow = 0; slowN = 0; }
  }
}
// the projector spot under the brain: rings lying flat on the desk and a cone of light up to the hologram
function drawEmitter(v, time, alpha){
  if (!OBJ) return;
  PAN = pan();
  const m = (ix, iy) => toScreen(ix / IMG_W, iy / IMG_H, v.f, v.s);
  const e = OBJ.project(OBJ.EMIT), b = OBJ.project(OBJ.BRAIN.org), Z = -OBJ.EMIT[2];
  const [ex, ey] = m(e[0], e[1]), [, by] = m(b[0], b[1]);
  const px = (m(e[0] + 1, e[1])[0] - ex) * OBJ.CAM.f / Z;          // screen pixels per metre at that depth
  const R = 0.105 * px, k = OBJ.CAM.h / Z, top = by + OBJ.BRAIN.sc * 0.55 * px, Rt = OBJ.BRAIN.sc * 0.95 * px;
  fx.save(); fx.setTransform(DPR, 0, 0, DPR, 0, 0);
  const pool = fx.createRadialGradient(ex, ey, 0, ex, ey, R * 1.5);
  pool.addColorStop(0, `rgba(70,170,255,${0.42 * alpha})`); pool.addColorStop(1, "rgba(70,170,255,0)");
  fx.save(); fx.translate(ex, ey); fx.scale(1, k); fx.translate(-ex, -ey); fx.fillStyle = pool; fx.fillRect(ex - R * 1.5, ey - R * 1.5, R * 3, R * 3); fx.restore();
  const beam = fx.createLinearGradient(0, ey, 0, top);
  beam.addColorStop(0, `rgba(110,210,255,${0.40 * alpha})`); beam.addColorStop(1, "rgba(110,210,255,0)");
  fx.fillStyle = beam; fx.beginPath(); fx.moveTo(ex - R * 0.62, ey); fx.lineTo(ex + R * 0.62, ey); fx.lineTo(ex + Rt, top); fx.lineTo(ex - Rt, top); fx.closePath(); fx.fill();
  fx.fillStyle = `rgba(12,40,90,${0.55 * alpha})`; fx.beginPath(); fx.ellipse(ex, ey, R, R * k, 0, 0, 7); fx.fill();
  fx.shadowColor = `rgba(60,180,255,${alpha})`; fx.shadowBlur = 9;
  for (const [q, a, lw] of [[1, 0.95, 1.5], [0.66, 0.7, 1], [0.3, 0.9, 1]]) { fx.strokeStyle = `rgba(195,246,255,${a * alpha})`; fx.lineWidth = lw; fx.beginPath(); fx.ellipse(ex, ey, R * q, R * q * k, 0, 0, 7); fx.stroke(); }
  fx.lineWidth = 2; fx.strokeStyle = `rgba(235,253,255,${alpha})`;
  for (let i = 0; i < 3; i++) { const a0 = time * 0.9 + i * 2.094; fx.beginPath(); fx.ellipse(ex, ey, R * 0.83, R * 0.83 * k, 0, a0, a0 + 0.7); fx.stroke(); }
  fx.restore();
}
function placeLab(c, time){
  const v = roomView(c, 1), now = performance.now();
  const here = !c.moving && cur === 1 && c.settled;
  if (here && !labShown) { labShown = true; arriveAt = now; monShown = false; }
  if (!here) labShown = false;
  const monReady = here && now - arriveAt > 350;
  mon.style.opacity = monReady ? 1 : 0;
  mon.classList.toggle("on", monReady);
  kbA += ((monReady ? 1 : 0) - kbA) * 0.12;
  if (!v || !here) return;
  PAN = pan();
  const S = LAB.screens, box = {};
  for (const k in S) { const r = S[k]; const [x0, y0] = toScreen(r[0], r[1], v.f, v.s), [x1, y1] = toScreen(r[2], r[3], v.f, v.s); box[k] = [x0, y0, x1, y1]; }
  // snap shared edges so neighbouring screens line up exactly
  const C = box.scrC, gap = Math.max(3, (C[2] - C[0]) * 0.025);
  box.scrT = [C[0], box.scrT[1], C[2], C[1] - gap];
  box.scrL = [box.scrL[0], C[1], C[0] - gap, C[3]];
  box.scrR = [C[2] + gap, C[1], box.scrR[2], C[3]];
  const u = (C[2] - C[0]) / 32;
  for (const k in box) {
    const [x0, y0, x1, y1] = box[k], el = scr[k];
    el.style.left = x0 + "px"; el.style.top = y0 + "px"; el.style.width = (x1 - x0) + "px"; el.style.height = (y1 - y0) + "px";
    el.style.setProperty("--u", u + "px");
  }
  const tilt = 16 + smx * 6;
  scr.scrL.style.transformOrigin = "100% 50%"; scr.scrL.style.transform = `perspective(${u * 90}px) rotateY(${tilt}deg)`;
  scr.scrR.style.transformOrigin = "0% 50%"; scr.scrR.style.transform = `perspective(${u * 90}px) rotateY(${-32 + tilt}deg)`;
  scr.scrT.style.transformOrigin = "50% 100%"; scr.scrT.style.transform = `perspective(${u * 90}px) rotateX(${-8 - smy * 4}deg)`;
  if (monReady && !monShown) { monShown = true; for (const k in scr) { const e = scr[k]; e.classList.remove("flick"); void e.offsetWidth; e.style.animationDelay = (Math.random() * 0.3) + "s"; e.classList.add("flick"); } }
  if (kbA > 0.01) { drawKeyboard(v, time, kbA); drawEmitter(v, time, kbA); }
  {
    const li = stackEl.children, n = li.length, k = Math.floor(time / 1.6) % n;
    for (let i = 0; i < n; i++) { const d = ((i - k) % n + n) % n; const rel = d > n / 2 ? d - n : d; li[i].classList.toggle("on", rel === 0); li[i].style.display = Math.abs(rel) <= 2 ? "" : "none"; li[i].style.order = rel; li[i].style.opacity = 1 - Math.abs(rel) * 0.3; }
    for (const k in scr) drawHud(k, scr[k], time);
  }
}

// ---------- loop ----------
let last = performance.now();
const tex = [];
function frame(now){
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const time = now / 1000;
  if (anim) { anim.t += anim.dir * dt / anim.dur; if (anim.t >= 1 || anim.t <= 0) { cur = anim.dir > 0 ? 1 : 0; anim = null; } }
  smx += (mx - smx) * Math.min(1, dt * 2.5); smy += (my - smy) * Math.min(1, dt * 2.5);
  const c = camera(now);
  OX = smx * 0.016; OY = smy * 0.010;
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex[c.a]);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tex[c.b]);
  gl.uniform2f(U.cov, cov[0], cov[1]); gl.uniform2f(U.off, OX, OY);
  gl.uniform2f(U.fA, c.fA[0], c.fA[1]); gl.uniform2f(U.fB, c.fB[0], c.fB[1]);
  gl.uniform1f(U.sA, c.sA); gl.uniform1f(U.sB, c.sB);
  gl.uniform1f(U.mixv, c.mix); gl.uniform1f(U.blur, c.blur); gl.uniform1f(U.t, time % 100); gl.uniform1f(U.res, gl.canvas.height);
  gl.uniform1f(U.pA, pan()); gl.uniform1f(U.pB, pan());
  PAN = pan();
  const [fsx, fsy] = toScreen(c.fA[0], c.fA[1], c.fA, c.sA);
  gl.uniform2f(U.fs, fsx / W, fsy / H);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  drawFX(c, time);
  placeLab(c, time);
  drawObjects(c, time, dt);
  // office: greet once, then show the way to the lab
  const inOffice = !c.moving && cur === 0 && c.settled;
  if (inOffice && !greeted) { greeted = true; welcome.classList.add("on"); welcomeT = setTimeout(() => welcome.classList.remove("on"), 1000); }
  if (inOffice) { PAN = pan(); const [x, y] = toScreen(MARK[0], MARK[1], c.fA, c.sA); mark.style.left = x + "px"; mark.style.top = y + "px"; }
  mark.classList.toggle("on", inOffice && !welcome.classList.contains("on"));
  backBtn.classList.toggle("on", !c.moving && cur === 1 && c.settled);
  credit.style.opacity = c.settled ? 1 : 0;
  requestAnimationFrame(frame);
}

// ---------- boot ----------
resize();
const cover = document.getElementById("cover"), loadPct = document.getElementById("loadPct");
{
  const webp = document.createElement("canvas").toDataURL("image/webp").startsWith("data:image/webp");
  let done = 0;
  SCENES.forEach((sc, i) => {
    const url = "img/" + sc.src + (webp ? ".webp" : ".jpg");
    fetch(url).then(r => r.blob()).then(createImageBitmap).catch(() => new Promise(res => { const im = new Image(); im.onload = () => res(im); im.src = url; }))
      .then(img => {
        tex[i] = makeTex(img); done++; loadPct.textContent = String(Math.round(done / SCENES.length * 100)).padStart(3, "0");
        if (done === SCENES.length) { requestAnimationFrame(frame); setTimeout(() => { cover.classList.add("gone"); introStart = performance.now(); }, 250); }
      });
  });
}
window.__go = go;
})();
