(() => {
"use strict";
// ---------- scenes (positions in image uv, 0..1) ----------
// 0 road -> 1 city -> 2 home | 3 office
const SCENES = [
  { src: "scene1", cx: 0.70, name: "Road" },
  { src: "scene2", cx: 0.55, name: "City" },
  { src: null, locked: true, cx: 0.50, name: "Home", holo: [0.365, 0.33, 0.635, 0.565] },
  { src: "scene4", cx: 0.50, name: "Office",
    screens: { scrT: [0.39, 0.259, 0.61, 0.392], scrC: [0.39, 0.40, 0.61, 0.566], scrL: [0.245, 0.40, 0.383, 0.566], scrR: [0.617, 0.40, 0.755, 0.566] },
    plate: [0.681, 0.664, 0.729, 0.690] }
];
const TRANS = {
  "0>1": { exit: [0.735, 0.40], enter: [0.585, 0.30] },
  "1>2": { exit: [0.075, 0.30], enter: [0.52, 0.42] },
  "1>3": { exit: [0.905, 0.30], enter: [0.50, 0.38] },
  "3>2": { exit: [0.285, 0.34], enter: [0.52, 0.42] }   // from the office window into the residential tower
};
// clickable regions per scene: [u0, v0, u1, v1, target, label]
const HITS = {
  0: [[0.57, 0.27, 0.90, 0.56, 1, "City"]],
  1: [[0.0, 0.0, 0.40, 0.70, 2, "Home"], [0.66, 0.0, 1.0, 0.62, 3, "Office"]]
};
const MARKERS = { 0: [[0.745, 0.44, 1, "City"]], 1: [[0.29, 0.42, 2, "Home"], [0.86, 0.47, 3, "Office"]] };

const GLOPT = { antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: location.hash === "#test" };
const glc = document.getElementById("gl"), gl = glc.getContext("webgl2", GLOPT) || glc.getContext("webgl", GLOPT);
if (!gl) { document.body.classList.add("nogl"); document.getElementById("cover").classList.add("gone"); return; }
const GL2 = typeof WebGL2RenderingContext !== "undefined" && gl instanceof WebGL2RenderingContext;
const fxc = document.getElementById("fx"), fx = fxc.getContext("2d");
const stage = document.getElementById("stage");
const holo = document.getElementById("holo"), panel = document.getElementById("panel"), mon = document.getElementById("mon"), plate = document.getElementById("plate");
const hint = document.getElementById("hint"), credit = document.getElementById("credit"), tip = document.getElementById("tip");
const dots = [...document.querySelectorAll("#dots button")];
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
const tex = [];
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
function pan(i){ const m = (1 - cov[0] / 1.04) / 2; return Math.max(-m, Math.min(m, SCENES[i].cx - 0.5)); }
let PAN = 0, OX = 0, OY = 0;
function toScreen(u, v, f, s){
  const bx = f[0] + (u - f[0]) * s, by = f[1] + (v - f[1]) * s;
  return [((bx - 0.5 - OX - PAN) * 1.04 / cov[0] + 0.5) * W, ((by - 0.5 - OY) * 1.04 / cov[1] + 0.5) * H];
}
function toImage(x, y, f, s){
  const bx = (x / W - 0.5) * cov[0] / 1.04 + 0.5 + OX + PAN, by = (y / H - 0.5) * cov[1] / 1.04 + 0.5 + OY;
  return [f[0] + (bx - f[0]) / s, f[1] + (by - f[1]) / s];
}

// ---------- navigation state ----------
let cur = 0, anim = null, queue = [], coolUntil = 0, ready = false;
const ease = x => x < 0.5 ? 4*x*x*x : 1 - Math.pow(-2*x+2, 3)/2;
const clamp01 = x => Math.max(0, Math.min(1, x));
function route(a, b){            // shortest path over the transition graph
  const prev = { [a]: -1 }, q = [a];
  while (q.length) { const x = q.shift(); if (x === b) break;
    for (const k of Object.keys(TRANS)) { const [p, c] = k.split(">").map(Number);
      for (const [u, v] of [[p, c], [c, p]]) if (u === x && !(v in prev)) { prev[v] = x; q.push(v); } } }
  const path = []; for (let x = b; x !== a; x = prev[x]) path.unshift(x);
  return path;
}
function go(target){
  if (!ready || anim || target === cur || target < 0 || target >= SCENES.length) return;
  if (target === 2 && !tex[2]) { openLock(); return; }      // home is locked until the password opens it
  queue = route(cur, target); next();
}
function next(){
  if (!queue.length) return;
  const to = queue.shift(), from = cur, dur = (reduce ? 0.6 : 2.3) * (queue.length ? 0.75 : 1);
  if (TRANS[from + ">" + to]) anim = { p: from, c: to, t: 0, dir: 1, dur };
  else anim = { p: to, c: from, t: 1, dir: -1, dur: dur * 0.85 };
}
function camera(){
  if (!anim) return { a: cur, b: cur, sA: 1, sB: 1, fA: [0.5,0.5], fB: [0.5,0.5], mix: 0, blur: 0, moving: false };
  const T = TRANS[anim.p + ">" + anim.c], t = anim.t, e = ease(t);
  let m = clamp01((t - 0.42) / 0.26); m = m*m*(3 - 2*m);
  return { a: anim.p, b: anim.c, fA: T.exit, fB: T.enter, sA: Math.pow(9, e), sB: Math.pow(3.2, 1 - e), mix: m, blur: Math.sin(Math.PI * t), moving: true, t };
}

// ---------- input ----------
// no scrolling: the wheel and swipes do nothing; move by clicking the markers, the dots or the back button
addEventListener("wheel", e => e.preventDefault(), { passive: false });
addEventListener("keydown", e => { if (e.key === "Escape" && cur >= 1) go(cur === 1 ? 0 : 1); });
const DOTS = [0, 1, 3, 2];   // dot order: road, city, office, home
dots.forEach((d, i) => d.addEventListener("click", e => { e.stopPropagation(); go(DOTS[i]); }));
let mx = 0, my = 0, smx = 0, smy = 0, px = -1, py = -1;
function hitAt(x, y){
  if (anim) return null;
  const hs = HITS[cur]; if (!hs) return null;
  PAN = pan(cur);
  const [u, v] = toImage(x, y, [0.5,0.5], 1);
  return hs.find(h => u > h[0] && u < h[2] && v > h[1] && v < h[3]) || null;
}
stage.addEventListener("pointermove", e => {
  mx = e.clientX / W - 0.5; my = e.clientY / H - 0.5; px = e.clientX; py = e.clientY;
  const h = e.target.closest("#holo,#mon,#dots,#lock") ? null : hitAt(px, py);
  stage.style.cursor = h ? "pointer" : "";
  if (h && cur === 1) { tip.textContent = h[5]; tip.style.left = px + "px"; tip.style.top = py + "px"; tip.classList.add("on"); } else tip.classList.remove("on");
});
stage.addEventListener("pointerleave", () => tip.classList.remove("on"));
stage.addEventListener("click", e => {
  if (e.target.closest("#holo,#mon,#dots,.mk,#back,#lock")) return;
  const h = hitAt(e.clientX, e.clientY); if (h) { tip.classList.remove("on"); go(h[4]); }
});


// ---------- home lock: the home scene and its texts are AES-GCM encrypted in home.enc ----------
// format: salt(16) | iv(12) | ciphertext ;  plaintext: jsonLength(uint32 BE) | json | image bytes
const LOCK_SVG = '<svg class="lk" viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="7" width="10" height="7" rx="1.2"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/></svg>';
const lockEl = document.getElementById("lock"), lockForm = document.getElementById("lockForm"), lockInput = document.getElementById("lockPw"), lockMsg = document.getElementById("lockMsg");
let lockBusy = false;
function openLock(){ if (anim) return; lockEl.classList.add("on"); lockMsg.textContent = ""; lockInput.value = ""; setTimeout(() => lockInput.focus(), 60); }
function closeLock(){ lockEl.classList.remove("on"); lockInput.blur(); }
lockEl.addEventListener("click", e => { if (e.target === lockEl) closeLock(); });
document.getElementById("lockClose").addEventListener("click", closeLock);
addEventListener("keydown", e => { if (e.key === "Escape" && lockEl.classList.contains("on")) { e.stopImmediatePropagation(); closeLock(); } }, true);
async function decryptHome(pw){
  const r = await fetch("home.enc", { cache: "no-store" });
  if (!r.ok) throw new Error("missing");
  const buf = new Uint8Array(await r.arrayBuffer());
  const salt = buf.slice(0, 16), iv = buf.slice(16, 28), ct = buf.slice(28);
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: 600000, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ct));   // throws on a wrong password
  const n = new DataView(plain.buffer).getUint32(0);
  const meta = JSON.parse(new TextDecoder().decode(plain.slice(4, 4 + n)));
  const img = await createImageBitmap(new Blob([plain.slice(4 + n)], { type: meta.type || "image/webp" }));
  return { meta, img };
}
lockForm.addEventListener("submit", async e => {
  e.preventDefault(); if (lockBusy) return;
  const pw = lockInput.value; if (!pw) return;
  lockBusy = true; lockEl.classList.add("busy"); lockMsg.textContent = "UNLOCKING";
  try {
    const { meta, img } = await decryptHome(pw);
    tex[2] = makeTex(img);
    if (meta.content) CONTENT = Object.assign({}, CONTENT, meta.content);
    document.querySelectorAll(".mk svg.lk").forEach(s => s.classList.add("open"));
    lockMsg.textContent = "WELCOME HOME";
    setTimeout(() => { closeLock(); go(2); }, 600);
  } catch (err) {
    lockMsg.textContent = err.message === "missing" ? "NOT SET UP YET" : "WRONG PASSWORD";
    lockEl.classList.remove("shake"); void lockEl.offsetWidth; lockEl.classList.add("shake");
    lockInput.select();
  } finally { lockBusy = false; lockEl.classList.remove("busy"); }
});

