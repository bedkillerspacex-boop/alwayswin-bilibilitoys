import { ImGui, ImGuiImplWeb, ImVec2, ImVec4 } from "../vendor/imgui.js";
import { createInterface } from "./interface.js";

const canvas = document.getElementById("rise-direct-canvas") || document.getElementById("c");
const RISE_BASE = globalThis.__RISE_BASE__ || "";
const dpr = Math.min(2, window.devicePixelRatio || 1);
const mcv = document.createElement("canvas");
const mc = mcv.getContext("2d");
canvas.width = Math.max(1, Math.round((document.documentElement.clientWidth || window.innerWidth || 1) * dpr));
canvas.height = Math.max(1, Math.round((document.documentElement.clientHeight || window.innerHeight || 1) * dpr));

await ImGuiImplWeb.Init({ canvas, backend: "webgl2" });
const gl = canvas.getContext("webgl2");

const js = async (u) => (await fetch(u)).json();
const MODS = globalThis.__RISE_MODULES__ || [];
const [THEMES, KC, FLAGS] = await Promise.all([
  js(RISE_BASE + "data/themes695.json"), js(RISE_BASE + "data/keycolors.json"), js(RISE_BASE + "data/flags.json"),
]);

for (const [file, fam] of [["psr.ttf", "Product400"], ["psm.ttf", "Product500"], ["psb.ttf", "Product700"], ["ic1.ttf", "Icon1"], ["ic3.ttf", "Icon3"]]) {
  const buf = await (await fetch(RISE_BASE + "fonts/" + file)).arrayBuffer();
  const ff = new FontFace(fam, buf);
  await ff.load();
  document.fonts.add(ff);
}
const FT = { P: "Product400", M: "Product500", B: "Product700", I1: "Icon1", I3: "Icon3" };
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
  imgTex.last = img;
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  cv.getContext("2d").drawImage(img, 0, 0, w, h);
  return tex(cv, w <= 32);
}

const TEX = {};
TEX.wurst = await imgTex(RISE_BASE + "assets/wurst.png", 758, 192);
TEX.flag = {};
for (const k in FLAGS) TEX.flag[k] = await imgTex("data:image/png;base64," + FLAGS[k], 30, 30);



const BLANK = (() => {
  const cv = document.createElement("canvas");
  cv.width = 1;
  cv.height = 1;
  return tex(cv, false);
})();

let frostRects = null;
let frostRadius = 0;
let XYZ = null;
let SEED = null;
let SCREEN = false;
let SCREEN_AT = 0;
let SCREEN_SEEN = false;


function applyGameScreen(value) {
  SCREEN = Boolean(value);
  SCREEN_AT = performance.now();
  SCREEN_SEEN = true;
}

function inGameScreen() {
  
  if (!SCREEN_SEEN) return true;
  if (!SCREEN) return false;
  
  return performance.now() - SCREEN_AT < 400;
}

function collectFrost(x, y, w, h, radius) {
  if (!frostRects) frostRects = [];
  frostRects.push({ x, y, w, h });
  frostRadius = radius;
}

function flushFrost() {
  const rects = frostRects || [];

  if (typeof globalThis.__riseFrostLayer === "function") {
    try {
      globalThis.__riseFrostLayer(rects, frostRadius);
    } catch {

    }
  }

  frostRects = null;
}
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
const HRC = new Map();
function haloRectTex(w, h, sig, rad) {
  const m = Math.max(2, Math.ceil(sig * 3));
  const ww = Math.max(1, Math.round(w)), hh = Math.max(1, Math.round(h));
  const key = ww + "|" + hh + "|" + Math.round(sig) + "|" + Math.round(rad);
  const hit = HRC.get(key);
  if (hit) return hit;
  const cv = document.createElement("canvas");
  cv.width = ww + 2 * m;
  cv.height = hh + 2 * m;
  const cx = cv.getContext("2d");
  cx.filter = "blur(" + Math.max(0.5, Math.round(sig)) + "px)";
  cx.fillStyle = "#fff";
  const rr = Math.min(Math.round(rad), hh / 2);
  if (rr > 0 && cx.roundRect) {
    cx.beginPath();
    cx.roundRect(m, m, ww, hh, rr);
    cx.fill();
  } else cx.fillRect(m, m, ww, hh);
  const e = { t: tex(cv, false), m };
  if (HRC.size > 80) HRC.clear();
  HRC.set(key, e);
  return e;
}
const LHC = new Map();
function listHalo(rects, sig) {
  if (!rects || !rects.length) return;
  const m = Math.max(2, Math.ceil(sig * 3));
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rects) {
    x0 = Math.min(x0, X(r.x));
    y0 = Math.min(y0, Y(r.y));
    x1 = Math.max(x1, X(r.x + r.w));
    y1 = Math.max(y1, Y(r.y + r.h));
  }
  const bw = Math.max(1, Math.round(x1 - x0));
  const bh = Math.max(1, Math.round(y1 - y0));
  const key = bw + "|" + bh + "|" + m;
  let e = LHC.get(key);
  if (!e) {
    const ca = document.createElement("canvas");
    ca.width = bw;
    ca.height = bh;
    const cb = document.createElement("canvas");
    cb.width = bw + 2 * m;
    cb.height = bh + 2 * m;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    e = { ca, xa: ca.getContext("2d"), cb, xb: cb.getContext("2d"), m, t, id: ImGuiImplWeb.RegisterTexture(t), sg: "" };
    if (LHC.size > 8) LHC.clear();
    LHC.set(key, e);
  }
  const sg2 = rects
    .map((r) => [Math.round(X(r.x) - x0), Math.round(Y(r.y) - y0), Math.round(X(r.x + r.w) - X(r.x)), Math.round(Y(r.y + r.h) - Y(r.y)), Math.round(r.c[0]), Math.round(r.c[1]), Math.round(r.c[2]), Math.round((r.a === undefined ? 1 : r.a) * 255)].join(";"))
    .join("|");
  if (e.sg !== sg2) {
    e.sg = sg2;
    const xa = e.xa;
    const xb = e.xb;
    xa.clearRect(0, 0, bw, bh);
    for (const r of rects) {
      xa.fillStyle = "rgba(" + r.c[0] + "," + r.c[1] + "," + r.c[2] + "," + (r.a === undefined ? 1 : r.a) + ")";
      xa.fillRect(Math.round(X(r.x) - x0), Math.round(Y(r.y) - y0), Math.round(X(r.x + r.w) - X(r.x)), Math.round(Y(r.y + r.h) - Y(r.y)));
    }
    xb.clearRect(0, 0, cbw(e), cbh(e));
    xb.filter = "blur(" + sig.toFixed(2) + "px)";
    xb.drawImage(e.ca, m, m);
    xb.filter = "none";
    xa.clearRect(0, 0, bw, bh);
    xa.fillStyle = "#000";
    for (const r of rects) xa.fillRect(Math.round(X(r.x) - x0), Math.round(Y(r.y) - y0), Math.round(X(r.x + r.w) - X(r.x)), Math.round(Y(r.y + r.h) - Y(r.y)));
    xb.globalCompositeOperation = "destination-out";
    xb.drawImage(e.ca, m, m);
    xb.globalCompositeOperation = "source-over";
    gl.bindTexture(gl.TEXTURE_2D, e.t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, e.cb);
    e.x0 = x0;
    e.y0 = y0;
  }
  D.AddImage(e.id, new ImVec2(x0 - m, y0 - m), new ImVec2(x0 + bw + m, y0 + bh + m), new ImVec2(0, 0), new ImVec2(1, 1), 0xffffffff);
}
const cbw = (e) => e.cb.width;
const cbh = (e) => e.cb.height;
function TDR(x, y, w, h, sig, rad, color) {
  const wc = L(w), hc = L(h);
  if (wc <= 0 || hc <= 0) return;
  const e = haloRectTex(wc, hc, sig, L(rad));
  D.AddImage(e.t, new ImVec2(X(x) - e.m, Y(y) - e.m), new ImVec2(X(x) + wc + e.m, Y(y) + hc + e.m), new ImVec2(0, 0), new ImVec2(1, 1), color);
}
const IMGPX = (t, x, y, w, h, u0, v0, u1, v1, c = 0xffffffff) => D.AddImage(t, new ImVec2(x, y), new ImVec2(x + w, y + h), new ImVec2(u0, v0), new ImVec2(u1, v1), c);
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
  const e = { t: tex(cx.getImageData(0, 0, w, h), false), w, h, pad, asc, cv };
  if (tcache.size > 600) {
    const it = tcache.keys();
    for (let i = 0; i < 200; i++) tcache.delete(it.next().value);
  }
  tcache.set(key, e);
  return e;
}

