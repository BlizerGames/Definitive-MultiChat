// Lector genérico para plataformas que se leen desde su página web pública abierta en una ventana oculta (Kick, TikTok).
// Incluye un guardián que recarga la página si deja de dar señales de vida, para que el chat no se quede congelado.
'use strict';
const { t: tr, tp } = require('../i18n.cjs');

const TIMING = {
  check: 5000,          // cada cuánto se revisa el estado
  beatTimeout: 45000,   // sin latidos de la página → la página está colgada
  wsTimeout: 90000,     // sin tráfico en el WebSocket de la página → conexión muerta
  noChatTimeout: 40000, // tras abrir, tiempo para encontrar el chat
  waitingReload: 60000, // esperando a que empiece el directo: recarga cada minuto
  silentReload: 20 * 60 * 1000, // sin ningún mensaje en este tiempo → recarga preventiva
  minReloadGap: 15000
};

// adapter: { platform, name, parseInput(input) → target|null, url(target), inputError, handle(payload, api), check(state) → null|{ reload, status, message } }
// openPage({ url, onPayload, onFail }) → { reload(), destroy() }
function createWebPageReader({ adapter, openPage, emit, status, log = () => {}, timing = TIMING, now = () => Date.now() }) {
  let page = null, target = null, wanted = false, watchdog = null, failTimer = null, failures = 0;
  const st = {};
  const seen = new Set();
  function reset() {
    const t = now();
    Object.assign(st, { openedAt: t, lastBeat: t, wsAt: 0, hasChat: false, msgAt: t, connected: false, lastReload: t, ended: false });
  }
  const api = {
    emit(msg) {
      if (msg.id) { if (seen.has(msg.id)) return; seen.add(msg.id); if (seen.size > 3000) { let i = 0; for (const k of seen) { if (i++ > 1000) break; seen.delete(k); } } }
      st.msgAt = now();
      // Si llegan mensajes, el chat está funcionando aunque el latido aún no lo haya confirmado.
      if (!st.hasChat) { st.hasChat = true; st.wsAt = Math.max(st.wsAt, st.msgAt); }
      setStatus('connected', `${adapter.name} conectado: ${target.label}`);
      emit(msg);
    },
    log
  };
  function setStatus(s, message) {
    if (s === 'connected') { if (!st.connected) { st.connected = true; failures = 0; status('connected', message); } return; }
    st.connected = false; status(s, message);
  }
  function reload(reason) {
    if (!wanted || !page) return;
    log(`${adapter.platform}: recargando (${reason})`);
    reset(); st.lastReload = now();
    try { page.reload(); } catch (e) { log(`${adapter.platform}: fallo al recargar: ${e.message}`); }
  }
  function onPayload(p) {
    if (!wanted || !p || typeof p !== 'object') return;
    const t = now();
    if (p.kind === 'beat') {
      st.lastBeat = t;
      if (Number(p.wsAt) > 0) st.wsAt = Math.min(t, Number(p.wsAt));
      st.hasChat = Boolean(p.hasChat); st.ended = Boolean(p.ended);
      if (st.hasChat) setStatus('connected', `${adapter.name} conectado: ${target.label}`);
      return;
    }
    adapter.handle(p, api);
  }
  function onFail(reason) {
    if (!wanted) return;
    failures++;
    const wait = Math.min(60000, 3000 * 2 ** Math.min(failures, 5));
    setStatus(failures >= 3 ? 'error' : 'connecting', tr('No se pudo cargar {name} ({reason}). Reintentando en {s} s…', { name: adapter.name, reason: tr(reason), s: Math.round(wait / 1000) }));
    clearTimeout(failTimer);
    failTimer = setTimeout(() => reload('fallo de carga'), wait);
  }
  function check() {
    if (!wanted || !page) return;
    const t = now();
    if (t - st.lastReload < timing.minReloadGap) return;
    if (t - st.lastBeat > timing.beatTimeout) return reload('la página dejó de responder');
    if (st.hasChat) {
      if (st.wsAt && t - st.wsAt > timing.wsTimeout) return reload('sin tráfico en la conexión del chat');
      if (t - st.msgAt > timing.silentReload) return reload('sin mensajes en mucho rato');
      return;
    }
    if (t - st.openedAt > timing.noChatTimeout) {
      setStatus('connecting', adapter.waitingMessage(target, st));
      if (t - st.lastReload > timing.waitingReload) reload('esperando chat');
    }
  }
  return {
    connect(input) {
      const parsed = adapter.parseInput(input);
      if (!parsed) { status('error', adapter.inputError); return false; }
      this.disconnect(true);
      target = parsed; wanted = true; failures = 0; seen.clear(); reset();
      status('connecting', tr('Abriendo el chat de {name}…', { name: adapter.name }));
      log(`${adapter.platform}: conectar ${target.label}`);
      try { page = openPage({ url: adapter.url(target), onPayload, onFail }); }
      catch (e) { page = null; wanted = false; status('error', tr('No se pudo abrir {name}: {error}', { name: adapter.name, error: e.message })); return false; }
      watchdog = setInterval(check, timing.check); watchdog.unref?.();
      return true;
    },
    reconnect() { if (wanted) reload('equipo reanudado'); },
    disconnect(silent) {
      wanted = false; clearInterval(watchdog); watchdog = null; clearTimeout(failTimer);
      const p = page; page = null; try { p?.destroy(); } catch (_) {}
      if (!silent) status('disconnected', tr('{name} desconectado.', { name: adapter.name }));
    },
    // Para pruebas
    _check: check, _state: st
  };
}

module.exports = { TIMING, createWebPageReader };
