const $ = id => document.getElementById(id);
let locked = false;
let clickThrough = false;
let settings = { opacity: 30, bg: 'dark', density: 'normal', fontSize: 12, messageSpacing: 4, gameMode: true, showSourceAvatar: true };
function sendSettings(extra = {}) {
  settings = { ...settings, opacity: Number($('opacity').value), bg: $('bg').value, density: $('density').value, fontSize: Number($('font-size').value), messageSpacing: Number($('message-spacing').value), gameMode: $('game-mode').checked, alwaysOnTop: $('always-on-top').checked, showSourceAvatar: $('show-source-avatar').checked, ...badgeValues(), ...extra };
  $('opval').textContent = `${settings.opacity}%`; $('fontval').textContent = `${settings.fontSize} px`; $('spacingval').textContent = `${settings.messageSpacing} px`;
  window.blizer.applySettings(settings);
}
function badgeValues() { const v = {}; document.querySelectorAll('[data-badge]').forEach(i => { v[i.dataset.badge] = i.checked; }); return v; }
function updateBadgeOptions() { document.querySelector('.badge-options').classList.toggle('disabled', !$('badge-all').checked); }
document.querySelectorAll('[data-badge]').forEach(i => i.addEventListener('change', () => { updateBadgeOptions(); sendSettings(); }));
function getConnectionForm() {
  return { twitchChannels: $('twitch-channels').value.trim(), youtubeSource: $('youtube-source').value.trim(), kickChannel: $('kick-channel').value.trim(), tiktokUser: $('tiktok-user').value.trim(), instagramUser: $('instagram-user').value.trim(), xSource: $('x-source').value.trim(), starviosChannel: $('starvios-channel').value.trim() };
}
// Hasta que el formulario tiene los datos guardados no se guarda, para no borrar los canales con campos vacíos.
let formLoaded = false;
function saveConnectionForm() { if (formLoaded) window.blizer.saveConnectionConfig(getConnectionForm()); }
$('opacity').addEventListener('input', () => sendSettings());
$('font-size').addEventListener('input', () => sendSettings());
$('message-spacing').addEventListener('input', () => sendSettings());
$('game-mode').addEventListener('change', () => sendSettings());
function updateTopmostOptions() { $('game-mode-row').classList.toggle('disabled', !$('always-on-top').checked); }
$('always-on-top').addEventListener('change', () => { updateTopmostOptions(); sendSettings(); });
$('show-source-avatar').addEventListener('change', () => sendSettings());
$('bg').addEventListener('change', () => sendSettings());
$('density').addEventListener('change', () => sendSettings());
$('apply-size').addEventListener('click', () => {
  const width = Math.max(260, Math.min(1000, Number($('width').value) || 390));
  const height = Math.max(220, Math.min(1200, Number($('height').value) || 650));
  $('width').value = width; $('height').value = height; sendSettings({ width, height });
});
$('lock').addEventListener('click', () => { locked = !locked; window.blizer.setPositionLock(locked); updateLockButton(); });
function updateLockButton() { $('lock').textContent = t(locked ? '🔒 Desbloquear posición y tamaño' : '🔓 Bloquear posición y tamaño'); }
function updateClickButton() { $('clickthrough').textContent = t(clickThrough ? 'Desactivar ignorar clics' : 'Activar ignorar clics'); }
$('clickthrough').addEventListener('click', () => { clickThrough = !clickThrough; window.blizer.setIgnoreMouse(clickThrough); updateClickButton(); });
document.querySelectorAll('.tab').forEach(tab => tab.addEventListener('click', () => {
  document.querySelectorAll('.tab').forEach(item => item.classList.toggle('active', item === tab));
  document.querySelectorAll('.tab-panel').forEach(panel => panel.classList.toggle('active', panel.id === `tab-${tab.dataset.tab}`));
}));
document.querySelectorAll('[data-connect]').forEach(btn => btn.addEventListener('click', () => { saveConnectionForm(); window.blizer.connectPlatform(btn.dataset.connect); }));
document.querySelectorAll('[data-disconnect]').forEach(btn => btn.addEventListener('click', () => window.blizer.disconnectPlatform(btn.dataset.disconnect)));
document.querySelectorAll('[data-login]').forEach(btn => btn.addEventListener('click', () => { saveConnectionForm(); window.blizer.loginPlatform(btn.dataset.login); }));
document.querySelectorAll('[data-logout]').forEach(btn => btn.addEventListener('click', () => window.blizer.logoutPlatform(btn.dataset.logout)));
$('open-debug-log').addEventListener('click', () => window.blizer.openDebugLog());
function updatePlatformStatus(payload) {
  if (!payload) return;
  const labels = { connected: t('Conectado'), connecting: t('Conectando…'), disconnected: t('Desconectado'), error: t('Error') };
  const text = `${labels[payload.status] || payload.status}${payload.message ? ' · ' + payload.message : ''}`;
  [`login-${payload.platform}-status`].forEach(id => {
    const el = $(id); if (!el) return; el.textContent = text; el.dataset.state = payload.status;
  });
}
window.blizer.on('update-status', s => {
  const banner = $('update-banner'); if (!s || !s.version) return;
  banner.hidden = false;
  $('update-text').textContent = s.state === 'available' ? t('Hay una versión nueva: {v}.', { v: s.version })
    : s.state === 'ready' ? t('Versión {v} lista. Se instalará al cerrar la app.', { v: s.version })
    : t('Descargando la versión {v}…', { v: s.version }) + (s.percent ? ` ${s.percent}%` : '');
  $('update-install').hidden = s.state === 'downloading';
  $('update-install').textContent = t(s.state === 'available' ? 'Actualizar ahora' : 'Reiniciar y actualizar');
});
$('update-install').addEventListener('click', () => window.blizer.installUpdate());
$('language').value = 'auto';
$('language').addEventListener('change', () => window.blizer.setLanguage($('language').value));
// --- Chat para OBS ---
let overlay = {};
const ovInputs = document.querySelectorAll('[data-ov]');
function showOverlay() {
  ovInputs.forEach(i => { const v = overlay[i.dataset.ov]; if (v === undefined) return; if (i.type === 'checkbox') i.checked = Boolean(v); else i.value = v; });
  ovInputs.forEach(i => { const out = $(i.id + '-out'); if (out) out.textContent = i.value + i.dataset.unit; });
  $('ov-badge-options').classList.toggle('disabled', !$('ov-showBadges').checked);
}
function sendOverlay() {
  ovInputs.forEach(i => { overlay[i.dataset.ov] = i.type === 'checkbox' ? i.checked : (i.type === 'range' || i.type === 'number') ? Number(i.value) : i.value; });
  showOverlay(); window.blizer.applyOverlaySettings(overlay);
}
ovInputs.forEach(i => i.addEventListener(i.type === 'range' ? 'input' : 'change', sendOverlay));
function showOverlayStatus(st) {
  if (!st) return;
  $('ov-url').value = st.url || '';
  $('ov-status').textContent = !st.enabled ? t('Desactivado') : st.error ? t('No se pudo abrir el puerto ({error}). Prueba con otro.', { error: st.error }) : t('Listo. Pega la dirección en OBS.');
  $('ov-status').dataset.state = !st.enabled ? 'disconnected' : st.error ? 'error' : 'connected';
}
window.blizer.on('overlay-status', showOverlayStatus);
$('ov-copy').addEventListener('click', () => { if ($('ov-url').value) navigator.clipboard.writeText($('ov-url').value).then(() => { $('ov-copy').textContent = t('Copiado'); setTimeout(() => { $('ov-copy').textContent = t('Copiar'); }, 1500); }); });
$('ov-preview').addEventListener('click', () => window.blizer.openOverlayPreview());
window.blizer.on('settings-initial', async initial => {
  if (initial?.overlay) { overlay = { ...initial.overlay }; showOverlay(); }
  showOverlayStatus(initial?.overlayStatus);
  if (initial?.appearance?.language) $('language').value = initial.appearance.language;
  if (initial.version) $('app-version').textContent = 'Definitive MultiChat · v' + initial.version;
  if (initial?.appearance) {
    settings = { ...settings, ...initial.appearance };
    $('opacity').value = settings.opacity; $('bg').value = settings.bg; $('density').value = settings.density; $('font-size').value = settings.fontSize || 12; $('message-spacing').value = settings.messageSpacing ?? 4; $('game-mode').checked = settings.gameMode !== false; $('always-on-top').checked = settings.alwaysOnTop !== false; updateTopmostOptions(); $('show-source-avatar').checked = settings.showSourceAvatar !== false; document.querySelectorAll('[data-badge]').forEach(i => { i.checked = settings[i.dataset.badge] !== false; }); updateBadgeOptions(); $('opval').textContent = `${settings.opacity}%`; $('fontval').textContent = `${settings.fontSize || 12} px`; $('spacingval').textContent = `${settings.messageSpacing ?? 4} px`;
  }
  try {
    const c = await window.blizer.getConnectionConfig();
    $('twitch-channels').value = c.twitchChannels || '';
    $('youtube-source').value = c.youtubeSource || '';
    $('kick-channel').value = c.kickChannel || '';
    $('tiktok-user').value = c.tiktokUser || '';
    $('instagram-user').value = c.instagramUser || '';
    $('x-source').value = c.xSource || '';
    $('starvios-channel').value = c.starviosChannel || '';
    formLoaded = true;
  } catch (_) {}
});
window.blizer.on('position-lock-changed', value => { locked = Boolean(value); updateLockButton(); });
window.blizer.on('click-through-changed', value => { clickThrough = Boolean(value); updateClickButton(); });
window.blizer.on('platform-status', updatePlatformStatus);
window.blizer.on('connection-config-saved', result => { if (result?.ok) { /* persisted locally */ } });