const hcache = new Map();
function glyphsHalo(text, font, fpx, bpx) {
  const key = font + "|" + Math.round(fpx) + "|" + Math.round(bpx) + "|" + text;
  const hit = hcache.get(key);
  if (hit) return hit;
  const b = glyphs(text, font, fpx);
  const m = Math.max(2, Math.ceil(bpx * 2));
  const cv = document.createElement("canvas");
  cv.width = b.w + m * 2;
  cv.height = b.h + m * 2;
  const cx = cv.getContext("2d");
  cx.filter = "blur(" + Math.max(0.5, bpx) + "px)";
  cx.drawImage(b.cv, m, m);
  const e = { t: tex(cv, false), w: cv.width, h: cv.height, pad: b.pad + m, asc: b.asc + m };
  if (hcache.size > 400) hcache.clear();
  hcache.set(key, e);
  return e;
}

function TD2(e, x, y, size, color) {
  const k = S / st.S;
  const by = Y(y) + L(0.4195 * size - 2);
  const w = (e.w / dpr) * k;
  const h = (e.h / dpr) * k;
  const px = Math.round((X(x) - (e.pad / dpr) * k) * dpr) / dpr;
  const py = Math.round((by - (e.asc / dpr) * k) * dpr) / dpr;
  D.AddImage(e.t, new ImVec2(px, py), new ImVec2(px + w, py + h), new ImVec2(0, 0), new ImVec2(1, 1), color);
}
function TD(text, x, y, size, color, font = FT.P) {
  if (text === "" || text === null || text === undefined) return;
  TD2(glyphs(String(text), font, size * 0.5 * st.S * dpr), x, y, size, color);
}
function TDH(text, x, y, size, color, font, bpx) {
  if (text === "" || text === null || text === undefined) return;
  TD2(glyphsHalo(String(text), font, size * 0.5 * st.S * dpr, bpx), x, y, size, color);
}
function TC(text, xc, y, size, color, font = FT.P) {
  TD(text, xc - tw(String(text), size, font) / 2, y, size, color, font);
}

