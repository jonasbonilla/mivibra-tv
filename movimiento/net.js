/* MiVibra Movimiento · partidas en línea entre dos equipos.
   Conexión directa (WebRTC, con PeerJS) entre los dos jugadores de una sala. La sala y el puesto (0 = anfitrión, 1 = invitado)
   los da la app (Jugar en línea) en la dirección del juego: ?online=CODIGO&seat=0&rival=Nombre&me=Nombre.
   Si la app tiene un servidor "relé" (TURN), se usa para las conexiones que no logran ir directo. */
(function () {
  'use strict';
  const q = new URLSearchParams(location.search);
  const code = (q.get('online') || '').toUpperCase();
  const MVNet = {
    on: /^[A-HJ-NP-Z2-9]{6}$/.test(code), code, seat: +q.get('seat') === 1 ? 1 : 0,
    me: (q.get('me') || 'Tú').slice(0, 30), rival: (q.get('rival') || 'Rival').slice(0, 30),
    // 'sync': el juego sincroniza su estado (Minigolf). 'stream': el anfitrión juega y le transmite la imagen al invitado,
    // cuyo celular o control llegan como un segundo celular conectado (sirve para todos los juegos).
    stream: q.get('mode') === 'stream',
    open: false, ping: 0, conn: null, peer: null, handlers: [], closeFns: [], openFns: [], lost: false,
    // Lo que llega antes de que el juego termine de cargar se guarda y se entrega al registrarse
    queue: [], onMsg(fn) { this.handlers.push(fn); const q = this.queue; this.queue = []; q.forEach((d) => { try { fn(d); } catch (e) { console.error(e); } }); }, onClose(fn) { this.closeFns.push(fn); }, onOpen(fn) { if (this.open) fn(); else this.openFns.push(fn); },
    send(o) { try { if (this.conn && this.open) this.conn.send(o); } catch (e) {} },
  };
  window.MVNet = MVNet;
  if (!MVNet.on) return;

  // Servidores para conectarse (el relé lo pasa la app, que lo tiene en su configuración)
  function ice() {
    return new Promise((ok) => {
      const base = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }];
      if (window.parent === window) return ok(base);
      const t = setTimeout(() => ok(base), 1500);
      addEventListener('message', function h(e) {
        const d = e.data || {}; if (d.mv !== 'online-ice') return;
        removeEventListener('message', h); clearTimeout(t); ok(base.concat(Array.isArray(d.servers) ? d.servers : []));
      });
      window.parent.postMessage({ mv: 'online-ice' }, '*');
    });
  }
  const id = (s) => 'mivibra-on-' + code + '-' + s;
  let tries = 0;
  function wire(c) {
    c.on('open', () => {
      if (MVNet.open) { try { c.close(); } catch (e) {} return; }   // ya hay una conexión (reintentos del invitado)
      MVNet.conn = c; MVNet.open = true; MVNet.lost = false;
      c.send({ t: 'hi', name: MVNet.me });
      const f = MVNet.openFns; MVNet.openFns = []; f.forEach((x) => x());
    });
    c.on('data', (d) => {
      if (MVNet.conn !== c || !d || typeof d !== 'object') return;
      if (d.t === 'ping') { c.send({ t: 'pong', s: d.s }); return; }
      if (d.t === 'pong') { MVNet.ping = Math.round(performance.now() - d.s); return; }
      if (d.t === 'hi' && d.name) MVNet.rival = String(d.name).slice(0, 30);
      if (!MVNet.handlers.length) { MVNet.queue.push(d); return; }
      MVNet.handlers.forEach((h) => { try { h(d); } catch (e) { console.error(e); } });
    });
    c.on('close', () => { if (MVNet.conn === c) lose(); });
    c.on('error', () => { if (MVNet.conn === c) lose(); });
  }
  function lose() {
    if (!MVNet.open) return;
    MVNet.open = false; MVNet.lost = true;
    MVNet.closeFns.forEach((x) => { try { x(); } catch (e) {} });
  }
  async function start() {
    const servers = await ice();
    const peer = new Peer(id(MVNet.seat), { config: { iceServers: servers } }); MVNet.peer = peer;
    peer.on('open', () => {
      // El invitado llama al anfitrión (y reintenta mientras el anfitrión termina de cargar)
      if (MVNet.seat === 1) { const call = () => { if (MVNet.open) return; wire(peer.connect(id(0), { reliable: true, serialization: 'json' })); setTimeout(call, 4000); }; call(); }
    });
    peer.on('connection', (c) => { if (MVNet.open) { c.close(); return; } wire(c); });
    peer.on('error', (e) => {
      if (e.type === 'unavailable-id' && tries++ < 6) { peer.destroy(); setTimeout(start, 1500); }
      else if (e.type === 'peer-unavailable') { /* el anfitrión aún no está: se reintenta solo */ }
    });
    peer.on('disconnected', () => { try { peer.reconnect(); } catch (e) {} });
    addEventListener('pagehide', () => { try { peer.destroy(); } catch (e) {} });
  }
  MVNet.peerId = id;

  // ---------- Modo transmisión: lado del anfitrión ----------
  if (MVNet.stream && MVNet.seat === 0) {
    // El juego dibuja con WebGL: se guarda el último cuadro para poder copiarlo a la transmisión
    const gc = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, o) { if (/webgl/.test(type)) o = Object.assign({}, o || {}, { preserveDrawingBuffer: true }); return gc.call(this, type, o); };
    // El sonido del juego también viaja (lo que va a los parlantes se copia a la transmisión)
    const dests = []; const conn0 = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (t) {
      const r = conn0.apply(this, arguments);
      try { if (t && t === this.context.destination) { let d = this.context.__mvDest; if (!d) { d = this.context.__mvDest = this.context.createMediaStreamDestination(); dests.push(d); MVNet._audioNew = true; } conn0.call(this, d); } } catch (e) {}
      return r;
    };
    let fake = null, call = null, comp = null;
    // Recuadros de texto (marcador, avisos, menús) que están encima del juego: se dibujan en la transmisión
    function hudBoxes() {
      const out = [], W = innerWidth, H = innerHeight;
      const all = document.body.querySelectorAll('div,section,span,p,b,h1,h2,h3,button,ul,ol,li,nav');
      for (const el of all) {
        if (el.closest('[data-nostream]') || el.id === 'connect') continue;
        const cs = getComputedStyle(el); if (cs.position !== 'fixed' && cs.position !== 'absolute') continue;
        if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.08) continue;
        if (out.some((o) => o.el.contains(el))) continue;
        const t = (el.innerText || '').trim(); if (!t) continue;
        const r = el.getBoundingClientRect(); if (r.width < 8 || r.height < 8 || r.right < 0 || r.bottom < 0 || r.left > W || r.top > H || (r.width > W * 0.98 && r.height > H * 0.95 && !/menu|mh/i.test(el.className))) continue;
        let bg = cs.backgroundColor; if (!bg || /rgba\(0, 0, 0, 0\)|transparent/.test(bg)) bg = 'rgba(20,22,26,.55)';
        out.push({ el, x: r.left, y: r.top, w: r.width, h: r.height, t: t.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 14), c: cs.color, bg, fs: parseFloat(cs.fontSize) || 16, al: cs.textAlign });
      }
      return out;
    }
    function composite() {
      const W = 960, H = 540, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
      let boxes = []; setInterval(() => { try { boxes = hudBoxes(); } catch (e) {} }, 300);
      (function draw() {
        requestAnimationFrame(draw);
        let main = null, area = 0; for (const c of document.querySelectorAll('canvas')) { if (c === cv) continue; const r = c.getBoundingClientRect(), a = r.width * r.height; if (a > area) { area = a; main = c; } }
        g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
        try { if (main) g.drawImage(main, 0, 0, W, H); } catch (e) {}
        const sx = W / innerWidth, sy = H / innerHeight;
        for (const b of boxes) {
          const x = b.x * sx, y = b.y * sy, w = b.w * sx, h = b.h * sy, fs = Math.max(9, b.fs * sy);
          g.fillStyle = b.bg; g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, Math.min(14, h / 2)); else g.rect(x, y, w, h); g.fill();
          g.fillStyle = b.c || '#fff'; g.font = '700 ' + fs + 'px Inter,system-ui,sans-serif'; g.textBaseline = 'middle';
          g.textAlign = b.al === 'center' ? 'center' : 'left'; const tx = b.al === 'center' ? x + w / 2 : x + 8;
          const lh = fs * 1.25, top = y + h / 2 - (b.t.length - 1) * lh / 2;
          b.t.forEach((ln, i) => g.fillText(ln, tx, top + i * lh, w - 12));
        }
      })();
      return cv.captureStream(24);
    }
    function sendVideo() {
      if (!MVNet.open || !MVNet.peer) return;
      comp = comp || composite();
      const tracks = comp.getVideoTracks().concat(...dests.map((d) => d.stream.getAudioTracks()));
      try { if (call) call.close(); } catch (e) {}
      call = MVNet.peer.call(id(1), new MediaStream(tracks)); MVNet._audioNew = false;
    }
    // Cuando aparece sonido nuevo (el juego crea su audio al empezar), se vuelve a mandar la transmisión con él
    setInterval(() => { if (MVNet.open && MVNet._audioNew) sendVideo(); }, 1500);
    MVNet.onOpen(() => {
      setTimeout(sendVideo, 800);
      // El invitado entra como un celular más (el primer puesto libre después del tuyo)
      const L = window.MVLink; if (!L) return;
      let slot = 1; while (slot < 4 && L.players[slot]) slot++; if (slot > 3) slot = 3;
      fake = { conn: { open: true, send: (o) => MVNet.send({ t: 'phone', o }), close() {} }, slot, lm: null, ts: 0, rx: 0, paused: false, color: L.COLORS[slot], remote: true };
      L.players[slot] = fake; L.on = true; MVNet.guestSlot = slot;
      try { fake.conn.send({ t: 'slot', n: slot + 1, color: L.COLORS[slot], game: document.title.split('·')[0].trim() }); } catch (e) {}
      if (L.onChange) L.onChange();
      L.status && L.status(MVNet.rival + ' está conectado en línea (jugador ' + (slot + 1) + ')', true);
      banner('En línea con ' + MVNet.rival + ' · elige un modo de 2 jugadores');
    });
    MVNet.onMsg((d) => {
      if (d.t === 'in' && d.d && fake && window.MVLink) {
        const x = JSON.parse(JSON.stringify(d.d));
        if (x.t === 'ku') { const ev = new KeyboardEvent('keyup', { key: String(x.k || ''), bubbles: true }); ev.mvSlot = fake.slot; dispatchEvent(ev); }
        else if (/^(p|k|sw|tp|tilt|mando|pause)$/.test(x.t)) MVLink.data(x, fake);
      }
      else if (d.t === 'qm') bubble(MVNet.rival + ': ' + String(d.text || '').slice(0, 40));
      else if (d.t === 'bye') { banner(MVNet.rival + ' salió de la partida'); }
    });
    MVNet.onClose(() => { const L = window.MVLink; if (L && fake && L.players[fake.slot] === fake) { L.players[fake.slot] = null; L.on = L.count() > 0; if (L.onChange) L.onChange(); } banner(MVNet.rival + ' se desconectó'); });
  }
  function banner(t) {
    let b = document.getElementById('netBan');
    if (!b) { b = document.createElement('div'); b.id = 'netBan'; b.setAttribute('data-nostream', ''); b.style.cssText = 'position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:70;padding:8px 16px;border-radius:999px;background:rgba(229,51,63,.92);color:#fff;font:700 14px Inter,system-ui,sans-serif;pointer-events:none;transition:opacity .4s'; document.body.appendChild(b); }
    b.textContent = t; b.style.opacity = '1'; clearTimeout(banner.t); banner.t = setTimeout(() => { b.style.opacity = '0'; }, 9000);
  }
  function bubble(t) {
    let b = document.getElementById('netBub2');
    if (!b) { b = document.createElement('div'); b.id = 'netBub2'; b.style.cssText = 'position:fixed;right:20px;top:60px;z-index:70;padding:10px 16px;border-radius:16px 16px 4px 16px;background:#f4f5f6;color:#23262a;font:800 17px Inter,system-ui,sans-serif;box-shadow:0 8px 20px rgba(0,0,0,.3);pointer-events:none;transition:opacity .3s'; document.body.appendChild(b); }
    b.textContent = t; b.style.opacity = '1'; clearTimeout(bubble.t); bubble.t = setTimeout(() => { b.style.opacity = '0'; }, 3500);
  }
  MVNet.banner = banner; MVNet.bubble = bubble;
  setInterval(() => { if (MVNet.open) MVNet.send({ t: 'ping', s: performance.now() }); }, 2000);
  if (window.Peer) start(); else addEventListener('load', () => window.Peer && start());
})();
