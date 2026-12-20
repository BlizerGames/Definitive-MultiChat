// Ventana oculta y ligera para leer el chat desde la web pública de una plataforma (Kick, TikTok, Instagram, X).
// Sin vídeo, sin imágenes, sin sonido, sin permisos y sin poder abrir otras ventanas.
'use strict';
const { t } = require('./i18n.cjs');
const { BrowserWindow, session, app } = require('electron');
const path = require('node:path');

const preparedSessions = new Set();
function prepareSession(partition) {
  const ses = session.fromPartition(partition);
  if (preparedSessions.has(partition)) return ses;
  preparedSessions.add(partition);
  // Agente de usuario de Chrome normal (sin la marca "Electron"), como un navegador corriente.
  ses.setUserAgent(app.userAgentFallback.replace(/\s(Electron|multichat-blizer|MultiChat Blizer|definitive-multichat|Definitive MultiChat)\/\S+/gi, ''));
  ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  // Solo interesa el texto del chat: se bloquea vídeo, audio, imágenes y fuentes para gastar lo mínimo.
  // En la ventana de inicio de sesión no se bloquea nada (la página de login necesita sus imágenes y comprobaciones).
  ses.webRequest.onBeforeRequest((details, cb) => {
    if (loginContents.has(details.webContentsId)) return cb({});
    const block = ['media', 'image', 'font'].includes(details.resourceType) || /\.(flv|m3u8|ts|mp4|webm|mpd|m4s|m4v|m4a)(\?|$)|\/stage\/stream|pull-[^/]*\.(tiktokcdn|byteicdn)|\/hvideo-|video\.pscp\.tv|video\.twimg\.com/i.test(details.url) || /live-video\.net/i.test(details.url);
    cb({ cancel: block });
  });
  return ses;
}

// --- Inicio de sesión (Instagram obligatorio, X opcional) ---
// Ventana normal con la web oficial de la plataforma. Comparte la sesión con la ventana oculta que lee el chat, así que en
// cuanto aparece la cookie de sesión se cierra sola y el chat se lee en segundo plano. La app nunca ve la contraseña.
const LOGIN = {
  instagram: { url: 'https://www.instagram.com/accounts/login/', domain: 'instagram.com', cookie: 'sessionid', title: 'Instagram' },
  x: { url: 'https://x.com/i/flow/login', domain: 'x.com', cookie: 'auth_token', title: 'X' },
  // Starvios guarda la sesión en localStorage, no en una cookie.
  starvios: { url: 'https://starvios.com/auth?next=%2Fpopout%2Factivity', domain: 'starvios.com', title: 'Starvios', storage: "Object.keys(localStorage).some(k => k.startsWith('sb-') && k.endsWith('-auth-token'))" }
};
const loginContents = new Set();
const loginWindows = {};
const partitionFor = platform => `persist:mcb-${platform}`;
const isSessionCookie = (L, c) => c.name === L.cookie && Boolean(c.value) && String(c.domain || '').replace(/^\./, '').endsWith(L.domain);

async function isLoggedIn(platform) {
  const L = LOGIN[platform]; if (!L) return true;
  const cookies = await prepareSession(partitionFor(platform)).cookies.get({ name: L.cookie }).catch(() => []);
  return cookies.some(c => isSessionCookie(L, c));
}