const GP = (2 * Math.PI) / 3;
const G2 = GP * 2;
const SM = (x) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};
const GS = new Map();
function gstrip(cols, dir) {
  const key = (cols.length >= 3 ? 3 : 2) + cols.map((c) => c.join(",")).join("|") + (dir ? "v" : "h");
  const hit = GS.get(key);
  if (hit) return hit;
  const N = 1024;
  const cv = document.createElement("canvas");
  cv.width = dir ? 1 : N;
  cv.height = dir ? N : 1;
  const cx = cv.getContext("2d");
  const im = cx.createImageData(cv.width, cv.height);
  const d = im.data;
  for (let i = 0; i < N; i++) {
    const sv = (i / (N - 1)) * G2;
    const w1 = 0.5 + 0.5 * Math.sin(3 * sv);
    let c;
    if (cols.length >= 3) {
      const a = mixc(cols[0], cols[1], w1);
      const b = mixc(cols[1], cols[2], w1);
      const k = SM(Math.sin(3 * sv));
      c = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
    } else c = mixc(cols[0], cols[1], w1);
    d[i * 4] = c[0];
    d[i * 4 + 1] = c[1];
    d[i * 4 + 2] = c[2];
    d[i * 4 + 3] = 255;
  }
  cx.putImageData(im, 0, 0);
  const e = { t: tex(cv, false), cv, dir, N };
  GS.set(key, e);
  return e;
}
const gwin = () => {
  const s0 = (performance.now() / 1000) % GP;
  return [s0 / G2, (s0 + 1) / G2];
};
function gradAnim(cols, x, y, w, h, r, f, a, dir = 0) {
  const e = gstrip(cols, dir);
  const [u0, u1] = gwin();
  const p0 = dir ? new ImVec2(0, u0) : new ImVec2(u0, 0);
  const p1 = dir ? new ImVec2(1, u1) : new ImVec2(u1, 1);
  D.AddImageRounded(e.t, new ImVec2(X(x), Y(y)), new ImVec2(X(x + w), Y(y + h)), p0, p1, CB([255, 255, 255], a), L(r), f);
}
const mixAt = (cols, sv) => {
  const w1 = 0.5 + 0.5 * Math.sin(3 * sv);
  if (cols.length >= 3) {
    const a = mixc(cols[0], cols[1], w1);
    const b = mixc(cols[1], cols[2], w1);
    const k = SM(Math.sin(3 * sv));
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  }
  return mixc(cols[0], cols[1], w1);
};
const RBT = { cv: null, cx: null, t: null, id: 0 };
function rbCol(i) {
  return HSB((Math.ceil((performance.now() + i * 500) / 10) % 360) / 360, 0.6, 1);
}
function gradRb(x, y, w, h, r, f, a) {
  if (!RBT.cv) {
    RBT.cv = document.createElement("canvas");
    RBT.cv.width = 128;
    RBT.cv.height = 1;
    RBT.cx = RBT.cv.getContext("2d");
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    RBT.t = t;
    RBT.id = ImGuiImplWeb.RegisterTexture(t);
  }
  const cols = [rbCol(0), rbCol(1), rbCol(2)];
  const s0 = (performance.now() / 1000) % GP;
  const im = RBT.cx.createImageData(128, 1);
  for (let i = 0; i < 128; i++) {
    const c = mixAt(cols, s0 + i / 127);
    im.data[i * 4] = c[0];
    im.data[i * 4 + 1] = c[1];
    im.data[i * 4 + 2] = c[2];
    im.data[i * 4 + 3] = 255;
  }
  RBT.cx.putImageData(im, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, RBT.t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, RBT.cv);
  IMGR(RBT.id, x, y, w, h, CB([255, 255, 255], a), r, f);
}
const GLC = new Map();
function gradHalo(cols, x, y, w, h, r, f, a, dir = 0) {
  const sw = Math.max(2, Math.round(w * S));
  const sh = Math.max(2, Math.round(h * S));
  const sg = 0.5 * 14 * 2 * (canvas.clientWidth / 1920);
  const m = Math.max(2, Math.ceil(sg * 3));
  const key = sw + "|" + sh + "|" + Math.round(r * S) + "|" + f;
  let e = GLC.get(key);
  if (!e) {
    const ca = document.createElement("canvas");
    ca.width = sw;
    ca.height = sh;
    const cb = document.createElement("canvas");
    cb.width = sw + 2 * m;
    cb.height = sh + 2 * m;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    e = { ca, xa: ca.getContext("2d"), cb, xb: cb.getContext("2d"), m, t, id: ImGuiImplWeb.RegisterTexture(t), sg };
    GLC.set(key, e);
  }
  const xa = e.xa;
  xa.clearRect(0, 0, sw, sh);
  const [sA] = gwin();
  xa.save();
  const rr = Math.round(r * S);
  const rad = [f & 16 ? rr : 0, f & 32 ? rr : 0, f & 128 ? rr : 0, f & 64 ? rr : 0];
  if (rr > 0) {
    xa.beginPath();
    xa.roundRect(0, 0, sw, sh, rad);
    xa.clip();
  }
  if (!e.pt) {
    e.pt = document.createElement("canvas");
    e.pt.width = 128;
    e.pt.height = 1;
    e.px = e.pt.getContext("2d");
  }
  const im = e.px.createImageData(128, 1);
  for (let i = 0; i < 128; i++) {
    const c = mixAt(cols, sA + i / 127);
    im.data[i * 4] = c[0];
    im.data[i * 4 + 1] = c[1];
    im.data[i * 4 + 2] = c[2];
    im.data[i * 4 + 3] = 255;
  }
  e.px.putImageData(im, 0, 0);
  if (dir) xa.drawImage(e.pt, 0, 0, 128, 1, 0, sw / 2 - 1, sw, 2);
  else xa.drawImage(e.pt, 0, 0, 128, 1, 0, 0, sw, sh);
  xa.restore();
  const xb = e.xb;
  xb.clearRect(0, 0, e.cb.width, e.cb.height);
  xb.filter = "blur(" + e.sg.toFixed(2) + "px)";
  xb.drawImage(e.ca, m, m);
  xb.filter = "none";
  gl.bindTexture(gl.TEXTURE_2D, e.t);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, e.cb);
  const wc = L(w), hc = L(h);
  D.AddImage(e.id, new ImVec2(X(x) - e.m, Y(y) - e.m), new ImVec2(X(x) + wc + e.m, Y(y) + hc + e.m), new ImVec2(0, 0), new ImVec2(1, 1), CB([255, 255, 255], a));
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
if (Number.isInteger(globalThis.__RISE_THEME__) && globalThis.__RISE_THEME__ >= 0 && globalThis.__RISE_THEME__ < THEMES.length) ti = globalThis.__RISE_THEME__;
const HSB = (h, sat, v) => {
  const i = Math.floor(h * 6);
  const f = h * 6 - i;
  const p = v * (1 - sat), q = v * (1 - f * sat), t = v * (1 - (1 - f) * sat);
  const r = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i % 6];
  return [r[0] * 255, r[1] * 255, r[2] * 255];
};
function accent(yLocal) {
  const th = THEMES[ti];
  if (th.rb) return HSB((Math.ceil((performance.now() + (yLocal || 0) * 10) / 10) % 360) / 360, 0.6, 1);
  const c = th.c;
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
  ["fr_FR", "French (France)", "Français (France)"],
  ["es_ES", "Spanish (Spain)", "Español (España)"],
  ["sv_SE", "Swedish (Sweden)", "Svenska (Sverige)"],
  ["pl_PL", "Polish (Poland)", "Polski (Polska)"],
  ["ru_RU", "Russian (Russia)", "Русский (Россия)"],
  ["zh_ZH", "Chinese (China)", "简体中文"],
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
  tScroll: 0, tScrollT: 0, tMax: 0, wl: 0,
  drag: null, mouseDown: false, hover: true, flash: 0,
  lang: 0, filter: -1, edit: "search", typed: false, bindMod: null,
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
      const o = { v, on: v.v, lo: v.a, hi: v.b, dv: v.v, dlo: v.a, dhi: v.b, azA: 0, azA2: 0, tl: 0, axp: new Anim(v.v ? 5 : 0, 100, LINEAR), drag: null, hb: v.h || v.p ? 1 : 0, pm: v.p ? v.p[0] : null, pmv: v.pmv || null };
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


const DPL = (x) => String(x).replace(/\.0/g, "");
const tbOff = (raw, cur, wpx) => {
  if (tw(raw, 16) <= wpx) return 0;
  let i = cur;
  while (i > 0 && tw(raw.slice(i - 1, cur), 16) < wpx) i--;
  return i;
};
const tbView = (raw, cur, wpx, ph) => {
  const empty = raw.trim() === "";
  const src = empty ? ph : raw;
  let off = 0, s1 = src;
  if (!empty) {
    off = tbOff(src, cur, wpx);
    s1 = src.slice(off);
    while (tw(s1, 16) > wpx && s1.length) s1 = s1.slice(0, -1);
  }
  return { empty, s1, cf: empty ? 0 : tw(src.slice(off, Math.min(cur, src.length)), 16) };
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


let RECT = null;

function applyGameRect(x, y, w, h) {
  const nx = Number(x);
  const ny = Number(y);
  const nw = Number(w);
  const nh = Number(h);

  if (![nx, ny, nw, nh].every(Number.isFinite) || nw < 2 || nh < 2) return;

  const prev = RECT;
  RECT = { x: nx, y: ny, w: nw, h: nh };
  st.S = Math.min(2.6, Math.max(0.7, Math.min(nw / 452, nh / 360)));

  if (!prev) {
    st.cx = nx + nw / 2;
    st.cy = ny + nh / 2;
  } else {
    st.cx += (nx + nw / 2) - (prev.x + prev.w / 2);
    st.cy += (ny + nh / 2) - (prev.y + prev.h / 2);
  }
}

const hudW = () => (RECT ? RECT.w : canvas.clientWidth);
const hudH = () => (RECT ? RECT.h : canvas.clientHeight);
const hudOX = () => (RECT ? RECT.x : 0);
const hudOY = () => (RECT ? RECT.y : 0);

function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const io = ImGui.GetIO();
  io.DisplaySize = new ImVec2(w, h);
  io.DisplayFramebufferScale = new ImVec2(canvas.width / w, canvas.height / h);

  if (RECT) st.S = Math.min(2.6, Math.max(0.7, Math.min(RECT.w / 452, RECT.h / 360)));
  else st.S = Math.min(2.6, Math.max(0.7, Math.min(w / 452, h / 360)));

  if (!st.cx) {
    st.cx = (RECT ? RECT.x + RECT.w / 2 : w / 2);
    st.cy = (RECT ? RECT.y + RECT.h / 2 : h / 2);
  }
}
window.addEventListener("resize", resize);

function setCat(id) {
  if (st.cat === id) return;
  st.prev = { cat: st.cat, rows: rows.slice(), scroll: st.scroll, tScroll: st.tScroll };
  st.flash = performance.now();
  st.cat = id;
  st.scroll = st.scrollT = 0;
  st.tScroll = st.tScrollT = 0;
  for (const sc of st.secs || []) sc.t = sc.v = 0;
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
    if (pa > 0.004) {
      TDR(px, y - 5, pw, 14, 0.5 * 14 * 2 * (canvas.clientWidth / 1920) / S, 5, CB(dk(AP(y)), pa));
      R(px, y - 5.5, pw, 15, CB(dk(AP(y)), pa), 5, 0);
    }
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
  const bindText = st.bindMod === r.m
    ? "[...]"
    : (r.m._key ? "[" + (window.SolsticeKeys?.keyLabel?.(r.m._key) || String(r.m._key)) + "]" : "");
  if (bindText) {
    const bw = tw(bindText, 14);
    TD(bindText, x + 283 - 8 - bw, y + 10, 14, st.bindMod === r.m ? CB(AP(y), 1) : W_(130 / 255), FT.P);
  }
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
      const ed = st.edit && st.edit.o === o && st.edit.buf !== undefined ? st.edit : null;
      const raw = ed ? ed.buf : t === "n" ? FN(o.on, o.v.s) : FN(o.lo, o.v.s) + " " + FN(o.hi, o.v.s);
      const ph = t === "n" ? DPL(o.dv) : DPL(o.dlo) + " " + DPL(o.dhi);
      const bx2 = vx + f + 105;
      const vb = tbView(raw, ed ? (ed.i ?? raw.length) : raw.length, 20, ph);
      TD(vb.s1, bx2, vy, 16, W_(a * (vb.empty ? 0.3 : 1)), FT.P);
      if (ed) R(bx2 + vb.cf - 1, vy - 1, 0.6, 9, W_(a * (Math.sin(performance.now() / 150) + 1) / 2), 0, 0);
      const bx = vx + f;
      const nw = performance.now(), dtm = Math.min(60, nw - (o.tl || nw)), ka = Math.pow(29 / 30, dtm + 1);
      o.tl = nw;
      o.azA = o.az + (o.azA - o.az) * ka;
      o.azA2 = o.az2 + (o.azA2 - o.az2) * ka;
      if (t === "n") R(bx + o.azA * 100 - 2.5, vy, 5, 5, CB(THEMES[ti].c[0], a), 2.5, 0);
      else {
        const e0 = bx + o.azA * 100, e1 = bx + o.azA2 * 100;
        if (o.lo !== o.hi) R(e0, vy + 1.5, e1 - e0, 2, CB(THEMES[ti].c[0], Math.min(70 / 255, a)), 1, 0);
        R(e0 - 2.5, vy, 5, 5, CB(THEMES[ti].c[0], a), 2.5, 0);
        if (o.lo !== o.hi) R(e1 - 2.5, vy, 5, 5, CB(THEMES[ti].c[0], a), 2.5, 0);
      }
    } else if (t === "s") {
      TD(o.v.n, vx, vy, 16, W2(a), FT.P);
      const ed2 = st.edit && st.edit.o === o && st.edit.buf !== undefined ? st.edit : null;
      const raw = ed2 ? ed2.buf : o.on ? String(o.on) : "";
      const empty = raw === "";
      const txt = empty ? String(o.v.sh || "") : raw;
      TD(txt, vx, vy + 14, 16, W_(a * (empty ? (ed2 ? 0.3 : 0.2) : 1)), FT.P);
      if (ed2) R(vx + tw(txt.slice(0, ed2.i ?? txt.length), 16) + 1, vy + 13, 0.6, 9, W_(a * (Math.sin(performance.now() / 150) + 1) / 2), 0, 0);
    }
  }
}

