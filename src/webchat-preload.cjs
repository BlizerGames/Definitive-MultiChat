// Preload de las páginas ocultas de Kick, TikTok, Instagram y X.
// La app abre la página pública del chat como lo haría un espectador sin sesión y aquí se leen los mensajes:
//  - Kick: se escuchan los mensajes que la propia página recibe por su WebSocket (la página renueva sola su token).
//  - TikTok: se leen los mensajes que la página pinta en el chat (el WebSocket de TikTok va cifrado en binario).
// Cada 10 s se envía un "latido" con el estado para que la app detecte páginas colgadas y las recargue.
'use strict';
const { ipcRenderer, webFrame } = require('electron');

const send = payload => { try { ipcRenderer.send('webchat', payload); } catch (_) {} };
const host = location.hostname;
const isKick = /(^|\.)kick\.com$/.test(host);
const isTiktok = /(^|\.)tiktok\.com$/.test(host);
const isInstagram = /(^|\.)instagram\.com$/.test(host);
const isX = /(^|\.)(x|twitter)\.com$/.test(host);
const isStarviosActivity = /(^|\.)starvios\.com$/.test(host) && location.pathname.startsWith('/popout/activity');
const isStarvios = /(^|\.)starvios\.com$/.test(host) && !isStarviosActivity;

// --- Mundo de la página: envolver WebSocket para saber si la conexión sigue viva (y, en Kick, leer el chat). ---
webFrame.executeJavaScript(`(() => {
  if (window.__mcbHooked) return; window.__mcbHooked = true;
  const Native = window.WebSocket; const kick = ${JSON.stringify(isKick)}; const xlive = ${JSON.stringify(isX)};
  const post = m => { try { window.postMessage(Object.assign({ __mcb: 1 }, m), location.origin); } catch (_) {} };
  // Kick: los follows llegan por el canal 'channel.{id}', no por el del chat. Se pide esa suscripción copiando la que hace la página.
  const slug = kick ? location.pathname.split('/')[2] || '' : '';   // /popout/{slug}/chat
  let channelId = null;
  const getChannelId = () => (channelId ? Promise.resolve(channelId) : fetch('/api/v2/channels/' + slug, { credentials: 'include' }).then(r => (r.ok ? r.json() : null)).then(j => (channelId = (j && j.id) || null)));
  function subscribeChannel(ws, nativeSend, data) {
    const template = String(data).split(String.fromCharCode(10)).find(l => l.indexOf('chatrooms.') >= 0 && l.indexOf('subscribe') >= 0);
    if (!slug || !template) return;
    getChannelId().then(id => {
      if (!id || ws.readyState !== 1) return;
      const cmd = template.replace(/chatrooms[.][^"]*/, 'channel.' + id).replace(/"id": *[0-9]+/, '"id":' + (900000 + Math.floor(Math.random() * 90000)));
      if (cmd !== template) nativeSend(cmd);
    }).catch(() => {});
  }
  function Hooked(url, protocols) {
    const ws = protocols === undefined ? new Native(url) : new Native(url, protocols);
    const watched = kick ? /realtime\\.[^/]*kick\\.com/.test(String(url)) : xlive ? /pscp[.]tv|periscope|chatman/i.test(String(url)) : true;
    if (xlive) ws.addEventListener('open', () => post({ t: 'sub' }));
    if (!watched) return ws;
    if (kick) {
      const nativeSend = ws.send.bind(ws);
      let channelSub = false;
      ws.send = data => {
        if (typeof data === 'string' && data.indexOf('chatrooms.') >= 0) { post({ t: 'sub' }); if (!channelSub && data.indexOf('subscribe') >= 0) { channelSub = true; subscribeChannel(ws, nativeSend, data); } }
        return nativeSend(data);
      };
    }
    ws.addEventListener('message', e => {
      post({ t: 'ws' });
      if (kick && typeof e.data === 'string' && e.data.indexOf('"push"') >= 0) post({ t: 'frame', data: e.data });
      if (xlive && typeof e.data === 'string' && e.data.indexOf('"kind"') >= 0) post({ t: 'xframe', data: e.data });
    });
    return ws;
  }
  Hooked.prototype = Native.prototype;
  for (const k of ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED']) Hooked[k] = Native[k];
  window.WebSocket = Hooked;
})()`).catch(() => {});

let wsAt = 0, subscribed = false;
window.addEventListener('message', event => {
  const d = event.data;
  if (event.source !== window || !d || d.__mcb !== 1) return;
  if (d.t === 'ws') wsAt = Date.now();
  else if (d.t === 'sub') subscribed = true;
  else if (d.t === 'frame' && typeof d.data === 'string' && d.data.length < 200000) { wsAt = Date.now(); subscribed = true; send({ kind: 'kick-frame', data: d.data }); }
  else if (d.t === 'xframe' && typeof d.data === 'string' && d.data.length < 200000) { wsAt = Date.now(); subscribed = true; send({ kind: 'x-frame', data: d.data }); }
});

