// MiVibra RC — los cuatro carros nuevos (carrocerías de tools/rc/carros.py) con ruedas, piloto cabezón y colores a gusto.
// construye(id, { pintura, franja, casco, lite }) → Group con userData.wheels, igual que los de rcveh.js.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { wheel, M } from './rcveh.js';
const URL0 = new URL('./rcm/', import.meta.url).href, CACHE = {};
const carga = (n) => CACHE[n] || (CACHE[n] = new GLTFLoader().loadAsync(URL0 + n + '.glb').then((g) => { const o = {}; g.scene.traverse((m) => { if (m.isMesh) o[m.name] = m.geometry; }); return o; }));
const LISTO = {};
export const precarga = () => Promise.all(['chispa', 'llamarada', 'titan', 'rayo', 'piloto', 'piloto_moto'].map((n) => carga(n).then((g) => { LISTO[n] = g; })));
const F = {
  llamarada: { r: [[-1.02, 0.36, 0.72, 0.36, 0.34], [1.02, 0.42, 0.74, 0.42, 0.42]], w: { lug: 0.02, lugs: 40, rimK: 0.68, spokes: 5 }, p: null },
  chispa: { r: [[-0.95, 0.44, 0.78, 0.42, 0.34], [0.98, 0.48, 0.80, 0.48, 0.46]], w: { lug: 0.09, lugs: 16, rimK: 0.56, spokes: 6 }, p: [0.14, 0.64, 0, 0.92] },
  titan: { r: [[-1.18, 0.86, 1.18, 0.86, 0.74], [1.18, 0.86, 1.18, 0.86, 0.74]], w: { lug: 0.13, lugs: 18, rimK: 0.5, spokes: 8 }, p: null },
  rayo: { r: [[-0.99, 0.44, 0, 0.44, 0.17], [0.97, 0.44, 0, 0.44, 0.2]], w: { lug: 0.07, lugs: 22, rimK: 0.78, spokes: 12 }, p: [0.16, 1.24, 0, 1] },
};
/** Arma un carro (hay que llamar antes a precarga) */
export function construye(id, o = {}) {
  const f = F[id], G = LISTO[id], P = f.p ? LISTO[id === 'rayo' ? 'piloto_moto' : 'piloto'] : null, g = new THREE.Group(), lite = o.lite;
  const pin = o.pintura || '#E63946', fr = o.franja || '#F7F4EF', ca = o.casco || fr;
  const pt = (c, r = 0.28) => (lite ? new THREE.MeshStandardMaterial({ color: c, roughness: 0.38, metalness: 0.05, vertexColors: true }) : new THREE.MeshPhysicalMaterial({ color: c, roughness: r, metalness: 0.08, clearcoat: 1, clearcoatRoughness: 0.05, vertexColors: true }));
  const st = (c, r, m) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, vertexColors: true });
  const mat = { pintura: pt(pin), franja: pt(fr), ala: pt(fr), vidrio: new THREE.MeshPhysicalMaterial({ color: '#0E1420', roughness: 0.05, metalness: 0.3, clearcoat: 1 }), negro: st('#1B1C20', 0.6, 0.1), metal: st('#D6D9DE', 0.22, 1), luz: M.light('#FFF3CC', 1.6), roja: M.light('#FF2418', 1.6),
    casco: pt(ca), casco_franja: pt(pin), visor: new THREE.MeshPhysicalMaterial({ color: '#10151F', roughness: 0.04, metalness: 0.4, clearcoat: 1 }), traje: st('#2B2E38', 0.75, 0), guante: st(pin, 0.6, 0), bota: st('#F1EEE8', 0.5, 0) };
  const pon = (geo, padre) => { for (const n in geo) { const m = new THREE.Mesh(geo[n], mat[n]); m.name = n; m.castShadow = m.receiveShadow = true; padre.add(m); } };
  pon(G, g);
  if (P) { const p = new THREE.Group(); pon(P, p); p.position.set(f.p[0], f.p[1], f.p[2]); p.scale.setScalar(f.p[3]); p.name = 'piloto'; g.add(p); g.userData.piloto = p; }
  const rin = lite ? M.alu : (id === 'llamarada' ? M.chrome : M.paint(fr, { metal: 0.3 }));
  for (const [x, y, z, r, w] of f.r) for (const s of z ? [-1, 1] : [1]) { const wh = wheel(r, w, Object.assign({ rim: rin }, f.w)); if (s < 0) wh.rotation.y = Math.PI; wh.position.set(x, y, s * z); g.add(wh); }
  g.userData.wheels = g.children.filter((c) => c.name === 'wheel').map((o2) => ({ o: o2, front: o2.position.x < 0, r: o2.userData.r }));
  return g;
}
