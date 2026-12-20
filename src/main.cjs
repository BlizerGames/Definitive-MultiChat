const { app, BrowserWindow, ipcMain, screen, globalShortcut, shell, powerMonitor, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { createTwitchReader } = require('./platforms/twitch.cjs');
const { createYoutubeReader } = require('./platforms/youtube.cjs');
const { createWebPageReader } = require('./platforms/webpage-reader.cjs');
const { kickAdapter } = require('./platforms/kick.cjs');
const { tiktokAdapter } = require('./platforms/tiktok.cjs');
const { instagramAdapter } = require('./platforms/instagram.cjs');
const { xAdapter } = require('./platforms/x.cjs');
const { starviosAdapter, createStarviosActivity, isActivityNotice } = require('./platforms/starvios.cjs');
const { openHiddenPage, openLoginWindow, isLoggedIn, logout, instagramSameAccount } = require('./hidden-page.cjs');
const i18n = require('./i18n.cjs');
const { createOverlayServer } = require('./overlay-server.cjs');

// Chat para OBS (fuente de navegador): ajustes propios, separados del chat principal.
const OVERLAY_DEFAULTS = {
  enabled: true, port: 4848, opacity: 0, bg: 'dark', fontSize: 18, messageSpacing: 6, width: 0, height: 0,
  font: 'default', align: 'bottom', textShadow: true, animation: true, separators: false, hideAfter: 0, showEvents: true, hideCommands: false,
  showBadges: true, badgePlatform: true, badgeSub: true, badgeChannel: true, badgeGlobal: true, showSourceAvatar: true
};
let overlaySettings = { ...OVERLAY_DEFAULTS };
let overlayStatus = { enabled: false, url: '', error: '' };
const OVERLAY_CHANNELS = new Set(['chat-message', 'seven-tv-emotes', 'twitch-badges', 'source-avatar', 'platform-status', 'live-state']);
const overlayCache = new Map();   // emotes, insignias y fotos: se reenvían a OBS si recarga la fuente
const overlayRecent = [];         // últimos mensajes, para que la fuente no aparezca vacía al recargar
const overlay = createOverlayServer({
  uiDir: path.join(__dirname, 'ui'),
  log: line => debugLog(line),
  getInit: () => ({
    i18n: { lang: i18n.getLanguage(), table: i18n.tableFor() },
    settings: overlaySettings,
    replay: [...overlayCache.values(), ...Object.values(lastStatus).map(v => ({ channel: 'platform-status', value: v })), { channel: 'live-state', value: { ...live } }, ...overlayRecent]
  })
});
function toOverlay(channel, value) {
  if (!OVERLAY_CHANNELS.has(channel)) return;
  if (channel === 'chat-message') { overlayRecent.push({ channel, value }); if (overlayRecent.length > 60) overlayRecent.shift(); }
  else if (channel !== 'platform-status' && channel !== 'live-state') overlayCache.set(channel + ':' + String(value?.scope ?? value?.channel ?? value?.roomId ?? ''), { channel, value });
  overlay.broadcast(channel, value);
}
function cleanOverlaySettings(input) {
  const out = { ...overlaySettings };
  for (const [k, def] of Object.entries(OVERLAY_DEFAULTS)) {
    if (!input || !(k in input)) continue;
    const v = input[k];
    if (typeof def === 'boolean') out[k] = Boolean(v);
    else if (typeof def === 'number') { const n = Number(v); if (Number.isFinite(n)) out[k] = Math.round(n); }
    else if (typeof v === 'string' && /^[a-z]{1,20}$/.test(v)) out[k] = v;
  }
  out.port = Math.max(1024, Math.min(65535, out.port || 4848));
  return out;
}
async function restartOverlay() {
  overlay.stop();
  if (!overlaySettings.enabled) overlayStatus = { enabled: false, url: '', error: '' };
  else { const r = await overlay.start(overlaySettings.port); overlayStatus = { enabled: true, url: r.ok ? overlay.url : '', error: r.ok ? '' : r.error }; }
  sendToSettings('overlay-status', overlayStatus);
}

let chatWin;
let settingsWin;
let locked = false;
let savedWindowBounds = null;
let persistWindowTimer = null;
let clickThrough = false;
let operation = null;
let currentSettings = { opacity: 30, bg: 'dark', density: 'normal', fontSize: 12, messageSpacing: 4, gameMode: true, alwaysOnTop: true, language: 'auto', showSourceAvatar: true, showBadges: true, badgePlatform: true, badgeSub: true, badgeChannel: true, badgeGlobal: true };
// Sin claves ni cuentas: solo hace falta saber qué canal leer.
// Cada plataforma: campo con el canal/usuario y si estaba conectada (para reconectar sola al abrir la app).
const PLATFORMS = {
  twitch: { field: 'twitchChannels', enabled: 'twitchEnabled' },
  youtube: { field: 'youtubeSource', enabled: 'youtubeEnabled' },
  kick: { field: 'kickChannel', enabled: 'kickEnabled' },
  tiktok: { field: 'tiktokUser', enabled: 'tiktokEnabled' },
  // Instagram solo deja ver directos con la sesión iniciada; en X es opcional (ayuda a encontrar el directo desde el perfil).
  instagram: { field: 'instagramUser', enabled: 'instagramEnabled', login: 'required' },
  x: { field: 'xSource', enabled: 'xEnabled', login: 'optional' },
  starvios: { field: 'starviosChannel', enabled: 'starviosEnabled', login: 'optional' }
};
const FIELDS = Object.values(PLATFORMS).map(p => p.field);
let connectionConfig = { twitchChannels: '', youtubeSource: '', kickChannel: '', tiktokUser: '', instagramUser: '', xSource: '', starviosChannel: '', twitchEnabled: false, youtubeEnabled: false, kickEnabled: false, tiktokEnabled: false, instagramEnabled: false, xEnabled: false, starviosEnabled: false, starviosLogin: false };
// Último estado de cada plataforma, para que Ajustes y el chat lo muestren aunque se abran después.
const lastStatus = {};

const APP_ICON = path.join(__dirname, 'ui', 'icon.png');
const configDir = () => app.getPath('userData');
// La app se llamaba "MultiChat Blizer": la primera vez se copian sus ajustes (canales, apariencia, posición).
function migrateOldSettings() {
  try {
    if (fs.existsSync(configPath())) return;
    for (const name of ['MultiChat Blizer', 'multichat-blizer']) {
      const old = path.join(app.getPath('appData'), name, 'settings.json');
      if (fs.existsSync(old)) { fs.mkdirSync(configDir(), { recursive: true }); fs.copyFileSync(old, configPath()); return; }
    }
  } catch (_) {}
}
const configPath = () => path.join(configDir(), 'settings.json');
function loadConfig() {
  migrateOldSettings();
  try { currentSettings.language = JSON.parse(fs.readFileSync(configPath(), 'utf8')).appearance?.language || 'auto'; } catch (_) {}
  applyLanguage();
  try {
    const saved = JSON.parse(fs.readFileSync(configPath(), 'utf8'));
    currentSettings = { ...currentSettings, ...(saved.appearance || {}) };
    savedWindowBounds = saved.windowBounds && typeof saved.windowBounds === 'object' ? saved.windowBounds : null;
    locked = Boolean(saved.locked);
    overlaySettings = cleanOverlaySettings(saved.overlay || {});
    const c = saved.connections || {};
    connectionConfig.starviosLogin = Boolean(c.starviosLogin);
    // Solo se recuperan los campos conocidos; los tokens y secretos de versiones anteriores se descartan al volver a guardar.
    for (const p of Object.values(PLATFORMS)) {
      if (typeof c[p.field] === 'string') connectionConfig[p.field] = c[p.field];
      connectionConfig[p.enabled] = Boolean(c[p.enabled]);
    }
  } catch (_) {}
}
function saveConfig() {
  try {
    fs.mkdirSync(configDir(), { recursive: true });
    fs.writeFileSync(configPath(), JSON.stringify({
      appearance: currentSettings,
      windowBounds: chatWin && !chatWin.isDestroyed() ? chatWin.getBounds() : savedWindowBounds,
      locked,
      connections: connectionConfig,
      overlay: overlaySettings
    }, null, 2), { mode: 0o600 });
  } catch (e) { console.error('No se pudo guardar la configuración local:', e.message); }
}
// Siempre visible: por encima de todo (modo juego = nivel más alto, también sobre juegos sin bordes) o como una ventana normal.
function applyTopmost() {
  if (!chatWin || chatWin.isDestroyed()) return;
  if (currentSettings.alwaysOnTop === false) { chatWin.setAlwaysOnTop(false); chatWin.setVisibleOnAllWorkspaces(false); }
  else if (currentSettings.gameMode) { chatWin.setAlwaysOnTop(true, 'screen-saver'); chatWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }); }
  else { chatWin.setAlwaysOnTop(true, 'floating'); chatWin.setVisibleOnAllWorkspaces(false); }
}
function sendToChat(channel, value) {
  toOverlay(channel, value);
  if (chatWin && !chatWin.isDestroyed()) chatWin.webContents.send(channel, value);
}
function sendToSettings(channel, value) {
  if (settingsWin && !settingsWin.isDestroyed()) settingsWin.webContents.send(channel, value);
}
// Idioma: el elegido en Ajustes o, en "auto", el de Windows.
function applyLanguage() {
  const v = currentSettings.language;
  i18n.setLanguage(v && v !== 'auto' ? v : i18n.detectLanguage([...(app.getPreferredSystemLanguages?.() || []), app.getLocale()]));
}
ipcMain.on('i18n', event => { event.returnValue = { lang: i18n.getLanguage(), table: i18n.tableFor() }; });
ipcMain.on('set-language', (_event, value) => {
  currentSettings.language = ['auto', ...i18n.LANGS].includes(value) ? value : 'auto';
  applyLanguage(); saveConfig();
  for (const w of [chatWin, settingsWin]) if (w && !w.isDestroyed()) w.webContents.reload();
  overlay.broadcast('reload', true);
  if (settingsWin && !settingsWin.isDestroyed()) settingsWin.setTitle(i18n.t('Ajustes') + ' · Definitive MultiChat');
});

