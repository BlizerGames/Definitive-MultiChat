// Traduce la ventana al idioma elegido (o al de Windows). Los textos originales en español son la clave.
(() => {
  let data = { lang: 'es', table: {} };
  try { data = window.blizer.i18n() || data; } catch (_) {}
  const T = data.table || {};
  window.appLang = data.lang;
  window.t = (s, v) => { let r = T[s] || s; if (v) r = r.replace(/\{(\w+)\}/g, (m, k) => (v[k] !== undefined ? String(v[k]) : m)); return r; };
  document.documentElement.lang = data.lang;
  if (T[document.title]) document.title = T[document.title];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) { const s = n.nodeValue.trim(); if (s && T[s]) n.nodeValue = n.nodeValue.replace(s, T[s]); }
  document.querySelectorAll('[title],[placeholder],[aria-label]').forEach(el => {
    for (const a of ['title', 'placeholder', 'aria-label']) { const v = el.getAttribute(a); if (v && T[v]) el.setAttribute(a, T[v]); }
  });
})();
