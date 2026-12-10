export function createInterface(H) {
  const { st, MODS, getRow, C } = H;
  const FT = H.fonts;
  const IF = MODS.find((m) => m.n === "Interface");
  const CLICKGUI = MODS.find((m) => m.n === "Click GUI");
  const MCF = { f: FT.P, s: 15, h: 9 };
  const col = (c, a = 1) => C(c[0], c[1], c[2], a);
  const GRAY = [204, 204, 204];
  const G170 = [170, 170, 170];

  const EM = new Map();
  function E(m) {
    let e = EM.get(m);
    if (!e) {
      e = { m, a: 0, x: 5000, y: 0, name: m.n, tag: "", nw: 0, tw: 0, col: [255, 255, 255], hasTag: false };
      EM.set(m, e);
    }
    return e;
  }

  function gv(m, field) {
    const r = getRow(m);
    for (const o of r.vals) if (o.v.f === field && !H.hid(r, o)) return o.on;
    return undefined;
  }

  function tagOf(m) {
    for (const v of m.x || []) if (v.t === "m") return String(v.v || "") === "Bloxd" ? "Blocks" : String(v.v || "");
    return "";
  }

  const themeC = () => H.theme();
  const acc = (x, y) => {
    const c = themeC();
    const f = Math.sin(performance.now() / 600 + x * 0.005 + y * 0.06) * 0.5 + 0.5;
    const m = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    if (c.length >= 3) return f <= 0.5 ? m(c[1], c[0], f * 2) : m(c[2], c[1], (f - 0.5) * 2);
    return m(c[0], c[1], f);
  };
  const blend = () => Math.sin(performance.now() / 600) * 0.5 + 0.5;
  const rainbow = (o) => {
    const h = (Math.ceil((performance.now() + o) / 10) % 360) / 360;
    const s = 0.6, v = 1;
    const i = Math.floor(h * 6), fr = h * 6 - i;
    const p = v * (1 - s), q = v * (1 - fr * s), t = v * (1 - (1 - fr) * s);
    const rgb = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i % 6];
    return rgb.map((n) => Math.round(n * 255));
  };

  const lay = { act: [], spacing: 12, edge: 10, font: 18, fontH: 10.89, W: 0, Hh: 0, mode: "Modern", bg: true, side: true, bgA: 150, drop: true, glow: 0, Align: "Right", cbg: false, cside: false };

  function frame(dt) {
    const mode = (IF && gv(IF, "mode")) || "Modern";
    const mts = (IF && gv(IF, "modulesToShow")) || "Exclude render";
    const suffix = !!(IF && gv(IF, "suffix"));
    const lower = !!(IF && gv(IF, "lowercase"));
    const rmsp = !!(IF && gv(IF, "removeSpaces"));
    const sp = mode === "Classic" ? 10 : 100;

    for (const m of MODS) {
      const e = E(m);
      if (!m._on) e.a = Math.max(e.a - dt / sp, 0);
      else e.a = Math.min(e.a + dt / sp, 10);
    }

    const act = [];
    for (const m of MODS) {
      if (m === CLICKGUI) continue;
      if (mts === "Exclude render" && m.c === "RENDER") continue;
      if (mts === "Only bound") continue;
      act.push(E(m));
    }

    let font = { f: FT.P, s: 18, h: 0.605 * 18 };
    let spacing = font.h, edge = 10;
    if (mode === "Modern") {
      const fm = (IF && gv(IF, "arrayListFontMode")) || "Apple UI";
      if (fm === "Minecraft") {
        font = MCF;
        spacing = MCF.h + 2;
      } else {
        font = { f: FT.P, s: 18, h: 0.605 * 18 };
        spacing = font.h;
      }
      edge = 10;
    } else if (mode === "Wurst") {
      font = MCF;
      spacing = MCF.h + 1;
      edge = 4;
    } else if (mode === "Classic") {
      font = MCF;
      spacing = MCF.h + 2;
      edge = 3;
    } else {
      const cf = IF && gv(IF, "cFont");
      font = cf === false ? MCF : { f: FT.P, s: 24, h: 0.605 * 24 };
      spacing = MCF.h + 3;
      edge = 3;
    }

    for (const e of act) {
      e.tag = tagOf(e.m);
      e.hasTag = e.tag !== "" && suffix;
      let n = lower ? e.m.n.toLowerCase() : e.m.n;
      let t = lower ? e.tag.toLowerCase() : e.tag;
      n = n.replace(rmsp ? " " : "", "");
      t = t.replace(rmsp ? " " : "", "");
      e.name = n;
      e.nw = H.tw(n, font.s, font.f);
      e.tw = e.hasTag ? H.tw(t, font.s, font.f) + 3 : 0;
      e.dtag = t;
      if (mode === "Creida") e.tw = e.hasTag ? H.tw(t, font.s, font.f) + 4 : 1;
      if (mode === "Wurst") {
        e.name = e.m.n;
        e.hasTag = false;
        e.dtag = "";
        e.nw = H.tw(e.name, font.s, font.f);
        e.tw = 0;
      }
    }

    act.sort((a, b) => -(a.nw + a.tw) + (b.nw + b.tw));

    const W = H.w() / st.S, Hh = H.h() / st.S;
    let ay = 0;
    for (const e of act) {
      if (e.a === 0) continue;
      let tx = W - e.nw - e.tw;
      let ty = ay;
      if (!e.m._on && e.a < 10) tx = W + e.nw + e.tw;
      else ay += spacing;
      tx -= edge;
      ty += edge;
      if (Math.abs(e.x - tx) <= 0.5 && Math.abs(e.y - ty) <= 0.5 && (e.a === 0 || e.a === 10)) {
        e.x = tx;
        e.y = ty;
      } else {
        const f = Math.min(1, 0.015 * dt);
        e.x += (tx - e.x) * f;
        e.y += (ty - e.y) * f;
      }
    }

    const shaded = !!(IF && gv(IF, "aoc"));
    const bga = (IF && gv(IF, "backgroundAlpha")) || 110;

    for (const e of act) {
      if (e.a === 0) continue;
      if (mode === "Modern") {
        const cm = (IF && gv(IF, "arrayListColorMode")) || "Fade";
        if (cm === "Static") e.col = themeC()[0];
        else if (cm === "Breathe") {
          const a = themeC()[0], b = themeC()[1];
          const f = blend();
          e.col = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
        } else e.col = acc(0, e.y);
      } else if (mode === "Classic") {
        const cm = (IF && gv(IF, "cColorMode")) || "Rainbow";
        if (cm === "Rainbow") e.col = rainbow((500 * act.indexOf(e)) / 6);
        else if (cm === "Trans") e.col = [[91, 206, 250], [245, 169, 184], [255, 255, 255], [245, 169, 184]][act.indexOf(e) % 4];
        else e.col = acc(0, e.y);
      } else if (mode === "Creida") e.col = acc(e.x, e.y / 1.5);
      else e.col = [255, 255, 255];
    }

    lay.act = act;
    lay.spacing = spacing;
    lay.edge = edge;
    lay.font = font;
    lay.fontH = font.h;
    lay.W = W;
    lay.Hh = Hh;
    lay.mode = mode;
    lay.bg = mode === "Modern" ? ((IF && gv(IF, "background")) || "Normal") === "Normal" : false;
    lay.side = mode === "Modern" ? (IF && gv(IF, "sidebar")) !== false : false;
    lay.bgA = shaded ? bga : 150;
    lay.drop = (IF && gv(IF, "dropShadow")) !== false;
    lay.glow = ((IF && gv(IF, "shaderEffect")) || "Shadow") === "Glow" ? 1 : 0;
    lay.align = (IF && gv(IF, "cAlign")) || "Right";
    lay.cbg = !!(IF && gv(IF, "arraylistBackground"));
    lay.cside = !!(IF && gv(IF, "arraylistSideBar"));
    lay.d2 = mode === "Modern" && font === MCF ? 3.5 : 2;
    lay.sh = shaded;
    lay.blurR = 0.5 * ((IF && gv(IF, "blurRadius")) || 12) * ((IF && gv(IF, "blurCompression")) || 3) * (W / 1920);
    lay.bloomR = 0.5 * ((IF && gv(IF, "bloomRadius")) || 14) * ((IF && gv(IF, "bloomCompression")) || 2) * (W / 1920);
    lay.S = st.S;
  }

  function tx(t, x, y, size, c, f, hc) {
    if (!t) return;
    if (lay.sh) H.halo(t, x, y, size, col(hc || (lay.glow ? c : [0, 0, 0])), f, lay.bloomR);
    H.TD(t, x, y, size, col(c), f);
  }

  function frost(x, y, w, h) {
    const s = lay.S, cw = H.cw(), ch = H.ch();
    const ox = H.ox ? H.ox() : 0, oy = H.oy ? H.oy() : 0;
    let x1 = Math.max(ox, ox + x * s), y1 = Math.max(oy, oy + y * s);
    let x2 = Math.min(cw, ox + (x + w) * s), y2 = Math.min(ch, oy + (y + h) * s);
    if (x2 <= x1 || y2 <= y1) return;

    
    
    if (H.frost) {
      H.frost(x1, y1, x2 - x1, y2 - y1, lay.blurR * s);
      return;
    }

    H.IMGPX(H.blurBg(lay.blurR), x1, y1, x2 - x1, y2 - y1, x1 / cw, y1 / ch, x2 / cw, y2 / ch);
  }

  function modern() {
    const W = lay.W, Hh = lay.Hh, sp = lay.spacing, f = lay.font;
    const f3 = Hh - lay.fontH - 1;
    const bgc = C(0, 0, 0, lay.bgA / 255);
    if (lay.bg && lay.sh) {
      const hr = [];
      for (const e of lay.act) {
        if (e.a === 0) continue;
        hr.push({ x: e.x - lay.d2, y: e.y - 3, w: e.nw + e.tw + 3 + lay.d2, h: sp, c: lay.glow ? e.col : [0, 0, 0], a: lay.glow ? 1 : 190 / 255 });
      }
      H.listHalo(hr, lay.bloomR);
    }
    for (const e of lay.act) {
      if (e.a === 0) continue;
      const rw = e.nw + e.tw + 3 + lay.d2;
      if (lay.bg) {
        if (lay.sh) frost(e.x - lay.d2, e.y - 3, rw, sp);
        H.R(e.x - lay.d2, e.y - 3, rw, sp, bgc);
      }
      if (lay.sh && !lay.bg) {
        H.halo(e.name, e.x + (lay.glow ? 0.5 : 0), e.y, f.s, col(lay.glow ? e.col : [0, 0, 0]), f.f, lay.bloomR);
        if (e.hasTag) H.halo(e.dtag, e.x + e.nw + 3 + (lay.glow ? 0.5 : 0), e.y, f.s, col(lay.glow ? GRAY : [0, 0, 0]), f.f, lay.bloomR);
      }
      H.TD(e.name, e.x, e.y - 0.5, f.s, col(e.col), f.f);
      if (e.hasTag) H.TD(e.dtag, e.x + e.nw + 3, e.y - 0.5, f.s, col(GRAY), f.f);
      if (lay.side) H.R(e.x + e.nw + e.tw + 2, e.y - 1.5, 2, 9, col(e.col), 1);
    }

    let j = 0;
    const lg = "Rise";
    const c = themeC();
    for (let i = 0; i < lg.length; i++) {
      const ch = lg[i];
      const t = Math.sin(i * 0.095) * 0.5 + 0.5;
      const cc = [c[0][0] + (c[1][0] - c[0][0]) * t, c[0][1] + (c[1][1] - c[0][1]) * t, c[0][2] + (c[1][2] - c[0][2]) * t];
      tx(ch, 6 + j, 6, 36, cc, FT.M, cc);
      j += H.tw(ch, 36, FT.M) + 0.5;
    }
    const ccn = (IF && gv(IF, "customClientName")) || "";
    if (ccn) tx(ccn, 6 + H.tw(lg, 36, FT.M) + 2, 6, 18, c[1], FT.M, c[1]);

    const f5 = H.tw("Version:", 18, FT.M);
    const f6 = H.tw("6.9.5", 18, FT.B);
    const f7 = H.tw("User:", 20, FT.P);
    const USER = "Player";
    const f8 = H.tw(USER, 20, FT.P);
    const f9 = W - (f5 + f6 + f7 + f8) - 6;
    tx("Version:", f9, f3, 18, GRAY, FT.P, GRAY);
    tx("6.9.5", f9 + f5, f3, 18, GRAY, FT.B, GRAY);
    const f10 = f9 + f5 + f6 + 5;
    tx("User:", f10, f3, 20, GRAY, FT.P, GRAY);
    tx(USER, f10 + f7, f3, 18, GRAY, FT.M, GRAY);

    const pos = H.xyz ? H.xyz() : null;
    const xv = pos ? Math.round(Number(pos.x) || 0) : 0;
    const yv = pos ? Math.round(Number(pos.y) || 0) : 0;
    const zv = pos ? Math.round(Number(pos.z) || 0) : 0;
    const coord = xv + ", " + yv + ", " + zv;
    tx("XYZ:", 5, f3, 18, GRAY, FT.P, GRAY);
    const xyz = H.tw("XYZ:", 18, FT.M) + 2;
    tx(coord, 5 + xyz, f3, 18, GRAY, FT.M, GRAY);

    
    const seed = H.seed ? H.seed() : null;

    if (seed !== null && seed !== undefined && seed !== "") {
      const seedX = 5 + xyz + H.tw(coord, 18, FT.M) + 10;
      tx("Seed:", seedX, f3, 18, GRAY, FT.P, GRAY);
      tx(String(seed), seedX + H.tw("Seed:", 18, FT.M) + 2, f3, 18, GRAY, FT.M, GRAY);
    }
  }

  function classic() {
    const W = lay.W, Hh = lay.Hh, sp = lay.spacing, f = lay.font;
    const left = lay.align === "Left";
    const c0 = themeC();
    let idx = 0;
    for (const e of lay.act) {
      if (e.a === 0) continue;
      let x = e.x, y = e.y;
      if (left) {
        y = e.y + f.h + 2;
        x = 3 + e.a - (lay.cside ? 8 : 10);
      }
      const cm = (IF && gv(IF, "cColorMode")) || "Rainbow";
      const col1 = cm === "Rainbow" ? rainbow((500 * idx) / 6) : cm === "Trans" ? c0[0] : acc(0, e.y);
      if (lay.cbg) H.R(x - 2, y - 2, e.nw + e.tw + 4, sp, C(0, 0, 0, lay.bgA / 255));
      if (lay.cside) {
        if (left) H.R(x - (lay.cbg ? 2 : 3), y - 2, 1, sp, col(col1));
        else H.R(x + e.nw + e.tw + 2, y - 2, 1, sp, col(col1));
      }
      H.TD(e.name, x, y, f.s, col(e.col), f.f);
      if (e.hasTag) H.TD(e.dtag, x + e.nw + 3, y, f.s, col(GRAY), f.f);
      idx++;
    }

    const cm = (IF && gv(IF, "cColorMode")) || "Rainbow";
    const k = cm === "Rainbow" ? rainbow(1000) : c0[0];
    const name = (IF && gv(IF, "cClientName")) || "Rise";
    const parts = [[name.slice(0, 1), k], [name.slice(1), G170]];
    const t = new Date();
    const hh = t.getHours() % 12 || 12;
    const mm = String(t.getMinutes()).padStart(2, "0");
    const TIME = hh + ":" + mm + " " + (t.getHours() < 12 ? "AM" : "PM");
    if (IF && gv(IF, "showTime")) parts.push([" [", G170], [TIME, [255, 255, 255]], ["]", G170]);
    if (IF && gv(IF, "showFps")) parts.push([" [", G170], ["120 FPS", [255, 255, 255]], ["]", G170]);
    if (IF && gv(IF, "showPing")) parts.push([" [", G170], ["83ms", [255, 255, 255]], ["]", G170]);
    let wx = 3;
    for (const p of parts) {
      H.TD(p[0], wx, 3, f.s, col(p[1]), f.f);
      wx += H.tw(p[0], f.s, f.f);
    }

    if ((IF && gv(IF, "showCoordinates")) !== false) {
      const y0 = Hh - 10;
      const p = H.xyz ? H.xyz() : null;
      const rows = [
        ["X:", String(p ? Math.round(Number(p.x) || 0) : 0)],
        ["Y:", String(p ? Math.round(Number(p.y) || 0) : 0)],
        ["Z:", String(p ? Math.round(Number(p.z) || 0) : 0)]
      ];
      rows.forEach((r, i) => {
        const y = y0 - f.h * (2 - i);
        H.TD(r[0], 3, y, f.s, col(k), f.f);
        H.TD(" " + r[1], 3 + H.tw(r[0], f.s, f.f), y, f.s, col(G170), f.f);
      });
    }
  }

  function wurst() {
    for (const e of lay.act) {
      if (e.a === 0) continue;
      H.TD(e.name, e.x, e.y, lay.font.s, col([255, 255, 255]), lay.font.f);
    }
    H.R(0, 10, 185, 12, C(255, 255, 255, 100 / 255));
    H.IMG(H.TEX.wurst, 2, 5.5, 89.17647, 22.588236);
    H.TD("v6 MC 1.8.9", 95, 14, MCF.s, C(0, 0, 0, 1), MCF.f);
  }

  function creida() {
    const f = lay.font;
    for (const e of lay.act) {
      if (e.a === 0) continue;
      const x = e.x - 3, y = e.y + 1;
      const w = e.nw + e.tw + 5;
      if (lay.sh) {
        frost(x - 1, y - 2, w, MCF.h + 3);
        H.haloR(x - 1, y - 2, w, MCF.h + 3, lay.bloomR, 0, col([0, 0, 0], 1));
      }
      H.R(x - 1, y - 2, w, MCF.h + 3, C(0, 0, 0, 110 / 255));
      H.R(x + e.nw + e.tw + 4, y - 2, 1, MCF.h + 3, col(e.col));
      H.TD(e.name, x + 1, y, f.s, col(e.col), f.f);
      if (e.hasTag) H.TD(e.dtag, x + 1 + e.nw + 1 + 3, y, f.s, col(GRAY), f.f);
    }
    const name = "Rise";
    const d = new Date();
    const tm = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0") + ":" + String(d.getSeconds()).padStart(2, "0");
    const s1 = name + " Client | 6.9.5 | " + "Player" + " | " + tm;
    const w = (f.f === MCF.f && f.s === MCF.s ? 0 : 8) + H.tw(s1, f.s, f.f);
    if (lay.sh) {
      frost(2, 3, w, 15);
      H.haloR(2, 3, w, 15, lay.bloomR, 5, col([0, 0, 0], 1));
    }
    H.R(2, 3, w, 15, C(0, 0, 0, 100 / 255), 4);
    let j = 0;
    for (let i = 0; i < s1.length; i++) {
      const ch = s1[i];
      H.TD(ch, 6 + j, 8, f.s, col(acc(i, i)), f.f);
      j += H.tw(ch, f.s, f.f);
    }
  }

  function draw() {
    if (!IF || !IF._on) return;
    
    if (H.inGame && !H.inGame()) return;
    H.set(lay.S, H.ox ? H.ox() : 0, H.oy ? H.oy() : 0);
    if (lay.mode === "Modern") modern();
    else if (lay.mode === "Wurst") wurst();
    else if (lay.mode === "Classic") classic();
    else creida();
    H.restore();
  }

  return { frame, draw };
}
