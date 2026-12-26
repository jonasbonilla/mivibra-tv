// MiVibra Movimiento — la terraza de baile: ciudad de noche, pista de luces, pantalla y tarima del DJ.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries as unir } from 'three/addons/utils/BufferGeometryUtils.js';
import { kit } from './bolera.js';
const PI = Math.PI, C = (c) => new THREE.Color(c), V = (x, y, z) => new THREE.Vector3(x, y, z);
const azar = (s) => () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
// ============ BAILE · La terraza ============
export function terraza(S0, R, Q) {
  const S = new THREE.Group(); S0.add(S);
  const { M, B, tex, add, box, rbox, cyl, halo, luz } = kit(S, R, Q), r = azar(77), col = ['#ff3d8b', '#ffb02e', '#26d0ce', '#7a5cff'];
  luz(0.28, S0); S0.background = C('#1c1638'); S0.fog = new THREE.Fog('#3a2a5e', 40, 190);
  // cielo del atardecer que se apaga
  add(new THREE.SphereGeometry(230, 32, 20), B('#fff', { side: THREE.BackSide, fog: false, map: tex(8, 512, (g, w, h) => { const l = g.createLinearGradient(0, 0, 0, h); [[0, '#0b1033'], [0.3, '#231a55'], [0.42, '#5b2f78'], [0.475, '#c4527c'], [0.5, '#ff9a5c'], [0.52, '#54305f'], [1, '#1c1638']].forEach(([a, c]) => l.addColorStop(a, c)); g.fillStyle = l; g.fillRect(0, 0, w, h); }) }), 0, 0, 0, { cs: false }).frustumCulled = false;
  { const p = []; for (let i = 0; i < 260; i++) { const a = r() * PI * 2, e = 0.18 + r() * 1.2; p.push(Math.cos(a) * Math.cos(e) * 200, Math.sin(e) * 200, Math.sin(a) * Math.cos(e) * 200); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); S.add(new THREE.Points(g, new THREE.PointsMaterial({ color: '#dfe4ff', size: 1.1, fog: false, transparent: true, opacity: 0.8 }))); }
  cyl(6, 6, 0.1, B('#ffeec4', { fog: false }), -58, 62, -150, { rx: PI / 2, cs: false });
  // ciudad: edificios con ventanas encendidas y los cerros detrás
  const win = [0, 1, 2].map((k) => tex(256, 512, (g, w, h) => { g.fillStyle = ['#2b2652', '#33305f', '#262a55'][k]; g.fillRect(0, 0, w, h); for (let y = 10; y < h - 10; y += 20) for (let x = 8; x < w - 10; x += 20) { const q = r(); g.fillStyle = q < 0.42 ? '#1b1a3c' : q < 0.8 ? '#ffd58a' : q < 0.93 ? '#ffb163' : '#9fe0ff'; g.globalAlpha = q < 0.42 ? 1 : 0.55 + r() * 0.45; g.fillRect(x, y, 11, 13); } g.globalAlpha = 1; }));
  const EM = win.map((w) => new THREE.MeshBasicMaterial({ color: '#c9c2e8', map: w }));
  for (let i = 0; i < 46; i++) { const a = -PI * 0.98 + (i / 45) * PI * 0.96 + (r() - 0.5) * 0.05, d = 58 + (i % 3) * 22 + r() * 8, h = 16 + r() * 30 + (i % 3) * 9, w = 8 + r() * 7, m = EM[i % 3]; const b = box(w, h, w, m, Math.cos(a) * d, h / 2 - 22, Math.sin(a) * d, { ry: -a, cs: false }); if (h > 36 && i % 2) { cyl(0.12, 0.2, 7, B('#5b5488'), b.position.x, h - 22 + 3.5, b.position.z, { cs: false }); halo('#ff4a5e', b.position.x, h - 22 + 7, b.position.z, 3.4, 0.9); } }
  { const sh = new THREE.Shape(); sh.moveTo(-190, -30); for (let x = -190; x <= 190; x += 6) sh.lineTo(x, 13 + Math.sin(x * 0.028) * 8 + Math.sin(x * 0.071 + 1) * 4 + r() * 1.2); sh.lineTo(190, -30); add(new THREE.ShapeGeometry(sh), B('#33265c', { fog: false }), 0, 0, -168, { cs: false }); }
  // terraza: madera, jardineras con matas y baranda de vidrio
  const dk = tex(512, 512, (g, w, h) => { for (let i = 0; i < 8; i++) { g.fillStyle = `hsl(${22 + r() * 5},${34 + r() * 6}%,${31 + r() * 7}%)`; g.fillRect(i * 64, 0, 62, h); g.fillStyle = 'rgba(20,10,8,.8)'; g.fillRect(i * 64 + 62, 0, 2, h); for (let k = 0; k < 9; k++) { g.fillStyle = `rgba(30,14,8,${0.05 + r() * 0.1})`; g.fillRect(i * 64 + r() * 58, 0, 1 + r() * 3, h); } } }, 4, 4);
  box(21, 0.5, 19, M('#fff', { map: dk, roughness: 0.55 }), 0, -0.27, 0);
  const vd = M('#bfe3ff', { transparent: true, opacity: 0.13, roughness: 0.08 }), mt = M('#e9e4f5', { roughness: 0.3, metalness: 0.7 });
  [[0, -9.3, 21, 0], [-10.3, 0, 18.6, PI / 2], [10.3, 0, 18.6, PI / 2]].forEach(([x, z, w, ry]) => { box(w, 1.05, 0.04, vd, x, 0.55, z, { ry, cs: false }); box(w, 0.07, 0.1, mt, x, 1.12, z, { ry }); });
  const hojas = []; const mata = (x, z, s) => { for (let i = 0; i < (Q ? 26 : 12); i++) { const g = new THREE.PlaneGeometry(0.16 * s, 0.9 * s, 1, 3); g.translate(0, 0.45 * s, 0); const P = g.attributes.position; for (let k = 0; k < P.count; k++) P.setZ(k, Math.pow(P.getY(k) / s, 2) * 0.42 * s); g.rotateY(r() * PI * 2); g.translate(x + (r() - 0.5) * 0.4, 0.62, z + (r() - 0.5) * 0.4); hojas.push(g); } };
  [[-9.2, -8.2], [-6.9, -8.3], [9.2, -8.2], [6.9, -8.3], [-9.3, -4], [9.3, -4], [-9.3, 0.6], [9.3, 0.6]].forEach(([x, z]) => { rbox(1.15, 0.66, 1.15, 0.12, '#f0e6dc', x, 0.33, z); mata(x, z, 1.25 + r() * 0.4); });
  add(unir(hojas), M('#3f9a5e', { side: THREE.DoubleSide, roughness: 0.7 }));
  // pista de luces
  const N = 8, T = 0.98; rbox(N * T + 0.5, 0.16, N * T + 0.5, 0.06, M('#17142b', { roughness: 0.25, metalness: 0.5 }), 0, 0.03, 0.6);
  const loza = tex(128, 128, (g) => { const l = g.createRadialGradient(64, 64, 8, 64, 64, 86); l.addColorStop(0, '#fff'); l.addColorStop(1, '#9a9a9a'); g.fillStyle = l; g.fillRect(0, 0, 128, 128); });
  const losas = new THREE.InstancedMesh(new RoundedBoxGeometry(T - 0.07, 0.05, T - 0.07, 2, 0.03), new THREE.MeshBasicMaterial({ map: loza, toneMapped: false }), N * N), mt4 = new THREE.Matrix4(), cc = col.map((c) => C(c)), tmp = C('#000');
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { losas.setMatrixAt(i * N + j, mt4.makeTranslation((i - N / 2 + 0.5) * T, 0.12, 0.6 + (j - N / 2 + 0.5) * T)); losas.setColorAt(i * N + j, tmp); }
  losas.frustumCulled = false;
  const brillo = add(new THREE.PlaneGeometry(N * T, N * T), Q ? new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.13 }) : B('#fff', { transparent: true, opacity: 0 }), 0, 0.152, 0.6, { rx: -PI / 2, cs: false }); brillo.receiveShadow = true;
  // tarima del DJ con pantalla y parlantes
  rbox(9.6, 0.55, 2.7, 0.12, M('#26203f', { roughness: 0.35 }), 0, 0.27, -6.6); box(9.4, 0.06, 0.05, B('#ff6900'), 0, 0.5, -5.24, { cs: false });
  const scr = document.createElement('canvas'); scr.width = 768; scr.height = 320; if (Q === 0) { scr.width = 384; scr.height = 160; } const st = new THREE.CanvasTexture(scr); st.colorSpace = THREE.SRGBColorSpace;
  rbox(7.1, 3.1, 0.22, 0.08, '#14111f', 0, 2.72, -7.85); add(new THREE.PlaneGeometry(6.8, 2.83), B('#fff', { map: st }), 0, 2.72, -7.72, { cs: false });
  const pinta = (t) => { const g = scr.getContext('2d'); g.setTransform(scr.width / 768, 0, 0, scr.width / 768, 0, 0); const l = g.createLinearGradient(0, 0, 768, 320); l.addColorStop(0, '#ff3d8b'); l.addColorStop(0.55, '#ff6900'); l.addColorStop(1, '#ffc93c'); g.fillStyle = l; g.fillRect(0, 0, 768, 320); g.fillStyle = 'rgba(255,255,255,.92)'; for (let i = 0; i < 24; i++) { const h = 26 + Math.abs(Math.sin(t * 2.5 + i * 0.7) * Math.cos(t * 1.05 + i * 0.33)) * 210; g.beginPath(); g.roundRect(24 + i * 30.3, 160 - h / 2, 17, h, 8); g.fill(); } st.needsUpdate = true; };
  rbox(3.1, 1.02, 0.95, 0.14, M('#f4efe9', { roughness: 0.4 }), 0, 1.05, -6.25); box(2.7, 0.07, 0.02, B('#ff6900'), 0, 1.22, -5.76, { cs: false });
  [-0.82, 0.82].forEach((x) => { cyl(0.33, 0.33, 0.05, M('#1b1830', { roughness: 0.2 }), x, 1.6, -6.25); cyl(0.11, 0.11, 0.06, B('#ff6900'), x, 1.61, -6.25, { cs: false }); }); rbox(0.6, 0.06, 0.6, 0.02, '#1b1830', 0, 1.59, -6.25);
  [-4.0, 4.0].forEach((x) => { rbox(1.35, 2.5, 1.0, 0.1, M('#1d1932', { roughness: 0.45 }), x, 1.8, -6.7); [[2.35, 0.36], [1.32, 0.5]].forEach(([y, q]) => { cyl(q, q, 0.08, M('#2f2950', { roughness: 0.3 }), x, y, -6.2, { rx: PI / 2 }); cyl(q * 0.62, q * 0.35, 0.1, M('#0f0d1c'), x, y, -6.17, { rx: PI / 2 }); add(new THREE.TorusGeometry(q, 0.025, 8, 40), B(x < 0 ? '#ff3d8b' : '#26d0ce'), x, y, -6.14, { cs: false }); }); });
  // luces colgantes de bombillos
  const bom = []; [[-10, 5.6, -8.6, 10, 5.2, -2], [-10, 5.2, -2, 10, 5.7, -8.6], [-10, 5.6, -8.6, -10, 5.3, 6], [10, 5.6, -8.6, 10, 5.3, 6]].forEach(([x1, y1, z1, x2, y2, z2]) => { const pts = []; for (let i = 0; i <= 20; i++) { const k = i / 20; pts.push(V(x1 + (x2 - x1) * k, y1 + (y2 - y1) * k - Math.sin(k * PI) * 1.05, z1 + (z2 - z1) * k)); if (i % 2) bom.push(pts[i]); } add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.015, 5), '#2a2440', 0, 0, 0, { cs: false }); });
  const luces = []; bom.forEach((p) => { add(new THREE.SphereGeometry(0.085, 12, 8), B('#ffe2a6'), p.x, p.y - 0.1, p.z, { cs: false }); luces.push(p.x, p.y - 0.1, p.z); });
  if (Q > 0) { halo('#ffb45e', 0, -50, 0, 0.01, 0); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(luces, 3)); S.add(new THREE.Points(g, new THREE.PointsMaterial({ map: kit.h, color: '#ffb45e', size: 0.95, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }))); }
  [[-10, -8.6], [10, -8.6], [-10, -2], [10, -2]].forEach(([x, z]) => cyl(0.05, 0.06, 5.7, mt, x, 2.85, z));
  // reflectores: dos rayos suaves
  const ray = (Q > 0 ? [-4, 4] : []).map((x, i) => { const g = new THREE.ConeGeometry(1.35, 9, 28, 1, true); g.translate(0, -4.5, 0); const m = add(g, B(i ? '#26d0ce' : '#ff3d8b', { transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }), x, 5.4, -7, { cs: false }); return m; });
  S.add(new THREE.HemisphereLight('#8f86ff', '#ff8a5c', Q > 0 ? 1.05 : 2.0));
  const k = new THREE.DirectionalLight('#ffd9b0', 2.3); k.position.set(5, 9, 9); k.target.position.set(0, 0, 0); k.castShadow = Q > 0; k.shadow.mapSize.set(Q === 2 ? 2048 : 1024, Q === 2 ? 2048 : 1024); Object.assign(k.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9 }); k.shadow.bias = -0.0005; k.shadow.normalBias = 0.02; S.add(k, k.target);
  const b1 = new THREE.DirectionalLight('#ff4f9a', 1.5); b1.position.set(-7, 5, -8); const b2 = new THREE.DirectionalLight('#35d6ff', 1.3); b2.position.set(8, 5, -7); S.add(b1, b2);
  // lo que no se mueve se junta por material
  S.updateMatrixWorld(true); const gr = new Map(); S.children.slice().forEach((o) => { if (!o.isMesh || ray.includes(o) || o.material.map === st || o === brillo) return; const id = o.material.uuid + (o.castShadow ? 1 : 0); (gr.get(id) || gr.set(id, []).get(id)).push(o); });
  gr.forEach((l) => { if (l.length < 2) return; const g = unir(l.map((o) => { const q = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld); Object.keys(q.attributes).forEach((a) => { if (!['position', 'normal', 'uv'].includes(a)) q.deleteAttribute(a); }); return q; })); if (!g) return; const m = new THREE.Mesh(g, l[0].material); m.castShadow = l[0].castShadow; m.receiveShadow = l[0].receiveShadow; m.frustumCulled = false; l.forEach((o) => S.remove(o)); S.add(m); });
  S.add(losas); let nf = 0;
  // b = golpes del ritmo que van (con decimales) · e = energía de la canción (0 a 1)
  return { tick(b, e = 1) { nf++; if (Q > 0 || nf % 5 === 0) pinta(b); if (Q > 0 || nf % 2 === 0) { for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const d = Math.hypot(i - 3.5, j - 3.5), w = Math.sin(d * 1.1 - b * PI) * 0.5 + 0.5, h = (Math.floor(b) + i * 3 + j * 5) % 4; losas.setColorAt(i * N + j, tmp.copy(cc[h]).multiplyScalar(0.3 + w * (0.35 + 0.5 * e))); } losas.instanceColor.needsUpdate = true; }
    ray.forEach((m, i) => { m.rotation.z = Math.sin(b * 0.4 + i * 2) * 0.4 + (i ? -0.35 : 0.35); m.rotation.x = 0.55 + Math.sin(b * 0.3 + i) * 0.15; }); } };
}