// ONLINE/OFFLINE: si hay algún directo abierto en las plataformas conectadas.
// YouTube y TikTok solo conectan al chat de un directo en curso; Twitch se consulta en IVR y Kick lo comprueba su página.
const live = { twitch: false, youtube: false, kick: false, tiktok: false, instagram: false, x: false, starvios: false };
const sendLive = () => sendToChat('live-state', { ...live });
function setLive(platform, value) { value = Boolean(value); if (live[platform] === value) return; live[platform] = value; sendLive(); }
async function checkTwitchLive() {
  if (lastStatus.twitch?.status !== 'connected') return setLive('twitch', false);
  const channels = String(connectionConfig.twitchChannels || '').toLowerCase().split(/[\s,;]+/).map(s => s.replace(/^.*twitch\.tv\//, '').replace(/[/?#].*$/, '')).filter(s => /^[a-z0-9_]{1,25}$/.test(s));
  let any = false;
  for (const login of channels.slice(0, 10)) {
    try { const r = await fetch(`https://api.ivr.fi/v2/twitch/user?login=${login}`, { headers: { 'User-Agent': 'DefinitiveMultiChat/' + app.getVersion() }, signal: AbortSignal.timeout(9000) }); if (r.ok) { const u = (await r.json())[0]; if (u && u.stream) any = true; } } catch (_) { return; }
  }
  setLive('twitch', any);
}
setInterval(checkTwitchLive, 90000);
function platformStatus(platform, status, message = '') {
  if (['youtube', 'tiktok', 'instagram', 'x'].includes(platform)) setLive(platform, status === 'connected');
  else if (status !== 'connected') setLive(platform, false);
  else if (platform === 'twitch' && lastStatus.twitch?.status !== 'connected') setTimeout(checkTwitchLive, 1500);
  const payload = { platform, status, message };
  lastStatus[platform] = payload;
  sendToChat('platform-status', payload);
  sendToSettings('platform-status', payload);
}
function replayStatuses(send) { for (const payload of Object.values(lastStatus)) send('platform-status', payload); }
function addMessage(message) { sendToChat('chat-message', message); }

function createChatWindow() {
  const area = screen.getPrimaryDisplay().workArea;
  const saved = savedWindowBounds || {};
  const width = Math.max(260, Math.min(1000, Number(saved.width) || 390));
  const height = Math.max(220, Math.min(1200, Number(saved.height) || 650));
  const x = Number.isFinite(saved.x) ? saved.x : Math.max(area.x, area.x + area.width - 420);
  const y = Number.isFinite(saved.y) ? saved.y : area.y + 70;
  chatWin = new BrowserWindow({
    width, height, x, y,
    minWidth: 260, minHeight: 220, frame: false, transparent: true,
    backgroundColor: '#00000000', alwaysOnTop: true, resizable: true,
    show: false, autoHideMenuBar: true,
    // backgroundThrottling: false → el overlay sigue pintando mensajes aunque Windows lo considere "en segundo plano"
    // (por ejemplo con un juego a pantalla completa delante o la ventana minimizada).
    icon: APP_ICON,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false }
  });
  applyTopmost();
  chatWin.loadFile(path.join(__dirname, 'ui', 'index.html'));
  chatWin.once('ready-to-show', () => {
    chatWin.show(); chatWin.webContents.send('settings-changed', currentSettings); chatWin.webContents.send('position-lock-changed', locked); chatWin.setResizable(!locked);
    replayStatuses(sendToChat);
  });
  // Si el proceso de la ventana del chat se cae, se recarga en lugar de quedarse en blanco/congelado.
  chatWin.webContents.on('render-process-gone', () => { setTimeout(() => { if (chatWin && !chatWin.isDestroyed()) chatWin.reload(); }, 1000); });
  chatWin.webContents.on('did-finish-load', () => { sendToChat('settings-changed', currentSettings); sendToChat('position-lock-changed', locked); replayStatuses(sendToChat); sendLive(); });
  const scheduleWindowSave = () => {
    // Si estaba agrandada y se mueve o redimensiona a mano, deja de estarlo (como en Windows).
    if (restoreBounds && !sameBounds(chatWin.getBounds(), maxArea())) setMaximized(null);
    if (persistWindowTimer) clearTimeout(persistWindowTimer);
    persistWindowTimer = setTimeout(() => { if (chatWin && !chatWin.isDestroyed() && !restoreBounds) { savedWindowBounds = chatWin.getBounds(); saveConfig(); } }, 350);
  };
  chatWin.on('move', scheduleWindowSave); chatWin.on('resize', scheduleWindowSave);
  chatWin.on('closed', () => {
    chatWin = null;
    // Las ventanas ocultas de Kick/TikTok impedirían cerrar la app; se cierran sin olvidar que estaban conectadas.
    for (const reader of Object.values(readers)) reader.disconnect(true);
    if (settingsWin && !settingsWin.isDestroyed()) settingsWin.close();
  });
}
function sendSettingsInitial() {
  sendToSettings('settings-initial', { appearance: currentSettings, connections: connectionConfig, version: app.getVersion(), overlay: overlaySettings, overlayStatus });
  if (updateState) sendToSettings('update-status', updateState);
  replayStatuses(sendToSettings);
}
function createSettingsWindow() {
  if (settingsWin && !settingsWin.isDestroyed()) {
    if (settingsWin.isMinimized()) settingsWin.restore();
    settingsWin.show(); settingsWin.focus();
    sendSettingsInitial();
    return;
  }
  settingsWin = new BrowserWindow({
    width: 430, height: 820, minWidth: 370, minHeight: 600, title: i18n.t('Ajustes') + ' · Definitive MultiChat', icon: APP_ICON,
    parent: chatWin || undefined, show: false, resizable: true, autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false }
  });
  settingsWin.loadFile(path.join(__dirname, 'ui', 'settings.html'));
  settingsWin.once('ready-to-show', () => { settingsWin.show(); sendSettingsInitial(); });
  settingsWin.on('close', (event) => {
    if (app.isQuiting || !chatWin) return;
    event.preventDefault(); settingsWin.hide();
  });
}

