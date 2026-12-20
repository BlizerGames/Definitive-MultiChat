// Pruebas de v2.4: guardianes anti-congelación, Kick y TikTok.
const assert = require('node:assert/strict');
const tw = require('../src/platforms/twitch.cjs');
const yt = require('../src/platforms/youtube.cjs');
const kick = require('../src/platforms/kick.cjs');
const tt = require('../src/platforms/tiktok.cjs');
const { createWebPageReader } = require('../src/platforms/webpage-reader.cjs');
let n = 0; const ok = (name) => console.log(`  ✔ ${name}`, ++n && '');
const wait = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  console.log('Twitch · emotes después de emojis');
  let m = tw.parsePrivmsg('@display-name=A;emotes=25:3-7 :a!a@a.tmi.twitch.tv PRIVMSG #c :😀😀 Kappa');
  assert.equal(m.twitchEmotes.length, 1); assert.equal(m.twitchEmotes[0].name, 'Kappa');
  assert.equal(m.text.slice(m.twitchEmotes[0].start, m.twitchEmotes[0].end), 'Kappa'); ok('posición correcta con emojis antes (code points → UTF-16)');
  m = tw.parsePrivmsg('@display-name=A;emotes=25:0-4 :a!a@a.tmi.twitch.tv PRIVMSG #c :Kappa');
  assert.equal(m.text.slice(m.twitchEmotes[0].start, m.twitchEmotes[0].end), 'Kappa'); ok('sin emojis sigue igual');

  console.log('Twitch · guardián de conexión (conexión medio abierta)');
  let clock = 1_000_000; const sockets = [];
  class WS { constructor(url) { this.url = url; this.l = {}; this.sent = []; sockets.push(this); setTimeout(() => this.l.open?.forEach(f => f({})), 0); }
    addEventListener(t, f) { (this.l[t] ||= []).push(f); } send(x) { this.sent.push(x); } close() { this.closed = true; /* una conexión muerta NO emite 'close' */ }
    push(d) { this.l.message.forEach(f => f({ data: d })); } }
  const sts = [];
  const r = tw.createTwitchReader({ emit() {}, status: (s, t) => sts.push([s, t]), sendEmotes() {}, WebSocketImpl: WS, keepalive: { pingEvery: 60000, deadAfter: 150000, check: 5 }, now: () => clock });
  r.connect('canal'); await wait(10);
  sockets[0].push(':tmi.twitch.tv 001 j :Welcome\r\n');
  clock += 61000; await wait(20);
  assert.ok(sockets[0].sent.includes('PING :multichatblizer')); ok('envía PING propio cada minuto');
  sockets[0].push(':tmi.twitch.tv PONG tmi.twitch.tv :multichatblizer\r\n');
  clock += 100000; await wait(20); assert.equal(sockets.length, 1); ok('si responde, mantiene la conexión');
  clock += 160000; await wait(30);
  assert.equal(sockets[0].closed, true); assert.equal(sts.at(-1)[0], 'connecting'); assert.match(sts.at(-1)[1], /dejó de responder/); ok('sin respuesta → descarta la conexión sin esperar a "close"');
  await wait(1100); assert.equal(sockets.length, 2); ok('abre una conexión nueva');
  r.reconnect(); await wait(600); assert.equal(sockets.length, 3); ok('reconnect() tras reanudar el equipo');
  r.disconnect(); clock += 999999; await wait(30); assert.equal(sockets.length, 3); ok('desconectado: el guardián no reabre');
  class Boom { constructor() { throw new Error('sin red'); } }
  const sts2 = []; const r2 = tw.createTwitchReader({ emit() {}, status: (s, t) => sts2.push(s), sendEmotes() {}, WebSocketImpl: Boom });
  r2.connect('canal'); assert.equal(sts2.at(-1), 'connecting'); r2.disconnect(true); ok('error al crear el socket → programa reintento (antes se quedaba parado)');

  console.log('YouTube · deduplicado y renovación de sesión');
  const item = (id, text, usec) => ({ addChatItemAction: { item: { liveChatTextMessageRenderer: { id, message: { runs: [{ text }] }, authorName: { simpleText: 'U' }, timestampUsec: String(usec) } } } });
  assert.equal(yt.parseChatItem(item('abc', 'hola', Date.now() * 1000).addChatItemAction.item).id, 'abc'); ok('cada mensaje lleva su id');
  const nowUs = () => Date.now() * 1000;
  const page = actions => `<script>"INNERTUBE_API_KEY":"K","INNERTUBE_CLIENT_VERSION":"2.1"; var ytInitialData = ${JSON.stringify({ contents: { liveChatRenderer: { isReplay: false, actions, continuations: [{ invalidationContinuationData: { continuation: 'C0' } }] } } })};</script>`;
  let pages = 0, polls = 0; const got = [];
  const fakeFetch = async (url) => {
    if (url.includes('live_chat?v=')) { pages++; const acts = [item('m1', 'uno', nowUs())]; return { ok: true, status: 200, url, text: async () => page(acts) }; }
    polls++;
    const actions = polls === 1 ? [item('m2', 'dos', nowUs())] : [];
    return { ok: true, status: 200, json: async () => ({ continuationContents: { liveChatContinuation: { actions, continuations: [{ invalidationContinuationData: { continuation: 'C' + polls, timeoutMs: 1500 } }] } } }) };
  };
  const yr = yt.createYoutubeReader({ emit: x => got.push(x.text), status() {}, fetchImpl: fakeFetch, refresh: { silentMs: 50, maxAgeMs: 60 * 60 * 1000 } });
  yr.connect('dQw4w9WgXcQ'); await wait(100);
  assert.deepEqual(got, ['uno', 'dos']); ok('primera sesión: historial reciente + mensajes nuevos');
  yr.reconnect(); await wait(100);
  assert.ok(pages >= 2); assert.deepEqual(got, ['uno', 'dos']); ok('renovar la sesión no repite mensajes ya mostrados');
  yr.disconnect(true); const pagesAt = pages; await wait(1700); assert.equal(pages, pagesAt); ok('desconectar detiene el bucle (no queda esperando para siempre)');

  console.log('Kick · parseo');
  assert.equal(kick.parseKickChannel('https://kick.com/XQC'), 'xqc'); assert.equal(kick.parseKickChannel('kick.com/popout/mi-canal/chat'), 'mi-canal');
  assert.equal(kick.parseKickChannel('@Pepe_1'), 'pepe_1'); assert.equal(kick.parseKickChannel('hola que tal'), null); assert.equal(kick.parseKickChannel(''), null); ok('canal desde nombre, @, URL y popout');
  const c = kick.parseKickContent('hola [emote:37226:KEKW] y [emote:1:LUL]');
  assert.equal(c.text, 'hola KEKW y LUL'); assert.equal(c.twitchEmotes.length, 2); assert.equal(c.text.slice(c.twitchEmotes[0].start, c.twitchEmotes[0].end), 'KEKW');
  assert.equal(c.twitchEmotes[0].url, 'https://files.kick.com/emotes/37226/fullsize'); ok('emotes [emote:id:nombre] → imagen');
  const frame = JSON.stringify({ push: { channel: 'chatrooms.29224752.v2', pub: { data: { event: 'App\\Events\\ChatMessageEvent', data: JSON.stringify({ id: 'x1', content: '[emote:6004745:3mrVision] hola', type: 'message', created_at: '2026-11-19T13:07:22+00:00', sender: { username: 'Kisiji', identity: { color: '#E4D88F' } } }) } } } });
  let km = kick.parseKickFrame(frame + '\n' + JSON.stringify({}) + '\n');
  assert.equal(km.length, 1); assert.equal(km[0].user, 'Kisiji'); assert.equal(km[0].color, '#E4D88F'); assert.equal(km[0].text, '3mrVision hola'); assert.equal(km[0].platform, 'kick');
  assert.equal(km[0].timestamp, Date.parse('2026-11-19T13:07:22+00:00')); ok('frame real de Kick (formato capturado en 2026-11)');
  const ev = (event, data) => kick.parseKickFrame(JSON.stringify({ push: { channel: 'chatrooms.1.v2', pub: { data: { event: 'App\\Events\\' + event, data: JSON.stringify(data) } } } }))[0];
  assert.equal(ev('SubscriptionEvent', { username: 'Ana', months: 3 }).title, '⭐ 3 meses suscrito');
  const gk = ev('GiftedSubscriptionsEvent', { gifter_username: 'Leo', gifted_usernames: ['a', 'b'] }); assert.equal(gk.title, '🎁 Regala 2 subs a la comunidad'); assert.equal(gk.text, 'Para: a, b');
  assert.equal(ev('StreamHostEvent', { host_username: 'X', number_viewers: 40 }).title, '🚀 Raid · con 40 espectadores');
  const kk = ev('KicksGifted', { sender: { username: 'Z' }, gift: { amount: 100, name: 'Rage' }, message: 'gg' }); assert.equal(kk.title, '💚 100 Kicks · Rage'); assert.equal(kk.text, 'gg');
  assert.equal(ev('UserBannedEvent', { user: { username: 'q' } }), undefined); ok('subs, regalos, raids y Kicks; baneos ignorados');
  assert.equal(kick.parseKickFrame('{"push":{"channel":"channel.5","pub":{"data":{"event":"App\\\\Events\\\\ChatMessageEvent","data":"{}"}}}}').length, 0); ok('solo canales chatrooms.*');

  console.log('TikTok · parseo');
  assert.equal(tt.parseTiktokUser('@pepe.lu_1'), 'pepe.lu_1'); assert.equal(tt.parseTiktokUser('https://www.tiktok.com/@dalilasinmas/live'), 'dalilasinmas');
  assert.equal(tt.parseTiktokUser('mal usuario'), null); ok('usuario desde @, nombre o URL');
  assert.deepEqual(tt.tiktokPayloadToMessage({ type: 'chat', user: 'gemma', text: 'hola' }).text, 'hola');
  assert.equal(tt.tiktokPayloadToMessage({ type: 'gift', user: 'x', text: 'envió Rosa' }).event, true);
  assert.equal(tt.tiktokPayloadToMessage({ type: 'chat', user: 'x', text: '  ' }), null); ok('mensajes, regalos y vacíos');

  console.log('Kick/TikTok · guardián de la página oculta');
  let t0 = 5_000_000; const pagesOpened = []; const st3 = []; const out3 = [];
  const openPage = opts => { const p = { opts, reloads: 0, destroyed: false, reload() { this.reloads++; }, destroy() { this.destroyed = true; } }; pagesOpened.push(p); return p; };
  const timing = { check: 1e9, beatTimeout: 45000, wsTimeout: 90000, noChatTimeout: 40000, waitingReload: 60000, silentReload: 20 * 60 * 1000, minReloadGap: 15000 };
  const wr = createWebPageReader({ adapter: kick.kickAdapter, openPage, emit: x => out3.push(x), status: (s, t) => st3.push([s, t]), timing, now: () => t0 });
  assert.equal(wr.connect('no vale!'), false); assert.equal(st3.at(-1)[0], 'error'); ok('canal no válido → error claro');
  assert.equal(wr.connect('3mr'), true); const pg = pagesOpened[0];
  assert.equal(pg.opts.url, 'https://kick.com/popout/3mr/chat'); ok('abre el chat emergente público');
  t0 += 10000; pg.opts.onPayload({ kind: 'beat', wsAt: t0, hasChat: true }); assert.equal(st3.at(-1)[0], 'connected'); ok('latido con chat → conectado');
  pg.opts.onPayload({ kind: 'kick-frame', data: frame }); pg.opts.onPayload({ kind: 'kick-frame', data: frame });
  assert.equal(out3.length, 1); ok('mensajes repetidos (mismo id) se muestran una vez');
  t0 += 20000; pg.opts.onPayload({ kind: 'beat', wsAt: t0 - 95000, hasChat: true }); wr._check(); assert.equal(pg.reloads, 1); ok('WebSocket sin tráfico → recarga la página');
  t0 += 50000; wr._check(); assert.equal(pg.reloads, 2); ok('página sin latidos (colgada) → recarga');
  t0 += 10000; wr._check(); assert.equal(pg.reloads, 2); ok('no recarga en bucle (espera mínima entre recargas)');
  wr.reconnect(); assert.equal(pg.reloads, 3); ok('reconnect() tras reanudar el equipo');
  wr.disconnect(); assert.equal(pg.destroyed, true); assert.equal(st3.at(-1)[0], 'disconnected'); ok('desconectar cierra la ventana oculta');

  const st4 = [];
  const tr = createWebPageReader({ adapter: tt.tiktokAdapter, openPage, emit() {}, status: (s, t) => st4.push([s, t]), timing, now: () => t0 });
  tr.connect('@alguien'); const pg2 = pagesOpened.at(-1);
  assert.equal(pg2.opts.url, 'https://www.tiktok.com/@alguien/live');
  t0 += 41000; pg2.opts.onPayload({ kind: 'beat', hasChat: false }); tr._check();
  assert.match(st4.at(-1)[1], /Esperando a que @alguien empiece/); ok('sin directo → espera y lo dice');
  t0 += 61000; pg2.opts.onPayload({ kind: 'beat', hasChat: false }); tr._check(); assert.ok(pg2.reloads >= 1); ok('mientras espera, recarga cada minuto para engancharse al directo');
  tr.disconnect(true);

  console.log('Insignias');
  assert.deepEqual(tw.parseBadges('subscriber/12,moderator/1'), [{ set: 'subscriber', version: '12' }, { set: 'moderator', version: '1' }]);
  assert.deepEqual(tw.parsePrivmsg('@badges=vip/1;source-badges=subscriber/3;display-name=A;emotes= :a!a@a.tmi.twitch.tv PRIVMSG #c :hi').badges, [{ set: 'subscriber', version: '3' }]); ok('Twitch: badges y source-badges (chat compartido)');
  assert.deepEqual(tw.normalizeBadgeSets([{ set_id: 'subscriber', versions: [{ id: '0', image_url_2x: 'https://x/2', title: 'Sub' }, { id: '1', image_url_2x: 'javascript:x' }] }]), { subscriber: { 0: { url: 'https://x/2', title: 'Sub' } } }); ok('Twitch: sets de IVR normalizados, URLs no https fuera');
  const yb = yt.youtubeBadges([{ liveChatAuthorBadgeRenderer: { customThumbnail: { thumbnails: [{ url: 'https://yt/1' }, { url: 'https://yt/2' }] }, tooltip: 'Miembro (6 meses)' } }, { liveChatAuthorBadgeRenderer: { icon: { iconType: 'MODERATOR' }, tooltip: 'Moderador' } }]);
  assert.equal(yb[0].cat, 'sub'); assert.equal(yb[0].url, 'https://yt/2'); assert.equal(yb[1].cat, 'global'); assert.equal(yb[1].icon, '🔧'); ok('YouTube: miembro (imagen del canal) y moderador');
  const kb = kick.kickBadges({ badges_v2: [{ name: 'level', badge_type: 'global', image_url: 'https://k/l.png', metadata: { level: 9 }, selected: true }, { name: 'level', badge_type: 'global', image_url: 'https://k/x.png', selected: false }, { name: 'subscriber', badge_type: 'channel', image_url: 'https://k/s.png' }, { name: 'custom', badge_type: 'channel', image_url: 'https://k/c.png' }] });
  assert.deepEqual(kb.map(b => b.cat), ['global', 'sub', 'channel']); ok('Kick: global, suscriptor y del canal; las no seleccionadas fuera');

  const kf = kick.kickEventToMessage('App\\Events\\FollowersUpdated', { username: 'pepe', followed: true, followersCount: 10 });
  assert.equal(kf.eventType, 'follow'); assert.equal(kf.user, 'pepe');
  assert.equal(kick.kickEventToMessage('App\\Events\\FollowersUpdated', { username: 'pepe', followed: false }), null);
  assert.equal(kick.parseKickFrame(JSON.stringify({ push: { channel: 'channel.42', pub: { data: { event: 'App\\Events\\FollowersUpdated', data: JSON.stringify({ username: 'ana', followed: true }) } } } })).length, 1); ok('Kick: follows nuevos sí, unfollows no');
  assert.equal(tt.tiktokPayloadToMessage({ type: 'follow', user: 'gemma', text: 'gemma followed the host' }).eventType, 'follow'); ok('TikTok: aviso de follow');
  const hl = tw.parsePrivmsg('@msg-id=highlighted-message;display-name=Ana;tmi-sent-ts=1 :ana!ana@ana.tmi.twitch.tv PRIVMSG #canal :mírame');
  assert.equal(hl.highlighted, true); assert.equal(hl.userInput, 'mírame'); ok('Twitch: mensaje destacado marcado para fijar');

  const ig = require('../src/platforms/instagram.cjs');
  assert.equal(ig.parseInstagramUser('https://www.instagram.com/Pepe.G_1/live/'), 'pepe.g_1');
  assert.equal(ig.parseInstagramUser('@ana'), 'ana'); assert.equal(ig.parseInstagramUser('accounts'), null);
  assert.equal(ig.instagramAdapter.url({ user: 'ana' }), 'https://www.instagram.com/ana/live/');
  assert.equal(ig.instagramPayloadToMessage({ user: 'ana', text: 'hola' }).platform, 'instagram');
  assert.equal(ig.instagramPayloadToMessage({ user: 'ana', text: ' ' }), null); ok('Instagram: usuario, URL y comentarios');
  const xx = require('../src/platforms/x.cjs');
  assert.equal(xx.parseXSource('https://x.com/i/broadcasts/1YqKDqWqdPLxV').broadcast, '1YqKDqWqdPLxV');
  assert.equal(xx.parseXSource('https://twitter.com/Pepe_G').user, 'Pepe_G'); assert.equal(xx.parseXSource('x.com/home'), null);
  const xframe = JSON.stringify({ kind: 1, payload: JSON.stringify({ body: JSON.stringify({ body: 'hola X', type: 1, username: 'pepe', displayName: 'Pepe', uuid: 'u1' }), sender: { username: 'pepe' } }) });
  const heart = JSON.stringify({ kind: 1, payload: JSON.stringify({ body: JSON.stringify({ type: 2 }) }) });
  const xm = xx.parseXFrame(xframe + '\n' + heart + '\n' + JSON.stringify({ kind: 2, payload: '{}' }));
  assert.equal(xm.length, 1); assert.equal(xm[0].user, 'Pepe'); assert.equal(xm[0].text, 'hola X'); assert.equal(xm[0].id, 'x:u1'); ok('X: enlace del directo, @usuario y mensajes del chat');

  const sv = require('../src/platforms/starvios.cjs');
  assert.equal(sv.parseStarviosChannel('https://starvios.com/live/Blizer'), 'blizer'); assert.equal(sv.parseStarviosChannel('@blizer'), 'blizer'); assert.equal(sv.parseStarviosChannel('https://starvios.com/live'), null);
  assert.equal(sv.starviosPayloadToMessage({ type: 'chat', user: 'pedro', text: 'Opa' }).text, 'Opa');
  assert.equal(sv.starviosPayloadToMessage({ type: 'reward', user: 'ana', reward: 'Mensaje en pantalla', cost: '250', text: 'Boa tarde' }).title, '🎁 Canjea Mensaje en pantalla · 250'); ok('Starvios: canal, mensajes y canjes');
  const act = (type, o = {}) => ({ id: o.id || type, type, username: 'ana', meta: {}, coins: 0, body: null, at: '2026-12-20T10:00:00Z', ...o });
  const tit = a => sv.starviosActivityToMessage(a).title;
  assert.equal(tit(act('follow')), '❤️ Nuevo seguidor'); assert.equal(tit(act('sub')), '⭐ Nueva sub'); assert.equal(tit(act('sub', { meta: { months: 5 } })), '⭐ 5 meses suscrito');
  assert.equal(tit(act('gift_sub', { meta: { recipient: 'leo' } })), '🎁 Regala una sub a leo'); assert.equal(tit(act('raid', { meta: { viewers: 12 } })), '🚀 Raid · con 12 espectadores');
  assert.equal(tit(act('starvies', { coins: 500, body: 'grande' })), '💰 500 Starvies'); assert.equal(sv.starviosActivityToMessage(act('starvies', { coins: 500, body: 'grande' })).text, 'grande');
  const gotAct = []; let gone = 0;
  const A = sv.createStarviosActivity({ openPage: () => ({ reload() {}, destroy() {} }), emit: m => gotAct.push(m.id), onNoSession: () => gone++ }); A.start();
  A._onPayload({ kind: 'starvios-activity', items: [act('follow', { id: 1 })] }); assert.equal(gotAct.length, 0);
  A._onPayload({ kind: 'starvios-activity', items: [act('sub', { id: 3, at: '2026-12-20T10:02:00Z' }), act('follow', { id: 2 }), act('follow', { id: 1 })] }); A._onPayload({ kind: 'starvios-activity', items: [act('follow', { id: 2 })] });
  assert.deepEqual(gotAct, ['act-2', 'act-3']); for (let i = 0; i < 3; i++) A._onPayload({ kind: 'starvios-session', ok: false }); assert.equal(gone, 1); assert.equal(A.active, false);
  ok('Starvios: actividad sin repetir y sin el historial');

  console.log(`\n${n} pruebas OK`); process.exit(0);
})().catch(e => { console.error('\n✘ FALLO:', e.message, '\n', e.stack.split('\n').slice(1, 4).join('\n')); process.exit(1); });
