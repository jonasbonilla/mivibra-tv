// MiVibra Movimiento — "Espejo": tu avatar hace lo que tú haces (levantas la mano, la levanta; te mueves, se mueve)
// y baila o celebra contigo. Es liviano a propósito para el TV:
//  · Solo se calcula cuando llega un dato del celular (~25 veces por segundo), no en cada cuadro.
//  · Por cuadro solo se mezclan unos 15 giros de hueso.
//  · El juego decide cuánto manda la cámara (brazos, tronco, piernas), así no pelea con las animaciones.
import * as THREE from 'three';

// Índices del mensaje del celular:
// 0 nariz · 1-2 hombros (izq, der) · 3-4 codos · 5-6 muñecas · 7-8 caderas · 9-10 rodillas · 11-12 tobillos · 13-14 orejas
// 15-16 dedos índice · 17-18 pulgares · 19-20 puntas de los pies · 21-22 meñiques · 23-24 talones
// (los celulares viejos mandan solo los primeros)
const NPTS = 25;
const SWAP = [0, 2, 1, 4, 3, 6, 5, 8, 7, 10, 9, 12, 11, 14, 13, 16, 15, 18, 17, 20, 19, 22, 21, 24, 23];
// Huesos que se miden: [de, a, largo típico en metros]. Cada persona tiene los suyos: se aprenden solos mientras juega
const SEG = [[1, 3, 0.28], [3, 5, 0.25], [2, 4, 0.28], [4, 6, 0.25], [7, 9, 0.40], [9, 11, 0.38], [8, 10, 0.40], [10, 12, 0.38]];
const PARENT = {}; SEG.forEach((s) => (PARENT[s[1]] = s[0])); [[15, 5], [16, 6], [17, 5], [18, 6], [21, 5], [22, 6], [19, 11], [20, 12], [23, 11], [24, 12]].forEach(([c, p]) => (PARENT[c] = p));

// Filtro "One Euro": quieto no tiembla, rápido no se atrasa
class OneEuro {
  constructor(minCut = 0.9, beta = 1.6, dCut = 1.2) { this.minCut = minCut; this.beta = beta; this.dCut = dCut; this.x = null; this.dx = 0; this.t = 0; }
  static a(cut, dt) { const r = 2 * Math.PI * cut * dt; return r / (r + 1); }
  f(x, t) {
    if (this.x === null) { this.x = x; this.t = t; return x; }
    const dt = Math.max(1e-3, (t - this.t) / 1000); this.t = t;
    const dx = (x - this.x) / dt; this.dx += OneEuro.a(this.dCut, dt) * (dx - this.dx);
    const cut = this.minCut + this.beta * Math.abs(this.dx); this.x += OneEuro.a(cut, dt) * (x - this.x); return this.x;
  }
}
const SUAVE = 45;
const LEAD = 0.045, ADEL = [2, 5, 60, 20], _ex = new THREE.Quaternion(), _ey = new THREE.Quaternion();   // [rad/s desde donde se adelanta, donde se adelanta del todo, tope ms, ms de más]
const VA = { leftUpperArm: 1, leftLowerArm: 1, rightUpperArm: 1, rightLowerArm: 1 };   // segundos que se adelanta el movimiento
const V = () => new THREE.Vector3();
const REST = {
  leftUpperArm: new THREE.Vector3(1, 0, 0), leftLowerArm: new THREE.Vector3(1, 0, 0), leftHand: new THREE.Vector3(1, 0, 0),
  rightUpperArm: new THREE.Vector3(-1, 0, 0), rightLowerArm: new THREE.Vector3(-1, 0, 0), rightHand: new THREE.Vector3(-1, 0, 0),
  leftUpperLeg: new THREE.Vector3(0, -1, 0), leftLowerLeg: new THREE.Vector3(0, -1, 0), rightUpperLeg: new THREE.Vector3(0, -1, 0), rightLowerLeg: new THREE.Vector3(0, -1, 0),
};
const GROUP = {
  // upperChest, cuello y clavículas quedan rectos: si no, la animación de base los deja torcidos y los brazos no coinciden
  spine: ['spine', 'chest', 'upperChest', 'neck'], head: ['head'],
  arms: ['leftShoulder', 'rightShoulder', 'leftUpperArm', 'leftLowerArm', 'leftHand', 'rightUpperArm', 'rightLowerArm', 'rightHand'],
  legs: ['leftUpperLeg', 'leftLowerLeg', 'leftFoot', 'rightUpperLeg', 'rightLowerLeg', 'rightFoot'],
  armL: ['leftShoulder', 'leftUpperArm', 'leftLowerArm', 'leftHand'], armR: ['rightShoulder', 'rightUpperArm', 'rightLowerArm', 'rightHand'],
};
const ALL = ['hips'].concat(GROUP.spine, GROUP.head, GROUP.arms, GROUP.legs);   // armL/armR son partes de arms
const qI = new THREE.Quaternion();
// Eje de la bisagra (codo, rodilla) con el cuerpo en reposo: con él el brazo no solo apunta bien, también queda bien girado
const HINGE = { leftUpperArm: new THREE.Vector3(0, -1, 0), rightUpperArm: new THREE.Vector3(0, 1, 0), leftUpperLeg: new THREE.Vector3(1, 0, 0), rightUpperLeg: new THREE.Vector3(1, 0, 0) };
const _m1 = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
/** Giro que lleva (dirección r, eje rh) a (dirección d, eje h) */
function frameQ(r, rh, d, h) {
  _y.copy(rh).addScaledVector(r, -rh.dot(r)).normalize(); _z.crossVectors(r, _y); _m1.makeBasis(r, _y, _z);
  const y = h.clone().addScaledVector(d, -h.dot(d)).normalize(), z = new THREE.Vector3().crossVectors(d, y); _m2.makeBasis(d, y, z);
  return new THREE.Quaternion().setFromRotationMatrix(_m2.multiply(_m1.transpose()));
}
const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const HANDX = new THREE.Vector3(0, 0, 1), FOOT = new THREE.Vector3(0, 0, 1);
// Resuelve los giros de los huesos a partir de puntos 3D (X izquierda del avatar, Y arriba, Z adelante)
function solve(P, vis, out) {
  const mid = (a, b) => V().addVectors(P[a], P[b]).multiplyScalar(0.5);
  // marco de la cadera: todo se mide respecto a la cadera, así no importa cómo esté puesto el celular
  const hx = V().subVectors(P[7], P[8]).normalize(), up0 = V().subVectors(mid(1, 2), mid(7, 8)).normalize();
  const hz = V().crossVectors(hx, up0).normalize(), hy = V().crossVectors(hz, hx).normalize();
  const Hq = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(hx, hy, hz)), Hi = Hq.clone().invert();
  const loc = (v) => v.clone().applyQuaternion(Hi);
  const sx = loc(V().subVectors(P[1], P[2])).normalize(), sup = loc(V().subVectors(mid(1, 2), mid(7, 8))).normalize();
  const sz = V().crossVectors(sx, sup).normalize(), sy = V().crossVectors(sz, sx).normalize();
  const C = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(sx, sy, sz));
  const half = new THREE.Quaternion().slerp(C, 0.5); out.spine.copy(half); out.chest.copy(half);
  // cuando se ven las piernas la cadera entera gira y se inclina contigo; si no, esa inclinación va en la columna (columna2)
  out.hips.copy(Hq); const ay = qI.angleTo(out.hips); if (ay > 1.9) out.hips.slerp(qI, 1 - 1.9 / ay); out.spine2.copy(half);
  const tilt = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), up0.clone().setZ(up0.z * 0.5).normalize());
  out.spine.premultiply(new THREE.Quaternion().slerp(tilt, 0.6));
  const ok = (i) => vis[i] > 0.35;
  const limb = (a, b, c, d, up, low, hand, parentW, pinky) => {
    if (!ok(a) || !ok(b)) return;
    const ip = parentW.clone().invert(), d1 = loc(V().subVectors(P[b], P[a])).normalize().applyQuaternion(ip);
    const q1 = new THREE.Quaternion().setFromUnitVectors(REST[up], d1), seeC = ok(c);
    if (seeC) {
      // el plano en que se dobla el codo (o la rodilla) dice cómo está girado el brazo; casi estirado no se sabe y manda el giro mínimo
      const dl = loc(V().subVectors(P[c], P[b])).normalize().applyQuaternion(ip), h = V().crossVectors(d1, dl), bend = h.length();
      if (bend > 0.12) q1.slerp(frameQ(REST[up], HINGE[up], d1, h.divideScalar(bend)), ss(0.15, 0.5, bend));
    }
    out[up].copy(q1);
    if (!seeC) return;
    const w1 = parentW.clone().multiply(q1);
    const d2 = loc(V().subVectors(P[c], P[b])).normalize().applyQuaternion(w1.clone().invert());
    const q2 = new THREE.Quaternion().setFromUnitVectors(REST[low], d2); out[low].copy(q2);
    if (!hand || !d || !ok(d)) return;
    const w2i = w1.clone().multiply(q2).invert();
    if (pinky && ok(pinky)) {   // mano completa: hacia dónde apunta y hacia dónde mira la palma
      const mid2 = V().addVectors(P[d], P[pinky]).multiplyScalar(0.5), d3 = loc(mid2.sub(P[c])).normalize().applyQuaternion(w2i), ac = loc(V().subVectors(P[d], P[pinky])).normalize().applyQuaternion(w2i);
      if (V().crossVectors(d3, ac).length() > 0.35) { const q3 = frameQ(REST[hand], HANDX, d3, ac); if (qI.angleTo(q3) < 2.2) { out[hand].copy(q3).slerp(qI, 0.25); return; } }
    }
    const d3 = loc(V().subVectors(P[d], P[c])).normalize().applyQuaternion(w2i);
    out[hand].setFromUnitVectors(REST[hand], d3).slerp(qI, 0.35);
  };
  limb(1, 3, 5, 15, 'leftUpperArm', 'leftLowerArm', 'leftHand', C, 21); limb(2, 4, 6, 16, 'rightUpperArm', 'rightLowerArm', 'rightHand', C, 22);
  limb(7, 9, 11, 19, 'leftUpperLeg', 'leftLowerLeg', null, qI); limb(8, 10, 12, 20, 'rightUpperLeg', 'rightLowerLeg', null, qI);
  // pies: la punta respecto al talón (así se ven las patadas y las puntas de pie)
  [['left', 11, 19, 23], ['right', 12, 20, 24]].forEach(([sd, an, toe, heel]) => {
    const f = out[sd + 'Foot']; if (!ok(an) || !ok(toe) || !ok(heel) || vis[toe] < 0.5) { f.identity(); return; }
    const W = out[sd + 'UpperLeg'].clone().multiply(out[sd + 'LowerLeg']).invert();
    const d = loc(V().subVectors(P[toe], P[heel])).normalize().applyQuaternion(W); f.setFromUnitVectors(FOOT, d); if (qI.angleTo(f) > 1.1) f.slerp(qI, 1 - 1.1 / qI.angleTo(f));
  });
  // cabeza: hacia dónde mira la nariz respecto a las orejas
  if (vis[0] > 0.5 && vis[13] > 0.3 && vis[14] > 0.3) {
    const fw = loc(V().subVectors(P[0], mid(13, 14))).normalize().applyQuaternion(C.clone().invert());
    const yaw = Math.atan2(fw.x, fw.z) * 0.8, pitch = Math.asin(Math.max(-1, Math.min(1, -fw.y))) * 0.6 - 0.15;
    out.head.setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
  }
}

