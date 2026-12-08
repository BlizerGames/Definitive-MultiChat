'use strict';
// Servidor local para la fuente de navegador de OBS: sirve la página del chat (src/ui/overlay.html)
// y le envía en directo los mensajes y ajustes (Server-Sent Events). Solo escucha en 127.0.0.1.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const FILES = {
  '/': 'overlay.html', '/chat': 'overlay.html', '/overlay.html': 'overlay.html',
  '/overlay-shim.js': 'overlay-shim.js', '/overlay.js': 'overlay.js', '/overlay.css': 'overlay.css',
  '/i18n.js': 'i18n.js', '/renderer.js': 'renderer.js', '/style.css': 'style.css', '/icon.png': 'icon.png'
};
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png' };

function createOverlayServer({ uiDir, getInit, log = () => {} }) {
  let server = null, port = 0;
  const clients = new Set();
  const keepalive = setInterval(() => { for (const res of clients) res.write(': ping\n\n'); }, 15000);
  keepalive.unref?.();

  function handle(req, res) {
    // Evita que una web cualquiera use el servidor desde el navegador (DNS rebinding).
    const host = String(req.headers.host || '');
    if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) { res.writeHead(403); return res.end(); }
    const url = new URL(req.url, `http://${host}`);
    if (url.pathname === '/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      res.write('retry: 3000\n\n');
      clients.add(res); req.on('close', () => clients.delete(res));
      return;
    }
    if (url.pathname === '/init.js') {
      const body = 'window.__OVERLAY_INIT=' + JSON.stringify(getInit()).replace(/</g, '\\u003c') + ';';
      res.writeHead(200, { 'Content-Type': TYPES['.js'], 'Cache-Control': 'no-store' });
      return res.end(body);
    }
    const file = FILES[url.pathname];
    if (!file) { res.writeHead(404); return res.end(); }
    fs.readFile(path.join(uiDir, file), (err, data) => {
      if (err) { res.writeHead(500); return res.end(); }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)], 'Cache-Control': 'no-store' });
      res.end(data);
    });
  }

  return {
    get url() { return server ? `http://127.0.0.1:${port}/chat` : ''; },
    start(wantedPort) {
      return new Promise(resolve => {
        this.stop();
        port = wantedPort;
        const s = http.createServer(handle);
        s.once('error', e => { log(`overlay: no se pudo abrir el puerto ${wantedPort}: ${e.code || e.message}`); if (server === s) server = null; resolve({ ok: false, error: e.code || e.message }); });
        s.listen(wantedPort, '127.0.0.1', () => { server = s; resolve({ ok: true }); });
      });
    },
    stop() {
      for (const res of clients) res.end();
      clients.clear();
      if (server) { server.close(); server = null; }
    },
    broadcast(channel, value) {
      if (!clients.size) return;
      const line = `data: ${JSON.stringify({ channel, value })}\n\n`;
      for (const res of clients) res.write(line);
    }
  };
}
module.exports = { createOverlayServer };
