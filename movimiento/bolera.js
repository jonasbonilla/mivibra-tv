// MiVibra Movimiento — la bolera de bolos: «La clásica» (madera y lámparas de colores) y «La cósmica» (luz negra),
// con la máquina que recoge los pinos de pie, barre los caídos y arma diez nuevos.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries as unir } from 'three/addons/utils/BufferGeometryUtils.js';
const PI = Math.PI, C = (c) => new THREE.Color(c), V = (x, y, z) => new THREE.Vector3(x, y, z);
const azar = (s) => () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
export function kit(S, R, Q) {
  const MC = new Map(), comparte = (k, c, o, f) => { if (Object.values(o).some((v) => v && typeof v === 'object') || typeof c === 'object') return f(); const id = k + c + JSON.stringify(o); return MC.get(id) || MC.set(id, f()).get(id); };
  const M = (c, o = {}) => comparte('m', c, o, () => M0(c, o)), M0 = (c, o = {}) => Q > 0 ? new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.6 }, o)) : (() => { const k = Object.assign({ color: c }, o); ['roughness', 'metalness', 'envMapIntensity'].forEach((x) => delete k[x]); return new THREE.MeshLambertMaterial(k); })();
  const B = (c, o = {}) => comparte('b', c, o, () => new THREE.MeshBasicMaterial(Object.assign({ color: c, toneMapped: false }, o)));
  const tex = (w, h, f, rx, ry) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Q === 0 ? 2 : 8; if (rx) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); } return t; };
  const add = (g, m, x = 0, y = 0, z = 0, o = {}) => { const q = new THREE.Mesh(g, typeof m === 'string' ? M(m) : m); q.position.set(x, y, z); if (o.rx) q.rotation.x = o.rx; if (o.ry) q.rotation.y = o.ry; if (o.rz) q.rotation.z = o.rz; q.castShadow = Q > 0 && o.cs !== false; q.receiveShadow = Q > 0; S.add(q); return q; };
  const box = (w, h, d, m, x, y, z, o) => add(new THREE.BoxGeometry(w, h, d), m, x, y, z, o);
  const rbox = (w, h, d, r, m, x, y, z, o) => add(new RoundedBoxGeometry(w, h, d, 3, r), m, x, y, z, o);
  const cyl = (a, b, h, m, x, y, z, o = {}) => add(new THREE.CylinderGeometry(a, b, h, o.n || 24, 1, !!o.open), m, x, y, z, o);
  const halo = (col, x, y, z, s, op = 0.6) => { const t = kit.h || (kit.h = tex(128, 128, (g) => { const r = g.createRadialGradient(64, 64, 2, 64, 64, 64); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); }));
    const p = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, color: col, transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })); p.position.set(x, y, z); p.scale.setScalar(s); if (Q > 0) S.add(p); return p; };
  const luz = (k, S) => { if (Q > 0) { const pm = new THREE.PMREMGenerator(R); S.environment = kit.env = kit.env || pm.fromScene(new RoomEnvironment(), 0.04).texture; S.environmentIntensity = k; } };
  return { M, B, tex, add, box, rbox, cyl, halo, luz };
}
// ============ BOLOS · Bolera ============  tema: 'clasica' (madera y sol de tarde) | 'cosmica' (luz negra)
export const PIN = [[0, 0], [0.026, 0], [0.034, 0.012], [0.05, 0.06], [0.0605, 0.115], [0.058, 0.165], [0.045, 0.215], [0.026, 0.255], [0.022, 0.28], [0.03, 0.32], [0.032, 0.345], [0.026, 0.37], [0.012, 0.381], [0, 0.381]];
export function bolera(S0, R, Q, tema = 'clasica') {
  const S = new THREE.Group(); S0.add(S);
  const { M, B, tex, add, box, rbox, cyl, halo, luz } = kit(S, R, Q), r = azar(41), N = tema === 'cosmica';
  const P = N ? { pared: '#241a52', techo: '#130e2c', piso: '#2a1f5c', a: '#ff3d9a', b: '#26d0ce', c: '#ffc93c', tope: '#7a5cff' } : { pared: '#f3e3cb', techo: '#f7efe2', piso: '#d9b48a', a: '#ff6900', b: '#1f8a8c', c: '#ffc14d', tope: '#1f8a8c' };
  luz(N ? 0.22 : 0.55, S0); S0.fog = null; S0.background = C(N ? '#0d0a22' : '#f3e3cb');
  const LW = 1.066, HEAD = -18.29, ZA = 4.6, ZB = -19.4, LEN = ZA - ZB, PX = 1.98;
  const LH = Q === 0 ? 1024 : 2048, lt = tex(512, LH, (g, w, h) => { for (let i = 0; i < 26; i++) for (let y = -r() * 300; y < h; y += 340) { g.fillStyle = N ? `hsl(255,${34 + r() * 8}%,${27 + r() * 6}%)` : `hsl(${31 + r() * 5},${58 + r() * 8}%,${66 + r() * 8}%)`; g.fillRect(i * w / 26, y, w / 26 - 0.6, 338); }
    const zv = (z) => (ZA - z) / LEN * h; g.fillStyle = N ? '#ff3d9a' : '#7a3f1f'; g.fillRect(0, zv(0) - 4, w, 8);
    for (let i = 0; i < 7; i++) { const x = (i + 1) * w / 8, y = zv(-4.6) + Math.abs(i - 3) * 18; g.fillStyle = i === 3 ? P.c : P.a; g.beginPath(); g.moveTo(x, y - 34); g.lineTo(x - 13, y + 12); g.lineTo(x, y + 2); g.lineTo(x + 13, y + 12); g.fill(); }
    for (let i = 0; i < 10; i++) { g.fillStyle = P.b; g.beginPath(); g.arc((i + 0.5) * w / 10, zv(-2.1), 6, 0, 7); g.fill(); } });
  const lm = M('#fff', { map: lt, roughness: N ? 0.12 : 0.2, envMapIntensity: 1.3 }), gm = M(N ? '#1b1440' : '#6b5a4a', { roughness: 0.4, side: THREE.DoubleSide }), tm = M(P.tope, { roughness: 0.35 }), pinM = M('#fff', { roughness: 0.22, map: tex(4, 128, (g) => { g.fillStyle = '#fdfcf7'; g.fillRect(0, 0, 4, 128); g.fillStyle = P.a; g.fillRect(0, 66, 4, 5); g.fillRect(0, 74, 4, 5); }) }), pg = new THREE.LatheGeometry(PIN.map(([a, y]) => new THREE.Vector2(a, y)), Q ? 26 : 14);
  const ZM = -17.62; let panel = null; const pinos = [], anuncio = (n) => tex(768, 256, (g, w, h) => { g.fillStyle = [P.a, P.b, N ? P.tope : '#e5a52e'][((n % 3) + 3) % 3]; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(255,255,255,.14)'; for (let i = 0; i < 9; i++) { g.save(); g.translate(w / 2, h * 1.5); g.rotate(-PI / 2 + i * PI / 8); g.fillRect(0, -14, 700, 28); g.restore(); } g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '800 150px Inter, Arial'; g.fillText(String(n + 7), w / 2, h / 2 + 6); });
  for (let k = -2; k <= 2; k++) { const x = k * PX; add(new THREE.PlaneGeometry(LW, LEN), lm, x, 0.002, (ZA + ZB) / 2, { rx: -PI / 2, cs: false });
    [-1, 1].forEach((s) => { const g = new THREE.CylinderGeometry(0.125, 0.125, -ZB, 12, 1, true, PI / 2, PI); add(g, gm, x + s * (LW / 2 + 0.125), 0.0, ZB / 2, { rx: -PI / 2, cs: false }); if (N) box(0.03, 0.02, -ZB, B(s * (k % 2 ? -1 : 1) > 0 ? P.a : P.b), x + s * (LW / 2 + 0.27), 0.03, ZB / 2, { cs: false }); });
    if (k < 2) rbox(0.36, 0.13, -ZB, 0.05, tm, x + PX / 2, 0.03, ZB / 2);
    { const q = add(new THREE.PlaneGeometry(PX - 0.04, 0.72), B('#fff', { map: anuncio(k) }), x, 1.27, ZM, { cs: false }); if (k === 0) panel = q; } box(LW + 0.6, 0.04, 1.9, '#14101f', x, -0.2, -19.4); 
    for (let a = 0; a < 4; a++) for (let b = 0; b <= a; b++) { const q = add(pg, pinM, x + (b - a / 2) * 0.3048, 0, HEAD - a * 0.264); if (k === 0) pinos.push(q); }
    if (Q && k === 0) { const s = new THREE.PointLight('#fff2d8', N ? 5 : 4, 3.4, 1.4); s.position.set(x, 0.85, HEAD + 0.7); S.add(s); } if (k) add(new THREE.PlaneGeometry(PX, 1.0), B(N ? '#3a2b86' : '#0f5f63'), x, 0.42, -20.2, { cs: false }); }
  box(PX * 5 + 6, 0.5, 14, M('#fff', { roughness: 0.35, map: tex(1024, 1024, (g, w, h) => { for (let i = 0; i < 16; i++) for (let y = -r() * 300; y < h; y += 300) { g.fillStyle = N ? `hsl(252,38%,${22 + r() * 6}%)` : `hsl(${27 + r() * 5},${48 + r() * 8}%,${55 + r() * 8}%)`; g.fillRect(i * 64, y, 62.5, 298); } }, 2, 2) }), 0, -0.244, 7);
  // mural sobre las pistas: rayos de sol y pinos gigantes (clásica) · planetas (cósmica)
  const mu = tex(2048, 512, (g, w, h) => { if (!N) { g.fillStyle = '#ffd9a0'; g.fillRect(0, 0, w, h); const cx = w / 2, cy = h * 1.12; for (let i = 0; i < 40; i++) { g.fillStyle = ['#ff6900', '#ffc14d', '#f3e3cb', '#1f8a8c'][i % 4]; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, 1500, PI + i * PI / 40, PI + (i + 1) * PI / 40); g.fill(); } g.fillStyle = '#fff6e6'; g.beginPath(); g.arc(cx, cy, 300, 0, 7); g.fill(); }
    else { const l = g.createLinearGradient(0, 0, w, h); l.addColorStop(0, '#2b1670'); l.addColorStop(0.5, '#5a1f8a'); l.addColorStop(1, '#12306f'); g.fillStyle = l; g.fillRect(0, 0, w, h); for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(255,255,255,${0.3 + r() * 0.7})`; g.beginPath(); g.arc(r() * w, r() * h, 0.8 + r() * 2.4, 0, 7); g.fill(); } [[330, 230, 120, '#ff3d9a', '#ff9ac9'], [1720, 200, 150, '#26d0ce', '#a5f3ee'], [1380, 390, 60, '#ffc93c', '#ffe9a8']].forEach(([x, y, q, a, b]) => { const z = g.createRadialGradient(x - q * 0.4, y - q * 0.4, q * 0.1, x, y, q); z.addColorStop(0, b); z.addColorStop(1, a); g.fillStyle = z; g.beginPath(); g.arc(x, y, q, 0, 7); g.fill(); g.strokeStyle = b; g.lineWidth = 12; g.beginPath(); g.ellipse(x, y, q * 1.6, q * 0.36, -0.35, 0.35, PI - 0.35); g.stroke(); }); }
    g.fillStyle = '#fff'; g.strokeStyle = N ? '#1b0f4a' : '#7a2f0a'; g.lineJoin = 'round'; g.lineWidth = 34; g.font = '800 210px Inter, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.strokeText('Chuza total', w / 2, h * 0.55); g.fillText('Chuza total', w / 2, h * 0.55); });
  add(new THREE.PlaneGeometry(13.2, 3.1), B(N ? '#fff' : '#f4f0ea', { map: mu, toneMapped: !N }), 0, 3.2, ZM - 0.06, { cs: false });
  // paredes, techo y lámparas
  [-1, 1].forEach((s) => { box(0.2, 5, 34, M(P.pared, { roughness: 0.9 }), s * 6.6, 2.4, -3, { cs: false }); box(0.08, 1.15, 34, M(N ? '#33256e' : '#1f8a8c', { roughness: 0.6 }), s * 6.46, 0.55, -3, { cs: false }); box(0.1, 0.07, 34, N ? B(P.b) : M('#ffc14d'), s * 6.44, 1.16, -3, { cs: false });
    for (let i = 0; i < 4; i++) { const z = -15 + i * 5.4; if (N) { add(new THREE.TorusGeometry(0.72, 0.045, 10, 40), B([P.a, P.c, P.b, P.tope][i]), s * 6.42, 2.65, z, { ry: PI / 2, cs: false }); halo([P.a, P.c, P.b, P.tope][i], s * 6.3, 2.65, z, 3.2, 0.35); } else { cyl(0.72, 0.72, 0.06, ['#ff6900', '#ffc14d', '#1f8a8c', '#fff6e6'][i], s * 6.44, 2.65, z, { rz: PI / 2, n: 40 }); cyl(0.42, 0.42, 0.08, '#fff6e6', s * 6.42, 2.65, z, { rz: PI / 2, n: 40 }); cyl(0.2, 0.2, 0.1, ['#1f8a8c', '#ff6900', '#ffc14d', '#ff6900'][i], s * 6.41, 2.65, z, { rz: PI / 2, n: 32 }); } } });
  box(13.4, 0.2, 34, M(P.techo, { roughness: 0.95 }), 0, 4.95, -3, { cs: false });
  for (let z = -15; z <= 5; z += 4) for (const x of [-3.96, 0, 3.96]) { cyl(0.012, 0.012, 0.75, '#4a4038', x, 4.5, z, { cs: false }); add(new THREE.SphereGeometry(0.34, 24, 12, 0, PI * 2, 0, PI / 2), M([P.a, P.b, P.c][Math.abs(Math.round(x / 4 + z / 4)) % 3], { side: THREE.DoubleSide, roughness: 0.35 }), x, 3.86, z, { cs: false }); add(new THREE.SphereGeometry(0.15, 14, 10), B('#fff0cd'), x, 3.86, z, { cs: false }); halo('#ffd48a', x, 3.8, z, 1.5, N ? 0.55 : 0.28); }
  // retorno de bolas, sofás y mesas
  const cols = [P.a, P.b, P.c, '#e5344c', '#7a5cff', '#1c2433'], bolas = [];
  [-1.5, 1.5].forEach((q) => { const x = q * PX - 0; rbox(0.62, 0.5, 1.9, 0.14, M(N ? '#33256e' : '#fff6e6', { roughness: 0.35 }), x, 0.27, 3.7); rbox(0.46, 0.08, 1.7, 0.03, '#2a2433', x, 0.53, 3.7); for (let i = 0; i < 6; i++) bolas.push(add(new THREE.SphereGeometry(0.115, 24, 16), M(cols[(i + (q > 0 ? 2 : 0)) % 6], { roughness: 0.08 }), x + (i % 2 ? 0.115 : -0.115), 0.66, 3.05 + i * 0.25)); });
  [-1, 1].forEach((s) => { const c = s < 0 ? P.a : P.b; rbox(0.95, 0.5, 4.2, 0.16, M(c, { roughness: 0.7 }), s * 5.55, 0.27, 6.3); rbox(0.36, 1.0, 4.2, 0.14, M(c, { roughness: 0.7 }), s * 6.05, 0.62, 6.3); cyl(0.55, 0.55, 0.07, '#fff6e6', s * 4.35, 0.74, 6.3, { n: 40 }); cyl(0.06, 0.3, 0.72, '#4a4038', s * 4.35, 0.36, 6.3); cyl(0.07, 0.055, 0.2, '#e5344c', s * 4.2, 0.87, 6.2); cyl(0.07, 0.055, 0.2, P.c, s * 4.5, 0.87, 6.45); });
  S.add(new THREE.HemisphereLight(N ? '#b9a5ff' : '#fff4e0', N ? '#5a2a8a' : '#c98f5c', (N ? 1.25 : 1.15) * (Q > 0 ? 1 : N ? 1.7 : 2.2)));
  const k = new THREE.DirectionalLight('#fff0d8', N ? 1.5 : 2.2); k.position.set(3.5, 9, 9); k.target.position.set(0, 0, 0); k.castShadow = Q > 0; k.shadow.mapSize.set(Q === 2 ? 2048 : 1024, Q === 2 ? 2048 : 1024); Object.assign(k.shadow.camera, { left: -7, right: 7, top: 8, bottom: -14 }); k.shadow.bias = -0.0004; k.shadow.normalBias = 0.02; S.add(k, k.target);
  const f = new THREE.DirectionalLight(N ? '#ff4fae' : '#ffd9a8', N ? 1.4 : 0.8); f.position.set(-6, 5, -10); S.add(f);
  box(13.4, 5, 0.2, M(P.pared, { roughness: 0.9 }), 0, 2.4, 13.6, { cs: false });
  // lo que no se mueve se junta por material: pocas piezas para dibujar
  S.updateMatrixWorld(true); const grupos = new Map(); S.children.slice().forEach((o) => { if (!o.isMesh || o === panel || pinos.includes(o)) return; const id = o.material.uuid + (o.castShadow ? 1 : 0); (grupos.get(id) || grupos.set(id, []).get(id)).push(o); });
  grupos.forEach((l) => { if (l.length < 2) return; const g = unir(l.map((o) => { const q = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld); Object.keys(q.attributes).forEach((a) => { if (!['position', 'normal', 'uv'].includes(a)) q.deleteAttribute(a); }); return q; })); if (!g) return; const m = new THREE.Mesh(g, l[0].material); m.castShadow = l[0].castShadow; m.receiveShadow = l[0].receiveShadow; l.forEach((o) => { S.remove(o); }); S.add(m); });
  const mq = maquina(S, { M, B, tex, add, box, rbox, cyl, halo }, P, pinos, panel, HEAD, PX, N, Q);
  return { tema, pinos, maquina: mq, quita() { S0.remove(S); S.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map && o.material.map !== kit.h) o.material.map.dispose(); o.material.dispose(); } if (o.shadow && o.shadow.map) o.shadow.map.dispose(); }); } };
}

// ============ Máquina de pinos ============
// Recoge los que quedan de pie, barre los caídos al foso, los devuelve a su sitio y arma diez nuevos con la rueda de atrás.
const mix = (a, b, k) => a + (b - a) * k;
export function maquina(S, K, P, pinos, panel, HEAD, PX, N, Q) {
  const { M, B, tex, box, rbox, cyl, add } = K, g = new THREE.Group(); S.add(g); const mete = (...m) => (m.forEach((x) => g.add(x)), m[0]);
  const acero = M('#d5dae2', { roughness: 0.28, metalness: 0.75 }), oscuro = M(N ? '#1a1240' : '#0d4447', { roughness: 0.8 }), goma = M('#23262e', { roughness: 0.6 }), nar = M(P.a, { roughness: 0.35 }), ama = M(P.c, { roughness: 0.35 });
  // caja por dentro
  mete(box(PX - 0.05, 1.95, 0.06, oscuro, 0, 0.72, -20.42, { cs: false }), box(0.05, 1.72, 2.7, oscuro, -PX / 2 + 0.03, 0.835, -19.06, { cs: false }), box(0.05, 1.72, 2.7, oscuro, PX / 2 - 0.03, 0.835, -19.06, { cs: false }), box(PX - 0.05, 0.05, 2.7, oscuro, 0, 1.67, -19.06, { cs: false }));
  if (Q) { const l = new THREE.PointLight('#ffe3b8', 5.5, 4, 1.3); l.position.set(0.1, 1.35, -17.75); S.add(l); }
  // rieles, travesaño con pantalla y luces de aviso
  [-1, 1].forEach((s) => { mete(rbox(0.07, 0.1, 2.5, 0.02, acero, s * 0.86, 1.42, -19.05)); for (let i = 0; i < 5; i++) mete(box(0.075, 0.05, 0.08, goma, s * 0.86, 1.48, -18.0 - i * 0.5)); });
  mete(rbox(1.78, 0.2, 0.09, 0.03, nar, 0, 1.545, -17.78));
  const lc = document.createElement('canvas'); lc.width = 768; lc.height = 128; const lt = new THREE.CanvasTexture(lc); lt.colorSpace = THREE.SRGBColorSpace; let lx = '';
  mete(add(new THREE.PlaneGeometry(0.9, 0.15), B('#fff', { map: lt }), 0, 1.545, -17.73, { cs: false }));
  const letrero = (t) => { if (t === lx) return; lx = t; const c = lc.getContext('2d'); c.fillStyle = '#14100c'; c.beginPath(); c.fillRect(0, 0, 768, 128); c.fillStyle = '#ffd38a'; c.font = '800 74px Inter, Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t, 384, 68); lt.needsUpdate = true; };
  const avisos = [-0.68, 0.68].map((x) => { const m = new THREE.MeshBasicMaterial({ color: P.c, toneMapped: false }); mete(add(new THREE.SphereGeometry(0.055, 18, 12), m, x, 1.545, -17.73, { cs: false })); return { m, h: mete(K.halo('#ffb02e', x, 1.545, -17.68, 0.5, 0)) }; });
  { const m = new Map(); g.children.slice().forEach((o) => { if (!o.isMesh || o.material.map || avisos.some((a) => a.m === o.material)) return; (m.get(o.material) || m.set(o.material, []).get(o.material)).push(o); }); m.forEach((l, k) => { if (l.length < 2) return; const q = new THREE.Mesh(unir(l.map((o) => { o.updateMatrix(); return (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrix); })), k); q.receiveShadow = Q > 0; l.forEach((o) => g.remove(o)); g.add(q); }); }
  // mesa que recoge: placa, copas con dos dedos y brazos en tijera
  const mesa = new THREE.Group(); S.add(mesa); mesa.position.z = HEAD - 0.396;
  const placa = new THREE.Mesh(new RoundedBoxGeometry(1.16, 0.06, 1.04, 3, 0.03), M(P.b, { roughness: 0.3 })); const borde = new THREE.Mesh(new RoundedBoxGeometry(1.2, 0.025, 1.08, 2, 0.012), acero); borde.position.y = -0.035; placa.castShadow = borde.castShadow = true; mesa.add(placa, borde);
  const sitio = pinos.map((p) => V(p.position.x, 0, p.position.z)), dedos = [];
  const copas = [], aros = []; sitio.forEach((p) => { const z = p.z - mesa.position.z; copas.push(new THREE.CylinderGeometry(0.07, 0.062, 0.085, 20, 1, true).translate(p.x, -0.085, z)); aros.push(new THREE.TorusGeometry(0.066, 0.011, 8, 24).rotateX(PI / 2).translate(p.x, -0.125, z));
    if (Q > 0) [-1, 1].forEach((s) => { const h = new THREE.Group(); h.position.set(p.x + s * 0.075, -0.1, z); const d = new THREE.Mesh(new RoundedBoxGeometry(0.017, 0.13, 0.036, 2, 0.007), goma); d.position.y = -0.055; h.add(d); mesa.add(h); dedos.push({ h, s }); }); });
  mesa.add(new THREE.Mesh(unir(copas), M('#ffffff', { side: THREE.DoubleSide, roughness: 0.3 })), new THREE.Mesh(unir(aros), nar));
  const TOP = 1.5, tij = []; [-1, 1].forEach((s) => [0, 1].forEach((i) => { const b = new THREE.Mesh(new RoundedBoxGeometry(0.03, 1, 0.055, 2, 0.01), i ? acero : ama); b.castShadow = true; S.add(b); tij.push({ b, s, i }); }));
  const eje = [-1, 1].map((s) => { const e = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.05, 16).rotateZ(PI / 2), nar); S.add(e); return { e, s }; });
  // barra que barre
  const barra = new THREE.Group(); S.add(barra); const by = new THREE.Mesh(new RoundedBoxGeometry(1.24, 0.2, 0.05, 3, 0.02), nar); by.castShadow = true;
  const ch = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 0.13), B('#fff', { map: tex(1024, 112, (c, w, h) => { c.fillStyle = '#ffc14d'; c.fillRect(0, 0, w, h); c.fillStyle = '#14100c'; for (let x = -h; x < w + h; x += 96) { c.beginPath(); c.moveTo(x, h); c.lineTo(x + 48, h); c.lineTo(x + 48 + h * 0.7, 0); c.lineTo(x + h * 0.7, 0); c.fill(); } }) })); ch.position.z = 0.027;
  const cep = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.05, 0.03), goma); cep.position.y = -0.115; barra.add(by, ch, cep); const var2 = [-1, 1].map((s) => { const v = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1, 12), acero); v.castShadow = true; S.add(v); const c = new THREE.Mesh(new RoundedBoxGeometry(0.13, 0.1, 0.17, 2, 0.02), goma); S.add(c); return { v, c, s }; });
  // rueda de pinos al fondo
  const rueda = new THREE.Group(); rueda.position.set(0, 0.93, -20.12); S.add(rueda); const RR = 0.52;
  rueda.add(new THREE.Mesh(new THREE.TorusGeometry(RR, 0.028, 10, 60), acero), new THREE.Mesh(new THREE.TorusGeometry(RR * 0.5, 0.02, 10, 48), acero)); for (let i = 0; i < 6; i++) { const e = new THREE.Mesh(new THREE.BoxGeometry(RR * 2, 0.035, 0.025), i % 2 ? ama : nar); e.rotation.z = i * PI / 6; if (i < 3) rueda.add(e); }
  const canasta = []; for (let i = 0; i < 10; i++) { const p = new THREE.Mesh(pinos[0].geometry, pinos[0].material); p.scale.setScalar(0.72); p.castShadow = true; S.add(p); canasta.push(p); }
  // ---- posición de cada pieza
  const pon = ({ mesaY, abre, barZ, barY, giro, panelK, luz, t, texto }) => {
    mesa.position.y = mesaY; dedos.forEach(({ h, s }) => { h.rotation.z = s * mix(-0.1, 0.62, abre); });
    const dy = TOP - mesaY - 0.03, L = 0.98, ho = Math.sqrt(Math.max(0.01, L * L - dy * dy)) / 2; tij.forEach(({ b, s, i }) => { b.position.set(s * (0.63 + i * 0.034), mesaY + 0.03 + dy / 2, mesa.position.z); b.scale.y = L; b.rotation.x = (i ? 1 : -1) * Math.atan2(ho * 2, dy); }); eje.forEach(({ e, s }) => e.position.set(s * 0.668, mesaY + 0.03 + dy / 2, mesa.position.z));
    barra.position.set(0, barY, barZ); var2.forEach(({ v, c, s }) => { const h = 1.42 - barY; v.scale.y = h; v.position.set(s * 0.72, barY + h / 2, barZ); c.position.set(s * 0.78, 1.42, barZ); });
    rueda.rotation.z = giro * 0.35;
    canasta.forEach((p, i) => { const a = i / 10 * PI * 2 + rueda.rotation.z; p.position.set(Math.cos(a) * RR, 0.93 + Math.sin(a) * RR - 0.13, -20.03); });
    panel.position.y = 1.27 + panelK * 0.79; panel.position.z = -17.62 + panelK * 0.03; avisos.forEach((o, i) => { const on = luz && Math.floor(t * 5 + i) % 2 === 0; o.m.color.set(on ? '#ffd13d' : '#6d4a16'); o.h.material.opacity = on ? 0.85 : 0; }); letrero(texto);
  };
  const REPOSO = { mesaY: 1.24, abre: 1, barZ: -17.86, barY: 1.12, giro: 0, panelK: 0, luz: false, t: 0, texto: 'Pista 7' }; pon(REPOSO);
  return { pon, REPOSO };
}