// --- TikTok: leer el chat pintado en la página ---
const tiktok = { container: null, seededUntil: 0, seen: new WeakMap(), msgAt: 0 };
function textOf(node) {
  // Texto visible incluyendo emojis que TikTok pinta como imagen (usan alt).
  let out = '';
  node.childNodes.forEach(n => {
    if (n.nodeType === 3) out += n.nodeValue;
    else if (n.nodeType === 1) out += n.tagName === 'IMG' ? (n.getAttribute('alt') || '') : (n.tagName === 'BR' ? '\n' : textOf(n));
  });
  return out;
}
function readTiktokNode(node) {
  const type = node.getAttribute('data-e2e') || '';
  const nameEl = node.querySelector('[data-e2e="message-owner-name"]');
  const user = (nameEl?.getAttribute('title') || nameEl?.textContent || '').trim();
  let text = '';
  if (nameEl) {
    // El texto es todo lo que va después del bloque del nombre.
    const lines = (node.innerText || textOf(node)).split('\n').map(s => s.trim()).filter(Boolean);
    const at = lines.indexOf(user);
    text = (at >= 0 ? lines.slice(at + 1) : lines.slice(1)).join(' ');
  } else text = (node.innerText || '').replace(/\s+/g, ' ').trim();
  return { type, user, text };
}
// Aviso de TikTok "X ha seguido al anfitrión" en los idiomas de la app.
const FOLLOW_RE = /\s*(followed the (host|LIVE creator)|ha seguido al? (anfitri[oó]n|creador)|sigui[oó] al? (anfitri[oó]n|creador)|a suivi l['’]h[oô]te|(ha )?(iniziato a )?segui(to)? l['’]host|folgt (jetzt )?dem Host).*$/i;
function scanTiktok() {
  const container = document.querySelector('[data-e2e="live-chat-container"]');
  if (!container) { tiktok.container = null; return; }
  if (container !== tiktok.container) { tiktok.container = container; tiktok.seededUntil = Date.now() + 2500; }
  const seeding = Date.now() < tiktok.seededUntil;   // el historial que pinta la página al abrir no se repite
  const nodes = container.querySelectorAll('[data-e2e="chat-message"], [data-e2e*="gift"], [data-e2e*="social"]');
  for (const node of nodes) {
    if (node.parentElement?.closest('[data-e2e="chat-message"], [data-e2e*="gift"]')) continue;
    const m = readTiktokNode(node);
    const prev = tiktok.seen.get(node);
    if (prev && prev.user === m.user && prev.text === m.text) continue;
    tiktok.seen.set(node, m);
    // Mismo elemento cuyo texto solo se ha completado o recortado: no es un mensaje nuevo.
    // Si TikTok reutiliza el elemento para otro mensaje (otro autor u otro texto), sí lo es.
    if (prev && prev.text && prev.user === m.user && (m.text.startsWith(prev.text) || prev.text.startsWith(m.text))) continue;
    if (seeding || !m.text) continue;
    tiktok.msgAt = Date.now();
    const follow = FOLLOW_RE.test(m.text);
    if (/social/i.test(m.type) && !follow) continue;   // unirse, compartir…: no se muestran
    const user = m.user || (follow ? m.text.replace(FOLLOW_RE, '').trim() : '');
    send({ kind: 'tiktok-msg', type: follow ? 'follow' : /gift/i.test(m.type) ? 'gift' : 'chat', user: user.slice(0, 80), text: m.text.slice(0, 600) });
  }
}
if (isTiktok) {
  let pending = false;
  const schedule = () => { if (pending) return; pending = true; setTimeout(() => { pending = false; try { scanTiktok(); } catch (_) {} }, 150); };
  const start = () => { new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true, characterData: true }); schedule(); };
  if (document.documentElement) start(); else document.addEventListener('DOMContentLoaded', start);
}