function screen(k) {
  if (k === "theme") themeScreen();
  else if (k === "lang") langScreen();
  else if (k === "script") scriptScreen();
  else {
    drawRows();
    if (k === "search") {
      searchBox();
      scrollbar(35, PH - 42, st.scroll, st.maxScroll);
    } else scrollbar(7, PH - 14, st.scroll, st.maxScroll);
  }
  if (k === "theme" || k === "script") scrollbar(7, PH - 14, st.tScroll, st.tMax);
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

function scrollbar(y0, hh, sc, mx) {
  if (mx <= 0.5) return;
  const th = Math.max(12, (hh * hh) / (hh + mx));
  const p = Math.min(1, Math.max(0, -sc / mx));
  R(PW - 4, y0 + (hh - th) * p, 1, th, W_(60 / 255), 0.5, 0);
}

function searchBox() {
  const cx = SB + (PW - SB) / 2;
  const y = 17 + st.scroll;
  const al = st.aqT / 255;
  const fo = st.edit === "search";
  const ca = (eca) => W_(al * ((Math.sin(performance.now() / 150) + 1) / 2) * eca);
  if (!st.query) TC("Start typing to search...", cx, y, 20, W_(al * (fo ? 0.3 : 0.2)), FT.P);
  else TD(st.query, cx - tw(st.query, 20) / 2, y, 20, W_(al), FT.P);
  if (fo) TD("|", st.query ? cx + tw(st.query, 20) / 2 - 1 : cx - tw("Start typing to search...", 20) / 2 - 1, y - 1, 18, ca(1), FT.P);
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
const BA = KCL.map(() => new Anim(0, 500, QINT));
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

const SLA = new Anim(0, 500, QINT);
function themeScreen() {
  if (st.selT === undefined) st.selT = ti;
  if (st.selT !== ti) {
    st.selT = ti;
    SLA.set(0);
  }
  SLA.to(1, 500, QINT);
  step(SLA, dtF);
  TD("You can click on a color to filter by it. Click again to reset.", PW - 20 - tw("You can click on a color to filter by it. Click again to reset.", 16), 20 + st.tScroll, 16, W_(128 / 255), FT.P);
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
    step(BA[i].to(st.filter === i ? 1 : 0), dtF);
    if (BA[i].v > 0.004) {
      const sgm = 0.5 * 14 * 2 * (canvas.clientWidth / 1920) / S;
      TDR(x, y, d7, 17, sgm, 5, C(18, 21, 30, BA[i].v));
      TDR(x + 0.5, y + 0.5, d7 - 1, 16, sgm, 4, C(k.c[0], k.c[1], k.c[2], BA[i].v));
    }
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
    const gl = Math.min(act ? SLA.v : 0, al);
    const cols = t.rb ? [rbCol(0), rbCol(1), rbCol(2)] : t.c.length >= 3 ? [t.c[0], t.c[1], t.c[2]] : [t.c[0], t.c[1]];
    if (gl > 0.004) gradHalo(cols, x, y, d6, 30, 10, 48, gl);
    R(x, y, d6, 50, act ? C(15, 19, 26, al) : C(18, 21, 30, al), 10, 0);
    if (t.rb) gradRb(x, y, d6, 30, 9, 48, al);
    else gradAnim(cols, x, y, d6, 30, 9, 48, al);
    R(x, y + 30, d6, 10, act ? C(15, 19, 26, al) : C(18, 21, 30, al), 0, 0);
    TC(t.n, x + d6 / 2, y + 37, 16, act ? CB(cols[0], al) : W_(al), FT.P);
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
  TD("Select which language you want Rise to be in", PW - 20 - tw("Select which language you want Rise to be in", 16), 20, 16, W_(128 / 255), FT.P);
  st.tMax = 2000;
}

const CONFIG_KEY = "rise.configs";
const CONFIG_UI = { at: 0, list: [] };

function readConfigList() {
  const now = performance.now();

  if (now - CONFIG_UI.at < 400) return CONFIG_UI.list;

  CONFIG_UI.at = now;

  let list = [];

  try {
    const raw = JSON.parse(localStorage.getItem(CONFIG_KEY) || "{}");

    if (raw && typeof raw === "object") {
      list = Object.keys(raw)
        .map((name) => ({ name, at: Number(raw[name] && raw[name].savedAt) || 0 }))
        .sort((a, b) => String(a.name).localeCompare(String(b.name)));
    }
  } catch {
    list = [];
  }

  CONFIG_UI.list = list;
  return list;
}


function fitText(text, size, maxW) {
  let s = String(text);

  if (tw(s, size) <= maxW) return s;

  while (s.length > 1 && tw(s + "...", size) > maxW) s = s.slice(0, -1);

  return s + "...";
}

function capitalise(text) {
  const s = String(text || "");
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

function scriptScreen() {
  const cfgs = readConfigList();
  const sections = [
    { title: "Featured Configs", labels: [["Loading", ""], ["Loading", ""], ["Loading", ""]], cfg: false },
    { title: "Your Configs", labels: cfgs.map((c) => [fitText(capitalise(c.name), 20, 66.45), "Click to load"]), cfg: true }
  ];
  const secs = (st.secs = st.secs || []);
  const cw = 86.45, stp = 96.45;
  let y = 10 + st.tScroll;
  const hx = SB + 10;
  CLIP(1, 1, PW - 2, PH - 2);
  R(hx, y, PW - SB - 20, 110, C(0, 0, 0, 100 / 255), 10, 0);
  y += 110 + 20;
  st.secRects = [];
  st.cfgRects = [];
  for (let si = 0; si < sections.length; si++) {
    const s = sections[si];
    const count = s.labels.length;
    if (!secs[si]) secs[si] = { t: 0, v: 0, max: 0, wl: 0 };
    const sc = secs[si];
    sc.max = Math.max(0, count * stp - (PW - SB - 10));
    sc.t = Math.min(0, Math.max(-sc.max, sc.t));
    TD(s.title, hx, y, 18, W_(1), FT.P);
    TD(String(count), hx + tw(s.title, 18) + 5, y, 18, CB(THEMES[ti].c[0], 1), FT.P);
    const cy = y + 10 + 0.6059 * 18;
    const h20 = 0.6059 * 20;
    st.secRects.push({ i: si, y, h: cw + 30 });
    if (count === 0) {
      TD("No saved configs", hx, cy + 8, 16, W_(90 / 255), FT.P);
    }
    for (let i = 0; i < count; i++) {
      const cx = hx + i * stp + sc.v;
      if (cx + cw < hx - 10 || cx > hx + 306) continue;
      const label = s.labels[i] || ["", ""];
      R(cx, cy, cw, cw, C(0, 0, 0, 50 / 255), 8, 0);
      const hov = st.gx >= cx && st.gx <= cx + cw && st.gy >= cy && st.gy <= cy + cw;
      if (hov) R(cx, cy, cw, cw, C(0, 0, 0, 75 / 255), 8, 0);
      const ty = cy + 43.225 + 1 - 2.5 - h20 / 2;
      TC(label[0], cx + 43.2, ty, 20, W_(220 / 255), FT.P);
      TC(label[1], cx + 43.2, ty + h20 + 5, 16, W_(130 / 255), FT.P);
      if (s.cfg && cfgs[i]) {
        st.cfgRects.push({ name: cfgs[i].name, x: cx, y: cy, w: cw, h: cw });
      }
    }
    y += 20 + cw + 10 + 0.6059 * 18;
  }
  TD("Your Scripts", hx, y, 18, W_(1), FT.P);
  y += 10 + 0.6059 * 18;
  UNCLIP();
  st.tMax = Math.max(0, y - st.tScroll - 7 - PH + 14);
}

function draw() {
  D = ImGui.GetBackgroundDrawList();

  
  try {
    hud.draw();
  } catch (error) {
    if (!draw.hudError) {
      draw.hudError = true;
      console.error("[Rise] hud", error);
    }
  }

  flushFrost();
  S = st.S * st.openA.v;
  if (st.openA.v <= 0.002) return;
  PX = st.cx - (PW / 2) * S;
  PY = st.cy - (PH / 2) * S;
  dropShadow();
  R(0, 0, PW, PH, C(BGC[0], BGC[1], BGC[2], 254 / 255), PR, 0);

  const k = kind();
  const hold = st.flash && performance.now() - st.flash < 200 && st.prev ? st.prev : null;
  CLIP(1, 1, PW - 2, PH - 2);
  if (hold) {
    const sv = { cat: st.cat, rows, sc: st.scroll, ts: st.tScroll };
    st.cat = hold.cat;
    rows = hold.rows;
    st.scroll = hold.scroll;
    st.tScroll = hold.tScroll;
    screen(kind());
    st.cat = sv.cat;
    rows = sv.rows;
    st.scroll = sv.sc;
    st.tScroll = sv.ts;
  } else screen(k);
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



let lastPanelAttr = null;
let lastGameAttr = null;

function syncHostState() {
  const root = document.documentElement;

  if (!root) return;

  const panel = root.getAttribute("data-rise-panel");

  if ((panel === "0" || panel === "1") && panel !== lastPanelAttr) {
    lastPanelAttr = panel;
    window.__riseBridge.setOpen(panel === "1");
  }

  const game = root.getAttribute("data-rise-ingame");

  if ((game === "0" || game === "1") && game !== lastGameAttr) {
    lastGameAttr = game;
    applyGameScreen(game === "1");
  }
}

function frame(now) {
  const dt = Math.min(250, Math.max(0.5, now - last));
  last = now;
  dtF = dt;
  syncHostState();
  hud.frame(dt);

  step(st.openA.to(st.open ? 1 : 0), dt);
  if (st.open && st.openA.v > 0.995) st.openA.v = 1;

  for (const r of rows) {
    r.hs = rowH(r);
    const ms = Math.min(r.hs * 3, 450);
    r.ha.ms = ms;
    r.al.ms = r.exp ? ms / 2 : ms / 3;
    step(r.ha.to(r.exp ? r.hs : 38), dt);
    step(r.al.to(r.exp ? 255 : 0), dt);
    step(r.hover.to(r.hoverTo * (st.mouseDown ? 1.75 : 1)), dt);
    for (const v of r.vals) step(v.axp.to(v.on ? 5 : 0), dt);
  }

  if (st.open) {
    st.aqT = st.scroll < -0.5 ? Math.max(0, st.aqT - dt * 4) : Math.min(255, st.aqT + dt * 4);
  }

  if (performance.now() - st.wl > 50) {
    const kk = kind();
    if (kk === "search" || kk === "cat") st.scrollT = Math.min(0, Math.max(-st.maxScroll, st.scrollT));
    else st.tScrollT = Math.min(0, Math.max(-st.tMax, st.tScrollT));
  }

  const kS = 1 - Math.pow(0.99, dt);
  st.scroll += (st.scrollT - st.scroll) * kS;
  st.tScroll += (st.tScrollT - st.tScroll) * kS;
  for (const sc of st.secs || []) {
    if (performance.now() - sc.wl > 50) {
      sc.t = Math.min(0, Math.max(-sc.max, sc.t));
      sc.t = Math.round(sc.t / 96.45) * 96.45;
    }
    sc.v += (sc.t - sc.v) * kS;
  }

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
          o.az2 = span ? Math.min(1, Math.max(0, (o.hi - o.v.mn) / span)) : 0;
        } else {
          o.lo = val;
          if (o.lo > o.hi) o.hi = o.lo;
          o.az = span ? Math.min(1, Math.max(0, (o.lo - o.v.mn) / span)) : 0;
        }
        o.on = o.lo;
      } else {
        o.on = val;
        o.v.v = val;
        o.az = span ? Math.min(1, Math.max(0, (val - o.v.mn) / span)) : 0;
      }
    }
  }

  ImGuiImplWeb.BeginRender();

  
  
  
  try {
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
  } catch {

  }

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
  try {
  st.mouseDown = true;
  if (!st.open) return;
  if (st.bindMod) {
    const mBind = window.SolsticeKeys?.mouseBindFromEvent?.(e);
    if (mBind) {
      st.bindMod._key = mBind;
      st.bindMod = null;
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    if (e.button === 0 || e.button === 2) {
      st.bindMod = null;
      return;
    }
  }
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
      const hit = (st.cfgRects || []).find(
        (r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h
      );

      if (hit) {
        try {
          if (window.Rise && typeof window.Rise.config === "function") {
            window.Rise.config("load", hit.name);
          } else if (typeof window.rise === "function") {
            window.rise("config load " + hit.name);
          }
        } catch {

        }

        rows = listRows();
      }
    }

    return;
  }

  if (k === "search" && p.x >= 183 && p.x <= 333 && p.y >= 17 + st.scroll && p.y <= 29.5 + st.scroll) {
    st.edit = "search";
    return;
  }
  st.edit = null;

  const hit = rowAt(p.y);
  if (!hit) return;
  const r = hit.r, tp = kind() === "search" ? 35 : 7, by = Math.max(hit.y, tp);
  if (p.x >= 108 && p.x <= 391 && p.y > by && p.y < hit.y + 35) {
    if (e.button === 1 || (e.button === 0 && e.shiftKey)) {
      st.bindMod = st.bindMod === r.m ? null : r.m;
      st.edit = null;
    } else if (e.button === 2) {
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
        const f = tw(o.v.n, 16) + 7, bx = vx + f;
        if (p.x >= bx + 105 && p.x <= bx + 125) {
          const buf = t === "n" ? FN(o.on, o.v.s) : FN(o.lo, o.v.s) + " " + FN(o.hi, o.v.s);
          st.edit = { o, t, buf, i: buf.length };
          return;
        }
        if (p.x >= bx - 5 && p.x <= bx + 105) {
          o.drag = { hi: t === "r" ? Math.abs(p.x - (bx + o.az2 * 100)) <= Math.abs(p.x - (bx + o.az * 100)) : false };
          st.edit = null;
          return;
        }
      }
      if (t === "s") { const b = o.on ? String(o.on) : ""; st.edit = { o, t: "s", buf: b, i: b.length }; return; }
    }
  }
  st.edit = null;
  } finally {
    publishRiseState();
  }
});

