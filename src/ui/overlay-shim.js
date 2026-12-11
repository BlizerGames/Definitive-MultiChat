// En OBS no hay Electron: este archivo imita window.blizer con los datos que manda la app por /events,
// así la página reutiliza el mismo renderer.js que el chat principal (emotes, insignias, eventos…).
(() => {
  const init = window.__OVERLAY_INIT || {};
  const handlers = {};
  const filters = [];
  const noop = () => {};
  window.blizer = {
    i18n: () => init.i18n || { lang: 'en', table: {} },
    on: (channel, cb) => { (handlers[channel] = handlers[channel] || []).push(cb); },
    onGlobalClickThrough: cb => setTimeout(() => cb(true), 0), // siempre sigue al último mensaje
    getTwitchUserCard: async () => ({ ok: false }), getConnectionConfig: async () => ({})
  };
  for (const k of ['openSettings', 'closeChat', 'minimizeChat', 'toggleMaximizeChat', 'openExternalUrl', 'openTwitchCard', 'setPositionLock', 'setIgnoreMouse', 'applySettings', 'startWindowOperation', 'updateWindowOperation', 'endWindowOperation']) window.blizer[k] = noop;
  window.overlay = { settings: init.settings || {}, filterMessage: fn => filters.push(fn) };
  const dispatch = (channel, value) => {
    if (channel === 'chat-message' && filters.some(f => !f(value))) return;
    for (const cb of handlers[channel] || []) { try { cb(value); } catch (e) { console.error(e); } }
  };
  window.addEventListener('DOMContentLoaded', () => {
    dispatch('settings-changed', window.overlay.settings);
    for (const e of init.replay || []) dispatch(e.channel, e.value);
    const es = new EventSource('/events');
    es.onmessage = m => {
      let msg; try { msg = JSON.parse(m.data); } catch (_) { return; }
      if (msg.channel === 'reload') return location.reload();
      if (msg.channel === 'overlay-settings') { window.overlay.settings = msg.value; return dispatch('settings-changed', msg.value); }
      dispatch(msg.channel, msg.value);
    };
  });
})();