export class Espejo {
  constructor() {
    this.f = Array.from({ length: NPTS * 3 }, () => new OneEuro());
    this.P = Array.from({ length: NPTS }, V); this.vis = new Float32Array(NPTS); this.at = 0; this.ok = false; this.seq = 0;
    this.T = { 0: {}, 1: {} }; this.solved = { 0: -1, 1: -1 };
    [0, 1].forEach((m) => ALL.forEach((b) => (this.T[m][b] = new THREE.Quaternion())));
    [0, 1].forEach((m) => { this.T[m].spine2 = new THREE.Quaternion(); }); this.ant = { 0: {}, 1: {} }; this.recto = new THREE.Quaternion(); this.arr = V(); this.fre = 0; this.nr = 0;
    this.cur = new Map();   // por avatar: giros suavizados
    this.len = []; this.front = []; this.seg = []; this.calib = 0; this.seenT = new Float64Array(NPTS); this.sc = 0; this.lastTs = 0; this.still = 0;
    this.cx0 = null; this.cx = 0; this.hip0 = null; this.gestos = []; this.energia = 0; this.liftT = 0; this.hands = { l: false, r: false }; this.handsUp = 0;
  }
  /** Une lo que mejor sabe cada fuente: la imagen (posición exacta a lo ancho y alto) y el modelo 3D (hacia adelante o atrás).
   *  La profundidad sale del largo real de tus huesos: si el brazo se ve más corto, es que apunta a la cámara. */
  fuse(l, w, n, asp) {
    if (!w) return null;
    const W = []; for (let i = 0; i < n; i++) W[i] = w[i] ? V().set(w[i][0], -w[i][1], -w[i][2]) : null;
    if (!asp || !(l[1] && l[2] && l[7] && l[8])) return W;
    const img = (i) => [l[i][0] * asp, -l[i][1]], good = (i) => l[i] && l[i][2] > 0.6 && W[i];
    // escala: metros por unidad de imagen, con los tramos que se ven bien
    const r = []; [[1, 7], [2, 8], [1, 8], [2, 7], [7, 9], [8, 10], [9, 11], [10, 12]].forEach(([a, b]) => { if (!good(a) || !good(b)) return; const p = img(a), q = img(b), di = Math.hypot(p[0] - q[0], p[1] - q[1]), dw = Math.hypot(W[a].x - W[b].x, W[a].y - W[b].y); if (di > 0.04 && dw > 0.08) r.push(dw / di); });
    if (r.length < 2) return W;
    r.sort((a, b) => a - b); const m = r[r.length >> 1]; this.sc = this.sc ? this.sc + (m - this.sc) * 0.12 : m;
    // La cámara ve en perspectiva: lo que está adelante se ve más grande y más afuera. Con la distancia a la persona cada punto es un
    // rayo, y el codo está donde ese rayo queda justo a un brazo de distancia del hombro
    const f = 0.72 * Math.max(1, asp), D = Math.max(1, this.sc * f), A = {};
    const ray = (i) => [(l[i][0] - 0.5) * asp, 0.5 - l[i][1]];
    [1, 2, 7, 8].forEach((i) => { const [u, v] = ray(i), z = W[i] ? W[i].z : 0, q = (D - z) / f; A[i] = V().set(u * q, v * q, z); });
    SEG.forEach(([a, b, typ], k) => {
      if (!A[a] || !W[a]) return;
      const raw = V().set(w[b][0] - w[a][0], w[a][1] - w[b][1], w[a][2] - w[b][2]);
      if (!good(b)) { A[b] = A[a].clone().add(raw); return; }
      let L = this.len[k] || typ;
      const [u, v] = ray(b), P0 = A[a], aa = u * u + v * v + f * f, bb = -(u * P0.x + v * P0.y + f * (D - P0.z)), cc = P0.x * P0.x + P0.y * P0.y + (D - P0.z) * (D - P0.z);
      // distancia mínima del hombro al rayo: el hueso no puede medir menos que eso (así se aprende su largo cuando está de lado)
      const near = Math.sqrt(Math.max(0, cc - bb * bb / aa)); L += (Math.max(typ * 0.75, Math.min(typ * 1.4, raw.length())) - L) * 0.008; if (near > L && near < typ * 1.4) L += (near - L) * 0.15; this.len[k] = L;
      const disc = Math.sqrt(Math.max(0, bb * bb - aa * (cc - L * L))), front = this.front[k] = this.front[k] === undefined ? raw.z > 0 : raw.z > (this.front[k] ? -0.035 : 0.035);
      const q = (-bb + (front ? -disc : disc)) / aa, B = V().set(u * q, v * q, D - f * q), s2 = B.clone().sub(P0);
// Brazo casi de lado: ahí un milímetro de más cambia mucho la profundidad; manda la imagen y la profundidad la da el modelo 3D
      const qa = (D - P0.z - raw.z) / f, side = V().set(u * qa - P0.x, v * qa - P0.y, raw.z).setLength(L), in3d = ss(0.3, 0.65, Math.min(Math.abs(s2.z), Math.abs(raw.z) * 1.5) / L);
      s2.lerp(side, 1 - in3d).lerp(raw.setLength(L), 0.12).setLength(L);
      A[b] = P0.clone().add(s2);
      const mv = W[a].clone().add(s2).sub(W[b]); W[b].add(mv);
      if (b === 5 || b === 6 || b === 11 || b === 12) for (const c in PARENT) if (PARENT[c] === b && W[c]) W[c].add(mv);   // manos y pies viajan con su muñeca y su tobillo
    });
    return W;
  }
  // d = mensaje del celular {t:'p', ts, l:[[x,y,vis]...], w:[[x,y,z]...]}
  feed(d) {
    if (!d || !d.l) { this.ok = false; return; }
    const t = d.ts || performance.now(), l = d.raw && d.raw.length === d.l.length ? d.raw.map((q, i) => (q && q[2] >= 0.45 && d.l[i] && Math.hypot(q[0] - d.l[i][0], q[1] - d.l[i][1]) < 0.3 ? q : d.l[i])) : d.l, w = d.w, n = Math.min(NPTS, l.length);
    // Un dato repetido o que llegó atrasado por la red no se usa (hacía vibrar los brazos)
    if (this.lastTs && t <= this.lastTs && this.lastTs - t < 3000) return;
    const gap = t - (this.lastTs || 0); this.lastTs = t;
    if (gap > 600) this.f.forEach((q) => { q.x = null; q.dx = 0; });
    const W = this.fuse(l, w, n, d.a || 0);
    // El celular casi siempre queda recostado: la primera vez que estás quieto y de pie se mide su inclinación y se corrige
    if (W && W[1] && W[2] && W[7] && W[8] && Math.min(l[1][2], l[2][2], l[7][2], l[8][2]) > 0.5) {
      const up = V().addVectors(W[1], W[2]).sub(W[7]).sub(W[8]).normalize(), qx = V().subVectors(W[1], W[2]), yaw = Math.atan2(-qx.z, qx.x), pie = W[11] && W[12] && l[11][2] > 0.5 && l[12][2] > 0.5 ? V().addVectors(W[7], W[8]).sub(W[11]).sub(W[12]).normalize() : up;
      const rec = pie.angleTo(up) < 0.22 && up.y > 0.8 && Math.abs(yaw) < 0.45, qui = this.pup && this.pup.angleTo(up) < 0.06; this.pup = up;
      if (rec && qui && this.nr < 45) { this.nr++; const k = 1 / Math.min(this.nr, 20); this.arr.lerp(V().addVectors(up, pie).normalize(), k); this.fre += (yaw - this.fre) * k; if (this.nr >= 6) this.recto.setFromEuler(new THREE.Euler(0, -Math.max(-0.35, Math.min(0.35, this.fre)), 0)).multiply(new THREE.Quaternion().setFromUnitVectors(this.arr.clone().normalize(), _y.set(0, 1, 0))); }
      for (let i = 0; i < n; i++) if (W[i]) W[i].applyQuaternion(this.recto);
    }
    for (let i = 0; i < n; i++) {
      const v = l[i] ? l[i][2] : 0; if (!W || !W[i]) { this.vis[i] = v; continue; }
      // Punto tapado (la mano pasa por detrás): conserva su lugar respecto al hueso anterior hasta medio segundo
      const par = PARENT[i];
      if (v < 0.4 && par !== undefined && this.seg[i] && t - this.seenT[i] < 500) { W[i].copy(W[par]).add(this.seg[i]); this.vis[i] = 0.4; }
      else { this.vis[i] = v; if (v >= 0.4) { this.seenT[i] = t; if (par !== undefined) (this.seg[i] || (this.seg[i] = V())).subVectors(W[i], W[par]); } }
      const F = this.f, q = this.P[i];
      q.set(F[i * 3].f(W[i].x, t), F[i * 3 + 1].f(W[i].y, t), F[i * 3 + 2].f(W[i].z, t));
      // Se adelanta lo que tarda en llegar el dato: en los golpes rápidos el avatar no va detrás de ti
const sp = Math.hypot(F[i * 3].dx, F[i * 3 + 1].dx, F[i * 3 + 2].dx), k = LEAD * ss(0.5, 1.6, sp); if (k > 0) q.add(_y.set(F[i * 3].dx, F[i * 3 + 1].dx, F[i * 3 + 2].dx).multiplyScalar(Math.min(k, 0.14 / sp)));
    }
    for (let i = n; i < NPTS; i++) this.vis[i] = 0;
    // posición en la imagen: moverse a los lados y saltar/agacharse
    if (l[7] && l[8] && l[1] && l[2] && l[7][2] > 0.4 && l[8][2] > 0.4) {
      const hy = (l[7][1] + l[8][1]) / 2, sy = (l[1][1] + l[2][1]) / 2, torso = Math.max(0.05, hy - sy);
      const cx = 0.5 - (l[7][0] + l[8][0]) / 2;   // tu derecha = positivo (como te ves en un espejo)
      // El punto de partida se toma cuando estás quieto y de pie (antes, si llegabas caminando, todo quedaba corrido)
      if (this.cx0 === null) this.cx0 = cx;
      if (this.calib < 12) { const mv = Math.abs(cx - (this.pcx ?? cx)) + Math.abs(hy - (this.phy ?? hy)); this.pcx = cx; this.phy = hy; if (mv < 0.012) { this.calib++; this.cx0 += (cx - this.cx0) * 0.35; if (this.hip0 !== null) this.hip0 += (hy - this.hip0) * 0.35; } }
      this.cx = (cx - this.cx0) / torso * 0.55;   // metros aprox. (el torso mide ~0,55 m)
      if (this.hip0 === null) this.hip0 = hy;
      const up = (this.hip0 - hy) / torso; if (Math.abs(up) < 0.08) this.hip0 += (hy - this.hip0) * 0.02;
      this.liftT = up;
      // manos arriba: la muñeca por encima de la nariz
      const nose = l[0] && l[0][2] > 0.4 ? l[0][1] : sy - torso * 0.5;
      this.hands = { l: !!(l[5] && l[5][2] > 0.4 && l[5][1] < nose), r: !!(l[6] && l[6][2] > 0.4 && l[6][1] < nose) };
    }
    this.fiesta(l, t, n);
    this.at = performance.now(); this.seq++;
    this.ok = !!w && this.vis[1] > 0.5 && this.vis[2] > 0.5 && this.vis[7] > 0.4 && this.vis[8] > 0.4;
  }
  /** Qué tanto te mueves (0 a 1) y qué gesto acabas de hacer: con eso el juego responde a tu celebración */
  fiesta(l, t, n) {
    const F = this.f, P = this.P, v = (i) => Math.hypot(F[i * 3].dx, F[i * 3 + 1].dx, F[i * 3 + 2].dx), e = Math.max(0, Math.min(1, ((v(5) + v(6)) * 0.35 + (v(9) + v(10)) * 0.5 - 0.35) / 2.2)), dt = Math.min(0.2, (t - (this.ft || t)) / 1000); this.ft = t;
    this.energia = (this.energia || 0) + (e - (this.energia || 0)) * Math.min(1, dt * (e > (this.energia || 0) ? 6 : 1.6));
    const ok = (...q) => q.every((i) => this.vis[i] > 0.45); if (!ok(1, 2, 5, 6, 7, 8)) return;
    const T = this.gt || (this.gt = {}), di = (nombre, si, seg = 0, pausa = 1.6) => { const g = T[nombre] || (T[nombre] = { k: 0, z: -9 }); g.k = si ? g.k + dt : 0; if (si && g.k >= seg && t / 1000 - g.z > pausa && !g.fue) { g.z = t / 1000; g.fue = 1; this.gestos.push(nombre); if (this.gestos.length > 6) this.gestos.shift(); } if (!si) g.fue = 0; };
    const sh = (P[1].y + P[2].y) / 2, cab = P[0].y || sh + 0.2, L = P[5], R = P[6], mx = Math.hypot(L.x - R.x, L.y - R.y, L.z - R.z), co = ok(3, 4);
    const salta = this.liftT > 0.24; if (salta && !this.enAire) { this.enAire = 1; this.picoS = 0; } if (this.enAire) { this.picoS = Math.max(this.picoS, this.liftT); if (this.liftT < 0.08) { this.enAire = 0; } } di('salto', salta, 0, 0.7);
    di('corazon', mx < 0.3 && L.y > cab + 0.08 && R.y > cab + 0.08 && co && Math.abs(P[3].x - P[4].x) > 0.38, 0.35); di('brazos', L.y > cab + 0.05 && R.y > cab + 0.05 && mx > 0.36, 0.25);
    di('avion', Math.abs(L.y - sh) < 0.16 && Math.abs(R.y - sh) < 0.16 && mx > 1.05, 0.4); di('fuerza', co && Math.abs(P[3].y - sh) < 0.17 && Math.abs(P[4].y - sh) < 0.17 && L.y > P[3].y + 0.13 && R.y > P[4].y + 0.13 && mx > 0.5 && L.y < cab + 0.12, 0.35);
    di('puno', (R.y > cab + 0.12) !== (L.y > cab + 0.12) && Math.max(v(5), v(6)) > 1.2, 0, 1.2); di('agachado', this.liftT < -0.45, 0.25);
    const yaw = Math.abs(Math.atan2(-(P[1].z - P[2].z), P[1].x - P[2].x)); di('giro', yaw > 1.35, 0, 2);
    // palmas: las manos se juntan y se separan varias veces seguidas
    const cerca = mx < 0.17; if (cerca && !this.pal) { this.pal = 1; this.pals = (this.pals || []).filter((q) => t - q < 1300).concat(t); } if (mx > 0.26) this.pal = 0; di('aplauso', cerca && (this.pals || []).length >= 3 && L.y < cab + 0.4, 0, 2.2);
  }
  fresh() { return this.ok && performance.now() - this.at < 700; }
  recenter() { this.nr = 0; this.cx0 = null; this.hip0 = null; this.calib = 0; this.pcx = this.phy = undefined; }
  /** Entre un dato y otro (y mientras viaja por la red) el hueso sigue con la velocidad que llevaba: en los movimientos rápidos va contigo y no detrás */
  adelanta(m, b) {
    const A = this.ant[m][b], T = this.T[m][b]; if (!A) return T; const an = A.angleTo(T), v = an / this.dT * 1000, k = ss(ADEL[0], ADEL[1], v); if (k <= 0 || an > 1.2) return T;
    const f = Math.min(ADEL[2], performance.now() - this.at + ADEL[3]) / this.dT * k, q = _ex.copy(A).invert().multiply(T); if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
    const h = Math.acos(Math.min(1, q.w)), s0 = Math.sin(h); if (s0 < 1e-4) return T; const h2 = Math.min(0.5, h * f), z = Math.sin(h2) / s0; q.set(q.x * z, q.y * z, q.z * z, Math.cos(h2)); return _ey.copy(T).multiply(q);
  }
  target(mirror) {
    const m = mirror ? 1 : 0;
    if (this.solved[m] !== this.seq) {
      this.solved[m] = this.seq; const A = this.ant[m]; ALL.forEach((b) => (A[b] || (A[b] = new THREE.Quaternion())).copy(this.T[m][b])); this.dT = Math.max(12, Math.min(90, this.lastTs - (this.tT || 0))); this.tT = this.lastTs;
      if (!mirror) solve(this.P, this.vis, this.T[0]);
      else { const P = SWAP.map((j) => this.P[j].clone().setX(-this.P[j].x)), vis = SWAP.map((j) => this.vis[j]); solve(P, vis, this.T[1]); }
    }
    return this.T[m];
  }
  // Aplica tu pose al avatar DESPUÉS de su animación.
  // w: cuánto manda la cámara por grupo, ej. { arms: 1, spine: 0.6, head: 1, legs: 0 }
  // mirror: true si el avatar te mira de frente (como un espejo); false si lo ves de espaldas.
  apply(av, dt, w = {}, mirror = false) {
    if (!av) return false;
    const fresh = this.fresh();
    let st = this.cur.get(av); if (!st) { st = { k: 0, q: {} }; ALL.forEach((b) => (st.q[b] = new THREE.Quaternion())); this.cur.set(av, st); }
    // entra y sale suave: si dejas de verte, el avatar vuelve a su animación sin saltos
    st.k += ((fresh ? 1 : 0) - st.k) * (1 - Math.exp(-dt * 6));
    if (st.k < 0.01) return false;
    const T = fresh ? this.target(mirror) : null, a = 1 - Math.exp(-dt * SUAVE), N = av.humanoid.getNormalizedBoneNode;
    // piernas: solo si se ven rodillas y tobillos (si el celular te corta por la cintura, siguen con su animación)
    const see = Math.min(this.vis[9], this.vis[10], this.vis[11], this.vis[12]) > 0.45 && Math.min(this.vis[7], this.vis[8]) > 0.5 ? 1 : 0;
    st.legs = (st.legs || 0) + (see - (st.legs || 0)) * (1 - Math.exp(-dt * 5));
    // la cadera solo gira si las piernas también copian (si no, los pies patinarían)
    const kh = (w.hips === undefined ? w.legs || 0 : w.hips) * st.k * st.legs; if (T) { st.q.hips.slerp(T.hips, a); this._sp = this._sp || new THREE.Quaternion(); this._sp.copy(T.spine).slerp(T.spine2, Math.min(1, kh)); }
    if (kh > 0.001) { const h = N('hips'); if (h) h.quaternion.slerp(st.q.hips, kh); }
    for (const g in GROUP) {
      const k = (w[g] || 0) * st.k * (g === 'legs' ? st.legs : 1); if (k <= 0.001) continue;
      for (const b of GROUP[g]) { const n = N(b); if (!n) continue; if (T && VA[b]) st.q[b].slerp(this.adelanta(mirror ? 1 : 0, b), a); else if (T) st.q[b].slerp(b === 'spine' ? this._sp : T[b], a); n.quaternion.slerp(st.q[b], k); }
      if (g === 'legs' && w.ground !== false) this.plant(av, N, k);
    }
    return true;
  }
  /** Pies en el piso: al doblar las rodillas baja la cadera (si no, el avatar quedaba flotando) */
  plant(av, N, k) {
    let L = av._legs; if (!L) { const R = av.humanoid.getRawBoneNode, p = (n) => { const o = R(n), v = V(); if (o) o.getWorldPosition(v); return v; }; av.scene.updateMatrixWorld(true); const s = V(); av.scene.getWorldScale(s); L = av._legs = { u: p('leftUpperLeg').distanceTo(p('leftLowerLeg')) / s.y, l: p('leftLowerLeg').distanceTo(p('leftFoot')) / s.y }; }
    const reach = (sd) => { const q = N('hips').quaternion.clone().multiply(N(sd + 'UpperLeg').quaternion), a = V().set(0, -1, 0).applyQuaternion(q).y * L.u; return a + V().set(0, -1, 0).applyQuaternion(q.multiply(N(sd + 'LowerLeg').quaternion)).y * L.l; };
    const h = N('hips'); if (h) h.position.y -= Math.max(0, L.u + L.l + Math.min(reach('left'), reach('right'))) * k;
  }
  // desplazamiento lateral (m) y salto/agachada (en torsos) suavizados, para mover el cuerpo entero
  get side() { return this.fresh() ? this.cx : 0; }
  get lift() { return this.fresh() ? this.liftT : 0; }
}

