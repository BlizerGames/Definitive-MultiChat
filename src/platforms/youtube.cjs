// Lector de chat de YouTube SIN API key, OAuth ni cuota.
// Lee el chat público del directo igual que lo hace el navegador (endpoint interno de YouTube).
// Es no oficial: si YouTube cambia su formato interno, este módulo puede necesitar un ajuste.
//
// v2.3: desde octubre de 2025 YouTube ya no deja el chat en la página normal del video. Ahora se lee la
// página del chat en ventana emergente (live_chat?v=ID&is_popout=1), que sí incluye el chat y el primer token.
'use strict';
const { t: tr, tp } = require('../i18n.cjs');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const PAGE_HEADERS = { 'User-Agent': UA, 'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8', 'Cookie': 'SOCS=CAI; CONSENT=YES+cb' };
const chatPageUrl = id => `https://www.youtube.com/live_chat?v=${id}&is_popout=1`;

// Acepta: URL de directo/video, ID de video (11 caracteres), @usuario, URL de canal o ID de canal UC...
function resolveSource(input) {
  const s = String(input || '').trim();
  if (!s) return null;
  let m;
  if ((m = s.match(/(?:[?&]v=|youtu\.be\/|\/live\/|\/embed\/|\/shorts\/)([\w-]{11})(?![\w-])/))) return { kind: 'video', videoId: m[1], url: `https://www.youtube.com/watch?v=${m[1]}` };
  if (/^[\w-]{11}$/.test(s) && !s.startsWith('@')) return { kind: 'video', videoId: s, url: `https://www.youtube.com/watch?v=${s}` };
  if ((m = s.match(/(@[\w.\-%]+)/))) return { kind: 'channel', url: `https://www.youtube.com/${m[1]}/live` };
  if ((m = s.match(/(UC[\w-]{22})/))) return { kind: 'channel', url: `https://www.youtube.com/channel/${m[1]}/live` };
  return null;
}

function extractJsonAfter(html, marker) {
  const at = html.indexOf(marker); if (at < 0) return null;
  const start = html.indexOf('{', at + marker.length); if (start < 0) return null;
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < html.length; i++) {
    const c = html[i];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true; else if (c === '{') depth++; else if (c === '}' && --depth === 0) { try { return JSON.parse(html.slice(start, i + 1)); } catch (_) { return null; } }
  }
  return null;
}


// Para un canal: /live redirige al directo actual y lo declara en <link rel="canonical">. Si no hay directo, apunta al canal.
function findLiveVideoId(html) {
  const m = html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})"/);
  return m ? m[1] : null;
}
const looksLikeConsent = (html, url) => /consent\.youtube\.com|consent\.google\.com/.test(String(url || '')) || /action="https:\/\/consent\.(youtube|google)\.com/.test(html);

// Página del chat emergente. Devuelve { ok:true, apiKey, clientVersion, continuation, fallback, actions }
// o { ok:false, reason } con reason: 'consent' | 'sin-datos' | 'sin-clave' | 'sin-chat' | 'repeticion' | 'sin-token'.
function parseChatPage(html, finalUrl) {
  if (looksLikeConsent(html, finalUrl)) return { ok: false, reason: 'consent' };
  const apiKey = (html.match(/"INNERTUBE_API_KEY":"([^"]+)"/) || [])[1];
  const clientVersion = (html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/) || html.match(/"INNERTUBE_CONTEXT_CLIENT_VERSION":"([^"]+)"/) || html.match(/"clientVersion":"([^"]+)"/) || [])[1] || '2.20241101.00.00';
  const data = extractJsonAfter(html, 'ytInitialData');
  if (!data) return { ok: false, reason: 'sin-datos' };
  if (!apiKey) return { ok: false, reason: 'sin-clave' };
  const chat = data.contents?.liveChatRenderer || data.contents?.twoColumnWatchNextResults?.conversationBar?.liveChatRenderer;
  if (!chat) return { ok: false, reason: 'sin-chat' };
  if (chat.isReplay) return { ok: false, reason: 'repeticion' };
  const c0 = chat.continuations?.[0] || {};
  const first = (c0.invalidationContinuationData || c0.timedContinuationData || c0.reloadContinuationData || {}).continuation;
  // Preferimos "Chat en directo" (todos los mensajes) frente a "Chat destacado" (filtrado); si falla, se usa el primero.
  const items = chat.header?.liveChatHeaderRenderer?.viewSelector?.sortFilterSubMenuRenderer?.subMenuItems || [];
  const all = items.find(i => i.selected === false)?.continuation?.reloadContinuationData?.continuation;
  const continuation = all || first;
  if (!continuation) return { ok: false, reason: 'sin-token' };
  return { ok: true, apiKey, clientVersion, continuation, fallback: all && first && all !== first ? first : null, actions: chat.actions || [] };
}