// ---------- scene markers (scene 2 choices) ----------
const markers = [];
for (const [si, list] of Object.entries(MARKERS)) for (const m of list) {
  const el = document.createElement("button");
  el.className = "mk mono"; el.innerHTML = "<i></i><span>" + (m[2] === 2 ? LOCK_SVG : "") + m[3] + "</span>"; el.setAttribute("aria-label", m[3]);
  el.addEventListener("click", e => { e.stopPropagation(); go(m[2]); });
  stage.appendChild(el); markers.push({ si: +si, m, el });
}

// ---------- ambient light, flying cars, hologram ----------
const GLOWS = {
  0: [ [0.846, 0.195, 0.05, "185,215,255", "lamp"] ],
  1: [ [0.586, 0.185, 0.085, "255,90,210", "pulse"], [0.73, 0.15, 0.04, "255,110,220", "slow"] ],
  2: [ [0.5, 0.04, 0.22, "255,80,210", "slow"], [0.135, 0.38, 0.06, "255,200,130", "steady"] ],
  3: [ [0.864, 0.49, 0.035, "255,200,130", "steady"], [0.5, 0.39, 0.16, "120,220,255", "slow"] ]
};
const CARS = {
  1: [ { p: [[-0.05,0.13],[0.42,0.10]], c: "255,120,220", sp: 0.045, o: 0.0 },
       { p: [[1.05,0.04],[0.55,0.085]], c: "150,235,255", sp: 0.035, o: 0.5 },
       { p: [[0.30,0.33],[0.62,0.36]], c: "255,190,140", sp: 0.05, o: 0.25 } ],
  2: [ { p: [[0.34,0.20],[0.88,0.13]], c: "180,220,255", sp: 0.03, o: 0.1 } ],
  3: [ { p: [[0.80,0.20],[0.42,0.24]], c: "180,220,255", sp: 0.028, o: 0.6 } ]
};
function glowAt(x, y, R, rgb, a){
  const g = fx.createRadialGradient(x, y, 0, x, y, R);
  g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(1, `rgba(${rgb},0)`);
  fx.fillStyle = g; fx.fillRect(x - R, y - R, R*2, R*2);
}
function drawFX(c, time){
  fx.setTransform(DPR, 0, 0, DPR, 0, 0);
  fx.clearRect(0, 0, W, H);
  const layers = c.moving ? [[c.a, 1 - c.mix, c.fA, c.sA], [c.b, c.mix, c.fB, c.sB]] : [[c.a, 1, c.fA, c.sA]];
  fx.globalCompositeOperation = "lighter";
  for (const [si, alpha, f, s] of layers) {
    if (alpha <= 0.01) continue;
    PAN = pan(si);
    for (const [u, v, r, rgb, kind] of (GLOWS[si] || [])) {
      const [x, y] = toScreen(u, v, f, s);
      let a = 0.16;
      if (kind === "lamp") { const n = Math.sin(time*31)*Math.sin(time*7.3); a = 0.14 + (n > 0.93 ? -0.12 : 0) + 0.03*Math.sin(time*2); }
      if (kind === "pulse") a = 0.10 + 0.08*(0.5 + 0.5*Math.sin(time*1.6));
      if (kind === "slow") a = 0.06 + 0.04*Math.sin(time*0.7 + u*9);
      if (kind === "steady") a = 0.07 + 0.015*Math.sin(time*1.3);
      glowAt(x, y, r * s * W / cov[0], rgb, a*alpha);
    }
    for (const car of (CARS[si] || [])) {
      const k = (time * car.sp + car.o) % 1, k2 = Math.max(0, k - 0.06);
      const P = q => [car.p[0][0] + (car.p[1][0] - car.p[0][0]) * q, car.p[0][1] + (car.p[1][1] - car.p[0][1]) * q];
      const [x, y] = toScreen(...P(k), f, s), [x2, y2] = toScreen(...P(k2), f, s);
      const fade = Math.min(1, k*8, (1-k)*8) * alpha;
      const g = fx.createLinearGradient(x2, y2, x, y);
      g.addColorStop(0, `rgba(${car.c},0)`); g.addColorStop(1, `rgba(${car.c},${0.55*fade})`);
      fx.strokeStyle = g; fx.lineWidth = Math.max(1, 1.4 * Math.sqrt(s)); fx.beginPath(); fx.moveTo(x2, y2); fx.lineTo(x, y); fx.stroke();
      fx.fillStyle = `rgba(255,255,255,${0.8*fade})`; fx.beginPath(); fx.arc(x, y, 1.3*Math.sqrt(s), 0, 7); fx.fill();
    }
  }
  fx.globalCompositeOperation = "source-over";
}

