const { contextBridge, ipcRenderer } = require('electron');
const allowedEvents = ['settings-changed','settings-initial','position-lock-changed','click-through-changed','chat-message','seven-tv-emotes','twitch-badges','source-avatar','platform-status','connection-config-saved','update-status','live-state','overlay-status','topmost-changed','maximized-changed'];
contextBridge.exposeInMainWorld('blizer', {
  openSettings: () => ipcRenderer.send('open-settings'),
  closeChat: () => ipcRenderer.send('close-chat'),
  minimizeChat: () => ipcRenderer.send('minimize-chat'),
  toggleMaximizeChat: () => ipcRenderer.send('toggle-maximize-chat'),
  openExternalUrl: (url) => ipcRenderer.send('open-external-url', url),
  openTwitchCard: (info) => ipcRenderer.send('open-twitch-card', info),
  getTwitchUserCard: (info) => ipcRenderer.invoke('twitch-user-card', info),
  setPositionLock: (value) => ipcRenderer.send('set-position-lock', value),
  setIgnoreMouse: (value) => ipcRenderer.send('set-ignore-mouse', value),
  applySettings: (value) => ipcRenderer.send('apply-settings', value),
  getConnectionConfig: () => ipcRenderer.invoke('get-connection-config'),
  saveConnectionConfig: (value) => ipcRenderer.send('save-connection-config', value),
  connectPlatform: (platform) => ipcRenderer.send('connect-platform', platform),
  disconnectPlatform: (platform) => ipcRenderer.send('disconnect-platform', platform),
  loginPlatform: (platform) => ipcRenderer.send('login-platform', platform),
  logoutPlatform: (platform) => ipcRenderer.send('logout-platform', platform),
  openDebugLog: () => ipcRenderer.send('open-debug-log'),
  installUpdate: () => ipcRenderer.send('install-update'),
  i18n: () => ipcRenderer.sendSync('i18n'),
  setLanguage: (value) => ipcRenderer.send('set-language', value),
  applyOverlaySettings: (value) => ipcRenderer.send('apply-overlay-settings', value),
  openOverlayPreview: () => ipcRenderer.send('open-overlay-preview'),
  startWindowOperation: (value) => ipcRenderer.send('window-operation-start', value),
  updateWindowOperation: (value) => ipcRenderer.send('window-operation-update', value),
  endWindowOperation: () => ipcRenderer.send('window-operation-end'),
  on: (channel, callback) => {
    if (allowedEvents.includes(channel)) ipcRenderer.on(channel, (_event, value) => callback(value));
  },
  onGlobalClickThrough: (callback) => ipcRenderer.on('click-through-changed', (_event, value) => callback(value))
});
