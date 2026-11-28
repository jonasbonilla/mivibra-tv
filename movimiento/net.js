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
  setInterval(() => { if (MVNet.open) MVNet.send({ t: 'ping', s: performance.now() }); }, 2000);
  if (window.Peer) start(); else addEventListener('load', () => window.Peer && start());
})();
