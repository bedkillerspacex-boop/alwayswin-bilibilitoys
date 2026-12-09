(() => {
  'use strict';

  const CONFIG_KEY = 'solstice.configs';
  const THEME_KEY = 'solstice.rise.theme';
  let canvas = null;
  let started = false;
  let ready = false;
  let hideTimer = 0;
  let wasOpen = false;
  let applying = false;
  let lastTheme = -1;

  function riseStyle() {
    const cg = BY_NAME.ClickGui;
    const styleS = cg && cg.settings && cg.settings.find((s) => s.n === 'Style');
    return Boolean(styleS && styleS.vals && styleS.vals[styleS.v] === 'Rise');
  }

  function ensure() {
    if (!Number.isInteger(S.riseTheme) || S.riseTheme < 0) {
      let saved = -1;
      try {
        const raw = localStorage.getItem(THEME_KEY);
        saved = raw == null ? -1 : Number(raw);
      } catch {

      }
      S.riseTheme = Number.isInteger(saved) && saved >= 0 ? saved : 3;
    }
    lastTheme = S.riseTheme;
  }

  function syncRiseInterfaceSettings() {
    const im = BY_NAME.Interface || BY_NAME.HUDSettings;
    if (!im) return;
    const rise = riseStyle();
    for (const setting of im.settings) {
      if (
        setting.n === 'Theme' ||
        setting.n === 'Colors' ||
        setting.n === 'Color Speed' ||
        setting.n === 'Saturation' ||
        /^Color \d+$/.test(setting.n)
      ) {
        setting.vis = !rise;
      }
    }
  }

  function configs() {
    try {
      const value = JSON.parse(localStorage.getItem(CONFIG_KEY) || '{}');
      return Object.entries(value).map(([name, data]) => ({
        name,
        savedAt: data && data.savedAt ? data.savedAt : 0
      })).sort((a, b) => String(a.name).localeCompare(String(b.name)));
    } catch {
      return [];
    }
  }

  function category(cat) {
    if (cat === 'Combat') return 'COMBAT';
    if (cat === 'Movement') return 'MOVEMENT';
    if (cat === 'Player') return 'PLAYER';
    if (cat === 'Visual') return 'RENDER';
    return 'EXPLOIT';
  }

  function settingData(setting, index) {
    const data = {
      f: String(index),
      n: setting.n,
      cls: 'BooleanValue',
      t: 'b',
      v: setting.v ? 1 : 0
    };

    if (setting.t === 'n') {
      data.cls = 'NumberValue';
      data.t = 'n';
      data.v = Number(setting.v) || 0;
      data.mn = Number(setting.min) || 0;
      data.mx = Number(setting.max) || 10;
      data.s = Number(setting.step) || 1;
    } else if (setting.t === 'r') {
      data.cls = 'BoundsNumberValue';
      data.t = 'r';
      data.v = Number(setting.v) || 0;
      data.a = Number(setting.v) || 0;
      data.b = Number(setting.v) || 0;
      data.mn = Number(setting.min) || 0;
      data.mx = Number(setting.max) || 10;
      data.s = Number(setting.step) || 1;
    } else if (setting.t === 'e' || setting.t === 'm') {
      data.cls = 'ModeValue';
      data.t = 'm';
      data.o = Array.isArray(setting.vals) ? setting.vals.slice() : [];
      data.v = data.o[Number(setting.v) || 0] || data.o[0] || 'None';
    } else if (setting.t === 'c') {
      data.cls = 'ColorValue';
      data.t = 's';
      const color = Array.isArray(setting.v) ? setting.v : [255, 255, 255];
      data.v = '#' + color.slice(0, 3).map((v) => Math.max(0, Math.min(255, Number(v) || 0)).toString(16).padStart(2, '0')).join('');
    } else if (setting.t === 's') {
      data.t = 's';
      data.v = String(setting.v ?? '');
    }

    return data;
  }

  function modulesData() {
    return MODS.map((mod) => ({
      n: mod.name,
      c: category(mod.cat),
      d: mod.desc || '',
      a: [],
      on: mod.on ? 1 : 0,
      x: mod.settings
        .map((setting, index) => ({ setting, index }))
        .filter(({ setting }) => setting.vis !== false)
        .map(({ setting, index }) => settingData(setting, index))
    }));
  }

  function post(message) {
    window.postMessage(message, '*');
  }

  function sendOpen(value = Boolean(S.open)) {
    if (!ready) return;
    post({ type: 'rise-open', value });
  }

  function applyState(state) {
    if (applying || !state || !Array.isArray(state.modules)) return;
    if (!riseStyle() || !S.open) return;

    const clickGuiState = state.modules.find((m) => m.n === 'ClickGui');
    if (clickGuiState && Array.isArray(clickGuiState.x)) {
      let requestedStyle = null;
      for (const value of clickGuiState.x) {
        const setting = BY_NAME.ClickGui.settings[Number(value.f)];
        if (setting && setting.n === 'Style') {
          requestedStyle = Array.isArray(setting.vals)
            ? setting.vals.indexOf(String(value.v))
            : Number(value.v);
          break;
        }
      }
      if (requestedStyle !== null && requestedStyle >= 0 && requestedStyle !== 2) {
        BY_NAME.ClickGui.settings.find((s) => s.n === 'Style').v = requestedStyle;
        hide();
        return;
      }
    }

    applying = true;
    try {
      for (const changed of state.modules) {
        const mod = BY_NAME[changed.n];
        if (!mod) continue;

        if (mod.name !== 'ClickGui' && Boolean(changed.on) !== Boolean(mod.on) && typeof setModuleOn === 'function') {
          setModuleOn(mod, Boolean(changed.on));
        }

        if (!Array.isArray(changed.x)) continue;
        for (const value of changed.x) {
          const setting = mod.settings[Number(value.f)];
          if (!setting || setting.vis === false) continue;

          if (setting.t === 'b') {
            setting.v = Number(value.v) ? 1 : 0;
          } else if (setting.t === 'e' || setting.t === 'm') {
            const found = Array.isArray(setting.vals) ? setting.vals.indexOf(String(value.v)) : -1;
            if (found >= 0) setting.v = found;
          } else if (setting.t === 'n' || setting.t === 'r') {
            const number = Number(value.v);
            if (Number.isFinite(number)) {
              setting.v = Math.max(Number(setting.min) || 0, Math.min(Number(setting.max) || number, number));
            }
          } else if (setting.t === 's') {
            setting.v = String(value.v ?? '');
          }
        }
      }

      if (Number.isInteger(state.theme) && state.theme >= 0) {
        S.riseTheme = state.theme;
        if (state.theme !== lastTheme) {
          lastTheme = state.theme;
          try {
            localStorage.setItem(THEME_KEY, String(state.theme));
          } catch {

          }
        }
      }
    } finally {
      applying = false;
    }
  }

  function hide() {
    if (canvas) canvas.style.display = 'none';
    wasOpen = false;
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = 0;
    }
  }

  function makeCanvas() {
    if (canvas) return canvas;

    canvas = document.createElement('canvas');
    canvas.id = 'rise-direct-canvas';
    canvas.style.position = 'fixed';
    canvas.style.left = '0';
    canvas.style.top = '0';
    canvas.style.width = '100vw';
    canvas.style.height = '100vh';
    canvas.style.zIndex = '2147483647';
    canvas.style.pointerEvents = 'auto';
    canvas.style.display = 'none';
    canvas.style.background = 'transparent';
    document.documentElement.appendChild(canvas);
    return canvas;
  }

  function show() {
    makeCanvas();
    canvas.style.display = 'block';
    const dpr = typeof window.SolsticePerf?.maxDpr === 'function'
      ? window.SolsticePerf.maxDpr()
      : Math.min(1.5, window.devicePixelRatio || 1);
    canvas.width = Math.round(window.innerWidth * dpr);
    canvas.height = Math.round(window.innerHeight * dpr);
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = 0;
    }
    if (ready) sendOpen(true);
    wasOpen = true;
  }

  function start() {
    if (started) return;
    const audio = document.documentElement.getAttribute('data-solstice-audio-base') || '';
    if (!audio) return;

    const base = audio.replace(/assets\/audio\/?$/, 'rise/');
    ensure();
    makeCanvas();
    window.__RISE_BASE__ = base;
    window.__RISE_MODULES__ = modulesData();
    window.__RISE_THEME__ = S.riseTheme;
    window.__RISE_CONFIGS__ = configs();
    started = true;

    import(base + 'src/app.js').then(() => {
      ready = true;
      sendOpen(Boolean(S.open));
    }).catch((error) => {
      console.error('[Rise]', error);
    });
  }

  function drawRise() {
    ensure();
    syncRiseInterfaceSettings();

    if (!riseStyle()) {
      hide();
      return;
    }

    if (S.open) {
      start();
      show();
      return;
    }

    if (wasOpen) {
      sendOpen(false);
      if (!hideTimer) {
        hideTimer = setTimeout(() => {
          hideTimer = 0;
          if (canvas && !S.open) canvas.style.display = 'none';
          wasOpen = false;
        }, 130);
      }
    } else if (canvas) {
      canvas.style.display = 'none';
    }
  }

  function closeRiseUi() {
    S.open = false;
    if (!ready) return;
    sendOpen(false);
    setTimeout(() => {
      hide();
    }, 130);
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window || !event.data || typeof event.data !== 'object') return;
    const data = event.data;

    if (data.type === 'rise-state') {
      applyState(data);
      return;
    }

    if (data.type === 'rise-config-load' && data.name) {
      try {
        window.Solstice?.config?.('load', data.name);
      } catch {

      }
      return;
    }

  });

  window.drawRise = drawRise;
  window.hideRiseFrame = hide;
  window.closeRiseUi = closeRiseUi;
  window.syncRiseInterfaceSettings = syncRiseInterfaceSettings;
})();
