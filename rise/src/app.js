import { ImGui, ImGuiImplWeb, ImVec2, ImVec4 } from "../vendor/imgui.js";

const canvas = document.getElementById("rise-direct-canvas") || document.getElementById("c");
const RISE_BASE = globalThis.__RISE_BASE__ || "";
const dpr = Math.min(2, window.devicePixelRatio || 1);
const initW = Math.max(1, document.documentElement.clientWidth || window.innerWidth || 1);
const initH = Math.max(1, document.documentElement.clientHeight || window.innerHeight || 1);
canvas.width = Math.round(initW * dpr);
canvas.height = Math.round(initH * dpr);
const mcv = document.createElement("canvas");
const mc = mcv.getContext("2d");

await ImGuiImplWeb.Init({ canvas, backend: "webgl2" });
const gl = canvas.getContext("webgl2");

const js = async (u) => (await fetch(u)).json();
const MODS = globalThis.__RISE_MODULES__ || (await import("../modules/index.js")).default;
const [THEMES, KC, FLAGS] = await Promise.all([
  js(RISE_BASE + "data/themes695.json"), js(RISE_BASE + "data/keycolors.json"), js(RISE_BASE + "data/flags.json"),
]);

for (const [file, fam] of [["psr.ttf", "Product400"], ["psm.ttf", "Product500"], ["ic1.ttf", "Icon1"], ["ic3.ttf", "Icon3"]]) {
  const buf = await (await fetch(RISE_BASE + "fonts/" + file)).arrayBuffer();
  const ff = new FontFace(fam, buf);
  await ff.load();
  document.fonts.add(ff);
}
const FT = { P: "Product400", B: "Product500", I1: "Icon1", I3: "Icon3" };
const KCL = Object.entries(KC).map(([n, c]) => ({ n, c }));

function tex(src, near) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
  const f = near ? gl.NEAREST : gl.LINEAR;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return ImGuiImplWeb.RegisterTexture(t);
}
async function imgTex(url, w, h) {
  const img = await new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = url;
  });
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  cv.getContext("2d").drawImage(img, 0, 0, w, h);
  return tex(cv, w <= 32);
}

const TEX = {};
TEX.glow = await imgTex(RISE_BASE + "assets/glow.png", 600, 600);
TEX.flag = {};
for (const k in FLAGS) TEX.flag[k] = await imgTex("data:image/png;base64," + FLAGS[k], 15, 15);

const C = (r, g, b, a = 1) => ImGui.GetColorU32ImVec4(new ImVec4(r / 255, g / 255, b / 255, a));
const W_ = (a) => C(255, 255, 255, a);
const W2 = (a) => C(255, 255, 255, (220 / 255) * a);
const CB = (c, a = 1) => C(c[0], c[1], c[2], a);

const PW = 416, PH = 338, PR = 12, SB = 100;
const BGC = [23, 26, 33], SECC = [18, 20, 25];

let S = 1, PX = 0, PY = 0, D = null;
const X = (v) => PX + v * S;
const Y = (v) => PY + v * S;
const L = (v) => v * S;

const R = (x, y, w, h, c, r = 0, f = 0) => D.AddRectFilled(new ImVec2(X(x), Y(y)), new ImVec2(X(x + w), Y(y + h)), c, L(r), f);
const IMG = (t, x, y, w, h, c = 0xffffffff) => D.AddImage(t, new ImVec2(X(x), Y(y)), new ImVec2(X(x + w), Y(y + h)), new ImVec2(0, 0), new ImVec2(1, 1), c);
const IMGR = (t, x, y, w, h, c, r, f) => D.AddImageRounded(t, new ImVec2(X(x), Y(y)), new ImVec2(X(x + w), Y(y + h)), new ImVec2(0, 0), new ImVec2(1, 1), c, L(r), f);
const CLIP = (x, y, w, h) => D.PushClipRect(new ImVec2(X(x), Y(y)), new ImVec2(X(x + w), Y(y + h)), true);
const UNCLIP = () => D.PopClipRect();

const mcache = new Map();
function tw(text, size, font = FT.P) {
  const key = font + size + "|" + text;
  let v = mcache.get(key);
  if (v !== undefined) return v;
  mc.font = `400 ${size * 0.5 * 100}px ${font}`;
  v = mc.measureText(text).width / 100;
  if (mcache.size > 30000) mcache.clear();
  mcache.set(key, v);
  return v;
}

const tcache = new Map();
function glyphs(text, font, fpx) {
  const key = font + "|" + Math.round(fpx) + "|" + text;
  const hit = tcache.get(key);
  if (hit) return hit;
  const pad = 2;
  mc.font = `400 ${fpx}px ${font}`;
  const m = mc.measureText(text);
  const asc = m.fontBoundingBoxAscent || fpx * 0.9;
  const desc = m.fontBoundingBoxDescent || fpx * 0.25;
  const w = Math.max(1, Math.ceil(m.width) + pad * 2);
  const h = Math.ceil(asc + desc) + pad * 2;
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const cx = cv.getContext("2d");
  cx.font = `400 ${fpx}px ${font}`;
  cx.fillStyle = "#fff";
  cx.fillText(text, pad, pad + asc);
  const e = { t: tex(cx.getImageData(0, 0, w, h), false), w, h, pad, asc };
  if (tcache.size > 600) {
    const it = tcache.keys();
    for (let i = 0; i < 200; i++) tcache.delete(it.next().value);
  }
  tcache.set(key, e);
  return e;
}

