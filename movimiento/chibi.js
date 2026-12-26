// MiVibra Movimiento — avatar chibi estilo anime, diseño propio. Se arma por piezas (base, ropa, pelo, accesorios: tools/chibi)
// y se pinta con la receta del jugador. Usa el mismo esqueleto de siempre (cuerpo.js), así sirve en todos los juegos.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadCuerpo } from './cuerpo.js';
import { conVida } from './vida.js';

// ---------- Opciones del editor ----------
export const OPC = {
  pelo: [['corto', 'Corto'], ['copete', 'Copete'], ['afro', 'Afro'], ['rizado', 'Rizado'], ['bob', 'Melena'], ['largo', 'Largo'], ['cola', 'Cola'], ['monos', 'Moños'], ['cresta', 'Cresta'], ['trenzas', 'Trenzas'], ['', 'Rapado']],
  ojos: ['Vivos', 'Grandes', 'Risueños', 'Tranquilos', 'Pestañas', 'Guiño'], boca: ['Sonrisa', 'Risa', 'Seria', 'Pícara', 'Lengua', 'Apretada'], cejas: ['Suaves', 'Bravas', 'Finas', 'Gruesas'], barba: ['Ninguna', 'Bigote', 'Candado', 'Barba'],
  arriba: [['camiseta', 'Camiseta'], ['sin_mangas', 'Sin mangas'], ['chaqueta', 'Chaqueta'], ['sudadera', 'Buzo']], dibujo: ['Lisa', 'Número', 'Rayas', 'Franja', 'Rayo', 'Degradé'], abajo: [['corto', 'Pantaloneta'], ['largo', 'Pantalón'], ['falda', 'Falda']],
  cabeza: [['', 'Nada'], ['gorra', 'Gorra'], ['gorro', 'Gorro'], ['banda', 'Banda'], ['audifonos', 'Audífonos'], ['corona', 'Corona']], gafas: [['', 'Sin gafas'], ['sol', 'De sol'], ['lectura', 'Redondas'], ['visor', 'Visor']], manos: [['', 'Nada'], ['guantes', 'Guantes'], ['munequeras', 'Muñequeras']],
};
export const PIEL = ['#ffe3cf', '#f8cfae', '#ecb18a', '#d99a6c', '#c48558', '#a86b43', '#8d5a3b', '#6e4329', '#583623', '#412819'];
export const PELOS = ['#2a1b16', '#5a3322', '#a8622f', '#e0a94a', '#f6e0a0', '#c8402f', '#c4c7d0', '#3f7df0', '#9462f5', '#35cf9b', '#ff6fb0', '#17181d'];
export const OJOS = ['#8a4f22', '#4a2c1a', '#2f86e0', '#2fa86c', '#7f8794', '#8456e0', '#d9942a', '#d0453a', '#19b5c9', '#ff5fa8'];
export const TELA = ['#ff6a3d', '#ffc93c', '#e5344c', '#2f62e0', '#1fa86b', '#8e5cf7', '#ff6fb0', '#17b3b8', '#ffffff', '#8b93a1', '#2a3142', '#7a4a2c'];
export const DEF = { muneco: 1, v: 2, name: 'Tú', color: '#ff6a3d', piel: '#ecb18a', ojos: 0, ojosColor: '#8a4f22', cejas: 0, boca: 0, barba: 0, pecas: 0, pelo: 'corto', peloColor: '#5a3322', arriba: 'camiseta', c2: '#ffffff', c3: '#2a3142', dibujo: 1, numero: '10', abajo: 'corto', p1: '#2a3142', p2: '#ff6a3d', medias: '#ffffff', t1: '#ffffff', t2: '#ff6a3d', cabeza: '', cabezaColor: '#2f62e0', gafas: '', gafasColor: '#23262e', manos: '', manosColor: '#e5344c', lp: '', le: '', lm: '', lg: '' };
const HEX = /^#[0-9a-f]{6}$/i, hash = (s) => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
export function azar(rnd = Math.random, base = {}) {
  const p = (a) => a[Math.floor(rnd() * a.length)], k = (a) => p(a)[0], n = (a) => Math.floor(rnd() * a.length), c = p(TELA), d = p(TELA);
  return Object.assign({}, DEF, { piel: p(PIEL), ojos: n(OPC.ojos), ojosColor: p(OJOS), cejas: n(OPC.cejas), boca: n(OPC.boca), barba: 0, pecas: rnd() < 0.15 ? 1 : 0, pelo: k(OPC.pelo.slice(0, 10)), peloColor: rnd() < 0.8 ? p(PELOS.slice(0, 5)) : p(PELOS), arriba: k(OPC.arriba), color: c, c2: c === '#ffffff' ? '#2f62e0' : '#ffffff', c3: d, dibujo: n(OPC.dibujo), numero: String(1 + Math.floor(rnd() * 98)),
    abajo: k(OPC.abajo.slice(0, 2)), p1: p(['#2a3142', '#ffffff', '#2f62e0', '#8b93a1']), p2: c, t1: p(['#ffffff', '#ffffff', '#2a3142']), t2: d, cabeza: rnd() < 0.35 ? k(OPC.cabeza) : '', cabezaColor: d, gafas: rnd() < 0.2 ? k(OPC.gafas) : '', manos: rnd() < 0.2 ? 'munequeras' : '', manosColor: c }, base);
}
/** Receta siempre válida. Las de antes (solo color y nombre) reciben un avatar propio con la ropa de ese color. */
export function fix(r) {
  r = r || {}; const o = Object.assign({}, DEF);
  if (r.v !== 2) { const c = r.color || r.top || r.peloColor || '', nm = String(r.name || 'Tú').slice(0, 24); if (nm !== 'Tú') { let h = hash(nm + c); Object.assign(o, azar(() => { h = (h * 1664525 + 1013904223) >>> 0; return h / 4294967296; }, { gafas: '', manos: '' })); } if (HEX.test(c)) o.color = o.p2 = o.t2 = c.toLowerCase(); if (o.color === o.c2) o.c2 = '#2f62e0'; o.name = nm; return o; }
  const en = (k) => OPC[k].some((x) => x[0] === r[k]) && (o[k] = r[k]), nu = (k) => { const n = Math.floor(+r[k]); if (n >= 0 && n < OPC[k].length) o[k] = n; };
  ['pelo', 'arriba', 'abajo', 'cabeza', 'gafas', 'manos'].forEach(en); ['ojos', 'boca', 'cejas', 'barba', 'dibujo'].forEach(nu); o.pecas = r.pecas ? 1 : 0;
  ['color', 'piel', 'ojosColor', 'peloColor', 'c2', 'c3', 'p1', 'p2', 'medias', 't1', 't2', 'cabezaColor', 'gafasColor', 'manosColor'].forEach((k) => { if (HEX.test(r[k] || '')) o[k] = r[k].toLowerCase(); });
  o.numero = String(r.numero ?? '10').replace(/\D/g, '').slice(0, 2); ['lp', 'le', 'lm', 'lg'].forEach((k) => { o[k] = String(r[k] || '').slice(0, 40); }); o.name = String(r.name || 'Tú').slice(0, 24); return o;
}

