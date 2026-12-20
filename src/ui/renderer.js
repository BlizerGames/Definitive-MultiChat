const $ = (id) => document.getElementById(id);
const panel = $('panel');
const messages = $('messages');
let locked = false;
let clickThrough = false;
let dragging = false;
let activePointerId = null;
let connectedPlatforms = new Set();
let realMessageSeen = false;
let sevenTvGlobalEmotes = {};
let sevenTvChannelEmotes = {};
const sevenTvNameCache = new Map();
const sourceAvatars = new Map();
const escapeRegExp = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PLATFORM_BADGES = {
  twitch: { cls: 'platform-twitch', mark: 'T', title: 'Twitch', nameCls: 'purple' },
  youtube: { cls: 'platform-youtube', mark: '▶', title: 'YouTube', nameCls: 'red' },
  kick: { cls: 'platform-kick', mark: 'K', title: 'Kick', nameCls: 'green' },
  tiktok: { cls: 'platform-tiktok', mark: '♪', title: 'TikTok', nameCls: 'cyan' },
  instagram: { cls: 'platform-instagram', mark: '◎', title: 'Instagram', nameCls: 'pink' },
  x: { cls: 'platform-x', mark: '𝕏', title: 'X', nameCls: 'cyan' },
  starvios: { cls: 'platform-starvios', mark: '★', title: 'Starvios', nameCls: 'orange' }
};
const jumpButton = $('jump-new');
let unseenCount = 0;

function applySettings(settings) {
  if (!settings) return;
  if (settings.opacity !== undefined) panel.style.setProperty('--bg-opacity', String(Math.max(0, Math.min(100, Number(settings.opacity))) / 100));
  if (settings.bg) panel.dataset.bg = settings.bg;
  if (settings.density) messages.dataset.density = settings.density;
  panel.dataset.sourceAvatars = settings.showSourceAvatar === false ? 'off' : 'on';
  // Insignias: se pintan siempre y se ocultan por CSS, así el cambio se aplica también a los mensajes ya mostrados.
  for (const [key, attr] of [['showBadges', 'badges'], ['badgePlatform', 'badgePlatform'], ['badgeSub', 'badgeSub'], ['badgeChannel', 'badgeChannel'], ['badgeGlobal', 'badgeGlobal']]) if (key in settings) panel.dataset[attr] = settings[key] === false ? 'off' : 'on';
  const messageSpacing = Math.max(0, Math.min(20, Number(settings.messageSpacing ?? 4)));
  messages.style.setProperty('--message-spacing', `${messageSpacing}px`);
  const fontSize = Math.max(10, Math.min(24, Number(settings.fontSize) || 12));
  panel.style.setProperty('--chat-font-size', `${fontSize}px`);
  panel.style.setProperty('--name-font-size', `${Math.max(10, fontSize + 1)}px`);
}
function toggleLock() {
  locked = !locked;
  panel.dataset.locked = String(locked);
  $('lock').textContent = locked ? '🔒' : '🔓';
  $('lock').title = locked ? t('Desbloquear movimiento y tamaño') : t('Bloquear movimiento y tamaño');
  $('lock').setAttribute('aria-pressed', String(locked));
  document.querySelectorAll('.resize-handle').forEach(h => h.style.display = locked ? 'none' : '');
  window.blizer.setPositionLock(locked);
}
$('lock').addEventListener('click', toggleLock);
$('settings').addEventListener('click', () => window.blizer.openSettings());
$('close').addEventListener('click', () => window.blizer.closeChat());
$('minimize').addEventListener('click', () => window.blizer.minimizeChat());
$('maximize').addEventListener('click', () => window.blizer.toggleMaximizeChat());
window.blizer.on('maximized-changed', on => { const b = $('maximize'); b.textContent = on ? '❐' : '▢'; b.title = t(on ? 'Restaurar tamaño' : 'Agrandar a toda la pantalla'); b.setAttribute('aria-label', b.title); });

