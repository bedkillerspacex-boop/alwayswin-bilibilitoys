(() => {
  'use strict';

  const MODULE = 'CookieLogin';
  const ALWAYSWIN_COOKIE_BASE = 'https://alwayswin.firebounce.today';
  const PENDING_TOAST_KEY = 'solstice_cookie_toast_pending';
  let input = null;
  let busy = false;
  let cancelTimer = 0;
  let audioCtx = null;

  function playSuccessSound() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
      const now = audioCtx.currentTime;
      [880, 1318.5].forEach((freq, idx) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        const start = now + idx * 0.085;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(0.18, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.18);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(start);
        osc.stop(start + 0.19);
      });
    } catch {}
  }

  function cookiesFromToken(token) {
    const lists = [
      token?.cookie_info?.cookies,
      token?.raw?.data?.cookie_info?.cookies,
      token?.raw?.cookie_info?.cookies,
      token?.cookies,
      Array.isArray(token) ? token : null
    ];
    const list = lists.find(Array.isArray);

    if (!list) {
      return [];
    }

    return list
      .filter((cookie) => cookie && typeof cookie.name === 'string' && typeof cookie.value === 'string')
      .map((cookie) => ({
        name: cookie.name,
        value: cookie.value,
        expires: Number(cookie.expires) || 0,
        httpOnly: Boolean(cookie.http_only ?? cookie.httpOnly),
        secure: Boolean(cookie.secure)
      }));
  }

  function domainsFromToken(token) {
    const lists = [
      token?.cookie_info?.domains,
      token?.raw?.data?.cookie_info?.domains,
      token?.raw?.cookie_info?.domains,
      token?.domains
    ];
    const list = lists.find(Array.isArray);
    return list && list.length ? list.filter((domain) => typeof domain === 'string') : ['.bilibili.com'];
  }

  function showNotice(message, isError = false, duration = 4.5, persistForReload = false) {
    if (persistForReload) {
      try {
        sessionStorage.setItem(PENDING_TOAST_KEY, JSON.stringify({
          message: String(message),
          isError: Boolean(isError),
          expiresAt: Date.now() + 8000
        }));
      } catch {}
    }

    document.dispatchEvent(new CustomEvent('solstice:notify', {
      detail: { message, duration }
    }));

    let box = document.getElementById('solstice-cookie-toast');
    if (!box) {
      box = document.createElement('div');
      box.id = 'solstice-cookie-toast';
      box.style.cssText = 'position:fixed;top:24px;left:50%;transform:translateX(-50%);z-index:2147483647;padding:11px 20px;border-radius:10px;font-size:13px;font-weight:700;font-family:"PingFang SC","Microsoft YaHei",system-ui,sans-serif;box-shadow:0 12px 32px rgba(0,0,0,.55);pointer-events:none;transition:opacity .25s;backdrop-filter:blur(8px);';
      (document.documentElement || document.body).appendChild(box);
    } else if (box.parentNode !== (document.documentElement || document.body)) {
      (document.documentElement || document.body).appendChild(box);
    }
    box.style.background = isError ? 'rgba(42,16,20,.96)' : 'rgba(16,32,24,.96)';
    box.style.border = isError ? '1px solid rgba(255,107,107,.6)' : '1px solid rgba(47,224,126,.6)';
    box.style.color = isError ? '#ff8a8a' : '#4ade80';
    box.style.opacity = '1';
    box.textContent = String(message);
    clearTimeout(box._hideTimer);
    box._hideTimer = setTimeout(() => {
      if (box) box.style.opacity = '0';
    }, Math.max(1500, duration * 1000));
  }

  function restorePendingNotice() {
    try {
      const raw = sessionStorage.getItem(PENDING_TOAST_KEY);
      if (!raw) return;
      sessionStorage.removeItem(PENDING_TOAST_KEY);
      const data = JSON.parse(raw);
      if (!data?.message || (data.expiresAt && Date.now() > data.expiresAt)) return;
      const fire = () => showNotice(data.message, Boolean(data.isError), 4.5, false);
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => setTimeout(fire, 150), { once: true });
      } else {
        setTimeout(fire, 150);
      }
    } catch {}
  }

  restorePendingNotice();

  function invalid(message) {
    const module = getMod(MODULE);
    if (module?.on) {
      setModuleOn(module, false);
    }
    showNotice(`[CookieLogin] ${message}`, true, 4.5);
    console.warn(`[CookieLogin] ${message}`);
  }

  function finish() {
    busy = false;
    clearTimeout(cancelTimer);
    cancelTimer = 0;

    if (input) {
      input.remove();
      input = null;
    }
  }

  function writeDirect(cookies) {
    let count = 0;

    for (const cookie of cookies) {
      if (!cookie?.name || !cookie?.value) {
        continue;
      }

      let value = `${cookie.name}=${cookie.value}; path=/; domain=.bilibili.com`;

      if (cookie.expires) {
        value += `; expires=${new Date(cookie.expires * 1000).toUTCString()}`;
      }

      if (cookie.secure) {
        value += '; secure';
      }

      try {
        document.cookie = value;
        count += 1;
      } catch {

      }
    }

    return document.cookie.includes('SESSDATA=')
      ? { ok: true, count }
      : { ok: false, error: 'SESSDATA 写入失败' };
  }

  function sendCookies(cookies) {
    return new Promise((resolve) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const timer = setTimeout(() => {
        cleanup();
        resolve(writeDirect(cookies));
      }, 6000);

      function cleanup() {
        clearTimeout(timer);
        window.removeEventListener('message', listener);
      }

      function listener(event) {
        if (event.source !== window || event.origin !== location.origin) {
          return;
        }

        const data = event.data;

        if (!data || data.channel !== 'solstice-token-login' || data.type !== 'result' || data.id !== id) {
          return;
        }

        cleanup();

        if (data.ok) {
          resolve({ ok: true, count: Number(data.count) || 0 });
          return;
        }

        if (data.error) {
          console.warn(`[CookieLogin] bridge: ${data.error}`);
        }

        resolve(writeDirect(cookies));
      }

      window.addEventListener('message', listener);
      window.postMessage({
        channel: 'solstice-token-login',
        type: 'cookies',
        id,
        cookies
      }, location.origin);
    });
  }

  async function applyTokenData(token) {
    const cookies = cookiesFromToken(token);
    const sessdata = cookies.find((cookie) => cookie.name === 'SESSDATA');

    if (!sessdata || !sessdata.value) {
      invalid('缺少 SESSDATA');
      return false;
    }

    if (sessdata.expires && sessdata.expires * 1000 <= Date.now()) {
      invalid('SESSDATA 已过期');
      return false;
    }

    const domains = domainsFromToken(token);
    for (const cookie of cookies) {
      cookie.domains = domains;
    }

    const result = await sendCookies(cookies);

    if (!result.ok) {
      invalid(result.error || 'Cookie 写入失败');
      return false;
    }

    console.info(`[CookieLogin] Cookie 写入成功 (${result.count} 条)`);
    return true;
  }

  function formatQuotaText(quota) {
    if (!quota || typeof quota !== 'object') return '';
    return `（额度 5m:${quota.used5m ?? 0}/${quota.max5m ?? 18} · 1h:${quota.used1h ?? 0}/${quota.max1h ?? 90} · 24h:${quota.used1d ?? 0}/${quota.max1d ?? 120}）`;
  }

  async function load(file) {
    if (!file || busy) {
      return;
    }

    busy = true;
    let text;

    try {
      text = await file.text();
    } catch {
      invalid('文件读取失败');
      finish();
      return;
    }

    let token;

    try {
      token = JSON.parse(text);
    } catch {
      invalid('JSON 解析失败');
      finish();
      return;
    }

    const ok = await applyTokenData(token);
    finish();
    if (ok) {
      playSuccessSound();
      showNotice('Cookie 登录成功！', false, 4.5, true);
      setTimeout(() => location.reload(), 650);
    }
  }

  async function claimAlwaysWinCookie(checkLive = false) {
    if (busy) {
      return;
    }

    const ircToken = String(window.__alwayswinIrcToken || '').trim();
    if (!ircToken) {
      invalid('请先在 IRC 模块登录 AlwaysWin 账号');
      return;
    }

    busy = true;
    showNotice('正在获取 AlwaysWin IRC Cookie...', false, 3);
    try {
      const claimRes = await fetch(`${ALWAYSWIN_COOKIE_BASE}/cookie/api/claim`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${ircToken}`
        },
        body: JSON.stringify({ checkLive: Boolean(checkLive) })
      });
      const claimData = await claimRes.json().catch(() => null);
      if (!claimRes.ok || !claimData?.ok || !claimData?.downloadUrl) {
        invalid(claimData?.error || `AlwaysWin Cookie 获取失败 (${claimRes.status})`);
        return;
      }

      const dlRes = await fetch(`${ALWAYSWIN_COOKIE_BASE}${claimData.downloadUrl}`, {
        cache: 'no-store'
      });
      if (!dlRes.ok) {
        invalid(`Cookie 下载失败 (${dlRes.status})`);
        return;
      }

      const token = await dlRes.json();
      const ok = await applyTokenData(token);
      if (ok) {
        playSuccessSound();
        const quotaText = formatQuotaText(claimData.quota);
        showNotice(`Cookie 登录成功${quotaText}`, false, 4.5, true);
        setTimeout(() => location.reload(), 650);
      }
    } catch (error) {
      invalid(error?.message || 'AlwaysWin Cookie 请求失败');
    } finally {
      finish();
    }
  }

  function pick() {
    if (busy) {
      return;
    }

    if (input) {
      input.remove();
      input = null;
    }

    let selected = false;
    input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.style.display = 'none';
    input.addEventListener('change', () => {
      selected = true;
      clearTimeout(cancelTimer);
      cancelTimer = 0;
      const file = input?.files?.[0];

      if (!file) {
        invalid('没有选择文件');
        finish();
        return;
      }

      load(file);
    });
    input.addEventListener('cancel', () => {
      clearTimeout(cancelTimer);
      cancelTimer = setTimeout(() => {
        if (selected || busy) {
          return;
        }

        invalid('没有选择文件');
        finish();
      }, 800);
    });
    document.body.append(input);

    try {
      input.click();
    } catch {
      invalid('无法打开文件选择器');
      finish();
    }
  }

  function handleSubActions() {
    const module = typeof getMod === 'function' ? getMod(MODULE) : null;
    if (!module) {
      return;
    }

    if (module.on) {
      module.on = false;
      module.anim = 0;
      module.animList = 0;
    }

    const importBtn = module.settings.find((entry) => entry.n === 'Import JSON File');
    if (importBtn && importBtn.v) {
      importBtn.v = 0;
      pick();
      return;
    }

    const ircBtn = module.settings.find((entry) => entry.n === 'AlwaysWin IRC Cookie');
    if (ircBtn && ircBtn.v) {
      ircBtn.v = 0;
      const checkLive = Boolean(module.settings.find((entry) => entry.n === 'Check Live')?.v);
      void claimAlwaysWinCookie(checkLive);
    }
  }

  document.addEventListener('solstice:module-toggle', (event) => {
    const detail = event.detail;

    if (detail?.name !== MODULE) {
      return;
    }

    const module = typeof getMod === 'function' ? getMod(MODULE) : null;
    if (module) {
      module.on = false;
      module.anim = 0;
      module.animList = 0;
    }
  });

  register({
    name: MODULE,
    desc: 'Injects Bilibili login cookies from a JSON file or AlwaysWin IRC.',
    cat: 'Misc',
    nm: { l: 'cookielogin', ls: 'cookie login', n: 'CookieLogin', ns: 'Cookie Login' },
    disp: '',
    settings: [
      { t: 'b', n: 'Import JSON File', d: 'Select a local Bilibili Cookie JSON file to log in.', v: 0 },
      { t: 'b', n: 'AlwaysWin IRC Cookie', d: 'Claim 1 Bilibili Cookie using your logged-in AlwaysWin IRC account.', v: 0 },
      { t: 'b', n: 'Check Live', d: 'Verify Bilibili login status before claiming (costs 2x quota).', v: 0 }
    ],
    defaultOn: false,
    onInit(mod) {
      mod.on = false;
    },
    onRender: handleSubActions,
    onEnable() {}
  });
})();