function TD(text, x, y, size, color, font = FT.P) {
  if (text === "" || text === null || text === undefined) return;
  const k = S / st.S;
  const e = glyphs(String(text), font, size * 0.5 * st.S * dpr);
  const by = Y(y) + L(0.4195 * size - 2);
  const w = (e.w / dpr) * k;
  const h = (e.h / dpr) * k;
  const px = Math.round((X(x) - (e.pad / dpr) * k) * dpr) / dpr;
  const py = Math.round((by - (e.asc / dpr) * k) * dpr) / dpr;
  D.AddImage(e.t, new ImVec2(px, py), new ImVec2(px + w, py + h), new ImVec2(0, 0), new ImVec2(1, 1), color);
}
function TC(text, xc, y, size, color, font = FT.P) {
  TD(text, xc - tw(String(text), size, font) / 2, y, size, color, font);
}

const GC = new Map();
function grad(cols, w) {
  const key = cols.map((c) => c.join(",")).join("|") + "|" + Math.round(w * 4);
  let e = GC.get(key);
  if (e) return e;
  const cv = document.createElement("canvas");
  cv.width = Math.max(4, Math.round(w * dpr * 2));
  cv.height = 8;
  const cx = cv.getContext("2d");
  const g = cx.createLinearGradient(0, 0, cv.width, 0);
  cols.forEach((c, i) => g.addColorStop(cols.length === 2 ? i : i / (cols.length - 1), `rgb(${c[0]},${c[1]},${c[2]})`));
  cx.fillStyle = g;
  cx.fillRect(0, 0, cv.width, 8);
  e = tex(cv, false);
  GC.set(key, e);
  return e;
}

const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
let ti = THEMES.findIndex((t) => t.id === "BLEND");
if (ti < 0) ti = 0;
if (Number.isInteger(globalThis.__RISE_THEME__) && globalThis.__RISE_THEME__ >= 0 && globalThis.__RISE_THEME__ < THEMES.length) {
  ti = globalThis.__RISE_THEME__;
}
let CONFIGS = Array.isArray(globalThis.__RISE_CONFIGS__) ? globalThis.__RISE_CONFIGS__ : [];
function accent(yLocal) {
  const c = THEMES[ti].c;
  const f = Math.sin(performance.now() / 600 + yLocal * 0.06) * 0.5 + 0.5;
  if (c.length >= 3) return f <= 0.5 ? mixc(c[1], c[0], f * 2) : mixc(c[2], c[1], (f - 0.5) * 2);
  return mixc(c[0], c[1], f);
}
const dk = (c) => [c[0] * 0.7, c[1] * 0.7, c[2] * 0.7];
const AP = (yl) => accent((PY / S + yl) / 5);

const CATS = [
  ["SEARCH", "Search", "I3", "U"], ["COMBAT", "Combat", "I1", "a"], ["MOVEMENT", "Movement", "I1", "b"],
  ["PLAYER", "Player", "I1", "c"], ["RENDER", "Render", "I1", "g"], ["EXPLOIT", "Exploit", "I1", "a"],
  ["GHOST", "Ghost", "I1", "f"], ["SCRIPT", "CaS", "I3", "m"], ["THEME", "Themes", "I3", "U"], ["LANGUAGE", "Language", "I3", "U"],
];
const CATNAME = {};
for (const c of CATS) CATNAME[c[0]] = c[1];

for (const m of MODS) {
  if (m.on) m._on = true;
  m._al = [m.n].concat(m.a || []).map((a) => a.toLowerCase().replace(/ /g, ""));
}
const GLOBAL = MODS.slice().sort((a, b) => (a.n < b.n ? -1 : a.n > b.n ? 1 : 0));

const LANGS = [
  ["en_US", "English (United States)", "English (United States)"],
];

const EXPO = (x) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x));
const LINEAR = (x) => x;
class Anim {
  constructor(v, ms, ease = LINEAR) { this.v = v; this.t = v; this.from = v; this.ms = ms; this.el = 0; this.ease = ease; }
  to(t) { if (t !== this.t) { this.from = this.v; this.t = t; this.el = 0; } return this; }
  set(t) { this.v = this.t = this.from = t; this.el = 0; return this; }
}
function step(a, dt) {
  if (a.v === a.t && a.el >= a.ms) return a.v;
  a.el = Math.min(a.ms, a.el + dt);
  const p = a.ms <= 0 ? 1 : a.el / a.ms;
  a.v = p >= 1 ? a.t : a.from + (a.t - a.from) * a.ease(p);
  return a.v;
}

const st = {
  open: false,
  openA: new Anim(0.001, 300, EXPO),
  cat: "SEARCH", query: "",
  axT: 255, aqT: 255,
  scroll: 0, scrollT: 0, maxScroll: 0,
  tScroll: 0, tScrollT: 0, tMax: 0,
  drag: null, mouseDown: false, hover: true, flash: 0,
  lang: 0, filter: -1, edit: "search", typed: false,
  cx: 0, cy: 0, S: 1, gx: -999, gy: -999,
};
const rowMap = new Map();
const catAnim = CATS.map(() => new Anim(0, 200, LINEAR));