// ---------- Marcas: las que sube el administrador, más las de la casa ----------
export const CASA = [{ name: 'MiVibra', bg: '#ff6900', fg: '#ffffff' }, { name: 'Click Technology', bg: '#1c2433', fg: '#ffffff' }];
let MK = null;
export function marcas() { return MK || (MK = import('./estilo.js').then((E) => E.loadSponsors()).then((l) => { const v = (l || []).filter((s) => s && s.name && (s.logo || s.img || s.marca)); return CASA.filter((c) => !v.some((x) => x.name === c.name)).concat(v); }).catch(() => CASA)); }
export function pintarMarca(g, s, x, y, w, h) {
  const im = s.img; if (im && im.width) { if (s.bg) { g.fillStyle = s.bg; g.beginPath(); g.roundRect(x - w / 2, y - h / 2, w, h, h * 0.2); g.fill(); } const m = s.bg ? 0.84 : 1, k = Math.min(w * m / im.width, h * m / im.height), a = im.width * k, b = im.height * k; g.drawImage(im, x - a / 2, y - b / 2, a, b); return; }
  g.save(); g.fillStyle = s.bg || '#ff6900'; g.beginPath(); g.roundRect(x - w / 2, y - h / 2, w, h, h * 0.26); g.fill(); g.fillStyle = s.fg || '#fff'; let t = h * 0.6; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `900 ${t}px "Arial Black", Arial, sans-serif`; const tw = g.measureText(s.name).width; if (tw > w * 0.88) { t *= w * 0.88 / tw; g.font = `900 ${t}px "Arial Black", Arial, sans-serif`; } g.fillText(s.name, x, y + h * 0.04); g.restore();
}
const C = (h) => new THREE.Color(h), G = {};
const glb = (u) => G[u] || (G[u] = new GLTFLoader().loadAsync(u));
const lz = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
const luz = (h, k) => { const c = C(h), a = {}; c.getHSL(a); return '#' + c.setHSL(a.h + 0.012, Math.min(1, a.s * 1.02), Math.min(0.86, a.l + k)).getHexString(); };
const osc = (h, k) => '#' + C(h).multiplyScalar(k).getHexString();