// Registro técnico (solo códigos y pasos, nunca mensajes del chat) para poder diagnosticar fallos.
const debugLogPath = () => path.join(configDir(), 'diagnostico.log');
function debugLog(line) {
  try {
    const file = debugLogPath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    try { if (fs.statSync(file).size > 300000) fs.writeFileSync(file, ''); } catch (_) {}
    fs.appendFileSync(file, `${new Date().toISOString()} ${line}\n`);
  } catch (_) {}
}
const statusFor = platform => (status, message) => {
  if (status !== 'connected') debugLog(`${platform}: ${status} · ${message}`);
  platformStatus(platform, status, message);
};
const readers = {
  twitch: createTwitchReader({
    emit: addMessage,
    status: statusFor('twitch'),
    sendEmotes: payload => sendToChat('seven-tv-emotes', payload),
    sendAvatar: payload => sendToChat('source-avatar', payload),
    sendBadges: payload => sendToChat('twitch-badges', payload)
  }),
  youtube: createYoutubeReader({ log: line => debugLog(`youtube: ${line}`), emit: addMessage, status: statusFor('youtube') }),
  kick: createWebPageReader({
    adapter: kickAdapter, emit: addMessage, status: statusFor('kick'), log: debugLog,
    openPage: opts => openHiddenPage({ ...opts, partition: 'persist:mcb-kick', onPayload: p => { if (p && p.kind === 'kick-live') setLive('kick', p.live); else opts.onPayload(p); } })
  }),
  tiktok: createWebPageReader({
    adapter: tiktokAdapter, emit: addMessage, status: statusFor('tiktok'), log: debugLog,
    openPage: opts => openHiddenPage({ ...opts, partition: 'persist:mcb-tiktok' })
  }),
  instagram: createWebPageReader({
    adapter: instagramAdapter, emit: addMessage, status: statusFor('instagram'), log: debugLog,
    openPage: opts => openHiddenPage({ ...opts, partition: 'persist:mcb-instagram', onPayload: p => (p && p.kind === 'need-login' ? sessionExpired('instagram') : opts.onPayload(p)) })
  }),
  starvios: createWebPageReader({
    adapter: starviosAdapter, emit: m => { if (!(starviosActivity.active && isActivityNotice(m))) addMessage(m); }, status: statusFor('starvios'), log: debugLog,
    openPage: opts => openHiddenPage({ ...opts, partition: 'persist:mcb-starvios', onPayload: p => { if (p && p.kind === 'starvios-live') setLive('starvios', p.live); else opts.onPayload(p); } })
  }),
  x: createWebPageReader({
    adapter: xAdapter, emit: addMessage, status: statusFor('x'), log: debugLog,
    openPage: opts => openHiddenPage({ ...opts, partition: 'persist:mcb-x', onPayload: p => (p && p.kind === 'need-login' ? sessionExpired('x') : opts.onPayload(p)) })
  })
};
// Starvios: con la sesión iniciada (opcional) también se lee la actividad del canal. Se abre y se cierra junto con su chat.
const starviosActivity = createStarviosActivity({
  openPage: opts => openHiddenPage({ ...opts, partition: 'persist:mcb-starvios' }), emit: addMessage, log: debugLog,
  onNoSession: () => { connectionConfig.starviosLogin = false; saveConfig(); platformStatus('starvios', lastStatus.starvios?.status || 'connecting', i18n.t('La sesión de Starvios ha caducado: el chat sigue, pero para ver la actividad inicia sesión otra vez.')); }
});
{
  const r = readers.starvios, { connect, disconnect, reconnect } = r;
  r.connect = input => { const ok = connect.call(r, input); if (ok && connectionConfig.starviosLogin) starviosActivity.start(); return ok; };
  r.disconnect = silent => { starviosActivity.stop(); disconnect.call(r, silent); };
  r.reconnect = () => { reconnect.call(r); starviosActivity.reload(); };
}
const LOGIN_NAMES = { instagram: 'Instagram', x: 'X', starvios: 'Starvios' };
// La página pide iniciar sesión (sesión caducada o perfil privado): se para el lector para no recargar en bucle.
function sessionExpired(platform) {
  readers[platform].disconnect(true);
  statusFor(platform)('error', i18n.t('{name} pide iniciar sesión. Pulsa «Conectar» para abrir la ventana de inicio de sesión.', { name: LOGIN_NAMES[platform] }));
}
// Abre la ventana oficial de inicio de sesión; al terminar se cierra sola y el chat se lee en segundo plano.
function loginPlatform(platform, then) {
  statusFor(platform)('connecting', i18n.t('Inicia sesión en {name} en la ventana que se ha abierto…', { name: LOGIN_NAMES[platform] }));
  openLoginWindow(platform, { icon: APP_ICON, onDone: ok => {
    if (ok) { debugLog(`${platform}: sesión iniciada`); if (platform === 'starvios') { connectionConfig.starviosLogin = true; saveConfig(); } then?.(); }
    else statusFor(platform)('error', i18n.t('No se ha iniciado sesión en {name}.', { name: LOGIN_NAMES[platform] }));
  } });
}