function getRow(m) {
  let r = rowMap.get(m);
  if (!r) {
    r = { m, exp: false, hs: 38, ha: new Anim(38, 300, EXPO), al: new Anim(0, 150, LINEAR), hover: new Anim(0, 50, LINEAR), vals: [], y: 0, vis: false, hoverTo: 0 };
    r.vm = new Map();
    for (const v of m.x || []) {
      const sp = (v.mx - v.mn) || 1;
      const o = { v, on: v.v, lo: v.a, hi: v.b, axp: new Anim(v.v ? 5 : 0, 100, LINEAR), drag: null, hb: v.h || v.p ? 1 : 0, pm: v.p ? v.p[0] : null, pmv: v.pmv || null };
      o.az = Math.min(1, Math.max(0, ((v.v === undefined ? v.mn : v.v) - v.mn) / sp));
      o.az2 = Math.min(1, Math.max(0, ((v.b === undefined ? v.mn : v.b) - v.mn) / sp));
      if (v.e) o.fn = new Function("V", "G", "EQ", "EQ2", "INC", "return (" + v.e + ")");
      r.vals.push(o);
      if (!r.vm.has(v.n)) r.vm.set(v.n, o);
    }
    r.hs = 38;
    rowMap.set(m, r);
  }
  return r;
}

const NRM = (x) => String(x === undefined || x === null ? "" : x).toLowerCase().replace(/[^a-z0-9]/g, "");

function vctx(r) {
  if (r.ctx) return r.ctx;
  const g = (n) => r.vm.get(n);
  r.ctx = {
    V: (n) => { const o = g(n); return o ? o.on : 0; },
    G: (n) => { const o = g(n); return o ? String(o.on === undefined || o.on === null ? "" : o.on) : ""; },
    EQ: (a, b) => NRM(a) === NRM(b),
    EQ2: (a, b) => String(a) === String(b),
    INC: (a, b) => String(a).includes(String(b)),
  };
  return r.ctx;
}

function vhid(r, o) {
  if (o.pm) {
    const p = o.pmv ? r.vm.get(o.pmv) : null;
    if (!p || String(p.on) !== o.pm) return true;
  }
  if (!o.fn) return false;
  const c = vctx(r);
  return !!o.fn(c.V, c.G, c.EQ, c.EQ2, c.INC);
}

function vH(o) { return o.v.t === "s" ? 28 : 14; }

const DEC = (s) => (s >= 1 ? 0 : Math.max(1, Math.ceil(-Math.log10(s) - 1e-9)));
const FN = (x, s) => {
  const d = DEC(s || 1);
  const v = Number(x);
  return (Number.isFinite(v) ? v : 0).toFixed(d).replace(/\.0+$/, "").replace(/(\.\d*?)0+$/, "$1");
};

function vlay(r, y0) {
  const out = [];
  let vy = y0 + 39;
  for (const o of r.vals) {
    if (vhid(r, o)) continue;
    const h = vH(o);
    out.push({ o, y: vy, h, ind: o.hb ? 10 : 0 });
    vy += h;
  }
  return out;
}

function rowH(r) {
  let s = 0;
  for (const o of r.vals) if (!vhid(r, o)) s += vH(o);
  return Math.max(37, 38 + s - 1);
}

function listRows() {
  if (st.cat === "SEARCH") {
    const out = [];
    const q = st.query.toLowerCase();
    const parts = q.split(" ").concat([q.replace(/ /g, "")]);
    const seen = new Set();
    for (const p of parts) {
      for (const m of GLOBAL) {
        if (seen.has(m)) continue;
        for (const a of m._al) {
          if (a.includes(p)) {
            seen.add(m);
            out.push(getRow(m));
            break;
          }
        }
      }
    }
    return out;
  }
  return GLOBAL.filter((m) => m.c === st.cat).map(getRow);
}

function kind() {
  if (st.cat === "SEARCH") return "search";
  if (st.cat === "THEME") return "theme";
  if (st.cat === "LANGUAGE") return "lang";
  if (st.cat === "SCRIPT") return "script";
  return "cat";
}

let rows = [];

function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const io = ImGui.GetIO();
  io.DisplaySize = new ImVec2(w, h);
  io.DisplayFramebufferScale = new ImVec2(canvas.width / w, canvas.height / h);
  st.S = Math.min(2.6, Math.max(0.7, Math.min(w / PW, h / PH)));
  st.cx = w / 2;
  st.cy = h / 2;
}
window.addEventListener("resize", resize);

function setCat(id) {
  if (st.cat === id) return;
  st.cat = id;
  st.scroll = st.scrollT = 0;
  st.tScroll = st.tScrollT = 0;
  st.aqT = 255;
  if (id === "THEME") { st.filter = -1; themeSnap(); }
  if (id === "SEARCH") st.typed = false;
  st.edit = id === "SEARCH" ? "search" : null;
  rows = listRows();
}
function toggle() {
  st.open = !st.open;
  st.openA.ms = st.open ? 300 : 100;
  st.openA.ease = st.open ? EXPO : LINEAR;
  if (st.open) {
    st.openA.set(0.001);
    st.axT = 255;
    st.flash = performance.now() - 150;
    st.scroll = st.scrollT = 0;
    st.tScroll = st.tScrollT = 0;
    if (st.cat === "SEARCH") st.edit = "search";
  } else {
    st.edit = null;
    st.flash = 0;
  }
  rows = listRows();
}

