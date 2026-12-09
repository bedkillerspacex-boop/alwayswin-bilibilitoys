(() => {
  'use strict';

  const CHANNEL = 'solstice-token-login';

  function cookieUrl(domain) {
    return `https://${String(domain || '.bilibili.com').replace(/^\./, '')}/`;
  }

  async function write(cookies) {
    if (typeof chrome === 'undefined' || !chrome.cookies) {
      return { ok: false, error: 'cookies 权限不可用' };
    }

    if (!Array.isArray(cookies) || !cookies.length) {
      return { ok: false, error: '没有可用的 Cookie' };
    }

    let count = 0;
    let sessdata = false;

    for (const cookie of cookies) {
      if (!cookie || typeof cookie.name !== 'string' || typeof cookie.value !== 'string') {
        continue;
      }

      const domains = Array.isArray(cookie.domains) && cookie.domains.length
        ? cookie.domains
        : ['.bilibili.com'];

      for (const domain of domains) {
        try {
          const details = {
            url: cookieUrl(domain),
            name: cookie.name,
            value: cookie.value,
            path: '/',
            secure: Boolean(cookie.secure),
            httpOnly: Boolean(cookie.httpOnly)
          };

          if (domain) {
            details.domain = domain;
          }

          if (Number.isFinite(Number(cookie.expires)) && Number(cookie.expires) > 0) {
            details.expirationDate = Number(cookie.expires);
          }

          await chrome.cookies.set(details);
          count += 1;

          if (cookie.name === 'SESSDATA') {
            sessdata = true;
          }
        } catch {

        }
      }
    }

    if (!count || !sessdata) {
      return { ok: false, error: 'Cookie 写入失败' };
    }

    return { ok: true, count };
  }

  window.addEventListener('message', async (event) => {
    if (event.source !== window.parent) {
      return;
    }

    const data = event.data;

    if (!data || data.channel !== CHANNEL || data.type !== 'cookies') {
      return;
    }

    let result;

    try {
      result = await write(data.cookies);
    } catch (error) {
      result = { ok: false, error: String(error?.message || error) };
    }

    window.parent.postMessage({
      channel: CHANNEL,
      type: 'result',
      id: data.id,
      ok: Boolean(result?.ok),
      count: Number(result?.count) || 0,
      error: result?.error || ''
    }, '*');
  });
})();