function beginOperation(event, kind, edge = '') {
  if (event.button !== 0 || locked || clickThrough) return;
  if (kind === 'move' && event.target.closest('button')) return;
  event.preventDefault(); dragging = true; activePointerId = event.pointerId;
  window.blizer.startWindowOperation({ kind, edge, screenX: event.screenX, screenY: event.screenY });
}
function updateOperation(event) {
  if (!dragging || (activePointerId !== null && event.pointerId !== activePointerId)) return;
  window.blizer.updateWindowOperation({ screenX: event.screenX, screenY: event.screenY });
}
function endOperation(event) {
  if (!dragging) return;
  if (event && activePointerId !== null && event.pointerId !== activePointerId) return;
  dragging = false; activePointerId = null; window.blizer.endWindowOperation();
}
// El movimiento de la ventana lo gestiona Chromium mediante -webkit-app-region: drag.
// Esto evita errores de escala/DPI al arrastrar entre monitores con resoluciones o escalados distintos.
document.querySelectorAll('.resize-handle').forEach(handle => handle.addEventListener('pointerdown', event => beginOperation(event, 'resize', handle.dataset.edge)));
document.addEventListener('pointermove', updateOperation);
document.addEventListener('pointerup', endOperation);
document.addEventListener('pointercancel', endOperation);
window.addEventListener('blur', () => endOperation());

