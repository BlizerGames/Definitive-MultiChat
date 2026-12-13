const assert = require('node:assert/strict');
const tw = require('../src/platforms/twitch.cjs');
const yt = require('../src/platforms/youtube.cjs');
let n = 0; const ok = (name) => console.log(`  ✔ ${name}`, ++n && '');

(async () => {
  console.log('Twitch · parseo');
  const line = '@badge-info=;color=#FF4500;display-name=LunaPixel;emotes=25:0-4,11-15;tmi-sent-ts=1700000000000 :luna!luna@luna.tmi.twitch.tv PRIVMSG #blizermc :Kappa hola Kappa';
  let m = tw.parsePrivmsg(line);
  assert.equal(m.user, 'LunaPixel'); assert.equal(m.channel, 'blizermc'); assert.equal(m.color, '#FF4500'); assert.equal(m.timestamp, 1700000000000);
  assert.equal(m.twitchEmotes.length, 2); assert.equal(m.twitchEmotes[0].name, 'Kappa'); assert.equal(m.twitchEmotes[1].start, 11); ok('mensaje + emotes');
  m = tw.parsePrivmsg('@bits=100;display-name=A;emotes=;color= :a!a@a.tmi.twitch.tv PRIVMSG #c :cheer100');
  assert.equal(m.title, '💎 100 bits'); assert.equal(m.text, 'cheer100'); assert.equal(m.eventType, 'bits'); ok('bits');
  m = tw.parsePrivmsg('@custom-reward-id=abc;display-name=A;emotes= :a!a@a.tmi.twitch.tv PRIVMSG #c :hidratate');
  assert.equal(m.eventType, 'channel-points-redemption'); assert.equal(m.userInput, 'hidratate'); ok('canje de puntos con texto');
  m = tw.parseUserNotice('@msg-id=resub;display-name=Kiro;msg-param-cumulative-months=6;msg-param-streak-months=3;tmi-sent-ts=1 :tmi.twitch.tv USERNOTICE #c :gracias');
  assert.equal(m.title, '⭐ 6 meses suscrito · racha de 3 meses'); assert.equal(m.text, 'gracias'); ok('resub');
  m = tw.parseUserNotice('@msg-id=raid;display-name=Marta;msg-param-viewerCount=42 :tmi.twitch.tv USERNOTICE #c');
  assert.equal(m.title, '🚀 Raid · con 42 espectadores'); ok('raid');
  m = tw.parseUserNotice('@msg-id=subgift;display-name=X;msg-param-recipient-display-name=Y;msg-param-sub-plan=1000 :tmi.twitch.tv USERNOTICE #c');
  assert.equal(m.title, '🎁 Regala una sub a Y · Nivel 1'); ok('subgift');
  assert.equal(tw.parseUserNotice('@msg-id=unknown;display-name=X :tmi.twitch.tv USERNOTICE #c'), null); ok('USERNOTICE desconocido ignorado');
  assert.deepEqual(tw.parseRoomState('@room-id=123;slow=0 :tmi.twitch.tv ROOMSTATE #BlizerMC'), { channel: 'blizermc', roomId: '123' }); ok('ROOMSTATE → room-id (para 7TV sin API)');
  assert.deepEqual(tw.parseChannels('#BlizerMC, https://twitch.tv/otro/videos'), ['blizermc', 'otro']); ok('parseChannels');

  console.log('Twitch · lector con WebSocket falso (anónimo, sin token)');
  const sent = []; let inst;
  class FakeWS { constructor(url) { inst = this; this.url = url; this.l = {}; setTimeout(() => this.l.open?.[0]({}), 0); }
    addEventListener(t, f) { (this.l[t] ||= []).push(f); } send(x) { sent.push(x); } close() { this.closed = true; }
    push(data) { this.l.message[0]({ data }); } }
  const msgs = [], sts = [];
  const r = tw.createTwitchReader({ emit: x => msgs.push(x), status: (s, t) => sts.push(s), sendEmotes() {}, WebSocketImpl: FakeWS });
  assert.equal(r.connect('   '), false); assert.equal(sts.at(-1), 'error'); ok('sin canal → error claro');
  assert.equal(r.connect('blizermc'), true); await new Promise(r => setTimeout(r, 10));
  assert.equal(sent[0], 'PASS SCHMOOPIIE'); assert.match(sent[1], /^NICK justinfan\d+$/); assert.match(sent[2], /twitch\.tv\/tags/);
  assert.ok(!sent.some(s => /oauth|client/i.test(s))); ok('login anónimo: sin oauth ni client-id');
  inst.push(':tmi.twitch.tv 001 justinfan1 :Welcome\r\nPING :tmi.twitch.tv\r\n' + line + '\r\n');
  assert.ok(sent.includes('JOIN #blizermc')); assert.ok(sent.includes('PONG :tmi.twitch.tv')); assert.equal(msgs.length, 1); assert.equal(sts.at(-1), 'connected'); ok('JOIN, PONG, mensaje recibido, estado conectado');
  r.disconnect(); assert.equal(inst.closed, true); assert.equal(sts.at(-1), 'disconnected'); ok('desconectar');

  console.log('YouTube · resolución de fuente');
  const cases = [['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'video'], ['https://youtu.be/dQw4w9WgXcQ?t=3', 'video'], ['https://www.youtube.com/live/dQw4w9WgXcQ', 'video'], ['dQw4w9WgXcQ', 'video'],
    ['@BlizerMC', 'channel'], ['https://www.youtube.com/@BlizerMC/streams', 'channel'], ['https://www.youtube.com/channel/UCuAXFkgsw1L7xaCfnd5JJOw', 'channel']];
  for (const [i, k] of cases) assert.equal(yt.resolveSource(i)?.kind, k, i);
  assert.equal(yt.resolveSource(''), null); assert.equal(yt.resolveSource('hola que tal'), null); ok('7 formatos válidos + vacíos rechazados');
  assert.equal(yt.resolveSource('@BlizerMC').url, 'https://www.youtube.com/@BlizerMC/live'); ok('@usuario → /live');

  console.log('YouTube · página del chat emergente (live_chat?v=ID&is_popout=1)');
  const popout = (chat, extra = '"INNERTUBE_API_KEY":"KEY123","INNERTUBE_CLIENT_VERSION":"2.2026.1";') => `<html><script>${extra} var ytInitialData = ${JSON.stringify({ contents: { liveChatRenderer: chat } })};</script></html>`;
  const goodChat = { isReplay: false, actions: [],
    header: { liveChatHeaderRenderer: { viewSelector: { sortFilterSubMenuRenderer: { subMenuItems: [
      { title: 'Chat destacado', selected: true, continuation: { reloadContinuationData: { continuation: 'TOP' } } },
      { title: 'Chat en directo', selected: false, continuation: { reloadContinuationData: { continuation: 'ALL' } } }] } } } },
    continuations: [{ invalidationContinuationData: { continuation: 'TOP', timeoutMs: 5000 } }] };
  let page = yt.parseChatPage(popout(goodChat), 'https://www.youtube.com/live_chat?v=x&is_popout=1');
  assert.equal(page.ok, true); assert.equal(page.continuation, 'ALL'); assert.equal(page.fallback, 'TOP'); assert.equal(page.apiKey, 'KEY123'); assert.equal(page.clientVersion, '2.2026.1'); ok('elige "Chat en directo" y guarda el destacado como respaldo');
  page = yt.parseChatPage(popout({ isReplay: false, continuations: [{ invalidationContinuationData: { continuation: 'INV' } }] })); assert.equal(page.continuation, 'INV'); assert.equal(page.fallback, null); ok('sin selector de vista: usa continuations[0].invalidationContinuationData (formato documentado)');
  assert.equal(yt.parseChatPage(popout({ isReplay: true, continuations: [{ invalidationContinuationData: { continuation: 'X' } }] })).reason, 'repeticion'); ok('video terminado (repetición) → motivo claro');
  assert.equal(yt.parseChatPage('<html>"INNERTUBE_API_KEY":"K"; var ytInitialData = {"contents":{}};</html>').reason, 'sin-chat'); ok('sin chat → motivo claro');
  assert.equal(yt.parseChatPage('<html>nada</html>').reason, 'sin-datos'); ok('página irreconocible → motivo claro');
  assert.equal(yt.parseChatPage('<html>x</html>', 'https://consent.youtube.com/m?continue=...').reason, 'consent'); ok('página de cookies/consentimiento (UE) detectada');
  assert.equal(yt.parseChatPage('<form action="https://consent.youtube.com/save">').reason, 'consent'); ok('formulario de consentimiento detectado');
  assert.equal(yt.findLiveVideoId('<link rel="canonical" href="https://www.youtube.com/watch?v=dQw4w9WgXcQ">'), 'dQw4w9WgXcQ');
  assert.equal(yt.findLiveVideoId('<link rel="canonical" href="https://www.youtube.com/@BlizerMC">'), null); ok('canal: directo detectado por <link canonical>; sin directo → null');

  const now = Date.now() * 1000;
  const A = i => ({ addChatItemAction: { item: i } });
  const resp = (actions, cont = { timedContinuationData: { continuation: 'NEXT', timeoutMs: 100 } }) => ({ continuationContents: { liveChatContinuation: { actions, continuations: [cont] } } });
  const R = resp([
    A({ liveChatTextMessageRenderer: { authorName: { simpleText: 'CraftNico' }, timestampUsec: String(now), message: { runs: [{ text: 'qué pasada ' }, { emoji: { emojiId: 'UCx/abc', shortcuts: [':blizer:'], isCustomEmoji: true, image: { thumbnails: [{ url: 'https://yt3.ggpht.com/e1' }, { url: 'https://yt3.ggpht.com/e2' }] } } }, { text: ' 😂' }] } } }),
    A({ liveChatPaidMessageRenderer: { authorName: { simpleText: 'Rica' }, timestampUsec: String(now), purchaseAmountText: { simpleText: '5,00 €' }, message: { runs: [{ text: 'ánimo' }] } } }),
    A({ liveChatMembershipItemRenderer: { authorName: { simpleText: 'Nuevo' }, timestampUsec: String(now), headerSubtext: { runs: [{ text: 'Te damos la bienvenida a Miembros' }] } } }),
    A({ liveChatSponsorshipsGiftPurchaseAnnouncementRenderer: { timestampUsec: String(now), header: { liveChatSponsorshipsHeaderRenderer: { authorName: { simpleText: 'Gen' }, primaryText: { runs: [{ text: 'ha regalado ' }, { text: '5 membresías' }] } } } } }),
    { removeChatItemAction: {} }, A({ liveChatViewerEngagementMessageRenderer: {} })]);
  const p = yt.parseChatResponse(R);
  assert.equal(p.items.length, 4); assert.equal(p.next, 'NEXT'); assert.equal(p.wait, 1500); ok('4 tipos de evento parseados, acciones ajenas ignoradas, espera mínima 1,5 s');
  const t = p.items[0]; assert.equal(t.text, 'qué pasada :blizer: 😂'); assert.equal(t.twitchEmotes[0].url, 'https://yt3.ggpht.com/e2');
  assert.equal(t.text.slice(t.twitchEmotes[0].start, t.twitchEmotes[0].end), ':blizer:'); ok('emote personalizado de YouTube → imagen con rango correcto');
  const sc = p.items[1]; assert.equal(sc.title, '💰 Super Chat · 5,00 €'); assert.equal(sc.text, 'ánimo'); assert.equal(sc.event, true); ok('Super Chat');

  console.log('YouTube · lector con YouTube simulado');
  const realFetch = globalThis.fetch; let calls = [], logs = [];
  const liveMsg = txt => A({ liveChatTextMessageRenderer: { authorName: { simpleText: 'X' }, timestampUsec: String(Date.now() * 1000), message: { runs: [{ text: txt }] } } });
  const chatWithHistory = { ...goodChat, actions: [liveMsg('historial reciente'), A({ liveChatTextMessageRenderer: { authorName: { simpleText: 'Viejo' }, timestampUsec: String((Date.now() - 600000) * 1000), message: { runs: [{ text: 'muy antiguo' }] } } })] };
  const mkFetch = ({ liveHtml, chatHtml, postStatus = 200 }) => async (url, opt) => { calls.push(String(url));
    const u = String(url);
    if (u.includes('/@Blizer/live')) return { ok: true, status: 200, url: u, text: async () => liveHtml };
    if (u.includes('/live_chat?v=')) return { ok: true, status: 200, url: u, text: async () => chatHtml };
    if (u.includes('get_live_chat')) return { ok: postStatus === 200, status: postStatus, json: async () => resp([liveMsg('hola')]) };
    throw new Error('URL inesperada ' + u); };
  const run = async (input, fetchImpl, ms = 1900) => { globalThis.fetch = fetchImpl; calls = []; logs = []; const out = [], st = [];
    const yr = yt.createYoutubeReader({ emit: x => out.push(x), status: (s, m) => st.push([s, m]), log: l => logs.push(l) });
    const okc = yr.connect(input); await new Promise(r => setTimeout(r, ms)); yr.disconnect(); return { out, st, yr, okc }; };

  let yrun = await run('nada valido', mkFetch({}), 50); assert.equal(yrun.okc, false); assert.equal(yrun.st[0][0], 'error'); ok('entrada inválida → error claro');
  yrun = await run('@Blizer', mkFetch({ liveHtml: '<link rel="canonical" href="https://www.youtube.com/watch?v=dQw4w9WgXcQ">', chatHtml: popout(chatWithHistory) }));
  assert.ok(calls[0].includes('/@Blizer/live')); assert.ok(calls[1].includes('live_chat?v=dQw4w9WgXcQ&is_popout=1')); assert.ok(calls.some(c => /get_live_chat/.test(c)));
  assert.ok(!calls.some(c => /watch\?v=/.test(c))); ok('@canal: /live → ID → página del chat emergente → get_live_chat (ya no lee la página del video)');
  assert.ok(yrun.st.some(s => s[0] === 'connected')); const texts = yrun.out.map(m => m.text);
  assert.ok(texts.includes('historial reciente') && !texts.includes('muy antiguo') && texts.filter(x => x === 'hola').length >= 1); ok('historial: solo lo reciente (30 s); mensajes nuevos llegan');
  assert.ok(logs.some(l => /HTTP 200/.test(l)) && logs.every(l => !/historial reciente|hola/.test(l))); ok('registro de diagnóstico con códigos HTTP y sin contenido del chat');
  yrun = await run('https://www.youtube.com/watch?v=dQw4w9WgXcQ', mkFetch({ chatHtml: popout(chatWithHistory) }));
  assert.ok(calls[0].includes('live_chat?v=dQw4w9WgXcQ&is_popout=1')); assert.ok(!calls.some(c => /\/live$/.test(c))); assert.ok(yrun.out.length >= 2); ok('enlace del directo: va directo a la página del chat');
  const n0 = calls.length; await new Promise(x => setTimeout(x, 1800)); assert.equal(calls.length, n0); ok('no sigue sondeando tras desconectar');
  yrun = await run('dQw4w9WgXcQ', mkFetch({ chatHtml: '<html>x</html>' }), 300);
  assert.equal(yrun.out.length, 0); assert.ok(yrun.st.some(s => /formato que la app no reconoce/.test(s[1]))); ok('página inesperada → el mensaje dice por qué (no un error genérico)');
  yrun = await run('dQw4w9WgXcQ', mkFetch({ chatHtml: '<html>y</html>' }), 300);
  globalThis.fetch = async u => ({ ok: true, status: 200, url: 'https://consent.youtube.com/m?x', text: async () => '<html>cookies</html>' });
  calls = []; const st2 = []; const y2 = yt.createYoutubeReader({ emit() {}, status: (s, m) => st2.push([s, m]), log() {} }); y2.connect('dQw4w9WgXcQ'); await new Promise(x => setTimeout(x, 300)); y2.disconnect();
  assert.ok(st2.some(s => s[0] === 'error' && /cookies/.test(s[1]))); ok('consentimiento de cookies (UE) → aviso claro');
  yrun = await run('dQw4w9WgXcQ', mkFetch({ chatHtml: popout(goodChat), postStatus: 403 }), 400);
  assert.ok(yrun.st.some(s => /HTTP 403/.test(s[1])) && logs.some(l => /POST get_live_chat → HTTP 403/.test(l))); ok('rechazo 403 en get_live_chat → se ve en el estado y en el registro');
  assert.ok(calls.every(u => !/googleapis\.com\/youtube\/v3|oauth2/.test(u))); ok('en ningún caso usa la API oficial ni OAuth');
  globalThis.fetch = realFetch;

  console.log('Twitch · chat compartido (mensajes reales de la documentación oficial)');
  const own = '@badge-info=;badges=staff/1;color=#FF4500;display-name=TwitchDev;emotes=;id=17152d83-1fc8-4869-9d44-5157ee212ff1;mod=0;room-id=197886470;source-badge-info=;source-badges=staff/1;source-id=4dcec0e7-7f79-4a82-8aed-91aac9d0640c;source-room-id=12826;subscriber=0;tmi-sent-ts=1725918561648;turbo=0;user-id=141981764;user-type=staff :twitchdev!twitchdev@twitchdev.tmi.twitch.tv PRIVMSG #twitchrivals :Howdy!';
  let sm = tw.parsePrivmsg(own);
  assert.equal(sm.sourceRoomId, '12826'); assert.equal(sm.roomId, '197886470'); assert.equal(sm.sourceId, '4dcec0e7-7f79-4a82-8aed-91aac9d0640c'); assert.equal(sm.channel, 'twitchrivals'); ok('PRIVMSG de otro canal: source-room-id ≠ room-id');
  assert.equal(tw.parsePrivmsg(line).sourceRoomId, ''); ok('sin chat compartido: sin source-room-id (no se muestra foto)');
  const sn = tw.parseUserNotice('@display-name=Kiro;msg-id=sharedchatnotice;source-msg-id=sub;source-room-id=555;room-id=1;source-id=zz;tmi-sent-ts=5 :tmi.twitch.tv USERNOTICE #c :hola');
  assert.match(sn.title, /Nueva sub/); assert.equal(sn.sourceRoomId, '555'); ok('sharedchatnotice → usa source-msg-id (antes se ignoraba)');


  console.log('Suscripciones y regalos (mensajes con el formato de la documentación oficial)');
  const U = (tagsStr, msg = '') => tw.parseUserNotice(`@badge-info=;display-name=Ana;login=ana;tmi-sent-ts=1;${tagsStr} :tmi.twitch.tv USERNOTICE #canal${msg ? ' :' + msg : ''}`);
  let e = U('msg-id=sub;msg-param-sub-plan=1000');
  assert.equal(e.user, 'Ana'); assert.equal(e.title, '⭐ Nueva sub · Nivel 1'); assert.equal(e.text, ''); assert.equal(e.event, true); ok('sub de pago');
  assert.equal(U('msg-id=sub;msg-param-sub-plan=3000').title, '⭐ Nueva sub · Nivel 3'); ok('Nivel 3');
  assert.equal(U('msg-id=sub;msg-param-sub-plan=Prime').title, '⭐ Nueva sub · Prime'); ok('sub con Prime ("Prime")');
  assert.equal(U('msg-id=sub;msg-param-sub-plan=prime').title, '⭐ Nueva sub · Prime'); ok('sub con Prime en minúscula ("prime")');
  assert.equal(U('msg-id=sub;msg-param-sub-plan=1000', '¡hola a todos!').text, '¡hola a todos!'); ok('sub con mensaje del suscriptor');
  e = U('msg-id=resub;msg-param-sub-plan=Prime;msg-param-cumulative-months=6;msg-param-streak-months=2;msg-param-should-share-streak=1', 'Great stream');
  assert.equal(e.title, '⭐ 6 meses suscrito · Prime · racha de 2 meses'); assert.equal(e.text, 'Great stream'); ok('resub con Prime, meses y racha');
  assert.equal(U('msg-id=resub;msg-param-sub-plan=2000;msg-param-cumulative-months=1').title, '⭐ Renueva su sub · Nivel 2'); ok('resub Nivel 2 de 1 mes');
  e = U('msg-id=subgift;login=tww2;display-name=TWW2;msg-param-recipient-display-name=Mr_Woodchuck;msg-param-recipient-id=55554444;msg-param-recipient-name=mr_woodchuck;msg-param-sub-plan=1000;msg-param-months=1');
  assert.equal(e.user, 'TWW2'); assert.equal(e.title, '🎁 Regala una sub a Mr_Woodchuck · Nivel 1'); ok('regalo: quién (TWW2) y a quién (Mr_Woodchuck)');
  assert.equal(U('msg-id=subgift;msg-param-recipient-name=pepito;msg-param-sub-plan=2000;msg-param-gift-months=3').title, '🎁 Regala una sub a pepito · Nivel 2 · 3 meses'); ok('regalo multi-mes y receptor solo con nombre de usuario');
  e = U('msg-id=subgift;login=ananonymousgifter;display-name=AnAnonymousGifter;msg-param-recipient-display-name=Luna;msg-param-sub-plan=1000');
  assert.equal(e.user, 'Alguien anónimo'); assert.match(e.title, /a Luna · Nivel 1$/); ok('regalo anónimo: "Alguien anónimo" en vez de AnAnonymousGifter');
  e = U('msg-id=submysterygift;msg-param-mass-gift-count=5;msg-param-sender-count=20;msg-param-sub-plan=1000');
  assert.equal(e.title, '🎁 Regala 5 subs a la comunidad · Nivel 1 · 20 subs en total'); assert.equal(e.user, 'Ana'); ok('regalo masivo: quién y cuántas');
  assert.equal(U('msg-id=submysterygift;msg-param-mass-gift-count=1;msg-param-sub-plan=1000').title, '🎁 Regala 1 sub a la comunidad · Nivel 1'); ok('regalo masivo singular');
  assert.equal(U('msg-id=giftpaidupgrade;msg-param-sender-name=Pedro;msg-param-sender-login=pedro').title, '⭐ Mantiene su sub · regalada por Pedro'); ok('continúa sub regalada: dice quién la regaló');
  assert.equal(U('msg-id=primepaidupgrade;msg-param-sub-plan=1000').title, '⭐ De Prime a sub de pago · Nivel 1'); ok('de Prime a pago');
  e = tw.parseUserNotice('@display-name=Kiro;login=kiro;msg-id=sharedchatnotice;source-msg-id=subgift;msg-param-recipient-display-name=Zoe;msg-param-sub-plan=1000;source-room-id=555;room-id=1;source-id=q1;tmi-sent-ts=5 :tmi.twitch.tv USERNOTICE #c');
  assert.equal(e.title, '🎁 Regala una sub a Zoe · Nivel 1'); assert.equal(e.sourceRoomId, '555');
  assert.equal(U('msg-id=viewermilestone;msg-param-category=watch-streak;msg-param-value=7', '¡aquí sigo!').title, '🔥 Racha de 7 directos seguidos'); ok('racha de visionado');
  assert.equal(U('msg-id=ritual;msg-param-ritual-name=new_chatter', 'hola!').title, '👋 Primera vez en el chat'); ok('primera vez en el chat');
  assert.equal(U('msg-id=bitsbadgetier;msg-param-threshold=1000').title, '💎 Nueva insignia de 1000 bits'); ok('insignia de bits');
  e = U('msg-id=subgift;msg-param-recipient-display-name=Zoe;msg-param-community-gift-id=G1;msg-param-sub-plan=1000'); assert.equal(e.giftPart, 'G1'); assert.equal(e.recipient, 'Zoe');
  assert.equal(U('msg-id=submysterygift;msg-param-mass-gift-count=2;msg-param-community-gift-id=G1').giftGroup, 'G1'); ok('regalo masivo marcado para agruparse'); ok('regalo ocurrido en el canal del colaborador (chat compartido)');

  console.log('Foto de perfil · cadena de servicios');
  const mk = (map) => { const calls = []; const r = tw.createAvatarResolver({
    getJson: async u => { calls.push(u); const v = map(u); if (v instanceof Error || v === undefined) throw (v || new Error('x')); return v; },
    getText: async u => { calls.push(u); const v = map(u); if (v instanceof Error || v === undefined) throw (v || new Error('x')); return v; },
    onResolved: x => (r.got ||= []).push(x) }); r.calls = calls; return r; };
  let r1 = mk(u => u.includes('ivr.fi') ? [{ login: 'luna', displayName: 'Luna', logo: 'https://static-cdn.jtvnw.net/jtv_user_pictures/luna-300x300.png' }] : undefined);
  await r1.ensure('12826'); assert.equal(r1.peek('12826').url, 'https://static-cdn.jtvnw.net/jtv_user_pictures/luna-300x300.png'); assert.equal(r1.got.length, 1); assert.equal(r1.got[0].name, 'Luna'); assert.equal(r1.calls.length, 1); ok('IVR responde → foto de Twitch, 1 sola petición');
  await r1.ensure('12826'); assert.equal(r1.calls.length, 1); ok('caché: no repite peticiones');
  let r2 = mk(u => u.includes('ivr.fi') ? new Error('caído') : u.includes('7tv.io') ? { username: 'Kiro', display_name: 'Kiro', user: { avatar_url: '//cdn.7tv.app/' } } : u.includes('decapi.me/twitch/avatar/kiro') ? 'https://static-cdn.jtvnw.net/kiro.png\n' : undefined);
  await r2.ensure('777'); assert.equal(r2.peek('777').url, 'https://static-cdn.jtvnw.net/kiro.png'); assert.ok(r2.calls.some(c => c.includes('decapi.me/twitch/avatar/kiro'))); ok('IVR caído → 7TV da el nombre → DecAPI da la foto (avatar vacío de 7TV ignorado)');
  let r3 = mk(u => u.includes('ivr.fi') ? new Error('x') : u.includes('7tv.io') ? { username: 'x', user: { avatar_url: '//cdn.7tv.app/user/1/abc/3x.webp' } } : 'User not found');
  await r3.ensure('9'); assert.equal(r3.peek('9').url, 'https://cdn.7tv.app/user/1/abc/3x.webp'); ok('último recurso: avatar propio de 7TV (esquema // → https)');
  let r4 = mk(() => new Error('todo caído'));
  await r4.ensure('5'); assert.equal(r4.peek('5'), null); const n4 = r4.calls.length; await r4.ensure('5'); assert.equal(r4.calls.length, n4); ok('todo caído → sin foto, sin romper, sin reintentar en bucle');
  let r5 = mk(u => u.includes('decapi.me/twitch/avatar/luna') ? 'https://x.test/luna.png' : new Error('x'));
  r5.learn('42', { login: 'luna' }); await r5.ensure('42'); assert.equal(r5.peek('42').url, 'https://x.test/luna.png'); ok('login ya conocido (canal al que estás unido) → DecAPI directo');
  let r6 = mk(u => u.includes('ivr.fi') ? [{ login: 'a', logo: 'javascript:alert(1)' }] : new Error('x'));
  await r6.ensure('6'); assert.equal(r6.peek('6'), null); ok('URLs no https rechazadas');

  console.log('Twitch · lector en chat compartido');
  const sent2 = []; let inst2; class WS2 { constructor() { inst2 = this; this.l = {}; setTimeout(() => this.l.open?.[0]({}), 0); } addEventListener(t, f) { (this.l[t] ||= []).push(f); } send(x) { sent2.push(x); } close() {} push(d) { this.l.message[0]({ data: d }); } }
  const out2 = [], av2 = [];
  const resolver = tw.createAvatarResolver({ getJson: async u => u.includes('ivr.fi') ? [{ login: 'twitch', displayName: 'Twitch', logo: 'https://static-cdn.jtvnw.net/twitch.png' }] : (() => { throw new Error('x'); })(), onResolved: x => av2.push(x) });
  const rd = tw.createTwitchReader({ emit: x => out2.push(x), status() {}, sendEmotes() {}, sendAvatar: x => av2.push(x), WebSocketImpl: WS2, avatarResolver: resolver });
  rd.connect('twitchrivals'); await new Promise(r => setTimeout(r, 10));
  inst2.push(':tmi.twitch.tv 001 j :Welcome\r\n');
  inst2.push(own + '\r\n'); await new Promise(r => setTimeout(r, 30));
  assert.equal(out2.length, 1); assert.equal(out2[0].sourceRoomId, '12826'); assert.equal(av2.length, 1); assert.equal(av2[0].roomId, '12826'); ok('mensaje emitido y foto resuelta enviada a la interfaz');
  inst2.push(own.replace('id=17152d83-1fc8-4869-9d44-5157ee212ff1', 'id=otro-id') + '\r\n');
  assert.equal(out2.length, 1); ok('duplicado (mismo source-id en otro canal unido) descartado');
  inst2.push(own.replace('source-id=4dcec0e7-7f79-4a82-8aed-91aac9d0640c', 'source-id=nuevo') + '\r\n');
  assert.equal(out2.length, 2); assert.equal(out2[1].sourceAvatarUrl, 'https://static-cdn.jtvnw.net/twitch.png'); ok('mensajes siguientes ya llevan la foto en caché');
  rd.disconnect();

  console.log(`\n${n} pruebas OK`); process.exit(0);
})().catch(e => { console.error('\n✘ FALLO:', e.message, '\n', e.stack.split('\n').slice(1, 4).join('\n')); process.exit(1); });