async function connectPlatform(platform, interactive = true) {
  const p = PLATFORMS[platform]; if (!p) return;
  if (p.login === 'required' && !(await isLoggedIn(platform))) {
    if (!instagramAdapter.parseInput(connectionConfig[p.field])) return statusFor(platform)('error', instagramAdapter.inputError);
    if (interactive) return loginPlatform(platform, () => connectPlatform(platform, false));
    return statusFor(platform)('error', i18n.t('{name} pide iniciar sesión. Pulsa «Conectar» para abrir la ventana de inicio de sesión.', { name: LOGIN_NAMES[platform] }));
  }
  if (platform === 'instagram') {
    const target = instagramAdapter.parseInput(connectionConfig[p.field]);
    if (target && await instagramSameAccount(target.user)) {
      debugLog('instagram: sesión iniciada con la misma cuenta que emite');
      connectionConfig[p.enabled] = false; saveConfig();
      return statusFor(platform)('error', i18n.t('Has iniciado sesión con la misma cuenta que hace el directo, y Instagram no deja ver tu propio directo. Pulsa «Cerrar sesión de Instagram» e inicia sesión con otra cuenta (por ejemplo, una secundaria que siga a la tuya).'));
    }
  }
  const ok = readers[platform].connect(connectionConfig[p.field]);
  connectionConfig[p.enabled] = ok; saveConfig();
}
function disconnectPlatform(platform) {
  const p = PLATFORMS[platform]; if (!p) return;
  readers[platform].disconnect(); connectionConfig[p.enabled] = false; saveConfig();
}