canvas.addEventListener("mouseup", () => {
  st.mouseDown = false;
  st.drag = null;
  for (const r of rows) for (const o of r.vals) o.drag = null;
  publishRiseState();
});
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
canvas.addEventListener("wheel", (e) => {
  if (!st.open) return;
  const nwx = performance.now();
  if (nwx - st.wl < 50) return;
  st.wl = nwx;
  const d = e.deltaY < 0 ? 1 : -1;
  if (kind() === "script" && st.secs) {
    const hr = (st.secRects || []).find((r) => st.gx >= SB && st.gx <= PW && st.gy >= r.y && st.gy <= r.y + r.h);
    if (hr) {
      const sc = st.secs[hr.i];
      if (nwx - sc.wl < 50) return;
      sc.wl = nwx;
      sc.t = Math.max(-(sc.max + 30), Math.min(30, sc.t + d * 60));
      return;
    }
  }
  if (kind() === "search" || kind() === "cat") st.scrollT = Math.max(-(st.maxScroll + 30), Math.min(30, st.scrollT + d * 60));
  else st.tScrollT = Math.max(-(st.tMax + 30), Math.min(30, st.tScrollT + d * 60));
}, { passive: true });

function commitField() {
  const tgt = st.edit;
  st.edit = null;
  if (!tgt || tgt === "search" || tgt.buf === undefined) return;
  if (tgt.t === "s") { tgt.o.on = tgt.buf; return; }
  const o = tgt.o;
  const mn = Number.isFinite(Number(o.v.mn)) ? Number(o.v.mn) : -1e9;
  const mx = Number.isFinite(Number(o.v.mx)) ? Number(o.v.mx) : 1e9;
  const sp = (mx - mn) || 1, cl = (v) => Math.max(mn, Math.min(mx, v));
  if (tgt.t === "n") {
    const v = parseFloat(tgt.buf.trim());
    o.on = Number.isFinite(v) ? cl(v) : o.dv;
    o.az = Math.max(0, Math.min(1, (Number(o.on) - mn) / sp));
  } else {
    const ps = tgt.buf.split(" ").filter((z) => z.trim() !== "").map(Number).filter((z) => Number.isFinite(z));
    if (ps.length === 2) { o.lo = cl(Math.min(ps[0], ps[1])); o.hi = cl(Math.max(ps[0], ps[1])); }
    else { o.lo = o.dlo; o.hi = o.dhi; }
    o.az = Math.max(0, Math.min(1, (o.lo - mn) / sp));
    o.az2 = Math.max(0, Math.min(1, (o.hi - mn) / sp));
  }
}