function safeText(value) { return String(value ?? ''); }
function appendTextWithLinks(container, text) {
  // Only http(s) URLs are linkified. Build DOM nodes instead of HTML to avoid injection.
  const urlPattern = /https?:\/\/[^\s<>\"']+/gi;
  let cursor = 0, match;
  while ((match = urlPattern.exec(text)) !== null) {
    let raw = match[0], urlText = raw;
    while (/[.,!?;:)]$/.test(urlText)) urlText = urlText.slice(0, -1);
    if (!urlText) continue;
    if (match.index > cursor) container.appendChild(document.createTextNode(text.slice(cursor, match.index)));
    const link = document.createElement('a');
    link.className = 'chat-link'; link.textContent = urlText; link.href = urlText; link.title = urlText;
    link.addEventListener('click', event => { event.preventDefault(); event.stopPropagation(); window.blizer.openExternalUrl(urlText); });
    container.appendChild(link);
    cursor = match.index + urlText.length;
    // If punctuation was stripped, it remains ordinary text after the URL.
    if (urlText.length < raw.length) { container.appendChild(document.createTextNode(raw.slice(urlText.length))); cursor = match.index + raw.length; }
  }
  if (cursor < text.length) container.appendChild(document.createTextNode(text.slice(cursor)));
}
function renderMessageContents(container, text, data) {
  const spans = Array.isArray(data.twitchEmotes) ? data.twitchEmotes.map(e => ({ ...e, source: 'twitch' })) : [];
  const channel = String(data.channel || '').toLowerCase();
  let cached = sevenTvNameCache.get(channel);
  if (!cached) {
    const thirdParty = { ...sevenTvGlobalEmotes, ...(sevenTvChannelEmotes[channel] || {}) };
    const sortedNames = Object.keys(thirdParty).filter(Boolean).sort((a, b) => b.length - a.length);
    let re = null;
    try { if (sortedNames.length) re = new RegExp(`(^|[^\\p{L}\\p{N}_])(${sortedNames.map(escapeRegExp).join('|')})(?=$|[^\\p{L}\\p{N}_])`, 'gu'); } catch (_) {}
    cached = { map: thirdParty, names: sortedNames, re };
    sevenTvNameCache.set(channel, cached);
  }
  const thirdParty = cached.map;
  const names = cached.names;
  if (names.length && text && cached.re) {
    // Match emote names as whole tokens, while allowing punctuation around them.
    try {
      const re = cached.re; re.lastIndex = 0;
      let match;
      while ((match = re.exec(text)) !== null) {
        const start = match.index + match[1].length;
        const end = start + match[2].length;
        if (!spans.some(span => start < span.end && end > span.start)) spans.push({ start, end, name: match[2], url: thirdParty[match[2]], source: '7tv' });
        if (match[0].length === 0) re.lastIndex++;
      }
    } catch (_) {}
  }
  spans.sort((a, b) => a.start - b.start || b.end - a.end);
  let cursor = 0;
  for (const span of spans) {
    if (!span.url || span.start < cursor || span.end > text.length) continue;
    if (span.start > cursor) appendTextWithLinks(container, text.slice(cursor, span.start));
    const img = document.createElement('img');
    img.className = `chat-emote ${span.source === '7tv' ? 'emote-7tv' : 'emote-twitch'}`; img.referrerPolicy = 'no-referrer';
    img.src = span.url; img.alt = span.name || text.slice(span.start, span.end); img.title = img.alt;
    img.loading = 'lazy'; img.draggable = false;
    img.addEventListener('error', () => { const fallback = document.createTextNode(img.alt); img.replaceWith(fallback); }, { once: true });
    container.appendChild(img); cursor = span.end;
  }
  if (cursor < text.length) appendTextWithLinks(container, text.slice(cursor));
}
function setSourceAvatar(img, info) {
  if (!img || !info || !info.url) return;
  img.title = info.name || '';
  img.addEventListener('error', () => img.remove(), { once: true });
  img.src = info.url; img.hidden = false;
}
function updateSourceAvatar(payload) {
  if (!payload || !payload.roomId || !payload.url) return;
  sourceAvatars.set(String(payload.roomId), payload);
  document.querySelectorAll('img.source-avatar').forEach(img => { if (img.dataset.room === String(payload.roomId) && !img.src) setSourceAvatar(img, payload); });
}
// Insignias de Twitch: '*' = globales, roomId = las del canal (suscriptor y otras propias del canal).
const twitchBadgeSets = {};
function updateTwitchBadges(payload) { if (payload && payload.scope && payload.sets) twitchBadgeSets[String(payload.scope)] = payload.sets; }
function resolveBadges(data) {
  const list = Array.isArray(data.badges) ? data.badges : [];
  if (data.platform !== 'twitch') return list.filter(b => b && (b.url || b.icon));
  const room = String(data.sourceRoomId || data.roomId || '');
  const out = [];
  for (const b of list) {
    const ch = twitchBadgeSets[room]?.[b.set]?.[b.version];
    const img = ch || twitchBadgeSets['*']?.[b.set]?.[b.version];
    if (!img) continue;
    out.push({ url: img.url, title: img.title, cat: b.set === 'subscriber' || b.set === 'founder' ? 'sub' : ch ? 'channel' : 'global' });
  }
  return out;
}
function appendBadges(line, data) {
  for (const b of resolveBadges(data)) {
    let el;
    if (b.url && /^https:\/\//.test(b.url)) {
      el = document.createElement('img'); el.src = b.url; el.alt = ''; el.draggable = false; el.referrerPolicy = 'no-referrer'; el.loading = 'lazy';
      el.addEventListener('error', () => el.remove(), { once: true });
    } else { el = document.createElement('span'); el.textContent = String(b.icon || '').slice(0, 3); }
    el.className = 'badge'; el.dataset.cat = ['sub', 'channel', 'global'].includes(b.cat) ? b.cat : 'global'; el.title = t(String(b.title || ''));
    line.appendChild(el);
  }
}
// --- Tarjeta de usuario de Twitch ---
// Últimos mensajes de cada usuario recibidos en esta sesión (Twitch no deja ver el historial sin iniciar sesión).
const userHistory = new Map();
function rememberMessage(data) {
  if (data.platform !== 'twitch' || !data.login || data.event) return;
  const key = data.login; let list = userHistory.get(key);
  if (!list) { list = []; userHistory.set(key, list); if (userHistory.size > 1000) userHistory.delete(userHistory.keys().next().value); }
  list.push(data); if (list.length > 50) list.shift();
}
const card = $('user-card');
const fmtDate = v => { const d = new Date(v); return Number.isFinite(d.getTime()) ? d.toLocaleDateString(window.appLang, { day: 'numeric', month: 'short', year: 'numeric' }) : ''; };
function cardRow(label, value) {
  if (!value) return null;
  const row = document.createElement('div'); row.className = 'card-row';
  const l = document.createElement('span'); l.textContent = label; const v = document.createElement('b'); v.textContent = value;
  row.append(l, v); return row;
}
function closeUserCard() { card.hidden = true; card.replaceChildren(); }
async function openUserCard(data) {
  const token = Symbol(); card.token = token;
  card.replaceChildren(); card.hidden = false;
  const head = document.createElement('div'); head.className = 'card-head';
  const avatar = document.createElement('img'); avatar.className = 'card-avatar'; avatar.alt = ''; avatar.hidden = true; avatar.referrerPolicy = 'no-referrer';
  const titles = document.createElement('div'); titles.className = 'card-titles';
  const nameEl = document.createElement('strong'); nameEl.textContent = safeText(data.user); if (/^#[0-9a-f]{6}$/i.test(data.color || '')) nameEl.style.color = data.color;
  const loginEl = document.createElement('small'); loginEl.textContent = '@' + data.login;
  titles.append(nameEl, loginEl);
  const close = document.createElement('button'); close.className = 'card-close'; close.textContent = '×'; close.title = t('Cerrar'); close.addEventListener('click', closeUserCard);
  head.append(avatar, titles, close);
  const info = document.createElement('div'); info.className = 'card-info'; info.textContent = t('Cargando…');
  const histTitle = document.createElement('div'); histTitle.className = 'card-section'; histTitle.textContent = t('Mensajes en esta sesión');
  const hist = document.createElement('div'); hist.className = 'card-history';
  const own = userHistory.get(data.login) || [];
  if (!own.length) hist.textContent = t('Sin mensajes todavía.');
  for (const m of own.slice().reverse()) {
    const p = document.createElement('p');
    const tm = document.createElement('time'); tm.textContent = new Date(Number(m.timestamp) || Date.now()).toLocaleTimeString(window.appLang, { hour: '2-digit', minute: '2-digit' });
    p.appendChild(tm); renderMessageContents(p, safeText(m.text), m); hist.appendChild(p);
  }
  const official = document.createElement('button'); official.className = 'card-official'; official.textContent = t('Abrir tarjeta oficial en Twitch ↗');
  official.title = t('Se abre en tu navegador. Si inicias sesión como streamer o moderador verás también su historial completo.');
  official.addEventListener('click', () => window.blizer.openTwitchCard({ channel: data.channel, login: data.login }));
  card.append(head, info, histTitle, hist, official);
  let res = null; try { res = await window.blizer.getTwitchUserCard({ channel: data.channel, login: data.login }); } catch (_) {}
  if (card.token !== token) return;
  info.replaceChildren();
  if (!res || !res.ok) { info.textContent = t('No se pudo cargar la información del perfil.'); return; }
  if (res.logo) { avatar.src = res.logo; avatar.hidden = false; avatar.addEventListener('error', () => { avatar.hidden = true; }, { once: true }); }
  const months = n => `${n} ${t(n === 1 ? 'mes' : 'meses')}`;
  const sub = res.subActive ? `${t('Sí')}${res.subTier ? ' · ' + t('Nivel {tier}', { tier: String(res.subTier).replace(/000$/, '') }) : ''}${res.subMonths ? ' · ' + months(res.subMonths) : ''}` : res.subMonths ? t('No (antes {months})', { months: months(res.subMonths) }) : t('No');
  for (const row of [
    cardRow(t('Cuenta creada'), fmtDate(res.createdAt)),
    cardRow(t('Sigue el canal desde'), res.followedAt ? fmtDate(res.followedAt) : t('No lo sigue')),
    cardRow(t('Suscrito'), sub),
    cardRow(t('Seguidores'), res.followers != null ? res.followers.toLocaleString(window.appLang) : ''),
    res.banned ? cardRow(t('Estado'), t('Cuenta suspendida')) : null
  ]) if (row) info.appendChild(row);
  if (res.bio) { const bio = document.createElement('p'); bio.className = 'card-bio'; bio.textContent = res.bio; info.appendChild(bio); }
}
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !card.hidden) closeUserCard(); });
function updateSevenTvEmotes(payload) {
  if (!payload || !payload.channel || !payload.emotes) return;
  if (payload.channel === '*') sevenTvGlobalEmotes = payload.emotes;
  else sevenTvChannelEmotes[String(payload.channel).toLowerCase()] = payload.emotes;
  sevenTvNameCache.clear();
}