function sidebar() {
  const a = st.axT / 255;
  R(0, 0, SB, PH, C(SECC[0], SECC[1], SECC[2], a), PR, 80);
  for (let l = 0; l <= 8; l++) {
    const d4 = l * 50;
    D.AddCircleFilled(new ImVec2(X(SB), Y(PH / 2)), L(d4 / 2), CB(THEMES[ti].c[0], 1 / 255), 48);
  }
  const f = 9 + 5;
  const ly = 24.75 - (0.6059 * 42) / 2;
  TD("Rise", f, ly + 2, 32, W_(Math.min(st.axT, 255) / 255), FT.P);
  TD("6.9.5", f + tw("Rise", 32) + 0.4, ly, 16, CB(THEMES[ti].c[0], Math.min(st.axT, 200) / 255), FT.P);
  const px = 10;
  CATS.forEach((c, i) => {
    const y = 45.5 + i * 19.5;
    const act = st.cat === c[0];
    const ca = step(catAnim[i].to(act ? 255 : 0), dtF);
    const lw = tw(c[1], 16);
    const iw = tw(c[3], 17, FT.I1);
    const pw = lw + 8 + iw + 8;
    const pa = Math.min(ca, st.axT) / 255;
    if (pa > 0.004) R(px, y - 5.5, pw, 15, CB(dk(AP(y)), pa), 5, 0);
    const ix = px + ca / 80 + 3;
    const tc = W_(Math.min(act ? 255 : 200, st.axT) / 255);
    TD(c[3], ix, y, 17, tc, FT[c[2]]);
    TD(c[1], ix + 4 + iw, y, 16, tc, FT.P);
  });
}

function shadowRect(x, y, w, h) {
  for (let f = 9; f >= 0; f -= 0.5) {
    const a = Math.max(0.5, (30 - f * 1.2) / 5.5) / 255;
    R(x - f / 2, y - f / 2, w + f, h + f, C(0, 0, 0, a), PR * 1.3, 0);
  }
}

function panelBg() {
}

function dropShadow() {
  if (st.openA.v <= 0.993) return;
  shadowRect(0, 0, PW, PH);
}

function rowDraw(r) {
  const x = 108, y = r.y, h = r.ha.v;
  const en = r.m._on;
  R(x, y, 283, h, C(0, 0, 0, 50 / 255), 6, 0);
  if (r.hover.v > 0.01) R(x, y, 283, h, C(0, 0, 0, r.hover.v / 255), 6, 0);
  if (kind() === "search") TD("(" + (CATNAME[r.m.c] || r.m.c) + ")", x + tw(r.m.n, 20) + 10, y + 10, 15, W_(64 / 255), FT.P);
  TD(r.m.n, x + 6, y + 8, 20, en ? CB(AP(y), 1) : W_(200 / 255), FT.P);
  TD(r.m.d, x + 6, y + 25, 15, W_(70 / 255), FT.P);

  if (r.al.v <= 1) return;
  for (const it of vlay(r, y)) {
    const o = it.o, t = o.v.t, vy = it.y, vx = x + 6 + it.ind;
    const a = Math.max(r.al.v - (it.ind ? 40 : 0), 0) / 255;
    if (a <= 0) continue;
    if (t === "b") {
      TD(o.v.n, vx, vy, 16, W2(a), FT.P);
      const d0 = vx + tw(o.v.n, 16) + 3;
      R(d0 + 2.5, vy, 5, 5, C(BGC[0], BGC[1], BGC[2], a), 2.5, 0);
      const s = o.axp.v;
      if (s > 0.2) R(d0 - s / 2 + 5, vy - s / 2 + 2.5, s, s, CB(THEMES[ti].c[0], a), s / 2, 0);
    } else if (t === "m") {
      const label = o.v.n + ":";
      TD(label, vx, vy, 16, W2(a), FT.P);
      TD(String(o.on), vx + tw(label, 16) + 2, vy, 16, W2(a), FT.P);
    } else if (t === "n" || t === "r") {
      const f = tw(o.v.n, 16) + 7;
      TD(o.v.n, vx, vy, 16, W2(a), FT.P);
      R(vx + f, vy + 1.5, 100, 2, C(BGC[0], BGC[1], BGC[2], a), 1, 0);
      const txt = t === "n" ? FN(o.on, o.v.s) : FN(o.lo, o.v.s) + " " + FN(o.hi, o.v.s);
      TD(txt, vx + f + 105, vy, 16, W2(a), FT.P);
      const bx = vx + f;
      if (t === "n") R(bx + o.az * 100 - 2.5, vy, 5, 5, CB(THEMES[ti].c[0], a), 2.5, 0);
      else {
        const e0 = bx + o.az * 100, e1 = bx + o.az2 * 100;
        if (o.lo !== o.hi) R(e0, vy + 1.5, e1 - e0, 2, CB(THEMES[ti].c[0], Math.min(70 / 255, a)), 1, 0);
        R(e0 - 2.5, vy, 5, 5, CB(THEMES[ti].c[0], a), 2.5, 0);
        if (o.lo !== o.hi) R(e1 - 2.5, vy, 5, 5, CB(THEMES[ti].c[0], a), 2.5, 0);
      }
    } else if (t === "s") {
      TD(o.v.n, vx, vy, 16, W2(a), FT.P);
      const txt = o.on ? String(o.on) : String(o.v.sh || "");
      TD(txt, vx, vy + 14, 16, W2(a * (o.on ? 1 : 0.2)), FT.P);
      if (st.edit && st.edit.o === o && Math.floor(performance.now() / 300) % 2 === 0) R(vx + tw(txt, 16) + 1, vy + 14, 0.5, 8, W_(a), 0, 0);
    }
  }
}

