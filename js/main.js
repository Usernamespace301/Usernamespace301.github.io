(() => {
"use strict";
// ---------- the office (positions in image uv, 0..1) ----------
const OFFICE = { src: "office", cx: 0.50,
  screens: { scrT: [0.39, 0.245, 0.61, 0.378], scrC: [0.39, 0.386, 0.61, 0.552], scrL: [0.245, 0.386, 0.383, 0.552], scrR: [0.617, 0.386, 0.755, 0.552] },
  // holographic keyboard lying on the desk: back-left, back-right, front-right, front-left
  keyboard: [[0.408, 0.603], [0.592, 0.603], [0.606, 0.652], [0.394, 0.652]] };
const FOCUS = [0.50, 0.45];      // the intro camera glides in toward the desk

const GLOPT = { antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: location.hash === "#test" };
const glc = document.getElementById("gl"), gl = glc.getContext("webgl2", GLOPT) || glc.getContext("webgl", GLOPT);
if (!gl) { document.body.classList.add("nogl"); document.getElementById("cover").classList.add("gone"); return; }
const GL2 = typeof WebGL2RenderingContext !== "undefined" && gl instanceof WebGL2RenderingContext;
const fxc = document.getElementById("fx"), fx = fxc.getContext("2d");
const stage = document.getElementById("stage");
const mon = document.getElementById("mon"), credit = document.getElementById("credit");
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
function pan(){ const m = (1 - cov[0] / 1.04) / 2; return Math.max(-m, Math.min(m, OFFICE.cx - 0.5)); }
let PAN = 0, OX = 0, OY = 0;
function toScreen(u, v, f, s){
  const bx = f[0] + (u - f[0]) * s, by = f[1] + (v - f[1]) * s;
  return [((bx - 0.5 - OX - PAN) * 1.04 / cov[0] + 0.5) * W, ((by - 0.5 - OY) * 1.04 / cov[1] + 0.5) * H];
}
function toImage(x, y, f, s){
  const bx = (x / W - 0.5) * cov[0] / 1.04 + 0.5 + OX + PAN, by = (y / H - 0.5) * cov[1] / 1.04 + 0.5 + OY;
  return [f[0] + (bx - f[0]) / s, f[1] + (by - f[1]) / s];
}

// ---------- intro camera: a slow push in toward the desk ----------
let introStart = -1;
const INTRO = reduce ? 0.01 : 2.4;
const easeOut = x => 1 - Math.pow(1 - x, 3);
const clamp01 = x => Math.max(0, Math.min(1, x));
function camera(now){
  const t = introStart < 0 ? 0 : clamp01((now - introStart) / 1000 / INTRO), e = easeOut(t);
  return { f: FOCUS, s: 1 + 0.35 * (1 - e), blur: reduce ? 0 : 0.55 * (1 - e) * (1 - e), settled: t >= 1 };
}

// ---------- input: the camera follows the pointer a little ----------
let mx = 0, my = 0, smx = 0, smy = 0;
stage.addEventListener("pointermove", e => { mx = e.clientX / W - 0.5; my = e.clientY / H - 0.5; });
addEventListener("wheel", e => e.preventDefault(), { passive: false });

// ---------- ambient light, flying cars ----------
const GLOWS = [ [0.905, 0.35, 0.04, "255,205,140", "steady"] ];
const CARS = [];
function glowAt(x, y, R, rgb, a){
  const g = fx.createRadialGradient(x, y, 0, x, y, R);
  g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(1, `rgba(${rgb},0)`);
  fx.fillStyle = g; fx.fillRect(x - R, y - R, R*2, R*2);
}
function drawFX(c, time){
  fx.setTransform(DPR, 0, 0, DPR, 0, 0);
  fx.clearRect(0, 0, W, H);
  fx.globalCompositeOperation = "lighter";
  const alpha = 1, f = c.f, s = c.s;
  PAN = pan();
  {
    for (const [u, v, r, rgb, kind] of GLOWS) {
      const [x, y] = toScreen(u, v, f, s);
      let a = 0.16;
      if (kind === "slow") a = 0.06 + 0.04*Math.sin(time*0.7 + u*9);
      if (kind === "steady") a = 0.07 + 0.015*Math.sin(time*1.3);
      glowAt(x, y, r * s * W / cov[0], rgb, a*alpha);
    }
    for (const car of CARS) {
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

// ---------- office: four glass screens in a cross, edges shared exactly ----------
const scr = {}; ["scrT","scrC","scrL","scrR"].forEach(k => scr[k] = document.getElementById(k));
const LAYERS = ["Physics","Devices","Circuits","Power","Digital","Architecture","OS","Networks","Security","Algorithms","Deep learning","Robotics","BCI","Quantum"];
const stackEl = document.getElementById("stack"); stackEl.innerHTML = LAYERS.map(l => "<li>" + l + "</li>").join("");
const wave = document.getElementById("wave"), wctx = wave.getContext("2d");
document.getElementById("date").textContent = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }).toUpperCase();
let kbA = 0, keyHit = [];
let officeShown = false, monShown = false, arriveAt = 0, welcomeT = 0;
const welcome = document.getElementById("welcome");
// ---------- holographic keyboard, drawn in perspective on the desk ----------
const KROWS = [[1,1,1,1,1,1,1,1,1,1,1,1,1,2], [1.5,1,1,1,1,1,1,1,1,1,1,1,1,1.5], [1.8,1,1,1,1,1,1,1,1,1,1,1,2.2], [2.3,1,1,1,1,1,1,1,1,1,1,2.7], [1.5,1.2,1.2,6.2,1.2,1.2,1.5]];
function drawKeyboard(v, time, alpha){
  PAN = pan();
  const Q = OFFICE.keyboard.map(([u, w]) => toScreen(u, w, v.f, v.s));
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
  const E0 = toScreen(0.40, 0.594, v.f, v.s), E1 = toScreen(0.60, 0.594, v.f, v.s);
  const B0 = toScreen(0.25, 0.552, v.f, v.s), B1 = toScreen(0.75, 0.552, v.f, v.s);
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
function placeOffice(c, time){
  const v = c;
  PAN = pan();
  const S = OFFICE.screens, box = {};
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
  const settled = c.settled, now = performance.now();
  if (settled && !officeShown) {            // arrival: greet for one second, then switch the screens on
    officeShown = true; arriveAt = now; monShown = false;
    welcome.classList.add("on"); clearTimeout(welcomeT); welcomeT = setTimeout(() => welcome.classList.remove("on"), 1000);
  }
  if (!settled) { officeShown = false; welcome.classList.remove("on"); }
  const monReady = settled && now - arriveAt > 1350;
  mon.style.opacity = monReady ? 1 : 0;
  mon.classList.toggle("on", monReady);
  if (monReady && !monShown) { monShown = true; for (const k in scr) { const e = scr[k]; e.classList.remove("flick"); void e.offsetWidth; e.style.animationDelay = (Math.random() * 0.3) + "s"; e.classList.add("flick"); } }
  // keyboard fades in with the screens
  kbA += ((monReady ? 1 : 0) - kbA) * 0.12;
  if (kbA > 0.01) drawKeyboard(v, time, kbA);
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
let last = performance.now(), tex = null;
function frame(now){
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const time = now / 1000;
  smx += (mx - smx) * Math.min(1, dt * 2.5); smy += (my - smy) * Math.min(1, dt * 2.5);
  const c = camera(now);
  OX = smx * 0.016; OY = smy * 0.010;
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.uniform2f(U.cov, cov[0], cov[1]); gl.uniform2f(U.off, OX, OY);
  gl.uniform2f(U.fA, c.f[0], c.f[1]); gl.uniform2f(U.fB, c.f[0], c.f[1]);
  gl.uniform1f(U.sA, c.s); gl.uniform1f(U.sB, c.s);
  gl.uniform1f(U.mixv, 0); gl.uniform1f(U.blur, c.blur); gl.uniform1f(U.t, time % 100); gl.uniform1f(U.res, gl.canvas.height);
  gl.uniform1f(U.pA, pan()); gl.uniform1f(U.pB, pan());
  PAN = pan();
  const [fsx, fsy] = toScreen(c.f[0], c.f[1], c.f, c.s);
  gl.uniform2f(U.fs, fsx / W, fsy / H);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  drawFX(c, time);
  placeOffice(c, time);
  credit.style.opacity = c.settled ? 1 : 0;
  requestAnimationFrame(frame);
}

// ---------- boot ----------
resize();
const cover = document.getElementById("cover"), loadPct = document.getElementById("loadPct");
{
  const size = Math.max(screen.width, screen.height) * (devicePixelRatio || 1) > 2000 ? 2880 : 1600;
  const webp = document.createElement("canvas").toDataURL("image/webp").startsWith("data:image/webp");
  const url = "img/" + OFFICE.src + "-" + (webp ? size + ".webp" : "2880.jpg");
  fetch(url).then(r => r.blob()).then(createImageBitmap).catch(() => new Promise(res => { const im = new Image(); im.onload = () => res(im); im.src = url; }))
    .then(img => {
      tex = makeTex(img); loadPct.textContent = "100";
      requestAnimationFrame(frame);
      setTimeout(() => { cover.classList.add("gone"); introStart = performance.now(); }, 250);
    });
}
})();