window.addEventListener("keydown", (e) => {
  if (st.open && st.bindMod) {
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat) return;
    if (e.key === "Escape" || e.key === "Backspace" || e.key === "Delete") {
      st.bindMod._key = 0;
      st.bindMod = null;
      publishRiseState();
      return;
    }
    const code = e.code || e.key;
    if (["ControlLeft", "ControlRight", "AltLeft", "AltRight", "MetaLeft", "MetaRight", "ShiftLeft", "ShiftRight"].includes(code)) {
      return;
    }
    const bind = window.SolsticeKeys?.bindFromEvent?.(e) || code;
    if (bind && !window.SolsticeKeys?.hasReservedModifier?.(bind)) {
      st.bindMod._key = bind;
      st.bindMod = null;
      publishRiseState();
    }
    return;
  }
  if (e.code === "ShiftRight") { return; }
  if (!st.open) return;
  const print = e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey;
  const tgt = st.edit;
  if (tgt) {
    if (e.key === "Escape") { st.edit = null; e.preventDefault(); return; }
    if (e.key === "Enter") { commitField(); e.preventDefault(); return; }
    if (tgt !== "search") {
      const i0 = Math.max(0, Math.min(tgt.i ?? tgt.buf.length, tgt.buf.length));
      const sync = () => { if (tgt.t === "s") tgt.o.on = tgt.buf; };
      if (e.key === "Backspace") {
        if (e.ctrlKey || e.metaKey) { tgt.buf = tgt.buf.slice(i0); tgt.i = 0; }
        else if (i0 > 0) { tgt.buf = tgt.buf.slice(0, i0 - 1) + tgt.buf.slice(i0); tgt.i = i0 - 1; }
        sync(); e.preventDefault(); return;
      }
      if (e.key === "Delete") { tgt.buf = tgt.buf.slice(0, i0) + tgt.buf.slice(i0 + 1); tgt.i = i0; sync(); e.preventDefault(); return; }
      if (e.key === "ArrowLeft") { tgt.i = Math.max(0, i0 - 1); e.preventDefault(); return; }
      if (e.key === "ArrowRight") { tgt.i = Math.min(tgt.buf.length, i0 + 1); e.preventDefault(); return; }
      if (print) {
        if (tgt.t === "n" || tgt.t === "r") { if (!(tgt.t === "r" ? "1234567890. " : "1234567890.").includes(e.key)) { e.preventDefault(); return; } }
        tgt.buf = tgt.buf.slice(0, i0) + e.key + tgt.buf.slice(i0);
        tgt.i = i0 + 1;
        sync();
        e.preventDefault();
      }
      return;
    }
    if (e.key === "Backspace") { st.query = st.query.slice(0, -1); rows = listRows(); st.scrollT = 0; e.preventDefault(); return; }
    if (print) {
      if (!st.typed) { st.query = ""; st.typed = true; }
      st.query += e.key;
      rows = listRows();
      st.scrollT = 0;
      e.preventDefault();
    }
    return;
  }
  if (print && st.cat !== "SEARCH") {
    if (!"abcdefghijklmnopqrstuvwxyz1234567890 ".includes(e.key.toLowerCase())) return;
    setCat("SEARCH");
    st.typed = true;
    st.query = e.key;
    st.edit = "search";
    rows = listRows();
    st.scrollT = 0;
    e.preventDefault();
  }
});

