/* MiVibra Movimiento · camino de respaldo entre el celular y el TV.
   Lo normal es la conexión directa por el Wi-Fi (WebRTC). Hay navegadores y redes que no dejan que los dos equipos se vean;
   entonces los mensajes pasan por un servidor público de mensajería (MQTT por WebSocket seguro).
   Todo va cifrado (AES-GCM) con una clave que sale del código que se ve en el TV. Nunca pasa video: solo los puntos del cuerpo. */
(function () {
  'use strict';
  const SERV = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
  const te = new TextEncoder(), td = new TextDecoder(), rid = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');
  async function clave(code) {
    const k = await crypto.subtle.importKey('raw', te.encode('mv' + code), 'PBKDF2', false, ['deriveBits']);
    const b = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: te.encode('mivibra-movimiento-enlace-1'), iterations: 60000 }, k, 384));
    return { tema: 'mivibra/mv1/' + Array.from(b.slice(0, 16), (x) => x.toString(16).padStart(2, '0')).join(''), aes: await crypto.subtle.importKey('raw', b.slice(16), 'AES-GCM', false, ['encrypt', 'decrypt']) };
  }
  // ---- MQTT 3.1.1, lo mínimo: conectar, suscribirse, publicar (sin confirmación) y latido ----
  function mqtt(url, tema, onMsg, onListo, onFin) {
    let ws, buf = new Uint8Array(0), listo = false, fin = false, ping = 0; const str = (s) => { const b = te.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
    const pkt = (h, cuerpo) => { let n = cuerpo.length; const l = []; do { let d = n % 128; n = n >> 7; if (n) d |= 128; l.push(d); } while (n); const o = new Uint8Array(1 + l.length + cuerpo.length); o[0] = h; o.set(l, 1); o.set(cuerpo, 1 + l.length); return o; };
    const muere = () => { if (fin) return; fin = true; clearInterval(ping); clearTimeout(tope); try { ws && ws.close(); } catch (e) {} onFin && onFin(); };
    const tope = setTimeout(() => { if (!listo) muere(); }, 12000);
    try { ws = new WebSocket(url, 'mqtt'); } catch (e) { setTimeout(muere, 0); return { pub() {}, close: muere, cola: () => 0 }; }
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => ws.send(pkt(0x10, [...str('MQTT'), 4, 2, 0, 45, ...str('mv' + rid())]));
    ws.onclose = ws.onerror = muere;
    ws.onmessage = (e) => {
      const a = new Uint8Array(e.data), j = new Uint8Array(buf.length + a.length); j.set(buf); j.set(a, buf.length); buf = j;
      for (;;) {
        let n = 0, m = 1, i = 1, b; do { if (i >= buf.length) return; b = buf[i++]; n += (b & 127) * m; m *= 128; } while (b & 128);
        if (buf.length < i + n) return; const t = buf[0] >> 4, c = buf.slice(i, i + n); buf = buf.slice(i + n);
        if (t === 2) { if (c[1]) return muere(); ws.send(pkt(0x82, [0, 1, ...str(tema), 0])); ping = setInterval(() => { try { ws.send(new Uint8Array([0xC0, 0])); } catch (x) {} }, 20000); }
        else if (t === 9) { if (c[2] === 128) return muere(); listo = true; onListo && onListo(); }
        else if (t === 3) { const L = c[0] << 8 | c[1]; onMsg(c.slice(2 + L)); }
      }
    };
    return { pub(tm, datos) { if (ws.readyState !== 1) return; const s = str(tm), o = new Uint8Array(s.length + datos.length); o.set(s); o.set(datos, s.length); ws.send(pkt(0x30, o)); }, close: muere, cola: () => ws.bufferedAmount };
  }
  const caja = (aes) => { let fila = Promise.resolve(); return {
    cierra(o, sale) { fila = fila.then(async () => { const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aes, te.encode(JSON.stringify(o)))), r = new Uint8Array(12 + c.length); r.set(iv); r.set(c, 12); sale(r); }).catch(() => {}); },
    abre(b, f) { crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, aes, b.slice(12)).then((x) => f(JSON.parse(td.decode(x)))).catch(() => {}); } }; };
  // Se usa igual que una conexión de PeerJS: on('open' | 'data' | 'close'), send, close, open
  class Con { constructor(m) { this.h = {}; this.open = false; this.relevo = true; this.manda = m; this.visto = Date.now(); }
    on(e, f) { (this.h[e] = this.h[e] || []).push(f); } emit(e, d) { (this.h[e] || []).forEach((f) => { try { f(d); } catch (x) { console.error(x); } }); }
    send(o) { if (this.open) this.manda({ k: 'd', d: o }); }
    close(callado) { if (this.fin) return; this.fin = true; const a = this.open; this.open = false; if (!callado) this.manda({ k: 'bye' }); clearInterval(this.lat); this.limpia && this.limpia(); if (a) this.emit('close'); } }
  const vida = (c) => { c.lat = setInterval(() => { if (Date.now() - c.visto > 8000) return c.close(); c.manda({ k: 'hb' }); }, 2000); };
  const soporta = () => !!(window.crypto && crypto.subtle && window.WebSocket);
  /** El TV: queda escuchando; cada celular que llega se entrega en onCon */
  function espera(code, onCon) {
    let cerrado = false; const S = [], cs = new Map(); if (!soporta()) return { close() {} };
    clave(code).then(({ tema, aes }) => {
      const cj = caja(aes);
      const abre = (url, k) => { if (cerrado) return; const m = mqtt(url, tema + '/t', (b) => cj.abre(b, (o) => {
        if (!o || !o.u) return; let c = cs.get(o.u); const resp = (x) => cj.cierra(x, (r) => S[k] && S[k].pub(tema + '/' + o.u, r));
        if (o.k === 'hi') { if (!c) { c = new Con(resp); cs.set(o.u, c); c.limpia = () => { setTimeout(() => cs.delete(o.u), 3000); }; onCon(c); c.open = true; vida(c); c.emit('open'); } if (!c.fin) resp({ k: 'ok' }); return; }
        if (!c || c.fin) { if (o.k !== 'bye') resp({ k: 'bye' }); return; } c.visto = Date.now(); if (o.k === 'd') c.emit('data', o.d); else if (o.k === 'bye') c.close(true);
      }), null, () => { S[k] = null; if (!cerrado) setTimeout(() => abre(url, k), 6000); }); S[k] = m; };
      SERV.forEach(abre);
    }).catch(() => {});
    return { close() { cs.forEach((c) => c.close()); setTimeout(() => { cerrado = true; S.forEach((m) => m && m.close()); }, 150); } };
  }
  /** El celular: llama por todos los servidores y se queda con el primero por el que conteste el TV */
  function llama(code, onCon, info) {
    let cerrado = false, gano = null; const S = []; if (!soporta()) return { close() {} }; const u = rid();
    clave(code).then(({ tema, aes }) => {
      if (cerrado) return; const cj = caja(aes);
      SERV.forEach((url, k) => { let iv = 0, vivo = true; const manda = (o) => cj.cierra(Object.assign({ u }, o), (r) => S[k] && S[k].pub(tema + '/t', r));
        S[k] = mqtt(url, tema + '/' + u, (b) => cj.abre(b, (o) => {
          if (o.k === 'ok') { if (gano || cerrado) return; clearInterval(iv); const c = gano = new Con(manda); gano.k = k; c.open = true; c.cola = () => S[k] ? S[k].cola() : 0; c.limpia = () => setTimeout(() => S[k] && S[k].close(), 300); vida(c); S.forEach((m, j) => { if (j !== k && m) m.close(); }); onCon(c); c.emit('open'); return; }
          if (!gano || gano.k !== k) return; gano.visto = Date.now(); if (o.k === 'd') gano.emit('data', o.d); else if (o.k === 'bye') gano.close(true);
        }), () => { if (cerrado) return S[k].close(); info && info('servidor'); const di = () => { if (!gano && vivo && !cerrado) manda({ k: 'hi' }); }; di(); iv = setInterval(di, 1200); }, () => { vivo = false; clearInterval(iv); if (gano && gano.k === k) gano.close(true); });
      });
    }).catch(() => {});
    return { close() { cerrado = true; if (!gano) S.forEach((m) => m && m.close()); } };
  }
  window.MVEnlace = { espera, llama };
})();