// ---------- Bailes y celebraciones hechos con poses (sin archivos extra) ----------
// Cada paso dice hacia dónde apuntan brazo y antebrazo (X = izquierda del avatar, Y arriba, Z adelante)
const dv = (x, y, z) => new THREE.Vector3(x, y, z).normalize();
const STEPS = {
  // brazos arriba con saltitos
  festejo: (u) => { const s = Math.sin(u * Math.PI * 2); return { L: [dv(0.45, 0.9, 0.1), dv(0.2, 1, 0)], R: [dv(-0.45, 0.9, 0.1), dv(-0.2, 1, 0)], bob: Math.abs(s) * 0.06, sway: 0, twist: 0, knee: Math.abs(s) * 0.5 }; },
  // ola de un lado a otro
  ola: (u) => { const s = Math.sin(u * Math.PI * 2); return { L: [dv(0.9, 0.35 + s * 0.4, 0.1), dv(0.6, 0.8 + s * 0.3, 0)], R: [dv(-0.9, 0.35 - s * 0.4, 0.1), dv(-0.6, 0.8 - s * 0.3, 0)], bob: 0.02, sway: s * 0.12, twist: 0, knee: 0.15 + Math.abs(s) * 0.2 }; },
  // disco: un brazo arriba en diagonal y el otro abajo, cambiando
  disco: (u) => { const a = Math.floor(u * 2) % 2 === 0; return { L: a ? [dv(0.6, 0.8, 0.15), dv(0.5, 0.9, 0.1)] : [dv(0.5, -0.6, 0.4), dv(-0.2, -0.6, 0.7)], R: a ? [dv(-0.5, -0.6, 0.4), dv(0.2, -0.6, 0.7)] : [dv(-0.6, 0.8, 0.15), dv(-0.5, 0.9, 0.1)], bob: 0.03, sway: a ? 0.1 : -0.1, twist: a ? 0.2 : -0.2, knee: 0.3 }; },
  // robot
  robot: (u) => { const k = Math.floor(u * 4) % 4, up = k % 2 === 0; return { L: [dv(0.95, 0, up ? 0.3 : -0.1), up ? dv(0, 1, 0.1) : dv(0, -1, 0.3)], R: [dv(-0.95, 0, up ? -0.1 : 0.3), up ? dv(0, -1, 0.3) : dv(0, 1, 0.1)], bob: 0, sway: 0, twist: (k - 1.5) * 0.12, knee: 0.1 }; },
  // salsa: pasito con caderas y brazos doblados
  salsa: (u) => { const s = Math.sin(u * Math.PI * 2), c = Math.cos(u * Math.PI * 2); return { L: [dv(0.7, -0.5, 0.5), dv(0.1, 0.4 + s * 0.3, 0.9)], R: [dv(-0.7, -0.5, 0.5), dv(-0.1, 0.4 - s * 0.3, 0.9)], bob: Math.abs(c) * 0.03, sway: s * 0.16, twist: s * 0.25, knee: 0.25 + Math.abs(s) * 0.25 }; },
  // aplausos encima de la cabeza
  aplauso: (u) => { const o = (Math.sin(u * Math.PI * 8) + 1) * 0.5; return { L: [dv(0.55, 0.8, 0.25), dv(-0.2 - o * 0.4, 0.9, 0.2)], R: [dv(-0.55, 0.8, 0.25), dv(0.2 + o * 0.4, 0.9, 0.2)], bob: o * 0.02, sway: 0, twist: 0, knee: 0.15 }; },
};
export const DANCES = Object.keys(STEPS);
// ---- Celebraciones de campeón y gestos de las cinemáticas. beats: cuánto dura el paso completo.
// legs: [muslo, rodilla, abrir] por pierna · hy: sube o baja la cadera (en alturas de cadera) · spin/flip: vuelta completa del cuerpo
const _u = (u, a, b) => { const k = Math.max(0, Math.min(1, (u - a) / (b - a))); return k * k * (3 - 2 * k); };
const _arc = (u, a, b) => (u <= a || u >= b ? 0 : Math.sin((u - a) / (b - a) * Math.PI));
const UPS = [dv(0.42, 0.9, 0.12), dv(0.15, 1, 0)], UPD = [dv(-0.42, 0.9, 0.12), dv(-0.15, 1, 0)];
const mk = (beats, f) => { f.beats = beats; return f; };
Object.assign(STEPS, {
  // toma impulso, salta girando y cae flexionado con los brazos arriba
  saltogiro: mk(4, (u) => { const c = _arc(u, 0, 0.3), j = _arc(u, 0.22, 0.68), l = _arc(u, 0.64, 0.86), up = _u(u, 0.18, 0.34); return { L: up > 0.5 ? UPS : [dv(0.5, -0.8, -0.4), dv(0.2, -0.6, -0.6)], R: up > 0.5 ? UPD : [dv(-0.5, -0.8, -0.4), dv(-0.2, -0.6, -0.6)], bob: 0, sway: 0, twist: 0, knee: 0, hy: j * 0.95 - c * 0.22 - l * 0.24, spin: _u(u, 0.24, 0.66), legs: { L: [-0.15 - c * 0.9 - l * 0.9 - j * 0.7, 0.2 + c * 1.5 + l * 1.5 + j * 1.2, 0.08], R: [-0.15 - c * 0.9 - l * 0.9 - j * 0.35, 0.2 + c * 1.5 + l * 1.5 + j * 0.6, 0.08] } }; }),
  // voltereta hacia atrás
  mortal: mk(4, (u) => { const c = _arc(u, 0, 0.3), j = _arc(u, 0.22, 0.7), l = _arc(u, 0.66, 0.88), up = _u(u, 0.1, 0.3); return { L: up > 0.5 && u < 0.4 ? UPS : [dv(0.7, -0.1 + l * 0.5, 0.6), dv(0.2, 0.2, 0.9)], R: up > 0.5 && u < 0.4 ? UPD : [dv(-0.7, -0.1 + l * 0.5, 0.6), dv(-0.2, 0.2, 0.9)], bob: 0, sway: 0, twist: 0, knee: 0, hy: j * 1.35 - c * 0.24 - l * 0.24, flip: _u(u, 0.28, 0.66), legs: { L: [-0.15 - c * 0.9 - l * 0.9 - j * 1.6, 0.2 + c * 1.5 + l * 1.5 + j * 1.9, 0.05], R: [-0.15 - c * 0.9 - l * 0.9 - j * 1.6, 0.2 + c * 1.5 + l * 1.5 + j * 1.9, 0.05] } }; }),
  // ¡Sí! puño que baja con fuerza, dos veces
  puno: mk(2, (u) => { const k = u < 0.28 ? 1 - _u(u, 0.0, 0.28) * 0 : 1, d = _u(u, 0.28, 0.42) - _u(u, 0.8, 1); return { L: [dv(0.6, -0.8, 0.1), dv(0.1, 0.3, 0.9)], R: [dv(-0.55, 0.7 - d * 1.35, 0.35 * k), dv(-0.15, 1 - d * 0.55, 0.3 + d * 0.5)], bob: 0, sway: -0.04 - d * 0.05, twist: 0.12 - d * 0.35, knee: 0.15 + d * 0.55, nod: d * 0.22 }; }),
  // músculos: los dos bíceps y luego uno y otro
  flex: mk(4, (u) => { const s = u < 0.5 ? 0 : u < 0.75 ? 1 : -1, p = Math.abs(Math.sin(u * Math.PI * 8)) * 0.06; return { L: [dv(0.95, 0.25 + p + (s > 0 ? 0.25 : 0), 0.1), s < 0 ? dv(0.5, -0.8, 0.3) : dv(-0.3, 1, 0.05)], R: [dv(-0.95, 0.25 + p + (s < 0 ? 0.25 : 0), 0.1), s > 0 ? dv(-0.5, -0.8, 0.3) : dv(0.3, 1, 0.05)], bob: 0, sway: s * 0.12, twist: s * 0.3, knee: 0.2 + p * 2 }; }),
  // avioncito: brazos abiertos, se ladea a un lado y al otro con pasitos
  avion: mk(4, (u) => { const s = Math.sin(u * Math.PI * 2), st = Math.sin(u * Math.PI * 8); return { L: [dv(1, 0.05 - s * 0.45, 0), dv(1, 0.05 - s * 0.45, 0)], R: [dv(-1, 0.05 + s * 0.45, 0), dv(-1, 0.05 + s * 0.45, 0)], bob: Math.abs(st) * 0.04, sway: s * 0.24, twist: s * 0.3, knee: 0, legs: { L: [-0.2 - Math.max(0, st) * 0.6, 0.3 + Math.max(0, st) * 0.9, 0.06], R: [-0.2 - Math.max(0, -st) * 0.6, 0.3 + Math.max(0, -st) * 0.9, 0.06] } }; }),
  // de rodillas, brazos abiertos y cabeza al cielo
  rodillas: mk(6, (u) => { const k = _u(u, 0, 0.12) - _u(u, 0.9, 1), s = Math.sin(u * Math.PI * 12) * 0.05; return { L: [dv(0.9, -0.5 + k * 0.75 + s, 0.25), dv(0.7, k * 0.8 + s, 0.2)], R: [dv(-0.9, -0.5 + k * 0.75 + s, 0.25), dv(-0.7, k * 0.8 + s, 0.2)], bob: 0, sway: 0, twist: 0, knee: 0, hy: -k * 0.44, back: k * 0.3, nod: -k * 0.35, legs: { L: [-0.2 * k, 2.05 * k, 0.2 * k], R: [-0.2 * k, 2.05 * k, 0.2 * k] } }; }),
  // corazón con los brazos sobre la cabeza
  corazon: mk(4, (u) => { const s = Math.sin(u * Math.PI * 4); return { L: [dv(0.8, 0.75, 0.1), dv(-0.75, 0.75, 0.1)], R: [dv(-0.8, 0.75, 0.1), dv(0.75, 0.75, 0.1)], bob: 0.02, sway: s * 0.12, twist: 0, knee: 0.2 + Math.abs(s) * 0.2 }; }),
  // dab a un lado y al otro
  dab: mk(4, (u) => { const a = u < 0.5, k = a ? 1 : -1, g = _arc((u * 2) % 1, 0, 1) > 0.25 ? 1 : 0.3; const hi = [dv(k * 0.75 * (a ? 1 : 1), 0.65, 0.1), dv(k * 0.75, 0.65, 0.1)], lo = [dv(k * 0.35, 0.35, 0.85), dv(k * 0.9, 0.4, 0.2)]; return { L: a ? hi : lo, R: a ? lo : hi, bob: 0, sway: k * 0.1 * g, twist: k * 0.3 * g, knee: 0.35, nod: 0.35 * g }; }),
  // manda saludos al público con las dos manos
  saludo2: mk(4, (u) => { const s = Math.sin(u * Math.PI * 8), y = Math.sin(u * Math.PI * 2); return { L: [dv(0.7, 0.7, 0.1), dv(0.25 + s * 0.35, 1, 0)], R: [dv(-0.7, 0.7, 0.1), dv(-0.25 + s * 0.35, 1, 0)], bob: 0.01, sway: y * 0.06, twist: y * 0.35, knee: 0.12 }; }),
  // cumbia: pasito arrastrado, una mano arriba con la vela y la otra en la falda
  cumbia: mk(4, (u) => { const s = Math.sin(u * Math.PI * 4), c = Math.sin(u * Math.PI * 2); return { L: [dv(0.75, -0.45, 0.2 + s * 0.2), dv(0.75, -0.2 + s * 0.35, 0.4)], R: [dv(-0.55, 0.75, 0.2), dv(-0.1 + s * 0.15, 1, 0.1)], bob: Math.abs(s) * 0.02, sway: s * 0.17, twist: c * 0.45, knee: 0.22 + Math.abs(s) * 0.18, nod: -0.05 }; }),
  // champeta: rodillas abiertas, cadera rápida y brazos adelante
  champeta: mk(2, (u) => { const s = Math.sin(u * Math.PI * 4), q = Math.abs(s); return { L: [dv(0.6, -0.35 + s * 0.15, 0.75), dv(-0.15, 0.1 + s * 0.3, 1)], R: [dv(-0.6, -0.35 - s * 0.15, 0.75), dv(0.15, 0.1 - s * 0.3, 1)], bob: 0, sway: s * 0.12, twist: -s * 0.3, knee: 0, hy: -0.13 - q * 0.05, legs: { L: [-0.5 - q * 0.15, 0.95 + q * 0.25, 0.28 + s * 0.1], R: [-0.5 - q * 0.15, 0.95 + q * 0.25, 0.28 - s * 0.1] } }; }),
  // guitarra imaginaria con patada
  guitarra: mk(4, (u) => { const s = Math.sin(u * Math.PI * 16), k = _arc(u, 0.55, 0.85); return { L: [dv(0.85, -0.2, 0.45), dv(0.25, 0.35, 0.85)], R: [dv(-0.4, -0.85, 0.3), dv(0.45, 0.15 + s * 0.35, 0.8)], bob: Math.abs(s) * 0.012, sway: 0.08 - k * 0.12, twist: 0.3, knee: 0, back: 0.25 + k * 0.2, nod: s * 0.14, legs: { L: [-0.35 - k * 0.9, 0.5 - k * 0.3, 0.14], R: [-0.1, 0.35, 0.16] } }; }),
  // brazos estirados que pasan de lado a lado con la cadera al revés
  latigo: mk(2, (u) => { const s = Math.sin(u * Math.PI * 4) > 0 ? 1 : -1, z = Math.floor(u * 4) % 2 ? 0.45 : -0.35; return { L: [dv(0.25 + s * 0.65, -0.75, z), dv(0.2 + s * 0.65, -0.75, z)], R: [dv(-0.25 + s * 0.65, -0.75, z), dv(-0.2 + s * 0.65, -0.75, z)], bob: 0.01, sway: -s * 0.17, twist: 0, knee: 0.2 }; }),
  // pasos hacia atrás deslizados con hombros
  deslizado: mk(4, (u) => { const w = (u * 4) % 1, a = Math.floor(u * 4) % 2, q = Math.sin(w * Math.PI); const f = [-0.05 - q * 0.45, 0.15 + q * 0.95, 0.05], b = [0.28 - w * 0.4, 0.12, 0.05]; return { L: [dv(0.5, -0.8, a ? 0.3 : -0.3), dv(0.2, -0.5, 0.8)], R: [dv(-0.5, -0.8, a ? -0.3 : 0.3), dv(-0.2, -0.5, 0.8)], bob: 0.01, sway: (a ? 1 : -1) * 0.06, twist: (a ? 1 : -1) * 0.16, knee: 0, nod: 0.12, legs: { L: a ? f : b, R: a ? b : f } }; }),
  // baile del cohete: se agacha contando y despega
  cohete: mk(4, (u) => { const b = _u(u, 0, 0.42), j = _arc(u, 0.46, 0.86), d = b * (1 - _u(u, 0.42, 0.5)), t = Math.sin(u * 90) * 0.02 * d; return { L: [dv(0.25 + t, 0.95 - d * 0.6, 0.2 + d * 0.5), dv(-0.55 + d * 0.2, 0.85, 0.15)], R: [dv(-0.25 + t, 0.95 - d * 0.6, 0.2 + d * 0.5), dv(0.55 - d * 0.2, 0.85, 0.15)], bob: 0, sway: t, twist: 0, knee: 0, hy: j * 1.25 - d * 0.34, spin: _u(u, 0.48, 0.82) * 2, legs: { L: [-d * 1.35 - 0.05, d * 2.0 + 0.1, 0.06 + d * 0.2], R: [-d * 1.35 - 0.05, d * 2.0 + 0.1, 0.06 + d * 0.2] } }; }),
  // ---- gestos de presentación
  saluda: mk(2, (u) => { const s = Math.sin(u * Math.PI * 4); return { L: [dv(0.45, -0.85, 0.1), dv(0.15, -0.95, 0.25)], R: [dv(-0.75, 0.55, 0.15), dv(-0.15 + s * 0.4, 1, 0.1)], bob: 0.005, sway: 0.05, twist: 0.08, knee: 0.08 }; }),
  senala: mk(4, (u) => { const k = _u(u, 0.02, 0.14); return { L: [dv(0.6, -0.75, -0.15), dv(-0.3, -0.35, 0.85)], R: [dv(-0.35, -0.4 + k * 0.4, 0.4 + k * 0.6), dv(-0.15, 0.1, 1)], bob: 0, sway: -0.05, twist: 0.22, knee: 0.15, nod: 0.05 }; }),
  brazos: mk(4, (u) => { const s = Math.sin(u * Math.PI * 4) * 0.02; return { L: [dv(0.5, -0.7 + s, 0.45), dv(-0.9, 0.05, 0.45)], R: [dv(-0.5, -0.7 + s, 0.45), dv(0.9, 0.18, 0.5)], bob: 0, sway: 0, twist: -0.1, knee: 0.05, nod: -0.08 }; }),
  listo: mk(1, (u) => { const s = Math.abs(Math.sin(u * Math.PI)); return { L: [dv(0.35, -0.5, 0.7), dv(-0.25, 0.75, 0.6)], R: [dv(-0.35, -0.5, 0.7), dv(0.25, 0.75, 0.6)], bob: s * 0.03, sway: 0.03, twist: 0.15, knee: 0.3 - s * 0.15, nod: 0.08 }; }),
});
// Orden: siempre abre con algo fuerte y luego va variando, sin repetir
const ABRE = ['saltogiro', 'mortal', 'puno', 'cohete'], SIGUE = ['cumbia', 'champeta', 'guitarra', 'latigo', 'deslizado', 'cohete', 'rodillas', 'flex', 'avion', 'corazon', 'dab', 'saludo2', 'festejo', 'disco', 'salsa', 'aplauso', 'puno', 'saltogiro', 'robot'];
export const beatsDe = (s) => (STEPS[s] && STEPS[s].beats) || 2;
const tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler();
// Pone el paso de baile en el avatar (después de su animación). t en segundos, bpm del ritmo, k = cuánto se mezcla.
export function dance(av, t, style = 'festejo', k = 1, bpm = 116) {
  if (!av || k <= 0) return;
  const N = av.humanoid.getNormalizedBoneNode, beat = t * bpm / 60, step = (STEPS[style] || STEPS.festejo)(beat / beatsDe(style) % 1);
  const set = (b, q) => { const n = N(b); if (n) n.quaternion.slerp(q, k); };
  const chest = tmpQ.clone().setFromEuler(tmpE.set(0, step.twist, -step.sway * 0.8));
  set('spine', new THREE.Quaternion().setFromEuler(new THREE.Euler(-(step.back || 0) * 0.6, step.twist * 0.5, -step.sway * 0.5)));
  set('chest', new THREE.Quaternion().setFromEuler(new THREE.Euler(-(step.back || 0) * 0.4, step.twist * 0.5, -step.sway * 0.4)));
  ['upperChest', 'neck', 'leftShoulder', 'rightShoulder'].forEach((b) => set(b, qI));
  set('head', new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.1 + (step.nod || 0) + Math.sin(beat * Math.PI) * (step.nod !== undefined ? 0.03 : 0.12), -step.twist * 0.6, step.sway * 0.6)));
  [['L', 'left'], ['R', 'right']].forEach(([s, p]) => {
    const [d1, d2] = step[s], up = p + 'UpperArm', low = p + 'LowerArm';
    const q1 = new THREE.Quaternion().setFromUnitVectors(REST[up], d1.clone().applyQuaternion(chest.clone().invert()));
    const w1 = chest.clone().multiply(q1), q2 = new THREE.Quaternion().setFromUnitVectors(REST[low], d2.clone().applyQuaternion(w1.invert()));
    set(up, q1); set(low, q2);
  });
  // rodillas un poco dobladas al ritmo
  const kb = step.knee || 0;
  ['left', 'right'].forEach((p, i) => { const ph = i === 0 ? step.sway : -step.sway;
    if (step.legs) { const g = step.legs[i ? 'R' : 'L']; set(p + 'UpperLeg', new THREE.Quaternion().setFromEuler(new THREE.Euler(g[0], 0, (i ? -1 : 1) * g[2]))); set(p + 'LowerLeg', new THREE.Quaternion().setFromEuler(new THREE.Euler(g[1], 0, 0))); return; }
    set(p + 'UpperLeg', new THREE.Quaternion().setFromEuler(new THREE.Euler(-kb * 0.55, 0, ph * 0.4)));
    set(p + 'LowerLeg', new THREE.Quaternion().setFromEuler(new THREE.Euler(kb * 1.0, 0, 0))); });
  // la cadera sube y baja con el ritmo (relativo a la animación de base, que la pone en su sitio cada cuadro)
  const h = N('hips'); if (h) h.position.y += (-kb * 0.06 + step.bob) * k;
  if (h && step.hy) h.position.y += step.hy * k * (av._hy || (av._hy = Math.max(0.2, h.position.y)));
  if (h && (step.spin || step.flip)) { const tv = (step.spin || 0) * Math.PI * 2, fl = -(step.flip || 0) * Math.PI * 2; av._vuelta = [tv, fl]; h.quaternion.setFromEuler(new THREE.Euler(fl, tv, 0)); } else if (h) h.quaternion.slerp(qI, k);
}
const lerpN = (a, b, k) => a + (b - a) * k;

