'use strict';
// Traducciones: la clave es el texto original en español; locales.cjs guarda [en, fr, it, de] para cada una.
const TABLE = require('./locales.cjs');
const LANGS = ['es', 'en', 'fr', 'it', 'de'];
let lang = 'es';

// Primer idioma del sistema que la app sepa hablar; si ninguno, inglés.
function detectLanguage(preferred) {
  for (const l of preferred || []) { const c = String(l).slice(0, 2).toLowerCase(); if (LANGS.includes(c)) return c; }
  return 'en';
}
function setLanguage(value) { lang = LANGS.includes(value) ? value : 'en'; return lang; }
function getLanguage() { return lang; }
const fill = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (m, k) => (v[k] !== undefined ? String(v[k]) : m)) : s);
function t(s, v) { const i = LANGS.indexOf(lang) - 1; return fill(i >= 0 && TABLE[s] && TABLE[s][i] ? TABLE[s][i] : s, v); }
const tp = (n, one, many) => `${n} ${t(Number(n) === 1 ? one : many)}`;
// Tabla plana del idioma actual para las ventanas (interfaz del chat y Ajustes).
function tableFor(l = lang) {
  const i = LANGS.indexOf(l) - 1; const out = {};
  if (i >= 0) for (const [k, v] of Object.entries(TABLE)) if (v[i]) out[k] = v[i];
  return out;
}
module.exports = { LANGS, detectLanguage, setLanguage, getLanguage, t, tp, tableFor };
