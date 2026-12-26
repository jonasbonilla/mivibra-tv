// MiVibra Movimiento — avatar chibi estilo anime, armado por piezas (base, ropa, pelo, accesorios) y pintado con la receta del jugador.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadCuerpo } from '/movimiento/cuerpo.js';
export const DEF = { piel: '#e9b089', ojos: 0, ojosColor: '#7a4a24', cejas: 0, boca: 0, barba: 0, pecas: 0, rubor: 1, pelo: 'corto', peloColor: '#3b2216', peloLuz: '#8a5230', arriba: 'camiseta', c1: '#ff6a3d', c2: '#ffffff', c3: '#1c2433', dibujo: 1, numero: '10', nombre: 'TÚ',
  abajo: 'corto', p1: '#1c2433', p2: '#ff6a3d', medias: '#ffffff', t1: '#ffffff', t2: '#ff6a3d', cabeza: '', cabezaColor: '#ff6a3d', gafas: '', gafasColor: '#1b1d22', manos: '', manosColor: '#ff3d4f', logoPecho: null, logoEspalda: null, logoManga: null, logoGorra: null };
const C = (h) => new THREE.Color(h), G = {};
const glb = (u) => G[u] || (G[u] = new GLTFLoader().loadAsync(u));
const lz = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
const osc = (h, k) => '#' + C(h).multiplyScalar(k).getHexString();

