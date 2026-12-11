// Lector del chat de los directos de X (Twitter).
// La API de X es de pago y no da el chat de los directos. La app abre la página del directo (x.com/i/broadcasts/…) en una
// ventana oculta, sin vídeo, y escucha los mensajes que la propia página recibe por su conexión de chat.
// Con @usuario, la app busca en su perfil el enlace del directo en curso (X puede pedir iniciar sesión para ver perfiles).
// Función no oficial: si X cambia su web puede dejar de funcionar hasta que se actualice la app.
'use strict';
const { t: tr } = require('../i18n.cjs');

function parseXSource(input) {
  const s = String(input || '').trim();
  if (!s) return null;
  const b = s.match(/(?:x|twitter)\.com\/i\/broadcasts\/([A-Za-z0-9]{6,40})/i);
  if (b) return { broadcast: b[1], label: tr('directo {id}', { id: b[1].slice(0, 8) }) };
  const u = s.match(/(?:x|twitter)\.com\/([^/?#\s]+)/i);
  const user = (u ? u[1] : s).replace(/^@/, '').replace(/[/?#].*$/, '');
  return /^[A-Za-z0-9_]{1,15}$/.test(user) && !/^(i|home|search|explore|settings|login)$/i.test(user) ? { user, label: '@' + user } : null;
}

const parseJson = v => { if (typeof v !== 'string') return v && typeof v === 'object' ? v : null; try { return JSON.parse(v); } catch (_) { return null; } };

// Mensaje del chat de los directos (formato heredado de Periscope): { kind: 1, payload: "{ body: \"{ body, username, type }\", sender }" }
function parseXFrame(raw) {
  const out = [];
  for (const line of String(raw || '').split('\n')) {
    const outer = parseJson(line.trim());
    if (!outer || Number(outer.kind) !== 1) continue;
    const payload = parseJson(outer.payload);
    const inner = parseJson(payload?.body);
    if (!inner) continue;
    const type = inner.type === undefined ? 1 : Number(inner.type);
    const text = String(inner.body || '').trim().slice(0, 600);
    if (type !== 1 || !text) continue;   // 1 = mensaje; el resto son corazones, entradas, etc.
    const sender = payload.sender || {};
    const user = String(inner.displayName || sender.display_name || inner.username || sender.username || '').trim().slice(0, 80);
    if (!user) continue;
    const id = inner.uuid || payload.uuid;
    out.push({ platform: 'x', id: id ? `x:${id}` : undefined, user, color: '', text, timestamp: Date.now() });
  }
  return out;
}

const xAdapter = {
  platform: 'x',
  name: 'X',
  get inputError() { return tr('Escribe tu @usuario de X o pega la URL del directo (x.com/i/broadcasts/…).'); },
  parseInput: parseXSource,
  url: x => (x.broadcast ? `https://x.com/i/broadcasts/${encodeURIComponent(x.broadcast)}` : `https://x.com/${encodeURIComponent(x.user)}`),
  waitingMessage: x => (x.broadcast ? tr('No se encuentra el chat de este directo de X. ¿Sigue en emisión? Reintentando…') : tr('Esperando a que @{user} empiece un directo en X…', { user: x.user })),
  handle(p, api) { if (p.kind === 'x-frame') for (const m of parseXFrame(p.data)) api.emit(m); }
};

module.exports = { parseXSource, parseXFrame, xAdapter };