// ---------- DOM overlays that live inside a scene ----------
function sceneView(c, si){
  if (c.a === si) return { f: c.fA, s: c.sA, vis: c.moving ? (c.a === anim.p ? 1 - c.mix : 1) : 1 };
  if (c.b === si && c.moving) return { f: c.fB, s: c.sB, vis: c.mix };
  return null;
}
function placeRect(el, rect, view, si, maxFrac){
  PAN = pan(si);
  let [x0, y0] = toScreen(rect[0], rect[1], view.f, view.s), [x1, y1] = toScreen(rect[2], rect[3], view.f, view.s);
  if (maxFrac && x1 - x0 > W * maxFrac) { const k = W * maxFrac / (x1 - x0), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; x0 = cx - (cx - x0) * k; x1 = cx + (x1 - cx) * k; const ky = Math.max(k, 0.8); y0 = cy - (cy - y0) * ky; y1 = cy + (y1 - cy) * ky; }
  el.style.left = x0 + "px"; el.style.top = y0 + "px"; el.style.width = (x1 - x0) + "px"; el.style.height = (y1 - y0) + "px";
  return x1 - x0;
}
let CONTENT = {
  about: "Jeonghun Seo. Studying how a computer works, from the physics of a transistor up to the models that run on it.",
  now: "Writing a 172-part series, from quantum mechanics to deep learning. One layer at a time.",
  notes: "Nothing here yet. Soon.",
  contact: 'GitHub &nbsp;<a href="https://github.com/Usernamespace301" target="_blank" rel="noopener">@Usernamespace301</a>'
};
const view = document.getElementById("view");
let typing = 0;
function show(k){
  document.querySelectorAll("#menu button").forEach(b => b.classList.toggle("sel", b.dataset.k === k));
  const html = CONTENT[k]; clearInterval(typing);
  if (/</.test(html) || reduce) { view.innerHTML = html; view.classList.remove("flick"); void view.offsetWidth; view.classList.add("flick"); return; }
  let n = 0; view.innerHTML = '<span class="type"></span>'; const sp = view.firstChild;
  typing = setInterval(() => { n += 2; sp.textContent = html.slice(0, n); if (n >= html.length) { clearInterval(typing); setTimeout(() => sp.classList.remove("type"), 1400); } }, 16);
}
document.querySelectorAll("#menu button").forEach(b => b.addEventListener("click", e => { e.stopPropagation(); show(b.dataset.k); }));
const shown = { 2: false, 3: false };
function overlay(el, si, rect, c, maxFrac, onShow){
  const v = sceneView(c, si);
  if (!v) { el.style.opacity = 0; el.classList.remove("on"); shown[si] = false; return; }
  const w = placeRect(el, rect, v, si, maxFrac);
  el.style.setProperty("--u", (w / (si === 2 ? 46 : 16)) + "px");
  const settled = !c.moving && cur === si;
  const appear = settled ? 1 : (anim && anim.c === si ? clamp01((anim.t - 0.85) / 0.15) : 0);
  el.style.opacity = appear >= 1 ? (Math.random() < 0.005 ? 0.75 : 1) : appear * (0.6 + 0.4*Math.random());
  el.classList.toggle("on", settled);
  if (settled && !shown[si]) { shown[si] = true; const t = si === 2 ? panel : el; t.classList.remove("flick"); void t.offsetWidth; t.classList.add("flick"); onShow && onShow(); }
  if (!settled && appear < 0.5) shown[si] = false;
}
const clock = document.getElementById("clock");
setInterval(() => { const d = new Date(); clock.textContent = String(d.getHours()).padStart(2,"0") + ":" + String(d.getMinutes()).padStart(2,"0"); }, 1000);