// ---------- Cara anime ----------
export function pintarCara(g, r, W = 1024, H = 924) {
  g.clearRect(0, 0, W, H); g.save(); g.scale(W / 1024, W / 1024); g.lineCap = g.lineJoin = 'round'; const tinta = osc(r.peloColor, 0.42), X = 512;
  const o = r.ojos, ex = 268, ey = 428;
  if (r.rubor) [[X - 330, 640], [X + 330, 640]].forEach(([x, y]) => { const q = g.createRadialGradient(x, y, 4, x, y, 96); q.addColorStop(0, 'rgba(255,88,80,.38)'); q.addColorStop(1, 'rgba(255,88,80,0)'); g.fillStyle = q; g.fillRect(x - 100, y - 100, 200, 200); });
  if (r.pecas) { g.fillStyle = 'rgba(150,80,40,.45)'; [[-300, 600], [-262, 622], [-338, 628], [-292, 650], [300, 600], [262, 622], [338, 628], [292, 650]].forEach(([x, y]) => { g.beginPath(); g.arc(X + x, y, 8, 0, 7); g.fill(); }); }
  [-1, 1].forEach((k) => { g.save(); g.translate(X + k * ex, ey); g.scale(k, 1);
    const cerr = o === 2 || (o === 5 && k > 0);
    if (cerr) { g.strokeStyle = tinta; g.lineWidth = 26; g.beginPath(); g.moveTo(-98, 40); g.quadraticCurveTo(0, -86, 104, 30); g.stroke(); g.lineWidth = 16; g.beginPath(); g.moveTo(96, 24); g.lineTo(138, 2); g.stroke(); }
    else {
      const f = { 0: [104, 128, 0], 1: [116, 146, 0], 3: [108, 92, 20], 4: [108, 134, 0], 5: [104, 128, 0] }[o], w = f[0], h = f[1];
      const forma = () => { g.beginPath(); g.moveTo(-w, 18); g.bezierCurveTo(-w * 0.86, -h * 0.94 + f[2] * 2.6, w * 0.48, -h * 1.14 + f[2], w, -h * 0.08); g.bezierCurveTo(w * 1.02, h * 0.62, w * 0.4, h * 0.94, 0, h * 0.92); g.bezierCurveTo(-w * 0.6, h * 0.9, -w * 0.96, h * 0.5, -w, 18); };
      forma(); g.fillStyle = '#fdfdff'; g.fill(); g.save(); g.clip();
      const iw = w * 0.67, ih = h * 0.80, ix = -4, iy = 12, q = g.createLinearGradient(0, iy - ih, 0, iy + ih), c = C(r.ojosColor); q.addColorStop(0, osc(r.ojosColor, 0.16)); q.addColorStop(0.45, osc(r.ojosColor, 0.75)); q.addColorStop(1, '#' + c.clone().lerp(C('#ffffff'), 0.16).offsetHSL(0, .18, .04).getHexString());
      g.fillStyle = q; g.beginPath(); g.ellipse(ix, iy, iw, ih, 0, 0, 7); g.fill(); g.lineWidth = 9; g.strokeStyle = osc(r.ojosColor, 0.12); g.stroke();
      g.fillStyle = osc(r.ojosColor, 0.06); g.beginPath(); g.ellipse(ix, iy - 4, iw * 0.44, ih * 0.46, 0, 0, 7); g.fill();
      g.globalAlpha = 0.32; g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(ix, iy + ih * 0.66, iw * 0.44, ih * 0.15, 0, 0, 7); g.fill(); g.globalAlpha = 1;
      g.fillStyle = 'rgba(20,14,30,.30)'; g.beginPath(); g.moveTo(-w - 10, -h * 1.3); g.lineTo(w + 20, -h * 1.3); g.lineTo(w + 20, -h * 0.34); g.quadraticCurveTo(0, -h * 0.82 + f[2], -w - 10, -8); g.fill();
      g.restore(); const dr = k; g.fillStyle = '#fff'; g.beginPath(); g.ellipse(dr * 26 - 4, -h * 0.30, 25, 31, 0, 0, 7); g.fill(); g.beginPath(); g.arc(-dr * 26, h * 0.40, 12, 0, 7); g.fill();
      // pestaña de arriba: gruesa, con la punta hacia afuera
      g.fillStyle = tinta; g.beginPath(); g.moveTo(-w - 8, 26); g.bezierCurveTo(-w * 0.9, -h * 1.02 + f[2] * 2.6, w * 0.5, -h * 1.26 + f[2], w + 40, -h * 0.16); g.lineTo(w + 6, 14); g.bezierCurveTo(w * 0.62, -h * 0.94 + f[2], -w * 0.66, -h * 0.72 + f[2] * 2.2, -w - 8, 26); g.fill();
      if (o === 4) { g.strokeStyle = tinta; g.lineWidth = 12; [[0.9, -0.30, 48, -40], [1.0, -0.06, 54, -16], [0.72, -0.62, 34, -52]].forEach(([a, b, c1, d1]) => { g.beginPath(); g.moveTo(w * a, h * b); g.lineTo(w * a + c1, h * b + d1); g.stroke(); }); }
      g.strokeStyle = tinta; g.globalAlpha = 0.75; g.lineWidth = 9; g.beginPath(); g.moveTo(w * 0.86, h * 0.44); g.quadraticCurveTo(w * 0.5, h * 0.98, -w * 0.18, h * 0.97); g.stroke(); g.globalAlpha = 0.5; g.lineWidth = 6; g.beginPath(); g.moveTo(-w * 0.55, -h * 1.02 + f[2] * 2); g.quadraticCurveTo(w * 0.2, -h * 1.36 + f[2], w * 0.86, -h * 0.76); g.stroke(); g.globalAlpha = 1;
    }
    // cejas
    g.fillStyle = tinta; const cj = r.cejas, tl = [0, 34, -24, 0][cj], gr = [17, 22, 13, 30][cj]; g.beginPath(); g.moveTo(-92, -190 + tl); g.quadraticCurveTo(10, -246 + tl * 0.2, 108, -196 - tl * 0.5); g.quadraticCurveTo(14, -246 + gr * 2 + tl * 0.2, -88, -190 + gr + tl); g.fill(); g.restore(); });
  // nariz y boca
  g.strokeStyle = osc(r.piel, 0.52); g.globalAlpha = 0.55; g.lineWidth = 7; g.beginPath(); g.moveTo(X - 14, 597); g.quadraticCurveTo(X, 606, X + 14, 597); g.stroke(); g.globalAlpha = 1;
  const y = 700, bl = r.barba ? tinta : null; if (r.barba) { g.fillStyle = tinta; const B = r.barba;
    if (B === 1 || B === 2) { g.beginPath(); g.moveTo(X, y - 48); g.bezierCurveTo(X - 60, y - 74, X - 120, y - 40, X - 138, y - 4); g.bezierCurveTo(X - 90, y - 16, X - 40, y - 12, X, y - 26); g.bezierCurveTo(X + 40, y - 12, X + 90, y - 16, X + 138, y - 4); g.bezierCurveTo(X + 120, y - 40, X + 60, y - 74, X, y - 48); g.fill(); }
    if (B === 2) { g.beginPath(); g.moveTo(X - 44, y + 74); g.quadraticCurveTo(X, y + 56, X + 44, y + 74); g.quadraticCurveTo(X + 30, y + 160, X, y + 168); g.quadraticCurveTo(X - 30, y + 160, X - 44, y + 74); g.fill(); }
    if (B === 3) { g.globalAlpha = 0.92; g.beginPath(); g.moveTo(X - 440, 500); g.bezierCurveTo(X - 400, 640, X - 300, 650, X - 190, 660); g.bezierCurveTo(X - 100, 650, X - 60, 634, X, 650); g.bezierCurveTo(X + 60, 634, X + 100, 650, X + 190, 660); g.bezierCurveTo(X + 300, 650, X + 400, 640, X + 440, 500); g.bezierCurveTo(X + 440, 800, X + 220, 924, X, 924); g.bezierCurveTo(X - 220, 924, X - 440, 800, X - 440, 500); g.fill(); g.globalAlpha = 1; g.fillStyle = r.piel; g.beginPath(); g.ellipse(X, y + 14, 92, 44, 0, 0, 7); g.fill(); } }
  const b = r.boca; g.strokeStyle = '#5a1f1c'; g.lineWidth = 12;
  if (b === 0) { g.beginPath(); g.moveTo(X - 72, y - 6); g.quadraticCurveTo(X, y + 52, X + 72, y - 6); g.stroke(); }
  if (b === 1 || b === 4) { g.fillStyle = '#6e1a1e'; g.beginPath(); g.moveTo(X - 88, y - 16); g.quadraticCurveTo(X, y + 8, X + 88, y - 16); g.quadraticCurveTo(X + 74, y + 96, X, y + 98); g.quadraticCurveTo(X - 74, y + 96, X - 88, y - 16); g.fill(); g.save(); g.clip(); g.fillStyle = '#fff'; g.fillRect(X - 100, y - 30, 200, 44); g.fillStyle = '#ff7d86'; g.beginPath(); g.ellipse(X, y + 92, 52, 36, 0, 0, 7); g.fill(); g.restore(); g.lineWidth = 9; g.beginPath(); g.moveTo(X - 90, y - 17); g.quadraticCurveTo(X, y + 8, X + 90, y - 17); g.stroke(); }
  if (b === 2) { g.beginPath(); g.moveTo(X - 44, y + 8); g.quadraticCurveTo(X, y - 4, X + 44, y + 8); g.stroke(); }
  if (b === 3) { g.beginPath(); g.moveTo(X - 56, y + 6); g.quadraticCurveTo(X + 10, y + 32, X + 70, y - 18); g.stroke(); }
  if (b === 5) { g.fillStyle = '#fff'; g.strokeStyle = '#5a1f1c'; g.beginPath(); g.roundRect(X - 74, y - 18, 148, 54, 26); g.fill(); g.lineWidth = 9; g.stroke(); g.beginPath(); g.moveTo(X - 72, y + 9); g.lineTo(X + 72, y + 9); g.stroke(); }
  g.restore();
}
// ---------- Pecho, espalda, manga y gorra: número, nombre y logos de marcas ----------
function estampa(r) {
  return lz(1024, 512, (g) => { const T = (t, x, y, s, m) => { g.font = `900 ${s}px "Arial Black", Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x, y, m); };
    const logo = (l, x, y, w, h) => { if (!l) return; if (l.img) { g.drawImage(l.img, x - w / 2, y - h / 2, w, h); return; } if (l.f) { l.f(g, x, y, w, h); } };
    g.fillStyle = r.c2; if (r.dibujo === 1) { T(r.numero, 256, r.logoPecho ? 300 : 250, r.logoPecho ? 190 : 230, 330); T(r.numero, 768, 290, 270, 380); T(r.nombre.toUpperCase().slice(0, 10), 768, 90, 64, 360); }
    if (r.dibujo === 4) [256, 768].forEach((x) => { g.beginPath(); g.moveTo(x + 40, 60); g.lineTo(x - 100, 290); g.lineTo(x - 12, 290); g.lineTo(x - 52, 460); g.lineTo(x + 104, 214); g.lineTo(x + 16, 214); g.closePath(); g.fill(); });
    logo(r.logoPecho, 256, r.dibujo === 1 ? 128 : 230, 300, 100); if (r.logoEspalda) { if (r.dibujo === 1) { g.clearRect(560, 40, 420, 100); } logo(r.logoEspalda, 768, r.dibujo === 1 ? 92 : 220, 360, 120); } });
}
const chico = (l) => lz(256, 128, (g, w, h) => { if (l) (l.img ? g.drawImage(l.img, 0, 0, w, h) : l.f(g, w / 2, h / 2, w * 0.96, h * 0.9)); });
const COM = `varying vec3 vB; varying vec3 vBN; float cr(float a,float x){ float w=max(fwidth(x),.0008); return smoothstep(a-w,a+w,x); } float bnd(float a,float b,float x){ return cr(a,x)*(1.-cr(b,x)); }`;
function mat(r, tipo, q) {
  const std = q > 0, m = std ? new THREE.MeshStandardMaterial({ color: '#fff', roughness: 0.8, vertexColors: true, envMapIntensity: 0.8 }) : new THREE.MeshLambertMaterial({ color: '#fff', vertexColors: true });
  const U = {}, u = (n, v) => { U[n] = { value: v }; }; let col = '', bump = 0, rim = 0.0;
  const P = (c) => { u('u1', C(c[0])); u('u2', C(c[1] || c[0])); u('u3', C(c[2] || c[0])); };
  if (tipo === 'piel') { P([r.piel, osc(r.piel, 0.9)]); m.roughness = 0.52; rim = 0.22; u('uA', r.arriba ? (r.arriba === 'camiseta' ? .245 : r.arriba === 'sin_mangas' ? .150 : .46) : 0); u('uB', r.abajo === 'largo' ? .13 : r.abajo === 'corto' ? .385 : r.abajo === 'falda' ? .47 : 9.); col = 'float ax = abs(p.x); if ((uA > 0. && p.y < .985 && p.y > .60 && ax < uA) || (p.y < .62 && p.y > uB) || (p.y < .195) ) discard; c = u1; c = mix(c, c * vec3(1.06,.80,.74), .55 * bnd(.60,.70,abs(p.x)) * step(.8,p.y));'; }
  if (tipo === 'pelo') { P([r.peloColor, r.peloLuz]); u('uT', r.cabeza === 'gorra' ? 1.398 : r.cabeza === 'gorro' ? 1.352 : 9.); u('uV', r.cabeza === 'banda' && !['afro', 'rizado'].includes(r.pelo) ? 1 : 0); m.roughness = ['afro','rizado','trenzas'].includes(r.pelo) ? 0.82 : 0.42; rim = 0.2; col = `if (p.y > uT - .08 * smoothstep(.12, -.2, p.z)) discard; if (uV > .5 && p.z > .02 && abs(p.y - (1.420 - .06 * smoothstep(.1, -.25, p.z))) < .030) discard; float an = atan(p.x, p.z + .05); float mech = sin(an * 58. + p.y * 9.) * .5 + .5; float al = p.y + .018 * sin(an * 21.); c = mix(u1 * .82, u1 * 1.12, mech * .55); c = mix(c, u2, .85 * smoothstep(.06, .0, abs(al - 1.505)) * (.45 + .55 * mech)); c = mix(c, u2, .22 * smoothstep(1.3, 1.02, p.y));`; }
  if (['camiseta', 'sin_mangas', 'chaqueta', 'sudadera'].includes(tipo)) { P([r.c1, r.c2, r.c3]); u('uD', r.dibujo); u('uE', estampa(r)); u('uM', chico(r.logoManga)); u('uHM', r.logoManga ? 1 : 0); m.roughness = tipo === 'chaqueta' ? 0.55 : 0.86; bump = tipo === 'chaqueta' ? 0.05 : 0.11; const ch = tipo === 'chaqueta' || tipo === 'sudadera';
    col = `float ax = abs(p.x); if (ax > .115 && ax < ${ch ? '.47' : '.262'} && p.y > .84 && dot(vBN.yz, vec2(p.y - .922, p.z + .048)) < 0.) discard; c = u1; bool br = ax > .172 && p.y > .82; 
      if (!br) { if (uD > 1.5 && uD < 2.5) c = mix(u1, u2, step(.5, fract(p.x * 11. + .25))); if (uD > 2.5 && uD < 3.5) c = mix(u1, u2, bnd(.76, .84, p.y)); if (uD > 4.5) c = mix(u1, u3, smoothstep(.62,.95,p.y)); 
        ${ch ? 'float la = cr(.112 + .05 * sin((p.y - .55) * 7.), ax); c = mix(c, u2, la); c = mix(c, u3, bnd(.0, .010, ax - .112 - .05 * sin((p.y - .55) * 7.)));' : 'c = mix(c, u2, cr(.992, p.y) * step(ax, .098));'}
        vec2 e; if (vBN.z > 0.) e = vec2((p.x + .15) / .30 * .5, (p.y - .60) / .34); else e = vec2(.5 + (.15 - p.x) / .30 * .5, (p.y - .60) / .34); if (e.y > 0. && e.y < 1. && ax < .148 && abs(vBN.z) > .15) { vec4 t = texture2D(uE, e); c = mix(c, t.rgb, t.a); } }
      else { ${ch ? 'c = mix(c, u2, cr(.02, .058 - abs(p.z + .048)) * step(p.y, .0)); c = mix(c, u3, bnd(.232,.246,ax)); c = mix(c, u3, bnd(.262,.276,ax)); c = mix(c, u2, cr(.474, ax));' : 'c = mix(c, u2, cr(.268, ax));'}
        if (uHM > .5 && p.y > .925) { vec2 e = vec2((p.x > 0. ? -(p.z + .048) : (p.z + .048)) / .105 + .5, (${ch ? '.402' : '.258'} - ax) / .058 + .5); if (min(e.x,e.y) > 0. && max(e.x,e.y) < 1.) { vec4 t = texture2D(uM, e); c = mix(c, t.rgb, t.a); } } }
      ${ch ? 'c = mix(c, u3, 1. - cr(.572, p.y)); if (!br) c = mix(c, u3, cr(1.0, p.y) * ' + (tipo === 'chaqueta' ? '1.' : '0.') + '); if (!br && vBN.z > 0.) c = mix(c, vec3(.82), (1. - cr(.0045, ax)) * ' + (tipo === 'chaqueta' ? '1.' : '0.') + ');' : ''}`; }
  if (['corto', 'largo', 'falda'].includes(tipo)) { P([r.p1, r.p2]); bump = 0.09; col = `float ax = abs(p.x); c = u1; c = mix(c, u2, cr(${tipo === 'falda' ? '9.' : tipo === 'corto' ? '.163' : '.158'}, ax) * step(p.y, .585)); c = mix(c, u2, ${tipo === 'largo' ? '0.' : tipo === 'corto' ? '1. - cr(.350, p.y)' : 'bnd(.392,.408,p.y)'}); c = mix(c, u1 * .8, cr(.588, p.y));`; }
  if (tipo === 'medias') { P([r.medias, r.p2]); bump = 0.12; col = 'c = mix(u1, u2, bnd(.186,.197,p.y));'; }
  if (tipo === 'tenis') { P([r.t1, r.t2]); m.roughness = 0.5; col = `c = u1; float z2 = p.z - (abs(p.x) - .121) * .1; c = mix(c, u2, cr(.108, z2) * cr(.042, p.y)); c = mix(c, u2, 1. - cr(-.108, z2)); c = mix(c, u2, bnd(-.030, .004, z2 - (p.y - .07) * .55) * step(p.y, .105) * step(.045, p.y)); c = mix(vec3(.96), c, cr(.040, p.y)); c = mix(u2, c, cr(.012, p.y));`; }
  if (tipo === 'gorra' || tipo === 'gorro' || tipo === 'banda') { P([r.cabezaColor, '#ffffff']); u('uM', chico(r.logoGorra)); u('uHM', r.logoGorra ? 1 : 0); bump = 0.1; col = `c = u1; ${tipo === 'gorro' ? 'c = mix(c, u2, cr(1.612, p.y)); float bo = 1.41 - .10 * smoothstep(.05,-.2,p.z); c = mix(c, u2, bnd(bo - .042, bo + .040, p.y));' : ''} ${tipo === 'gorra' ? 'c = mix(c, u1 * .72, 1. - smoothstep(.0, .006, abs(abs(atan(p.x, p.z + .045)) - .785) - .004));' : ''} if (uHM > .5 && p.z > .1 && vBN.z > .25) { vec2 e = vec2(p.x / .20 + .5, (p.y - ${tipo === 'gorra' ? '1.490' : tipo === 'banda' ? '1.411' : '1.416'}) / ${tipo === 'gorra' ? '.10' : '.055'} + .5); if (min(e.x,e.y) > 0. && max(e.x,e.y) < 1.) { vec4 t = texture2D(uM, e); c = mix(c, t.rgb, t.a); } }`; }
  if (tipo === 'audifonos') { P([r.cabezaColor, '#1b1d22']); m.roughness = 0.35; col = 'c = mix(u2, u1, cr(.300, abs(p.x)) + cr(1.45, p.y));'; }
  if (tipo === 'corona') { P(['#ffc63a']); m.roughness = 0.22; m.metalness = 0.85; col = 'c = u1;'; }
  if (tipo === 'gafas') { P([r.gafasColor]); m.roughness = 0.3; col = 'c = u1;'; } if (tipo === 'visor') { P([r.gafasColor]); m.roughness = 0.08; m.metalness = 0.4; col = 'c = mix(u1, vec3(1.,.45,.2), smoothstep(-.2,.25,p.x + p.y - 1.26) * .7);'; }
  if (tipo === 'lentes') { P([r.gafas === 'sol' ? r.gafasColor : '#ffffff']); m.roughness = 0.05; m.transparent = true; m.opacity = r.gafas === 'sol' ? 0.94 : 0.10; m.envMapIntensity = 1.6; col = 'c = u1;'; }
  if (tipo === 'guantes') { P([r.manosColor, '#ffffff']); m.roughness = 0.28; col = 'float ax = abs(p.x); c = mix(u2, u1, cr(.562, ax)); c = mix(c, u1, bnd(.508,.522,ax)); c = mix(c, u1 * 1.35 + .06, .35 * bnd(-.004,.012, sin(ax * 90. + p.z * 24.) * .012) * cr(.60, ax));'; }
  if (tipo === 'munequeras') { P([r.manosColor, '#ffffff']); bump = 0.16; col = 'c = mix(u1, u2, bnd(.494,.506,abs(p.x)));'; }
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, U); const dec = Object.keys(U).map((n) => `uniform ${U[n].value.isColor ? 'vec3' : U[n].value.isTexture ? 'sampler2D' : 'float'} ${n};`).join('');
    s.vertexShader = 'varying vec3 vB; varying vec3 vBN;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vB = position; vBN = normal;');
    s.fragmentShader = COM + dec + '\n' + s.fragmentShader.replace('#include <color_fragment>', `{ vec3 p = vB, c = vec3(1.); ${col} float ao = vColor.r; ${tipo === 'piel' ? 'c *= mix(vec3(.62,.36,.32), vec3(1.), smoothstep(.0,.85,ao));' : 'c *= mix(.34, 1., smoothstep(.0,.9,ao));'} diffuseColor.rgb = c; }`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + (bump && std ? `{ float fd = clamp(1. - fwidth(vB.y) * 260., 0., 1.); normal = normalize(normal + ${bump.toFixed(3)} * fd * vec3(sin((vB.x + vB.z) * 1050.), sin(vB.y * 1050.), 0.)); }` : ''))
      .replace('#include <opaque_fragment>', `{ float fr = pow(1. - clamp(dot(normalize(vViewPosition), normalize(vNormal)), 0., 1.), 3.); outgoingLight += diffuseColor.rgb * fr * ${(0.18 + rim).toFixed(2)}; }\n#include <opaque_fragment>`); };
  m.customProgramCacheKey = () => 'ch3' + tipo + q; return m;
}
export async function construir(rec, q = 2) {
  const r = Object.assign({}, DEF, rec), B = new URL('./piezas/', import.meta.url).href, av = await loadCuerpo(B + 'base.glb', { recipe: r });
  const [ropa, pelo, acc] = await Promise.all(['ropa', 'pelo', 'acc'].map((n) => glb(B + n + '.glb')));
  let sk = null; const want = [];
  av.scene.traverse((o) => { if (o.isSkinnedMesh) { sk = sk || o; o.frustumCulled = false; if (o.name === 'cara') { const c = document.createElement('canvas'); c.width = 1024; c.height = 924; pintarCara(c.getContext('2d'), r); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const p = o.geometry.attributes.position, uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv[i * 2] = (p.getX(i) + 0.205) / 0.41; uv[i * 2 + 1] = (p.getY(i) - 1.055) / 0.37; } o.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); o.material = q > 0 ? new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.62, envMapIntensity: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }) : new THREE.MeshLambertMaterial({ map: t, transparent: true, depthWrite: false }); o.castShadow = false; o.receiveShadow = true; av.cara = { c, t }; o.renderOrder = 2; }
    else { o.material = mat(r, 'piel', q); o.castShadow = o.receiveShadow = true; } } });
  const poner = (g, n, t) => { let src = null; g.scene.traverse((o) => { if (o.isSkinnedMesh && o.name === n) src = o; }); if (!src) return console.log('falta', n); const m = new THREE.SkinnedMesh(src.geometry, mat(r, t || n, q)); const ord = src.skeleton.bones.map((b) => sk.skeleton.bones.find((x) => x.name === b.name)); m.bind(new THREE.Skeleton(ord, src.skeleton.boneInverses), src.bindMatrix); m.frustumCulled = false; m.castShadow = n !== 'lentes'; m.receiveShadow = true; m.name = 'p_' + n; sk.parent.add(m); };
  const tapa = ['gorra', 'gorro'].includes(r.cabeza); if (r.pelo) poner(pelo, tapa && ['afro', 'corto', 'cresta', 'monos', 'rizado'].includes(r.pelo) ? 'copete' : r.pelo, 'pelo');
  if (r.arriba) poner(ropa, r.arriba); if (r.abajo) poner(ropa, r.abajo); poner(ropa, 'medias'); poner(ropa, 'tenis'); if (r.cabeza) poner(acc, r.cabeza); if (r.gafas === 'sol' || r.gafas === 'lectura') { poner(acc, 'gafas'); poner(acc, 'lentes'); } if (r.gafas === 'visor') poner(acc, 'visor'); if (r.manos) poner(acc, r.manos);
  const cab = sk.skeleton.bones.find((x) => x.name === 'head'); if (cab) cab.scale.setScalar(r.tamCabeza || 1.12); else console.log(sk.skeleton.bones.map((x) => x.name).join());
  return av;
}