app.whenReady().then(() => {
  loadConfig();
  createChatWindow();
  startAutoUpdates();
  restartOverlay();
  // Reconexión automática: solo si la plataforma estaba conectada al cerrar la app.
  setTimeout(() => {
    for (const [platform, p] of Object.entries(PLATFORMS)) if (connectionConfig[p.enabled] && connectionConfig[p.field]) {
      if (p.login === 'required') connectPlatform(platform, false); else readers[platform].connect(connectionConfig[p.field]);
    }
  }, 1200);
  // Al volver de suspensión/hibernación las conexiones suelen estar muertas aunque parezcan abiertas.
  powerMonitor.on('resume', () => {
    debugLog('equipo reanudado: reconectando plataformas');
    setTimeout(() => { for (const reader of Object.values(readers)) reader.reconnect(); }, 3000);
  });
  // Siempre encima: Ctrl+Alt+Shift+T (combinación que no usan Windows ni los programas habituales).
  const okTop = globalShortcut.register('Control+Alt+Shift+T', () => {
    currentSettings.alwaysOnTop = currentSettings.alwaysOnTop === false;
    applyTopmost(); saveConfig();
    sendToChat('topmost-changed', currentSettings.alwaysOnTop);
    if (settingsWin && !settingsWin.isDestroyed() && settingsWin.isVisible()) sendSettingsInitial();
  });
  if (!okTop) debugLog('atajo Ctrl+Alt+Shift+T ocupado por otro programa');
  globalShortcut.register('Control+Shift+I', () => {
    clickThrough = !clickThrough;
    if (chatWin && !chatWin.isDestroyed()) chatWin.setIgnoreMouseEvents(clickThrough, { forward: true });
    sendToChat('click-through-changed', clickThrough); sendToSettings('click-through-changed', clickThrough);
  });
});
ipcMain.on('open-settings', () => createSettingsWindow());
ipcMain.on('apply-overlay-settings', (_event, value) => {
  const before = overlaySettings;
  overlaySettings = cleanOverlaySettings(value);
  saveConfig();
  if (before.enabled !== overlaySettings.enabled || before.port !== overlaySettings.port) restartOverlay();
  overlay.broadcast('overlay-settings', overlaySettings);
});
ipcMain.on('open-overlay-preview', () => { if (overlayStatus.url) shell.openExternal(overlayStatus.url); });