function drawRows() {
  const k = kind();
  const top = k === "search" ? 35 : 7;
  CLIP(1, 1, PW - 2, PH - 2);
  let y = top + st.scroll;
  let total = 0;
  for (const r of rows) {
    r.vis = y + r.ha.v > 0 && y < PH;
    r.y = y;
    if (r.vis) rowDraw(r);
    y += r.ha.v + 7;
    total += r.ha.v + 7;
  }
  UNCLIP();
  st.maxScroll = Math.max(0, total - (k === "search" ? PH - 37 : PH - 7));
}

function scrollbar(y0, hh) {
  if (st.maxScroll <= 0.5) return;
  const th = Math.max(12, (hh * hh) / (hh + st.maxScroll));
  const p = Math.min(1, Math.max(0, -st.scroll / st.maxScroll));
  R(PW - 4, y0 + (hh - th) * p, 1, th, W_(60 / 255), 0.5, 0);
}

function searchBox() {
  const cx = SB + (PW - SB) / 2;
  const y = 17 + st.scroll;
  const al = st.aqT / 255;
  if (st.query) {
    TD(st.query, cx - tw(st.query, 20) / 2, y, 20, W_(al), FT.P);
    if (st.edit === "search" && st.aqT > 1) TD("|", cx + tw(st.query, 20) / 2 + 1, y - 1, 18, W_(al * ((Math.sin(performance.now() / 150) + 1) / 2)), FT.P);
  } else {
    TC("Start typing to search...", cx, y, 20, W_(0.2 * al), FT.P);
  }
}

const QINT = (x) => (x >= 1 ? 1 : 1 - Math.pow(1 - x, 5));
const THA = new Map();
function thA(t) {
  let a = THA.get(t.id);
  if (!a) {
    a = { x: new Anim(0, 500, QINT), y: new Anim(0, 500, QINT), op: new Anim(255, 500, QINT) };
    THA.set(t.id, a);
  }
  return a;
}
const CHA = KCL.map(() => new Anim(1, 500, QINT));
const TWD = (PW - SB - 29) / 3;
const themeVis = () => THEMES.filter((t) => st.filter < 0 || (t.k || []).includes(KCL[st.filter].n));
const themePlace = (j) => [SB + 7 + (7 + TWD) * (j % 3), 104 + Math.floor(j / 3) * 57];

function themeSnap() {
  const vis = themeVis();
  THEMES.forEach((t) => {
    const a = thA(t);
    const j = vis.indexOf(t);
    if (j >= 0) {
      const p = themePlace(j);
      a.x.set(p[0]);
      a.y.set(p[1]);
      a.op.set(255);
    } else a.op.set(0);
  });
  CHA.forEach((d, i) => d.set(st.filter < 0 || st.filter === i ? 1 : 0));
}

function themeScreen() {
  TC("You can click on a color to filter by it. Click again to reset.", PW - 20, 20 + st.tScroll, 16, W_(128 / 255), FT.P);
  const d7 = (PW - SB - 43) / 5;
  const d6 = TWD;
  const vis = themeVis();
  THEMES.forEach((t) => {
    const a = thA(t);
    const j = vis.indexOf(t);
    if (j >= 0) {
      const p = themePlace(j);
      a.x.to(p[0]);
      a.y.to(p[1]);
    }
    a.op.to(j >= 0 ? 255 : 0);
    step(a.x, dtF);
    step(a.y, dtF);
    step(a.op, dtF);
  });
  KCL.forEach((k, i) => {
    const x = SB + 7 + (7 + d7) * (i % 5);
    const y = 44 + st.tScroll + Math.floor(i / 5) * 24;
    step(CHA[i].to(st.filter < 0 || st.filter === i ? 1 : 0), dtF);
    R(x, y, d7, 17, C(18, 21, 30), 5, 0);
    R(x + 0.5, y + 0.5, d7 - 1, 16, C(k.c[0], k.c[1], k.c[2]), 4, 0);
    const dim = 1 - CHA[i].v;
    if (dim > 0.004) R(x, y, d7, 17, C(25, 25, 25, (dim * 128) / 255), 5, 0);
  });
  THEMES.forEach((t) => {
    const a = thA(t);
    if (a.op.v <= 0.5) return;
    const al = a.op.v / 255;
    const x = a.x.v;
    const y = a.y.v + st.tScroll;
    const act = THEMES[ti] === t;
    R(x, y, d6, 50, act ? C(15, 19, 26, al) : C(18, 21, 30, al), 10, 0);
    IMGR(grad(t.c.length >= 3 ? [t.c[0], t.c[1], t.c[2]] : [t.c[0], t.c[1]], d6), x, y, d6, 30, W_(al), 9, 48);
    R(x, y + 30, d6, 10, act ? C(15, 19, 26, al) : C(18, 21, 30, al), 0, 0);
    TC(t.n, x + d6 / 2, y + 37, 16, act ? CB(THEMES[ti].c[0], al) : W_(al), FT.P);
  });
  st.tMax = Math.max(0, 57 * Math.max(0, Math.ceil(vis.length / 3) - 3));
}