// ---------- office: four glass screens in a cross, edges shared exactly ----------
const scr = {}; ["scrT","scrC","scrL","scrR"].forEach(k => scr[k] = document.getElementById(k));
const LAYERS = ["Physics","Devices","Circuits","Power","Digital","Architecture","OS","Networks","Security","Algorithms","Deep learning","Robotics","BCI","Quantum"];
const stackEl = document.getElementById("stack"); stackEl.innerHTML = LAYERS.map(l => "<li>" + l + "</li>").join("");
const wave = document.getElementById("wave"), wctx = wave.getContext("2d");
document.getElementById("date").textContent = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }).toUpperCase();
let officeShown = false, monShown = false, arriveAt = 0, welcomeT = 0;
const welcome = document.getElementById("welcome"), backBtn = document.getElementById("back");
const backLbl = document.getElementById("backLbl");
backBtn.addEventListener("click", e => { e.stopPropagation(); go(cur === 1 ? 0 : 1); });
function placeOffice(c, time){
  const v = sceneView(c, 3);
  if (!v) { mon.style.opacity = 0; plate.style.opacity = 0; mon.classList.remove("on"); officeShown = false; return; }
  PAN = pan(3);
  const S = SCENES[3].screens, box = {};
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
  const settled = !c.moving && cur === 3, now = performance.now();
  if (settled && !officeShown) {            // arrival: greet for one second, then switch the screens on
    officeShown = true; arriveAt = now; monShown = false;
    welcome.classList.add("on"); clearTimeout(welcomeT); welcomeT = setTimeout(() => welcome.classList.remove("on"), 1000);
  }
  if (!settled) { officeShown = false; welcome.classList.remove("on"); }
  const monReady = settled && now - arriveAt > 1350;
  mon.style.opacity = monReady ? 1 : 0;
  mon.classList.toggle("on", monReady);
  if (monReady && !monShown) { monShown = true; for (const k in scr) { const e = scr[k]; e.classList.remove("flick"); void e.offsetWidth; e.style.animationDelay = (Math.random() * 0.3) + "s"; e.classList.add("flick"); } }
  // nameplate
  const P = SCENES[3].plate, [px0, py0] = toScreen(P[0], P[1], v.f, v.s), [px1, py1] = toScreen(P[2], P[3], v.f, v.s);
  plate.style.left = px0 + "px"; plate.style.top = py0 + "px"; plate.style.width = (px1 - px0) + "px"; plate.style.height = (py1 - py0) + "px";
  plate.style.fontSize = Math.max(4, (py1 - py0) * 0.3) + "px"; plate.style.letterSpacing = Math.max(0.5, (px1 - px0) * 0.012) + "px";
  plate.style.opacity = v.vis;
  if (settled) {
    const li = stackEl.children, n = li.length, k = Math.floor(time / 1.6) % n;
    for (let i = 0; i < n; i++) { const d = ((i - k) % n + n) % n; const rel = d > n / 2 ? d - n : d; li[i].classList.toggle("on", rel === 0); li[i].style.display = Math.abs(rel) <= 2 ? "" : "none"; li[i].style.order = rel; li[i].style.opacity = 1 - Math.abs(rel) * 0.3; }
    const W2 = wave.clientWidth * DPR, H2 = wave.clientHeight * DPR;
    if (wave.width !== W2) { wave.width = W2; wave.height = H2; }
    wctx.clearRect(0, 0, W2, H2); wctx.lineWidth = Math.max(1, DPR);
    for (const [col, ph, amp] of [["rgba(160,240,255,.9)", 0, 0.32], ["rgba(255,140,230,.7)", 1.7, 0.2]]) {
      wctx.strokeStyle = col; wctx.beginPath();
      for (let x = 0; x <= W2; x += 2) { const t = x / W2 * 12 + time * 2 + ph; const y = H2 / 2 + Math.sin(t) * Math.sin(t * 0.37 + ph) * H2 * amp + Math.sin(t * 3.1) * H2 * 0.05; x ? wctx.lineTo(x, y) : wctx.moveTo(x, y); }
      wctx.stroke();
    }
  }
}

