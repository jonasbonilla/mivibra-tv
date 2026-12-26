// MiVibra Movimiento — naturalidad: suaviza y le da peso a cualquier animación o pose, en todos los juegos.
// Trabaja justo antes de dibujar y deja los huesos como estaban, así que no cambia las reglas ni las poses de cada juego:
//  · los cambios de pose no saltan: el tronco y la cabeza llegan un poco después que los brazos (como en un cuerpo de verdad)
//  · el cuerpo se inclina al arrancar, frenar y girar  · respira, cambia el peso y mueve la cabeza cuando está quieto
import * as THREE from 'three';
const RATE = { hips: 20, spine: 15, chest: 14, upperChest: 14, neck: 13, head: 11, leftShoulder: 24, rightShoulder: 24, leftUpperArm: 34, rightUpperArm: 34, leftLowerArm: 38, rightLowerArm: 38,
  leftUpperLeg: 26, rightUpperLeg: 26, leftLowerLeg: 26, rightLowerLeg: 26, leftFoot: 24, rightFoot: 24 };
const NAMES = Object.keys(RATE), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), a = new THREE.Vector3(), wq = new THREE.Quaternion();
const lim = (x, m) => Math.max(-m, Math.min(m, x));

export function conVida(av) {
  const upd = av.update, N = av.humanoid.getNormalizedBoneNode, F = {}, KEEP = {}, seed = Math.random() * 50;
  NAMES.forEach((n) => { const b = N(n); if (b) { F[n] = b.quaternion.clone(); KEEP[n] = b.quaternion.clone(); } });
  const hips = N('hips'); let hy = hips ? hips.position.y : 0, t = 0, first = true;
  const P0 = new THREE.Vector3(), V = new THREE.Vector3(), L = { x: 0, z: 0 };
  const add = (n, x, y, z) => { const b = N(n); if (b) b.quaternion.multiply(q.setFromEuler(e.set(x, y, z))); };
  av.update = (dt) => {
    if (!dt) return upd(dt);                 // llamadas internas (alcanzar un punto con la mano): exactas, sin suavizar
    dt = Math.min(dt, 0.1); t += dt;
    for (const n in F) KEEP[n].copy(N(n).quaternion); const y0 = hips ? hips.position.y : 0;
    if (av.gesto) av.gesto(av, dt);          // gesto de una cinemática (manda sobre la pose del juego)
    // velocidad y aceleración del cuerpo, vistas desde el avatar
    av.scene.getWorldPosition(v); const salto = first || v.distanceTo(P0) > 1.5;
    if (salto) { P0.copy(v); V.set(0, 0, 0); a.set(0, 0, 0); } else { a.copy(v).sub(P0).divideScalar(dt); P0.copy(v); const k = 1 - Math.exp(-dt * 9); v.copy(V); V.lerp(a, k); a.copy(V).sub(v).divideScalar(dt); }
    av.scene.getWorldQuaternion(wq).invert(); a.applyQuaternion(wq); const sp = V.length();
    const kl = 1 - Math.exp(-dt * 8); L.x += (lim(a.z * 0.012, 0.16) - L.x) * kl; L.z += (lim(-a.x * 0.014, 0.16) - L.z) * kl;
    for (const n in F) { const b = N(n); if (salto) F[n].copy(b.quaternion); else F[n].slerp(b.quaternion, 1 - Math.exp(-dt * RATE[n])); b.quaternion.copy(F[n]); }
    if (hips) { const y1 = hips.position.y; hy = salto ? y1 : hy + (y1 - hy) * (1 - Math.exp(-dt * 24)); hips.position.y = hy; }
    // peso, respiración y mirada
    const quieto = Math.max(0, 1 - sp * 1.4), r = Math.sin((t + seed) * 1.9), s = Math.sin((t + seed) * 0.8), m = Math.sin((t + seed) * 0.37) * Math.sin((t + seed) * 0.23);
    add('spine', L.x * 0.6 + r * 0.012, 0, L.z * 0.6 + s * 0.022 * quieto); add('chest', L.x * 0.4 - r * 0.022, s * 0.02 * quieto, L.z * 0.4 - s * 0.014 * quieto);
    add('head', -L.x * 0.6 + r * 0.008, m * 0.22 * quieto, -L.z * 0.7 - s * 0.02 * quieto);
    add('leftUpperArm', 0, 0, r * 0.018); add('rightUpperArm', 0, 0, -r * 0.018);
    upd(dt); first = false;
    for (const n in F) N(n).quaternion.copy(KEEP[n]); if (hips) hips.position.y = y0;
  };
  return av;
}