function langScreen() {
  CLIP(SB, 40, PW - SB, PH - 40);
  LANGS.forEach((l, i) => {
    const y = (i + 1) * 46 + st.tScroll;
    R(SB + 8, y, 285, 38, C(0, 0, 0, 50 / 255), 6, 0);
    TD(l[1], SB + 18, y + 9, 20, i === st.lang ? CB(AP(0), 1) : W_(1), FT.P);
    TD(l[2], SB + 18, y + 24, 17, W_(100 / 255), FT.P);
    if (TEX.flag[l[0]]) IMG(TEX.flag[l[0]], SB + 18 + tw(l[1], 20) + 25, y + 5, 15, 15, 0xffffffff);
  });
  UNCLIP();
  R(SB, 0, PW - SB, 40, C(BGC[0], BGC[1], BGC[2], 1), PR, 48);
  TC("Select which language you want Rise to be in", PW - 20, 20, 16, W_(128 / 255), FT.P);
  st.tMax = 2000;
}

function scriptScreen() {
  let y = 10 + st.tScroll;
  const hx = SB + 10;
  R(hx, y, PW - SB - 20, 86, C(0, 0, 0, 100 / 255), 10, 0);
  TD("CaS", hx + 14, y + 12, 20, W_(1), FT.P);
  TD("Saved configurations", hx + 14, y + 34, 16, W_(120 / 255), FT.P);
  y += 104;
  TD("Your Configs", hx, y, 18, W_(1), FT.P);
  y += 10 + 0.6059 * 18;
  if (!CONFIGS.length) {
    TD("No saved configurations.", hx, y + 4, 15, W_(120 / 255), FT.P);
  }
  for (const cfg of CONFIGS) {
    R(hx, y, PW - SB - 20, 34, C(0, 0, 0, 50 / 255), 7, 0);
    TD(String(cfg.name || ''), hx + 10, y + 5, 16, W_(1), FT.P);
    TD(cfg.savedAt ? new Date(cfg.savedAt).toLocaleString() : 'saved config', hx + 10, y + 19, 11, W_(110 / 255), FT.P);
    y += 40;
  }
  st.tMax = Math.max(0, y - st.tScroll - 7 - PH + 14);
}

function draw() {
  D = ImGui.GetBackgroundDrawList();
  panelBg();
  S = st.S * st.openA.v;
  if (st.openA.v <= 0.002) return;
  PX = st.cx - (PW / 2) * S;
  PY = st.cy - (PH / 2) * S;
  dropShadow();
  R(0, 0, PW, PH, C(BGC[0], BGC[1], BGC[2], 254 / 255), PR, 0);

  const k = kind();
  CLIP(1, 1, PW - 2, PH - 2);
  if (k === "theme") themeScreen();
  else if (k === "lang") langScreen();
  else if (k === "script") scriptScreen();
  else {
    drawRows();
    if (k === "search") {
      searchBox();
      scrollbar(35, PH - 42);
    } else scrollbar(7, PH - 14);
  }
  if (k === "theme" || k === "lang" || k === "script") scrollbar(7, PH - 14);
  UNCLIP();

  if (st.flash) {
    const el = performance.now() - st.flash;
    if (el <= 400) {
      const inner = el < 200 ? 255 - el * (255 / 200) : (el - 200) * (255 / 200);
      const kf = (255 - Math.max(0, Math.min(255, inner))) / 255;
      R(0, 0, PW, PH, C(BGC[0], BGC[1], BGC[2], kf), PR, 0);
    }
  }

  CLIP(1, 1, PW - 2, PH - 2);
  sidebar();
  UNCLIP();
}

let dtF = 16, last = performance.now();

