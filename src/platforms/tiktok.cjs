// Lector de chat de TikTok LIVE SIN claves ni cuenta.
// TikTok no tiene API pública de chat y su conexión interna va cifrada y firmada. La app abre la página pública del
// directo (tiktok.com/@usuario/live) en una ventana oculta, sin vídeo ni imágenes, y lee los comentarios que muestra.
// Función no oficial: si TikTok cambia su web puede dejar de funcionar hasta que se actualice la app.
'use strict';
const { t: tr, tp } = require('../i18n.cjs');

function parseTiktokUser(input) {
  let s = String(input || '').trim();
  if (!s) return null;
  const m = s.match(/tiktok\.com\/@([^/?#\s]+)/i);
  if (m) s = m[1];
  s = s.replace(/^@/, '').replace(/[/?#].*$/, '');
  return /^[A-Za-z0-9._]{2,24}$/.test(s) ? s : null;
}

function tiktokPayloadToMessage(p) {
  const user = String(p?.user || '').trim().slice(0, 80);
  const text = String(p?.text || '').trim().slice(0, 600);
  if (!text) return null;
  if (p.type === 'gift') return { platform: 'tiktok', user: user || 'TikTok', color: '', title: `🎁 ${text.replace(/^🎁\s*/, '')}`, text: '', event: true, eventType: 'gift', timestamp: Date.now() };
  if (p.type === 'follow') return { platform: 'tiktok', user: user || 'TikTok', color: '', title: tr('❤️ Nuevo seguidor'), text: '', event: true, eventType: 'follow', timestamp: Date.now() };
  return { platform: 'tiktok', user: user || 'TikTok', color: '', text, timestamp: Date.now() };
}

const tiktokAdapter = {
  platform: 'tiktok',
  name: 'TikTok',
  get inputError() { return tr('Escribe tu @usuario de TikTok o la URL de tu perfil.'); },
  parseInput(input) { const user = parseTiktokUser(input); return user ? { user, label: '@' + user } : null; },
  url: t => `https://www.tiktok.com/@${encodeURIComponent(t.user)}/live`,
  waitingMessage: (x, st) => (st.ended ? tr('El directo de @{user} ha terminado. Esperando al siguiente…', { user: x.user }) : tr('Esperando a que @{user} empiece un directo…', { user: x.user })),
  handle(p, api) { if (p.kind === 'tiktok-msg') { const m = tiktokPayloadToMessage(p); if (m) api.emit(m); } }
};

module.exports = { parseTiktokUser, tiktokPayloadToMessage, tiktokAdapter };
