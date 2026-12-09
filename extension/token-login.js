(() => {
  'use strict';

  const CHANNEL = 'solstice-token-login';
  const pending = new Map();
  let frame = null;
  let framePromise = null;

  window.addEventListener('message', (event) => {
    if (!frame || event.source !== frame.contentWindow) {
      return;
    }

    const data = event.data;

    if (!data || data.channel !== CHANNEL || data.type !== 'result') {
      return;
    }

    const entry = pending.get(data.id);

    if (!entry) {
      return;
    }

    pending.delete(data.id);
    clearTimeout(entry.timer);
    entry.resolve({
      ok: Boolean(data.ok),
      count: Number(data.count) || 0,
      error: data.error || ''
    });
  });

  function ensureFrame() {
    if (frame) {
      return framePromise;
    }

    frame = document.createElement('iframe');
    frame.src = chrome.runtime.getURL('extension/cookie-writer.html');
    frame.style.cssText = 'position:fixed;left:-9999px;top:-9999px;width:1px;height:1px;border:0;opacity:0;pointer-events:none';
    framePromise = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Cookie 写入器加载超时')), 4000);

      frame.addEventListener('load', () => {
        clearTimeout(timer);
        resolve(frame);
      }, { once: true });
    });
    (document.documentElement || document.body).append(frame);
    return framePromise;
  }

  async function request(cookies, id) {
    let target;

    try {
      target = await ensureFrame();
    } catch (error) {
      return { ok: false, error: String(error?.message || error) };
    }

    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        resolve({ ok: false, error: 'Cookie 写入超时' });
      }, 6000);

      pending.set(id, { resolve, timer });
      target.contentWindow.postMessage({
        channel: CHANNEL,
        type: 'cookies',
        id,
        cookies
      }, '*');
    });
  }

  window.addEventListener('message', async (event) => {
    if (event.source !== window || event.origin !== location.origin) {
      return;
    }

    const data = event.data;

    if (!data || data.channel !== CHANNEL || data.type !== 'cookies') {
      return;
    }

    const result = await request(data.cookies, data.id);

    window.postMessage({
      channel: CHANNEL,
      type: 'result',
      id: data.id,
      ok: Boolean(result.ok),
      count: Number(result.count) || 0,
      error: result.error || ''
    }, location.origin);
  });
})();
