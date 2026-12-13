// Lector de chat de Kick SIN claves ni cuenta.
// Kick ya no usa Pusher: su chat va por un servidor propio con un token de invitado que caduca cada 45 minutos.
// En lugar de imitar ese sistema (y que se rompa al caducar el token), la app abre el chat emergente público
// (kick.com/popout/CANAL/chat) en una ventana oculta y escucha los mensajes que esa página recibe.
// La propia página de Kick renueva su token, y el guardián de webpage-reader.cjs la recarga si se queda colgada.
'use strict';
const { t: tr, tp } = require('../i18n.cjs');

function parseKickChannel(input) {
  let s = String(input || '').trim();
  if (!s) return null;
  s = s.replace(/^(https?:\/\/)?(www\.)?kick\.com\//i, '').replace(/^popout\//i, '').replace(/^@/, '').replace(/[/?#].*$/, '');
  return /^[A-Za-z0-9_-]{1,40}$/.test(s) ? s.toLowerCase() : null;
}

// "[emote:37226:KEKW] hola" → texto "KEKW hola" + posición de la imagen.
function parseKickContent(content) {
  const raw = String(content || '');
  const twitchEmotes = [];
  let text = '', cursor = 0, m;
  const re = /\[emote:(\d+):([^\]\s]{1,60})\]/g;
  while ((m = re.exec(raw))) {
    text += raw.slice(cursor, m.index);
    twitchEmotes.push({ start: text.length, end: text.length + m[2].length, name: m[2], url: `https://files.kick.com/emotes/${m[1]}/fullsize`, source: 'kick' });
    text += m[2];
    cursor = m.index + m[0].length;
  }
  text += raw.slice(cursor);
  return { text, twitchEmotes };
}

