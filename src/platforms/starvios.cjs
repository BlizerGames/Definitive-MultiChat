// Lector del chat de Starvios SIN claves ni cuenta.
// La API oficial de Starvios es privada (hay que solicitarla), así que la app abre la página pública del canal
// (starvios.com/live/canal) en una ventana oculta, sin vídeo ni imágenes, y lee los mensajes que muestra.
// Función no oficial: si Starvios cambia su web puede dejar de funcionar hasta que se actualice la app.
'use strict';
const { t: tr, tp } = require('../i18n.cjs');

function parseStarviosChannel(input) {
  let s = String(input || '').trim();
  const m = s.match(/starvios\.com\/(?:live\/)?([^/?#\s]+)/i);
  if (m) s = m[1];
  s = s.replace(/^@/, '').replace(/[/?#].*$/, '').toLowerCase();
  return /^[a-z0-9._-]{2,40}$/.test(s) && !/^(live|apps|earn|auth|terms|privacy|dentro)$/.test(s) ? s : null;
}

const clip = (v, n) => String(v || '').trim().slice(0, n);
function starviosPayloadToMessage(p) {
  const user = clip(p?.user, 80), text = String(p?.text || '').slice(0, 600);
  const base = { platform: 'starvios', user: user || 'Starvios', color: /^#[0-9a-f]{6}$/i.test(p?.color || '') ? p.color : '', timestamp: Date.now(),
    badges: (Array.isArray(p?.badges) ? p.badges : []).slice(0, 8).map(b => ({ cat: 'global', url: /^https:\/\//.test(b?.url || '') ? b.url : '', icon: clip(b?.icon, 3), title: clip(b?.title, 80) })),
    twitchEmotes: (Array.isArray(p?.emotes) ? p.emotes : []).filter(e => /^https:\/\//.test(e?.url || '') && e.start >= 0 && e.end > e.start && e.end <= text.length).map(e => ({ start: e.start, end: e.end, name: clip(e.name, 60), url: e.url, source: 'starvios' })) };
  if (p?.type === 'reward') return { ...base, text, title: ['🎁 ' + tr('Canjea {reward}', { reward: clip(p.reward, 80) || tr('Recompensa') }), clip(p.cost, 12)].filter(Boolean).join(' · '), event: true, eventType: 'reward' };
  if (!text.trim()) return null;
  // Avisos del chat que no son mensajes (seguidores, subs, starvies…): se muestran con el texto de Starvios.
  if (p?.type === 'notice') return { ...base, title: '✨ ' + text.trim().replace(/\s+/g, ' ').slice(0, 200), text: '', twitchEmotes: [], event: true, eventType: 'starviosNotice' };
  return { ...base, text };
}

// --- Actividad del canal (opcional, con la sesión del creador iniciada) ---
// Cada entrada llega como { id, type, username, meta, coins, body, at }, igual que la recibe starvios.com/popout/activity.
function starviosActivityToMessage(a) {
  if (!a || typeof a !== 'object') return null;
  const meta = a.meta && typeof a.meta === 'object' ? a.meta : {}, at = Date.parse(a.at);
  const join = (...parts) => parts.filter(Boolean).join(' · ');
  const make = (eventType, title, text = '', user = '') => ({ platform: 'starvios', id: 'act-' + a.id, user: clip(a.username, 80) || user || tr('Alguien'), color: '', badges: [], title, text: clip(text, 600), event: true, eventType, timestamp: at || Date.now() });
  const months = Number(meta.months) || 1, coins = Number(a.coins) || 0;
  switch (a.type) {
    case 'follow': return make('follow', tr('❤️ Nuevo seguidor'));
    case 'sub': return make('sub', months > 1 ? tr('⭐ {n} suscrito', { n: tp(months, 'mes', 'meses') }) : tr('⭐ Nueva sub'));
    case 'gift_sub': return make('subgift', meta.recipient ? tr('🎁 Regala una sub a {to}', { to: clip(meta.recipient, 80) }) : tr('🎁 Regala una sub'));
    case 'raid': return make('raid', join(tr('🚀 Raid'), tr('con {n} espectadores', { n: Number(meta.viewers) || 0 })));
    case 'starfall': return make('streak', join(tr('🌠 Lluvia de Estrellas'), tr('Nivel {tier}', { tier: Number(meta.level) || 1 })), '', 'Starvios');
    case 'galaxia': return make('streak', tr('🌌 Evento Galaxia'), a.body, 'Starvios');
    default: return coins > 0 ? make('starvies', tr('💰 {n} Starvies', { n: coins.toLocaleString('es-ES') }), a.body) : null;
  }
}

// Lee la página de actividad en otra ventana oculta. La primera respuesta trae las últimas 48 h: solo sirve para saber qué es antiguo.
function createStarviosActivity({ openPage, emit, log = () => {}, onNoSession = () => {}, now = () => Date.now() }) {
  const URL_ACTIVITY = 'https://starvios.com/popout/activity';
  let page = null, timer = null, seen = null, lastOk = 0, noSession = 0;
  function stop() { clearInterval(timer); timer = null; const p = page; page = null; try { p?.destroy(); } catch (_) {} }
  function onPayload(p) {
    if (!page || !p) return;
    if (p.kind === 'starvios-session') {
      noSession = p.ok ? 0 : noSession + 1;
      if (noSession >= 3) { log('starvios: la sesión de la actividad ha caducado'); stop(); onNoSession(); }
      return;
    }
    if (p.kind !== 'starvios-activity' || !Array.isArray(p.items)) return;
    lastOk = now();
    const items = p.items.filter(x => x && x.id != null), first = !seen;
    if (first) { seen = new Set(); log('starvios: actividad conectada'); }
    const fresh = items.filter(x => !seen.has(String(x.id)));
    fresh.forEach(x => seen.add(String(x.id)));
    if (first) return;
    fresh.sort((a, b) => (Date.parse(a.at) || 0) - (Date.parse(b.at) || 0)).forEach(x => { const m = starviosActivityToMessage(x); if (m) emit(m); });
  }
  return {
    start() {
      stop(); seen = null; noSession = 0; lastOk = now();
      page = openPage({ url: URL_ACTIVITY, onPayload, onFail: r => log('starvios: actividad: ' + r) });
      timer = setInterval(() => { if (page && now() - lastOk > 240000) { lastOk = now(); log('starvios: recargando la actividad'); page.reload(); } }, 15000);
      timer.unref?.();
    },
    stop,
    reload() { if (page) page.reload(); },
    get active() { return Boolean(page && seen); },
    _onPayload: onPayload
  };
}
// Avisos del chat que la actividad ya cuenta mejor (para no repetirlos).
const isActivityNotice = m => m.eventType === 'starviosNotice' && /suscri|sigue|seguidor|regalad|donad|starvies|raid/i.test(m.title);

const starviosAdapter = {
  platform: 'starvios',
  name: 'Starvios',
  get inputError() { return tr('Escribe el nombre de tu canal de Starvios (como aparece en starvios.com/live/nombre).'); },
  parseInput(input) { const slug = parseStarviosChannel(input); return slug ? { slug, label: slug } : null; },
  url: x => 'https://starvios.com/live/' + encodeURIComponent(x.slug),
  waitingMessage: x => tr('No se encuentra el chat de Starvios de "{slug}". ¿Está bien escrito el canal? Reintentando…', { slug: x.slug }),
  handle(p, api) { if (p.kind === 'starvios-msg') { const m = starviosPayloadToMessage(p); if (m) api.emit(m); } }
};

module.exports = { starviosActivityToMessage, createStarviosActivity, isActivityNotice, parseStarviosChannel, starviosPayloadToMessage, starviosAdapter };
