/* MiVibra TV — Lectura: estante de madera con libros de verdad (tapa, lomo y hojas, en libro3d.js).
   Los libros muestran el lomo; el del centro sale del estante y gira hasta mostrar su portada.
   ◀ ▶ (o arrastrar / rueda) recorren el estante, OK abre la ficha: el mismo libro vuela hasta ella. */
(function () {
  'use strict';
  var MV = window.MV, D = window.MVD, IC = D.ICON, esc = MV.esc;
  var KINDS = { manga: 'Manga', manhwa: 'Manhwa', comic: 'Cómic', libro: 'Libro', revista: 'Revista' };
  var POOL = 11;   // libros dibujados a cada lado del centro
  var sh = null;   // estado del estante montado

  function clean(t) { return MV.cleanTitle ? (MV.cleanTitle(t) || t) : t; }
  function pctOf(b) {
    var p = MV.readProgress ? MV.readProgress(b.key) : null;
    return p && p.pct != null ? Math.round(p.pct * 100) : p && p.total ? Math.round(((b.fmt === 'epub' ? p.chap : p.page) + 1) / p.total * 100) : 0;
  }
  function cover(b) { if (!b.poster && MV.bookCover) b.poster = MV.bookCover(b.key); if (b.poster) return b.poster; var m = metaOf(b); return (m && m.c) || ''; }
  var api = MV.bookShelf = {};
  /** HTML del estante (va dentro de la vista Lectura; lo anima mount()). */
  api.html = function (list) {
    if (!list.length) return '';
    var ar = function (d) { return '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="' + d + '"/></svg>'; };
    return '<section class="bshelf" id="bshelf"><div class="bswall"></div><div class="bsgw" id="bsGa"></div><div class="bsgw" id="bsGb"></div>' +
      '<h3>Leyendo ahora <small class="muted">' + list.length + '</small></h3>' +
      '<div class="bsplk" aria-hidden="true"><div class="tp"></div><div class="fr"></div></div>' +
      '<button class="bsstage f" id="bsStage" data-act="bsOpen" data-autofocus aria-label="Estante de libros: usa ◀ ▶ para recorrerlo y OK para abrir"><div class="bscenter" id="bsCenter"></div></button>' +
      '<button class="bsarrow l f" data-act="bsStep" data-arg="-1" aria-label="Anterior">' + ar('M15 5l-7 7 7 7') + '</button><button class="bsarrow r f" data-act="bsStep" data-arg="1" aria-label="Siguiente">' + ar('M9 5l7 7-7 7') + '</button>' +
      '<div class="bscap" id="bsCap"><div class="m"><div class="t" id="bsT"></div></div><div class="m"><div class="y" id="bsY"></div></div><div class="bsbar"><i id="bsB"></i></div></div></section>';
  };

  /** Pone en marcha el estante con la lista que se ve ahora. */
  api.mount = function (list) {
    var root = document.getElementById('bshelf');
    if (!root) { stop(); sh = null; return; }
    var keys = list.map(function (b) { return b.key; }), old = sh && sh.n ? sh.list[mod(Math.round(sh.T), sh.n)] : null, start = 0;
    var want = old ? old.key : MV.load('bsLast', ''); if (want && keys.indexOf(want) >= 0) start = keys.indexOf(want);
    var again = !!old && performance.now() - (sh.seen || 0) < 1500;   // se volvió a dibujar la pantalla: sin repetir la entrada
    stop();
    sh = { root: root, center: root.querySelector('#bsCenter'), list: list, n: list.length, loop: list.length > POOL * 2, s: start, T: start, slots: [], act: -1, lastT: 0, raf: 0, drag: null, wheelT: 0, mx: 0, tx: 0, born: again || MV.book3d.calm() ? -9e9 : performance.now(), from: start };
    measure();
    for (var j = 0; j < Math.min(POOL * 2 + 1, sh.loop ? 99 : sh.n + 1); j++) {
      var el = document.createElement('div'), sd = document.createElement('div'); el.className = 'bst'; sd.className = 'bssd';
      el.addEventListener('click', onTapeClick);
      sh.center.appendChild(sd); sh.center.appendChild(el);
      sh.slots.push({ el: el, sd: sd, idx: null, r: 99 });
    }
    bindInput();
    frame(performance.now()); kick();
    // Libros que ya están en el equipo: se mira su largo y el lomo toma su grosor
    var mine = sh; MV.book3d.learn(list, function () { if (sh === mine && sh.root.isConnected) { measure(); frame(performance.now()); kick(); } });
    coverQueue(list);
  };
  /** Portada del libro en el estante, si es el que está al frente (para que salga de ahí y vuelva ahí). */
  api.spot = function (key) {
    if (!sh || !sh.root.isConnected) return null;
    var i = sh.list.map(function (b) { return b.key; }).indexOf(key); if (i < 0) return null;
    if (mod(Math.round(sh.T), sh.n) !== i) { sh.T = sh.s = i; frame(performance.now()); }
    var sl = sh.slots.filter(function (x) { return x.idx === i && Math.abs(x.r) < .5; })[0]; if (!sl) return null;
    var r = sh.root.getBoundingClientRect(); if (r.bottom < 60 || r.top > window.innerHeight - 60) return null;
    return sl.el.querySelector('.b3cv');
  };
  function mod(a, n) { return ((a % n) + n) % n; }
  function measure() {
    var W = sh.root.clientWidth || window.innerWidth, phone = window.innerWidth < 768;
    var H = sh.H = Math.round(phone ? Math.min(W * .8, window.innerHeight * .4, 320) : Math.max(230, Math.min(window.innerHeight * .46, 390)));
    sh.CY = H + (phone ? 104 : 92); sh.SH = sh.CY + (phone ? 158 : 168); sh.gap = Math.max(3, H * .012); sh.side = H * (phone ? .05 : .14); sh.W = W;
    sh.root.style.setProperty('--SH', sh.SH + 'px'); sh.root.style.setProperty('--CY', sh.CY + 'px');
    sh.slots.forEach(function (x) { x.idx = null; });
    sh.size = sh.list.map(function (b) { return MV.book3d.size(b, H); });
  }

  function frame(now) {
    if (!sh || !sh.root.isConnected) { stop(); return; }
    var dt = Math.min(.05, (now - (sh.lastT || now)) / 1000); sh.lastT = now; sh.seen = now;
    var calm = MV.book3d.calm(), k = sh.drag ? 18 : 5.6, sm = MV.book3d.sm;
    if (!sh.loop) sh.T = Math.max(0, Math.min(sh.n - 1, sh.T));
    if (calm) sh.s = sh.T; else sh.s += (sh.T - sh.s) * (1 - Math.exp(-k * dt));
    if (Math.abs(sh.T - sh.s) < .0005) sh.s = sh.T;
    sh.mx += (sh.tx - sh.mx) * (1 - Math.exp(-7 * dt)); if (Math.abs(sh.tx - sh.mx) < .002) sh.mx = sh.tx;
    var base = Math.floor(sh.s), H = sh.H, P = POOL, X = {}, acc = 0, v, lo = base - P, hi = base + P + 1;
    if (!sh.loop) { lo = Math.max(0, lo); hi = Math.min(sh.n - 1, hi); }
    // Empaque: cada lomo ocupa su grosor; el del frente, el ancho de su portada
    for (v = lo; v <= hi; v++) { var z0 = sh.size[mod(v, sh.n)], o0 = sm(1 - Math.abs(v - sh.s)), wd = (z0.d + sh.gap) * (1 - o0) + (z0.w * .97 + sh.side) * o0; X[v] = acc + wd / 2; acc += wd; }
    var c0 = X[base], c1 = X[base + 1] != null ? X[base + 1] : c0, ctr = c0 + (c1 - c0) * (sh.s - base), age = (now - sh.born) / 1000, coming = age < 1.7, M = sh.slots.length;
    var used = {};
    for (v = lo; v <= hi && v - lo < M; v++) {
      var j = mod(v, M), sl = sh.slots[j], idx = mod(v, sh.n), b = sh.list[idx], g = sh.size[idx], r = v - sh.s; used[j] = 1; sl.r = r;
      var x = X[v] - ctr;
      if (Math.abs(x) - g.w > sh.W * .75) { hide(sl); continue; }
      if (sl.idx !== idx) fill(sl, idx, b, g);
      var o = sm(1 - Math.abs(r)), pull = sm(o * 1.7), turn = sm((o - .22) / .78), t = coming ? bk((age - .05 - Math.min(9, Math.abs(v - sh.from)) * .075) / .8) : 1;
      var y = sh.CY + (1 - t) * (H + 260) * .9, z = (sh.W < 500 ? 96 : 140) * pull - Math.min(80, Math.abs(r) * 12) + (idx * 37 % 9) * (1 - o), ry = 90 - 60 * turn + sh.mx * 13 * turn, lean = (1 - t) * (v % 2 ? 7 : -7);
      sl.el.style.visibility = sl.sd.style.visibility = 'visible';
      sl.el.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,' + z.toFixed(1) + 'px) rotateZ(' + lean.toFixed(2) + 'deg) rotateY(' + ry.toFixed(2) + 'deg)';
      sl.sd.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + (sh.CY - 1) + 'px,' + (z + 6).toFixed(1) + 'px) scaleX(' + (.62 + o * .5).toFixed(2) + ')'; sl.sd.style.opacity = t < 0 ? 0 : t > 1 ? 1 : t * t;
      sl.dark.style.opacity = (Math.min(.5, Math.abs(r) * .085) * (1 - o)).toFixed(3);
      sl.gl.style.transform = 'translateX(' + ((ry - 30) * 1.15).toFixed(1) + '%)';
      sl.el.classList.toggle('mid', Math.abs(r) < .5);
    }
    for (var q = 0; q < M; q++) if (!used[q]) hide(sh.slots[q]);
    var a = sh.loop ? mod(Math.round(sh.s), sh.n) : Math.max(0, Math.min(sh.n - 1, Math.round(sh.s)));
    if (a !== sh.act) caption(a, sh.act < 0 ? 0 : (sh.T > sh.s ? 1 : -1));
    sh.raf = Math.abs(sh.T - sh.s) > .0005 || sh.drag || coming || sh.mx !== sh.tx ? requestAnimationFrame(frame) : 0;
  }
  function hide(sl) { sl.r = 99; sl.el.style.visibility = sl.sd.style.visibility = 'hidden'; }
  function fill(sl, idx, b, g) {
    sl.idx = idx; sl.el.innerHTML = ''; sl.el.appendChild(MV.book3d.el(b, cover(b), g));
    sl.sd.innerHTML = '<i style="left:' + (-g.w * .62) + 'px;width:' + g.w * 1.24 + 'px;top:' + (-g.w * .34) + 'px;height:' + g.w * .68 + 'px"></i>';
    sl.dark = sl.el.querySelector('.b3sp .b3sh'); sl.gl = sl.el.querySelector('.b3gl');
  }
  function bk(x) { x = x < 0 ? 0 : x > 1 ? 1 : x; var c = 1.1; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); }
  function kick() { if (sh && !sh.raf) { sh.lastT = performance.now(); sh.raf = requestAnimationFrame(frame); } }
  function stop() { if (sh && sh.raf) cancelAnimationFrame(sh.raf); if (sh) sh.raf = 0; }

  function caption(a, dir) {
    sh.act = a; var b = sh.list[a], pct = pctOf(b), url = cover(b), m = metaOf(b);
    MV.save('bsLast', b.key);
    swap('bsT', clean(b.name), dir); fitTitle(); swap('bsY', [b.author || (m && m.a) || KINDS[b.kind] || 'Libro', pct ? (pct >= 99 ? 'terminado' : pct + ' % leído') : 'sin empezar'].join(', '), dir);
    var bar = document.getElementById('bsB'); if (bar) bar.style.width = pct + '%';
    var c = MV.book3d.colors(b, url); sh.root.setAttribute('data-b3', b.key); sh.root.style.setProperty('--bl', c.light); sh.root.style.setProperty('--b', c.base);
    // La pared toma la luz de la portada
    sh.gw = !sh.gw; var on = document.getElementById(sh.gw ? 'bsGa' : 'bsGb'), off = document.getElementById(sh.gw ? 'bsGb' : 'bsGa');
    if (on) { on.style.backgroundImage = url ? 'url("' + url + '")' : 'none'; on.style.backgroundColor = c.base; on.classList.add('on'); off.classList.remove('on'); }
  }
  // Título largo: se achica un poco para que no se corte el número del tomo
  function fitTitle() {
    var e = document.getElementById('bsT'); if (!e) return; e.style.fontSize = '';
    var k = e.clientWidth / e.scrollWidth; if (k < 1) e.style.fontSize = Math.floor(parseFloat(getComputedStyle(e).fontSize) * Math.max(.66, k * .98)) + 'px';
  }
  function swap(id, text, dir) {
    var el = document.getElementById(id); if (!el) return;
    if (!dir || MV.book3d.calm()) { el.textContent = text; return; }
    // Al pasar rápido varios libros no se acumulan los títulos anteriores
    [].forEach.call(el.parentNode.querySelectorAll('.old'), function (x) { x.remove(); }); if (el.getAnimations) el.getAnimations().forEach(function (x) { x.cancel(); });
    var old = el.cloneNode(true); old.removeAttribute('id'); old.classList.add('old');
    el.parentNode.appendChild(old); el.textContent = text;
    try {
      el.animate([{ transform: 'translateY(' + (dir * 105) + '%)' }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both' });
      old.animate([{ transform: 'none' }, { transform: 'translateY(' + (-dir * 105) + '%)' }], { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both' }).onfinish = function () { old.remove(); };
    } catch (e) { old.remove(); }
  }
  function step(d) { if (!sh) return; sh.T = Math.round(sh.T) + d; if (!sh.loop) sh.T = Math.max(0, Math.min(sh.n - 1, sh.T)); kick(); }
  function current() { return sh ? sh.list[mod(Math.round(sh.T), sh.n)] : null; }

  // ---------- Entrada ----------
  var moved = false;
  function onTapeClick(e) {
    if (moved) return;
    for (var j = 0; j < sh.slots.length; j++) if (sh.slots[j].el === e.currentTarget) {
      var r = Math.round(sh.slots[j].r);
      e.stopPropagation(); e.preventDefault();
      if (r === 0 && Math.abs(sh.T - sh.s) < .3) openDetail(); else { sh.T = Math.round(sh.T + sh.slots[j].r); kick(); }
      var st = document.getElementById('bsStage'); if (st) st.focus({ preventScroll: true });
      return;
    }
  }
  function bindInput() {
    var st = sh.root.querySelector('#bsStage');
    st.addEventListener('pointerdown', function (e) {
      if (e.button) return;
      moved = false; sh.drag = { x: e.clientX, T0: sh.T, id: e.pointerId };
    });
    // En el PC el libro del frente sigue un poco al mouse
    st.addEventListener('pointermove', function (e) { if (e.pointerType === 'mouse' && !sh.drag) { sh.tx = Math.max(-1, Math.min(1, (e.clientX - sh.root.getBoundingClientRect().left) / sh.W * 2 - 1)); kick(); } });
    st.addEventListener('pointerleave', function () { if (sh) { sh.tx = 0; kick(); } });
    st.addEventListener('wheel', function (e) {
      var dlt = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (!dlt) return; e.preventDefault();
      sh.T += dlt / (sh.H * .32) * .5; kick();
      clearTimeout(sh.wheelT); sh.wheelT = setTimeout(function () { if (sh) { sh.T = Math.round(sh.T); kick(); } }, 160);
    }, { passive: false });
  }
  // Una sola vez (antes se sumaba uno más cada vez que entrabas a Lectura). El celular corta el toque al bajar la página:
  // sin «pointercancel» el estante quedaba agarrado y se movía solo
  window.addEventListener('pointermove', pm, { passive: true });
  window.addEventListener('pointerup', pu);
  window.addEventListener('pointercancel', pu);
  function pm(e) {
    if (!sh || !sh.drag || e.pointerId !== sh.drag.id) return;
    var dx = e.clientX - sh.drag.x;
    if (Math.abs(dx) > 5) moved = true;
    if (moved) { sh.T = sh.drag.T0 - dx / (sh.H * .42); kick(); }
  }
  function pu(e) {
    if (!sh || !sh.drag || (e && e.pointerId !== sh.drag.id)) return;
    sh.drag = null; if (moved) { sh.T = Math.round(sh.T); kick(); setTimeout(function () { moved = false; }, 50); }
  }
  // ◀ ▶ con el estante enfocado (antes que la navegación general de la app)
  window.addEventListener('keydown', function (e) {
    if (!sh || !sh.root.isConnected || document.activeElement !== sh.root.querySelector('#bsStage')) return;
    if (MV.modalOpen && MV.modalOpen()) return;
    var k = e.key;
    if ((k === 'ArrowLeft' && (sh.loop || sh.T > 0)) || k === 'ArrowRight') { e.preventDefault(); e.stopImmediatePropagation(); step(k === 'ArrowLeft' ? -1 : 1); }
  }, true);
  window.addEventListener('resize', function () { if (sh && sh.root.isConnected) { measure(); frame(performance.now()); kick(); } });

  // ---------- Descripción: Google Books y, si no, Open Library ----------
  // Ficha y carátula oficial: Google Books y, si no, Open Library (se guarda en caché)
  // Se guardan en la base del equipo (antes en un espacio chico con tope de 400: con miles de libros las portadas se perdían)
  var META = null, PEND = {}, metaT = null;
  function metaCache() { if (!META) { META = MV.load('bookMeta', {}) || {}; } return META; }
  MV.idbGet('bookMeta2').then(function (m) {
    if (!m) { var old = MV.load('bookMeta', null); if (old) { MV.idbSet('bookMeta2', old); try { localStorage.removeItem('mv:bookMeta'); MV.save('bookMeta', {}); } catch (e) {} } return; }
    var cur = metaCache(); Object.keys(cur).forEach(function (k) { m[k] = cur[k]; }); META = m;
  }).catch(function () {});
  function metaSave() {
    clearTimeout(metaT);
    metaT = setTimeout(function () {
      var ks = Object.keys(META || {}); if (ks.length > 20000) ks.slice(0, ks.length - 20000).forEach(function (k) { delete META[k]; });
      MV.idbSet('bookMeta2', META);
    }, 2000);
  }
  function metaOf(b) { return metaCache()[b.key] || null; }
  function stripTags(s) { var d = document.createElement('div'); d.innerHTML = String(s || '').replace(/<br\s*\/?>/gi, ' ').replace(/<\/p>/gi, ' '); return (d.textContent || '').replace(/\s+/g, ' ').trim(); }
  function splitTitle(b) {
    var t = clean(b.name || '').replace(/\.(pdf|epub|cbz|cbr|cb7|mobi|azw3?)$/i, '').replace(/[_]+/g, ' ').replace(/\[[^\]]*\]|\([^)]*\)|\{[^}]*\}/g, ' ')
      // ruido de los nombres de archivo: «z-lib.org», «Spanish Edition», «epub», «(2019)», «v1.0», números de catálogo
      .replace(/\b(z-?lib(rary)?(\.org)?|libgen|epub|pdf|mobi|ebook|e-book|spanish edition|edici[oó]n espa[nñ]ola|edition|retail|v\d+(\.\d+)*|ocr)\b/gi, ' ').replace(/\s+\d{4,}$/, '').trim(), a = b.author || '';
    var m = t.split(/\s+[-–—]\s+/);
    if (!a && m.length > 1) { a = m.slice(1).join(' '); t = m[0]; }
    return { t: t.replace(/\s+/g, ' ').trim(), a: a.trim() };
  }
  function getJSON0(u) { if (MV.getSmallJSON && MV.A) return MV.getSmallJSON(u); return fetch(u).then(function (r) { if (!r.ok) throw 0; return r.json(); }); }
  // Google Books y Open Library a veces dicen «espera» (muchos libros seguidos): se reintenta dos veces
  function getJSON(u, n) { n = n || 0; return getJSON0(u).catch(function (e) { if (n >= 2) throw e; return new Promise(function (r) { setTimeout(r, 1500 * (n + 1)); }).then(function () { return getJSON(u, n + 1); }); }); }
  function gbCover(v) { var il = v.imageLinks || {}, u = il.extraLarge || il.large || il.medium || il.thumbnail || il.smallThumbnail || ''; return u ? u.replace(/^http:/, 'https:').replace(/&edge=curl/, '').replace(/zoom=\d/, 'zoom=1') : ''; }
  function fetchMeta(b, force) {
    var c = metaCache(), k = b.key;
    // Si la vez pasada no salió portada, se vuelve a buscar pasado un día (o ya, si lo pides con «Completar fichas»)
    if (c[k] && (c[k].c || c[k].lc || (!force && Date.now() - (c[k].noC || 0) < 864e5))) return Promise.resolve(c[k]);
    if (PEND[k]) return PEND[k];
    var q = splitTitle(b); if (!q.t) return Promise.resolve({ d: '', c: '' });
    var out = { d: '', c: '' };
    // Los archivos se llaman "Título - Autor" o "Autor - Título": se prueba en ese orden, luego al revés y luego sin separar
    var tries = [['intitle:' + q.t + (q.a ? ' inauthor:' + q.a : ''), q.t, q.a]];
    if (q.a) tries.push(['intitle:' + q.a + ' inauthor:' + q.t, q.a, q.t], [q.t + ' ' + q.a, q.t, q.a], ['intitle:' + q.t, q.t, q.a]);
    tries.push([q.t, q.t, q.a]);
    var google = function () {
      var i = 0;
      var step = function () {
        var tr = tries[i++]; if (!tr) return;
        // se sigue probando hasta tener portada (no basta con la descripción)
        if (out.c && out.d) return;
        return getJSON('https://www.googleapis.com/books/v1/volumes?maxResults=6&printType=books&q=' + encodeURIComponent(tr[0])).catch(function () { return {}; }).then(function (j) {
          var best = '', es = '', cov = '', covEs = '', items = j.items || [];
          if (!items.length) return step();
          if (i === 2 && !b.author) { q.t = tr[1]; q.a = tr[2]; }   // el nombre venía como "Autor - Título"
          items.forEach(function (it) {
            var v = it.volumeInfo || {}, d = stripTags(v.description), cv = gbCover(v);
            if (d.length > 60) { if (!best) best = d; if (!es && v.language === 'es') es = d; }
            if (cv) { if (!cov) cov = cv; if (!covEs && v.language === 'es') covEs = cv; }
            if (!out.a && v.authors && v.authors[0]) out.a = v.authors[0];
            if (!out.t && v.title) out.t = v.title;
            if (!out.g && v.categories && v.categories.length) out.g = v.categories.slice(0, 3);
          });
          if (!out.d) out.d = es || best;
          if (!out.c && !out.lc) out.c = covEs || cov;
          if (!out.c && !out.lc) return step();
        });
      };
      return step();
    };
    var openlib = function () {
      var ol = function (t, a) { return getJSON('https://openlibrary.org/search.json?limit=3&fields=key,cover_i,title,author_name&title=' + encodeURIComponent(t) + (a ? '&author=' + encodeURIComponent(a) : '')); };
      var hasCov = function (j) { return (j.docs || []).some(function (x) { return x.cover_i; }); };
      return ol(q.t, q.a).then(function (j) { return hasCov(j) || !q.a ? j : ol(q.a, q.t); }).then(function (j) { return hasCov(j) || !q.a ? j : ol(q.t, ''); }).then(function (j) {
        var d0 = (j.docs || [])[0]; if (d0 && !out.a && d0.author_name) out.a = d0.author_name[0]; if (d0 && !out.t && d0.title) out.t = d0.title;
        var doc = (j.docs || []).filter(function (x) { return x.cover_i; })[0] || (j.docs || [])[0]; if (!doc) return;
        if (!out.c && !out.lc && doc.cover_i) out.c = 'https://covers.openlibrary.org/b/id/' + doc.cover_i + '-L.jpg';
        if (out.d || !doc.key) return;
        return getJSON('https://openlibrary.org' + doc.key + '.json').then(function (x) { var d = x.description; out.d = stripTags(typeof d === 'string' ? d : d && d.value); });
      });
    };
    // Libros de tu equipo: primero lo que trae el propio archivo (portada y sinopsis exactas); luego internet
    var local = b.path && MV.bookInfo ? MV.bookInfo(b).then(function (fi) { if (fi.desc) out.d = fi.desc; if (fi.cover) out.lc = 1; if (fi.author) out.a = fi.author; }).catch(function () {}) : Promise.resolve();
    var need = function () { return !out.d || (!out.c && !out.lc) || !out.g; };
    // Libros por enlace (MEGA, Drive, MediaFire, OPDS…): si internet no tiene portada, se toma del propio archivo
    var fromFile = function () { if (!(b.links && b.url && !b.path && b._wantFile && MV.bookInfo && (!out.c && !out.lc || !out.d))) return; return MV.bookInfo(b).then(function (fi) { if (fi.desc && !out.d) out.d = fi.desc; if (fi.cover) out.lc = 1; }).catch(function () {}); };
    PEND[k] = local.then(function () { if (need()) return google().catch(function () {}); }).then(function () { if (!out.d || (!out.c && !out.lc)) return openlib().catch(function () {}); }).then(fromFile).then(function () {
      out.d = (out.d || '').replace(/\s*\(?(Source|Fuente):.*$/i, '').slice(0, 1200);
      delete PEND[k];
      if (!out.c && !out.lc) out.noC = Date.now();
      if (out.d || out.c || out.lc || out.a || out.g) { c = metaCache(); c[k] = out; metaSave(); }
      return out;
    });
    return PEND[k];
  }
  /** Tarjetas de libros sin portada: se busca en segundo plano (de a dos) y se pone apenas llega. */
  var WQ = [], WBUSY = 0, WSEEN = {};
  api.fetchMeta = fetchMeta;
  api.coverOf = function (b) { return cover(b); };
  api.metaOf = function (b) { return metaOf(b); };
  api.want = function (b) {
    if (!b || !b.key || WSEEN[b.key] || metaOf(b)) return;
    WSEEN[b.key] = 1; WQ.push(b); wNext();
  };
  function wNext() {
    while (WBUSY < 2 && WQ.length) {
      var b = WQ.shift(); WBUSY++;
      fetchMeta(b).then(function (m) { return m; }, function () { return {}; }).then((function (bb) { return function (m) {
        WBUSY--;
        var src = (MV.bookCover && MV.bookCover(bb.key)) || (m && m.c) || '';
        if (src) Array.prototype.forEach.call(document.querySelectorAll('.bcard[data-arg="' + (window.CSS && CSS.escape ? CSS.escape(bb.key) : bb.key) + '"] .bc'), function (bc) {
          if (bc.querySelector('img')) return;
          var im = document.createElement('img'); im.src = src; im.alt = ''; im.onerror = function () { im.remove(); }; bc.insertBefore(im, bc.firstChild);
        });
        if (src && !bb.poster) bb.poster = src;
        wNext();
      }; })(b));
    }
  }
  function fetchDesc(b) { return fetchMeta(b).then(function (m) { return m.d || ''; }); }
  // Pide carátulas de los libros sin portada, de a dos a la vez, y repinta el estante
  function coverQueue(list) {
    var q = list.filter(function (b) { return !(b.poster || (MV.bookCover && MV.bookCover(b.key))) && !metaOf(b); }).slice(0, 40), busy = 0, mySh = sh;
    function next() {
      if (sh !== mySh || !q.length || busy >= 2) return;
      var b = q.shift(); busy++;
      fetchMeta(b).then(function (m) {
        busy--;
        if (m && (m.c || m.lc) && sh === mySh) { sh.slots.forEach(function (sl) { if (sl.idx != null && sh.list[sl.idx] === b) sl.idx = null; }); frame(performance.now()); }
        next();
      });
      next();
    }
    next();
  }
  api.fetchDesc = fetchDesc;

  // ---------- Ficha: crece desde la portada ----------
  // Sin libro: el del centro del estante. Con libro (desde la cuadrícula o una recomendación): crece desde su tarjeta.
  var shown = null;
  function openDetail(bArg, fromEl, still) {
    var b = bArg || current(), rect = null; if (!b) return;
    shown = b;
    if (!bArg && sh) { sh.T = Math.round(sh.T); kick(); }
    var spot = api.spot(b.key), ry0 = spot ? 30 : 0;
    if (!still) rect = spot ? spot.getBoundingClientRect() : fromEl && fromEl.getBoundingClientRect ? (fromEl.querySelector('.bc') || fromEl).getBoundingClientRect() : null;
    var recs = MV.bookRecs ? MV.bookRecs(b, 12) : [];
    var mt0 = metaOf(b), pct = pctOf(b), sub = [b.author || (mt0 && mt0.a), b.group].filter(Boolean).join(', ') || (KINDS[b.kind] || 'Libro');
    MV.reg[b.key] = b;
    var mt = metaOf(b), syn = b.plot || b.desc || b.description || (mt && mt.d) || '';
    var need = !syn && !mt;
    var phone = window.innerWidth < 768, bh = Math.round(phone ? Math.min(window.innerHeight * .36, 310) : Math.min(window.innerHeight * .62, 500)), g = { h: bh, w: Math.round(bh * .665), d: Math.round(bh * MV.book3d.thick(b)) }, ry1 = phone ? 26 : -28, url = cover(b), col = MV.book3d.colors(b, url);
    var html = '<div class="bsgw on" style="background-color:' + col.base + (url ? ';background-image:url(&quot;' + esc(url) + '&quot;)' : '') + '"></div><button class="bsclose f" data-act="closeModal">Cerrar</button>' +
      '<div class="bsdl"><div class="m"><div class="s">' + esc(sub) + '</div></div>' +
      '<div class="m"><h2>' + esc(clean(b.name)) + '</h2></div>' +
      '<div class="m"><div class="y">' + esc((KINDS[b.kind] || 'Libro') + (b.fmt ? ', ' + String(b.fmt).toUpperCase() : '') + ', ' + (pct ? (pct >= 99 ? 'terminado' : pct + ' % leído') : 'sin empezar')) + '</div></div>' +
      (syn ? '<div class="m"><p>' + esc(syn) + '</p></div>' : need ? '<div class="m" id="bsDescM"><p class="bswait">Buscando descripción…</p></div>' : '') +
      (pct ? '<div class="m"><div class="bsbar"><i style="width:' + pct + '%"></i></div></div>' : '') +
      '<div class="m pad"><div class="btns"><button class="btn f" data-act="openBook" data-arg="' + esc(b.key) + '" data-autofocus>' + IC.play + (b.kind === 'pack' ? 'Abrir colección' : pct && pct < 99 ? 'Continuar leyendo' : 'Leer ahora') + '</button>' +
      (pct ? '<button class="btn ghost f" data-act="bookStart" data-arg="' + esc(b.key) + '">Desde el inicio</button>' : '') +
      (MV.bookFlags ? '<button class="btn ghost f" data-act="bookFav" data-arg="' + esc(b.key) + '">' + (MV.bookFlags.fav(b.key) ? '★ En favoritos' : '☆ Favorito') + '</button>' +
        (b.kind === 'pack' ? '' : '<button class="btn ghost f" data-act="bookRead" data-arg="' + esc(b.key) + '">' + (MV.bookFlags.read(b) ? '✓ Leído' : 'Marcar como leído') + '</button>') +
        '<button class="btn ghost f" data-act="bookDel" data-arg="' + esc(b.key) + '">' + IC.trash + 'Borrar</button>' : '') + '</div></div>' +
      // Recomendaciones: mismo autor, mismo género o misma categoría
      (recs.length ? '<div class="m bsrec"><div class="s">También te puede gustar</div><div class="bsrow">' + recs.map(function (r) {
        MV.reg[r.key] = r; var im = cover(r);
        return '<button class="bsr f" data-act="bookInfo" data-arg="' + esc(r.key) + '" title="' + esc(clean(r.name)) + '">' + (im ? '<img src="' + esc(im) + '" alt="" loading="lazy" onerror="this.remove()">' : '') + '<b>' + esc(clean(r.name)) + '</b></button>';
      }).join('') + '</div></div>' : '') + '</div>' +
      '<div class="bsdp" style="width:' + g.w + 'px;height:' + g.h + 'px"><div class="sd"></div><div class="b3w"><div class="b3sw"></div></div></div>';
    MV.modal(html, {
      onOpen: function (d) {
        d.classList.add('bsdlg'); document.getElementById('modal').classList.add('bsm');
        d.setAttribute('data-b3', b.key); d.style.setProperty('--bl', col.light);
        var w3 = d.querySelector('.b3w'), bk = MV.book3d.el(b, url, g); bk.style.transform = 'translateY(' + g.h / 2 + 'px)'; w3.firstChild.appendChild(bk); w3.style.transform = 'rotateY(' + ry1 + 'deg)';
        if (rect && !MV.book3d.calm()) {
          var bst = spot && spot.closest('.bst'); if (bst) bst.style.opacity = '0';
          d.animate([{ backgroundColor: 'rgba(13,11,10,0)' }, { backgroundColor: 'rgba(13,11,10,1)' }], { duration: 420, easing: 'ease-out' });
          d.querySelector('.bsgw').animate([{ opacity: 0 }, { opacity: .55 }], { duration: 800 });
          d.querySelector('.sd').animate([{ opacity: 0 }, { opacity: 0, offset: .7 }, { opacity: 1 }], { duration: 900 });
          var fa = MV.book3d.fly(w3, rect, d.querySelector('.bsdp').getBoundingClientRect(), ry0, ry1, 800, g.d / g.h); fa.onfinish = function () { fa.cancel(); if (bst) bst.style.opacity = ''; };
          [].forEach.call(d.querySelectorAll('.bsdl .m > *'), function (el, i) { el.animate([{ transform: 'translateY(112%)' }, { transform: 'none' }], { duration: 700, delay: 300 + i * 60, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both' }); });
        }
        if (need) { b._wantFile = 1; }
        if (need) fetchMeta(b).then(function (mm) {
          var txt = mm.d, pc = d.querySelector('.bsdp .b3cv');
          if (mm.c && pc && !pc.querySelector('img')) pc.firstChild.insertAdjacentHTML('afterend', '<img src="' + esc(mm.c) + '" alt="" onerror="this.remove()">');
          var m = document.getElementById('bsDescM'); if (!m || !m.isConnected) return;
          if (!txt) { m.remove(); return; }
          m.innerHTML = '<p>' + esc(txt) + '</p>';
          var pp = m.firstChild; if (pp.animate) pp.animate([{ transform: 'translateY(40%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 700, easing: 'cubic-bezier(.2,.8,.2,1)' });
        });
      },
      onClose: function () { goBack(b); document.getElementById('modal').classList.remove('bsm'); 
        // El foco vuelve al libro: al estante o a su tarjeta de la cuadrícula
        setTimeout(function () {
          if (MV.modalOpen()) return;
          var st = document.getElementById('bsStage') || [].filter.call(document.querySelectorAll('.bcard'), function (x) { return x.dataset.arg === b.key; })[0];
          if (st) st.focus({ preventScroll: true });
        }, 0); }
    });
  }
  /** Al cerrar el lector con la ficha abierta: se vuelve a dibujar con el avance de ahora. */
  api.refreshDetail = function () {
    if (!shown || !document.querySelector('#modal .bsdlg')) return false;
    var b = shown; MV.closeModal(true); document.getElementById('modal').classList.remove('bsm'); openDetail(b, null, true); return true;
  };
  // Al cerrar la ficha el libro vuelve al estante (o a su tarjeta)
  function goBack(b) {
    var p = document.querySelector('#modal .bsdp'), sp = api.spot(b.key), card = !sp && [].filter.call(document.querySelectorAll('.bcard'), function (x) { return x.dataset.arg === b.key; })[0], to = sp || (card && card.querySelector('.bc'));
    if (!p || !to || MV.book3d.calm()) return;
    var r0 = p.getBoundingClientRect(), r1 = to.getBoundingClientRect(); if (r0.bottom < 40 || r1.bottom < 0 || r1.top > window.innerHeight) return;
    var gh = document.createElement('div'), w = p.querySelector('.b3w'), bst = sp && sp.closest('.bst'), ry1 = window.innerWidth < 768 ? 26 : -28; gh.className = 'b3gh'; gh.style.cssText = 'left:' + r0.left + 'px;top:' + r0.top + 'px;width:' + r0.width + 'px;height:' + r0.height + 'px'; gh.appendChild(w); document.body.appendChild(gh);
    if (bst) bst.style.opacity = '0';
    var a = MV.book3d.fly(w, r1, r0, sp ? 30 : 0, ry1, 560, MV.book3d.thick(b)); a.reverse(); a.onfinish = function () { if (bst) bst.style.opacity = ''; gh.remove(); };
  }
  MV.ACT.bsOpen = function () { if (!moved) openDetail(); };
  api.detail = function (b, el) { openDetail(b, el); };
  MV.ACT.bsStep = function (d) { step(+d); };
  MV.ACT.bookStart = function (key) {
    MV.readReset(key);
    MV.closeModal(true); MV.ACT.openBook(key);
  };
})();