// Celebrar: si el celular te ve, el avatar copia tu celebración; si no, baila solo.
// state: objeto que guarda el baile elegido y el tiempo. mirror: si el avatar te mira de frente.
export function celebrate(av, dt, E, state, mirror = true) {
  state.t = (state.t || 0) + dt;
  if (av.anim && (av.anim.stopped || !av.anim.cur)) { av.anim.play('Idle', { fade: 0.25 }); av.anim.update(dt); }
  if (!state.style) { state.style = ABRE[(Math.random() * ABRE.length) | 0]; state.t0 = state.t; }
  else if (state.t >= (state.next || 0)) { let n; do n = SIGUE[(Math.random() * SIGUE.length) | 0]; while (n === state.style || n === state.prev); state.prev = state.style; state.style = n; state.t0 = state.t; }
  if (state.t0 === state.t) { const b = beatsDe(state.style), d = b * 60 / 116; state.next = state.t + d * (b >= 4 ? (state.style === 'saltogiro' || state.style === 'mortal' || state.style === 'cohete' || state.style === 'rodillas' ? 1 : 1.5) : 2); }
  const live = E && E.fresh();
  state.k = (state.k || 0) + ((live ? 1 : 0) - (state.k || 0)) * (1 - Math.exp(-dt * 4));
  if (state.k < 0.98) dance(av, state.t - state.t0, state.style, 1);
  if (E) E.apply(av, dt, { arms: 1, spine: 1, head: 1, legs: 1 }, mirror);
  if (!E) return; if (!live) { E.gestos.length = 0; return; }
  // el cuerpo entero va contigo: saltos, pasos a los lados, y cada gesto tuyo tiene su efecto
  const h = av.humanoid.getNormalizedBoneNode('hips'); state.sx = (state.sx || 0) + (Math.max(-0.7, Math.min(0.7, E.side)) - (state.sx || 0)) * (1 - Math.exp(-dt * 12));
  if (h) { h.position.y += Math.max(0, Math.min(0.9, E.lift - 0.06)) * 0.62 * state.k; if (av._hx === undefined) av._hx = av.anim ? av.anim.hx0 : h.position.x; h.position.x = av._hx + state.sx * 0.55 * (mirror ? 1 : -1) * state.k; }
  state.en = (state.en || 0) + E.energia * dt * 0.3; const fx = globalThis.MVGesto; while (E.gestos.length) { const g = E.gestos.shift(); state.en += 0.13; if (fx && state.k > 0.5) fx(g, headOf(av), av); } if (state.en >= 1) { state.en = 0; if (fx) fx('fiesta', headOf(av), av); }
}