let hudS = 0, hudPX = 0, hudPY = 0;
const hud = createInterface({
  st, MODS, getRow, fonts: FT,
  R, TD, tw, IMG, TEX, C,
  halo: (t, x, y, size, c, f, r) => TDH(t, x, y, size, c, f, r),
  haloR: (x, y, w, h, sig, rad, c) => TDR(x, y, w, h, sig, rad, c),
  listHalo: (rects, sig) => listHalo(rects, sig),
  frost: (x, y, w, h, r) => collectFrost(x, y, w, h, r),
  xyz: () => XYZ,
  seed: () => SEED,
  inGame: () => inGameScreen(),
  blurBg: () => BLANK,
  IMGPX, cw: () => (RECT ? RECT.x + RECT.w : canvas.width / dpr), ch: () => (RECT ? RECT.y + RECT.h : canvas.height / dpr),
  theme: () => THEMES[ti].c,
  hid: (r, o) => vhid(r, o),
  w: hudW,
  h: hudH,
  ox: hudOX,
  oy: hudOY,
  set: (s, x, y) => { hudS = S; hudPX = PX; hudPY = PY; S = s; PX = x; PY = y; },
  restore: () => { S = hudS; PX = hudPX; PY = hudPY; },
});

resize();
rows = listRows();
themeSnap();
requestAnimationFrame(frame);
window.__rise = { st, get rows() { return rows; }, setCat, toggle, refresh: () => (rows = listRows()), MODS, GLOBAL, getRow, vlay, rowAt, tw, toScr: (x, y) => [PX + x * S, PY + y * S] };

