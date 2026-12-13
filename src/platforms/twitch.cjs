// Lector de chat de Twitch SIN claves ni OAuth: conexión IRC anónima de solo lectura.
// Twitch permite entrar con un nick "justinfanNNNN" y la contraseña pública "SCHMOOPIIE".
'use strict';
const { t: tr, tp } = require('../i18n.cjs');

function parseTags(raw) {
  const tags = {};
  for (const part of raw.split(';')) { const i = part.indexOf('='); if (i >= 0) tags[part.slice(0, i)] = part.slice(i + 1); }
  return tags;
}
// Los tags IRC escapan espacios y punto y coma.
function unescapeTag(v) {
  return String(v || '').replace(/\\(.)/g, (_, c) => ({ s: ' ', ':': ';', r: '\r', n: '\n', '\\': '\\' }[c] ?? c));
}

function parsePrivmsg(line) {
  const m = line.match(/^@([^ ]+) :([^!]+)!([^ ]+) PRIVMSG #([^ ]+) :(.*)$/);
  if (!m) return null;
  const tags = parseTags(m[1]);
  const originalText = m[5];
  const bits = Number(tags.bits || 0);
  const bitsPrefix = '';
  const text = originalText;
  const twitchEmotes = [];
  // Twitch da las posiciones en caracteres Unicode (code points), pero JavaScript cuenta en UTF-16:
  // sin esta conversión, un emoji antes de un emote desplazaba la imagen y cortaba el texto.
  const offsets = [0];
  for (const ch of originalText) offsets.push(offsets[offsets.length - 1] + ch.length);
  for (const group of (tags.emotes || '').split('/')) {
    if (!group) continue;
    const at = group.indexOf(':'); if (at < 1) continue;
    const id = group.slice(0, at);
    for (const range of group.slice(at + 1).split(',')) {
      const r = range.match(/^(\d+)-(\d+)$/); if (!r) continue;
      const cpStart = Number(r[1]), cpEnd = Number(r[2]) + 1;
      if (cpEnd >= offsets.length || cpEnd <= cpStart) continue;
      const s16 = offsets[cpStart], e16 = offsets[cpEnd];
      twitchEmotes.push({ start: s16 + bitsPrefix.length, end: e16 + bitsPrefix.length, name: originalText.slice(s16, e16), url: `https://static-cdn.jtvnw.net/emoticons/v2/${id}/default/dark/2.0`, source: 'twitch' });
    }
  }
  const msg = { platform: 'twitch', user: tags['display-name'] || m[2], login: m[2], color: tags.color || '', text, channel: m[4].toLowerCase(), twitchEmotes, timestamp: Number(tags['tmi-sent-ts']) || Date.now(),
    userId: tags['user-id'] || '', roomId: tags['room-id'] || '', sourceRoomId: tags['source-room-id'] || '', sourceId: tags['source-id'] || '', badges: parseBadges(tags['source-badges'] || tags.badges) };
  // Sin API no se puede saber el nombre de la recompensa, pero IRC marca los canjes con texto.
  if (bits > 0) { msg.event = true; msg.eventType = 'bits'; msg.title = tr('💎 {n} bits', { n: bits }); }
  if (tags['custom-reward-id']) { msg.event = true; msg.eventType = 'channel-points-redemption'; msg.rewardTitle = tr('Puntos del canal'); msg.userInput = text; }
  else if (tags['msg-id'] === 'highlighted-message') { msg.event = true; msg.eventType = 'channel-points-redemption'; msg.rewardTitle = tr('Mensaje destacado'); msg.userInput = text; msg.highlighted = true; }
  return msg;
}

// "subscriber/12,moderator/1" → [{ set, version }]
function parseBadges(raw) {
  const out = [];
  for (const part of String(raw || '').split(',')) { const i = part.indexOf('/'); if (i > 0) out.push({ set: part.slice(0, i), version: part.slice(i + 1) }); }
  return out;
}
// Respuesta de IVR → { set: { version: { url, title } } }
function normalizeBadgeSets(list) {
  const map = {};
  for (const set of Array.isArray(list) ? list : []) for (const v of set?.versions || []) {
    const url = v.image_url_2x || v.image_url_1x;
    if (set.set_id && v.id != null && isHttps(url)) (map[set.set_id] ||= {})[v.id] = { url, title: String(v.title || set.set_id) };
  }
  return map;
}

// Nivel de suscripción: Twitch envía 'Prime' (a veces 'prime') o 1000/2000/3000.
function planInfo(tags) {
  const plan = String(tags['msg-param-sub-plan'] || '').toLowerCase();
  if (plan === 'prime') return { prime: true, tier: 0 };
  const tier = { '1000': 1, '2000': 2, '3000': 3 }[plan] || 0;
  return { prime: false, tier };
}
const plural = tp;
const planDetail = plan => (plan.prime ? 'Prime' : plan.tier ? tr('Nivel {tier}', { tier: plan.tier }) : '');
// Título del aviso: "icono + acción · detalle · detalle" (los detalles vacíos se omiten).
const title = (...parts) => parts.filter(Boolean).join(' · ');

// Avisos de Twitch (USERNOTICE). El aviso va en `title` y el mensaje que escribió la persona, si lo hay, en `text`.
function parseUserNotice(line) {
  const m = line.match(/^@([^ ]+) :([^ ]+) USERNOTICE #([^ ]+)(?: :(.*))?$/);
  if (!m) return null;
  const tags = parseTags(m[1]);
  const channel = m[3].toLowerCase();
  const detail = m[4] || '';
  // En chat compartido, los eventos de otros canales llegan como 'sharedchatnotice'; el tipo real va en source-msg-id.
  const id = tags['msg-id'] === 'sharedchatnotice' ? (tags['source-msg-id'] || '') : (tags['msg-id'] || '');
  const anonymous = id === 'anonsubgift' || id === 'anonsubmysterygift' || id === 'anongiftpaidupgrade' || /^ananonymousgifter$/i.test(tags.login || tags['display-name'] || '');
  const user = anonymous ? tr('Alguien anónimo') : (unescapeTag(tags['display-name'] || tags.login) || tr('Alguien'));
  const plan = planInfo(tags);
  const param = k => unescapeTag(tags['msg-param-' + k] || '');
  const extra = {};
  let head = '', text = detail;
  if (id === 'sub') {
    head = title(tr('⭐ Nueva sub'), planDetail(plan));
  } else if (id === 'resub') {
    // Aniversario de suscripción: meses totales y, si la comparte, la racha.
    const months = Number(param('cumulative-months') || 0), streak = Number(param('streak-months') || 0);
    head = title(months > 1 ? tr('⭐ {n} suscrito', { n: plural(months, 'mes', 'meses') }) : tr('⭐ Renueva su sub'), planDetail(plan), streak > 1 ? tr('racha de {n}', { n: plural(streak, 'mes', 'meses') }) : '');
  } else if (id === 'subgift' || id === 'anonsubgift') {
    const to = param('recipient-display-name') || param('recipient-user-name') || param('recipient-name') || tr('otro usuario');
    const giftMonths = Number(param('gift-months') || 1);
    head = title(tr('🎁 Regala una sub a {to}', { to }), planDetail(plan), giftMonths > 1 ? plural(giftMonths, 'mes', 'meses') : '');
    // Parte de un regalo masivo: se junta con su aviso "regala N subs" (ver el lector) en lugar de salir suelta.
    if (param('community-gift-id')) { extra.giftPart = param('community-gift-id'); extra.recipient = to; }
  } else if (id === 'submysterygift' || id === 'anonsubmysterygift') {
    const n = Number(param('mass-gift-count') || 0);
    head = title(n ? tr('🎁 Regala {n} a la comunidad', { n: plural(n, 'sub', 'subs') }) : tr('🎁 Regala subs a la comunidad'), planDetail(plan));
    if (param('community-gift-id')) extra.giftGroup = param('community-gift-id');
    const total = Number(param('sender-count') || 0);
    if (total > n && n) head = title(head, tr('{n} en total', { n: plural(total, 'sub', 'subs') }));
  } else if (id === 'giftpaidupgrade' || id === 'anongiftpaidupgrade') {
    const from = param('sender-name') || param('sender-login');
    head = title(tr('⭐ Mantiene su sub'), from ? tr('regalada por {from}', { from }) : tr('regalada'));
  } else if (id === 'primepaidupgrade') {
    head = title(tr('⭐ De Prime a sub de pago'), planDetail(plan));
  } else if (id === 'raid') {
    head = title(tr('🚀 Raid'), tr('con {n} espectadores', { n: param('viewerCount') || tr('varios') }));
  } else if (id === 'announcement') {
    head = tr('📢 Anuncio');
  } else if (id === 'viewermilestone') {
    // Racha de visionado que la persona comparte en el chat.
    const n = Number(param('value') || 0);
    if (param('category') && param('category') !== 'watch-streak') return null;
    head = n ? tr('🔥 Racha de {n} directos seguidos', { n }) : tr('🔥 Racha de directos');
  } else if (id === 'ritual') {
    if (param('ritual-name') !== 'new_chatter') return null;
    head = tr('👋 Primera vez en el chat');
  } else if (id === 'bitsbadgetier') {
    head = tr('💎 Nueva insignia de {n} bits', { n: param('threshold') || '?' });
  } else if (id === 'standardpayforward' || id === 'communitypayforward') {
    const to = param('recipient-display-name') || param('recipient-user-name');
    head = title(tr('🎁 Pasa el regalo'), to ? tr('a {to}', { to }) : tr('a la comunidad'));
  } else if (id === 'charitydonation') {
    const amount = Number(param('donation-amount') || 0) / 10 ** Number(param('exponent') || 0);
    head = title(tr('💰 Donación benéfica'), amount ? `${amount} ${param('donation-currency')}` : '', param('charity-name'));
  } else return null;
  return { platform: 'twitch', user, channel, title: head, text, event: true, eventType: id, timestamp: Number(tags['tmi-sent-ts']) || Date.now(), ...extra,
    userId: tags['user-id'] || '', roomId: tags['room-id'] || '', sourceRoomId: tags['source-room-id'] || '', sourceId: tags['source-id'] || '', badges: parseBadges(tags['source-badges'] || tags.badges) };
}

function parseRoomState(line) {
  const m = line.match(/^@([^ ]+) :tmi\.twitch\.tv ROOMSTATE #([^ ]+)/);
  if (!m) return null;
  const tags = parseTags(m[1]);
  return tags['room-id'] ? { channel: m[2].toLowerCase(), roomId: tags['room-id'] } : null;
}

function parseChannels(value) {
  return [...new Set(String(value || '').split(/[\s,;]+/).map(s => s.trim().replace(/^#/, '').replace(/^https?:\/\/(www\.)?twitch\.tv\//i, '').replace(/[\/?].*$/, '').toLowerCase()).filter(c => /^[a-z0-9_]{1,25}$/.test(c)))];
}

// --- 7TV (API pública, sin clave). Opcional: si falla, el chat sigue funcionando. ---
function emoteImageUrl(emote) {
  const host = emote?.data?.host;
  if (!host?.url || !Array.isArray(host.files)) return '';
  const file = host.files.find(f => f.name === '2x.webp') || host.files.find(f => f.name === '1x.webp') || host.files.find(f => /\.webp$/.test(f.name)) || host.files[0];
  return file?.name ? `${host.url.startsWith('//') ? 'https:' : ''}${host.url}/${file.name}` : '';
}
function normalizeSevenTvSet(payload) {
  const map = {};
  for (const e of (payload?.emotes || payload?.emote_set?.emotes || [])) { const url = emoteImageUrl(e); if (e?.name && url) map[e.name] = url; }
  return map;
}
async function fetchJson(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'DefinitiveMultiChat/3.0' }, signal: AbortSignal.timeout(9000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}


// --- Foto de perfil del canal de origen (chat compartido) ---
// Twitch exige token hasta para ver una foto pública, así que se usan servicios públicos sin clave.
// Se prueban en cadena; si todos fallan, simplemente no se muestra foto (el chat sigue igual).
const isHttps = u => typeof u === 'string' && /^https:\/\/[^\s"'<>]+$/i.test(u.trim());
async function fetchText(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'DefinitiveMultiChat/3.0' }, signal: AbortSignal.timeout(9000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
}
function createAvatarResolver({ getJson = fetchJson, getText = fetchText, onResolved = () => {} } = {}) {
  const cache = new Map(), pending = new Map(), names = new Map();
  const RETRY_MS = 5 * 60 * 1000;
  async function lookup(id) {
    const known = { ...(names.get(id) || {}) };
    // 1) IVR: devuelve la foto de Twitch directamente a partir del ID.
    try {
      const j = await getJson(`https://api.ivr.fi/v2/twitch/user?id=${encodeURIComponent(id)}`);
      const u = Array.isArray(j) ? j[0] : null;
      if (u) { known.login = u.login || known.login; known.name = u.displayName || known.name; if (isHttps(u.logo)) return { url: u.logo.trim(), ...known }; }
    } catch (_) {}
    // 2) 7TV: sirve para averiguar el nombre del canal y, si tiene avatar propio, como último recurso.
    let sevenTv = '';
    try {
      const j = await getJson(`https://7tv.io/v3/users/twitch/${encodeURIComponent(id)}`);
      known.login = known.login || String(j?.username || '').toLowerCase() || undefined;
      known.name = known.name || j?.display_name || undefined;
      const raw = String(j?.user?.avatar_url || '');
      const url = raw.startsWith('//') ? 'https:' + raw : raw;
      if (isHttps(url) && !/^https:\/\/cdn\.7tv\.app\/?$/.test(url)) sevenTv = url;
    } catch (_) {}
    // 3) DecAPI: foto de Twitch a partir del nombre de usuario.
    if (known.login && /^[a-z0-9_]{1,25}$/.test(known.login)) {
      try { const t = (await getText(`https://decapi.me/twitch/avatar/${encodeURIComponent(known.login)}`)).trim(); if (isHttps(t)) return { url: t, ...known }; } catch (_) {}
    }
    return sevenTv ? { url: sevenTv, ...known } : null;
  }
  return {
    // Datos que ya conocemos sin preguntar a nadie (canales a los que entramos, o el propio streamer hablando).
    learn(id, info) { if (id) names.set(String(id), { ...(names.get(String(id)) || {}), ...info }); },
    peek(id) { const c = cache.get(String(id)); return c && c.url ? c : null; },
    ensure(id) {
      id = String(id || ''); if (!id) return null;
      const c = cache.get(id);
      if (c?.url || pending.has(id) || (c?.failedAt && Date.now() - c.failedAt < RETRY_MS)) return pending.get(id) || null;
      const job = lookup(id).then(r => {
        if (r?.url) { cache.set(id, r); onResolved({ roomId: id, url: r.url, name: r.name || r.login || '' }); }
        else cache.set(id, { failedAt: Date.now() });
      }).catch(() => cache.set(id, { failedAt: Date.now() })).finally(() => pending.delete(id));
      pending.set(id, job); return job;
    }
  };
}

// Guardián de conexión: una conexión WebSocket puede quedarse "medio abierta" (tras un corte de red, suspensión
// del PC, cambio de wifi o un router que cierra conexiones inactivas). El socket no da error ni se cierra, pero no
// llega nada más: el chat se queda congelado. Por eso enviamos un PING propio cada minuto y, si Twitch no responde
// nada en un buen rato, se descarta la conexión y se abre otra nueva.
const KEEPALIVE = { pingEvery: 60000, deadAfter: 150000, check: 15000 };

function createTwitchReader({ emit, status, sendEmotes, sendAvatar = () => {}, sendBadges = () => {}, WebSocketImpl, avatarResolver, keepalive = KEEPALIVE, now = () => Date.now() }) {
  const WS = WebSocketImpl || globalThis.WebSocket;
  const avatars = avatarResolver || createAvatarResolver({ onResolved: sendAvatar });
  const seenSource = new Map();
  let socket = null, channels = [], wanted = false, retry = 0, retryTimer = null, globalLoaded = false;
  let watchdog = null, lastData = 0, lastPing = 0;
  const loadedRooms = new Set(), badgeRooms = new Set();
  // Insignias (API pública de IVR, sin clave). Si falla, el chat sigue igual sin imágenes de insignias.
  async function loadBadges(scope) {
    if (!scope || badgeRooms.has(scope)) return;
    badgeRooms.add(scope);
    const url = scope === '*' ? 'https://api.ivr.fi/v2/twitch/badges/global' : `https://api.ivr.fi/v2/twitch/badges/channel?id=${encodeURIComponent(scope)}`;
    try { sendBadges({ scope, sets: normalizeBadgeSets(await fetchJson(url)) }); } catch (_) { badgeRooms.delete(scope); }
  }

  async function loadEmotes(channel, roomId) {
    if (loadedRooms.has(roomId)) return;
    loadedRooms.add(roomId);
    try { sendEmotes({ channel, emotes: normalizeSevenTvSet(await fetchJson(`https://7tv.io/v3/users/twitch/${encodeURIComponent(roomId)}`)) }); } catch (_) { loadedRooms.delete(roomId); /* hay canales sin perfil 7TV; se reintenta al reconectar */ }
  }
  async function loadGlobalEmotes() {
    if (globalLoaded) return; globalLoaded = true;
    try { sendEmotes({ channel: '*', emotes: normalizeSevenTvSet(await fetchJson('https://7tv.io/v3/emote-sets/global')) }); } catch (_) { globalLoaded = false; }
  }
  // Chat compartido: añade la foto del canal de origen y descarta duplicados si estás unido a varios canales de la sesión.
  function publish(msg) {
    if (msg.sourceRoomId) loadBadges(msg.sourceRoomId);
    if (msg.sourceRoomId) {
      if (msg.sourceId) {
        const t = now();
        if (seenSource.has(msg.sourceId)) return;
        seenSource.set(msg.sourceId, t);
        if (seenSource.size > 500) for (const [k, v] of seenSource) if (t - v > 120000) seenSource.delete(k);
      }
      if (msg.userId && msg.userId === msg.sourceRoomId) avatars.learn(msg.sourceRoomId, { login: msg.login, name: msg.user });
      const known = avatars.peek(msg.sourceRoomId);
      if (known) msg.sourceAvatarUrl = known.url;
      else avatars.ensure(msg.sourceRoomId);
    }
    emit(msg);
  }
  // "Regala 10 subs a la comunidad" llega antes que las 10 subs sueltas: se espera un momento para juntar los nombres.
  const giftGroups = new Map();
  function handleNotice(notice) {
    if (notice.giftGroup) {
      const group = { notice, names: [] };
      giftGroups.set(notice.giftGroup, group);
      setTimeout(() => {
        giftGroups.delete(notice.giftGroup);
        const n = group.names.length, shown = group.names.slice(0, 25);
        if (n) notice.text = tr('Para: {list}', { list: shown.join(', ') + (n > shown.length ? ' ' + tr('y {n} más', { n: n - shown.length }) : '') }) + (notice.text ? '\n' + notice.text : '');
        publish(notice);
      }, 2500).unref?.();
      return;
    }
    if (notice.giftPart) {
      const group = giftGroups.get(notice.giftPart);
      if (group) { group.names.push(notice.recipient); return; }
      // Sub suelta de un regalo masivo cuyo aviso principal no llegó (p. ej. al conectar a mitad): sale sola.
    }
    publish(notice);
  }
  function stopWatchdog() { clearInterval(watchdog); watchdog = null; }
  // Abandona el socket actual sin esperar a su evento 'close' (en una conexión muerta puede tardar minutos en llegar).
  function drop(reason, delay) {
    const old = socket; socket = null; stopWatchdog();
    try { old?.close(); } catch (_) {}
    if (!wanted) return;
    clearTimeout(retryTimer);
    const wait = delay ?? Math.min(30000, 2000 * 2 ** retry++);
    status('connecting', `${reason} ${tr('Reintentando en {s} s…', { s: Math.max(1, Math.round(wait / 1000)) })}`);
    retryTimer = setTimeout(open, wait);
  }
  function startWatchdog(ws) {
    stopWatchdog();
    lastData = lastPing = now();
    watchdog = setInterval(() => {
      if (socket !== ws) return stopWatchdog();
      const t = now();
      if (t - lastData > keepalive.deadAfter) return drop(tr('Twitch dejó de responder.'), 1000);
      if (t - lastPing >= keepalive.pingEvery) { lastPing = t; try { ws.send('PING :multichatblizer'); } catch (_) {} }
    }, keepalive.check);
    watchdog.unref?.();
  }
  function open() {
    if (!wanted) return;
    clearTimeout(retryTimer);
    try { socket?.close(); } catch (_) {}
    let ws;
    try { ws = socket = new WS('wss://irc-ws.chat.twitch.tv:443'); }
    catch (e) { socket = null; return drop(tr('No se pudo abrir la conexión con Twitch.')); }
    startWatchdog(ws);
    ws.addEventListener('open', () => {
      if (socket !== ws) return;
      lastData = now();
      ws.send('PASS SCHMOOPIIE');
      ws.send('NICK justinfan' + (10000 + Math.floor(Math.random() * 89999)));
      ws.send('CAP REQ :twitch.tv/tags twitch.tv/commands');
    });
    ws.addEventListener('message', event => {
      if (socket !== ws) return;
      lastData = now();
      for (const line of String(event.data || '').split('\r\n')) {
        if (!line) continue;
        if (line.startsWith('PING')) { try { ws.send(line.replace('PING', 'PONG')); } catch (_) {} continue; }
        if (/^:tmi\.twitch\.tv 001 /.test(line)) {
          for (const c of channels) ws.send(`JOIN #${c}`);
          retry = 0; status('connected', tr('Leyendo el chat de: {list}', { list: channels.join(', ') })); loadGlobalEmotes();
          continue;
        }
        if (/ RECONNECT\s*$/.test(line)) { drop(tr('Twitch pidió reconectar.'), 500); return; }
        if (/ NOTICE .*(Login unsuccessful|Improperly formatted auth)/.test(line)) { status('error', tr('Twitch rechazó la conexión anónima.')); continue; }
        // Una línea con un formato inesperado no debe impedir procesar el resto.
        try {
          const room = parseRoomState(line); if (room) { avatars.learn(room.roomId, { login: room.channel }); loadEmotes(room.channel, room.roomId); loadBadges('*'); loadBadges(room.roomId); continue; }
          const notice = parseUserNotice(line); if (notice) { handleNotice(notice); continue; }
          const msg = parsePrivmsg(line); if (msg) publish(msg);
        } catch (_) {}
      }
    });
    ws.addEventListener('error', () => { if (socket === ws) status('error', tr('No se pudo conectar al chat de Twitch. Comprueba tu conexión a internet.')); });
    ws.addEventListener('close', () => { if (socket === ws && wanted) drop(tr('Conexión perdida.')); });
  }
  return {
    connect(value) {
      channels = parseChannels(value);
      if (!channels.length) { status('error', tr('Escribe el nombre de al menos un canal de Twitch.')); return false; }
      this.disconnect(true); wanted = true; retry = 0; loadedRooms.clear();
      status('connecting', tr('Conectando al chat de Twitch…')); open(); return true;
    },
    // Tras suspender/reanudar el PC la conexión suele estar muerta aunque parezca abierta: se rehace al momento.
    reconnect() { if (wanted) { retry = 0; drop(tr('Reconectando tras reanudar el equipo.'), 500); } },
    disconnect(silent) {
      wanted = false; clearTimeout(retryTimer); stopWatchdog();
      const s = socket; socket = null; try { s?.close(); } catch (_) {}
      if (!silent) status('disconnected', tr('Twitch desconectado.'));
    }
  };
}

module.exports = { parseBadges, normalizeBadgeSets, createAvatarResolver, parsePrivmsg, parseUserNotice, parseRoomState, parseChannels, normalizeSevenTvSet, createTwitchReader };