function frame(now) {
  const dt = Math.min(250, Math.max(0.5, now - last));
  last = now;
  dtF = dt;

  step(st.openA.to(st.open ? 1 : 0), dt);
  if (st.open && st.openA.v > 0.995) st.openA.v = 1;

  const kA = 1 - Math.pow(29 / 30, dt);
  for (const r of rows) {
    r.hs = rowH(r);
    const ms = Math.min(r.hs * 3, 450);
    r.ha.ms = ms;
    r.al.ms = r.exp ? ms / 2 : ms / 3;
    step(r.ha.to(r.exp ? r.hs : 38), dt);
    step(r.al.to(r.exp ? 255 : 0), dt);
    step(r.hover.to(r.hoverTo * (st.mouseDown ? 1.75 : 1)), dt);
    for (const v of r.vals) {
      step(v.axp.to(v.on ? 5 : 0), dt);
      const sp = (v.v.mx - v.v.mn) || 1;
      const cl = (x) => Math.min(1, Math.max(0, (Number(x) - v.v.mn) / sp));
      if (v.v.t === "r") {
        v.az += (cl(v.lo) - v.az) * kA;
        v.az2 += (cl(v.hi) - v.az2) * kA;
      } else v.az += (cl(v.on) - v.az) * kA;
    }
  }

  if (st.open) {
    st.aqT = st.scroll < -0.5 ? Math.max(0, st.aqT - dt * 4) : Math.min(255, st.aqT + dt * 4);
  }

  const kS = 1 - Math.pow(0.99, dt);
  st.scroll += (st.scrollT - st.scroll) * kS;
  st.tScroll += (st.tScrollT - st.tScroll) * kS;

  for (const r of rows) {
    for (const o of r.vals) {
      if (!o.drag) continue;
      const span = o.v.mx - o.v.mn;
      const bx = 114 + (o.hb ? 10 : 0) + tw(o.v.n, 16) + 7;
      const p = Math.min(1, Math.max(0, (st.gx - bx) / 100));
      const s = o.v.s || 1;
      let val = Math.round((o.v.mn + span * p) / s) * s;
      val = Math.min(o.v.mx, Math.max(o.v.mn, Number(val.toFixed(DEC(s)))));
      if (o.v.t === "r") {
        if (o.drag.hi) {
          o.hi = val;
          if (o.hi < o.lo) o.lo = o.hi;
        } else {
          o.lo = val;
          if (o.lo > o.hi) o.hi = o.lo;
        }
        o.on = o.lo;
      } else {
        o.on = val;
        o.v.v = val;
      }
    }
  }

  ImGuiImplWeb.BeginRender();
  gl.viewport(0, 0, canvas.width, canvas.height);
  draw();
  ImGuiImplWeb.EndRender();
  requestAnimationFrame(frame);
}

function toGui(clientX, clientY) {
  const r = canvas.getBoundingClientRect();
  const s = st.S * Math.max(0.002, st.openA.v);
  return { x: (clientX - r.left - (st.cx - (PW / 2) * s)) / s, y: (clientY - r.top - (st.cy - (PH / 2) * s)) / s };
}

function rowAt(gy) {
  let y = (kind() === "search" ? 35 : 7) + st.scroll;
  for (const r of rows) {
    if (gy >= y && gy <= y + r.ha.v) return { r, y };
    y += r.ha.v + 7;
  }
  return null;
}

canvas.addEventListener("mousemove", (e) => {
  const p = toGui(e.clientX, e.clientY);
  st.gx = p.x;
  st.gy = p.y;
  if (st.drag) {
    st.cx = e.clientX - st.drag.ox;
    st.cy = e.clientY - st.drag.oy;
    return;
  }
  const k = kind();
  const inRows = p.x >= 108 && p.x <= 391;
  const hit = (k === "search" || k === "cat") && inRows ? rowAt(p.y) : null;
  for (const r of rows) r.hoverTo = hit && hit.r === r ? 20 : 0;
});

canvas.addEventListener("mousedown", (e) => {
  st.mouseDown = true;
  if (!st.open) return;
  const p = toGui(e.clientX, e.clientY);
  st.gx = p.x;
  st.gy = p.y;
  if (p.x < 0 || p.x > PW || p.y < 0 || p.y > PH) return;
  const k = kind();

  if (p.y <= 15) {
    st.drag = { ox: e.clientX - st.cx, oy: e.clientY - st.cy };
    return;
  }

  if (p.x < SB) {
    const px = 10;
    if (e.button !== 0) return;
    CATS.forEach((c, i) => {
      const y = 45.5 + i * 19.5;
      if (p.x >= px - 11 && p.x <= px + 60 && p.y >= y - 5 && p.y <= y + 17) setCat(c[0]);
    });
    return;
  }

  if (k === "theme") {
    const d7 = (PW - SB - 43) / 5, d6 = TWD;
    if (e.button === 0) {
      KCL.forEach((kc, i) => {
        const x = SB + 7 + (7 + d7) * (i % 5), y = 44 + st.tScroll + Math.floor(i / 5) * 24;
        if (p.x >= x && p.x <= x + d7 && p.y >= y && p.y <= y + 17) st.filter = st.filter === i ? -1 : i;
      });
      THEMES.forEach((t) => {
        const a = thA(t);
        if (a.op.v <= 0.5) return;
        const x = a.x.v, y = a.y.v + st.tScroll;
        if (p.x >= x && p.x <= x + d6 && p.y >= y && p.y <= y + 50) ti = THEMES.indexOf(t);
      });
    }
    return;
  }
  if (k === "lang") {
    LANGS.forEach((l, i) => {
      const y = (i + 1) * 46 + st.tScroll;
      if (p.x >= SB + 8 && p.x <= SB + 293 && p.y >= y && p.y <= y + 38) st.lang = i;
    });
    return;
  }
  if (k === "script") {
    if (e.button === 0) {
      const hx = SB + 10;
      let y = 10 + st.tScroll + 128 + 10 + 0.6059 * 18;
      for (const cfg of CONFIGS) {
        if (p.x >= hx && p.x <= PW - 10 && p.y >= y && p.y <= y + 34) {
          parent.postMessage({ type: "rise-config-load", name: cfg.name }, "*");
          return;
        }
        y += 40;
      }
    }
    return;
  }

  if (k === "search" && p.x >= 183 && p.x <= 333 && p.y >= 17 + st.scroll && p.y <= 37 + st.scroll) {
    st.edit = "search";
    return;
  }
  st.edit = null;

  const hit = rowAt(p.y);
  if (!hit) return;
  const r = hit.r;
  if (p.y <= hit.y + 35) {
    if (e.button === 2) {
      if (r.vals.length) r.exp = !r.exp;
    } else r.m._on = !r.m._on;
    return;
  }
  if (!r.exp) return;
  for (const it of vlay(r, hit.y)) {
    const o = it.o, t = o.v.t, vy = it.y, vx = 114 + it.ind;
    if (p.y >= vy - 4 && p.y <= vy + it.h - 4) {
      if (t === "b") { o.on = !o.on; o.v.v = o.on ? 1 : 0; return; }
      if (t === "m") {
        const idx = o.v.o.indexOf(o.on);
        o.on = o.v.o[(idx + (e.button === 2 ? -1 : 1) + o.v.o.length) % o.v.o.length];
        o.v.v = o.on;
        return;
      }
      if (t === "n" || t === "r") {
        const f = tw(o.v.n, 16) + 7;
        if (p.x >= vx + f - 5 && p.x <= vx + f + 105) {
          const bx = vx + f;
          o.drag = { hi: t === "r" ? Math.abs(p.x - (bx + o.az2 * 100)) <= Math.abs(p.x - (bx + o.az * 100)) : false };
          st.edit = null;
          return;
        }
      }
      if (t === "s") { st.edit = { o }; return; }
    }
  }
  st.edit = null;
});

