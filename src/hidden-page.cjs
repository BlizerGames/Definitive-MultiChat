// Ventana oculta y ligera para leer el chat desde la web pública de una plataforma (Kick, TikTok).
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
  ses.webRequest.onBeforeRequest((details, cb) => {
    const block = ['media', 'image', 'font'].includes(details.resourceType) || /\.(flv|m3u8|ts|mp4|webm)(\?|$)|\/stage\/stream|pull-[^/]*\.(tiktokcdn|byteicdn)/i.test(details.url) || /live-video\.net/i.test(details.url);
    cb({ cancel: block });
  });
  return ses;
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

module.exports = { openHiddenPage };
