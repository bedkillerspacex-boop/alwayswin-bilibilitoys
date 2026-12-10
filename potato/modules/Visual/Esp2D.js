
(() => {
  'use strict';

  const GAME_PREFIX = '/toy/potatoepic/';
  const GAME_ORIGIN = 'https://www.bilibilitoy.com';
  const ANIMALS = /^(pig|cow|sheep|chicken|rabbit|horse|donkey|mule|llama|cat|ocelot|wolf|fox|bee|turtle|frog|tadpole|axolotl|panda|polar_bear|mooshroom|parrot|bat|squid|glow_squid|dolphin|cod|salmon|pufferfish|tropical_fish|goat|camel|sniffer|allay)$/;

  if (location.hostname === 'www.bilibilitoy.com' && location.pathname.startsWith(GAME_PREFIX)) {
    bootGame();

    return;
  }

  const SEND_INTERVAL_MS = 100;
  const HEARTBEAT_MS = 500;

  let lastSentKey = '';
  let lastSentAt = 0;
  let cachedFrame = null;

  function findGameFrame() {
    if (cachedFrame?.isConnected && String(cachedFrame.src).startsWith(GAME_ORIGIN + GAME_PREFIX)) {
      return cachedFrame;
    }

    cachedFrame = null;

    for (const frame of document.querySelectorAll('iframe')) {
      if (String(frame.src).startsWith(GAME_ORIGIN + GAME_PREFIX)) {
        cachedFrame = frame;
        return frame;
      }
    }

    return null;
  }

  function setting(module, name, fallback) {
    const entry = module.settings.find((value) => value.n === name);

    return entry ? entry.v : fallback;
  }

  function themeColor(index, fallback) {
    try {
      const color = typeof themed === 'function' ? themed(index) : null;

      if (Array.isArray(color) && color.length >= 3) {
        return color.slice(0, 3).map((value) => {
          const number = Number(value);

          return Number.isFinite(number) ? Math.max(0, Math.min(255, Math.round(number))) : 0;
        });
      }
    } catch {

    }

    return fallback.slice();
  }

  const SETTINGS_VERSION = 'rise.esp2d.version';
  const SETTINGS_TARGET = '5';
  const DEFAULTS = { Box: 0, 'Health Bar Mode': 0, 'Armor Bar': 0, Targets: 0, Player: 1, Invisibles: 0, Animals: 0, Mobs: 0, 'Player Teammates': 1, Glow: 0 };

  function migrateSettings(module) {
    if (localStorage.getItem(SETTINGS_VERSION) === SETTINGS_TARGET) {
      return;
    }

    for (const entry of module.settings) {
      if (!Object.prototype.hasOwnProperty.call(DEFAULTS, entry.n)) {
        continue;
      }

      entry.v = DEFAULTS[entry.n];
    }

    localStorage.setItem(SETTINGS_VERSION, SETTINGS_TARGET);
  }


  function syncConfig() {
    const module = getMod('2D ESP');

    if (!module) {
      return;
    }

    migrateSettings(module);

    const now = performance.now();

    if (now - lastSentAt < SEND_INTERVAL_MS) {
      return;
    }

    const config = {
      channel: 'rise-esp2d',
      type: 'config',
      enabled: Boolean(module.on),
      box: Number(setting(module, 'Box', 0)) || 0,
      health: Number(setting(module, 'Health Bar Mode', 0)) || 0,
      armor: Boolean(setting(module, 'Armor Bar', 0)),
      player: Boolean(setting(module, 'Player', 1)),
      invisibles: Boolean(setting(module, 'Invisibles', 0)),
      animals: Boolean(setting(module, 'Animals', 0)),
      mobs: Boolean(setting(module, 'Mobs', 0)),
      teammates: Boolean(setting(module, 'Player Teammates', 1)),
      glow: Boolean(setting(module, 'Glow', 0)),
      color: themeColor(0, [255, 80, 160]),
      color2: themeColor(1, themeColor(0, [120, 60, 220]))
    };
    const key = JSON.stringify(config);

    if (key === lastSentKey && now - lastSentAt < HEARTBEAT_MS) {
      return;
    }

    const frame = findGameFrame();

    if (!frame?.contentWindow) {
      return;
    }

    frame.contentWindow.postMessage(config, GAME_ORIGIN);
    lastSentKey = key;
    lastSentAt = now;
  }

  register({
    name: '2D ESP',
    desc: 'Displays a 2D box with health and armor around players',
    cat: 'Visual',
    nm: { l: 'esp2d', ls: 'esp2d', n: '2D ESP', ns: '2D ESP' },
    disp: '',
    settings: [
      { t: 'e', n: 'Box', d: 'The style of the box.', v: 0, vals: ['Normal', 'CS', 'None'] },
      { t: 'e', n: 'Health Bar Mode', d: 'The style of the health bar.', v: 0, vals: ['Health', 'Standard', 'Gradient', 'None'] },
      { t: 'b', n: 'Armor Bar', d: 'Whether or not to render the armor bar.', v: 0 },
      { t: 'b', n: 'Targets', d: 'Only renders the current target.', v: 0 },
      { t: 'b', n: 'Player', d: 'Whether or not to render players.', v: 1, e: '!V(\"Targets\")' },
      { t: 'b', n: 'Invisibles', d: 'Whether or not to render invisible entities.', v: 0, e: '!V(\"Targets\")' },
      { t: 'b', n: 'Animals', d: 'Whether or not to render animals.', v: 0, e: '!V(\"Targets\")' },
      { t: 'b', n: 'Mobs', d: 'Whether or not to render mobs.', v: 0, e: '!V(\"Targets\")' },
      { t: 'b', n: 'Player Teammates', d: 'Whether or not to render teammates.', v: 1, e: '!V(\"Targets\")' },
      { t: 'b', n: 'Glow', d: 'Whether or not to glow the box.', v: 0 }
    ],
    onRender: syncConfig,
    onEnable() {}
  });

  function bootGame() {
    let tries = 0;

    function start() {
      const bridge = window.RiseGame;

      if (!bridge) {
        if (tries++ < 400) {
          setTimeout(start, 25);
        }

        return;
      }

      try {
        installGame(bridge);
      } catch (error) {
        if (tries++ < 400) {
          setTimeout(start, 250);
        }
      }
    }

    start();
  }

  function installGame(bridge) {
    const HALF_WIDTH = 0.35;
    const BLACK = [0, 0, 0];
    const BACKING_ALPHA = 180 / 255;
    const corners = Array.from({ length: 8 }, () => [0, 0, 0]);

    let config = {
      enabled: false,
      box: 0,
      health: 0,
      armor: false,
      player: true,
      invisibles: false,
      animals: false,
      mobs: false,
      teammates: true,
      glow: false,
      color: [255, 80, 160],
      color2: [120, 60, 220]
    };
    let overlay = null;
    let context = null;
    let width = 0;
    let height = 0;
    let dpr = 1;

    function allFinite() {
      for (let index = 0; index < arguments.length; index += 1) {
        if (!Number.isFinite(arguments[index])) {
          return false;
        }
      }

      return true;
    }

    function ensureOverlay() {
      if (overlay?.isConnected) {
        return overlay;
      }

      if (!document.documentElement) {
        return null;
      }

      if (overlay) {
        overlay.remove();
      }

      const canvas = document.createElement('canvas');
      canvas.id = 'rise-esp2d-overlay';
      canvas.setAttribute('aria-hidden', 'true');
      canvas.style.cssText = [
        'position: fixed',
        'inset: 0',
        'display: block',
        'width: 100vw',
        'height: 100vh',
        'pointer-events: none',
        'z-index: 2147483647'
      ].join(';');

      document.documentElement.append(canvas);
      overlay = canvas;
      context = canvas.getContext('2d');
      resize();

      return overlay;
    }

    function resize() {
      if (!overlay || !context) {
        return;
      }

      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, Math.round(window.innerWidth));
      height = Math.max(1, Math.round(window.innerHeight));

      const pixelWidth = Math.round(width * dpr);
      const pixelHeight = Math.round(height * dpr);

      if (overlay.width !== pixelWidth || overlay.height !== pixelHeight) {
        overlay.width = pixelWidth;
        overlay.height = pixelHeight;
      }

      overlay.style.width = `${width}px`;
      overlay.style.height = `${height}px`;
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function fill(x, y, w, h, color, alpha) {
      if (!allFinite(x, y, w, h) || w <= 0 || h <= 0) {
        return;
      }

      context.fillStyle = `rgba(${color[0]}, ${color[1]}, ${color[2]}, ${alpha === undefined ? 1 : alpha})`;
      context.fillRect(x, y, w, h);
    }

    function gradient(x, y, w, h, from, to) {
      if (!allFinite(x, y, w, h) || w <= 0 || h <= 0) {
        return;
      }

      const shade = context.createLinearGradient(x, 0, x + w, 0);

      shade.addColorStop(0, `rgba(${from[0]}, ${from[1]}, ${from[2]}, 1)`);
      shade.addColorStop(1, `rgba(${to[0]}, ${to[1]}, ${to[2]}, 1)`);
      context.fillStyle = shade;
      context.fillRect(x, y, w, h);
    }

    function bloom(layer, color) {
      context.save();
      context.shadowColor = `rgba(${color[0]}, ${color[1]}, ${color[2]}, 0.85)`;
      context.shadowBlur = 8;
      layer();
      context.shadowBlur = 18;
      context.shadowColor = `rgba(${color[0]}, ${color[1]}, ${color[2]}, 0.45)`;
      layer();
      context.restore();
    }

    function healthColor(ratio) {
      const k = Math.max(0, Math.min(1, ratio)) / 3;
      const index = Math.floor(k * 6);
      const f = k * 6 - index;
      const q = 1 - f;

      switch (index % 6) {
        case 0: return [255, Math.round(f * 255), 0];
        case 1: return [Math.round(q * 255), 255, 0];
        case 2: return [0, 255, Math.round(f * 255)];
        case 3: return [0, Math.round(q * 255), 255];
        case 4: return [Math.round(f * 255), 0, 255];
        default: return [255, 0, Math.round(q * 255)];
      }
    }

    function mix(a, b, t) {
      const k = Math.max(0, Math.min(1, t));

      return [
        Math.round(a[0] + (b[0] - a[0]) * k),
        Math.round(a[1] + (b[1] - a[1]) * k),
        Math.round(a[2] + (b[2] - a[2]) * k)
      ];
    }

    function screenBox(actor, camera, forward) {
      const actorBox = Array.isArray(actor.box) && actor.box.length >= 6 ? actor.box : null;
      const actorHeight = Number(actor.e?.h) > 0.2 ? Number(actor.e.h) : 1.8;
      const x = Number(actor.pos.x) || 0;
      const y = Number(actor.pos.y) || 0;
      const z = Number(actor.pos.z) || 0;
      const minX = actorBox ? actorBox[0] : x - HALF_WIDTH;
      const minY = actorBox ? actorBox[1] : y + 0.01;
      const minZ = actorBox ? actorBox[2] : z - HALF_WIDTH;
      const maxX = actorBox ? actorBox[3] : x + HALF_WIDTH;
      const maxY = actorBox ? actorBox[4] : y + actorHeight + 0.02;
      const maxZ = actorBox ? actorBox[5] : z + HALF_WIDTH;
      const point = actor.pos.clone();

      corners[0][0] = minX; corners[0][1] = minY; corners[0][2] = minZ;
      corners[1][0] = minX; corners[1][1] = minY; corners[1][2] = maxZ;
      corners[2][0] = minX; corners[2][1] = maxY; corners[2][2] = minZ;
      corners[3][0] = minX; corners[3][1] = maxY; corners[3][2] = maxZ;
      corners[4][0] = maxX; corners[4][1] = minY; corners[4][2] = minZ;
      corners[5][0] = maxX; corners[5][1] = minY; corners[5][2] = maxZ;
      corners[6][0] = maxX; corners[6][1] = maxY; corners[6][2] = minZ;
      corners[7][0] = maxX; corners[7][1] = maxY; corners[7][2] = maxZ;

      let left = Infinity;
      let top = Infinity;
      let right = -Infinity;
      let bottom = -Infinity;

      for (let index = 0; index < 8; index += 1) {
        const corner = corners[index];

        point.set(corner[0], corner[1], corner[2]);

        const dx = point.x - camera.position.x;
        const dy = point.y - camera.position.y;
        const dz = point.z - camera.position.z;

        if (dx * forward.x + dy * forward.y + dz * forward.z <= 0.06) {
          return null;
        }

        point.project(camera);

        if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
          return null;
        }

        const screenX = (point.x * 0.5 + 0.5) * width;
        const screenY = (-point.y * 0.5 + 0.5) * height;

        if (screenX < left) left = screenX;
        if (screenX > right) right = screenX;
        if (screenY < top) top = screenY;
        if (screenY > bottom) bottom = screenY;
      }

      if (!allFinite(left, top, right, bottom) || right - left < 1 || bottom - top < 2) {
        return null;
      }

      return { x1: left, y1: top, x2: right, y2: bottom };
    }

    function drawBox(box, accent, accent2) {
      const x1 = box.x1;
      const y1 = box.y1;
      const x2 = box.x2;
      const y2 = box.y2;
      const boxW = x2 - x1;
      const boxH = y2 - y1;

      if (config.box === 0) {
        const layer = () => {
          gradient(x1, y1 + 0.5, 0.5, boxH - 0.5, accent, accent2);
          gradient(x1, y1, boxW, 0.5, accent, accent2);
          gradient(x2, y1, 0.5, boxH, accent, accent2);
          gradient(x1, y2, boxW + 0.5, 0.5, accent, accent2);
        };

        fill(x1 - 0.5, y1 + 1, 1.5, boxH - 1.5, BLACK, 1);
        fill(x1 - 0.5, y1 - 0.5, boxW + 1.5, 1.5, BLACK, 1);
        fill(x2 - 0.5, y1 + 1, 1.5, boxH, BLACK, 1);
        fill(x1 - 0.5, y2 - 0.5, boxW, 1.5, BLACK, 1);

        if (config.glow) {
          bloom(layer, accent);
        }

        layer();

        return;
      }

      if (config.box === 1) {
        const armX = boxW / 4;
        const armY = boxH / 4;
        const layer = () => {
          gradient(x1, y1 + 0.5, 0.5, armY, accent, accent2);
          gradient(x1, y2 - armY, 0.5, armY, accent, accent2);
          gradient(x1, y1, armX, 0.5, accent, accent2);
          gradient(x2 - armX, y1, armX, 0.5, accent, accent2);
          gradient(x2, y1, 0.5, armY + 0.5, accent, accent2);
          gradient(x2, y2 - armY, 0.5, armY + 0.5, accent, accent2);
          gradient(x1, y2, armX, 0.5, accent, accent2);
          gradient(x2 - armX, y2, armX, 0.5, accent, accent2);
        };

        fill(x1 - 0.5, y1 + 1, 1.5, armY, BLACK, 1);
        fill(x1 - 0.5, y2 - armY - 0.5, 1.5, armY, BLACK, 1);
        fill(x1 - 0.5, y1 - 0.5, armX + 1, 1.5, BLACK, 1);
        fill(x2 - armX - 0.5, y1 - 0.5, armX + 1.5, 1.5, BLACK, 1);
        fill(x2 - 0.5, y1 + 1, 1.5, armY, BLACK, 1);
        fill(x2 - 0.5, y2 - armY - 0.5, 1.5, armY, BLACK, 1);
        fill(x1 - 0.5, y2 - 0.5, armX + 1, 1.5, BLACK, 1);
        fill(x2 - armX - 0.5, y2 - 0.5, armX + 1.5, 1.5, BLACK, 1);

        if (config.glow) {
          bloom(layer, accent);
        }

        layer();
      }
    }

    function drawHealth(actor, box, accent, accent2) {
      if (config.health === 3) {
        return;
      }

      const x1 = box.x1;
      const y1 = box.y1;
      const boxH = box.y2 - box.y1;
      const maxHealth = Math.max(1, Number(actor.maxHealth) || 20);
      const ratio = Math.max(0, Math.min(1, (Number(actor.health) || 0) / maxHealth));
      const offset = (boxH - 2) * (1 - ratio);
      const barHeight = boxH - offset + 0.5;

      fill(x1 - 2.5, y1 - 0.5, 1.5, boxH + 1.5, BLACK, BACKING_ALPHA);

      if (config.health === 0) {
        const color = healthColor(ratio);

        if (config.glow) {
          bloom(() => fill(x1 - 2, y1 + offset, 2, barHeight, color, 1), color);
        }

        fill(x1 - 2, y1 + offset, 0.5, barHeight, color, 1);

        return;
      }

      if (config.health === 1) {
        if (config.glow) {
          bloom(() => fill(x1 - 2, y1 + offset, 2, barHeight, accent, 1), accent);
        }

        fill(x1 - 2, y1 + offset, 0.5, barHeight, accent, 1);

        return;
      }

      const color = mix(accent, accent2, ratio);

      if (config.glow) {
        bloom(() => gradient(x1 - 2, y1 + offset, 2, barHeight, color, accent2), color);
      }

      gradient(x1 - 2, y1 + offset, 0.5, barHeight, color, accent2);
    }

    function drawArmor(actor, box, accent, accent2) {
      if (!config.armor) {
        return;
      }

      const armor = Math.max(0, Math.min(20, Number(actor._entity?.armor) || 0)) / 20;

      if (armor <= 0) {
        return;
      }

      const x1 = box.x1;
      const y2 = box.y2;
      const boxW = box.x2 - box.x1;

      fill(x1 - 0.5, y2 + 1.5, boxW + 1.5, 1.5, BLACK, BACKING_ALPHA);

      if (config.glow) {
        bloom(() => {
          fill(x1 - 0.5, y2 + 1.5, boxW + 1.5, 1.5, BLACK, BACKING_ALPHA);
          gradient(x1, y2 + 2, (boxW + 2) * armor, 0.5, accent, mix(accent, accent2, armor));
        }, accent);
      }

      gradient(x1, y2 + 2, (boxW + 0.5) * armor, 0.5, accent, mix(accent, accent2, armor));
    }

    function draw() {
      if (!ensureOverlay() || !context) {
        return;
      }

      if (width !== Math.round(window.innerWidth) || height !== Math.round(window.innerHeight)) {
        resize();
      }

      context.clearRect(0, 0, width, height);

      if (!bridge.active || !config.enabled) {
        return;
      }

      const screen = window.game?.ui?.screen;

      if (screen && screen.riseBlank !== true) {
        return;
      }

      const gh = bridge.getGH();

      if (!gh?.ready || gh.G.state !== 'playing') {
        return;
      }

      const camera = gh.debug?.gfx?.camera;
      const player = gh.debug?.player;
      const actors = gh.debug?.match?.actors;

      if (!camera || !player?.pos || !Array.isArray(actors)) {
        return;
      }

      const forward = player.pos.clone();

      camera.getWorldDirection(forward);

      const accent = config.color;
      const accent2 = config.color2;

      for (const actor of actors) {
        if (!actor?.pos || actor.alive === false || actor === player) {
          continue;
        }

        if (actor._entity?.invisible === true) {
          continue;
        }

        const type = String(actor.type || 'player');
        const isPlayer = type === 'player' || actor._entity?.xzDummy === true;
        const isAnimal = !isPlayer && ANIMALS.test(type);

        if (isPlayer && !config.player) {
          continue;
        }

        if (isAnimal && !config.animals) {
          continue;
        }

        if (!isPlayer && !isAnimal && !config.mobs) {
          continue;
        }

        if (Number(actor.team) === Number(player.team) && !config.teammates) {
          continue;
        }

        const box = screenBox(actor, camera, forward);

        if (!box) {
          continue;
        }

        drawBox(box, accent, accent2);
        drawHealth(actor, box, accent, accent2);
        drawArmor(actor, box, accent, accent2);
      }
    }

    function frame() {
      window.requestAnimationFrame(frame);

      try {
        draw();
      } catch {

      }
    }

    bridge.onConfig('rise-esp2d', (data) => {
      if (data.type !== 'config') {
        return;
      }

      const pick = (value, fallback) => (Array.isArray(value) && value.length >= 3
        ? value.slice(0, 3).map((entry) => {
          const number = Number(entry);

          return Number.isFinite(number) ? Math.max(0, Math.min(255, Math.round(number))) : 0;
        })
        : fallback);

      config = {
        enabled: Boolean(data.enabled),
        box: Number(data.box) || 0,
        health: Number(data.health) || 0,
        armor: Boolean(data.armor),
        player: data.player !== false,
        invisibles: Boolean(data.invisibles),
        animals: Boolean(data.animals),
        mobs: Boolean(data.mobs),
        teammates: data.teammates !== false,
        glow: Boolean(data.glow),
        color: pick(data.color, config.color),
        color2: pick(data.color2, config.color2)
      };

      if (!config.enabled && context) {
        context.clearRect(0, 0, width, height);
      }
    });

    ensureOverlay();
    window.addEventListener('resize', resize);
    window.requestAnimationFrame(frame);
  }
})();