// ---------- loop ----------
let last = performance.now();
function frame(now){
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const time = now / 1000;
  if (anim) {
    anim.t += anim.dir * dt / anim.dur;
    if (anim.t >= 1 || anim.t <= 0) { cur = anim.dir > 0 ? anim.c : anim.p; anim = null; coolUntil = now + 450; next(); }
  }
  smx += (mx - smx) * Math.min(1, dt * 2.5); smy += (my - smy) * Math.min(1, dt * 2.5);
  const c = camera();
  OX = smx * 0.016; OY = smy * 0.010;
  if (!tex[c.a] || !tex[c.b]) { requestAnimationFrame(frame); return; }
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex[c.a]);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tex[c.b]);
  gl.uniform2f(U.cov, cov[0], cov[1]); gl.uniform2f(U.off, OX, OY);
  gl.uniform2f(U.fA, c.fA[0], c.fA[1]); gl.uniform2f(U.fB, c.fB[0], c.fB[1]);
  gl.uniform1f(U.sA, c.sA); gl.uniform1f(U.sB, c.sB);
  gl.uniform1f(U.mixv, c.mix); gl.uniform1f(U.blur, reduce ? 0 : c.blur); gl.uniform1f(U.t, time % 100); gl.uniform1f(U.res, gl.canvas.height);
  gl.uniform1f(U.pA, pan(c.a)); gl.uniform1f(U.pB, pan(c.b));
  PAN = pan(c.a);
  const [fsx, fsy] = toScreen(c.fA[0], c.fA[1], c.fA, c.sA);
  gl.uniform2f(U.fs, fsx / W, fsy / H);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  drawFX(c, time);
  overlay(holo, 2, SCENES[2].holo, c, 0.84, () => { if (!view.innerHTML) setTimeout(() => { if (!document.querySelector("#menu button.sel")) show("about"); }, 700); });
  panel.style.transform = `rotateY(${smx*-10}deg) rotateX(${smy*8}deg)`;
  placeOffice(c, time);
  for (const mk of markers) {
    const show = !c.moving && cur === mk.si;
    if (show) { PAN = pan(mk.si); const [x, y] = toScreen(mk.m[0], mk.m[1], [0.5,0.5], 1); mk.el.style.left = Math.max(70, Math.min(W - 130, x)) + "px"; mk.el.style.top = y + "px"; }
    mk.el.classList.toggle("on", show);
  }
  const sc = c.moving ? (c.mix > 0.5 ? c.b : c.a) : cur;
  document.getElementById("idxn").textContent = "0" + (DOTS.indexOf(sc) + 1);
  dots.forEach((d, i) => d.classList.toggle("on", DOTS[i] === sc));
  hint.style.opacity = !c.moving && cur === 0 ? 1 : 0;
  credit.style.opacity = !c.moving && cur >= 2 ? 1 : 0;
  backBtn.classList.toggle("on", !c.moving && cur >= 1);
  { const l = cur === 1 ? "Road" : "City"; if (backLbl.textContent !== l) { backLbl.textContent = l; backBtn.setAttribute("aria-label", "Back to the " + l.toLowerCase()); } }
  requestAnimationFrame(frame);
}