// Actualizaciones automáticas: la app instalada busca la última versión publicada en GitHub Releases,
// la descarga en segundo plano y la instala al cerrar (o al pulsar "Reiniciar y actualizar" en Ajustes).
let updateState = null;
let autoUpdater = null;
function setUpdateState(state) { updateState = state; sendToSettings('update-status', state); }
function startAutoUpdates() {
  if (!app.isPackaged) return;
  try { ({ autoUpdater } = require('electron-updater')); } catch (e) { debugLog('actualizador no disponible: ' + e.message); return; }
  // Nada se descarga ni se instala sin permiso: al encontrar una versión nueva se pregunta (una vez por versión y sesión).
  autoUpdater.autoDownload = false; autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.on('update-available', info => {
    if (updateState && updateState.version === info.version) return;
    setUpdateState({ state: 'available', version: info.version });
    askToUpdate(info.version);
  });
  autoUpdater.on('download-progress', p => { if (updateState) setUpdateState({ ...updateState, state: 'downloading', percent: Math.round(p.percent || 0) }); });
  autoUpdater.on('update-downloaded', info => {
    setUpdateState({ state: 'ready', version: info.version });
    // Ya aceptó actualizar: se instala y la app se vuelve a abrir sola.
    app.isQuiting = true; autoUpdater.quitAndInstall(false, true);
  });
  autoUpdater.on('error', e => debugLog('actualizador: ' + (e && e.message ? e.message.split('\n')[0] : 'error')));
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  setTimeout(check, 5000);
  setInterval(check, 6 * 60 * 60 * 1000);
}
function downloadUpdate() {
  if (!autoUpdater || !updateState) return;
  setUpdateState({ ...updateState, state: 'downloading', percent: 0 });
  autoUpdater.downloadUpdate().catch(e => { debugLog('actualizador: ' + (e?.message || 'error').split('\n')[0]); setUpdateState({ ...updateState, state: 'available' }); });
}
async function askToUpdate(version) {
  const parent = chatWin && !chatWin.isDestroyed() ? chatWin : undefined;
  const { response } = await dialog.showMessageBox(parent, {
    type: 'info', noLink: true, defaultId: 0, cancelId: 1, icon: APP_ICON,
    title: 'Definitive MultiChat',
    buttons: [i18n.t('Actualizar ahora'), i18n.t('Más tarde')],
    message: i18n.t('Hay una nueva versión de Definitive MultiChat'),
    detail: i18n.t('Versión {v} disponible (tienes la {cur}).', { v: version, cur: app.getVersion() }) + '\n\n' + i18n.t('Si actualizas, la app descarga la versión nueva, se cierra un momento y se vuelve a abrir sola. Si eliges «Más tarde», podrás actualizar cuando quieras desde Ajustes.')
  });
  if (response === 0) downloadUpdate(); else debugLog(`actualización ${version} pospuesta por el usuario`);
}
ipcMain.on('install-update', () => {
  if (!autoUpdater || !updateState) return;
  if (updateState.state === 'available') downloadUpdate();
  else if (updateState.state === 'ready') { app.isQuiting = true; autoUpdater.quitAndInstall(false, true); }
});
// Tarjeta de usuario de Twitch dentro del chat. La tarjeta oficial de Twitch no funciona sin iniciar sesión
// (falla su comprobación de integridad), así que se usan datos públicos de IVR, sin clave.
const okLogin = v => /^[a-z0-9_]{1,25}$/.test(v);
async function ivrJson(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'DefinitiveMultiChat/' + app.getVersion() }, signal: AbortSignal.timeout(9000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
ipcMain.handle('twitch-user-card', async (_event, info) => {
  const channel = String(info?.channel || '').toLowerCase(), login = String(info?.login || '').toLowerCase();
  if (!okLogin(channel) || !okLogin(login)) return { ok: false };
  const [user, sub] = await Promise.allSettled([
    ivrJson(`https://api.ivr.fi/v2/twitch/user?login=${login}`),
    ivrJson(`https://api.ivr.fi/v2/twitch/subage/${login}/${channel}`)
  ]);
  const u = user.status === 'fulfilled' && Array.isArray(user.value) ? user.value[0] : null;
  const s = sub.status === 'fulfilled' ? sub.value : null;
  if (!u && !s) return { ok: false };
  const https = v => (typeof v === 'string' && /^https:\/\/[^\s"'<>]+$/.test(v) ? v : '');
  return {
    ok: true, login, channel,
    displayName: String(u?.displayName || login), logo: https(u?.logo), bio: String(u?.bio || '').slice(0, 300),
    followers: Number.isFinite(u?.followers) ? u.followers : null, createdAt: u?.createdAt || null, banned: Boolean(u?.banned),
    followedAt: s?.followedAt || null, subMonths: Number(s?.cumulative?.months || 0), subActive: Boolean(s?.meta), subTier: s?.meta?.tier || null
  };
});
// Tarjeta oficial de Twitch en tu navegador (allí ya tienes la sesión iniciada y ves el historial si eres moderador).
ipcMain.on('open-twitch-card', (_event, info) => {
  const channel = String(info?.channel || '').toLowerCase(), login = String(info?.login || '').toLowerCase();
  if (okLogin(channel) && okLogin(login)) shell.openExternal(`https://www.twitch.tv/popout/${channel}/viewercard/${login}`);
});
ipcMain.on('open-external-url', (_event, rawUrl) => {
  try {
    const url = new URL(String(rawUrl || ''));
    if (url.protocol === 'https:' || url.protocol === 'http:') shell.openExternal(url.toString());
  } catch (_) {}
});
// Agrandar a toda la pantalla a mano: en ventanas transparentes sin marco el maximizado nativo de Windows no es fiable.
let restoreBounds = null;
const maxArea = () => screen.getDisplayMatching(restoreBounds || chatWin.getBounds()).workArea;
const sameBounds = (a, b) => ['x', 'y', 'width', 'height'].every(k => Math.abs(a[k] - b[k]) <= 2);
function setMaximized(prev) { restoreBounds = prev; sendToChat('maximized-changed', Boolean(prev)); }
ipcMain.on('minimize-chat', () => { if (chatWin && !chatWin.isDestroyed()) chatWin.minimize(); });
ipcMain.on('toggle-maximize-chat', () => {
  if (!chatWin || chatWin.isDestroyed() || locked) return;
  if (restoreBounds) { const b = restoreBounds; setMaximized(null); chatWin.setBounds(b); return; }
  const prev = chatWin.getBounds(); setMaximized(prev); chatWin.setBounds(maxArea());
});
ipcMain.on('close-chat', () => { if (chatWin && !chatWin.isDestroyed()) chatWin.close(); });
ipcMain.on('set-position-lock', (_event, value) => {
  locked = Boolean(value); saveConfig(); if (chatWin && !chatWin.isDestroyed()) chatWin.setResizable(!locked);
  sendToChat('position-lock-changed', locked); sendToSettings('position-lock-changed', locked);
});
ipcMain.on('set-ignore-mouse', (_event, value) => {
  clickThrough = Boolean(value); if (chatWin && !chatWin.isDestroyed()) chatWin.setIgnoreMouseEvents(clickThrough, { forward: true });
  sendToChat('click-through-changed', clickThrough); sendToSettings('click-through-changed', clickThrough);
});
ipcMain.on('apply-settings', (_event, settings) => {
  if (!settings || typeof settings !== 'object') return;
  if (Number.isFinite(Number(settings.opacity))) currentSettings.opacity = Math.max(0, Math.min(100, Number(settings.opacity)));
  if (['dark', 'purple', 'blue', 'clear'].includes(settings.bg)) currentSettings.bg = settings.bg;
  if (['normal', 'compact', 'comfortable'].includes(settings.density)) currentSettings.density = settings.density;
  if (Number.isFinite(Number(settings.fontSize))) currentSettings.fontSize = Math.max(10, Math.min(24, Number(settings.fontSize)));
  if (Number.isFinite(Number(settings.messageSpacing))) currentSettings.messageSpacing = Math.max(0, Math.min(20, Number(settings.messageSpacing)));
  if (typeof settings.gameMode === 'boolean') currentSettings.gameMode = settings.gameMode;
  if (typeof settings.alwaysOnTop === 'boolean') currentSettings.alwaysOnTop = settings.alwaysOnTop;
  if (typeof settings.showSourceAvatar === 'boolean') currentSettings.showSourceAvatar = settings.showSourceAvatar;
  for (const key of ['showBadges', 'badgePlatform', 'badgeSub', 'badgeChannel', 'badgeGlobal']) if (typeof settings[key] === 'boolean') currentSettings[key] = settings[key];
  applyTopmost();
  if (chatWin && !chatWin.isDestroyed()) {
    if (Number.isFinite(Number(settings.width)) || Number.isFinite(Number(settings.height))) {
      const b = chatWin.getBounds();
      const width = Number.isFinite(Number(settings.width)) ? Math.max(260, Math.min(1000, Number(settings.width))) : b.width;
      const height = Number.isFinite(Number(settings.height)) ? Math.max(220, Math.min(1200, Number(settings.height))) : b.height;
      chatWin.setBounds({ x: b.x, y: b.y, width, height });
    }
    chatWin.webContents.send('settings-changed', currentSettings);
  }
  saveConfig();
});
ipcMain.handle('get-connection-config', () => Object.fromEntries(FIELDS.map(f => [f, connectionConfig[f]])));
ipcMain.on('save-connection-config', (_event, config) => {
  if (!config || typeof config !== 'object') return;
  for (const key of FIELDS) if (typeof config[key] === 'string') connectionConfig[key] = config[key].trim().slice(0, 300);
  saveConfig();
  sendToSettings('connection-config-saved', { ok: true });
});
ipcMain.on('connect-platform', (_event, platform) => connectPlatform(String(platform)));
ipcMain.on('disconnect-platform', (_event, platform) => disconnectPlatform(String(platform)));
ipcMain.on('login-platform', (_event, platform) => { platform = String(platform); if (LOGIN_NAMES[platform]) loginPlatform(platform, () => { if (connectionConfig[PLATFORMS[platform].enabled]) connectPlatform(platform, false); else statusFor(platform)('disconnected', i18n.t('Sesión iniciada en {name}.', { name: LOGIN_NAMES[platform] })); }); });
ipcMain.on('logout-platform', async (_event, platform) => { platform = String(platform); if (!LOGIN_NAMES[platform]) return; if (platform === 'starvios') connectionConfig.starviosLogin = false; disconnectPlatform(platform); await logout(platform); statusFor(platform)('disconnected', i18n.t('Sesión de {name} cerrada.', { name: LOGIN_NAMES[platform] })); });
ipcMain.on('open-debug-log', () => {
  const file = debugLogPath();
  if (fs.existsSync(file)) shell.showItemInFolder(file); else shell.openPath(configDir());
});
ipcMain.on('window-operation-start', (_event, payload) => {
  if (!chatWin || chatWin.isDestroyed() || locked || clickThrough || !payload) return;
  // El movimiento se delega al sistema nativo de ventanas (app-region drag);
  // aquí solo queda el redimensionado manual por los bordes.
  if (payload.kind !== 'resize') return;
  operation = { kind: payload.kind, edge: String(payload.edge || ''), startX: Number(payload.screenX), startY: Number(payload.screenY), bounds: chatWin.getBounds() };
});
ipcMain.on('window-operation-update', (_event, point) => {
  if (!chatWin || chatWin.isDestroyed() || !operation || !point) return;
  const dx = Number(point.screenX) - operation.startX; const dy = Number(point.screenY) - operation.startY;
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
  const b = operation.bounds;
  let { x, y, width, height } = b; const edge = operation.edge; const minW = 260, minH = 220;
  if (edge.includes('e')) width = Math.max(minW, b.width + dx);
  if (edge.includes('s')) height = Math.max(minH, b.height + dy);
  if (edge.includes('w')) { width = Math.max(minW, b.width - dx); x = b.x + b.width - width; }
  if (edge.includes('n')) { height = Math.max(minH, b.height - dy); y = b.y + b.height - height; }
  chatWin.setBounds({ x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) });
});
ipcMain.on('window-operation-end', () => { operation = null; });
app.on('will-quit', () => { app.isQuiting = true; globalShortcut.unregisterAll(); for (const reader of Object.values(readers)) reader.disconnect(true); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
