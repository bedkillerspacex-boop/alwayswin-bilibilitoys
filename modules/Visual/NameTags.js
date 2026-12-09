(() => {
  'use strict';

  /* NameTags：在玩家头顶绘制名称标签
     - 队友：绿色（#40ff70）
     - 敌人：红色（#ff4848）
     - IRC 用户：蓝色（#409cff），格式为 [ircname]name */

  const CHANNEL = 'solstice-nametags';
  const GAME_ORIGIN = 'https://www.bilibilitoy.com';
  const gamePrefix = () => (document.documentElement?.getAttribute('data-solstice-game') === 'potatoepic' || location.pathname.includes('/potatoepic/')) ? '/toy/potatoepic/' : '/toy/golden-hour/';
  const MIN_SEND_INTERVAL_MS = 100;
  const HEARTBEAT_MS = 500;

  if (location.hostname === 'www.bilibilitoy.com' && (location.pathname.startsWith('/toy/golden-hour/') || location.pathname.startsWith('/toy/potatoepic/'))) {
    bootGame();
    return;
  }

  let lastSentKey = '';
  let lastSentAt = 0;

  function findGameFrame() {
    for (const frame of document.querySelectorAll('iframe')) {
      if (frame.src.startsWith(`${GAME_ORIGIN}${gamePrefix()}`)) {
        return frame;
      }
    }

    return null;
  }

  function setting(module, name, fallback) {
    const entry = module.settings.find((s) => s.n === name);
    return entry ? entry.v : fallback;
  }

  function syncConfig() {
    const module = getMod('NameTags');

    if (!module) {
      return;
    }

    const now = performance.now();

    if (now - lastSentAt < MIN_SEND_INTERVAL_MS) {
      return;
    }

    const config = {
      channel: CHANNEL,
      type: 'config',
      enabled: Boolean(module.on),
      local: Boolean(setting(module, 'Show Self', false)),
      friends: Boolean(setting(module, 'Show Friends', true)),
      enemies: Boolean(setting(module, 'Show Enemies', true)),
      ignoreBots: Boolean(setting(module, 'Ignore Bots', true)),
      health: Boolean(setting(module, 'Show Health', true)),
      distance: Boolean(setting(module, 'Show Distance', true)),
      weapon: Boolean(setting(module, 'Show Weapon', true)),
      reload: Boolean(setting(module, 'Show Reload', true)),
      scale: Math.max(0.6, Math.min(2, Number(setting(module, 'Scale', 1)) || 1))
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
    name: 'NameTags',
    desc: 'Draws player name tags above heads (Green: Teammate, Red: Enemy, Blue: IRC).',
    cat: 'Visual',
    nm: { l: 'nametags', ls: 'name tags', n: 'NameTags', ns: 'Name Tags' },
    disp: '',
    settings: [
      { t: 'b', n: 'Show Self', d: 'Render a name tag above your own player.', v: 0 },
      { t: 'b', n: 'Show Friends', d: 'Render name tags above teammates.', v: 1 },
      { t: 'b', n: 'Show Enemies', d: 'Render name tags above non-IRC enemies.', v: 1 },
      { t: 'b', n: 'Ignore Bots', d: 'Hide name tags above bots and NPCs.', v: 1 },
      { t: 'b', n: 'Show Health', d: 'Show health bar under the name tag.', v: 1 },
      { t: 'b', n: 'Show Distance', d: 'Show distance in meters next to the name.', v: 1 },
      { t: 'b', n: 'Show Weapon', d: 'Show current weapon icon on name tags.', v: 1 },
      { t: 'b', n: 'Show Reload', d: 'Show reloading indicator when a player is reloading.', v: 1 },
      { t: 'n', n: 'Scale', d: 'Text scale multiplier.', v: 1.0, min: 0.6, max: 2.0, step: 0.05 }
    ],
    onRender: syncConfig,
    onEnable() {}
  });

  function bootGame() {
    let attempts = 0;

    function start() {
      const bridge = window.SolsticeGame;

      if (!bridge) {
        if (attempts++ < 100) {
          setTimeout(start, 25);
        }

        return;
      }

      installGame(bridge);
    }

    start();
  }

  function installGame(bridge) {
    const FRIEND_COLOR = '#40ff70';
    const ENEMY_COLOR = '#ff4848';
    const IRC_COLOR = '#409cff';

    let config = {
      enabled: false,
      local: false,
      friends: true,
      enemies: true,
      ignoreBots: true,
      health: true,
      distance: true,
      weapon: true,
      reload: true,
      scale: 1
    };

    let overlayCanvas = null;
    let overlayCtx = null;
    let overlayWidth = 0;
    let overlayHeight = 0;
    let overlayDpr = 1;
    let hadContent = false;
    let renderHookInstalled = false;

    function ensureOverlay() {
      if (overlayCanvas && overlayCtx) {
        if (!overlayCanvas.isConnected && document.documentElement) {
          document.documentElement.append(overlayCanvas);
        }

        return overlayCanvas.isConnected;
      }

      if (!document.documentElement) {
        return false;
      }

      overlayCanvas = document.createElement('canvas');
      overlayCanvas.id = 'solstice-nametags-overlay';
      overlayCanvas.setAttribute('aria-hidden', 'true');
      overlayCanvas.style.cssText = [
        'position: fixed',
        'inset: 0',
        'display: block',
        'width: 100vw',
        'height: 100vh',
        'pointer-events: none',
        'z-index: 2147483647'
      ].join(';');

      document.documentElement.append(overlayCanvas);
      overlayCtx = overlayCanvas.getContext('2d');
      resizeCanvas();
      return Boolean(overlayCtx);
    }

    function resizeCanvas() {
      if (!overlayCanvas || !overlayCtx) {
        return;
      }

      const dprCap = Number(bridge.maxDpr) > 0 ? Number(bridge.maxDpr) : 2;
      const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
      const width = Math.max(1, window.innerWidth);
      const height = Math.max(1, window.innerHeight);
      const pixelWidth = Math.round(width * dpr);
      const pixelHeight = Math.round(height * dpr);

      if (overlayCanvas.width !== pixelWidth || overlayCanvas.height !== pixelHeight) {
        overlayCanvas.width = pixelWidth;
        overlayCanvas.height = pixelHeight;
      }

      overlayCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      overlayWidth = width;
      overlayHeight = height;
      overlayDpr = dpr;
    }

    function clearOverlay() {
      if (!overlayCtx || !hadContent) {
        return;
      }

      overlayCtx.clearRect(0, 0, overlayWidth, overlayHeight);
      hadContent = false;
    }

    let lastOverlayDrawAt = 0;

    function draw() {
      if (!config.enabled || bridge.uiOpen) {
        clearOverlay();
        return;
      }

      const minInterval = Number(bridge.overlayMinIntervalMs) || 0;

      if (minInterval > 0) {
        const now = performance.now();
        if (now - lastOverlayDrawAt < minInterval - 1) {
          return;
        }
        lastOverlayDrawAt = now;
      }

      if (!ensureOverlay()) {
        return;
      }

      const dprCap = Number(bridge.maxDpr) > 0 ? Number(bridge.maxDpr) : 2;

      if (
        window.innerWidth !== overlayWidth ||
        window.innerHeight !== overlayHeight ||
        Math.min(window.devicePixelRatio || 1, dprCap) !== overlayDpr
      ) {
        resizeCanvas();
      }

      clearOverlay();

      const gh = bridge.getGH();

      if (!gh?.ready || gh.G.state !== 'playing') {
        return;
      }

      const debug = gh.debug;
      const camera = debug?.gfx?.camera;
      const player = debug?.player;
      const actors = debug?.match?.actors;

      if (!camera || !player?.pos || !Array.isArray(actors)) {
        return;
      }

      const renderTags = () => {
        const point = player.pos.clone();
        const forward = player.pos.clone();
        camera.getWorldDirection(forward);
        const width = overlayWidth;
        const height = overlayHeight;
        const irc = typeof bridge.getFeature === 'function' ? bridge.getFeature('irc') : null;
        const anticheat = typeof bridge.getFeature === 'function' ? bridge.getFeature('anticheat') : null;
        const rawSnap = bridge.getRawSnapshot?.();
        const snapById = new Map();
        if (Array.isArray(rawSnap?.players)) {
          for (const sp of rawSnap.players) {
            if (sp && sp.id != null) {
              snapById.set(String(sp.id), sp);
            }
          }
        }
        const fontSize = Math.round(13 * config.scale);

        function drawWeaponIcon(weapon, ix, iy, sc, iconColor) {
          const w = String(weapon || '').toLowerCase();
          overlayCtx.save();
          overlayCtx.translate(ix, iy);
          overlayCtx.scale(sc, sc);
          overlayCtx.fillStyle = iconColor;
          if (w === 'pistol' || w.includes('strix')) {
            overlayCtx.fillRect(0, 2, 11, 3);
            overlayCtx.fillRect(1, 5, 3, 5);
          } else if (w === 'smg' || w === 'vector' || w.includes('vesper') || w.includes('vector')) {
            overlayCtx.fillRect(0, 2, 13, 3.5);
            overlayCtx.fillRect(2, 5.5, 2.5, 4);
            overlayCtx.fillRect(7, 5.5, 2, 4.5);
          } else if (w === 'shotgun' || w.includes('m12')) {
            overlayCtx.fillRect(0, 2.5, 16, 2.5);
            overlayCtx.fillRect(4, 5, 6, 2);
            overlayCtx.fillRect(0, 4.5, 3.5, 3.5);
          } else if (w === 'm200' || w === 'mk14' || w.includes('m200') || w.includes('mk14')) {
            overlayCtx.fillRect(0, 2.5, 18, 2.5);
            overlayCtx.fillRect(5, 0.5, 6, 1.5);
            overlayCtx.fillRect(3, 5, 2.5, 4);
          } else {
            // ar / rpk / acr / scar
            overlayCtx.fillRect(0, 2.5, 16, 3);
            overlayCtx.fillRect(2, 5.5, 2.5, 4);
            overlayCtx.fillRect(7, 5.5, 2.5, 4.5);
            overlayCtx.fillRect(13, 1.5, 3, 1.5);
          }
          overlayCtx.restore();
        }

        overlayCtx.font = `600 ${fontSize}px system-ui, -apple-system, sans-serif`;
        overlayCtx.textAlign = 'center';
        overlayCtx.textBaseline = 'middle';

        for (const actor of actors) {
          if (!actor?.pos || actor.alive === false || actor.isK9) {
            continue;
          }

          const isSelf = actor === player;
          const isFriend = !isSelf && Number(actor.team) === Number(player.team);
          const isBot = Boolean(actor.isBot || (actor._entity && actor._entity.type && actor._entity.type !== 'player'));
          const ircInfo = irc && typeof irc.getIrcInfo === 'function' ? irc.getIrcInfo(actor) : null;

          if (isSelf && !config.local) {
            continue;
          }

          if (config.ignoreBots && isBot && !ircInfo) {
            continue;
          }

          if (isFriend && !config.friends && !ircInfo) {
            continue;
          }

          if (!isSelf && !isFriend && !config.enemies && !ircInfo) {
            continue;
          }

          bridge.headPoint(actor, point);
          point.y += 0.34;

          const dx = point.x - camera.position.x;
          const dy = point.y - camera.position.y;
          const dz = point.z - camera.position.z;

          if (dx * forward.x + dy * forward.y + dz * forward.z <= 0.1) {
            continue;
          }

          point.project(camera);

          if (
            !Number.isFinite(point.x) ||
            !Number.isFinite(point.y) ||
            !Number.isFinite(point.z) ||
            point.z < -1 ||
            point.z > 1
          ) {
            continue;
          }

          const sx = (point.x * 0.5 + 0.5) * width;
          const sy = (-point.y * 0.5 + 0.5) * height;
          const baseName = actor.name || (isFriend ? 'Teammate' : 'Enemy');
          const distMeters = Math.round(Math.hypot(actor.pos.x - player.pos.x, actor.pos.y - player.pos.y, actor.pos.z - player.pos.z));
          const snapP = actor.id != null ? snapById.get(String(actor.id)) : null;
          const weaponName = snapP?.weapon || actor.weapon || '';
          const isReloading = Boolean(snapP && snapP.reload > 0);
          const acInfo = anticheat && typeof anticheat.getInfo === 'function' ? anticheat.getInfo(actor) : null;
          const acTag = acInfo ? `[CHEATER: ${acInfo.reasons.join('/')}] ` : '';
          const ircTag = ircInfo ? `[${ircInfo.ircName}]` : '';
          const namePart = `${acTag}${ircTag}${baseName}`;
          const label = config.distance && !isSelf ? `${namePart} ${distMeters}m` : namePart;
          const color = acInfo ? '#ff9f1c' : ircInfo ? IRC_COLOR : (isFriend || isSelf) ? FRIEND_COLOR : ENEMY_COLOR;
          const padX = 6 * config.scale;
          const iconW = config.weapon && weaponName ? 18 * config.scale : 0;
          const rldText = config.reload && isReloading ? 'RLD' : '';
          const rldW = rldText ? (overlayCtx.measureText(rldText).width + 8 * config.scale) : 0;
          const ptText = ircInfo ? 'PT' : '';
          const ptW = ptText ? (overlayCtx.measureText(ptText).width + 8 * config.scale) : 0;
          const barH = config.health ? Math.max(2, Math.round(3 * config.scale)) : 0;
          const boxH = fontSize + 6 * config.scale + (barH ? barH + 2 : 0);
          const textW = overlayCtx.measureText(label).width;
          const contentW = textW + (iconW ? iconW + 4 * config.scale : 0) + (rldW ? rldW + 4 * config.scale : 0) + (ptW ? ptW + 4 * config.scale : 0);
          const boxW = Math.max(contentW + padX * 2, 42 * config.scale);
          const boxX = sx - boxW * 0.5;
          const boxY = sy - boxH * 0.5;
          const centerY = boxY + (fontSize + 6 * config.scale) * 0.5 + 0.5;

          overlayCtx.fillStyle = 'rgba(10, 12, 18, 0.72)';
          overlayCtx.fillRect(boxX, boxY, boxW, boxH);
          overlayCtx.strokeStyle = color;
          overlayCtx.lineWidth = 1;
          overlayCtx.strokeRect(boxX, boxY, boxW, boxH);

          let cursorX = boxX + padX;
          if (iconW > 0) {
            drawWeaponIcon(weaponName, cursorX, centerY - 5 * config.scale, config.scale, color);
            cursorX += iconW + 4 * config.scale;
          }

          overlayCtx.save();
          overlayCtx.textAlign = 'left';
          overlayCtx.fillStyle = color;
          overlayCtx.fillText(label, cursorX, centerY);
          overlayCtx.restore();
          cursorX += textW;

          if (rldW > 0) {
            const rx = cursorX + 4 * config.scale;
            const rh = fontSize + 2 * config.scale;
            const ry = centerY - rh * 0.5;
            overlayCtx.fillStyle = 'rgba(245, 158, 11, 0.28)';
            overlayCtx.fillRect(rx, ry, rldW, rh);
            overlayCtx.fillStyle = '#fbbf24';
            overlayCtx.fillText(rldText, rx + rldW * 0.5, centerY);
            cursorX = rx + rldW;
          }

          if (ptW > 0) {
            const px = cursorX + 4 * config.scale;
            const ph = fontSize + 2 * config.scale;
            const py = centerY - ph * 0.5;
            const ptOn = Boolean(ircInfo.protect);
            overlayCtx.fillStyle = ptOn ? 'rgba(64, 255, 112, 0.2)' : 'rgba(255, 72, 72, 0.22)';
            overlayCtx.fillRect(px, py, ptW, ph);
            overlayCtx.fillStyle = ptOn ? FRIEND_COLOR : ENEMY_COLOR;
            overlayCtx.fillText(ptText, px + ptW * 0.5, centerY);
          }

          hadContent = true;

          if (config.health) {
            const hp = Math.max(0, Math.min(100, Number(actor.health ?? 100)));
            const ratio = hp / 100;
            const barY = boxY + boxH - barH - 1;
            const barInnerW = boxW - 2;
            overlayCtx.fillStyle = 'rgba(0, 0, 0, 0.6)';
            overlayCtx.fillRect(boxX + 1, barY, barInnerW, barH);
            overlayCtx.fillStyle = hp > 60 ? '#4ade80' : hp > 30 ? '#facc15' : '#ef4444';
            overlayCtx.fillRect(boxX + 1, barY, barInnerW * ratio, barH);
          }
        }
      };

      const thirdPerson = typeof bridge.getFeature === 'function' ? bridge.getFeature('thirdperson') : null;

      if (thirdPerson && typeof thirdPerson.withCamera === 'function') {
        thirdPerson.withCamera(camera, renderTags);
      } else {
        renderTags();
      }
    }

    const hookedGfx = new WeakSet();

    function installRenderHook() {
      if (bridge.game === 'potatoepic') {
        return;
      }

      const gfx = bridge.getGH()?.debug?.gfx;

      if (!gfx || typeof gfx.render !== 'function' || hookedGfx.has(gfx) || gfx.render.__solsticeNameTagsWrapped) {
        return;
      }

      hookedGfx.add(gfx);
      const originalRender = gfx.render;
      const wrappedRender = function wrappedNameTagsRender(...args) {
        const result = originalRender.apply(this, args);

        try {
          draw();
        } catch {

        }

        return result;
      };

      Object.defineProperty(wrappedRender, '__solsticeNameTagsWrapped', { value: true });
      gfx.render = wrappedRender;
      renderHookInstalled = true;
    }

    function fallbackDrawLoop() {
      const potato = bridge.game === 'potatoepic';
      if (!potato && renderHookInstalled) {
        return;
      }

      window.requestAnimationFrame(fallbackDrawLoop);

      if (potato || !renderHookInstalled) {
        try {
          draw();
        } catch {

        }
      }
    }

    bridge.onConfig(CHANNEL, (data) => {
      if (data.type !== 'config') {
        return;
      }

      config = {
        enabled: Boolean(data.enabled),
        local: Boolean(data.local),
        friends: data.friends !== false,
        enemies: data.enemies !== false,
        ignoreBots: data.ignoreBots !== false,
        health: data.health !== false,
        distance: data.distance !== false,
        weapon: data.weapon !== false,
        reload: data.reload !== false,
        scale: Math.max(0.6, Math.min(2, Number(data.scale) || 1))
      };

      if (!config.enabled) {
        clearOverlay();
      }
    });

    bridge.onReset(() => {
      clearOverlay();
    });

    window.addEventListener('resize', resizeCanvas);
    installRenderHook();
    setInterval(installRenderHook, 500);
    window.requestAnimationFrame(fallbackDrawLoop);
  }
})();