function snapshot() {
  const states = {};
  const values = {};
  for (const m of MODS) {
    states[m.n] = m._on ? 1 : 0;
    const bag = {};
    for (const v of m.x || []) bag[v.f] = v.t === "r" ? [v.a, v.b] : v.v;
    values[m.n] = bag;
  }
  return { states, values };
}

function applyStates(states) {
  if (!states || typeof states !== "object") return;
  for (const m of MODS) {
    if (!Object.prototype.hasOwnProperty.call(states, m.n)) continue;
    m._on = Boolean(states[m.n]);
  }
}

function applyBinds(binds) {
  if (!binds || typeof binds !== "object") return;
  for (const m of MODS) {
    if (st.bindMod === m) continue;
    if (!Object.prototype.hasOwnProperty.call(binds, m.n)) continue;
    m._key = binds[m.n] || 0;
  }
}

function applyValues(values) {
  if (!values || typeof values !== "object") return;
  const busy = st.edit && st.edit.o ? st.edit.o : null;
  for (const name in values) {
    const m = MODS.find((x) => x.n === name);
    if (!m) continue;
    const r = getRow(m);
    const bag = values[name] || {};
    for (const o of r.vals) {
      const f = o.v.f;
      if (!Object.prototype.hasOwnProperty.call(bag, f)) continue;
      if (o === busy || o.drag) continue;
      const val = bag[f];
      const span = (o.v.mx - o.v.mn) || 1;
      if (o.v.t === "m") o.on = String(val);
      else if (o.v.t === "b") o.on = Number(val) ? 1 : 0;
      else if (o.v.t === "r") {
        const pair = Array.isArray(val) ? val : [o.v.a, o.v.b];
        o.lo = Number(pair[0]);
        o.hi = Number(pair[1]);
        o.on = o.lo;
      } else if (o.v.t === "n") o.on = Number(val);
      else o.on = val;
      o.v.v = o.on;
      if (o.v.t === "n" || o.v.t === "r") {
        o.az = Math.min(1, Math.max(0, (Number(o.on) - o.v.mn) / span));
      }
      if (o.v.t === "r") {
        o.az2 = Math.min(1, Math.max(0, (o.hi - o.v.mn) / span));
      }
    }
  }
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
      st.bindMod = null;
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
  sync(states, values, open, binds) {
    
    if (typeof open === "boolean") window.__riseBridge.setOpen(open);
    applyStates(states);
    applyValues(values);
    applyBinds(binds);
  },
  setXyz(x, y, z) {
    const nx = Number(x);
    const ny = Number(y);
    const nz = Number(z);
    XYZ = Number.isFinite(nx) && Number.isFinite(ny) && Number.isFinite(nz)
      ? { x: nx, y: ny, z: nz }
      : null;
  },
  setSeed(seed, raid) {
    
    SEED = raid && seed != null && seed !== "" ? String(seed) : null;
  },
  setGameScreen(value) {
    applyGameScreen(value);
  },
  setGameRect(x, y, w, h) {
    applyGameRect(x, y, w, h);
  },
  refreshRows() {
    rows = listRows();
  },
  getState() {
    return snapshot();
  }
};

window.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || typeof data !== "object") return;
  if (
    event.origin === "https://www.bilibilitoy.com" &&
    (data.channel === "solstice-key" || data.channel === "rise-key") &&
    st.open &&
    st.bindMod
  ) {
    if (data.type === "key" && data.key === "Escape") {
      st.bindMod._key = 0;
      st.bindMod = null;
      publishRiseState();
      return;
    }
    if (data.type === "down") {
      const code = String(data.code || data.key || "");
      if (!code || ["ControlLeft", "ControlRight", "AltLeft", "AltRight", "MetaLeft", "MetaRight", "ShiftLeft", "ShiftRight"].includes(code)) return;
      const bind = window.SolsticeKeys?.bindFromEvent?.({
        code,
        key: data.key,
        ctrlKey: Boolean(data.ctrl),
        altKey: Boolean(data.alt),
        shiftKey: Boolean(data.shift),
        metaKey: Boolean(data.meta)
      }) || code;
      if (bind && !window.SolsticeKeys?.hasReservedModifier?.(bind)) {
        st.bindMod._key = bind;
        st.bindMod = null;
        publishRiseState();
      }
      return;
    }
  }
  if (data.type === "rise-open") window.__riseBridge.setOpen(data.value);
  if (data.type === "rise-theme") window.__riseBridge.setTheme(data.index);
  if (data.type === "rise-sync") window.__riseBridge.sync(data.states, data.values, data.open, data.binds);
  if (data.type === "rise-rows") window.__riseBridge.refreshRows();
});

let lastPublished = "";
function publishRiseState() {
  const payload = {
    type: "rise-state",
    theme: ti,
    modules: MODS.map((m) => ({
      n: m.n,
      on: m._on ? 1 : 0,
      key: m._key || 0,
      x: (m.x || []).map((v) => ({ f: v.f, v: v.t === "r" ? [v.a, v.b] : v.v }))
    }))
  };
  const key = JSON.stringify(payload);
  if (key === lastPublished) return;
  lastPublished = key;
  try {
    window.postMessage(payload, "*");
  } catch {

  }
}
setInterval(publishRiseState, 120);