function addLiveMessage(data) {
  if (!data) return;
  // Conserva el mensaje visible al leer el historial; solo sigue el chat si ya estabas al final.
  const scrollContainerRect = messages.getBoundingClientRect();
  // Con "ignorar clics" activo no se puede hacer scroll, así que el chat siempre sigue al último mensaje.
  const wasAtBottom = clickThrough || followBottom;
  const oldScrollTop = messages.scrollTop;
  const anchor = wasAtBottom ? null : Array.from(messages.querySelectorAll('.msg')).find(el => el.getBoundingClientRect().bottom > scrollContainerRect.top + 1);
  const anchorTop = anchor ? anchor.getBoundingClientRect().top : null;
  if (!realMessageSeen) {
    realMessageSeen = true;
    document.querySelectorAll('.msg[data-demo="true"]').forEach(el => el.remove());
  }
  const article = document.createElement('article'); article.className = 'msg live-msg message-enter' + (data.event ? ' event-msg' : '');
  if (data.eventType) article.dataset.eventType = String(data.eventType);
  // La hora del mensaje nunca puede ser posterior a "ahora": si el reloj del PC va atrasado respecto al de la plataforma,
  // un mensaje "del futuro" se quedaba siempre abajo y todos los nuevos se insertaban por encima (el chat parecía congelado).
  const arrival = Date.now();
  const rawTs = Number(data.timestamp);
  article.dataset.timestamp = String(Number.isFinite(rawTs) && rawTs > 0 ? Math.min(rawTs, arrival) : arrival);
  const badge = PLATFORM_BADGES[data.platform] || PLATFORM_BADGES.twitch;
  const line = document.createElement('div'); line.className = 'line';
  const platformBadge = document.createElement('span'); platformBadge.className = 'platform-mark ' + badge.cls;
  platformBadge.textContent = badge.mark; platformBadge.title = badge.title;
  line.appendChild(platformBadge);
  // Chat compartido de Twitch: foto del canal desde el que se escribió el mensaje (como en el chat original).
  if (data.platform === 'twitch' && data.sourceRoomId) {
    const avatar = document.createElement('img'); avatar.className = 'source-avatar'; avatar.dataset.room = String(data.sourceRoomId);
    avatar.alt = ''; avatar.draggable = false; avatar.hidden = true; avatar.referrerPolicy = 'no-referrer';
    setSourceAvatar(avatar, data.sourceAvatarUrl ? { url: data.sourceAvatarUrl } : sourceAvatars.get(String(data.sourceRoomId)));
    line.appendChild(avatar);
  }
  appendBadges(line, data);
  rememberMessage(data);
  const name = document.createElement('span'); name.className = 'name'; name.textContent = safeText(data.user || t('Usuario'));
  // Twitch: al pulsar el nombre se abre la tarjeta de usuario de Twitch.
  if (data.platform === 'twitch' && data.login && data.channel && !data.event) {
    name.classList.add('clickable'); name.title = t('Ver la tarjeta de Twitch de {user}', { user: safeText(data.user) });
    name.addEventListener('click', () => openUserCard(data));
  }
  if (data.color && /^#[0-9a-f]{6}$/i.test(data.color)) name.style.color = data.color;
  else name.classList.add(badge.nameCls);
  line.appendChild(name); article.appendChild(line);
  // Aviso (sub, regalo, raid…): "icono acción" en negrita y los detalles detrás; el mensaje de la persona va debajo.
  if (data.title) {
    article.classList.add('has-title');
    article.dataset.kind = EVENT_KIND[data.eventType] || 'info';
    const head = document.createElement('div'); head.className = 'event-title';
    const [first, ...rest] = safeText(data.title).split(' · ');
    const strong = document.createElement('strong'); strong.textContent = first; head.appendChild(strong);
    if (rest.length) { const more = document.createElement('span'); more.textContent = ' · ' + rest.join(' · '); head.appendChild(more); }
    article.appendChild(head);
  }
  if (data.rewardTitle || data.eventType === 'channel-points-redemption') {
    const reward = document.createElement('div');
    reward.className = 'redemption-label';
    reward.textContent = t('Canjeado: {reward}', { reward: safeText(data.rewardTitle || t('Recompensa')) });
    article.appendChild(reward);
  }
  const messageText = data.userInput !== undefined ? safeText(data.userInput) : safeText(data.text);
  if (messageText) {
    const p = document.createElement('p');
    renderMessageContents(p, messageText, data);
    article.appendChild(p);
  }
  if (data.highlighted) pinMessage(article);
  // Inserción binaria: conserva el orden cronológico sin ordenar todo el chat en cada mensaje.
  const timestamp = Number(article.dataset.timestamp);
  const liveItems = messages.querySelectorAll('.live-msg');
  let low = 0, high = liveItems.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (Number(liveItems[mid].dataset.timestamp) <= timestamp) low = mid + 1; else high = mid;
  }
  if (low >= liveItems.length) messages.appendChild(article);
  else messages.insertBefore(article, liveItems[low]);
  while (messages.querySelectorAll('.msg').length > 300) {
    const first = messages.querySelector('.msg'); if (first) first.remove(); else break;
  }
  if (wasAtBottom) {
    messages.scrollTop = messages.scrollHeight;
    hideJump();
    return;
  }
  // Has subido para leer: se conserva lo que estabas viendo y se avisa de que hay mensajes nuevos abajo.
  if (anchor && anchor.isConnected && anchorTop !== null) {
    // Corrige el scroll según el movimiento real del elemento ancla (incluye inserciones cronológicas).
    messages.scrollTop = Math.max(0, oldScrollTop + anchor.getBoundingClientRect().top - anchorTop);
  } else {
    messages.scrollTop = oldScrollTop;
  }
  unseenCount++; showJump();
}
// Color del aviso según el tipo de evento.
const EVENT_KIND = {
  sub: 'sub', resub: 'sub', giftpaidupgrade: 'sub', anongiftpaidupgrade: 'sub', primepaidupgrade: 'sub', membershipEvent: 'sub', membershipMilestoneEvent: 'sub',
  subgift: 'gift', anonsubgift: 'gift', submysterygift: 'gift', anonsubmysterygift: 'gift', subgiftgroup: 'gift', standardpayforward: 'gift', communitypayforward: 'gift', membershipGiftEvent: 'gift', membershipGiftReceivedEvent: 'gift',
  bits: 'money', bitsbadgetier: 'money', superChatEvent: 'money', superStickerEvent: 'money', kicks: 'money', gift: 'money', charitydonation: 'money', starvies: 'money',
  raid: 'raid', follow: 'follow', announcement: 'info', viewermilestone: 'streak', ritual: 'streak', reward: 'sub', starviosNotice: 'info'
};
// Mensaje destacado (puntos del canal): se fija arriba del chat durante 1 minuto desde que se canjeó.
const PIN_MS = 60000;
let pinBox = null;
function pinMessage(article) {
  const left = Number(article.dataset.timestamp) + PIN_MS - Date.now();
  if (left <= 0) return;   // historial antiguo (p. ej. al abrir OBS): ya pasó su minuto
  if (!pinBox) { pinBox = document.createElement('section'); pinBox.className = 'pinned-box'; messages.parentNode.insertBefore(pinBox, messages); }
  const pin = article.cloneNode(true);
  pin.classList.remove('live-msg', 'message-enter'); pin.classList.add('pinned-msg');
  pin.querySelectorAll('.clickable').forEach(el => el.classList.remove('clickable'));
  pinBox.prepend(pin);
  while (pinBox.children.length > 3) pinBox.lastElementChild.remove();
  setTimeout(() => { pin.classList.add('pin-out'); setTimeout(() => pin.remove(), 400); }, left);
}
function isAtBottom() { return messages.scrollHeight - messages.scrollTop - messages.clientHeight <= 28; }
function showJump() { if (!jumpButton) return; jumpButton.hidden = false; jumpButton.textContent = `↓ ${unseenCount > 99 ? '99+' : unseenCount} ${t(unseenCount === 1 ? 'mensaje nuevo' : 'mensajes nuevos')}`; }
function hideJump() { unseenCount = 0; if (jumpButton) jumpButton.hidden = true; }
// Seguir el último mensaje: solo se deja de seguir cuando la persona sube (rueda, teclado o barra de desplazamiento).
// Antes se medía la distancia al final en cada mensaje, y con chats muy rápidos los emotes que terminaban de cargar
// alargaban los mensajes, la app creía que habías subido y el chat dejaba de bajar solo.
let followBottom = true, pointerScrolling = false;
const toBottom = () => { messages.scrollTop = messages.scrollHeight; };
function userScrolled() { followBottom = isAtBottom(); if (followBottom) hideJump(); }
if (jumpButton) jumpButton.addEventListener('click', () => { followBottom = true; toBottom(); hideJump(); });
messages.addEventListener('wheel', e => { if (e.deltaY < 0) followBottom = false; requestAnimationFrame(userScrolled); }, { passive: true });
messages.addEventListener('keydown', e => { if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes(e.key)) requestAnimationFrame(userScrolled); });
messages.addEventListener('pointerdown', e => { if (e.target === messages && e.offsetX >= messages.clientWidth) pointerScrolling = true; });   // solo al arrastrar la barra
window.addEventListener('pointerup', () => { if (pointerScrolling) { pointerScrolling = false; userScrolled(); } });
messages.addEventListener('scroll', () => { if (pointerScrolling) userScrolled(); else if (isAtBottom()) { followBottom = true; hideJump(); } }, { passive: true });
// Un emote o imagen que termina de cargar alarga el mensaje: si se está siguiendo el chat, se vuelve al final.
messages.addEventListener('load', () => { if (followBottom || clickThrough) toBottom(); }, true);
window.addEventListener('resize', () => { if (followBottom || clickThrough) toBottom(); });
function updatePlatformStatus(payload) {
  if (!payload) return;
  const label = $(payload.platform + '-label');
  if (label) { label.title = payload.message || payload.status; label.dataset.state = payload.status; }
  // "Conectando…" también cuenta como no conectado (antes seguía diciendo EN DIRECTO mientras reconectaba).
  if (payload.status === 'connected') connectedPlatforms.add(payload.platform);
  else connectedPlatforms.delete(payload.platform);
}
// ONLINE si hay algún directo abierto en las plataformas conectadas; OFFLINE si no.
function updateLiveState(state) {
  const on = Object.values(state || {}).some(Boolean);
  const mode = $('connection-mode'); mode.textContent = on ? 'ONLINE' : 'OFFLINE'; mode.dataset.state = on ? 'connected' : 'disconnected';
  mode.title = on ? t('Directo abierto en: {list}', { list: Object.keys(state).filter(k => state[k]).map(k => PLATFORM_BADGES[k]?.title || k).join(', ') }) : t('Ningún directo abierto');
}
window.blizer.on('settings-changed', applySettings);
window.blizer.on('position-lock-changed', value => {
  locked = Boolean(value); panel.dataset.locked = String(locked); $('lock').textContent = locked ? '🔒' : '🔓'; $('lock').setAttribute('aria-pressed', String(locked));
  document.querySelectorAll('.resize-handle').forEach(h => h.style.display = locked ? 'none' : '');
});
window.blizer.onGlobalClickThrough(value => {
  clickThrough = Boolean(value); document.body.dataset.clickThrough = String(clickThrough);
  if (clickThrough) { followBottom = true; messages.scrollTop = messages.scrollHeight; hideJump(); }
});
window.blizer.on('chat-message', addLiveMessage);
window.blizer.on('seven-tv-emotes', updateSevenTvEmotes);
window.blizer.on('twitch-badges', updateTwitchBadges);
window.blizer.on('source-avatar', updateSourceAvatar);
window.blizer.on('platform-status', updatePlatformStatus);
window.blizer.on('live-state', updateLiveState);
// Aviso breve en la franja inferior al usar Ctrl+Alt+Shift+T.
let topmostTimer = null;
window.blizer.on('topmost-changed', on => {
  const note = $('topmost-note'); if (!note) return;
  note.textContent = t(on ? 'Siempre encima: activado' : 'Siempre encima: desactivado'); note.classList.add('flash');
  clearTimeout(topmostTimer); topmostTimer = setTimeout(() => { note.textContent = t('Ctrl+Alt+Shift+T: siempre encima'); note.classList.remove('flash'); }, 2500);
});
