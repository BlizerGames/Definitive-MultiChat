// Ajustes propios del chat para OBS (independientes del chat principal).
(() => {
  const panel = document.getElementById('panel');
  const messages = document.getElementById('messages');
  const body = document.body;
  let s = window.overlay.settings || {};
  const num = (v, min, max, def) => { const n = Number(v); return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : def; };

  window.overlay.filterMessage(m => {
    if (m.event && s.showEvents === false) return false;
    if (s.hideCommands && !m.event && /^\s*!/.test(String(m.text || ''))) return false;
    return true;
  });

  function apply(v) {
    s = v || s;
    const w = num(s.width, 0, 4000, 0), h = num(s.height, 0, 4000, 0);
    body.style.setProperty('--ov-width', w ? `${w}px` : '100%');
    body.style.setProperty('--ov-height', h ? `${h}px` : '100%');
    const fs = num(s.fontSize, 8, 64, 18);
    panel.style.setProperty('--chat-font-size', `${fs}px`);
    panel.style.setProperty('--name-font-size', `${fs + 1}px`);
    messages.style.setProperty('--message-spacing', `${num(s.messageSpacing, 0, 60, 6)}px`);
    panel.dataset.solid = num(s.opacity, 0, 100, 0) > 0 ? 'on' : 'off';
    body.classList.toggle('text-shadow', s.textShadow !== false);
    body.classList.toggle('no-anim', s.animation === false);
    body.classList.toggle('no-lines', s.separators === false);
    body.dataset.font = String(s.font || 'default');
    body.dataset.align = s.align === 'top' ? 'top' : 'bottom';
  }
  window.blizer.on('settings-changed', apply);

  // Ocultar cada mensaje pasados X segundos (0 = nunca).
  new MutationObserver(list => {
    const sec = num(s.hideAfter, 0, 3600, 0);
    if (!sec) return;
    for (const r of list) for (const n of r.addedNodes) {
      if (!n.classList || !n.classList.contains('live-msg')) continue;
      setTimeout(() => { n.classList.add('fade-out'); setTimeout(() => n.remove(), 700); }, sec * 1000);
    }
  }).observe(messages, { childList: true });
})();