// --- Instagram: leer los comentarios que pinta el directo ---
// Instagram no marca sus elementos con nombres estables, así que se reconoce un comentario por su forma:
// un bloque nuevo cuyo texto es "usuario" en una línea y el comentario debajo.
const insta = { seededUntil: 0, seen: new WeakSet(), recent: new Map(), msgAt: 0 };
const IG_NOISE = /^(se ha unido|joined|a rejoint|si è unito|ist beigetreten|ha empezado a seguir|started following)/i;
const loginPage = () => (isInstagram && /^\/accounts\/login/.test(location.pathname)) || (isX && /^\/(i\/flow\/login|login)/.test(location.pathname));
const instaLive = () => isInstagram && /\/live\/?$/.test(location.pathname) && Boolean(document.querySelector('textarea, [contenteditable="true"]'));
function readInstaNode(node) {
  if (!(node instanceof HTMLElement) || insta.seen.has(node) || node.closest('header, nav, [role="dialog"] header')) return;
  const lines = (node.innerText || '').split('\n').map(s => s.trim()).filter(Boolean);
  if (lines.length < 2 || lines.length > 12 || !/^[A-Za-z0-9._]{1,30}$/.test(lines[0])) return;
  const text = lines.slice(1).join(' ').replace(/\s+/g, ' ').trim();
  if (!text || text.length > 600 || IG_NOISE.test(text)) return;
  insta.seen.add(node);
  node.querySelectorAll('*').forEach(el => insta.seen.add(el));
  const key = lines[0] + '\u0000' + text, t = Date.now();
  if (t - (insta.recent.get(key) || 0) < 4000) return;   // la misma fila repintada
  insta.recent.set(key, t); if (insta.recent.size > 300) insta.recent.clear();
  if (t < insta.seededUntil) return;
  insta.msgAt = t;
  send({ kind: 'ig-msg', user: lines[0].slice(0, 80), text: text.slice(0, 600) });
}
if (isInstagram) {
  let wasLive = false;
  const start = () => new MutationObserver(records => {
    const live = instaLive();
    if (live && !wasLive) insta.seededUntil = Date.now() + 2500;   // los comentarios que ya había al abrir no se repiten
    wasLive = live;
    if (!live) return;
    for (const r of records) r.addedNodes.forEach(n => { try { readInstaNode(n); } catch (_) {} });
  }).observe(document.documentElement, { childList: true, subtree: true });
  if (document.documentElement) start(); else document.addEventListener('DOMContentLoaded', start);
}

// --- X: desde el perfil, saltar al directo en curso ---
if (isX) setInterval(() => {
  if (/^\/i\/broadcasts\//.test(location.pathname)) return;
  const a = document.querySelector('a[href*="/i/broadcasts/"]');
  if (a && a.href) location.href = a.href;
}, 4000);

if (isInstagram || isX) setInterval(() => { if (loginPage()) send({ kind: 'need-login' }); }, 5000);

// --- Starvios: leer el chat pintado en la página ---
const starvios = { box: null, seededUntil: 0, seen: new WeakSet(), msgAt: Date.now() };
const starviosBox = () => document.querySelector('.live-chat-message-list .overflow-y-auto');
const starviosLive = () => Boolean(document.querySelector('main a .ring-destructive, main a .bg-destructive'));
function starviosColor(el) {
  const m = String(el?.style?.color || '').match(/^rgb\((\d+), (\d+), (\d+)\)$/);
  return m ? '#' + m.slice(1).map(n => Number(n).toString(16).padStart(2, '0')).join('') : '';
}
function starviosBadges(root, name) {
  const out = [];
  root.querySelectorAll('[aria-label]').forEach(el => {
    if (!(el.compareDocumentPosition(name) & 4)) return;   // las insignias van antes del nombre
    const title = el.getAttribute('aria-label'), img = el.matches('img') ? el : el.querySelector('img');
    const icon = /vip/i.test(title) ? '💎' : /moder/i.test(title) ? '🛡️' : /anfitri|creador|streamer|propietari|host|owner/i.test(title) ? '👑' : '';
    if (img?.src || icon) out.push({ title, url: img?.src || '', icon });
  });
  return out;
}
function starviosText(root) {
  let text = ''; const emotes = [];
  (function walk(n) {
    n.childNodes.forEach(c => {
      if (c.nodeType === 3) text += c.nodeValue;
      else if (c.nodeType !== 1 || c.tagName === 'svg') return;
      else if (c.tagName === 'IMG') { const name = c.alt || c.title || 'emote', start = text.length; text += name; emotes.push({ start, end: text.length, name, url: c.src }); }
      else if (c.tagName === 'BR') text += '\n';
      else walk(c);
    });
  })(root);
  return { text, emotes };
}
function readStarviosNode(node) {
  if (node.matches('.chat-reward')) {
    const reward = node.querySelector('b'), p = node.querySelector('p'), name = reward?.parentElement?.querySelector(':scope > span:not([role="img"])');
    return { type: 'reward', user: name?.textContent || '', color: starviosColor(name), badges: name ? starviosBadges(node, name) : [], reward: reward?.textContent || '', cost: node.querySelector('.tabular-nums')?.textContent || '', ...(p ? starviosText(p) : { text: '' }) };
  }
  const line = node.querySelector('p'), name = line?.querySelector('button.font-semibold');
  const body = name && [...line.children].filter(c => name.compareDocumentPosition(c) & 4).find(c => c.matches('.text-foreground\\/90')) || name && line.lastElementChild;
  if (name && body && body !== name) return { type: 'chat', user: name.textContent, color: starviosColor(name), badges: starviosBadges(line, name), ...starviosText(body) };
  return { type: 'notice', user: node.querySelector('button.font-semibold, b, strong')?.textContent || '', ...starviosText(node) };
}
function scanStarvios() {
  const box = starviosBox();
  if (!box) { starvios.box = null; return; }
  if (box !== starvios.box) { starvios.box = box; starvios.seededUntil = Date.now() + 4000; }
  // Mientras la página pone «Cargando chat…» todavía no ha pintado el historial.
  if (box.children.length === 1 && /^(cargando|loading|carregando|chargement|caricamento)/i.test(box.textContent.trim())) { starvios.seededUntil = Date.now() + 4000; return; }
  const seeding = Date.now() < starvios.seededUntil;   // el historial que pinta la página al abrir no se repite
  for (const node of box.children) {
    if (starvios.seen.has(node)) continue;
    starvios.seen.add(node);
    if (seeding) continue;
    const m = readStarviosNode(node);
    if (m.type !== 'reward' && !m.text.trim()) continue;
    // Chat vacío: un único texto sin autor es relleno de la página («Sé el primero en escribir»).
    if (m.type === 'notice' && !m.user && box.children.length === 1) continue;
    starvios.msgAt = Date.now();
    send({ kind: 'starvios-msg', ...m });
  }
}
if (isStarvios) {
  let pending = false;
  const schedule = () => { if (pending) return; pending = true; setTimeout(() => { pending = false; try { scanStarvios(); } catch (_) {} }, 150); };
  const start = () => { new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true }); schedule(); };
  if (document.documentElement) start(); else document.addEventListener('DOMContentLoaded', start);
  setInterval(() => {
    const live = starviosLive();
    send({ kind: 'starvios-live', live });
    // Sin directo y sin mensajes: se recarga cada 3 minutos para engancharse al directo en cuanto empiece.
    if (!live && Date.now() - starvios.msgAt > 180000) location.reload();
  }, 10000);
}