// onDone(true) al iniciar sesión; onDone(false) si se cierra la ventana sin hacerlo.
function openLoginWindow(platform, { icon, onDone }) {
  const L = LOGIN[platform]; if (!L) return;
  const open = loginWindows[platform];
  if (open && !open.isDestroyed()) { open.show(); open.focus(); return; }
  const ses = prepareSession(partitionFor(platform));
  const win = new BrowserWindow({
    width: 480, height: 760, title: t('Iniciar sesión en {name}', { name: L.title }), icon, autoHideMenuBar: true, alwaysOnTop: true,
    webPreferences: { session: ses, contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false }
  });
  loginWindows[platform] = win;
  const wcId = win.webContents.id;
  loginContents.add(wcId);
  // Las ventanas emergentes del login (p. ej. "Continuar con Facebook/Google") se abren dentro de la misma ventana.
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) win.webContents.loadURL(url).catch(() => {}); return { action: 'deny' }; });
  let done = false;
  const finish = ok => { if (done) return; done = true; ses.cookies.removeListener('changed', onCookie); onDone?.(ok); };
  function onCookie(_e, cookie, _cause, removed) {
    if (removed || !isSessionCookie(L, cookie)) return;
    // Margen para que la web termine de guardar el resto de su sesión antes de cerrar.
    setTimeout(() => { finish(true); if (!win.isDestroyed()) win.close(); }, 2500);
  }
  let stored = false;
  const poll = L.storage ? setInterval(async () => {
    if (stored || win.isDestroyed()) return;
    let here = ''; try { here = new URL(win.webContents.getURL()).hostname; } catch (_) {}
    if (here !== L.domain) return;
    stored = Boolean(await win.webContents.executeJavaScript(L.storage).catch(() => false));
    if (stored) setTimeout(() => { finish(true); if (!win.isDestroyed()) win.close(); }, 2500);
  }, 1500) : null;
  if (!L.storage) ses.cookies.on('changed', onCookie);
  win.on('closed', () => {
    clearInterval(poll);
    if (L.storage) { loginContents.delete(wcId); delete loginWindows[platform]; return finish(stored); }
    loginContents.delete(wcId); delete loginWindows[platform]; isLoggedIn(platform).then(ok => finish(ok)); });
  win.loadURL(L.url).catch(() => {});
}

// Instagram no deja ver tu propio directo con la misma cuenta que lo emite: true si la sesión es la del usuario `target`.
async function instagramSameAccount(target) {
  try {
    const ses = prepareSession(partitionFor('instagram'));
    const me = (await ses.cookies.get({ name: 'ds_user_id' })).find(c => String(c.domain).endsWith('instagram.com'))?.value;
    if (!me) return false;
    const r = await ses.fetch(`https://www.instagram.com/api/v1/users/web_profile_info/?username=${encodeURIComponent(target)}`, { headers: { 'x-ig-app-id': '936619743392459' } });
    if (!r.ok) return false;
    return String((await r.json())?.data?.user?.id || '') === String(me);
  } catch (_) { return false; }
}

async function logout(platform) {
  if (!LOGIN[platform]) return;
  await prepareSession(partitionFor(platform)).clearStorageData().catch(() => {});
}

function openHiddenPage({ url, partition, onPayload, onFail }) {
  const ses = prepareSession(partition);
  const win = new BrowserWindow({
    show: false, width: 1280, height: 900, skipTaskbar: true, focusable: false, paintWhenInitiallyHidden: true,
    webPreferences: { session: ses, preload: path.join(__dirname, 'webchat-preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false, spellcheck: false }
  });
  const wc = win.webContents;
  wc.setAudioMuted(true);
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.ipc.on('webchat', (_e, payload) => onPayload(payload));
  wc.on('did-fail-load', (_e, code, desc, _url, isMainFrame) => { if (isMainFrame && code !== -3) onFail(desc || t('código {code}', { code })); });
  wc.on('render-process-gone', (_e, d) => onFail(t('la página se cerró ({reason})', { reason: d.reason })));
  wc.on('unresponsive', () => onFail(t('la página no responde')));
  const load = () => wc.loadURL(url).catch(() => {});
  load();
  return {
    reload() { if (!win.isDestroyed()) load(); },
    destroy() { if (!win.isDestroyed()) win.destroy(); }
  };
}

module.exports = { openHiddenPage, openLoginWindow, isLoggedIn, logout, instagramSameAccount, partitionFor, LOGIN };