// ---------- Cara anime: ojos grandes con brillo, cejas, naricita, cachetes y boca ----------
export function pintarCara(g, r, cerrar = false, W = 1024, H = 924) {
  g.clearRect(0, 0, W, H); g.save(); g.scale(W / 1024, W / 1024); g.lineCap = g.lineJoin = 'round'; const oscura = C(r.piel).getHSL({}).l < 0.3, tinta = r.pelo && C(r.peloColor).getHSL({}).l < 0.75 ? osc(r.peloColor, 0.30) : '#3a2420', raya = '#241418', X = 512;
  const o = r.ojos, ex = 246, ey = 470;
  [[X - 330, 672], [X + 330, 672]].forEach(([x, y]) => { const q = g.createRadialGradient(x, y, 4, x, y, 88), c = oscura ? '235,70,70' : '255,96,96'; q.addColorStop(0, `rgba(${c},.50)`); q.addColorStop(0.55, `rgba(${c},.30)`); q.addColorStop(1, `rgba(${c},0)`); g.fillStyle = q; g.beginPath(); g.ellipse(x, y, 92, 62, 0, 0, 7); g.fill(); g.strokeStyle = `rgba(${c},.55)`; g.lineWidth = 7; [-26, 0, 26].forEach((d) => { g.beginPath(); g.moveTo(x + d + 8, y - 13); g.lineTo(x + d - 8, y + 13); g.stroke(); }); });
  if (r.pecas) { g.fillStyle = osc(r.piel, 0.55); g.globalAlpha = 0.7; [[-190, 640], [-150, 658], [-112, 640], [190, 640], [150, 658], [112, 640]].forEach(([x, y]) => { g.beginPath(); g.arc(X + x, y, 8, 0, 7); g.fill(); }); g.globalAlpha = 1; }
  [-1, 1].forEach((k) => { g.save(); g.translate(X + k * ex, ey); g.scale(k, 1);
    if (cerrar || o === 2 || (o === 5 && k > 0)) { const d = cerrar && o !== 2; g.strokeStyle = raya; g.lineWidth = 30; g.beginPath(); if (d) { g.moveTo(-118, 20); g.quadraticCurveTo(0, 92, 122, 12); } else { g.moveTo(-118, 54); g.quadraticCurveTo(0, -112, 122, 44); } g.stroke(); g.lineWidth = 18; g.beginPath(); g.moveTo(114, d ? 18 : 34); g.lineTo(158, d ? 26 : 6); g.stroke(); }
    else {
      const [w, h, f] = { 0: [130, 168, 0], 1: [142, 186, 0], 3: [134, 132, 30], 4: [132, 172, 0], 5: [130, 168, 0] }[o] || [130, 168, 0];
      const forma = () => { g.beginPath(); g.moveTo(-w, 10); g.bezierCurveTo(-w * 0.92, -h * 0.96 + f * 2.6, w * 0.62, -h * 1.16 + f, w, -h * 0.12); g.bezierCurveTo(w * 1.04, h * 0.60, w * 0.52, h * 0.95, 0, h * 0.94); g.bezierCurveTo(-w * 0.66, h * 0.92, -w * 1.02, h * 0.5, -w, 10); };
      forma(); g.fillStyle = '#ffffff'; g.fill(); g.save(); g.clip();
      const iw = w * 0.76, ih = h * 0.86, ix = -6, iy = 14, q = g.createLinearGradient(0, iy - ih, 0, iy + ih);
      q.addColorStop(0, osc(r.ojosColor, 0.10)); q.addColorStop(0.42, osc(r.ojosColor, 0.42)); q.addColorStop(0.72, r.ojosColor); q.addColorStop(1, luz(r.ojosColor, 0.22)); g.fillStyle = q; g.beginPath(); g.ellipse(ix, iy, iw, ih, 0, 0, 7); g.fill(); g.lineWidth = 13; g.strokeStyle = osc(r.ojosColor, 0.09); g.stroke();
      g.fillStyle = osc(r.ojosColor, 0.05); g.beginPath(); g.ellipse(ix, iy - 14, iw * 0.46, ih * 0.44, 0, 0, 7); g.fill();
      g.save(); g.beginPath(); g.ellipse(ix, iy, iw - 8, ih - 8, 0, 0, 7); g.clip(); g.fillStyle = luz(r.ojosColor, 0.34); g.globalAlpha = 0.85; g.beginPath(); g.ellipse(ix, iy + ih * 0.98, iw * 0.82, ih * 0.42, 0, 0, 7); g.fill(); g.globalAlpha = 1; g.restore();
      g.fillStyle = 'rgba(40,20,60,.26)'; g.beginPath(); g.moveTo(-w - 20, -h * 1.4); g.lineTo(w + 30, -h * 1.4); g.lineTo(w + 30, -h * 0.40); g.quadraticCurveTo(0, -h * 0.90 + f, -w - 20, -20); g.fill(); g.restore();
      g.fillStyle = '#fff'; g.beginPath(); g.ellipse(k * 34 - 8, -h * 0.34 + f * 0.6, 37, 45, k * 0.25, 0, 7); g.fill(); g.beginPath(); g.ellipse(-k * 40 - 4, h * 0.36, 17, 20, 0, 0, 7); g.fill(); g.beginPath(); g.arc(-k * 12, h * 0.60, 8, 0, 7); g.fill();
      g.fillStyle = raya; g.beginPath(); g.moveTo(-w - 12, 24); g.bezierCurveTo(-w * 0.98, -h * 1.06 + f * 2.6, w * 0.62, -h * 1.32 + f, w + 48, -h * 0.26); g.quadraticCurveTo(w + 24, -h * 0.10, w + 8, 10); g.bezierCurveTo(w * 0.70, -h * 0.98 + f, -w * 0.72, -h * 0.74 + f * 2.2, -w - 12, 24); g.fill();
      if (o === 4) { g.strokeStyle = raya; g.lineWidth = 17; [[1.02, -0.30, 58, -44], [0.80, -0.66, 46, -62], [1.06, -0.02, 56, -6]].forEach(([a, b, c, d]) => { g.beginPath(); g.moveTo(w * a, h * b); g.quadraticCurveTo(w * a + c * 0.7, h * b + d * 0.3, w * a + c, h * b + d); g.stroke(); }); }
      g.strokeStyle = raya; g.globalAlpha = 0.8; g.lineWidth = 11; g.beginPath(); g.moveTo(w * 0.94, h * 0.36); g.quadraticCurveTo(w * 0.62, h * 0.96, -w * 0.10, h * 0.97); g.stroke(); g.globalAlpha = 1;
    }
    g.fillStyle = tinta; const cj = r.cejas, tl = [0, 40, -16, 4][cj], gr = [26, 32, 16, 42][cj]; g.translate(6, 8); g.beginPath(); g.moveTo(-104, -196 + tl); g.quadraticCurveTo(6, -262 + tl * 0.2, 122, -206 - tl * 0.5); g.quadraticCurveTo(10, -262 + gr * 2 + tl * 0.2, -98, -196 + gr + tl); g.quadraticCurveTo(-116, -196 + gr * 0.5 + tl, -104, -196 + tl); g.fill(); g.restore(); });
  // nariz y boca
  g.strokeStyle = osc(r.piel, 0.52); g.globalAlpha = 0.55; g.lineWidth = 9; g.beginPath(); g.moveTo(X - 15, 618); g.quadraticCurveTo(X, 630, X + 15, 618); g.stroke(); g.globalAlpha = 1;
  const y = 716, bl = r.barba ? tinta : null; if (r.barba) { g.fillStyle = tinta; const B = r.barba;
    if (B === 1 || B === 2) { g.beginPath(); g.moveTo(X, y - 48); g.bezierCurveTo(X - 60, y - 74, X - 120, y - 40, X - 138, y - 4); g.bezierCurveTo(X - 90, y - 16, X - 40, y - 12, X, y - 26); g.bezierCurveTo(X + 40, y - 12, X + 90, y - 16, X + 138, y - 4); g.bezierCurveTo(X + 120, y - 40, X + 60, y - 74, X, y - 48); g.fill(); }
    if (B === 2) { g.beginPath(); g.moveTo(X - 44, y + 74); g.quadraticCurveTo(X, y + 56, X + 44, y + 74); g.quadraticCurveTo(X + 30, y + 160, X, y + 168); g.quadraticCurveTo(X - 30, y + 160, X - 44, y + 74); g.fill(); }
    if (B === 3) { g.globalAlpha = 0.92; g.beginPath(); g.moveTo(X - 440, 500); g.bezierCurveTo(X - 400, 640, X - 300, 650, X - 190, 660); g.bezierCurveTo(X - 100, 650, X - 60, 634, X, 650); g.bezierCurveTo(X + 60, 634, X + 100, 650, X + 190, 660); g.bezierCurveTo(X + 300, 650, X + 400, 640, X + 440, 500); g.bezierCurveTo(X + 440, 800, X + 220, 924, X, 924); g.bezierCurveTo(X - 220, 924, X - 440, 800, X - 440, 500); g.fill(); g.globalAlpha = 1; g.fillStyle = r.piel; g.beginPath(); g.ellipse(X, y + 14, 92, 44, 0, 0, 7); g.fill(); } }
  const b = r.boca; g.strokeStyle = '#5a1f1c'; g.lineWidth = 14;
  if (b === 0) { g.beginPath(); g.moveTo(X - 72, y - 6); g.quadraticCurveTo(X, y + 52, X + 72, y - 6); g.stroke(); }
  if (b === 4) { g.beginPath(); g.moveTo(X - 78, y - 10); g.quadraticCurveTo(X, y + 44, X + 78, y - 10); g.stroke(); g.fillStyle = '#ff7d86'; g.lineWidth = 10; g.beginPath(); g.moveTo(X + 6, y + 18); g.bezierCurveTo(X + 4, y + 82, X + 72, y + 74, X + 62, y + 4); g.fill(); g.stroke(); }
  if (b === 1) { g.fillStyle = '#6e1a1e'; g.beginPath(); g.moveTo(X - 88, y - 16); g.quadraticCurveTo(X, y + 8, X + 88, y - 16); g.quadraticCurveTo(X + 74, y + 96, X, y + 98); g.quadraticCurveTo(X - 74, y + 96, X - 88, y - 16); g.fill(); g.save(); g.clip(); g.fillStyle = '#fff'; g.fillRect(X - 100, y - 30, 200, 44); g.fillStyle = '#ff7d86'; g.beginPath(); g.ellipse(X, y + 92, 52, 36, 0, 0, 7); g.fill(); g.restore(); g.lineWidth = 9; g.beginPath(); g.moveTo(X - 90, y - 17); g.quadraticCurveTo(X, y + 8, X + 90, y - 17); g.stroke(); }
  if (b === 2) { g.beginPath(); g.moveTo(X - 44, y + 8); g.quadraticCurveTo(X, y - 4, X + 44, y + 8); g.stroke(); }
  if (b === 3) { g.beginPath(); g.moveTo(X - 56, y + 6); g.quadraticCurveTo(X + 10, y + 32, X + 70, y - 18); g.stroke(); }
  if (b === 5) { g.fillStyle = '#fff'; g.strokeStyle = '#5a1f1c'; g.beginPath(); g.roundRect(X - 74, y - 18, 148, 54, 26); g.fill(); g.lineWidth = 9; g.stroke(); g.beginPath(); g.moveTo(X - 72, y + 9); g.lineTo(X + 72, y + 9); g.stroke(); }
  g.restore();
}
// ---------- Pecho, espalda, manga y gorra: número, nombre y logos de marcas ----------
function estampa(r, mk) {
  return lz(1024, 512, (g) => { const T = (t, x, y, s, m) => { g.font = `900 ${s}px "Arial Black", Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = s * 0.13; g.strokeStyle = r.c3; g.strokeText(t, x, y, m); g.fillText(t, x, y, m); };
    const P = mk[r.lp], E = mk[r.le]; g.fillStyle = r.c2;
    if (r.dibujo === 1) { T(r.numero, 256, P ? 330 : 262, P ? 190 : 240, 330); T(r.numero, 768, E ? 330 : 300, 250, 380); if (!E && r.name !== 'Tú') T(r.name.toUpperCase().slice(0, 10), 768, 106, 66, 330); }
    if (r.dibujo === 4 && !P) [256, 768].forEach((x) => { if (x > 500 && E) return; g.beginPath(); g.moveTo(x + 40, 60); g.lineTo(x - 100, 290); g.lineTo(x - 12, 290); g.lineTo(x - 52, 460); g.lineTo(x + 104, 214); g.lineTo(x + 16, 214); g.closePath(); g.lineWidth = 24; g.lineJoin = 'round'; g.strokeStyle = r.c3; g.stroke(); g.fill(); });
    if (P) pintarMarca(g, P, 256, r.dibujo === 1 ? 140 : 240, 320, 118); if (E) pintarMarca(g, E, 768, r.dibujo === 1 ? 110 : 230, 350, 128); });
}
const chico = (s) => lz(256, 128, (g, w, h) => { if (s) pintarMarca(g, s, w / 2, h / 2, w * 0.96, h * 0.9); });
// Luz de dibujo animado: dos tonos con el borde suave
let RAMPA = null; const rampa = () => { if (RAMPA) return RAMPA; const n = 64, d = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { const x = (i + 0.5) / n, a = Math.min(1, Math.max(0, (x - 0.47) / 0.10)), b = Math.min(1, Math.max(0, (x - 0.72) / 0.28)), v = 0.30 + 0.60 * a * a * (3 - 2 * a) + 0.10 * b; d.set([v * 255, v * 255, v * 255, 255], i * 4); } RAMPA = new THREE.DataTexture(d, n, 1); RAMPA.minFilter = RAMPA.magFilter = THREE.LinearFilter; RAMPA.needsUpdate = true; return RAMPA; };
const COM = `varying vec3 vB; varying vec3 vBN; float cr(float a,float x){ float w=max(fwidth(x),.0008); return smoothstep(a-w,a+w,x); } float bnd(float a,float b,float x){ return cr(a,x)*(1.-cr(b,x)); }`;
function mat(r, tipo, q, mk, linea) {   // linea: contorno oscuro del mismo color (cáscara por detrás)
  const m = linea ? new THREE.MeshBasicMaterial({ color: '#fff', side: THREE.BackSide }) : new THREE.MeshToonMaterial({ color: '#fff', gradientMap: rampa(), vertexColors: true });
  const U = {}, u = (n, v) => { U[n] = { value: v }; }; let col = '', gl = 0, tr = 0;   // gl: brillo de vidrio o plástico
  const P = (c) => { u('u1', C(c[0])); u('u2', C(c[1] || c[0])); u('u3', C(c[2] || c[0])); };
  if (tipo === 'piel') { P([r.piel]); u('uA', r.arriba ? (r.arriba === 'camiseta' ? .245 : r.arriba === 'sin_mangas' ? .150 : .46) : 0); u('uB', r.abajo === 'largo' ? .13 : r.abajo === 'corto' ? .385 : r.abajo === 'falda' ? .47 : 9.); col = 'float ax = abs(p.x); if ((uA > 0. && p.y < .985 && p.y > .60 && ax < uA) || (p.y < .62 && p.y > uB) || (p.y < .195) ) discard; c = u1; c = mix(c, c * vec3(1.06,.80,.74), .55 * bnd(.60,.70,abs(p.x)) * step(.8,p.y));'; }
  if (tipo === 'pelo') { P([r.peloColor, luz(r.peloColor, C(r.peloColor).getHSL({}).l < .5 ? .20 : .10)]); u('uT', r.cabeza === 'gorra' ? 1.398 : r.cabeza === 'gorro' ? 1.352 : 9.); u('uV', r.cabeza === 'banda' && !['afro', 'rizado'].includes(r.pelo) ? 1 : 0);  col = `if (p.y > uT - .08 * smoothstep(.12, -.2, p.z)) discard; if (uV > .5 && p.z > .02 && abs(p.y - (1.420 - .06 * smoothstep(.1, -.25, p.z))) < .030) discard; float an = atan(p.x, p.z + .05); float me = abs(fract(an * 4.6 + .2 * sin(an * 9.)) - .5) * 2.; c = u1; c = mix(c, u1 * .74, .55 * smoothstep(.10, .0, me) * step(p.y, 1.53)); float al = p.y + .034 * me - .020 * smoothstep(.0, 1., p.z * 3.); ${['afro', 'rizado'].includes(r.pelo) ? 'c = mix(c, u2, .55 * smoothstep(.25, .9, vBN.y) * smoothstep(.55, .9, sin(p.x * 60.) * sin(p.z * 60. + 1.) * .5 + .5));' : 'c = mix(c, u2, cr(1.482, al) * (1. - cr(1.530 - .022 * me, al)) * smoothstep(-.2, .15, vBN.y));'} c = mix(c, u2, .20 * smoothstep(1.32, 1.05, p.y));`; }
  if (['camiseta', 'sin_mangas', 'chaqueta', 'sudadera'].includes(tipo)) { P([r.color, r.c2, r.c3]); u('uD', r.dibujo); u('uE', estampa(r, mk)); u('uM', chico(mk[r.lm])); u('uHM', mk[r.lm] ? 1 : 0);  const ch = tipo === 'chaqueta' || tipo === 'sudadera';
    col = `float ax = abs(p.x); if (ax > .115 && ax < ${ch ? '.47' : '.262'} && p.y > .84 && dot(vBN.yz, vec2(p.y - .922, p.z + .048)) < 0.) discard; c = u1; bool br = ax > .172 && p.y > .82; 
      if (!br) { if (uD > 1.5 && uD < 2.5) c = mix(u1, u2, step(.5, fract(p.x * 11. + .25))); if (uD > 2.5 && uD < 3.5) c = mix(u1, u2, bnd(.76, .84, p.y)); if (uD > 4.5) c = mix(u1, u3, smoothstep(.62,.95,p.y)); 
        ${ch ? 'float la = cr(.112 + .05 * sin((p.y - .55) * 7.), ax); c = mix(c, u2, la); c = mix(c, u3, bnd(.0, .010, ax - .112 - .05 * sin((p.y - .55) * 7.)));' : 'c = mix(c, u2, cr(.992, p.y) * step(ax, .098));'}
        vec2 e; if (vBN.z > 0.) e = vec2((p.x + .15) / .30 * .5, (p.y - .60) / .34); else e = vec2(.5 + (.15 - p.x) / .30 * .5, (p.y - .60) / .34); if (e.y > 0. && e.y < 1. && ax < .148 && abs(vBN.z) > .15) { vec4 t = texture2D(uE, e); c = mix(c, t.rgb, t.a); } }
      else { ${ch ? 'c = mix(c, u2, cr(.02, .058 - abs(p.z + .048)) * step(p.y, .0)); c = mix(c, u3, bnd(.232,.246,ax)); c = mix(c, u3, bnd(.262,.276,ax)); c = mix(c, u2, cr(.474, ax));' : 'c = mix(c, u2, cr(.268, ax));'}
        if (uHM > .5 && p.y > .925) { vec2 e = vec2((p.x > 0. ? -(p.z + .048) : (p.z + .048)) / .105 + .5, (${ch ? '.402' : '.258'} - ax) / .058 + .5); if (min(e.x,e.y) > 0. && max(e.x,e.y) < 1.) { vec4 t = texture2D(uM, e); c = mix(c, t.rgb, t.a); } } }
      ${ch ? 'c = mix(c, u3, 1. - cr(.572, p.y)); if (!br) c = mix(c, u3, cr(1.0, p.y) * ' + (tipo === 'chaqueta' ? '1.' : '0.') + '); if (!br && vBN.z > 0.) c = mix(c, vec3(.82), (1. - cr(.0045, ax)) * ' + (tipo === 'chaqueta' ? '1.' : '0.') + ');' : ''}`; }
  if (['corto', 'largo', 'falda'].includes(tipo)) { P([r.p1, r.p2]); col = `float ax = abs(p.x); c = u1; c = mix(c, u2, cr(${tipo === 'falda' ? '9.' : tipo === 'corto' ? '.163' : '.158'}, ax) * step(p.y, .585)); c = mix(c, u2, ${tipo === 'largo' ? '0.' : tipo === 'corto' ? '1. - cr(.350, p.y)' : 'bnd(.392,.408,p.y)'}); c = mix(c, u1 * .8, cr(.588, p.y));`; }
  if (tipo === 'medias') { P([r.medias, r.p2]); col = (r.abajo === 'largo' ? 'if (p.y > .150) discard;' : '') + 'c = mix(u1, u2, bnd(.186,.197,p.y));'; }
  if (tipo === 'tenis') { P([r.t1, r.t2]); gl = .35; col = `c = u1; float z2 = p.z - (abs(p.x) - .121) * .1; c = mix(c, u2, cr(.108, z2) * cr(.042, p.y)); c = mix(c, u2, 1. - cr(-.108, z2)); c = mix(c, u2, bnd(-.030, .004, z2 - (p.y - .07) * .55) * step(p.y, .105) * step(.045, p.y)); c = mix(vec3(.96), c, cr(.040, p.y)); c = mix(u2, c, cr(.012, p.y));`; }
  if (tipo === 'gorra' || tipo === 'gorro' || tipo === 'banda') { P([r.cabezaColor, '#ffffff']); u('uM', chico(mk[r.lg])); u('uHM', mk[r.lg] ? 1 : 0); col = `c = u1; ${tipo === 'gorro' ? 'c = mix(c, u2, cr(1.612, p.y)); float bo = 1.41 - .10 * smoothstep(.05,-.2,p.z); c = mix(c, u2, bnd(bo - .042, bo + .040, p.y));' : ''} ${tipo === 'gorra' ? 'c = mix(c, u1 * .72, 1. - smoothstep(.0, .006, abs(abs(atan(p.x, p.z + .045)) - .785) - .004));' : ''} if (uHM > .5 && p.z > .1 && vBN.z > .25) { vec2 e = vec2(p.x / .20 + .5, (p.y - ${tipo === 'gorra' ? '1.490' : tipo === 'banda' ? '1.411' : '1.416'}) / ${tipo === 'gorra' ? '.10' : '.055'} + .5); if (min(e.x,e.y) > 0. && max(e.x,e.y) < 1.) { vec4 t = texture2D(uM, e); c = mix(c, t.rgb, t.a); } }`; }
  if (tipo === 'audifonos') { P([r.cabezaColor, '#1b1d22']); gl = .6; col = 'c = mix(u2, u1, cr(.300, abs(p.x)) + cr(1.45, p.y));'; }
  if (tipo === 'corona') { P(['#ffc63a']); gl = 1.; col = 'c = mix(vec3(.85,.42,.05), vec3(1.,.80,.22), smoothstep(-.6,.5, vBN.x + vBN.y));'; }
  if (tipo === 'gafas') { P([r.gafasColor]); gl = .5; col = 'c = u1;'; } if (tipo === 'visor') { P([r.gafasColor]); gl = 1.; col = 'c = mix(u1, vec3(1.,.45,.2), smoothstep(-.2,.25,p.x + p.y - 1.26) * .7);'; }
  if (tipo === 'lentes') { P([r.gafas === 'sol' ? r.gafasColor : '#ffffff']); gl = 1.; m.transparent = true; m.opacity = r.gafas === 'sol' ? 0.96 : 0.14; col = 'c = mix(u1, u1 + .22, step(.02, fract((p.x + p.y) * 7.)) * step(fract((p.x + p.y) * 7.), .28));'; }
  if (tipo === 'guantes') { P([r.manosColor, '#ffffff']); gl = .8; col = 'float ax = abs(p.x); c = mix(u2, u1, cr(.562, ax)); c = mix(c, u1, bnd(.508,.522,ax)); c = mix(c, u1 * 1.35 + .06, .35 * bnd(-.004,.012, sin(ax * 90. + p.z * 24.) * .012) * cr(.60, ax));'; }
  if (tipo === 'munequeras') { P([r.manosColor, '#ffffff']); col = 'c = mix(u1, u2, bnd(.494,.506,abs(p.x)));'; }
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, U); const dec = Object.keys(U).map((n) => `uniform ${U[n].value.isColor ? 'vec3' : U[n].value.isTexture ? 'sampler2D' : 'float'} ${n};`).join('');
    s.vertexShader = 'varying vec3 vB; varying vec3 vBN;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vB = position; vBN = normal;');
    if (linea) s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed += normal * .0046;');
    s.fragmentShader = COM + dec + '\n' + s.fragmentShader.replace('#include <color_fragment>', `{ vec3 p = vB, c = vec3(1.); ${col} ${linea ? 'c = c * vec3(.30,.22,.26) + vec3(.012,.004,.012);' : `float ao = smoothstep(.10, .62, vColor.r); ${tipo === 'piel' ? 'c *= mix(vec3(.80,.52,.50), vec3(1.), ao);' : 'c *= mix(vec3(.62,.55,.68), vec3(1.), ao);'}`} diffuseColor.rgb = c; }`);
    if (!linea) s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `{ vec3 vn = normalize(vNormal), vd = normalize(vViewPosition); float fr = 1. - clamp(dot(vd, vn), 0., 1.); outgoingLight += diffuseColor.rgb * smoothstep(.62, .78, fr) * smoothstep(-.1, .5, vn.y) * .30; ${gl ? `outgoingLight += vec3(smoothstep(.955, .975, dot(vn, normalize(vec3(-.35,.62,.70))))) * ${gl.toFixed(2)} * .8;` : ''} }\n#include <opaque_fragment>`); };
  m.customProgramCacheKey = () => 'ch5' + tipo + r.abajo + (linea ? 'L' : '') + r.arriba + (tipo === 'pelo' && ['afro', 'rizado'].includes(r.pelo) ? 'r' : ''); return m;
}
const DIR = new URL('./cuerpos/chibi/', import.meta.url).href, dir = (l) => DIR + (l ? 'l_' : '');
export function precargar(lite) { return Promise.all(['ropa', 'pelo', 'acc'].map((n) => glb(dir(lite) + n + '.glb'))).catch(() => null); }
export async function buildChibi(rec, opts = {}) {
  const r = fix(rec), lite = !!opts.lite, usaMarca = r.lp || r.le || r.lm || r.lg;
  const [av, ropa, pelo, acc, ml] = await Promise.all([loadCuerpo(dir(lite) + 'base.glb', { lite, recipe: r }), glb(dir(lite) + 'ropa.glb'), glb(dir(lite) + 'pelo.glb'), glb(dir(lite) + 'acc.glb'), usaMarca ? marcas() : []]);
  const mk = {}; ml.forEach((s) => { mk[s.name] = s; });
  let sk = null, cm = null; const base = [], tex = [], CW = lite ? 512 : 1024;
  const pinta = (cerrar) => { const c = document.createElement('canvas'); c.width = CW; c.height = Math.round(CW * 0.9023); pintarCara(c.getContext('2d'), r, cerrar, c.width, c.height); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = lite ? 2 : 8; tex.push(t); return t; };
  av.scene.traverse((o) => { if (o.isSkinnedMesh) base.push(o); }); sk = base[0];
  const forro = (o, tipo) => { if (lite) return; const l = new THREE.SkinnedMesh(o.geometry, mat(r, tipo, 1, mk, true)); l.bind(o.skeleton, o.bindMatrix); l.frustumCulled = false; l.name = 'linea'; o.parent.add(l); };
  base.forEach((o) => { o.frustumCulled = false;
    if (o.name === 'cara') { const p = o.geometry.attributes.position, uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv[i * 2] = (p.getX(i) + 0.205) / 0.41; uv[i * 2 + 1] = (p.getY(i) - 1.055) / 0.37; } o.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); cm = o.material = new THREE.MeshToonMaterial({ map: pinta(false), gradientMap: rampa(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }); o.castShadow = false; o.renderOrder = 2; }
    else { o.material = mat(r, 'piel', 1, mk); o.castShadow = !lite; o.receiveShadow = !lite; forro(o, 'piel'); } });
  const poner = (g, n, t) => { let src = null; g.scene.traverse((o) => { if (o.isSkinnedMesh && o.name === n) src = o; }); if (!src) return; const m = new THREE.SkinnedMesh(src.geometry, mat(r, t || n, 1, mk)); const ord = src.skeleton.bones.map((b) => sk.skeleton.bones.find((x) => x.name === b.name)); m.bind(new THREE.Skeleton(ord, src.skeleton.boneInverses), src.bindMatrix); m.frustumCulled = false; m.castShadow = !lite && n !== 'lentes'; m.receiveShadow = !lite; m.name = 'p_' + n; sk.parent.add(m); if (n !== 'lentes') forro(m, t || n); };
  const tapa = ['gorra', 'gorro'].includes(r.cabeza); if (r.pelo) poner(pelo, tapa && !['bob', 'largo', 'trenzas'].includes(r.pelo) ? 'bajo' : r.pelo, 'pelo');
  if (r.arriba) poner(ropa, r.arriba); if (r.abajo) poner(ropa, r.abajo); poner(ropa, 'medias'); poner(ropa, 'tenis'); if (r.cabeza) poner(acc, r.cabeza); if (r.gafas === 'sol' || r.gafas === 'lectura') { poner(acc, 'gafas'); poner(acc, 'lentes'); } if (r.gafas === 'visor') poner(acc, 'visor'); if (r.manos) poner(acc, r.manos);
  // proporciones chibi: cabeza, manos y pies grandes
  const hueso = (n, k) => { if (av.bones[n]) av.bones[n].scale.setScalar(k); }; hueso('head', opts.tamCabeza || 1.24); ['left', 'right'].forEach((l) => { hueso(l + 'Hand', r.manos === 'guantes' ? 1.12 : 1.22); hueso(l + 'Foot', 1.08); });
  if (opts.escala) av.scene.scale.setScalar(opts.escala);
  // Brazos de dibujo animado: al subirlos se estiran un poco y rodean la cabeza (que es grande) en vez de meterse en el pelo
  const BR = ['left', 'right'].map((l) => { const u = av.bones[l + 'UpperArm'], c = av.bones[l + 'LowerArm'], h = av.bones[l + 'Hand']; return u && c && h ? { u, c, h, pc: c.position.clone(), ph: h.position.clone(), s: l === 'left' ? 1 : -1 } : null; }).filter(Boolean);
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qc = new THREE.Quaternion(), eje = new THREE.Vector3(), W0 = new THREE.Matrix4();
  const brazos = () => {
    if (opts.sinBrazos) return; BR.forEach((b) => { b.c.position.copy(b.pc); b.h.position.copy(b.ph); }); av.scene.updateMatrixWorld(true); W0.copy(av.scene.matrixWorld).invert(); const cab = av.bones.head; if (!cab) return; cab.getWorldPosition(v3).applyMatrix4(W0);
    BR.forEach((b) => { b.u.getWorldPosition(v1).applyMatrix4(W0); b.h.getWorldPosition(v2).applyMatrix4(W0); const sube = Math.min(1, Math.max(0, (v2.y - v1.y) / 0.30)); if (sube <= 0) return;
      const k = 1 + 0.42 * sube; b.c.position.copy(b.pc).multiplyScalar(k); b.h.position.copy(b.ph).multiplyScalar(k);
      const L = v2.distanceTo(v1) * k, dx = (v2.x - v1.x) * k + v1.x - v3.x, dz = v2.z - v3.z, falta = 0.47 * sube * Math.max(0, 1 - Math.max(0, Math.abs(dz) - 0.16) / 0.26) - dx * b.s; if (falta <= 0 || L < 0.1) return;
      // gira todo el brazo hacia afuera alrededor del eje que mira al frente del avatar
      av.scene.getWorldQuaternion(qa); eje.set(0, 0, 1).applyQuaternion(qa); qb.setFromAxisAngle(eje, -b.s * Math.min(1.1, falta / L)); b.u.parent.getWorldQuaternion(qc); b.u.quaternion.premultiply(qc.clone().invert().multiply(qb).multiply(qc)); });
  };
  // parpadeo
  const abierta = cm.map; let cerrada = null, sig = 1.5 + Math.random() * 3, antes = 0; const upd = av.update;
  av.update = (dt) => { upd(dt); brazos(); const t = performance.now() / 1000, d = Math.min(0.1, t - (antes || t)); antes = t; sig -= d; const c = sig < 0; if (sig < -0.13) sig = 2.2 + Math.random() * 3.6; if (c && !cerrada) cerrada = pinta(true); const w = c ? cerrada : abierta; if (cm.map !== w) cm.map = w; };
  if (!opts.sinVida) conVida(av);
  av.setColor = () => {}; const quita = av.dispose; av.dispose = () => { tex.forEach((t) => t.dispose()); av.scene.traverse((o) => { if (o.material) { if (o.material.dispose) o.material.dispose(); } }); base.forEach((o) => o.geometry.dispose()); };
  return av;
}
