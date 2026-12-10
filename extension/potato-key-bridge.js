(() => {
  'use strict';

  const PARENT_ORIGIN = 'https://www.bilibili.com';
  const CHANNEL = 'solstice-key';

  if (window.self === window.top) {
    return;
  }

  const seen = new WeakSet();

  function postBoth(payload) {
    const targets = window.top && window.top !== window.parent
      ? [window.parent, window.top]
      : [window.parent];

    for (const target of targets) {
      try {
        target.postMessage({ ...payload, channel: CHANNEL }, PARENT_ORIGIN);
        target.postMessage({ ...payload, channel: 'rise-key' }, PARENT_ORIGIN);
      } catch {

      }
    }
  }

  function forwardKey(type, event) {
    if (seen.has(event)) {
      return;
    }

    seen.add(event);

    if (type === 'down' && (event.key === 'Insert' || event.key === 'Escape')) {
      if (event.repeat) {
        return;
      }

      postBoth({
        type: 'key',
        key: event.key,
        keyCode: event.keyCode
      });

      return;
    }

    if (type === 'down' && event.repeat) {
      return;
    }

    postBoth({
      type,
      code: event.code || event.key,
      key: event.key,
      ctrl: Boolean(event.ctrlKey),
      alt: Boolean(event.altKey),
      shift: Boolean(event.shiftKey),
      meta: Boolean(event.metaKey)
    });
  }

  function forwardMouse(type, event) {
    if (event.button !== 1 && event.button !== 3 && event.button !== 4) {
      return;
    }

    const code = event.button === 1 ? 'Mouse3' : event.button === 3 ? 'Mouse4' : 'Mouse5';
    postBoth({
      type,
      code,
      key: code,
      ctrl: Boolean(event.ctrlKey),
      alt: Boolean(event.altKey),
      shift: Boolean(event.shiftKey),
      meta: Boolean(event.metaKey)
    });
  }

  const onDown = (e) => forwardKey('down', e);
  const onUp = (e) => forwardKey('up', e);
  const onMouseDown = (e) => forwardMouse('down', e);
  const onMouseUp = (e) => forwardMouse('up', e);

  window.addEventListener('keydown', onDown, true);
  document.addEventListener('keydown', onDown, true);
  window.addEventListener('keyup', onUp, true);
  document.addEventListener('keyup', onUp, true);
  window.addEventListener('mousedown', onMouseDown, true);
  document.addEventListener('mouseup', onMouseUp, true);
})();