// ¿El avatar te mira de frente en pantalla? (entonces se mueve como un espejo)
const _f = new THREE.Vector3(), _c = new THREE.Vector3(), _p = new THREE.Vector3();
export function facesCam(obj, cam) {
  obj.getWorldPosition(_p); _c.copy(cam.position).sub(_p); _c.y = 0;
  const q = new THREE.Quaternion(); obj.getWorldQuaternion(q); _f.set(0, 0, 1).applyQuaternion(q); _f.y = 0;
  return _f.dot(_c) > 0;
}
// Foto del juego tal como se ve (hay que dibujar y leer en el mismo momento)
export function snapCanvas(R, draw, w = 520) {
  draw(); const src = R.domElement, k = Math.min(1, w / src.width), c = document.createElement('canvas');
  c.width = Math.round(src.width * k); c.height = Math.round(src.height * k); c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.82);
}

// Foto de la cara: una cámara aparte, de frente al avatar a la altura de la cabeza (para las fotos de celebración)
const _h = new THREE.Vector3(), _fw = new THREE.Vector3(), _q = new THREE.Quaternion();
export function portraitCam(av, aspect = 0.8, dist = 1.75) {
  const cam = new THREE.PerspectiveCamera(32, aspect, 0.05, 200);
  const head = av.humanoid.getRawBoneNode('head') || av.scene; head.getWorldPosition(_h);
  av.scene.getWorldQuaternion(_q); _fw.set(0, 0, 1).applyQuaternion(_q); _fw.y = 0; _fw.normalize();
  cam.position.copy(_h).addScaledVector(_fw, dist * 1.35); cam.position.y += 0.2;
  const look = _h.clone(); look.y += 0.02; cam.lookAt(look);   // cara y medio cuerpo (brazos arriba)
  return cam;
}
// Dibuja la escena con esa cámara en un lienzo vertical y la devuelve como imagen
export function portraitSnap(R, S, av, opts = {}) {
  if (!av) return '';
  const W = opts.w || 360, Hh = opts.h || 450, cam = portraitCam(av, W / Hh, opts.dist || 1.75);
  const old = new THREE.Vector2(); R.getSize(old); const pr = R.getPixelRatio();
  R.setPixelRatio(1); R.setSize(W, Hh, false); R.render(S, cam);
  const c = document.createElement('canvas'); c.width = W; c.height = Hh; c.getContext('2d').drawImage(R.domElement, 0, 0, W, Hh, 0, 0, W, Hh);
  R.setPixelRatio(pr); R.setSize(old.x, old.y, false);
  return c.toDataURL('image/jpeg', 0.85);
}

