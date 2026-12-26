// MiVibra Movimiento — cinemáticas: entrada del juego, momentos clave y celebración del campeón.
// Sirve para todos los juegos (los del motor común y los que tienen su propio bucle): cada cuadro se llama update(dt);
// si devuelve true, la cámara la está manejando la cinemática. OK, un toque o el celular la saltan.
import * as THREE from 'three';
import { dance, beatsDe } from './espejo.js';
const CSS = `.mvc{position:fixed;inset:0;z-index:40;pointer-events:none;color:#fff;font-family:'Bricolage Grotesque','DM Sans',Manrope,system-ui,sans-serif;opacity:0;transition:opacity .25s}
.mvc::before{content:'';position:absolute;left:0;right:0;bottom:0;height:62vh;background:linear-gradient(0deg,rgba(5,5,9,.72),rgba(5,5,9,.38) 45%,rgba(5,5,9,0))}.mvc.lib::before{opacity:.55}.mvc.on{opacity:1}.mvc i{position:absolute;left:0;right:0;height:10vh;background:#050507;transition:transform .5s cubic-bezier(.2,.8,.2,1)}.mvc i.a{top:0;transform:translateY(-101%)}.mvc i.b{bottom:0;transform:translateY(101%)}.mvc.on i{transform:none}
.mvc .t{position:absolute;left:6vw;bottom:15vh;max-width:78vw;opacity:0}.mvc .t.on{opacity:1}
.mvc .t small{display:inline-block;font:800 clamp(11px,1.5vw,19px)/1 'DM Sans',system-ui,sans-serif;padding:.55em .9em;border-radius:99px;background:#E63946;letter-spacing:.02em;margin-bottom:.9em}
.mvc .t b{display:block;font-weight:800;font-size:clamp(38px,8.4vw,120px);line-height:.94;letter-spacing:-.03em;text-shadow:0 .05em .5em rgba(0,0,0,.45);text-wrap:balance}
.mvc .t span{display:block;margin-top:.7em;font:600 clamp(14px,1.9vw,26px)/1.3 'DM Sans',system-ui,sans-serif;text-shadow:0 2px 12px rgba(0,0,0,.7)}
.mvc .t.on>*{animation:mvcU .6s cubic-bezier(.2,.9,.2,1) both}.mvc .t.on b{animation-delay:.08s}.mvc .t.on span{animation-delay:.2s}
@keyframes mvcU{from{transform:translateY(.5em);opacity:0}to{transform:none;opacity:1}}
.mvc .n{position:absolute;bottom:15vh;left:6vw;display:flex;align-items:stretch;opacity:0}.mvc .n.r{left:auto;right:6vw}.mvc .n.on{opacity:1;animation:mvcL .45s cubic-bezier(.2,.9,.2,1) both}.mvc .n.r.on{animation-name:mvcR}
@keyframes mvcL{from{transform:translateX(-14vw);opacity:0}to{transform:none;opacity:1}}@keyframes mvcR{from{transform:translateX(14vw);opacity:0}to{transform:none;opacity:1}}
.mvc .n u{width:clamp(8px,1vw,14px);border-radius:8px;margin-right:clamp(10px,1.3vw,18px)}
.mvc .n b{display:block;font-weight:800;font-size:clamp(30px,5.4vw,78px);line-height:1;letter-spacing:-.02em;text-shadow:0 .05em .5em rgba(0,0,0,.5);white-space:nowrap}
.mvc .n span{font:700 clamp(13px,1.6vw,22px)/1.4 'DM Sans',system-ui,sans-serif;text-shadow:0 2px 10px rgba(0,0,0,.7)}
.mvc .s{position:absolute;right:3vw;bottom:0;height:10vh;display:flex;align-items:center;font:600 clamp(12px,1.3vw,17px)/1 'DM Sans',system-ui,sans-serif;color:#C9CBD3}
.mvc em{position:absolute;inset:0;background:#fff;opacity:0}.mvc em.on{animation:mvcF .5s ease-out both}@keyframes mvcF{0%{opacity:.95}100%{opacity:0}}
body.mvcine .ui,body.mvcine #pauseBtn,body.mvcine #touchbar,body.mvcine #credit,body.mvcine .hudmv,body.mvcine .barraF{opacity:0!important;transition:opacity .2s}`;
const V = (x, y, z) => new THREE.Vector3(x, y, z), suave = (k) => k * k * (3 - 2 * k), sale = (k) => 1 - Math.pow(1 - k, 3);
let UI = null;
function ui() {
  if (UI) return UI; const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const d = document.createElement('div'); d.className = 'mvc'; d.innerHTML = '<i class="a"></i><i class="b"></i><div class="t"><small></small><b></b><span></span></div><div class="n"><u></u><div><b></b><span></span></div></div><div class="s">OK para saltar</div><em></em>'; document.body.appendChild(d);
  const q = (s) => d.querySelector(s); const re = (el) => { el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); };
  UI = { d, on(v, bars) { d.classList.toggle('on', v); d.classList.toggle('lib', bars === false); q('.a').style.display = q('.b').style.display = bars === false ? 'none' : ''; q('.s').style.display = bars === false ? 'none' : ''; document.body.classList.toggle('mvcine', !!v); if (!v) { q('.t').classList.remove('on'); q('.n').classList.remove('on'); } },
    titulo(k, t, s) { const e = q('.t'); q('.n').classList.remove('on'); if (!t) { e.classList.remove('on'); return; } e.children[0].textContent = k || ''; e.children[0].style.display = k ? '' : 'none'; e.children[1].textContent = t; e.children[2].textContent = s || ''; re(e); },
    placa(n, s, color, der) { const e = q('.n'); q('.t').classList.remove('on'); if (!n) { e.classList.remove('on'); return; } e.classList.toggle('r', !!der); q('.n u').style.background = color || '#E63946'; q('.n b').textContent = n; q('.n span').textContent = s || ''; re(e); },
    destello() { re(q('em')); } };
  return UI;
}
export class Cine {
  constructor(cam, o = {}) {
    this.cam = cam; this.o = o; window.MVCINE = this; this.q = null; this.l = V(0, 0, 0);
    const salta = (e) => { if (!this.q || !this.salta || performance.now() - this.t0 < 350) return; if (e.type === 'keydown' && /^(Audio|Volume|Unidentified)/.test(e.key)) return; e.preventDefault(); e.stopImmediatePropagation(); this.fin(); };
    addEventListener('keydown', salta, true); addEventListener('pointerdown', salta, true);
  }
  get activa() { return !!this.q; }
  /** planos: [{ d: segundos, p: k => Vector3, l: k => Vector3, fov: [a, b], al: () => {} }] */
  corre(planos, { fin, salta = true, barras = true } = {}) {
    if (this.q) this.fin(true); this.q = planos; this.i = -1; this.t = 0; this.fn = fin; this.salta = salta; this.t0 = performance.now(); this.fov0 = this.fov0 || this.cam.fov; ui().on(true, barras); this.sig(); return this;
  }
  sig() { this.i++; this.t = 0; const s = this.q && this.q[this.i]; if (!s) { this.fin(); return; } if (s.al) s.al(); }
  fin(callado) { if (!this.q) return; const f = this.fn; this.q = null; this.fn = null; ui().on(false); if (this.fov0) { this.cam.fov = this.fov0; this.fov0 = 0; this.cam.updateProjectionMatrix(); } if (this.limpia) { this.limpia(); this.limpia = null; } if (f && !callado) f(); }
  update(dt) {
    if (!this.q) return false; const s = this.q[this.i]; this.t += dt; const k = Math.min(1, this.t / s.d), e = s.lineal ? k : (s.sale ? sale(k) : suave(k));
    this.cam.position.copy(s.p(e)); this.l.copy(s.l(e)); this.cam.lookAt(this.l);
    const f = s.fov ? s.fov[0] + (s.fov[1] - s.fov[0]) * e : this.fov0; if (Math.abs(this.cam.fov - f) > 0.02) { this.cam.fov = f; this.cam.updateProjectionMatrix(); }
    if (k >= 1) this.sig(); return true;
  }
  gesto(av, paso, dur) { if (!av) return; let t = 0; av.gesto = (a, dt) => { t += dt; if (!dur || t < dur) { const h = a.humanoid.getNormalizedBoneNode('hips'); if (h && !a._hy) a._hy = h.position.y; dance(a, t, paso, 1); } }; const antes = this.limpia; this.limpia = () => { if (antes) antes(); av.gesto = null; }; }

