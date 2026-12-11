// Lector de comentarios de Instagram LIVE.
// Instagram no tiene API pública para el chat de los directos y solo deja verlos con la sesión iniciada: la app abre
// instagram.com/{usuario}/live con tu sesión en una ventana oculta (sin vídeo ni imágenes) y lee los comentarios que pinta.
// Función no oficial: si Instagram cambia su web puede dejar de funcionar hasta que se actualice la app.
'use strict';
const { t: tr } = require('../i18n.cjs');

function parseInstagramUser(input) {
  let s = String(input || '').trim();
  if (!s) return null;
  const m = s.match(/instagram\.com\/([^/?#\s]+)/i);
  if (m) s = m[1];
  s = s.replace(/^@/, '').replace(/[/?#].*$/, '');
  return /^[A-Za-z0-9._]{1,30}$/.test(s) && !/^(accounts|explore|reels?|stories|direct|p)$/i.test(s) ? s.toLowerCase() : null;
}

function instagramPayloadToMessage(p) {
  const user = String(p?.user || '').trim().slice(0, 80);
  const text = String(p?.text || '').trim().slice(0, 600);
  if (!user || !text) return null;
  return { platform: 'instagram', user, color: '', text, timestamp: Date.now() };
}

const instagramAdapter = {
  platform: 'instagram',
  name: 'Instagram',
  get inputError() { return tr('Escribe tu @usuario de Instagram o la URL de tu perfil.'); },
  parseInput(input) { const user = parseInstagramUser(input); return user ? { user, label: '@' + user } : null; },
  url: x => `https://www.instagram.com/${encodeURIComponent(x.user)}/live/`,
  waitingMessage: x => tr('Esperando a que @{user} empiece un directo en Instagram…', { user: x.user }),
  handle(p, api) { if (p.kind === 'ig-msg') { const m = instagramPayloadToMessage(p); if (m) api.emit(m); } }
};

module.exports = { parseInstagramUser, instagramPayloadToMessage, instagramAdapter };