// Brazo que alcanza un punto (para sostener la raqueta, recibir la bola, etc.): IK de dos huesos.
// side: 'left' | 'right'. target: punto en el mundo. k: cuánto manda (0..1). El codo cae hacia abajo y afuera.
const _s = new THREE.Vector3(), _e = new THREE.Vector3(), _hd = new THREE.Vector3(), _qa = new THREE.Quaternion();
export function reachArm(av, side, target, k = 1, poleY = -1) {
  const N = av.humanoid.getNormalizedBoneNode, Rw = av.humanoid.getRawBoneNode, p = side === 'left' ? 'left' : 'right';
  const sh = Rw(p + 'UpperArm'), el = Rw(p + 'LowerArm'), ha = Rw(p + 'Hand'); if (!sh || !el || !ha) return;
  av._arm = av._arm || {};
  av.update(); av.scene.updateMatrixWorld(true);
  let L = av._arm[p]; if (!L) { sh.getWorldPosition(_s); el.getWorldPosition(_e); ha.getWorldPosition(_hd); L = av._arm[p] = { l1: _s.distanceTo(_e), l2: _e.distanceTo(_hd) }; }
  sh.getWorldPosition(_s);
  const d = target.clone().sub(_s); const dist = Math.max(0.05, Math.min(d.length(), (L.l1 + L.l2) * 0.995));
  av.scene.getWorldQuaternion(_qa); const qi = _qa.clone().invert();
  const dl = d.applyQuaternion(qi).normalize();
  const pole = new THREE.Vector3(p === 'right' ? -0.5 : 0.5, poleY, -0.25).normalize();
  const a1 = Math.acos(Math.max(-1, Math.min(1, (L.l1 * L.l1 + dist * dist - L.l2 * L.l2) / (2 * L.l1 * dist))));
  let axis = new THREE.Vector3().crossVectors(dl, pole); if (axis.lengthSq() < 1e-6) axis.set(0, 0, 1); axis.normalize();
  const upDir = dl.clone().applyAxisAngle(axis, a1);
  const lowDir = dl.clone().multiplyScalar(dist).sub(upDir.clone().multiplyScalar(L.l1)).normalize();
  const PW = new THREE.Quaternion(); ['hips', 'spine', 'chest', 'upperChest', p + 'Shoulder'].forEach((n) => { const b = N(n); if (b) PW.multiply(b.quaternion); });
  const q1 = new THREE.Quaternion().setFromUnitVectors(REST[p + 'UpperArm'], upDir.applyQuaternion(PW.clone().invert()));
  const W1 = PW.clone().multiply(q1);
  const q2 = new THREE.Quaternion().setFromUnitVectors(REST[p + 'LowerArm'], lowDir.applyQuaternion(W1.invert()));
  N(p + 'UpperArm').quaternion.slerp(q1, k); N(p + 'LowerArm').quaternion.slerp(q2, k);
  const hn = N(p + 'Hand'); if (hn) hn.quaternion.slerp(qI, k * 0.7);
}