  // ---------- Entrada: vuelo sobre el escenario con el título, y cada jugador se presenta ----------
  entrada(o) {
    const c = V(...(o.c || [0, 1, 0])), r = o.r || 9, y = o.y || 3.5, a0 = o.a0 !== undefined ? o.a0 : 0.9, giro = o.giro || 0.75;
    const vuela = (a, rr, yy) => V(c.x + Math.sin(a) * rr, yy, c.z + Math.cos(a) * rr);
    const pl = [{ d: o.dTitulo || 3, sale: true, p: (k) => vuela(a0 - giro * k, r * (1.35 - 0.45 * k), y * (1.55 - 0.75 * k) + 0.4), l: (k) => c.clone().add(V(0, 0.6 * (1 - k), 0)), fov: [58, 46], al: () => { ui().titulo(o.kicker, o.titulo, o.lema); if (o.sfx) o.sfx('intro'); } }];
    (o.jugadores || []).filter((j) => j && j.av && j.av.scene.visible).slice(0, 4).forEach((j, i) => pl.push(this.retrato(j, i, o)));
    this.corre(pl, { fin: () => { ui().destello(); if (o.fin) o.fin(); } }); return this;
  }
  retrato(j, i, o = {}) {
    const der = i % 2 === 1, av = j.av, dat = {};
    const pos = () => { if (dat.s) return; av.scene.updateMatrixWorld(true); const h = V(0, 0, 0), b = av.humanoid.getRawBoneNode('head'); if (b) b.getWorldPosition(h); const s = V(0, 0, 0); av.scene.getWorldPosition(s); const q = av.scene.getWorldQuaternion(new THREE.Quaternion()), f = V(0, 0, 1).applyQuaternion(q); f.y = 0; f.normalize(); Object.assign(dat, { s, h: Math.max(0.6, h.y - s.y + 0.25), f, d: V(f.z, 0, -f.x) }); };
    const lado = der ? -1 : 1;
    return { d: o.dJugador || 1.9, sale: true, fov: [40, 36], al: () => { this.soloVer(av, o.todos || o.jugadores); pos(); ui().destello(); ui().placa(j.nombre, j.sub || (der ? 'Rival' : ''), j.color, der); this.gesto(av, j.gesto || ['saluda', 'brazos', 'senala', 'listo'][i % 4]); if (o.sfx) o.sfx('retrato'); },
      // el jugador queda a un costado y su nombre al otro
      p: (k) => { pos(); const H = dat.h, P = dat.s.clone().addScaledVector(dat.f, H * (2.65 - 0.5 * k)).addScaledVector(dat.d, lado * H * (0.75 - 0.35 * k)).add(V(0, H * (0.42 + 0.22 * k), 0)); if (o.limita) o.limita(P); return P; },
      l: () => { pos(); return dat.s.clone().addScaledVector(dat.d, -lado * dat.h * 0.42 * (this.cam.aspect > 1 ? 1 : 0)).add(V(0, dat.h * 0.64, 0)); } };
  }
  /** Esconde a los demás mientras uno sale en primer plano (en algunos juegos esperan todos en el mismo punto) */
  soloVer(av, todos, cerca) {
    if (!this.ocultos) { this.ocultos = []; const antes = this.limpia; this.limpia = () => { if (antes) antes(); (this.ocultos || []).forEach((o) => { o.visible = true; }); this.ocultos = null; }; }
    this.ocultos.forEach((o) => { o.visible = true; }); this.ocultos = [];
    const s = V(0, 0, 0), t = V(0, 0, 0); av.scene.getWorldPosition(s);
    (todos || []).forEach((j) => { const a = j && (j.av || j); if (!a || a === av || !a.scene || !a.scene.visible) return; a.scene.getWorldPosition(t); if (cerca && t.distanceTo(s) > cerca) return; a.scene.visible = false; this.ocultos.push(a.scene); });
  }
  // ---------- Momento clave: corte corto a la reacción del jugador (sin barras y sin parar el juego) ----------
  momento(av, { paso = 'puno', d = 1.25, texto, sub, color } = {}) {
    if (!av || this.q) return; const s = V(0, 0, 0), q = new THREE.Quaternion(); av.scene.getWorldPosition(s); av.scene.getWorldQuaternion(q); const h = av.humanoid.getRawBoneNode('head'), hp = V(0, 0, 0); if (h) h.getWorldPosition(hp); const H = Math.max(0.6, hp.y - s.y + 0.25), f = V(0, 0, 1).applyQuaternion(q); f.y = 0; f.normalize(); const dd = V(f.z, 0, -f.x), sd = Math.random() < 0.5 ? 1 : -1;
    this.corre([{ d, sale: true, fov: [44, 38], al: () => { if (texto) ui().placa(texto, sub || '', color, sd < 0); }, p: (k) => s.clone().addScaledVector(f, H * (2.1 - 0.35 * k)).addScaledVector(dd, sd * H * (0.8 - 0.3 * k)).add(V(0, H * (0.35 + 0.15 * k), 0)), l: () => s.clone().add(V(0, H * 0.62, 0)) }], { salta: false, barras: false });
    this.gesto(av, paso);
  }
  // ---------- Campeón: contrapicado, giro alrededor y plano general con los fuegos ----------
  campeon(av, o = {}) {
    if (!av) { if (o.fin) o.fin(); return; }
    const s = V(0, 0, 0), q = new THREE.Quaternion(); av.scene.updateMatrixWorld(true); av.scene.getWorldPosition(s); av.scene.getWorldQuaternion(q); const f = V(0, 0, 1).applyQuaternion(q); f.y = 0; f.normalize(); const H = o.alto || 1.35, rumbo = () => { av.scene.getWorldQuaternion(q); f.set(0, 0, 1).applyQuaternion(q); return Math.atan2(f.x, f.z); };
    let a0 = rumbo();   // si el jugador todavía se está volteando, la cámara lo sigue para verlo siempre de frente
    const gira = () => { let d = rumbo() - a0; d = Math.atan2(Math.sin(d), Math.cos(d)); a0 += d * 0.12; av.scene.getWorldPosition(s); };
    const en = (da, r, y) => { gira(); const a = a0 + da, p = V(s.x + Math.sin(a) * r, s.y + y, s.z + Math.cos(a) * r); if (o.limita) o.limita(p); return p; }, g = o.giro || 1.0;
    this.corre([
      { d: 2.0, sale: true, fov: [46, 40], p: (k) => en(0.55 - 0.2 * k, H * (2.6 - 0.6 * k), H * (0.22 + 0.1 * k)), l: () => V(s.x, s.y + H * 0.78, s.z), al: () => { this.soloVer(av, o.otros, 6); ui().titulo(o.kicker || '', o.titulo || '¡Campeón!', o.sub || ''); } },
      { d: 2.3, lineal: true, fov: [42, 42], p: (k) => en(-g / 2 + g * k, H * 2.3, H * 0.95), l: () => V(s.x, s.y + H * 0.62, s.z), al: () => { ui().titulo(''); if (o.al2) o.al2(); } },
      { d: 1.7, sale: true, fov: [44, 52], p: (k) => en(0.25 - 0.25 * k, H * (2.4 + 2.2 * k), H * (0.9 + 1.0 * k)), l: (k) => V(s.x, s.y + H * (0.7 + 0.35 * k), s.z), al: () => { if (o.al3) o.al3(); } },
      // si la cámara del celular te ve, hay tiempo para que celebres tú: el avatar copia todo
      ...(globalThis.MVLink && MVLink.fresh && MVLink.fresh() ? [{ d: 5.5, lineal: true, fov: [44, 42], p: (k) => en(-0.2 + 0.4 * k, H * 2.9, H * 0.75), l: () => V(s.x, s.y + H * 0.66, s.z), al: () => { ui().placa('¡Celebra!', 'Salta, baila o levanta los brazos', '#FF6900'); } }] : []),
    ], { fin: o.fin });
  }
}
export { ui as cineUI, beatsDe };