// ---------- boot ----------
resize();
const cover = document.getElementById("cover"), loadPct = document.getElementById("loadPct");
{
  const size = Math.max(screen.width, screen.height) * (devicePixelRatio || 1) > 2000 ? 2880 : 1600;
  const webp = document.createElement("canvas").toDataURL("image/webp").startsWith("data:image/webp");
  let done = 0, started = false;
  const list = SCENES.map((s, i) => i).filter(i => SCENES[i].src), total = list.length;
  const progress = new Array(SCENES.length).fill(0);
  const show = () => { loadPct.textContent = String(Math.round(progress.reduce((a, b) => a + b, 0) / total * 100)).padStart(3, "0"); };
  list.forEach(i => { const s = SCENES[i];
    const url = "img/" + s.src + "-" + (webp ? size + ".webp" : "2880.jpg");
    fetch(url).then(r => r.blob()).then(createImageBitmap).catch(() => new Promise(res => { const im = new Image(); im.onload = () => res(im); im.src = url; }))
      .then(img => {
        tex[i] = makeTex(img); progress[i] = 1; done++; show();
        if (done === total) { ready = true; }
        if (i === 0 && !started) { started = true; requestAnimationFrame(frame); }
        if (done === total) setTimeout(() => cover.classList.add("gone"), 250);
      });
  });
}
window.__go = go;
})();