const ts = v => { const t = Date.parse(v); return Number.isFinite(t) ? t : Date.now(); };
const validColor = c => (/^#[0-9a-f]{6}$/i.test(String(c || '')) ? c : '');
const plural = tp;

// Insignias: badges_v2 trae imagen y si es global o del canal. Las de nivel no marcadas como "selected" no se muestran (igual que en Kick).
const KICK_ICONS = { broadcaster: '🎥', moderator: '🔧', vip: '💎', og: 'OG', verified: '✔', founder: '★', staff: 'K', sub_gifter: '🎁', subscriber: '⭐' };
function kickBadges(identity) {
  const out = [];
  const v2 = Array.isArray(identity?.badges_v2) ? identity.badges_v2 : [];
  for (const b of v2) {
    if (b?.selected === false) continue;
    const name = String(b?.name || b?.type || '');
    const cat = /sub/i.test(name) && !/gift/i.test(name) ? 'sub' : b?.badge_type === 'channel' ? 'channel' : 'global';
    const url = /^https:\/\//.test(String(b?.image_url || '')) ? b.image_url : '';
    const title = name + (b?.metadata?.level ? ` ${b.metadata.level}` : '');
    if (url) out.push({ cat, url, title }); else if (KICK_ICONS[name]) out.push({ cat, icon: KICK_ICONS[name], title });
  }
  if (!v2.length) for (const b of Array.isArray(identity?.badges) ? identity.badges : []) {
    const name = String(b?.type || '');
    if (KICK_ICONS[name]) out.push({ cat: name === 'subscriber' ? 'sub' : 'global', icon: KICK_ICONS[name], title: b.text || name });
  }
  return out;
}
function kickEventToMessage(event, data) {
  const name = String(event || '').replace(/^App\\Events\\/, '');
  const d = data && typeof data === 'object' ? data : {};
  const base = { platform: 'kick', color: '' };
  if (name === 'ChatMessageEvent') {
    const { text, twitchEmotes } = parseKickContent(d.content);
    if (!text) return null;
    return { ...base, badges: kickBadges(d.sender?.identity), id: d.id ? `kick:${d.id}` : undefined, user: d.sender?.username || 'Kick', color: validColor(d.sender?.identity?.color), text, twitchEmotes, timestamp: ts(d.created_at) };
  }
  if (name === 'SubscriptionEvent') {
    const months = Number(d.months || 0);
    return { ...base, user: d.username || tr('Alguien'), title: months > 1 ? tr('⭐ {n} suscrito', { n: plural(months, 'mes', 'meses') }) : tr('⭐ Nueva sub'), text: '', event: true, eventType: 'sub', timestamp: Date.now() };
  }
  if (name === 'GiftedSubscriptionsEvent') {
    const list = Array.isArray(d.gifted_usernames) ? d.gifted_usernames : [];
        return { ...base, user: d.gifter_username || tr('Alguien anónimo'), title: list.length === 1 ? tr('🎁 Regala una sub a {to}', { to: list[0] }) : list.length ? tr('🎁 Regala {n} a la comunidad', { n: plural(list.length, 'sub', 'subs') }) : tr('🎁 Regala subs a la comunidad'), text: list.length > 1 ? tr('Para: {list}', { list: list.slice(0, 25).join(', ') + (list.length > 25 ? ' ' + tr('y {n} más', { n: list.length - 25 }) : '') }) : '', event: true, eventType: 'subgift', timestamp: Date.now() };
  }
  if (name === 'FollowersUpdated') {
    // Kick también avisa cuando alguien deja de seguir (followed: false); solo se muestran los follows nuevos.
    if (d.followed === false || !d.username) return null;
    return { ...base, user: d.username, title: tr('❤️ Nuevo seguidor'), text: '', event: true, eventType: 'follow', timestamp: Date.now() };
  }
  if (name === 'StreamHostEvent') {
    return { ...base, user: d.host_username || tr('Alguien'), title: `${tr('🚀 Raid')} · ${tr('con {n} espectadores', { n: d.number_viewers || tr('varios') })}`, text: '', event: true, eventType: 'raid', timestamp: Date.now() };
  }
  if (name === 'KicksGifted') {
    const amount = d.gift?.amount, gift = d.gift?.name;
    const msg = String(d.message || '').trim();
    const head = `💚 ${amount ? plural(amount, 'Kick', 'Kicks') : 'Kicks'}${gift ? ` · ${gift}` : ''}`;
    return { ...base, user: d.sender?.username || tr('Alguien'), title: head, text: msg, event: true, eventType: 'kicks', timestamp: Date.now() };
  }
  return null;
}

// Un frame del WebSocket puede traer varios JSON separados por saltos de línea.
function parseKickFrame(raw) {
  const out = [];
  for (const line of String(raw || '').split('\n')) {
    if (!line.trim()) continue;
    let obj; try { obj = JSON.parse(line); } catch (_) { continue; }
    const pub = obj?.push?.pub?.data;
    if (!pub || !/^(chatrooms|channel)[.]/.test(String(obj.push.channel || ''))) continue;
    let data = pub.data;
    if (typeof data === 'string') { try { data = JSON.parse(data); } catch (_) { continue; } }
    const msg = kickEventToMessage(pub.event, data);
    if (msg) out.push(msg);
  }
  return out;
}

const kickAdapter = {
  platform: 'kick',
  name: 'Kick',
  get inputError() { return tr('Escribe el nombre de tu canal de Kick (como aparece en kick.com/nombre).'); },
  parseInput(input) { const slug = parseKickChannel(input); return slug ? { slug, label: slug } : null; },
  url: t => `https://kick.com/popout/${encodeURIComponent(t.slug)}/chat`,
  waitingMessage: x => tr('No se encuentra el chat de Kick de "{slug}". ¿Está bien escrito el canal? Reintentando…', { slug: x.slug }),
  handle(p, api) { if (p.kind === 'kick-frame') for (const m of parseKickFrame(p.data)) api.emit(m); }
};

module.exports = { kickBadges, parseKickChannel, parseKickContent, parseKickFrame, kickEventToMessage, kickAdapter };
