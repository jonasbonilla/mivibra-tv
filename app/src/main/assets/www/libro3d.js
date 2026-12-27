/* MiVibra TV — Libros con cuerpo: el mismo libro (tapa, lomo, hojas) está en el estante, vuela a su ficha,
   se abre hasta tu página y, al cerrar, vuelve a su puesto. Solo celular y PC (Lectura no está en el televisor).
   Los movimientos se calculan una vez y los lleva la tarjeta gráfica: no se traban mientras el libro carga. */
(function () {
  'use strict';
  var MV = window.MV, esc = MV.esc, api = MV.book3d = {};
  function cl(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function sm(x) { x = cl(x); return x * x * (3 - 2 * x); }
  function io(x) { x = cl(x); return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }
  function mix(a, b, t) { return a + (b - a) * t; }
  function seg(t, a, b) { return cl((t - a) / (b - a)); }
  function hash(s) { var h = 7; s = String(s || ''); for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; }
  api.mix = mix; api.sm = sm; api.io = io; api.seg = seg;
  function calm() { return !document.body.animate || document.documentElement.classList.contains('reduce') || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); }
  api.calm = calm;
  function rprefs() { try { return JSON.parse(localStorage.getItem('bp_reader') || '{}') || {}; } catch (e) { return {}; } }

  // ---------- Colores: de la portada cuando se puede leer; si no, uno propio de cada título ----------
  var COL = {};
  function tone(h, s, l) { return 'hsl(' + Math.round(h) + ',' + Math.round(s) + '%,' + Math.round(l) + '%)'; }
  api.colors = function (b, url) {
    var c = COL[b.key]; if (c) return c;
    var h = hash(b.name) % 360, s = 34 + hash(b.name + 'x') % 22;
    c = COL[b.key] = { base: tone(h, s, 27), deep: tone(h, s, 15), light: tone(h, Math.min(80, s + 25), 74), real: false };
    if (url && (/^data:/.test(url) || url.indexOf(location.origin) === 0 || /^\/|^[\w.]+\//.test(url))) {
      var im = new Image();
      im.onload = function () {
        try {
          var cv = document.createElement('canvas'); cv.width = 8; cv.height = 12; var x = cv.getContext('2d'); x.drawImage(im, 0, 0, 8, 12);
          var d = x.getImageData(0, 0, 8, 12).data, best = -1, r = 0, g = 0, bl = 0;
          for (var i = 0; i < d.length; i += 4) { var mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]), w = (mx - mn) * (1 + ((i / 4) % 8 < 2 ? .8 : 0)) + 8; if (mx > 236 && mn > 210) w = 1; if (w > best) { best = w; r = d[i]; g = d[i + 1]; bl = d[i + 2]; } }
          var M = Math.max(r, g, bl) / 255, m = Math.min(r, g, bl) / 255, D = M - m, L = (M + m) / 2, H = 0, SS = D ? D / (1 - Math.abs(2 * L - 1) || 1) : 0;
          if (D) { H = M * 255 === r ? ((g - bl) / 255 / D) % 6 : M * 255 === g ? (bl - r) / 255 / D + 2 : (r - g) / 255 / D + 4; H = (H * 60 + 360) % 360; }
          SS = Math.min(68, SS * 100); c.base = tone(H, SS, Math.max(20, Math.min(40, L * 100))); c.deep = tone(H, SS, 14); c.light = tone(H, Math.min(85, SS + 20), 76); c.real = true;
          [].forEach.call(document.querySelectorAll('[data-b3="' + (window.CSS && CSS.escape ? CSS.escape(b.key) : b.key) + '"]'), function (e) { paint(e, c); if (e.classList.contains('b3')) [].forEach.call(e.querySelectorAll('.b3sl'), function (x) { x.remove(); }); });
        } catch (e) {}
      };
      im.src = url;
    }
    return c;
  };
  function paint(e, c) { e.style.setProperty('--b', c.base); e.style.setProperty('--bd', c.deep); e.style.setProperty('--bl', c.light); }

  // ---------- El libro ----------
  // ---------- Medidas: el grosor sale de lo largo que es el libro ----------
  var LEN = null, ASKED = {};
  function lens() { return LEN || (LEN = MV.load('bookLen', {}) || {}); }
  /** Páginas del libro (0 = todavía no se sabe: se aprende al abrirlo o si ya está en el equipo). */
  api.pages = function (b) {
    if (lens()[b.key]) return lens()[b.key];
    var p = MV.readProgress ? MV.readProgress(b.key) : null;
    return p && p.total > 1 && b.fmt !== 'epub' && p.pct == null && !p.chap ? p.total : parseInt(b.pages, 10) || 0;
  };
  api.setPages = function (key, n) { n = Math.round(+n || 0); if (!key || n < 1 || lens()[key] === n) return false; LEN[key] = n; var k = Object.keys(LEN); if (k.length > 4000) k.slice(0, 500).forEach(function (x) { delete LEN[x]; }); MV.save('bookLen', LEN); return true; };
  /** Pregunta, uno por uno, el largo de los que ya están en el equipo (no descarga nada). */
  api.learn = function (list, done) {
    if (!MV.native || !MV.A || !MV.A.bookLen) return;
    var q = list.filter(function (b) { return !api.pages(b) && !ASKED[b.key]; }).slice(0, 60), any = false;
    (function next() {
      var b = q.shift(); if (!b) { if (any) done(); return; }
      ASKED[b.key] = 1;
      MV.call('bookLen', [JSON.stringify({ url: b.entry ? '' : b.url || '', path: b.entry ? '' : b.path || '', entry: b.entry || '', packUrl: b.packUrl || '' })]).then(function (d) { if (d && api.setPages(b.key, d.n)) any = true; }).catch(function () {}).then(next);
    })();
  };
  /** Grosor respecto a la altura: 100 páginas delgado, 300 normal, 900 o más un tomo gordo. */
  api.thick = function (b) { var n = api.pages(b); return n ? Math.max(.05, Math.min(.18, .03 + .0036 * Math.sqrt(n))) : .092; };
  /** «Tal saga - Vol 06» → «tal saga»: los tomos de una colección miden lo mismo de alto. */
  function series(t) { return String(t || '').toLowerCase().replace(/[\s,.:;–—-]*(\b(vol(umen|ume)?|tomo|libro|book|parte|part|cap[ií]tulo|n[º°])\.?|#)?\s*\d+\s*$/i, '').replace(/[\s,.:;–—-]+((vol(umen|ume)?|tomo|libro|book|parte|part)\.?\s+)?[ivxl]+\s*$/i, '').trim() || String(t || ''); }
  api.series = series;
  api.size = function (b, H) { var h = Math.round(H * (.93 + hash(series(b.name)) % 8 / 100)); return { h: h, w: Math.round(h * .665), d: Math.round(h * api.thick(b)) }; };
  function title(b) { return MV.cleanTitle ? (MV.cleanTitle(b.name) || b.name) : b.name; }
  function px(o) { return Object.keys(o).map(function (k) { return k + ':' + (typeof o[k] === 'number' ? o[k].toFixed(1) + 'px' : o[k]); }).join(';'); }
  function face(cls, x, y, w, h, tf, inner) { return '<div class="b3f ' + cls + '" style="' + px({ left: x, top: y, width: w, height: h }) + ';transform:' + tf + '">' + (inner || '') + '</div>'; }
  function coverIn(b, url, g) {
    // Sin portada: tapa de tela con el título grabado
    return '<div class="b3cloth" style="font-size:' + (g.w * .105).toFixed(1) + 'px"><span><b>' + esc(title(b)) + '</b>' + (b.author ? '<i>' + esc(b.author) + '</i>' : '') + '</span></div>' + (url ? '<img src="' + esc(url) + '" alt="" decoding="async" draggable="false" onerror="this.remove()">' : '') + '<u class="b3gr"></u><u class="b3gl"></u>';
  }
  /** Origen en el centro de la base. mid = lo que va entre las hojas y la tapa (las hojas que pasan). */
  api.solid = function (b, url, g, mid) {
    var w = g.w, h = g.h, d = g.d, r = d / 2, t = Math.max(1.6, d * .055), iw = w - 4, ih = h - 7;
    var sp = url && !api.colors(b, url).real ? '<div class="b3sl" style="background-image:url(&quot;' + esc(url) + '&quot;);background-size:' + (w / d * 100).toFixed(0) + '% 100%"></div>' : '';
    return '<div class="b3bd">' +
      face('b3cb', -w / 2, -h, w, h, 'translateZ(' + (-r) + 'px)') +                                     // contratapa (por dentro)
      face('b3cb', -w / 2, -h, w, h, 'translateZ(' + (-r - .3) + 'px) rotateY(180deg)') +
      face('b3ed', -r, -h + 3.5, d - 2 * t, ih, 'translateX(' + (w / 2 - 4 + t) + 'px) rotateY(90deg)') +   // canto de las hojas
      face('b3et', -w / 2, -h + 3.5 - (d - 2 * t) / 2, iw, d - 2 * t, 'rotateX(90deg)') +
      face('b3pg R b3top', -w / 2, -h + 3.5, iw, ih, 'translateZ(' + (r - t - .6) + 'px)') + (mid || '') +
      face('b3bo', -t / 2, -h, t, h, 'translate3d(' + (w / 2) + 'px,0,' + (-r + t / 2) + 'px) rotateY(90deg)') +
      '<div class="b3h" style="transform:translate3d(' + (-w / 2) + 'px,0,' + r + 'px)">' +
        face('b3cv', 0, -h, w, h, 'none', coverIn(b, url, g)) +
        face('b3en', 0, -h, w, h, 'translateZ(' + (-t) + 'px) rotateY(180deg)', '<u></u>') +
        face('b3bo', w - t / 2, -h, t, h, 'translateZ(' + (-t / 2) + 'px) rotateY(90deg)') +
        face('b3bo', 0, -h - t / 2, w, t, 'translateZ(' + (-t / 2) + 'px) rotateX(90deg)') + '</div>' +
      face('b3sp', -r, -h, d, h, 'translateX(' + (-w / 2) + 'px) rotateY(-90deg)', sp + '<i></i><b style="font-size:' + Math.max(9, Math.min(d * .44, h * .052)).toFixed(1) + 'px">' + esc(title(b)) + '</b><i></i><u class="b3sh"></u>') +
      '<div class="b3rb" style="' + px({ left: w * .2, top: -h - h * .045, width: w * .045, height: h * .08 }) + ';transform:translateZ(' + (r - t - 3) + 'px)"></div></div>';
  };
  api.el = function (b, url, g, mid) { var e = document.createElement('div'); e.className = 'b3'; e.setAttribute('data-b3', b.key); paint(e, api.colors(b, url)); e.innerHTML = api.solid(b, url, g, mid); return e; };

  // ---------- Movimiento calculado de una vez ----------
  function bake(el, ms, f, o) {
    if (!el) return null;
    var n = Math.max(2, Math.min(44, Math.round(ms / 26))), k = [];
    for (var i = 0; i <= n; i++) k.push(f(i / n));
    var a = el.animate(k, Object.assign({ duration: ms, fill: 'both' }, o || {})); return a;
  }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function tf(x, y, z, s, rx, ry) { return 'translate3d(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px,' + z.toFixed(2) + 'px) scale(' + s.toFixed(4) + ') rotateX(' + rx.toFixed(2) + 'deg) rotateY(' + ry.toFixed(2) + 'deg)'; }

  // Un libro girado ocupa un poco más en pantalla que su portada de frente: se descuenta para que salga y caiga justo encima
  function grow(w, d, ry) { var a = Math.abs(ry) * Math.PI / 180; return 1 / (1 - (Math.sin(a) * w / 2 + Math.cos(a) * d / 2) / 1500); }
  function off(d, ry) { return Math.sin(ry * Math.PI / 180) * d / 2; }

  /** Vuelo de un libro ya puesto en su sitio, desde donde estaba (rect) hasta ahí. */
  api.fly = function (el, rect, to, ry0, ry1, ms, th) {
    var d3 = to.height * (th || .1), s = rect.height / (to.height * grow(to.width, d3, ry0)), dx = rect.left + rect.width / 2 - to.left - to.width / 2 - off(d3, ry0) * s, dy = rect.top + rect.height / 2 - to.top - to.height / 2;
    return bake(el, ms || 760, function (t) { var e = io(t), up = Math.sin(Math.PI * e) * 34; return { transform: tf(dx * (1 - e), dy * (1 - e) - up, up * 2.2, mix(s, 1, e), 0, mix(ry0, ry1, e)) }; });
  };

  // ---------- Sonido de papel (respeta el ajuste del lector) ----------
  var ac = null, nb = null;
  function sound(kind, at) {
    var m = rprefs().sound || 'on'; if (m === 'off') return;
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume();
      if (!nb) { nb = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); var d = nb.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
      var v = m === 'soft' ? .16 : .34, t = ac.currentTime + .02 + (at || 0) / 1000;
      var burst = function (st, du, type, f0, f1, g) {
        var s = ac.createBufferSource(), f = ac.createBiquadFilter(), e = ac.createGain(); s.buffer = nb; f.type = type; f.Q.value = .8;
        f.frequency.setValueAtTime(f0, st); f.frequency.exponentialRampToValueAtTime(f1, st + du);
        e.gain.setValueAtTime(.0001, st); e.gain.exponentialRampToValueAtTime(g * v, st + Math.min(.03, du / 4)); e.gain.exponentialRampToValueAtTime(.0001, st + du);
        s.connect(f); f.connect(e); e.connect(ac.destination); s.start(st, Math.random() * .4); s.stop(st + du + .02);
      };
      if (kind === 'tapa') { burst(t, .5, 'bandpass', 420, 1200, .7); burst(t + .5, .16, 'lowpass', 380, 130, 1.5); }
      else if (kind === 'cierra') burst(t, .2, 'lowpass', 520, 110, 1.9);
      else burst(t, .17, 'bandpass', 1700 + Math.random() * 900, 4200, .8);
    } catch (e) {}
  }

  // ---------- Abrir y cerrar ----------
  var PAPER = { light: ['#eee1c8', '#2b241b'], sepia: ['#e4cfa3', '#3a2c18'], dark: ['#1d1a16', '#d8cfc0'] }, PLAIN = { light: ['#faf7f0', '#222'], sepia: ['#f1e7d0', '#3b2f20'], dark: ['#121212', '#ddd'] };
  var cur = null;   // libro abierto: { key, ov, … }
  function pages(txt, n, u) {
    // Texto del propio libro para las hojas que corren; si aún no llegó, renglones
    if (!txt) return '<div class="b3ln"></div>';
    var L = 1000, st = (n * L) % Math.max(1, txt.length - L); if (st) st = txt.indexOf(' ', st) + 1;
    return '<div class="b3tx" style="font-size:' + u.toFixed(2) + 'px"><p>' + esc(txt.substr(st, L)).replace(/\n+/g, '</p><p>') + '</p></div>';
  }
  function fromWhere(key) {
    var f = document.querySelector('#modal .bsdp .b3cv');
    if (f) return { r: f.getBoundingClientRect(), ry: window.innerWidth < 768 ? 26 : -28 };
    var s = MV.bookShelf && MV.bookShelf.spot && MV.bookShelf.spot(key); if (s) return { r: s.getBoundingClientRect(), ry: 30, slot: s };
    var c = [].filter.call(document.querySelectorAll('.bcard, .lb-card, .tgcard'), function (x) { return x.dataset.arg === key || 'lib:' + x.dataset.arg === key; })[0];
    c = c && (c.querySelector('.bc, .lb-cover') || c); if (!c) return null;
    var r = c.getBoundingClientRect(); return r.width > 20 && r.bottom > 0 && r.top < window.innerHeight ? { r: r, ry: 0 } : null;
  }
  api.active = function () { return !!cur && cur.st !== 'hecho'; };
  api.closing = function () { return !!cur && cur.st === 'cerrando'; };
  /** Empieza la apertura. El lector avisa con ready() cuando la página ya está dibujada. */
  api.open = function (b) {
    kill();
    if (calm() || rprefs().intro === 'off') return false;
    var W = window.innerWidth, H = window.innerHeight, lite = !!MV.lite, url = (MV.bookShelf && MV.bookShelf.coverOf && MV.bookShelf.coverOf(b)) || b.poster || '';
    var w = Math.round(Math.min(W * .465, H * .58 * .665, 330)), g = { w: w, h: Math.round(w / .665), d: Math.round(Math.max(13, w / .665 * api.thick(b))) };
    var pct = MV.readProgress ? (MV.readProgress(b.key) || {}) : {}; pct = pct.pct != null ? pct.pct : pct.total ? (pct.page || 0) / pct.total : 0;
    var N = lite ? 3 : 3 + Math.round(cl(pct) * 5), SG = lite ? 2 : 3, pw = g.w - 4, ph = g.h - 7, sw = pw / SG, comic = b.kind === 'manga' || b.kind === 'manhwa' || b.kind === 'comic';
    var rp = rprefs(), pc = (rp.paper === 'off' ? PLAIN : PAPER)[rp.theme || 'light'] || PAPER.light; if (comic) pc = ['#f6f4ef', '#26221d'];
    var txt = String(b.plot || b.desc || b.description || ((MV.bookShelf && MV.bookShelf.metaOf && MV.bookShelf.metaOf(b)) || {}).d || ''), u = g.w * .043;
    if (txt.length < 700) txt = '';
    var pg = function (n) { return comic ? '<div class="b3cm c' + n % 3 + '"><i></i><i></i><i></i><i></i></div>' : pages(txt, n, u); };
    var leaf = function (i) {
      var h = '';
      for (var k = SG - 1; k >= 0; k--) {
        var bx = (SG - 1 - k) * sw;
        h = '<div class="b3sg" style="transform:translateX(' + (k ? sw : 0).toFixed(2) + 'px)">' +
          face('b3pg R', 0, -g.h + 3.5, sw + .6, ph, 'none', '<div class="b3in" style="left:' + (-k * sw).toFixed(2) + 'px;width:' + pw + 'px">' + (i ? pg(i * 2) : '<div class="b3ti" style="font-size:' + (g.w * .085).toFixed(1) + 'px"><b>' + esc(title(b)) + '</b><i>' + esc(b.author || '') + '</i></div>') + '</div><u class="b3sh a"></u>') +
          face('b3pg L', 0, -g.h + 3.5, sw + .6, ph, 'rotateY(180deg)', '<div class="b3in" style="left:' + (-bx).toFixed(2) + 'px;width:' + pw + 'px">' + pg(i * 2 + 1) + '</div><u class="b3sh b"></u>') + h + '</div>';
      }
      return '<div class="b3lf" style="transform:translate3d(' + (-g.w / 2) + 'px,0,0)">' + h + '</div>';
    };
    var lv = ''; for (var i = 0; i < N; i++) lv += leaf(i);
    var ov = document.createElement('div'); ov.className = 'b3ov'; ov.style.setProperty('--pg', pc[0]); ov.style.setProperty('--ik', pc[1]);
    if (rp.theme === 'dark' && !comic) ov.classList.add('dark');
    ov.innerHTML = '<div class="b3bg"></div><div class="b3gw"' + (url ? ' style="background-image:url(&quot;' + esc(url) + '&quot;)"' : '') + '></div><div class="b3st"><div class="b3mv"></div></div><div class="b3ms">Abriendo el libro…</div>';
    var bk = api.el(b, url, g, '<div class="b3lv">' + lv + '</div>'); bk.style.transform = 'translateY(' + g.h / 2 + 'px)';
    ov.querySelector('.b3mv').appendChild(bk);
    var from = fromWhere(b.key), q = function (s) { return ov.querySelector(s); };
    paint(ov, api.colors(b, url));
    document.body.appendChild(ov);
    var spread = !comic && W >= 960 && W > H * 1.15;
    var c = cur = { key: b.key, b: b, ov: ov, g: g, W: W, H: H, N: N, SG: SG, sw: sw, pw: pw, ph: ph, spread: spread, mv: q('.b3mv'), hg: q('.b3h'), lf: [].slice.call(ov.querySelectorAll('.b3lf')), pg: pg, u: u, comic: comic, an: [], st: 'abriendo', at: performance.now(), z0: g.d / 2 - Math.max(1.6, g.d * .055), s0: 1, cy: -H * .02 };
    var keep = function (a) { if (a) c.an.push(a); return a; };
    // 1) sale de donde estaba y llega al centro mientras se levanta la tapa
    var r = from ? from.r : { left: W / 2 - w * .3, top: H / 2 - g.h * .3, width: w * .6, height: g.h * .6 }, x0 = r.left + r.width / 2 - W / 2, y0 = r.top + r.height / 2 - H / 2, ry0 = from ? from.ry : 0, k0 = r.height / (g.h * grow(g.w, g.d, ry0)); x0 -= off(g.d, ry0) * k0;
    if (from && from.slot) from.slot.closest('.bst').style.opacity = '0';
    keep(ov.querySelector('.b3bg').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, fill: 'both', easing: 'ease-out' }));
    keep(q('.b3gw').animate([{ opacity: 0 }, { opacity: .5 }], { duration: 700, fill: 'both' }));
    var D1 = 1080;
    keep(bake(c.mv, D1, function (t) { var e = io(t / .66), o = io(seg(t, .3, .95)); return { transform: tf(mix(x0, 0, e) + g.w / 2 * o, mix(y0, c.cy, e) - Math.sin(Math.PI * e) * 26, 0, mix(k0, 1, e), 15 * o, mix(ry0, 0, e)) }; }));
    keep(bake(c.hg, D1, function (t) { return { transform: hinge(c, io(seg(t, .3, .97))) }; }));
    keep(q('.b3rb').animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, delay: 300, fill: 'both' }));
    c.lf.forEach(function (e, j) { e.style.transform = leafAt(c, j, 0); e.style.opacity = 1; });
    sound('tapa', 380);
    // 2) corren las hojas hasta donde vas
    var step = lite ? 130 : 92, dur = lite ? 480 : 600, d0 = 820;
    c.lf.forEach(function (e, j) { flip(c, j, d0 + j * step, dur, false).forEach(keep); sound('hoja', d0 + j * step + 120); });
    c.t1 = d0 + (N - 1) * step + dur - 60;
    ov.addEventListener('click', api.skip);
    c.msT = setTimeout(function () { if (cur === c && c.st === 'abriendo' && !c.rd) { c.slow = 1; q('.b3ms').classList.add('on'); keep(idle(c)); } }, c.t1 + 350);
    return true;
  };
  function hinge(c, o) { return 'translate3d(' + (-c.g.w / 2).toFixed(1) + 'px,0,' + (c.g.d / 2 + mix(0, 1.6, o)).toFixed(2) + 'px) rotateY(' + (-180 * o).toFixed(2) + 'deg)'; }
  function leafAt(c, j, q) { return 'translate3d(' + (-c.g.w / 2).toFixed(1) + 'px,0,' + mix(c.z0 + .3 + (c.N - j) * .12, c.g.d / 2 + 3 + Math.max(1.6, c.g.d * .055) + j * .4, q).toFixed(2) + 'px)'; }
  function flip(c, j, at, ms, back) {
    var o = { delay: at }, L = c.lf[j], S = L.querySelectorAll('.b3sg'), out = [], q = function (t) { t = io(t); return back ? 1 - t : t; };
    out.push(bake(L, ms, function (t) { return { transform: leafAt(c, j, q(t)) }; }, o));
    [].forEach.call(S, function (s, k) {
      out.push(bake(s, ms, function (t) { var e = q(t), bd = (back ? -1 : 1) * 25 * Math.sin(Math.PI * e); return { transform: 'translateX(' + (k ? c.sw : 0).toFixed(2) + 'px) rotateY(' + (k ? bd * .95 : -180 * e - bd).toFixed(2) + 'deg)' }; }, o));
      var a = s.querySelector('.a'), b = s.querySelector('.b');
      out.push(bake(a, ms, function (t) { return { opacity: .3 * Math.sin(Math.PI * q(t)) }; }, o), bake(b, ms, function (t) { return { opacity: .3 * (1 - q(t)) }; }, o));
    });
    return out;
  }
  // Mientras termina de bajar: la hoja respira
  function idle(c) { return c.mv.animate([{ transform: tf(c.g.w / 2, c.cy, 0, 1, 15, 0) }, { transform: tf(c.g.w / 2, c.cy - 7, 0, 1.012, 12, 1.6) }], { duration: 1700, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' }); }
  api.msg = function (t) { if (cur && cur.st === 'abriendo') cur.ov.querySelector('.b3ms').textContent = t; };
  api.text = function (t) {
    if (!cur || cur.comic || !t || t.length < 700) return; var c = cur, n = c.pg = function (k) { return pages(t, k, c.u); };
    c.lf.forEach(function (L, j) { [].forEach.call(L.querySelectorAll('.b3pg.L .b3in'), function (e) { e.innerHTML = n(j * 2 + 1); }); if (j) [].forEach.call(L.querySelectorAll('.b3pg.R .b3in'), function (e) { e.innerHTML = n(j * 2); }); });
    c.ov.querySelector('.b3top').innerHTML = '<div class="b3in" style="left:0;width:' + c.pw + 'px">' + n(c.N * 2) + '</div>';
  };
  /** o.el = lector que se encoge dentro del libro (EPUB) · o.node/o.rect = la imagen o la hoja que ya está en pantalla (cómics y PDF). */
  api.ready = function (o) {
    var c = cur; if (!c || c.st !== 'abriendo' || c.rd) return;
    c.rd = o; if (o.el) o.el.style.opacity = '0';
    target(c);
    if (c.fast) return finish(c, true);
    wait(Math.max(0, c.t1 - (performance.now() - c.at))).then(function () { if (cur === c && c.st === 'abriendo') zoom(c); });
  };
  function target(c) {
    var o = c.rd, W = c.W, H = c.H;
    if (o.node) {
      var r = o.node.getBoundingClientRect(), nw = o.node.naturalWidth || o.node.width || r.width, nh = o.node.naturalHeight || o.node.height || r.height, a = nw / (nh || 1), cw = Math.min(c.pw, c.ph * a), ch = cw / a, top = c.ov.querySelector('.b3top');
      var rh = Math.min(r.height, r.width / a), rw = rh * a;   // lo que ocupa de verdad (sin los bordes)
      if (o.node.tagName === 'CANVAS') { c.ov.style.setProperty('--pg', '#fbfaf7'); c.ov.style.setProperty('--ik', '#26221d'); }
      top.innerHTML = ''; top.style.backgroundImage = 'none';
      try { var cv = document.createElement('canvas'), k = Math.min(1, 1100 / nw); cv.width = nw * k; cv.height = nh * k; cv.getContext('2d').drawImage(o.node, 0, 0, cv.width, cv.height); cv.style.cssText = 'position:absolute;left:' + (c.pw - cw) / 2 + 'px;top:' + (c.ph - ch) / 2 + 'px;width:' + cw + 'px;height:' + ch + 'px'; top.appendChild(cv); } catch (e) {}
      c.s1 = Math.max(.5, rw / cw); c.tx = r.left + r.width / 2 - W / 2 + 2 * c.s1; c.ty = r.top + (rh < r.height && r.height > H ? rh / 2 : r.height / 2) - H / 2; c.one = 1;
    } else if (c.spread) { c.s1 = W / (2 * c.pw); c.tx = c.g.w / 2 * c.s1; c.ty = 0; }
    else { c.s1 = Math.max(W / c.pw, H / c.ph); c.tx = 2 * c.s1; c.ty = 0; }
  }
  // 3) se acerca hasta que la página es la pantalla (la página que crece es la de verdad)
  function zoomKf(c) {
    return function (t) { var e = io(t), s = Math.exp(mix(0, Math.log(c.s1), e)), f = (s - 1) / (c.s1 - 1 || 1); return { s: s, x: mix(c.g.w / 2, c.tx, f), y: mix(c.cy, c.ty, f), rx: 15 * (1 - sm(t / .55)), z: -c.g.d / 2 * e }; };
  }
  function elKf(c, p) { var k = p.s / c.s1, cx = c.spread ? p.x - c.g.w / 2 * p.s : p.x - 2 * p.s; return { transform: 'translate(' + cx.toFixed(2) + 'px,' + p.y.toFixed(2) + 'px) scale(' + k.toFixed(4) + ')' }; }
  function zoom(c) {
    c.st = 'entrando'; clearTimeout(c.msT); c.ov.querySelector('.b3ms').classList.remove('on');
    var ms = 640, z = zoomKf(c), el = c.rd.el;
    bake(c.mv, ms, function (t) { var p = z(t); return { transform: tf(p.x, p.y, p.z, p.s, p.rx, 0) }; });
    if (el) { el.style.zIndex = 65; el.style.transformOrigin = '50% 50%'; c.ea = bake(el, ms, function (t) { var k = elKf(c, z(t)); k.opacity = sm(seg(t, .34, .72)); return k; }); }
    wait(ms + 20).then(function () { if (cur === c && c.st === 'entrando') finish(c); });
  }
  function finish(c, fast) {
    c.st = 'hecho'; clearTimeout(c.msT); show();
    var el = c.rd && c.rd.el; if (c.ea) c.ea.cancel(); c.ea = null;
    if (el) { el.style.opacity = ''; el.style.zIndex = 61; el.style.transform = ''; }
    c.ov.style.pointerEvents = 'none';
    var a = c.ov.animate([{ opacity: 1 }, { opacity: 0 }], { duration: el && !fast ? 60 : 220, fill: 'both' });
    a.onfinish = function () { if (cur === c && c.st === 'hecho') { c.ov.style.display = 'none'; a.cancel(); } };
    if (el && el.contentWindow) try { el.contentWindow.postMessage({ mbr: 1, type: 'fxdone' }, '*'); } catch (e) {}
  }
  /** Tocar o una tecla: salta la animación. */
  api.skip = function () { var c = cur; if (!c || c.st === 'hecho') return; if (c.st === 'cerrando') { if (c.end) c.end(); return; } if (c.rd) finish(c, true); else { c.fast = 1; c.ov.querySelector('.b3ms').classList.add('on'); } };
  /** No abrió, o te devolviste antes de tiempo. */
  api.abort = function () { var c = cur; if (!c) return; cur = null; clearTimeout(c.msT); c.ov.style.pointerEvents = 'none'; var a = c.ov.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, fill: 'both' }); a.onfinish = function () { c.ov.remove(); }; if (c.rd && c.rd.el) { c.rd.el.style.opacity = ''; c.rd.el.style.transform = ''; } show(); };
  function kill() { if (cur) { clearTimeout(cur.msT); cur.ov.remove(); cur = null; } show(); }
  function show() { [].forEach.call(document.querySelectorAll('.bst'), function (e) { e.style.opacity = ''; }); }
  api.canClose = function (key) { return !!cur && cur.key === key && cur.st === 'hecho' && !calm(); };
  /** Cierra: la página se encoge dentro del libro, vuelven las hojas, cae la tapa y el libro regresa a su puesto. */
  api.close = function (o) {
    var c = cur; if (!c || c.st !== 'hecho') return false;
    c.st = 'cerrando'; if (o.node) { c.rd = { node: o.node }; try { target(c); } catch (e) {} } else c.rd = { el: o.el };
    c.ov.getAnimations && c.ov.getAnimations().forEach(function (a) { a.cancel(); });
    c.ov.style.display = ''; c.ov.style.opacity = ''; c.ov.style.pointerEvents = '';
    var M1 = 430, z = zoomKf(c), el = o.el, box = o.box;
    c.lf.forEach(function (e, j) { flip(c, j, 0, 1, false); });
    c.mz = bake(c.mv, M1, function (t) { var p = z(1 - t); return { transform: tf(p.x, p.y, p.z, p.s, p.rx, 0) }; });
    if (el) { el.style.zIndex = 65; bake(el, M1, function (t) { var k = elKf(c, z(1 - t)); k.opacity = 1 - sm(seg(t, .4, .8)); return k; }); }
    else if (box) { box.style.zIndex = 65; box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: 'both' }); }
    c.end = function () { if (cur !== c) return; cur = null; c.ov.style.pointerEvents = 'none'; show(); var a = c.ov.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'both' }); a.onfinish = function () { c.ov.remove(); }; };
    var st = 46, ld = 380, cv = Math.min(260, (c.N - 1) * st + ld * .45), M2 = Math.max(cv + 460, (c.N - 1) * st + ld);
    wait(M1 - 40).then(function () {
      if (cur !== c) return; if (box) box.remove();
      c.lf.forEach(function (e, j) { flip(c, j, (c.N - 1 - j) * st, ld, true); });
      sound('hoja', 40); sound('hoja', 130); sound('cierra', cv + 380);
      bake(c.hg, 460, function (t) { return { transform: hinge(c, 1 - io(t)) }; }, { delay: cv });
      bake(c.mv, 460, function (t) { var e = 1 - io(t); return { transform: tf(c.g.w / 2 * e, c.cy, 0, 1, 15 * e, 0) }; }, { delay: cv });
      return wait(M2 + 20);
    }).then(function () {
      if (cur !== c) return;
      var to = fromWhere(c.key), W = c.W, H = c.H, M3 = 560;
      c.ov.style.pointerEvents = 'none'; c.ov.querySelector('.b3rb').getAnimations().forEach(function (a) { a.cancel(); });
      c.ov.querySelector('.b3bg').animate([{ opacity: 1 }, { opacity: 0 }], { duration: M3 * .8, fill: 'both' }); c.ov.querySelector('.b3gw').animate([{ opacity: .5 }, { opacity: 0 }], { duration: M3 * .8, fill: 'both' });
      if (!to) return c.end();
      if (to.slot) to.slot.closest('.bst').style.opacity = '0';
      var r = to.r, x1 = r.left + r.width / 2 - W / 2, y1 = r.top + r.height / 2 - H / 2, k1 = r.height / (c.g.h * grow(c.g.w, c.g.d, to.ry)); x1 -= off(c.g.d, to.ry) * k1;
      bake(c.mv, M3, function (t) { var e = io(t); return { transform: tf(x1 * e, mix(c.cy, y1, e) - Math.sin(Math.PI * e) * 24, 0, mix(1, k1, e), 0, to.ry * e) }; });
      return wait(M3).then(function () { if (cur === c) c.end(); });
    });
    return true;
  };

  // ---------- Pasar la hoja en cómics y PDF ----------
  var tl = null;
  /** old = la página que se va (imagen o lienzo) y dónde está; dir 1 adelante, -1 atrás; rtl = manga. */
  api.turn = function (holder, old, r, dir, rtl) {
    if (tl) { tl.remove(); tl = null; }
    if (calm() || MV.lite || rprefs().flip === 'none' || !old || r.width < 40) return;
    var n = 6, sw = r.width / n, k = Math.min(1.5, window.devicePixelRatio || 1), nw = old.naturalWidth || old.width, nh = old.naturalHeight || old.height; if (!nw || !nh) return;
    var side = rtl ? -1 : 1, h = null, i, S = [];
    var ov = document.createElement('div'); ov.className = 'b3tn'; ov.style.cssText = 'left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px;--pg:#f8f6f1';
    try {
      for (i = n - 1; i >= 0; i--) {
        var s = document.createElement('div'), cv = document.createElement('canvas'), bk = document.createElement('div'), sh = document.createElement('u'), ix = rtl ? n - 1 - i : i;
        s.className = 'b3sg'; cv.className = bk.className = 'b3f'; bk.className += ' b3pg'; sh.className = 'b3f';
        cv.width = Math.ceil(sw * k) + 1; cv.height = Math.round(r.height * k); cv.getContext('2d').drawImage(old, nw / n * ix, 0, nw / n, nh, 0, 0, cv.width, cv.height);
        [cv, bk, sh].forEach(function (e) { e.style.cssText = 'left:' + (rtl ? -sw - .4 : 0) + 'px;top:0;width:' + (sw + .8) + 'px;height:' + r.height + 'px'; }); bk.style.transform = 'rotateY(180deg)'; sh.style.background = '#000'; sh.style.opacity = 0;
        s.appendChild(cv); s.appendChild(sh); s.appendChild(bk); if (h) s.appendChild(h); h = s; S.unshift([s, sh, bk]);
      }
    } catch (e) { return; }
    var lf = document.createElement('div'); lf.className = 'b3lf'; lf.style.left = rtl ? r.width + 'px' : 0; lf.style.opacity = 1; lf.appendChild(h);
    var ca = document.createElement('div'); ca.className = 'b3ca'; ov.appendChild(ca); ov.appendChild(lf); holder.appendChild(ov); tl = ov;
    var ms = 560, q = function (t) { t = io(t); return dir > 0 ? t : 1 - t; };
    S.forEach(function (x, j) {
      bake(x[0], ms, function (t) { var e = q(t), bd = 13 * Math.sin(Math.PI * e); return { transform: 'translateX(' + (j ? sw * side : 0).toFixed(2) + 'px) rotateY(' + (side * (j ? bd : -180 * e - bd * 2.2)).toFixed(2) + 'deg)' }; });
      bake(x[1], ms, function (t) { return { opacity: .16 * Math.sin(Math.PI * q(t)) }; });
    });
    bake(ca, ms, function (t) { var e = q(t); return { opacity: .5 * Math.sin(Math.PI * e), transform: 'translateX(' + (side * r.width * (Math.max(0, Math.cos(Math.PI * e)) - 1) * (rtl ? 1 : 1)).toFixed(1) + 'px)' }; });
    // Página suelta: al pasar del lomo se desvanece (no hay página izquierda)
    bake(ov, ms, function (t) { return { opacity: 1 - sm(seg(q(t), .62, .96)) }; }).onfinish = function () { if (tl === ov) tl = null; ov.remove(); };
    sound('hoja', 60);
  };
})();