canvas.addEventListener("mouseup", () => {
  st.mouseDown = false;
  st.drag = null;
  for (const r of rows) for (const o of r.vals) o.drag = null;
});
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
canvas.addEventListener("wheel", (e) => {
  if (!st.open) return;
  const d = e.deltaY < 0 ? 1 : -1;
  if (kind() === "search" || kind() === "cat") st.scrollT = Math.max(-st.maxScroll, Math.min(0, st.scrollT + d * 60));
  else st.tScrollT = Math.max(-st.tMax, Math.min(0, st.tScrollT + d * 60));
}, { passive: true });

window.addEventListener("keydown", (e) => {
  if (e.code === "ShiftRight") { e.preventDefault(); return; }
  if (!st.open) return;
  const print = e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey;
  if (print && st.cat !== "SEARCH") {
    if (!"abcdefghijklmnopqrstuvwxyz1234567890 ".includes(e.key.toLowerCase())) return;
    setCat("SEARCH");
    st.typed = true;
    st.query = e.key;
    rows = listRows();
    st.scrollT = 0;
    e.preventDefault();
    return;
  }
  const tgt = st.edit;
  if (!tgt) return;
  if (e.key === "Escape") { st.edit = null; return; }
  if (e.key === "Backspace") {
    if (tgt === "search") { st.query = st.query.slice(0, -1); rows = listRows(); st.scrollT = 0; }
    else tgt.o.on = String(tgt.o.on || "").slice(0, -1);
    e.preventDefault();
    return;
  }
  if (print) {
    if (tgt === "search") {
      if (!st.typed) { st.query = ""; st.typed = true; }
      st.query += e.key;
      rows = listRows();
      st.scrollT = 0;
    } else tgt.o.on = String(tgt.o.on || "") + e.key;
    e.preventDefault();
  }
});

resize();
rows = listRows();
themeSnap();
requestAnimationFrame(frame);
window.__rise = { st, get rows() { return rows; }, setCat, toggle, refresh: () => (rows = listRows()) };

function riseState() {
  return {
    modules: MODS.map((m) => ({
      n: m.n,
      on: m._on ? 1 : 0,
      x: (m.x || []).map((v, i) => ({ f: v.f ?? String(i), v: v.v }))
    })),
    theme: ti
  };
}

window.__riseBridge = {
  setOpen(value) {
    value = Boolean(value);
    if (st.open === value) return;
    st.open = value;
    st.openA.ms = value ? 300 : 100;
    st.openA.ease = value ? EXPO : LINEAR;

    if (value) {
      st.openA.set(0.001);
      last = performance.now();
      st.axT = 255;
      st.flash = performance.now() - 150;
      st.scroll = st.scrollT = 0;
      st.tScroll = st.tScrollT = 0;
      if (st.cat === "SEARCH") st.edit = "search";
    } else {
      st.edit = null;
      st.flash = 0;
    }

    rows = listRows();
  },
  setTheme(index) {
    if (Number.isInteger(index) && index >= 0 && index < THEMES.length) {
      ti = index;
      themeSnap();
    }
  },
  setConfigs(list) {
    CONFIGS = Array.isArray(list) ? list : [];
  },
  getState() {
    return riseState();
  }
};


window.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || typeof data !== "object") return;
  if (data.type === "rise-open") window.__riseBridge.setOpen(data.value);
  if (data.type === "rise-theme") window.__riseBridge.setTheme(data.index);
  if (data.type === "rise-configs") window.__riseBridge.setConfigs(data.configs);
});

let lastRiseState = "";
setInterval(() => {
  const state = riseState();
  const key = JSON.stringify(state);
  if (key === lastRiseState) return;
  lastRiseState = key;
  try {
    parent.postMessage({ type: "rise-state", ...state }, "*");
  } catch {

  }
}, 150);