// Convierte runs de YouTube en { text, emotes } (solo emojis personalizados se muestran como imagen).
function runsToText(runs) {
  let text = ''; const twitchEmotes = [];
  for (const run of runs || []) {
    if (run.text !== undefined) { text += run.text; continue; }
    const e = run.emoji; if (!e) continue;
    const label = e.shortcuts?.[0] || e.image?.accessibility?.accessibilityData?.label || '';
    const url = e.image?.thumbnails?.slice(-1)[0]?.url;
    if (e.isCustomEmoji && url && label) { twitchEmotes.push({ start: text.length, end: text.length + label.length, name: label, url, source: 'twitch' }); text += label; }
    else text += e.emojiId && !/^UC/.test(e.emojiId) ? e.emojiId : (label || '');
  }
  return { text, twitchEmotes };
}
const simple = o => o?.simpleText || (o?.runs ? o.runs.map(r => r.text || '').join('') : '') || '';

// Insignias del autor: miembro del canal (imagen propia del canal) y moderador/propietario/verificado (iconos de YouTube).
const YT_ICONS = { OWNER: { icon: '🎥', title: 'Propietario' }, MODERATOR: { icon: '🔧', title: 'Moderador' }, VERIFIED: { icon: '✔', title: 'Verificado' } };
function youtubeBadges(list) {
  const out = [];
  for (const b of Array.isArray(list) ? list : []) {
    const r = b?.liveChatAuthorBadgeRenderer; if (!r) continue;
    const title = r.tooltip || r.accessibility?.accessibilityData?.label || '';
    const url = r.customThumbnail?.thumbnails?.slice(-1)[0]?.url;
    if (url && /^https:\/\//.test(url)) out.push({ cat: 'sub', url, title: title || 'Miembro' });
    else if (YT_ICONS[r.icon?.iconType]) out.push({ cat: 'global', ...YT_ICONS[r.icon.iconType] });
  }
  return out;
}
function parseChatItem(item) {
  if (!item) return null;
  const parsed = parseChatItemInner(item);
  if (parsed) { const r = Object.values(item)[0]; if (r && r.id) parsed.id = String(r.id); const b = youtubeBadges(r?.authorBadges); if (b.length) parsed.badges = b; }
  return parsed;
}
function parseChatItemInner(item) {
  const ts = r => Math.round(Number(r.timestampUsec) / 1000) || Date.now();
  let r;
  if ((r = item.liveChatTextMessageRenderer)) {
    const { text, twitchEmotes } = runsToText(r.message?.runs);
    return text ? { platform: 'youtube', user: simple(r.authorName) || 'YouTube', color: '', text, twitchEmotes, timestamp: ts(r) } : null;
  }
  if ((r = item.liveChatPaidMessageRenderer)) {
    const { text, twitchEmotes } = runsToText(r.message?.runs);
    return { platform: 'youtube', user: simple(r.authorName) || 'YouTube', color: '', title: `💰 Super Chat · ${simple(r.purchaseAmountText)}`, text, twitchEmotes, event: true, eventType: 'superChatEvent', timestamp: ts(r) };
  }
  if ((r = item.liveChatPaidStickerRenderer)) {
    const alt = r.sticker?.accessibility?.accessibilityData?.label || '';
    return { platform: 'youtube', user: simple(r.authorName) || 'YouTube', color: '', title: `💰 Super Sticker · ${simple(r.purchaseAmountText)}${alt ? ` · ${alt}` : ''}`, text: '', event: true, eventType: 'superStickerEvent', timestamp: ts(r) };
  }
  if ((r = item.liveChatMembershipItemRenderer)) {
    // Con headerPrimaryText ("Miembro desde hace 12 meses") es un aniversario de membresía; sin él, un miembro nuevo.
    const primary = simple(r.headerPrimaryText), level = simple(r.headerSubtext);
    const months = Number((primary.match(/\d+/) || [])[0] || 0);
    const head = primary ? `${months ? tr('💚 {n} como miembro', { n: tp(months, 'mes', 'meses') }) : tr('💚 Aniversario de miembro')}${level ? ` · ${level}` : ''}` : tr('💚 Nuevo miembro');
    return { platform: 'youtube', user: simple(r.authorName) || 'YouTube', color: '', title: head, text: runsToText(r.message?.runs).text, event: true, eventType: primary ? 'membershipMilestoneEvent' : 'membershipEvent', timestamp: ts(r) };
  }
  if ((r = item.liveChatSponsorshipsGiftPurchaseAnnouncementRenderer)) {
    const h = r.header?.liveChatSponsorshipsHeaderRenderer || {};
    return { platform: 'youtube', user: simple(h.authorName) || 'YouTube', color: '', title: (n => (n ? tr('🎁 Regala {n}', { n: tp(n, 'membresía', 'membresías') }) : tr('🎁 Regala membresías')))(Number((simple(h.primaryText).match(/\d+/) || [])[0] || 0)), text: '', event: true, eventType: 'membershipGiftEvent', timestamp: ts(r) };
  }
  if ((r = item.liveChatSponsorshipsGiftRedemptionAnnouncementRenderer)) {
    return { platform: 'youtube', user: simple(r.authorName) || 'YouTube', color: '', title: tr('🎁 Recibe una membresía de regalo'), text: '', event: true, eventType: 'membershipGiftReceivedEvent', timestamp: ts(r) };
  }
  return null;
}

function parseChatResponse(json) {
  const c = json?.continuationContents?.liveChatContinuation;
  if (!c) return { items: [], next: null, wait: 5000 };
  const items = [];
  for (const a of c.actions || []) {
    const item = a.addChatItemAction?.item;
    const parsed = parseChatItem(item);
    if (parsed) items.push(parsed);
  }
  const cont = c.continuations?.[0] || {};
  const d = cont.invalidationContinuationData || cont.timedContinuationData || cont.liveChatReplayContinuationData || cont.reloadContinuationData;
  return { items, next: d?.continuation || null, wait: Math.min(10000, Math.max(1500, Number(d?.timeoutMs) || 4000)) };
}


const REASONS = {
  consent: 'YouTube está pidiendo aceptar cookies y no deja leer el chat.',
  'sin-datos': 'YouTube devolvió una página con un formato que la app no reconoce.',
  'sin-clave': 'La página del chat no incluye la clave pública que hace falta.',
  'sin-chat': 'Ese directo no tiene chat disponible (¿terminado, chat desactivado o solo para miembros?).',
  repeticion: 'Ese video ya terminó; solo hay repetición del chat.',
  'sin-token': 'La página del chat no incluye el punto de partida para leerlo.'
};

// Cuándo se renueva la sesión del chat aunque no haya errores:
// - silentMs: sin ningún mensaje durante este tiempo. Cubre el caso de que el token de continuación se quede
//   "colgado" (YouTube sigue respondiendo 200 pero ya no entrega mensajes) y el de reiniciar el directo con @canal
//   (el directo nuevo tiene otro ID y el chat viejo se queda mudo para siempre).
// - maxAgeMs: aunque haya mensajes, se renueva periódicamente para no depender de una sesión de horas.
// Los mensajes repetidos al renovar se descartan por su ID.
const REFRESH = { silentMs: 8 * 60 * 1000, maxAgeMs: 60 * 60 * 1000 };

function createYoutubeReader({ emit, status, log = () => {}, refresh = REFRESH, fetchImpl }) {
  const doFetch = fetchImpl || ((...a) => fetch(...a));
  let generation = 0, timer = null, wake = null, forceRefresh = false;
  const sleep = ms => new Promise(res => { wake = res; timer = setTimeout(res, ms); });
  const interrupt = () => { clearTimeout(timer); const w = wake; wake = null; w?.(); };
  const headers = { ...PAGE_HEADERS };
  const seen = new Set();
  function emitOnce(m) {
    if (m.id) {
      if (seen.has(m.id)) return;
      seen.add(m.id);
      if (seen.size > 3000) { let i = 0; for (const k of seen) { if (i++ > 1000) break; seen.delete(k); } }
    }
    emit(m);
  }

  async function getPage(url) {
    const res = await doFetch(url, { headers, redirect: 'follow', signal: AbortSignal.timeout(15000) });
    const html = await res.text();
    log(`GET ${url.replace(/\?.*$/, '?…')} → HTTP ${res.status}, ${html.length} bytes, final=${String(res.url || '').replace(/\?.*$/, '?…')}`);
    return { res, html };
  }

  async function run(source, gen) {
    const alive = () => gen === generation;
    let videoId = source.videoId || null, session = null, failures = 0, noChatTimes = 0, firstSession = true;
    while (alive()) {
      try {
        if (session) {
          const t = Date.now();
          const why = forceRefresh ? 'forzado' : t - session.lastItemAt > refresh.silentMs ? 'sin mensajes' : t - session.startedAt > refresh.maxAgeMs ? 'sesión antigua' : '';
          if (why) {
            log(`renovando sesión del chat (${why})`);
            session = null;
            if (source.kind === 'channel') videoId = null;   // por si el directo se reinició con otro ID
          }
        }
        forceRefresh = false;
        if (!session) {
          if (!videoId) {                       // canal: buscar el directo actual
            const { res, html } = await getPage(source.url);
            if (!alive()) return;
            if (looksLikeConsent(html, res.url)) { log('consent en /live'); status('error', REASONS.consent); await sleep(30000); continue; }
            videoId = findLiveVideoId(html);
            log(`directo encontrado: ${videoId || 'ninguno'}`);
            if (!videoId) { status('connecting', tr('Esperando a que empieces un directo…')); await sleep(30000); continue; }
          }
          const { res, html } = await getPage(chatPageUrl(videoId));
          if (!alive()) return;
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const page = parseChatPage(html, res.url);
          if (!page.ok) {
            log(`página del chat no válida: ${page.reason}`);
            noChatTimes++;
            status(page.reason === 'consent' || noChatTimes >= 3 ? 'error' : 'connecting', `${tr(REASONS[page.reason])} ${tr('Reintentando…')}`);
            if (source.kind === 'channel') videoId = null;
            await sleep(30000); continue;
          }
          const t = Date.now();
          session = { ...page, startedAt: t, lastItemAt: t }; failures = 0; noChatTimes = 0;
          log(`chat listo: ${page.actions.length} acciones iniciales, clientVersion=${page.clientVersion}`);
          status('connected', tr('Chat de YouTube conectado.'));
          // En la primera conexión solo se muestra el historial de los últimos 30 s; al renovar, lo que no se haya visto.
          const cutoff = firstSession ? t - 30000 : t - 10 * 60 * 1000;
          firstSession = false;
          for (const m of parseChatResponse({ continuationContents: { liveChatContinuation: { actions: page.actions } } }).items) if (m.timestamp >= cutoff) emitOnce(m);
        }
        const res = await doFetch(`https://www.youtube.com/youtubei/v1/live_chat/get_live_chat?key=${encodeURIComponent(session.apiKey)}&prettyPrint=false`, {
          method: 'POST', headers: { 'User-Agent': UA, 'Content-Type': 'application/json', 'Cookie': PAGE_HEADERS.Cookie },
          body: JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: session.clientVersion, hl: 'es' } }, continuation: session.continuation }),
          signal: AbortSignal.timeout(15000)
        });
        if (!alive()) return;
        if (!res.ok) { log(`POST get_live_chat → HTTP ${res.status}`); throw new Error(`HTTP ${res.status}`); }
        const { items, next, wait } = parseChatResponse(await res.json());
        if (!alive()) return;
        if (!next) {
          if (session.fallback) { log('token "chat en directo" sin respuesta; usando chat destacado'); session.continuation = session.fallback; session.fallback = null; continue; }
          log('sin continuación: directo terminado o chat cerrado');
          session = null; if (source.kind === 'channel') videoId = null;
          status('connecting', tr('El directo terminó o el chat se cerró. Buscando de nuevo…')); await sleep(30000); continue;
        }
        session.continuation = next; session.fallback = null; failures = 0;
        if (items.length) session.lastItemAt = Date.now();
        for (const m of items) emitOnce(m);
        await sleep(wait);
      } catch (e) {
        if (!alive()) return;
        failures++; log(`error: ${e.message} (fallo ${failures})`);
        if (failures >= 3) session = null;
        status(failures >= 3 ? 'error' : 'connecting', tr('No se pudo conectar con YouTube ({error}). Reintentando…', { error: e.message }));
        await sleep(Math.min(30000, 3000 * failures));
      }
    }
  }
  return {
    connect(input) {
      const source = resolveSource(input);
      if (!source) { status('error', tr('Escribe tu @usuario de YouTube, la URL del directo o el ID del video.')); return false; }
      this.disconnect(true); const gen = ++generation; seen.clear(); forceRefresh = false;
      log(`--- conectar: ${source.kind} ${source.videoId || source.url}`);
      status('connecting', tr('Buscando el chat de YouTube…')); run(source, gen); return true;
    },
    // Tras reanudar el equipo: renueva la sesión al momento en vez de esperar al siguiente fallo.
    reconnect() { forceRefresh = true; interrupt(); },
    disconnect(silent) {
      generation++; interrupt();   // despierta el bucle anterior para que termine (antes se quedaba esperando para siempre)
      if (!silent) status('disconnected', tr('YouTube desconectado.'));
    }
  };
}

module.exports = { youtubeBadges, REFRESH, resolveSource, parseChatPage, findLiveVideoId, parseChatItem, parseChatResponse, runsToText, createYoutubeReader };