// Desilusión (cuando gana la máquina): cabeza gacha, hombros caídos y se seca las lágrimas con las manos, a ratos
export function sad(av, dt, state) {
  state.t = (state.t || 0) + dt;
  const N = av.humanoid.getNormalizedBoneNode, t = state.t, sob = Math.sin(t * 9) * 0.04;
  const set = (n, x, y, z, k = 0.25) => { const b = N(n); if (!b) return; _q.setFromEuler(new THREE.Euler(x, y, z)); b.quaternion.slerp(_q, k); };
  set('spine', 0.28 + sob, 0, 0); set('chest', 0.15, 0, 0); set('neck', 0.25, 0, 0); set('head', 0.35 + sob * 1.5, Math.sin(t * 0.7) * 0.25, 0);
  // se seca los ojos (manos a la cara) o deja caer los brazos
  const wipe = Math.floor(t / 1.6) % 2 === 0;
  av.scene.updateMatrixWorld(true);
  const hd = av.humanoid.getRawBoneNode('head'), hp = new THREE.Vector3(); if (hd) hd.getWorldPosition(hp);
  const toW = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(av.scene.matrixWorld);
  const inv = new THREE.Matrix4().copy(av.scene.matrixWorld).invert(), hl = hp.clone().applyMatrix4(inv);
  if (wipe) { reachArm(av, 'left', toW(hl.x + 0.07, hl.y - 0.02 + Math.sin(t * 14) * 0.02, hl.z + 0.12), 1); reachArm(av, 'right', toW(hl.x - 0.07, hl.y - 0.02 + Math.sin(t * 14 + 1) * 0.02, hl.z + 0.12), 1); }
  else { reachArm(av, 'left', toW(0.2, hl.y * 0.45, 0.02), 1); reachArm(av, 'right', toW(-0.2, hl.y * 0.45, 0.02), 1); }
  const h = N('hips'); if (h) h.position.y -= 0.03;
}
// posición de la cabeza en el mundo (para sacar las lágrimas)
export function headOf(av) { const b = av.humanoid.getRawBoneNode('head'), p = new THREE.Vector3(); av.scene.updateMatrixWorld(true); if (b) b.getWorldPosition(p); return p; }