// --- Starvios: actividad del canal (seguidores, subs, starvies, raids). Se lee la respuesta que la propia página pide cada minuto. ---
if (isStarviosActivity) {
  webFrame.executeJavaScript(`(() => {
    if (window.__mcbFetch) return; window.__mcbFetch = true;
    const native = window.fetch;
    window.fetch = function (input) {
      const req = native.apply(this, arguments);
      const url = typeof input === 'string' ? input : String((input && (input.url || input.href)) || '');
      if (url.indexOf('/rpc/creator_activity_feed') >= 0) req.then(r => (r.ok ? r.clone().json() : null)).then(d => { if (Array.isArray(d)) window.postMessage({ __mcb: 1, t: 'svact', items: d.slice(0, 300) }, location.origin); }).catch(() => {});
      return req;
    };
  })()`).catch(() => {});
  window.addEventListener('message', e => { if (e.source === window && e.data?.__mcb === 1 && e.data.t === 'svact') send({ kind: 'starvios-activity', items: e.data.items }); });
  setInterval(() => {
    let ok = false; try { ok = Object.keys(localStorage).some(k => k.startsWith('sb-') && k.endsWith('-auth-token')); } catch (_) {}
    send({ kind: 'starvios-session', ok });
  }, 10000);
}

if (isKick) {
  const slug = (location.pathname.match(/^\/popout\/([^/]+)/) || [])[1];
  const checkLive = () => fetch(`/api/v2/channels/${slug}/livestream`, { credentials: 'include' }).then(r => (r.ok ? r.json() : null)).then(j => { if (j) send({ kind: 'kick-live', live: Boolean(j.data) }); }).catch(() => {});
  if (slug) { setTimeout(checkLive, 4000); setInterval(checkLive, 60000); }
}
setInterval(() => {
  const ended = isTiktok && /LIVE (ha terminado|has ended)|El LIVE ha finalizado|LIVE ended/i.test(document.body?.innerText?.slice(0, 20000) || '');
  send({ kind: 'beat', wsAt, subscribed, hasChat: isTiktok ? Boolean(document.querySelector('[data-e2e="live-chat-container"]')) && !ended : isInstagram ? instaLive() : isStarvios ? Boolean(starviosBox()) : subscribed, ended, msgAt: tiktok.msgAt || insta.msgAt || starvios.msgAt });
}, 10000);
