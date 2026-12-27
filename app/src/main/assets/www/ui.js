/* MiVibra TV — pantallas, acciones y arranque. */
(function () {
  'use strict';
  // LG y Samsung: las imágenes esperan a estar cerca de la pantalla y se guardan reducidas (imgweb.js)
  function IMGH(h) {
    if (MV.imgHtml) h = MV.imgHtml(h);
    if (!POOL.size) return h;
    return h.replace(/<img[^>]*? loading="lazy" decoding="async"[^>]*>/g, function (m) {
      var s = / src="([^"]+)"/.exec(m); if (!s || !POOL.has(s[1].replace(/&amp;/g, '&').replace(/&#39;/g, "'"))) return m;
      return m.replace(' loading="lazy" decoding="async"', ' decoding="sync"');
    });
  }
  var MV = window.MV, D = window.MVD, S = MV.S, P = S.prefs, IC = D.ICON, esc = MV.esc, A = MV.A;

  var view = { name: 'boot', arg: null };
  var stack = [];
  var limits = {};
  MV.reg = {};
  var reg = function (it) { MV.reg[it.key] = it; return it.key; };

  // ---------- Apariencia ----------
  /** Celular o tablet (la app nativa o el navegador del teléfono), no TV ni PC */
  MV.movil = function () { var d = MV.device || {}; return !d.tv && !d.webtv && !d.desktop; };
  /** Celular vertical: barra de cinco botones y pantalla «Más» */
  MV.tel = function () { return MV.movil() && window.innerWidth <= 760; };
  (function () { var was = null; window.addEventListener('resize', function () { var t = MV.tel(); if (was === null) { was = !t; } if (t === was) return; was = t; if (MV.viewName && view.name !== 'boot' && !MV.playing && !MV.modalOpen() && !/^(INPUT|TEXTAREA)$/.test((document.activeElement || {}).tagName || '')) MV.rerender && MV.rerender(); }); })();
  MV.applyLook = function () {
    var h = document.documentElement;
    h.dataset.theme = P.theme || 'gris';
    h.dataset.glass = P.glass || 'mid';
    h.classList.toggle('no-anim', P.anim === false);
    h.classList.toggle('no-bg', P.bgAnim === false);
    h.classList.toggle('kids', MV.isKids());
    h.classList.toggle('movil', MV.movil());
    applySeason();
  };
  /** Tema de la celebración del día (Halloween, Amor y Amistad, Navidad…): colores y adornos. Se puede apagar en Ajustes › Temas. */
  // Con cuenta MiVibra el superadministrador decide el tema para todos (Ajustes › Apariencia): apagado, automático por fecha o uno fijo.
  // Cada usuario puede ocultarlo en su equipo.
  function seasonSet() {
    if (!(MV.acct && MV.acct.managed && MV.acct.managed())) return { id: 'auto' };
    var c = MV.acct.config; if (c) return c.season || { id: 'off' };
    return MV.load('seasonAll', null) || { id: 'off' };
  }
  MV.season = function () {
    if (P.autoTheme === false) return null;
    var st = seasonSet();
    if (st.id === 'off') return null;
    if (st.id === 'auto') return D.seasonFor(new Date());
    return D.SEASONS.filter(function (x) { return x.id === st.id; })[0] || null;
  };
  if (MV.on) MV.on('acct', function () { var c = MV.acct && MV.acct.config; if (c && c.season) MV.save('seasonAll', c.season); MV.applyLook(); });
  var VARS = ['--accent', '--accent-soft', '--accent-text', '--base', '--glow', '--glow2'];
  function hexA(hex, a) { var n = parseInt(hex.slice(1), 16); return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')'; }
  function applySeason() {
    var h = document.documentElement, s = MV.season();
    var deco = document.getElementById('deco');
    if (!s) {
      VARS.forEach(function (v) { h.style.removeProperty(v); });
      delete h.dataset.season; if (deco) deco.remove();
      return;
    }
    if (h.dataset.season === s.id && deco) return;
    h.dataset.season = s.id;
    h.style.setProperty('--accent', s.a); h.style.setProperty('--accent-soft', hexA(s.a, .2)); h.style.setProperty('--accent-text', s.text);
    h.style.setProperty('--base', s.base); h.style.setProperty('--glow', s.glow); h.style.setProperty('--glow2', s.glow2);
    if (!deco) { deco = document.createElement('div'); deco.id = 'deco'; deco.setAttribute('aria-hidden', 'true'); document.body.insertBefore(deco, document.body.firstChild.nextSibling); }
    // Pocos adornos y lentos (en TV quietos) para no gastar rendimiento
    var n = MV.device.tv ? 7 : 10, html = '';
    for (var i = 0; i < n; i++) {
      var x = (i * 97 + 13) % 100, y = (i * 53 + 7) % 92, sz = 18 + (i * 7) % 22, dl = (i * 1.7) % 9;
      html += '<span style="left:' + x + '%;top:' + y + '%;font-size:' + sz + 'px;animation-delay:-' + dl + 's">' + s.deco[i % s.deco.length] + '</span>';
    }
    deco.innerHTML = html;
  }
  /** Saludo de la celebración arriba en Inicio. */
  function seasonBanner() {
    var s = MV.season(); if (!s) return '';
    return '<div class="seasonbar"><span class="em">' + s.deco[0] + '</span><b>' + esc(s.greet) + '</b><span class="muted">Tema de ' + esc(s.name) + '</span></div>';
  }

  // ---------- Navegación entre pantallas ----------
  /** Qué se desplaza: en TV y PC la zona principal; en el celular a veces es la página entera. */
  function scroller() {
    var m = document.querySelector('.main');
    if (m && m.scrollHeight > m.clientHeight + 4 && getComputedStyle(m).overflowY !== 'visible') return m;
    return document.scrollingElement || document.documentElement;
  }
  /** Al volver: misma posición y misma tarjeta enfocada (se reintenta mientras la lista termina de dibujarse). */
  function restoreSpot(prev) {
    var t0 = Date.now(), done = false;
    (function step() {
      if (done) return;
      var sc = scroller(), el = prev.focus ? (document.querySelector('[data-fid="' + prev.focus + '"]') || document.getElementById(prev.focus)) : null;
      sc.style.scrollBehavior = 'auto';
      if (prev.scroll) sc.scrollTop = prev.scroll;
      if (el) {
        try { el.focus({ preventScroll: true }); } catch (e) {}
        var r = el.getBoundingClientRect();
        if (r.bottom < 0 || r.top > window.innerHeight) { try { el.scrollIntoView({ block: 'center' }); } catch (e) {} }
      }
      sc.style.scrollBehavior = '';
      // Listo cuando la tarjeta está y el desplazamiento llegó a donde estaba
      if ((el || !prev.focus) && Math.abs(sc.scrollTop - (prev.scroll || 0)) < 30) done = true;
      if (!done && Date.now() - t0 < 1500) return requestAnimationFrame(step);
      // Sin la tarjeta de antes: se enfoca la primera que se ve en pantalla (sin mover la lista)
      var ae = document.activeElement;
      if (!ae || ae === document.body || !ae.closest('.view-in, .side, .topbar')) {
        var vis = Array.prototype.filter.call(document.querySelectorAll('.view-in .f'), function (x) { var r = x.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight && r.width; })[0];
        if (vis) { try { vis.focus({ preventScroll: true }); } catch (e) {} } else MV.focusFirst();
      }
    })();
  }
  MV.go = function (name, arg, opts) {
    // Abierta desde la versión nativa (solo para Música, Lectura, Juegos…): volver al Inicio regresa a la nativa
    if (name === 'home' && !MV._natGoing && A && A.webLite && A.webLite() && A.backToNative) { A.backToNative(); return; }
    opts = opts || {};
    if (!opts.replace && view.name !== 'boot' && !(view.name === name && view.arg === arg)) {
      var f = document.activeElement;
      stack.push({ name: view.name, arg: view.arg, focus: f && f.id ? f.id : (f && f.dataset ? f.dataset.fid : null), scroll: scroller().scrollTop || 0 });
      if (stack.length > 30) stack.shift();
    }
    view = { name: name, arg: arg };
    render(opts.keepFocus);
  };
  MV.onBack = function () {
    // Atrás mientras se escribe solo cierra el teclado; y justo después de buscar se ignora (el teclado de la TV manda un Atrás extra al cerrarse)
    var ae = document.activeElement;
    // Con el cursor en una caja de texto: se suelta la caja y Atrás sigue normal (antes volvía a enfocarla y el teclado se abría y cerraba sin salir)
    if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA')) ae.blur();
    if (Date.now() - (MV._typedAt || 0) < 900) return true;
    if (MV.tourOpen && MV.tourOpen()) { MV.tourClose(); return true; }
    // Visor de fotos: Atrás del control lo cierra (en el TV el Atrás llega por aquí, no como tecla)
    if (MV.photoViewerOpen && MV.photoViewerOpen()) { MV.photoViewerClose(); return true; }
    if (MV.ytPlayer && MV.ytPlayer.isOpen() && !MV.ytPlayer.isMini()) { MV.ytPlayer.mini(); return true; }   // sigue sonando en el mini reproductor
    if (MV._gsTr) { MV._gsTr(); return true; }
    if (MV.mvFrame && MV.mvFrame.open()) { MV.mvFrame.close(); return true; }
    if (MV.streamOpen && MV.streamOpen()) { MV.streamClose(); return true; }
    if (MV.modalOpen()) { MV.closeModal(); return true; }
    if (yearSel[view.name]) { yearSel[view.name] = ''; MV.rerender(); return true; }   // salir de "Ver todo" de un año
    if (stack.length) {
      var prev = stack.pop();
      view = { name: prev.name, arg: prev.arg };
      render(true);
      restoreSpot(prev);
      return true;
    }
    var home = MV.isKids() ? 'kids' : 'home';
    if (view.name !== home && view.name !== 'profiles') { MV.go(home, null, { replace: true }); return true; }
    if (MV.isKids()) { askParentPin().then(function (ok) { if (ok) MV.go('profiles', null, { replace: true }); }); return true; }
    MV.confirm('¿Salir de MiVibra TV?', '', 'Salir').then(function (y) { if (y) { if (A) A.exit(); } });
    return true;
  };
  MV.onKey = function (k) {
    if (k === 'menu') {
      var el = document.activeElement, key = el && el.dataset && el.dataset.key;
      var it = key && (S.byKey[key] || MV.reg[key]);
      if (it) { var on = MV.toggleFav(it); MV.toast(on ? 'Agregado a favoritos' : 'Quitado de favoritos'); }
    } else if (k === 'prevTab' || k === 'nextTab') {
      var ids = navItems().map(function (n) { return n[0]; }), i = ids.indexOf(view.name);
      if (i >= 0) MV.go(ids[(i + (k === 'nextTab' ? 1 : -1) + ids.length) % ids.length], null, { replace: true });
    }
  };

  /** Qué botón del menú se ilumina: la Guía es parte de En vivo y YouTube, Música, Radio, Navegador y Juegos de Utilidades. */
  var UTILS = [['youtube', 'YouTube', 'yt', 'Videos, tendencias y búsqueda'], ['music', 'Música', 'music', 'MiVibra Music Store, YouTube Music y tu música'], ['podcast', 'MiVibra Podcast', 'mic', 'Escucha y graba con tu avatar'], ['radio', 'Radio', 'radio', 'Emisoras de Colombia y el mundo'], ['browser', 'Navegador', 'globe', 'Con bloqueador de anuncios'], ['games', 'Juegos', 'games', 'Consolas clásicas y ports'], ['books', 'Lectura', 'book', 'Mangas, cómics, libros y revistas'], ['cursos', 'Cursos', 'play', 'Cursos en video, con tu avance'], ['telegram', 'Mi Telegram', 'chat', 'Películas y series de tus canales']];
  function navOwner(name) {
    if (name === 'guide' || name === 'sports') return 'live';
    if (name === 'adult') return 'adult';
    if (name === 'streams' || name === 'webvids' || name === 'webseries') return name;
    if (UTILS.some(function (u) { return u[0] === name; })) return name;
    return name;
  }
  function allNavItems() {
    return [
      ['home', 'Inicio', IC.home], ['live', 'En vivo', IC.live],
      ['movies', 'Películas', IC.movie], ['series', 'Series', IC.series], ['platforms', 'Plataformas', IC.platforms], ['anime', 'Anime', IC.anime], ['kdrama', 'K-Drama', IC.kdrama], ['novelas', 'Novelas', IC.novela], ['infantil', 'Infantil', IC.kids],
      ['docs', 'Documentales', IC.doc],
      ['settings', 'Ajustes', IC.settings]
    ];
  }
  /** Accesos directos solo con ícono al final de la barra (antes estaban en Utilidades) */
  function navTools() {
    if (MV.isKids()) return '';
    var img = function (f) { return '<img class="navimg" src="img/brands/' + f + '" alt="">'; };
    var T = [['nav', 'music', IC.music, 'Música'], ['nav', 'books', IC.book, 'Lectura'], ['nav', 'mangas', IC.anime || IC.book, 'Mangas'], ['nav', 'games', IC.games, 'Juegos'], ['nav', 'browser', IC.globe, 'Navegador'],
      ['nav', 'podcast', IC.mic, 'Podcast'], ['navAudiobooks', '', IC.headphones, 'Audiolibros'], ['nav', 'radio', IC.radio, 'Radio'], ['nav', 'cursos', IC.play, 'Cursos'],
      ['adultOpen', '', IC.lock, '+18'], ['openStreams', 'twitch', img('twitch.svg'), 'Twitch'], ['openStreams', 'kick', img('kick.svg'), 'Kick'], ['nav', 'youtube', IC.yt, 'YouTube'],
      ['openDiag', '', IC.diag, 'Diagnóstico'], ['nav', 'telegram', IC.send, 'Telegram'], ['nav', 'party', IC.party, 'Fiesta']];
    // En TV no va Lectura (leer libros es para celular y tablet)
    if (MV.device.tv) T = T.filter(function (x) { return x[1] !== 'books'; });
    var cur = view.name;
    return '<span class="navsep" aria-hidden="true"></span>' + T.map(function (t) {
      var on = t[0] === 'nav' && cur === t[1];
      return '<button class="nav ico f' + (on ? ' on' : '') + '" data-act="' + t[0] + '"' + (t[1] ? ' data-arg="' + t[1] + '"' : '') + ' data-fid="nt-' + (t[1] || t[0]) + '">' + t[2] + '<span>' + t[3] + '</span></button>';
    }).join('');
  }
  /** Menú en el orden que eligió el superadministrador (Inicio siempre primero y Ajustes siempre al final). */
  function navItems() {
    if (MV.isKids()) return [['kids', 'Inicio', IC.home], ['youtube', 'YouTube', IC.yt], ['history', 'Historial', IC.history]];
    var all = allNavItems(), order = P.navOrder || [], hidden = P.navHidden || [];
    var mid = all.filter(function (n) { return n[0] !== 'home' && n[0] !== 'settings'; });
    mid.sort(function (a, b) {
      var ia = order.indexOf(a[0]), ib = order.indexOf(b[0]);
      if (ia < 0) ia = 1000 + all.indexOf(a); if (ib < 0) ib = 1000 + all.indexOf(b);
      return ia - ib;
    });
    mid = mid.filter(function (n) { return hidden.indexOf(n[0]) < 0; });
    // Adultos: solo aparece en el menú mientras el control parental está desbloqueado
    if (MV.adultOk()) mid.push(['adult', 'Adultos', IC.adult]);
    return [all[0]].concat(mid);   // Ajustes ya no va en el menú: está arriba, en el botón del perfil
  }
  /** Barra de abajo del celular (maqueta aprobada): cinco botones; todo lo demás está en «Más» */
  function telNav() {
    if (MV.isKids()) return navItems();
    return [['home', 'Inicio', IC.home], ['search', 'Buscar', IC.search], ['live', 'En vivo', IC.live], ['saved', 'Mi lista', IC.bookmark], ['mas', 'Más', IC.grid]];
  }
  function telOn(name) { var o = navOwner(name); if (MV.isKids()) return o; return ['home', 'search', 'live', 'saved'].indexOf(o) >= 0 ? o : 'mas'; }
  // +18 se vuelve a bloquear al salir de la app (no al abrir el reproductor: ahí la app también queda oculta)
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden || !S.adultUntil) return;
    setTimeout(function () {
      if (!document.hidden || MV.playing || !S.adultUntil) return;
      S.adultUntil = 0;
      if (MV.viewName && MV.viewName() === 'adult') MV.go('home'); else MV.rerender && MV.rerender();
    }, 1500);
  });
  // Al vencerse los 30 minutos, Adultos desaparece del menú (y si estabas ahí, vuelves a Inicio)
  var adultWas = false;
  setInterval(function () {
    var ok = MV.adultOk();
    if (adultWas && !ok) { if (view.name === 'adult') MV.go('home', null, { replace: true }); else MV.rerender(); }
    adultWas = ok;
  }, 20000);
  function navOrderIds() { return navItems().map(function (n) { return n[0]; }).filter(function (id) { return id !== 'home' && id !== 'settings'; }); }

  // ---------- Render ----------
  var VIEWS = {};
  MV.VIEWS = VIEWS;
  // Carátulas ya vistas: se guardan vivas en memoria. Al volver a una sección salen pintadas desde el primer cuadro,
  // sin volver a "cargar". Las que fallaron no se piden otra vez por 20 minutos (cada intento frenaba a las demás).
  var POOL = new Map(), POOLMAX = 320, BADIMG = {};
  function poolOn() { return !(MV.device && (MV.device.webtv || MV.device.tv)); }
  document.addEventListener('load', function (e) {
    var t = e.target; if (!t || t.tagName !== 'IMG' || !poolOn()) return;
    var u = t.getAttribute('src'); if (!u || !/^https?:/.test(u) || !t.naturalWidth) return;
    var o = POOL.get(u); if (o) { POOL.delete(u); POOL.set(u, o); return; }
    var im = new Image(); if (t.referrerPolicy) im.referrerPolicy = t.referrerPolicy; im.src = u; POOL.set(u, im);
    var max = MV.lowMem ? 60 : MV.lite ? 140 : POOLMAX;
    while (POOL.size > max) POOL.delete(POOL.keys().next().value);
  }, true);
  document.addEventListener('error', function (e) {
    var t = e.target; if (!t || t.tagName !== 'IMG' || navigator.onLine === false) return;
    var u = t.getAttribute('src'); if (u && /^https?:/.test(u)) BADIMG[u] = Date.now();
  }, true);
  MV.imgBad = function (u) { var b = BADIMG[u]; return !!b && Date.now() - b < 20 * 60000; };
  var navLastView = '';
  var seenView = {};
  // Celular: de las filas que quedan abajo se pintan solo las primeras tarjetas; el resto se completa enseguida, fila por
  // fila, en los ratos libres (abrir Películas pintaba de una vez cientos de tarjetas que aún no se ven)
  var RESTS = [];
  function slimRows(h) {
    RESTS = [];
    if (!poolOn() || h.indexOf('<section class="row">') < 0) return h;
    var n = 0;
    return h.replace(/<section class="row">[\s\S]*?<\/section>/g, function (sec) {
      if (++n <= 2) return sec;
      var a = sec.indexOf('<div class="strip">'), z = sec.lastIndexOf('</div></section>'); if (a < 0 || z < 0) return sec;
      a += 19; var c = sec.slice(a, z).split('<button class="card '); if (c.length < 8 || c[0]) return sec;
      var rest = '<button class="card ' + c.slice(5).join('<button class="card ');
      RESTS.push(rest);
      return sec.slice(0, a) + '<button class="card ' + c.slice(1, 5).join('<button class="card ') + '<i class="rest" data-rest="' + (RESTS.length - 1) + '"></i>' + sec.slice(z);
    });
  }
  function fillRests(list) {
    if (!list.length) return;
    var mine = list, idle = window.requestIdleCallback || function (f) { return setTimeout(f, 40); };
    var put = function (el) { var i = +el.getAttribute('data-rest'); if (mine !== RESTS || !el.parentNode || mine[i] == null) return; var h = mine[i]; mine[i] = null; el.insertAdjacentHTML('beforebegin', IMGH(h)); el.remove(); };
    var io = window.IntersectionObserver ? new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { io.unobserve(e.target); put(e.target); } }); }, { rootMargin: '500px 600px' }) : null;
    if (io) [].forEach.call(document.querySelectorAll('i.rest'), function (el) { io.observe(el); });
    setTimeout(function step() {
      if (mine !== RESTS) { if (io) io.disconnect(); return; }
      var el = document.querySelector('i.rest'); if (!el) { if (io) io.disconnect(); return; }
      if (Date.now() - (MV._lastTouch || 0) < 250) return setTimeout(step, 200);
      put(el); idle(step, { timeout: 400 });
    }, 450);
  }
  function render(keepFocus) {
    // Dónde está el usuario (perfil, pantalla y si hay un video de YouTube abierto), por si Android cierra la página
    if (S.pid && view.name !== 'profiles' && view.name !== 'boot') { try { MV.save('lastSpot', { pid: S.pid, v: view.name, a: typeof view.arg === 'string' ? view.arg : null, yt: !!(MV.ytPlayer && MV.ytPlayer.isOpen && MV.ytPlayer.isOpen()), at: Date.now() }); } catch (e) {} }
    if (MV.stopHeroPreview) MV.stopHeroPreview(view.name !== 'home');
    MV.applyLook();
    var app = document.getElementById('app');
    // En el celular la barra de abajo se desliza: se guarda dónde estaba para no volver al inicio
    var oldSide = document.querySelector('.side'), sideX = oldSide ? oldSide.scrollLeft : 0;
    var full = view.name === 'profiles' || view.name === 'profileEdit' || view.name === 'boot' || view.name === 'login';
    var body = (VIEWS[view.name] || VIEWS.home)(view.arg);
    if (!keepFocus && !still) body = slimRows(body); else RESTS = [];
    if (full) {
      app.innerHTML = IMGH('<div class="who-screen view-in">' + body + '</div>');
    } else {
      var p = MV.profile();
      var tel = MV.tel();
      var side = tel ? '<nav class="side glass tel" aria-label="Menú">' + telNav().map(function (n) { var on = telOn(view.name) === n[0];
        return '<button class="nav f' + (on ? ' on' : '') + '" data-act="nav" data-arg="' + n[0] + '" data-fid="nav-' + n[0] + '"' + (on ? ' aria-current="page"' : '') + '>' + n[2] + '<span>' + n[1] + '</span></button>'; }).join('') + '</nav>' :
        '<nav class="side glass" aria-label="Menú">' +
        '<img class="logo" src="img/isotipo.svg" alt="MiVibra TV">' +
        navItems().map(function (n) {
          return '<button class="nav f' + (navOwner(view.name) === n[0] ? ' on' : '') + '" data-act="nav" data-arg="' + n[0] + '" data-fid="nav-' + n[0] + '">' + n[2] + '<span>' + n[1] + '</span></button>';
        }).join('') + navTools() +
        '</nav>';
      // Botones flotantes arriba en todas las pestañas: Buscar, Favoritos, Historial y Perfil
      var q = function (id, icon, label) { return '<button class="qbtn f' + (navOwner(view.name) === id ? ' on' : '') + '" data-act="nav" data-arg="' + id + '" data-fid="q-' + id + '" aria-label="' + label + '" title="' + label + '">' + icon + '</button>'; };
      // Arriba quedan solo Avisos, Descubrir y Buscar; Utilidades, Favoritos, Mi lista, Descargas e Historial pasan al menú del perfil
      var quick = '<div class="qbar">' + MV.updBell() + (tel ? '' : q('search', IC.search, 'Buscar')) +
        (p ? '<button class="qprof f' + (view.name === 'settings' ? ' on' : '') + '" data-act="' + (MV.isKids() ? 'go' : 'profMenu') + '" data-arg="profiles" data-fid="q-prof" aria-label="Perfil y ajustes"><img class="avatar" src="' + esc(MV.avatarOf(p.avatar)) + '" alt=""><span>' + esc(p.name) + '</span></button>' : '') + '</div>';
      app.innerHTML = IMGH('<div class="shell v-' + view.name + '">' + side + '<main class="main">' + quick + '<div class="view-in' + (still || (seenView[view.name] && poolOn()) ? ' still' : '') + '">' + body + '</div></main></div>');
    }
    if (!S.loading) seenView[view.name] = 1;
    fillRests(RESTS);
    if (VIEWS[view.name] && VIEWS[view.name].after) VIEWS[view.name].after(view.arg);
    if (MV.headMode) MV.headMode();
    if (!full) {
      var sd = document.querySelector('.side');
      var navChanged = navLastView !== view.name; navLastView = view.name;
      if (sd && window.innerWidth <= 760) {
        sd.scrollLeft = sideX;
        if (navChanged) {
        // Si la sección activa quedó fuera de la vista, se desliza lo justo para mostrarla
        var on = sd.querySelector('.nav.on');
        if (on) {
          var l = on.offsetLeft, r = l + on.offsetWidth;
          if (l < sd.scrollLeft) sd.scrollLeft = l - 8;
          else if (r > sd.scrollLeft + sd.clientWidth) sd.scrollLeft = r - sd.clientWidth + 8;
        }
        }
      }
      pillFx('nav', sd, sd && sd.querySelector('.nav.on'), window.innerWidth > 760);
      var vc = document.querySelector('.vchips');
      pillFx('chips', vc, vc && vc.querySelector('.chip.on'), false);
    }
    if (!keepFocus) setTimeout(function () { MV.focusFirst(); }, 30);
    tourCheck();
  }
  MV.render = render;
  /** "Ver más": vuelve a dibujar sin perder el lugar; el foco queda en el primer elemento nuevo (donde estaba el botón). */
  function keepPlace() {
    var main = document.querySelector('.main'), top = main ? main.scrollTop : 0;
    var all = Array.prototype.slice.call(document.querySelectorAll('.view-in .f')), idx = all.indexOf(document.activeElement);
    render(true);
    var m2 = document.querySelector('.main'); if (m2) { m2.style.scrollBehavior = 'auto'; m2.scrollTop = top; m2.style.scrollBehavior = ''; }
    var el = idx >= 0 ? document.querySelectorAll('.view-in .f')[idx] : null;
    if (el) { el.focus({ preventScroll: true }); try { el.scrollIntoView({ block: 'nearest', behavior: 'instant' }); } catch (e) {} }
  }
  /** Vuelve a dibujar la pantalla actual sin animación de entrada y en el mismo lugar (sin saltar arriba ni parpadear). */
  /** Redibujar por algo que llegó en segundo plano: espera a que no estés usando el control y junta varios en uno
      (redibujar el Inicio mientras navegas en un TV box se sentía como un congelón). */
  var quietT = null;
  // Toques y desplazamientos (celular): mientras deslizas no se redibuja nada que no hayas pedido
  ['touchstart', 'touchmove', 'wheel'].forEach(function (ev) { document.addEventListener(ev, function () { MV._lastTouch = Date.now(); }, { passive: true, capture: true }); });
  document.addEventListener('scroll', function () { MV._lastTouch = Date.now(); }, { passive: true, capture: true });
  MV.rerenderQuiet = function () {
    if (quietT) return;
    quietT = setTimeout(function again() {
      if (Date.now() - (MV._lastKey || 0) < 5000 || Date.now() - (MV._lastTouch || 0) < 4000 || MV.playing || (MV.modalOpen && MV.modalOpen())) { quietT = setTimeout(again, 2000); return; }
      quietT = null;
      if (MV.viewName && MV.viewName() === 'detail') return;   // la ficha no se redibuja sola (cambiaba de temporada)
      MV.rerender();
    }, 1500);
  };
  // Mientras se ve un video no se redibuja la pantalla de atrás (en LG/Samsung el reproductor comparte el mismo hilo
  // que la app y redibujar el Inicio con listas grandes trababa el video); se redibuja una vez al cerrarlo
  var rrPending = false;
  function behindPlayer() { return MV.playing && ((MV.device && MV.device.webtv) || document.hidden); }
  MV.rerenderAfterPlayer = function () { if (rrPending) { rrPending = false; setTimeout(function () { MV.rerender(); }, 300); } };
  MV.rerender = function () {
    if (behindPlayer()) { rrPending = true; return; }
    var f = document.activeElement, fid = f && f.dataset && f.dataset.fid, act = f && f.dataset && f.dataset.act, arg = f && f.dataset && f.dataset.arg;
    // Posición del foco entre los botones de la pantalla: si ese botón desaparece (lista eliminada), se queda en el vecino y no salta arriba
    // (solo se calcula cuando el botón no tiene identificador propio: recorrer miles de botones trababa los TV box)
    var fIdx = -1;
    if (f && !fid && f.closest && f.closest('.view-in') && !f.dataset.act) fIdx = Array.prototype.indexOf.call(document.querySelectorAll('.view-in .f'), f);
    else if (f && !fid && act) { var same = document.querySelectorAll('.view-in [data-act="' + act + '"]'); fIdx = -2; MV._sameIdx = Array.prototype.indexOf.call(same, f); }
    if (fIdx === -1 && MV._lastFocusIdx != null) fIdx = MV._lastFocusIdx;
    var main = document.querySelector('.main'), top = main ? main.scrollTop : 0;
    var strips = Array.prototype.map.call(document.querySelectorAll('.strip'), function (x) { return x.scrollLeft; });
    still = true; render(true); still = false;
    var m2 = document.querySelector('.main'); if (m2) { m2.style.scrollBehavior = 'auto'; m2.scrollTop = top; m2.style.scrollBehavior = ''; }
    Array.prototype.forEach.call(document.querySelectorAll('.strip'), function (x, i) { if (strips[i]) x.scrollLeft = strips[i]; });
    var el = (fid && document.querySelector('[data-fid="' + fid + '"]')) ||
      (act && document.querySelector('[data-act="' + act + '"]' + (arg != null ? '[data-arg="' + String(arg).replace(/"/g, '\\"') + '"]' : '')));
    if (!el && fIdx >= 0) { var nf = document.querySelectorAll('.view-in .f'); el = nf[Math.min(fIdx, nf.length - 1)] || null; }
    if (!el && fIdx === -2 && act) { var ns = document.querySelectorAll('.view-in [data-act="' + act + '"]'); el = ns[Math.min(MV._sameIdx || 0, ns.length - 1)] || null; }
    MV._lastFocusIdx = null;
    if (el && !MV.modalOpen()) el.focus({ preventScroll: true }); else if (!MV.modalOpen()) MV.focusFirst();
  };
  var still = false;

  // ---------- Piezas ----------
  /** Imagen con respaldos: si una dirección falla, prueba la siguiente; si ninguna carga, muestra el nombre. */
  function posterImg(urls, name) {
    var list = (urls || []).filter(function (u, i, a) { return u && a.indexOf(u) === i; });
    var mono = '<span class="mono" style="font:800 30px var(--brand)">' + esc(name) + '</span>';
    if (!list.length) return mono;
    return '<img referrerpolicy="no-referrer" src="' + esc(list[0]) + '" alt="" data-alt="' + esc(list.slice(1).join('|')) + '" data-name="' + esc(name) + '" onerror="MV.imgNext(this)">';
  }
  MV.imgNext = function (el) {
    var alt = (el.getAttribute('data-alt') || '').split('|').filter(Boolean);
    if (alt.length) { el.setAttribute('data-alt', alt.slice(1).join('|')); el.src = alt[0]; return; }
    var sp = document.createElement('span'); sp.className = 'mono'; sp.style.font = '800 30px var(--brand)'; sp.textContent = el.getAttribute('data-name') || '';
    el.replaceWith(sp);
  };
  function thumbInner(it, big) {
    var img = MV.poster(it);
    var isLogo = it.type === 'live' && !big && img === (it.logo || it.poster);
    var mono = it.adult ? '<span class="mono ad"><i>' + esc(MV.cleanTitle(it.name) || it.name) + '</i><em>+18</em></span>' : '<span class="mono">' + esc(MV.mono(MV.cleanTitle(it.name) || it.name)) + '</span>';
    if (it.adult && !big) MV.adultThumbWant(it);
    if (!img) return mono;
    // Sin "referer": muchos sitios bloquean sus imágenes si se piden desde otra app
    if (it.adult) return '<img class="' + (isLogo ? 'logo' : '') + '" referrerpolicy="no-referrer" loading="lazy" decoding="async" src="' + esc(img) + '" alt="" data-k="' + esc(it.key) + '" onerror="MV.adultImgFail(this)">';
    // En tarjetas basta una carátula pequeña de TMDB (carga y decodifica mucho más rápido en TV box)
    if (!big) img = img.replace(/(image\.tmdb\.org\/t\/p\/)(w\d+|original)\//, '$1' + (MV.lite ? 'w154' : 'w185') + '/');
    // Logos de canales: se piden ya sin el fondo blanco o negro que traen (si falla, el original)
    var src = isLogo && MV.logoUrl ? MV.logoUrl(img) : img;
    // LG/Samsung: las carátulas que no son de TMDB llegan a tamaño completo; se piden reducidas (si falla, la original)
    if (!big && !isLogo && MV.device && MV.device.webtv && /^https?:\/\//.test(img) && !/image\.tmdb\.org|wsrv\.nl/.test(img)) src = 'https://wsrv.nl/?url=' + encodeURIComponent(img.replace(/^https?:\/\//, '')) + '&w=' + (MV.lite ? 160 : 220) + '&q=72&output=webp';
    if (src !== img && MV.imgBad(src)) src = img;
    if (MV.imgBad(src)) return mono;
    return '<img class="' + (isLogo ? 'logo' : '') + '"' + (it.st ? ' referrerpolicy="no-referrer"' : '') + (src !== img ? ' data-o="' + esc(img) + '"' : '') + ' loading="lazy" decoding="async" src="' + esc(src) + '" alt="" onerror="if(this.dataset.o){this.src=this.dataset.o;this.removeAttribute(\'data-o\');return}this.outerHTML=\'' + mono.replace(/'/g, "\\'").replace(/"/g, '&quot;') + '\'">';
  }
  function card(it, kind, i) {
    reg(it);
    kind = kind || (it.type === 'live' ? 'ch' : 'poster');
    var sub = '';
    var scr = it.type === 'live' && MV.scoreFor ? MV.scoreFor(it) : null;
    if (it.type === 'live') { var nn = MV.nowNext(it); sub = nn.now ? nn.now.t : (it.group || ''); }
    else sub = [it.year, it.type === 'series' ? 'Serie' : '', it.type === 'tmdb' ? it.group : catOf(it)].filter(Boolean).join(' · ');
    var prog = MV.progressOf(it.key);
    if (prog && it.type !== 'live' && prog.dur > prog.pos) { var lm = Math.max(1, Math.round((prog.dur - prog.pos) / 60)); sub = (lm >= 60 ? Math.floor(lm / 60) + ' h ' + (lm % 60) + ' min' : lm + ' min') + ' restantes' + (sub ? ' · ' + sub : ''); }
    var tag = it.type === 'tmdb' ? (it.have ? 'EN TUS LISTAS' : '') : it.platform ? D.platformName(it.platform).toUpperCase() : it.kdrama ? 'K-DRAMA' : it.novela ? 'NOVELA' : it.anime ? 'ANIME' : it.ia ? 'CLÁSICO' : '';
    return '<button class="card ' + kind + (it.adult ? ' adult' : '') + ' f" style="--h:' + MV.hue(it.name) + ';animation-delay:' + Math.min(i || 0, 12) * 0.04 + 's" data-act="open" data-key="' + esc(it.key) + '" data-fid="c-' + MV.hash(it.key) + '">' +
      '<div class="th">' + thumbInner(it) + (it.num ? '<span class="num">' + esc(it.num) + '</span>' : '') + (scr ? '<span class="scorebadge' + (scr.live ? ' on' : '') + '">' + (scr.live ? '<i></i>' : '') + esc(scr.txt) + (scr.when ? ' · ' + esc(scr.when) : '') + '</span>' : tag ? '<span class="tag">' + tag + '</span>' : '') + '<div class="shine"></div></div>' +
      '<div class="meta"><b>' + esc(it.name) + '</b><span>' + esc(sub) + '</span>' + (prog ? '<div class="prog"><i style="width:' + Math.round(prog.pos / prog.dur * 100) + '%"></i></div>' : '') + '</div></button>';
  }
  function row(title, items, kind, sub, more) {
    if (!items || !items.length) return '';
    if (MV.lite && items.length > 14) items = items.slice(0, 14);
    return '<section class="row"><h3>' + esc(title) + (sub ? ' <small>' + esc(sub) + '</small>' : '') + '</h3><div class="strip">' +
      items.map(function (it, i) { return card(it, kind, i); }).join('') +
      (more ? '<button class="btn ghost sm f" style="align-self:center;flex:0 0 auto" data-act="nav" data-arg="' + more + '">Ver todo</button>' : '') + '</div></section>';
  }
  function grid(items, kind, vkey) {
    var lim = limits[vkey] || 60;
    var html = '<div class="grid' + (kind === 'ch' ? ' ch' : '') + '">' + items.slice(0, lim).map(function (it, i) { return card(it, kind, i % 12); }).join('') + '</div>';
    if (items.length > lim) html += '<button class="btn ghost more f" data-act="more" data-arg="' + vkey + '">Ver más (' + (items.length - lim) + ')</button>';
    return html;
  }
  function chips(list, cur, act, extra) {
    return '<div class="chips">' + list.map(function (c) {
      var id = typeof c === 'string' ? c : c.name, label = typeof c === 'string' ? c : c.name;
      return '<button class="chip f' + (cur === id ? ' on' : '') + '" data-act="' + act + '" data-arg="' + esc(id) + '"' + (extra || '') + '>' + esc(label) + (c.count != null ? ' <small>' + c.count + '</small>' : '') + '</button>';
    }).join('') + '</div>';
  }
  /** Campana de actualización disponible (solo aparece si hay una versión nueva sin instalar). */
  // Siempre visible: con versión nueva tiene un punto rojo y abre el aviso; sin ella, busca actualizaciones al momento
  MV.updBell = function () {
    if ((MV.isKids && MV.isKids()) || MV.autoActualiza) return '';
    var u = MV.pendingUpdate;
    return '<button class="qbtn bell f' + (u ? ' has' : '') + '" data-act="showUpdate" data-fid="q-upd" aria-label="' + (u ? 'Actualización disponible' : 'Buscar actualizaciones') + '" title="' + (u ? 'Actualizar a la versión ' + esc(u.version) : 'Buscar actualizaciones') + '">' + IC.bell + (u ? '<i class="dot"></i>' : '') + '</button>';
  };
  MV.topHtml = function (t, r) { return top(t, r); };
  MV.viewName = function () { return view.name; };
  function top(title, right) {
    return '<div class="top"><h1>' + esc(title) + '</h1><div class="sp"></div>' + (right || '') + '</div>';
  }
  function loadingBlock() {
    return S.loading ? '<div class="panel glass" style="display:flex;align-items:center;gap:14px"><div class="spinner"></div><b>' + esc(S.loadMsg || 'Cargando…') + '</b></div>' : '';
  }
  function emptyLists() {
    if (P.provOff && S.lists.some(MV.provList)) return '<div class="empty glass"><img src="img/isotipo.svg" alt="" style="width:64px;height:64px"><h2>Solo tus listas</h2>' +
      '<p class="muted">Apagaste las listas incluidas en tu servicio. Agrega tu propia lista o vuelve a activar las incluidas.</p>' +
      '<div class="btns" style="justify-content:center"><button class="btn f" data-act="addList" data-autofocus>' + IC.plus + 'Agregar mi lista</button><button class="btn ghost f" data-act="provToggle">Usar las incluidas</button></div></div>';
    if (!MV.acct.canEdit()) return '<div class="empty glass"><img src="img/isotipo.svg" alt="" style="width:64px;height:64px"><h2>Preparando tu contenido</h2>' +
      '<p class="muted">El administrador aún no ha enviado listas a tu cuenta' + (MV.acct.user() ? ' (' + esc(MV.acct.user().email) + ')' : '') + '. Cuando lo haga, todo aparecerá aquí automáticamente.</p>' +
      '<div class="btns" style="justify-content:center"><button class="btn f" data-act="recheck" data-autofocus>' + IC.refresh + 'Revisar de nuevo</button><button class="btn ghost f" data-act="addList">' + IC.plus + 'Agregar mi propia lista</button></div></div>';
    return '<div class="empty glass"><img src="img/isotipo.svg" alt="" style="width:64px;height:64px"><h2>Agrega tu primera lista</h2>' +
      '<p class="muted">Pega el enlace de tu lista M3U, inicia sesión con Xtream Codes o empieza con canales gratuitos.</p>' +
      '<div class="btns" style="justify-content:center"><button class="btn f" data-act="addList" data-autofocus>' + IC.plus + 'Agregar lista</button><button class="btn ghost f" data-act="presets">Canales gratis</button></div></div>';
  }

  // ---------- Perfiles ----------
  VIEWS.boot = function () { return '<div class="spinner"></div>'; };

  // ---------- Inicio de sesión con Google ----------
  var loginCode = null, loginBusy = false, loginAsk = false, loginShownAt = 0;
  // Samsung / LG: si la app se cierra o reinicia por un error, el último se muestra en la pantalla de entrada para poder revisarlo
  if (document.documentElement.classList.contains('webtv')) {
    var keepErr = function (m) { try { localStorage.setItem('mv:lastErr', JSON.stringify({ m: String(m).slice(0, 300), t: Date.now() })); } catch (e) {} };
    window.addEventListener('error', function (e) { keepErr((e.message || 'Error') + (e.filename ? ' · ' + String(e.filename).split('/').pop() + ':' + e.lineno : '')); });
    window.addEventListener('unhandledrejection', function (e) { var r = e.reason; keepErr('Promesa: ' + (r && (r.message || r.code) || r)); });
  }
  function lastErrHtml() {
    var x = null; try { x = JSON.parse(localStorage.getItem('mv:lastErr') || 'null'); } catch (e) {}
    var tr = MV.acct && MV.acct.loginTrace ? MV.acct.loginTrace() : '';
    var h = tr ? '<p class="muted" style="font-size:12px;margin-top:10px;max-width:640px;text-align:center;opacity:.7">Último intento de entrada: ' + esc(tr) + '</p>' : '';
    if (!x || Date.now() - x.t > 3600e3) return h;
    return h + '<p class="muted" style="font-size:12px;margin-top:6px;max-width:640px;text-align:center;opacity:.7">Último error: ' + esc(x.m) + '</p>';
  }
  VIEWS.login = function () {
    var A = MV.acct, st = A.status;
    var head = '<img src="img/logo-corto-oscuro.svg" alt="MiVibra TV" style="height:54px;margin-bottom:18px"><h1>Inicia sesión</h1>';
    if (st === 'denied') {
      return head + '<p class="muted" style="max-width:520px;text-align:center">Tu cuenta <b>' + esc((A.user() || {}).email || '') + '</b> todavía no tiene acceso. Pídele al administrador que la agregue en Ajustes › Usuarios.</p>' +
        '<div class="btns" style="justify-content:center"><button class="btn f" data-act="loginRetry" data-autofocus>' + IC.refresh + 'Volver a intentar</button><button class="btn ghost f" data-act="loginOut">Usar otra cuenta</button></div>';
    }
    if (loginCode) {
      var qr = window.qrcode(0, 'M'); qr.addData(loginCode.url); qr.make();
      return head + '<div class="panel glass" style="display:flex;gap:28px;align-items:center;flex-wrap:wrap;justify-content:center;max-width:760px">' +
        '<div class="qr">' + qr.createSvgTag({ cellSize: 6, margin: 24, scalable: true }) + '</div>' +
        '<div style="max-width:380px"><p style="margin:0 0 6px">En tu celular abre</p><h2 style="font:800 24px var(--brand);margin:0 0 12px">' + esc(loginCode.url.replace(/^https?:\/\//, '')) + '</h2>' +
        '<p style="margin:0 0 6px">y escribe este código:</p><h2 style="font:800 40px var(--brand);letter-spacing:4px;margin:0 0 12px;color:var(--accent)">' + esc(loginCode.code) + '</h2>' +
        '<p class="muted" style="font-size:13px">Elige tu cuenta de Google y acepta. Esta pantalla entra sola.</p></div></div>' +
        '<div class="btns" style="justify-content:center"><button class="btn ghost f" data-act="loginCancel" data-autofocus>Cancelar</button></div>';
    }
    if (loginAsk) return head + '<p class="muted" style="max-width:520px;text-align:center">Pidiendo el código a Google…</p><div class="spinner"></div>';
    var tv = MV.device.tv, btns = [];
    var g = A.hasGoogleButton() && !MV.device.webtv ? '<button class="btn f" data-act="loginGoogle"' + (tv ? '' : ' data-autofocus') + '>' + IC.user + 'Continuar con Google</button>' : '';
    var c = A.hasCode() ? '<button class="btn' + (tv ? '' : ' ghost') + ' f" data-act="loginCode"' + (tv ? ' data-autofocus' : '') + '>' + IC.phone + 'Entrar con el celular (código)</button>' : '';
    if (tv) btns.push(c, g); else btns.push(g, c);
    return head + '<p class="muted" style="max-width:520px;text-align:center">Entra con tu cuenta de Google para ver tu contenido, tus perfiles y seguir viendo donde lo dejaste en cualquier equipo.</p>' +
      (loginBusy ? '<div class="spinner"></div>' : '<div class="btns" style="justify-content:center;flex-direction:column;align-items:stretch;min-width:300px">' + btns.join('') + '</div>') +
      (A.error ? '<p style="font-size:16px;margin-top:14px;max-width:560px;text-align:center;color:#FF8A80">No se pudo entrar: ' + esc(A.error) + '</p>' : '') + lastErrHtml();
  };
  function afterLogin() {
    loginCode = null; loginBusy = false; loginAsk = false; MV.acct.error = '';
    MV.go('boot', null, { replace: true });
    MV.acct.waitUserData().then(function () { continueBoot(); });
  }
  function loginFail(e) {
    loginBusy = false;
    var m = e && (e.message || e.code) || 'No se pudo iniciar sesión';
    if (m !== 'cancelado') MV.acct.error = m;
    MV.rerender();
  }
  VIEWS.profiles = function () {
    var html = '<img src="img/logo-corto-oscuro.svg" alt="MiVibra" style="height:36px"><h1>¿Quién está viendo?</h1><div class="profiles">';
    html += S.profiles.map(function (p, i) {
      return '<button class="prof f" style="animation-delay:' + i * 0.08 + 's" data-act="pickProfile" data-arg="' + p.id + '" data-fid="p-' + p.id + '"><div class="av"><img src="' + esc(MV.avatarOf(p.avatar)) + '" alt="">' +
        (p.pin ? '<span class="lock">' + IC.lock.replace('<svg', '<svg width="18" height="18" style="color:var(--accent)"') + '</span>' : '') +
        (p.kids ? '<span class="kid">NIÑOS</span>' : '') + '</div><b>' + esc(p.name) + '</b></button>';
    }).join('');
    html += '<button class="prof f" data-act="go" data-arg="profileEdit"><div class="add">' + IC.plus.replace('<svg', '<svg width="44" height="44" style="color:var(--accent)"') + '</div><b class="muted">Agregar perfil</b></button></div>';
    if (S.profiles.length) html += '<div class="btns"><button class="btn ghost f" data-act="manageProfiles">Administrar perfiles</button></div>';
    return html;
  };
  /** Avatares viejos (sets quitados) se muestran como un personaje 3D fijo. */
  MV.avatarOf = function (a) {
    a = String(a || '');
    if (!a) return D.DEFAULT_AVATARS[0];
    if (/^avatars\/(?!fluent\/)[^/]+\.png$/.test(a)) {
      var h = 0; for (var i = 0; i < a.length; i++) h = (h * 31 + a.charCodeAt(i)) >>> 0;
      return D.DEFAULT_AVATARS[h % D.DEFAULT_AVATARS.length];
    }
    return a;
  };

  // ---------- Estudio de avatares 3D ----------
  // "Crear": persona + tono de piel + color de cabello + lentes + accesorio (se combina en una imagen).
  // "Colección": toda la colección 3D de Microsoft Fluent Emoji (personas por género, caras, animales, plantas, comida, objetos…).
  var FL_REPO = 'https://raw.githubusercontent.com/microsoft/fluentui-emoji/1ffb34c752ecf5d402f04cfb4b392c77f57c54bc/assets/';
  var TONE_DIR = { 'default': 'Default', light: 'Light', 'medium-light': 'Medium-Light', medium: 'Medium', 'medium-dark': 'Medium-Dark', dark: 'Dark' };
  var editTab = 'crear', editSel = null, editKids = false, AV = null, colCat = 'mujer', colLim = 60, FL_ALL = null, avBusy = false;
  function avDefault() { return { t: 'woman', h: 'woman', tone: 'light', hair: '', gl: '', acc: '' }; }
  function isRole(t) { var x = D.FLUENT.find(function (f) { return f[0] === t; }); return !!(x && x[2] === 'r'); }
  function avFile(c) { return 'avatars/fluent/' + c.t + '_' + c.tone + '.webp'; }
  function loadImg(src, cors) {
    return new Promise(function (res, rej) { var i = new Image(); if (cors) i.crossOrigin = 'anonymous'; i.onload = function () { res(i); }; i.onerror = rej; i.src = src; });
  }
  /** Dibuja el avatar con cabello recoloreado, lentes y accesorio; devuelve una imagen (data URL). */
  function avCompose(c, size) {
    // Profesión con TU cara: la cabeza que creaste (peinado, barba, color de cabello y lentes) va sobre el cuerpo del oficio
    if (c.h && c.h !== c.t && isRole(c.t) && D.FACE[c.t] && D.FACE[c.h]) return avRole(c, size);
    var face = D.FACE[c.t];
    if (!(c.hair && D.HAIR_MASKS.indexOf(c.t) >= 0) && !((c.gl || c.acc) && face)) return Promise.resolve(avFile(c));
    // Con sombrero, gorra, corona o birrete la cara se achica un poco para que quepa lo de arriba
    var hat = ['cap', 'tophat', 'crown', 'grad'].indexOf(c.acc) >= 0 && face;
    var S2 = size || 240, sc = hat ? 0.8 : 1, bw = S2 * sc, ox = (S2 - bw) / 2, oy = S2 - bw, k = bw / 160;
    var jobs = [loadImg(avFile(c))];
    jobs.push(c.hair && D.HAIR_MASKS.indexOf(c.t) >= 0 ? loadImg('avatars/fluent/mask/' + c.t + '.png') : null);
    jobs.push(c.gl && face ? loadImg('avatars/fluent/acc/' + c.gl + '.webp') : null);
    jobs.push(c.acc && face ? loadImg('avatars/fluent/acc/' + c.acc + '.webp') : null);
    return Promise.all(jobs).then(function (im) {
      var cv = document.createElement('canvas'); cv.width = cv.height = S2;
      var x = cv.getContext('2d');
      x.drawImage(im[0], ox, oy, bw, bw);
      if (im[1]) {
        var mc = document.createElement('canvas'); mc.width = mc.height = S2; var mx = mc.getContext('2d'); mx.drawImage(im[1], ox, oy, bw, bw);
        var md = mx.getImageData(0, 0, S2, S2).data, img = x.getImageData(0, 0, S2, S2), d = img.data, sum = 0, n = 0, i;
        for (i = 0; i < d.length; i += 4) if (md[i] > 128) { sum += 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]; n++; }
        var mean = n ? sum / n : 1, hc = c.hair, tr = parseInt(hc.slice(0, 2), 16), tg = parseInt(hc.slice(2, 4), 16), tb = parseInt(hc.slice(4, 6), 16);
        for (i = 0; i < d.length; i += 4) {
          var a = md[i] / 255; if (a <= 0) continue;
          var L = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2], sh = Math.max(0.35, Math.min(1.8, L / mean));
          d[i] += (Math.min(255, tr * sh) - d[i]) * a; d[i + 1] += (Math.min(255, tg * sh) - d[i + 1]) * a; d[i + 2] += (Math.min(255, tb * sh) - d[i + 2]) * a;
        }
        x.putImageData(img, 0, 0);
      }
      if (face) {
        var lx = ox + face.l[0] * k, ly = oy + face.l[1] * k, rx = ox + face.r[0] * k, ry = oy + face.r[1] * k, top = oy + face.top * k;
        var ed = rx - lx, cx = (lx + rx) / 2, cy = (ly + ry) / 2, headW = ed * 2.05;
        var put = function (img, w, centerX, bottomOrCenterY, anchor) {
          var h = w * img.height / img.width, y = anchor === 'bottom' ? bottomOrCenterY - h : bottomOrCenterY - h / 2;
          x.drawImage(img, centerX - w / 2, y, w, h);
        };
        if (im[3]) {
          var acc = c.acc;
          if (acc === 'headphone') put(im[3], headW * 1.3, cx, cy - ed * 0.1, 'center');
          else if (acc === 'ribbon') put(im[3], ed * 0.85, rx + ed * 0.25, top + ed * 0.45, 'center');
          else if (acc === 'flower') put(im[3], ed * 0.8, lx - ed * 0.3, top + ed * 0.55, 'center');
          else if (acc === 'cap') put(im[3], headW * 1.08, cx + ed * 0.12, top + (cy - top) * 0.62, 'bottom');
          else if (acc === 'crown') put(im[3], headW * 0.8, cx, top + (cy - top) * 0.38, 'bottom');
          else put(im[3], headW * (acc === 'tophat' ? 0.95 : 1.1), cx, top + (cy - top) * 0.5, 'bottom');
        }
        if (im[2]) put(im[2], ed * 1.95, cx, cy + ed * 0.04, 'center');
      }
      try { return cv.toDataURL('image/webp', 0.9); } catch (e) { return avFile(c); }
    }).catch(function () { return avFile(c); });
  }
  function avRole(c, size) {
    var S2 = size || 240, k = S2 / 160, fr = D.FACE[c.t], fh = D.FACE[c.h];
    return Promise.all([
      loadImg(avFile(c)),
      avCompose({ t: c.h, tone: c.tone, hair: c.hair, gl: c.gl, acc: '' }, 160).then(function (src) { return loadImg(src); }),
      D.HAT_MASKS.indexOf(c.t) >= 0 ? loadImg('avatars/fluent/mask/hat-' + c.t + '.png') : null
    ]).then(function (im) {
      var cv = document.createElement('canvas'); cv.width = cv.height = S2; var x = cv.getContext('2d');
      x.drawImage(im[0], 0, 0, S2, S2);
      var sr = (fr.r[0] - fr.l[0]) / (fh.r[0] - fh.l[0]);
      x.drawImage(im[1], (fr.l[0] - fh.l[0] * sr) * k, (fr.l[1] - fh.l[1] * sr) * k, 160 * sr * k, 160 * sr * k);
      if (im[2]) {   // el gorro, casco o sombrero del oficio vuelve a quedar encima
        var hc = document.createElement('canvas'); hc.width = hc.height = S2; var hx = hc.getContext('2d');
        hx.drawImage(im[2], 0, 0, S2, S2); hx.globalCompositeOperation = 'source-in'; hx.drawImage(im[0], 0, 0, S2, S2);
        x.drawImage(hc, 0, 0);
      }
      try { return cv.toDataURL('image/webp', 0.9); } catch (e) { return avFile(c); }
    }).catch(function () { return avFile(c); });
  }
  // Miniaturas con el color de cabello y los lentes que estás eligiendo (así ves cada profesión con tu avatar)
  var thumbCache = {};
  function thumbKey(t) { return [t, AV.tone, AV.hair, AV.gl, isRole(t) ? AV.h : ''].join('|'); }
  function avThumbs() {
    if (!AV) return;
    var imgs = Array.prototype.slice.call(document.querySelectorAll('img[data-avt]')), i = 0;
    (function next() {
      if (i >= imgs.length || view.name !== 'profileEdit') return;
      var el = imgs[i++], t = el.getAttribute('data-avt'), key = thumbKey(t);
      if (thumbCache[key]) { el.src = thumbCache[key]; return next(); }
      if (!isRole(t) && !AV.hair && !AV.gl) return next();
      avCompose({ t: t, h: AV.h, tone: AV.tone, hair: AV.hair, gl: AV.gl, acc: '' }, 160).then(function (src) {
        thumbCache[key] = src; if (el.isConnected) el.src = src; setTimeout(next, 0);
      });
    })();
  }
  var avAgain = false;
  function avUpdate() {
    // Si llega otro cambio mientras se dibuja, se vuelve a dibujar al terminar (no se pierde ningún toque)
    if (avBusy) { avAgain = true; return; }
    avBusy = true; AV.custom = null;
    avCompose(AV).then(function (src) {
      avBusy = false;
      if (avAgain) { avAgain = false; return avUpdate(); }
      editSel = src; keepName(); MV.rerender();
    });
  }
  function avCreator() {
    var c = AV, people = D.FLUENT;
    var chipsRow = function (title, list, act, cur, swatch) {
      return '<div class="avrow"><b>' + title + '</b><div class="chips">' + list.map(function (o) {
        return '<button class="chip f' + (cur === o[0] ? ' on' : '') + '" data-act="' + act + '" data-arg="' + o[0] + '">' + (swatch && o[0] ? '<i class="sw" style="background:#' + o[0] + '"></i>' : '') + esc(o[1]) + '</button>';
      }).join('') + '</div></div>';
    };
    var tones = '<div class="avrow"><b>Tono de piel</b><div class="tones">' + D.FLUENT_TONES.map(function (t) {
      return '<button class="tone f' + (c.tone === t[0] ? ' on' : '') + '" data-act="avTone" data-arg="' + t[0] + '" aria-label="' + t[2] + '" title="' + t[2] + '" style="background:' + t[1] + '"></button>'; }).join('') + '</div></div>';
    var role = isRole(c.t), head = role ? c.h : c.t;
    var canHair = D.HAIR_MASKS.indexOf(head) >= 0, face = !!D.FACE[head];
    var sec = function (filter, title) {
      var list = people.filter(filter);
      return '<h3 class="avh">' + title + '</h3><div class="avgrid">' + list.map(function (x) {
        var f = 'avatars/fluent/' + x[0] + '_' + c.tone + '.webp';
        return '<button class="avopt av3d f' + (x[0] === c.t ? ' on' : '') + '" data-act="avType" data-arg="' + x[0] + '" title="' + esc(x[1]) + '"><img loading="lazy" src="' + (thumbCache[thumbKey(x[0])] || f) + '" data-avt="' + x[0] + '" alt=""><span class="avname">' + esc(x[1]) + '</span></button>';
      }).join('') + '</div>';
    };
    var isW = function (x) { return /^(woman|girl|old-woman|princess|mrs-claus)/.test(x[0]); };
    var isM = function (x) { return /^(man|boy|old-man|prince|santa-claus)/.test(x[0]); };
    return tones +
      (canHair ? chipsRow('Color de cabello', D.HAIR_COLORS, 'avHair', c.hair, true) : '<p class="muted avnote">Este personaje no permite cambiar el color de cabello (tiene un color o un casco propio).</p>') +
      (face ? chipsRow('Lentes', D.GLASSES, 'avGl', c.gl) + (role ? '<p class="muted avnote">Las profesiones usan tu cara (peinado, barba, cabello y lentes); el gorro o casco es el del oficio.</p>' : chipsRow('Accesorio', D.ACCS, 'avAcc', c.acc)) : '<p class="muted avnote">Lentes y accesorios: disponibles en las personas y peinados.</p>') +
      sec(function (x) { return x[2] === 'p' && isW(x); }, 'Mujeres') + sec(function (x) { return x[2] === 'p' && isM(x); }, 'Hombres') +
      sec(function (x) { return x[2] === 'p' && !isW(x) && !isM(x); }, 'Personas') +
      sec(function (x) { return x[2] === 'h'; }, 'Peinados y barba') +
      sec(function (x) { return x[2] === 'r' && isW(x); }, 'Profesiones y personajes · Mujer') +
      sec(function (x) { return x[2] === 'r' && isM(x); }, 'Profesiones y personajes · Hombre') +
      sec(function (x) { return x[2] === 'r' && !isW(x) && !isM(x); }, 'Otros personajes');
  }
  var COL_CATS = [['mujer', 'Mujeres'], ['hombre', 'Hombres'], ['persona', 'Personas'], ['caras', 'Caras'], ['animales', 'Animales y plantas'], ['comida', 'Comida'], ['actividades', 'Deportes y actividades'], ['objetos', 'Objetos'], ['lugares', 'Lugares y viajes'], ['simbolos', 'Símbolos'], ['banderas', 'Banderas']];
  function colUrl(e, tone) {
    var p = e[0];
    if (e[2] && tone && tone !== 'default') p = p.replace('/Default/', '/' + TONE_DIR[tone] + '/').replace(/_default\.png$/, '_' + tone + '.png');
    return FL_REPO + p.split('/').map(encodeURIComponent).join('/');
  }
  function colList() {
    if (!FL_ALL) return [];
    var sub = { mujer: 'w', hombre: 'm', persona: 'p' }[colCat];
    return FL_ALL.filter(function (e) { return sub ? e[1] === 'personas' && e[4] === sub : e[1] === colCat; });
  }
  function avCollection() {
    if (!FL_ALL) {
      MV.getJSON('avatars/fluent-all.json').catch(function () { return fetch('avatars/fluent-all.json').then(function (r) { return r.json(); }); })
        .then(function (j) { FL_ALL = j; if (view.name === 'profileEdit') MV.rerender(); }).catch(function () {});
      return '<div class="panel glass" style="display:flex;gap:14px;align-items:center"><div class="spinner"></div><b>Cargando la colección…</b></div>';
    }
    var list = colList(), tone = AV.tone;
    return '<div class="chips">' + COL_CATS.map(function (c) { return '<button class="chip f' + (colCat === c[0] ? ' on' : '') + '" data-act="colCat" data-arg="' + c[0] + '">' + c[1] + '</button>'; }).join('') + '</div>' +
      (['mujer', 'hombre', 'persona'].indexOf(colCat) >= 0 ? '<div class="avrow"><b>Tono de piel</b><div class="tones">' + D.FLUENT_TONES.map(function (t) { return '<button class="tone f' + (tone === t[0] ? ' on' : '') + '" data-act="colTone" data-arg="' + t[0] + '" title="' + t[2] + '" style="background:' + t[1] + '"></button>'; }).join('') + '</div></div>' : '') +
      '<div class="avgrid">' + list.slice(0, colLim).map(function (e, i) {
        var u = colUrl(e, tone);
        return '<button class="avopt av3d f" data-act="colPick" data-arg="' + esc(u) + '" title="' + esc(e[3]) + '"><img loading="lazy" src="' + esc(u) + '" alt=""></button>';
      }).join('') + '</div>' +
      (list.length > colLim ? '<div class="btns"><button class="btn ghost f" data-act="colMore">Ver más (' + (list.length - colLim) + ')</button></div>' : '') +
      '<p class="muted" style="font-size:12px;margin:12px 0 0">Se necesita internet para ver la colección; el avatar elegido queda guardado en el perfil.</p>';
  }
  VIEWS.profileEdit = function (id) {
    var p = S.profiles.find(function (x) { return x.id === id; });
    if (editSel === null) {
      editSel = p ? MV.avatarOf(p.avatar) : D.DEFAULT_AVATARS[S.profiles.length % D.DEFAULT_AVATARS.length]; editKids = !!(p && p.kids);
      AV = (p && p.avatarCfg) ? Object.assign(avDefault(), p.avatarCfg) : avDefault();
      var m = String(editSel).match(/^avatars\/fluent\/([a-z-]+)_([a-z-]+)\.webp$/); if (m && !(p && p.avatarCfg)) { AV.t = m[1]; AV.tone = m[2]; if (!isRole(m[1])) AV.h = m[1]; }
      if (!AV.h || isRole(AV.h)) AV.h = isRole(AV.t) ? 'person' : AV.t;
    }
    return '<div style="width:min(1100px,100%);display:flex;gap:30px;flex-wrap:wrap;align-items:flex-start">' +
      '<div style="flex:0 0 260px;display:flex;flex-direction:column;gap:14px;align-items:center">' +
      '<div style="width:200px;height:200px;border-radius:50px;overflow:hidden;background:#F3EFEA;box-shadow:0 0 0 4px var(--accent),0 30px 60px rgba(0,0,0,.5);animation:float 4s ease-in-out infinite"><img src="' + esc(editSel) + '" alt="" style="width:100%;height:100%;object-fit:contain"></div>' +
      '<label class="field" style="width:100%">Nombre del perfil<input class="in f" id="profName" value="' + esc(pendingName != null ? pendingName : (p ? p.name : '')) + '" placeholder="Ej: Papá" maxlength="20" data-autofocus></label>' +
      '<div class="line" style="width:100%"><div class="t"><b>Perfil infantil</b><span>Solo contenido para niños y límite de tiempo</span></div><button class="toggle f' + (editKids ? ' on' : '') + '" data-act="editKids" aria-label="Perfil infantil"></button></div>' +
      '<div class="btns" style="width:100%"><button class="btn f" style="flex:1" data-act="saveProfile" data-arg="' + (p ? p.id : '') + '">Guardar perfil</button></div>' +
      (p ? '<div class="btns" style="width:100%"><button class="btn ghost sm f" style="flex:1" data-act="profilePin" data-arg="' + p.id + '">' + (p.pin ? 'Quitar PIN' : 'Proteger con PIN') + '</button><button class="btn danger sm f" data-act="deleteProfile" data-arg="' + p.id + '">' + IC.trash + '</button></div>' : '') +
      '</div><div class="glass" style="flex:1;min-width:280px;border-radius:26px;padding:16px">' +
      '<div class="chips">' + [['crear', 'Crear mi avatar 3D'], ['coleccion', 'Colección completa']].map(function (t) { return '<button class="chip f' + (editTab === t[0] ? ' on' : '') + '" data-act="avTab" data-arg="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div>' +
      (editTab === 'coleccion' ? avCollection() : avCreator()) +
      '<p class="muted" style="font-size:12px;margin:12px 0 0">Personajes 3D: Microsoft Fluent Emoji · Licencia MIT</p></div></div>';
  };

  // ---------- Inicio ----------
  VIEWS.home = function () {
    if (!S.lists.some(MV.listOn)) return top('Hola' + (MV.profile() ? ', ' + MV.profile().name : '')) + emptyLists();
    var live = MV.visible(S.live), movies = MV.visible(S.movies), series = MV.visible(S.series);
    var favs = MV.favs().map(MV.resolve), cont = MV.continueList();
    MV._heroIt = null;   // el Inicio ya no tiene recuadro grande: arranca con las categorías
    var html = seasonBanner() + loadingBlock();
    // "Continúa donde lo dejaste" ya está en el widget Continuar viendo (no se repite arriba)
    // Inicio como en la maqueta: título, las 8 categorías en tarjetas de color y luego En vivo y Continuar viendo
    var anime = MV.visible(MV.memoCat('anime', function () { return S.items.filter(function (i) { return i.anime && i.type !== 'live'; }); }));
    var kd = MV.visible(MV.memoCat('kd', function () { return S.items.filter(function (i) { return i.kdrama && i.type !== 'live'; }); }));
    var saved = MV.savedList ? MV.savedList().map(MV.resolve) : [];
    if (P.homeStyle !== 'cards') return vidrioHome(html, live, movies, series, anime, kd, favs, saved, cont);
    var pc = function (k, n) { return S.partial && S.partial[k] != null ? Math.max(n, S.partial[k]) : n; };   // Inicio al instante: totales reales
    html = '<div class="hhead"><span>MiVibra TV</span><h1>Inicio</h1></div>' + homeCats([
      ['live', 'En vivo', IC.live, pc('live', live.length), 'canales', 'c1'], ['movies', 'Películas', IC.movie, pc('movies', movies.length), 'películas', 'c2'],
      ['series', 'Series', IC.series, pc('series', series.length), 'series', 'c3'], ['anime', 'Anime', IC.anime, pc('anime', anime.length), 'títulos', 'c4'],
      ['kdrama', 'Doramas', IC.kdrama, pc('kd', kd.length), 'títulos', 'c5'], ['novelas', 'Novelas', IC.novela, pc('novelas', (S.novelas || []).length), 'novelas', 'c6'],
      ['favs', 'Favoritos', IC.star, favs.length, 'guardados', 'c7'], ['saved', 'Mi lista', IC.bookmark, saved.length, 'para ver después', 'c8']
    ]) + spotlight(movies, series) + html;
    html += row('En vivo', coFirst(live).slice(0, 30), 'ch', pc('live', live.length) + ' canales', 'live');
    html += row('Continuar viendo', cont.map(function (c) { return MV.resolve(c); }), 'wide');
    html += row('Favoritos', favs.slice(0, 30));
    if (saved.length) html += row('Mi lista', saved.slice(0, 30));
    html += row('Sugerido para ti', suggested(), 'poster', 'Según lo que ves en este perfil');
    var trendHave = (DISC.rows.trend || []).filter(function (t) { return t.have; });
    if (trendHave.length) html += row('Tendencia esta semana', trendHave.slice(0, 20), 'poster', 'Lo más visto en el mundo que ya tienes', 'discover');
    var pls = platformCounts();
    html += platRow(pls);
    html += row('Películas', movies.slice(0, 30), 'poster', '', 'movies');
    html += row('Series', series.slice(0, 30), 'poster', '', 'series');
    html += row('Anime', anime.slice(0, 30), 'poster', '', 'anime');
    html += row('K-Drama', kd.slice(0, 30), 'poster', '', 'kdrama');
    html += row('Novelas', MV.visible(S.novelas || []).slice(0, 30), 'poster', '', 'novelas');
    var docs = MV.visible(MV.memoCat('docs', function () { return S.items.filter(function (i) { return i.doc && i.type !== 'live'; }); }));
    html += row('Documentales', docs.slice(0, 30), 'poster', '', 'docs');
    var bks = visibleBooks();
    if (bks.length) {
      var firstB = recentBooks().filter(function (b) { return bks.some(function (x) { return x.key === b.key; }); }), inB = {};
      firstB.forEach(function (b) { inB[b.key] = 1; });
      html += '<section class="row"><h3>Mangas y libros <small>' + bks.length + ' para leer</small></h3><div class="strip">' +
        firstB.concat(bks.filter(function (b) { return !inB[b.key]; })).slice(0, 24).map(bookCard).join('') +
        '<button class="btn ghost sm f" style="align-self:center;flex:0 0 auto" data-act="nav" data-arg="books">Ver todo</button></div></section>';
    }
    return html;
  };
  // ---------- Inicio estilo "vidrio gris" (maqueta aprobada): saludo, modos, canal en vivo grande, fecha y hora, continuar y categorías ----------
  var homeChip = 'all';
  var HCHIPS = [['all', 'Todo'], ['movies', 'Películas'], ['series', 'Series'], ['anime', 'Anime'], ['kdrama', 'Doramas'], ['novelas', 'Novelas'], ['infantil', 'Infantil'], ['docs', 'Documentales']];
  var HMODES = [['sec:news', IC.news || IC.live, 'Mañana informada', 'Noticias en vivo'], ['movies', IC.movie, 'Noche de película', 'Películas para hoy'],
    ['infantil', IC.kids, 'Hora de los niños', 'Contenido infantil'], ['games', IC.games || IC.play, 'Juegos', 'Consolas y juegos instalados']];
  function soundInner() { return (PV.mute ? IC.volOff || IC.volume || '' : IC.volume || '') + (PV.mute ? 'Activar sonido' : 'Quitar sonido'); }
  function greet() { var h = new Date().getHours(); return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches'; }
  function cap(t) { return t.charAt(0).toUpperCase() + t.slice(1); }
  function clockParts() {
    var d = new Date(), h = d.getHours(), m = d.getMinutes();
    return { day: d.getDate(), wd: cap(d.toLocaleDateString('es-CO', { weekday: 'long' })), hm: ((h % 12) || 12) + ':' + (m < 10 ? '0' : '') + m, ap: h < 12 ? 'AM' : 'PM' };
  }
  // ---------- Reloj digital y clima (Open-Meteo, gratis y sin clave; ubicación aproximada por la conexión) ----------
  var WX = MV.load('wx', null), wxBusy = false;
  var WX_TXT = function (c) {
    return c === 0 ? 'Despejado' : c <= 2 ? 'Algo nublado' : c === 3 ? 'Nublado' : c <= 48 ? 'Niebla' : c <= 57 ? 'Llovizna' : c <= 67 ? 'Lluvia' : c <= 77 ? 'Nieve' : c <= 82 ? 'Chubascos' : c <= 86 ? 'Nieve' : 'Tormenta';
  };
  function wxIcon(c, day) {
    var sun = '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>';
    var moon = '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>';
    var cloud = '<path d="M7 18h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 18z"/>';
    var p = c === 0 ? (day ? sun : moon) : c <= 2 ? '<path d="M8 4.5a4 4 0 0 1 6.2 3.2"/><path d="M4.5 8.5l1 .6M8 2v1.2"/><path d="M8 19h9a3.5 3.5 0 0 0 .4-7 5 5 0 0 0-9.6 1.3A2.9 2.9 0 0 0 8 19z"/>' :
      c === 3 ? cloud : c <= 48 ? '<path d="M4 10h16M3 14h18M5 18h14"/>' :
      c <= 67 || (c >= 80 && c <= 82) ? cloud.replace('18h10', '15h10').replace('7 18z', '7 15z') + '<path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3"/>' :
      c <= 86 ? cloud.replace('18h10', '15h10').replace('7 18z', '7 15z') + '<path d="M8 19h.01M12 20h.01M16 19h.01"/>' :
      cloud.replace('18h10', '15h10').replace('7 18z', '7 15z') + '<path d="M12 15l-2 4h3l-2 4"/>';
    return '<svg viewBox="0 0 24 24" aria-hidden="true">' + p + '</svg>';
  }
  function wxHtml() {
    if (!WX) return '<span class="wxs">Buscando el clima…</span>';
    return '<span class="wxi">' + wxIcon(WX.c, WX.d) + '</span><span class="wxt"><b>' + WX.t + '°</b><span>' + esc(WX_TXT(WX.c)) + '</span></span>' +
      '<span class="wxs">' + (WX.hi != null ? 'Máx ' + WX.hi + '° · Mín ' + WX.lo + '°' : '') + '<br>' + [WX.city ? esc(WX.city) : '', WX.pp ? 'Lluvia ' + WX.pp + '%' : ''].filter(Boolean).join(' · ') + '</span>';
  }
  function wxLoad() {
    if (wxBusy || (WX && Date.now() - WX.ts < 30 * 60e3)) return;
    wxBusy = true;
    var loc = MV.load('wxLoc', null);
    (loc && Date.now() - loc.ts < 86400e3 ? Promise.resolve(loc) :
      MV.getJSON('https://ipwho.is/?fields=success,city,latitude,longitude').then(function (j) {
        if (!j || j.success === false || j.latitude == null) throw new Error('sin ubicación');
        var l = { lat: j.latitude, lon: j.longitude, city: j.city || '', ts: Date.now() }; MV.save('wxLoc', l); return l;
      }).catch(function () { return { lat: 4.711, lon: -74.072, city: 'Bogotá', ts: 0 }; })
    ).then(function (l) {
      return MV.getJSON('https://api.open-meteo.com/v1/forecast?latitude=' + l.lat + '&longitude=' + l.lon +
        '&current=temperature_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=1').then(function (j) {
        var cu = j && j.current, dy = (j && j.daily) || {};
        if (!cu) return;
        WX = { t: Math.round(cu.temperature_2m), c: +cu.weather_code || 0, d: cu.is_day !== 0, hi: dy.temperature_2m_max ? Math.round(dy.temperature_2m_max[0]) : null,
          lo: dy.temperature_2m_min ? Math.round(dy.temperature_2m_min[0]) : null, pp: dy.precipitation_probability_max ? dy.precipitation_probability_max[0] : 0, city: l.city, ts: Date.now() };
        MV.save('wx', WX);
        var b = document.getElementById('vWx'); if (b) b.innerHTML = wxHtml();
      });
    }).catch(function () {}).then(function () { wxBusy = false; });
  }
  function clockTile() {
    var p = clockParts(), d = new Date();
    setTimeout(wxLoad, 300);
    return '<section class="vtile vclock" aria-label="Hora y clima"><div class="dg"><b id="vcT">' + p.hm + '</b><span id="vcA">' + p.ap + '</span></div>' +
      '<span class="dd" id="vcD">' + esc(cap(d.toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, ''))) + '</span>' +
      '<div class="wx" id="vWx">' + wxHtml() + '</div></section>';
  }
  setInterval(function () {
    var t = document.getElementById('vcT'); if (!t) return;
    var p = clockParts(); t.textContent = p.hm;
    var a = document.getElementById('vcA'); if (a) a.textContent = p.ap;
    wxLoad();
  }, 15000);
  function chipItems(id, movies, series, anime, kd) {
    var vis = function (f) { return MV.visible(MV.memoCat('chip:' + id, function () { return S.items.filter(function (i) { return i.type !== 'live' && f(i); }); })); };
    if (id === 'movies') return movies; if (id === 'series') return series; if (id === 'anime') return anime; if (id === 'kdrama') return kd;
    if (id === 'novelas') return MV.visible(S.novelas || []);
    if (id === 'infantil') return vis(function (i) { return !i.anime && !i.adult && !i.doc && !!(i.kids || (i.animated && i.age != null && i.age <= 13)); });
    if (id === 'docs') return vis(function (i) { return i.doc; });
    return suggested();
  }
  function ring(pct) {
    var R = 46, C = 2 * Math.PI * R, arc = C * .75, a = (135 + 270 * pct) * Math.PI / 180;
    return '<div class="vring"><svg viewBox="0 0 120 120" aria-hidden="true"><g transform="rotate(135 60 60)">' +
      '<circle cx="60" cy="60" r="46" class="tr" stroke-dasharray="' + arc.toFixed(1) + ' ' + C.toFixed(1) + '"></circle>' +
      '<circle cx="60" cy="60" r="46" class="pg" stroke-dasharray="' + (arc * pct).toFixed(1) + ' ' + C.toFixed(1) + '"></circle></g>' +
      '<circle cx="' + (60 + R * Math.cos(a)).toFixed(1) + '" cy="' + (60 + R * Math.sin(a)).toFixed(1) + '" r="6.5" class="kn"></circle></svg>' +
      '<div class="rc"><b>' + Math.round(pct * 100) + '%</b></div></div>';
  }
  // ---------- Spotlight: un título grande destacado arriba (fondo, información y botones), cambia solo cada 9 s ----------
  var SPOT = { i: 0, picks: [], t: null };
  function spotPicks(movies, series) {
    var y = new Date().getFullYear(), seen = {};
    var good = function (it) { return it && MV.poster(it) && !it.adult && !seen[MV.norm(it.name)] && (seen[MV.norm(it.name)] = 1); };
    var recent = function (arr) { return MV.visible(arr).filter(function (it) { return +String(it.year || '').slice(0, 4) >= y - 2; }); };
    var pool = recent(movies).slice(0, 80).concat(recent(series).slice(0, 40));
    if (pool.length < 6) pool = pool.concat(MV.visible(movies).slice(0, 40), MV.visible(series).slice(0, 20));
    var withPlot = pool.filter(function (it) { return it.plot; }), rest = pool.filter(function (it) { return !it.plot; });
    pool = withPlot.concat(rest);
    // Cambia cada día (no siempre los mismos)
    var off = Math.floor(Date.now() / 864e5) % Math.max(1, Math.min(pool.length, 30));
    pool = pool.slice(off).concat(pool.slice(0, off));
    return pool.filter(good).slice(0, 6);
  }
  function spotSlide(it, on, i) {
    var img = it._bd || '', poster = MV.poster(it) || '';
    var isS = it.type === 'series', prog = MV.progressOf(it.key), saved = MV.savedList ? MV.savedList().some(function (x) { return x.key === it.key; }) : false;
    var name = MV.cleanTitle ? MV.cleanTitle(it.name) || it.name : it.name;
    // Solo el destacado visible carga sus imágenes (antes los 6 bajaban fondo grande, carátula y logo a la vez)
    var SRC = on ? 'src' : 'data-ls';
    return '<div class="spot-s' + (on ? ' on' : '') + '" data-i="' + i + '">' +
      '<div class="spot-bg' + (img ? ' bd' : '') + '" style="--h:' + MV.hue(it.name) + '">' + (img ? '<img ' + SRC + '="' + esc(img) + '" alt="" decoding="async">' : '') + '</div>' +
      '<div class="spot-in">' + (poster ? '<img class="spot-p" ' + SRC + '="' + esc(poster) + '" alt="" loading="lazy" decoding="async" onerror="this.remove()">' : '') +
      '<div class="spot-tx">' + (it._logo ? '<img class="spot-logo" ' + SRC + '="' + esc(it._logo) + '" alt="' + esc(name) + '" onerror="this.outerHTML=\'<h2>' + esc(name).replace(/'/g, '') + '</h2>\'">' : '<h2>' + esc(name) + '</h2>') +
      '<div class="spot-m">' + (it._rating ? '<span class="st">★ ' + esc(it._rating) + '</span>' : '') + (itemYear(it) ? '<span>' + esc(itemYear(it)) + '</span>' : '') + '<span class="bdg">' + (isS ? 'Serie' : 'Película') + '</span>' + (catOf(it) ? '<span>' + esc(catOf(it)) + '</span>' : '') + '</div>' +
      ((it._plot || it.plot) ? '<p>' + esc(it._plot || it.plot) + '</p>' : '') +
      '<div class="spot-b">' + (isS ? '<button class="sb-play f" data-act="open" data-key="' + esc(it.key) + '">' + IC.play + 'Ver episodios</button>' :
        prog ? '<button class="sb-play f" data-act="resume" data-key="' + esc(it.key) + '">' + IC.play + 'Continuar</button>' : '<button class="sb-play f" data-act="play" data-key="' + esc(it.key) + '">' + IC.play + 'Reproducir</button>') +
      '<span class="sb-pair"><button class="sb-ic f" data-act="saveLater" data-key="' + esc(it.key) + '" aria-label="' + (saved ? 'Quitar de Mi lista' : 'Agregar a Mi lista') + '">' + (saved ? '✓' : '+') + '</button>' +
      '<button class="sb-ic f" data-act="open" data-key="' + esc(it.key) + '" aria-label="Más información">i</button></span></div></div></div></div>';
  }
  /** Fondo grande y logo del título desde TMDB (se piden una vez y quedan guardados) */
  function spotEnrich(picks) {
    if (!MV.meta) return;
    picks.forEach(function (it, i) {
      if (it._spotTried) return; it._spotTried = 1;
      MV.meta(it).then(function (d) {
        if (!d) return;
        it._bd = d.backdrop || ''; it._logo = d.logo || ''; it._rating = d.rating && d.rating !== '0.0' ? d.rating : ''; it._plot = it.plot || d.overview || '';
        var box = document.getElementById('spot'), sl = box && box.querySelector('.spot-s[data-i="' + i + '"]');
        if (!sl || SPOT.picks[i] !== it) return;
        var on = sl.classList.contains('on'), tmp = document.createElement('div');
        if (sl.contains(document.activeElement)) return;   // no se cambia lo que estás mirando con el control
        tmp.innerHTML = spotSlide(it, on, i); sl.parentNode.replaceChild(tmp.firstChild, sl);
      }).catch(function () {});
    });
  }
  function spotlight(movies, series) {
    if (P.spotOff || MV.isKids()) return '';
    var picks = SPOT.picks = spotPicks(movies, series);
    if (!picks.length) return '';
    picks.forEach(function (it) { MV.reg[it.key] = it; });
    if (SPOT.i >= picks.length) SPOT.i = 0;
    clearInterval(SPOT.t); SPOT.t = setInterval(spotNext, 9000);
    setTimeout(function () { spotEnrich(picks); }, 300);
    return '<section class="spot" id="spot" aria-label="Destacado">' + picks.map(function (it, i) { return spotSlide(it, i === SPOT.i, i); }).join('') +
      '<div class="spot-d">' + picks.map(function (_, i) { return '<button class="spot-dot f' + (i === SPOT.i ? ' on' : '') + '" data-act="spotGo" data-arg="' + i + '" aria-label="Destacado ' + (i + 1) + '"></button>'; }).join('') + '</div></section>';
  }
  function spotNext(to) {
    var box = document.getElementById('spot'); if (!box) { clearInterval(SPOT.t); return; }
    if (to == null && (box.contains(document.activeElement) || MV.playing || document.hidden)) return;   // no se mueve mientras lo miras con el control
    var ss = box.querySelectorAll('.spot-s'), ds = box.querySelectorAll('.spot-dot'); if (!ss.length) return;
    SPOT.i = to != null ? +to : (SPOT.i + 1) % ss.length;
    for (var k = 0; k < ss.length; k++) { ss[k].classList.toggle('on', k === SPOT.i); if (ds[k]) ds[k].classList.toggle('on', k === SPOT.i); }
    [].forEach.call(ss[SPOT.i].querySelectorAll('img[data-ls]'), function (im) { im.src = im.getAttribute('data-ls'); im.removeAttribute('data-ls'); });
    // Si el foco estaba en un botón del destacado anterior, pasa al mismo botón del que ahora se ve (si no, se "perdía")
    var ae = document.activeElement, old = ae && ae.closest && ae.closest('.spot-s');
    if (old && !old.classList.contains('on')) {
      var cls = ae.classList.contains('sb-play') ? '.sb-play' : ae.classList.contains('sb-ic') ? '.sb-ic' : '.f';
      var nf = ss[SPOT.i].querySelector(cls) || ss[SPOT.i].querySelector('.f');
      if (nf) { nf.focus({ preventScroll: true }); if (ae.classList.contains('kf')) { ae.classList.remove('kf'); nf.classList.add('kf'); } }
    }
  }
  MV.spotGo = spotNext;
  // Deslizar con el dedo a los lados para cambiar de destacado
  (function () {
    var x0 = 0, y0 = 0, t0 = 0;
    document.addEventListener('touchstart', function (e) { var b = e.target.closest && e.target.closest('#spot'); if (!b) { t0 = 0; return; } var t = e.touches[0]; x0 = t.clientX; y0 = t.clientY; t0 = Date.now(); }, { passive: true });
    document.addEventListener('touchend', function (e) {
      if (!t0) return; var t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0; t0 = 0;
      if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
      var n = (SPOT.picks || []).length; if (!n) return;
      spotNext((SPOT.i + (dx < 0 ? 1 : -1) + n) % n);
      clearInterval(SPOT.t); SPOT.t = setInterval(spotNext, 9000);   // vuelve a contar desde que deslizaste
    }, { passive: true });
  })();
  // ---------- Top 10 de hoy: tarjetas horizontales con el número grande (solo lo que está en tus listas) ----------
  function top10Row(k, title) {
    if (MV.isKids()) return '';
    loadDiscover(false);
    var arr = (DISC.rows[k] || []).filter(function (t) { return t.have && S.byKey[t.have]; }).slice(0, 10);
    if (arr.length < 3) return '';
    return '<section class="row"><h3>' + esc(title) + '</h3><div class="strip t10s">' + arr.map(function (t, i) {
      var bg = t.backdrop || t.poster;
      return '<button class="t10 f" data-act="open" data-key="' + esc(t.have) + '" data-fid="t10-' + k + i + '" aria-label="' + (i + 1) + '. ' + esc(t.name) + '">' +
        '<img src="' + esc(bg) + '" alt="" loading="lazy" decoding="async" onerror="this.remove()"><span class="t10b">TOP 10</span>' +
        '<span class="t10n">' + (i + 1) + '</span><span class="t10t"><b>' + esc(t.name) + '</b><small>' + esc(t.year || '') + '</small></span></button>';
    }).join('') + '</div></section>';
  }
  function vidrioHome(html, live, movies, series, anime, kd, favs, saved, cont) {
    var PC = function (k, n) { return S.partial && S.partial[k] != null ? Math.max(n, S.partial[k]) : n; };
    var p = MV.profile(), ck = clockParts();
    var hist = MV.pdata().history || [], lastLive = null;
    for (var hi = 0; hi < hist.length && !lastLive; hi++) {
      if (hist[hi].type !== 'live') continue;
      var cand = S.byKey[hist[hi].key]; if (cand && live.indexOf(cand) >= 0) lastLive = cand;
    }
    var hp = MV.load('heroPick', null), picked = hp && S.byKey[hp.k];
    if (picked && live.indexOf(picked) < 0) picked = null;
    // El último canal que dejaste aquí, o el último que viste en pantalla completa si fue después
    var lastTs = 0; for (var hj = 0; hj < hist.length; hj++) if (hist[hj].type === 'live' && S.byKey[hist[hj].key] === lastLive) { lastTs = hist[hj].ts || 0; break; }
    var heroIt = (picked && (!lastLive || hp.ts >= lastTs) ? picked : null) || lastLive || picked || favs.find(function (f) { return f.type === 'live' && live.indexOf(f) >= 0; }) ||
      live.find(function (c) { return c.country === 'co'; }) || live[0] || null;
    // Si lo último que viste fue un canal de Twitch o Kick, ese va en el recuadro
    var sl = MV.load('streamLast', null), tvTs = Math.max(lastLive ? lastTs : 0, picked && hp ? hp.ts : 0);
    if (sl && sl.ch && sl.ts > tvTs) heroIt = { stream: true, tab: sl.tab, ch: sl.ch, key: 'st:' + sl.tab + ':' + sl.ch, name: sl.ch, type: 'stream' };
    // Si lo último que usaste fue YouTube (o YouTube Music), ese video va en el recuadro
    var yl = MV.isKids() ? null : MV.load('ytLast', null), ylv = yl && yl.list && yl.list[yl.idx || 0];
    if (ylv && yl.ts > Math.max(tvTs, sl && sl.ts || 0, (hist[0] && hist[0].ts) || 0, +MV.load('lastPlayTs', 0) || 0)) heroIt = { yt: true, v: ylv, t: yl.t || 0, key: 'yt:' + ylv.id, name: ylv.title, type: 'yt' };
    MV._heroIt = heroIt;
    // Celular: el destacado a pantalla completa arriba, con el saludo encima, y enseguida «Seguir viendo»
    var tel = MV.tel();
    var out = tel ? '<div class="thead"><h1>' + greet() + (p ? ', ' + esc(p.name) : '') + '</h1></div>' + spotlight(movies, series) + hdrNow() + html + (cont.length ? row('Seguir viendo', cont.map(function (c) { return MV.resolve(c); }), 'poster') : '') :
      '<div class="vhead"><div class="t"><span class="kick">' + esc(cap(new Date().toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' }))) + '</span>' +
      '<h1>' + greet() + (p ? ', ' + esc(p.name) : '') + '</h1>' +
      '<span class="sub">' + [PC('live', live.length) ? PC('live', live.length).toLocaleString('es-CO') + ' canales en vivo' : '', PC('movies', movies.length) ? PC('movies', movies.length).toLocaleString('es-CO') + ' películas' : '', PC('series', series.length) ? PC('series', series.length).toLocaleString('es-CO') + ' series' : ''].filter(Boolean).join(' · ') + '</span></div>' +
      hdrNow() + '</div>';
    if (!tel) out += html + spotlight(movies, series);   // celebración, cargando y "continúa desde otro dispositivo"
    if (!tel) out += '<div class="vmodes">' + HMODES.map(function (m) {
      return '<button class="vmode f" data-act="homeMode" data-arg="' + m[0] + '"><span class="ic">' + m[1] + '</span><span class="tx"><b>' + m[2] + '</b><small>' + m[3] + '</small></span></button>';
    }).join('') + '</div>';
    // (Sin el canal que se reproducía solo ni los recuadros: el Inicio queda con el destacado y las filas)
    var hw = hwGet();
    if (false) {
    out += '<div class="vmain">';
    if (heroIt && heroIt.yt) {
      var yv = heroIt.v, ym = Math.floor(heroIt.t / 60), ys = heroIt.t % 60;
      out += '<section class="vlive" aria-label="Último video de YouTube"><button class="scr livebg f" data-act="ytResume" data-autofocus aria-label="Seguir viendo ' + esc(yv.title || '') + '" style="background:#000">' +
        (yv.thumb ? '<img src="' + esc(yv.thumb) + '" alt="" style="width:100%;height:100%;object-fit:cover">' : '') + '</button>' +
        '<div class="vinfo"><span class="vbadge yt">YOUTUBE</span><div class="t"><b>' + esc(yv.title || '') + '</b><span>' + esc([yv.channel || '', heroIt.t > 5 ? 'Ibas en ' + ym + ':' + (ys < 10 ? '0' : '') + ys : ''].filter(Boolean).join(' · ')) + '</span></div>' +
        '<button class="vsound f" data-act="ytResume" aria-label="Seguir viendo">' + IC.play + '</button></div>' +
        '<div class="thumbs"><button class="vth all f" data-act="nav" data-arg="youtube" aria-label="Abrir YouTube">' + IC.grid + '<span>YouTube</span></button><button class="vth all f" data-act="nav" data-arg="live" aria-label="Ver canales en vivo">' + IC.grid + '<span>Canales</span></button></div></section>';
    } else if (heroIt && heroIt.stream) {
      var sname = heroIt.tab === 'kick' ? 'Kick' : 'Twitch';
      var othersS = coFirst(live).slice(0, 4); othersS.forEach(reg);
      out += '<section class="vlive" aria-label="Último canal de ' + sname + '"><div class="scr stream ' + heroIt.tab + '">' +
        '<span class="mono">' + esc(heroIt.ch) + '</span>' +
        '<button class="scrbtn f" data-act="streamGo" data-arg="' + esc(heroIt.tab + ':' + heroIt.ch) + '" data-autofocus aria-label="Ver ' + esc(heroIt.ch) + ' de ' + sname + ' en pantalla completa"></button></div>' +
        '<div class="vinfo"><span class="vbadge ' + heroIt.tab + '">' + sname.toUpperCase() + '</span><div class="t"><b>' + esc(heroIt.ch) + '</b><span>Último canal que viste en ' + sname + '</span></div>' +
        '<button class="vsound f" data-act="heroSound" aria-pressed="' + !PV.mute + '">' + soundInner() + '</button></div>' +
        '<div class="thumbs">' + othersS.map(function (c) {
          var im = MV.poster(c), lg = im && MV.logoUrl ? MV.logoUrl(im) : im;
          return '<button class="vth f" data-act="heroPick" data-key="' + esc(c.key) + '" style="--h:' + MV.hue(c.name) + '" aria-label="Ver ' + esc(c.name) + ' aquí">' + (im ? '<img loading="lazy" src="' + esc(lg) + '" alt="">' : '') + '<span>' + esc(MV.cleanTitle(c.name) || c.name) + '</span></button>';
        }).join('') + '<button class="vth all f" data-act="openStreams" data-arg="' + heroIt.tab + '" aria-label="Más canales de ' + sname + '">' + IC.grid + '<span>' + sname + '</span></button></div></section>';
    } else if (heroIt) {
      reg(heroIt);
      var nn = MV.nowNext(heroIt) || {}, img = MV.poster(heroIt), logo = img && MV.logoUrl ? MV.logoUrl(img) : img;
      var others = coFirst(live).filter(function (c) { return c !== heroIt; }).slice(0, 4);
      others.forEach(reg);
      out += '<section class="vlive" aria-label="En vivo ahora"><button class="scr livebg f" style="--h:' + MV.hue(heroIt.name) + '" data-act="play" data-key="' + esc(heroIt.key) + '" data-autofocus aria-label="Ver ' + esc(MV.cleanTitle(heroIt.name) || heroIt.name) + ' en pantalla completa">' +
        (img ? '<img src="' + esc(logo) + '"' + (logo !== img ? ' data-o="' + esc(img) + '" onerror="if(this.dataset.o){this.src=this.dataset.o;this.removeAttribute(\'data-o\')}"' : '') + ' alt="">' : '<span class="mono">' + esc(MV.mono(heroIt.name)) + '</span>') +
        (A && A.previewShow ? '' : '<video muted playsinline preload="none"></video>') + '</button>' +
        '<div class="vinfo"><span class="vbadge"><i></i>EN VIVO</span><div class="t"><b>' + esc(MV.cleanTitle(heroIt.name) || heroIt.name) + '</b><span>' + esc([heroIt.group, nn.now ? nn.now.t : ''].filter(Boolean).join(' · ')) + '</span></div>' +
        '<button class="vsound f" data-act="heroSound" aria-pressed="' + !PV.mute + '">' + soundInner() + '</button></div>' +
        '<div class="thumbs">' + others.map(function (c) {
          var im = MV.poster(c), lg = im && MV.logoUrl ? MV.logoUrl(im) : im;
          return '<button class="vth f" data-act="heroPick" data-key="' + esc(c.key) + '" style="--h:' + MV.hue(c.name) + '" aria-label="Ver ' + esc(c.name) + ' aquí">' + (im ? '<img loading="lazy" src="' + esc(lg) + '" alt="">' : '') + '<span>' + esc(MV.cleanTitle(c.name) || c.name) + '</span></button>';
        }).join('') + '<button class="vth all f" data-act="nav" data-arg="live" aria-label="Ver todos los canales">' + IC.grid + '<span>Todos</span></button></div></section>';
    }
    var c0 = cont.find(function (c) { return c.dur > 0; }), it0 = c0 && MV.resolve(c0);
    // fotos al lado de deportes y la hora (estos dos más pequeños, uno encima del otro)
    hw = hwGet();
    var phT = hw.side.fotos && MV.photoTile && !MV.isKids() ? MV.photoTile() : '';
    var spT = hw.side.deportes && MV.sportsMini ? MV.sportsMini() : '', ckT = hw.side.hora ? clockTile() : '';
    out += '<div class="vside">' + (phT || spT || ckT ? '<div class="vtiles' + (phT ? ' wph' : '') + '">' + phT + (phT ? '<div class="vstack">' : '') + spT + ckT + (phT ? '</div>' : '') + '</div>' : '');
    if (!hw.side.continuar) {}
    else if (it0) {
      reg(it0);
      var pct = Math.max(0, Math.min(1, c0.pos / c0.dur)), left = Math.max(0, Math.round((c0.dur - c0.pos) / 60));
      // Portada del contenido: de fondo (difuminada) y en miniatura junto al título
      var cov = (MV.poster && MV.poster(it0)) || it0.poster || it0.logo || '', bk = it0.backdrop || (it0._meta && it0._meta.backdrop) || cov;
      out += '<section class="vcont' + (cov ? ' wcov' : '') + '" aria-label="Continuar viendo">' + (bk ? '<div class="cbg" style="background-image:url(&quot;' + esc(bk) + '&quot;)"></div>' : '') +
        '<div class="hd">' + (cov ? '<img class="cpo" src="' + esc(cov) + '" alt="" loading="lazy" onerror="this.remove()">' : '') + '<div><b>Continuar viendo</b><span>' + esc(it0.name || c0.name || '') + '</span></div>' +
        '<button class="vrb f" data-act="open" data-key="' + esc(it0.key) + '" aria-label="Abrir la ficha">' + IC.info + '</button></div>' +
        '<div class="bd"><button class="vrb f" data-act="nav" data-arg="history" aria-label="Historial">' + IC.history + '</button>' + ring(pct) +
        '<button class="vrb solid f" data-act="resume" data-key="' + esc(it0.key) + '" aria-label="Seguir viendo">' + IC.play + '</button></div>' +
        '<span class="left">' + (left ? 'Faltan ' + MV.fmtDur(c0.dur - c0.pos) : 'Casi terminas') + '</span></section>';
    } else {
      out += '<section class="vcont empty" aria-label="Continuar viendo"><b>Continuar viendo</b><span>Lo que empieces a ver aparece aquí para seguir donde lo dejaste.</span>' +
        '<button class="vall f" data-act="nav" data-arg="movies">' + IC.movie + 'Elegir una película</button></section>';
    }
    out += homeWidgets() + '</div></div>';
    }
    // Filas del Inicio en el orden y con las que elegiste en «Personalizar el Inicio»
    var ROWS = {
      suggest: function () {
        var o = '<div class="vchips chips" role="tablist" aria-label="Categorías">' + HCHIPS.map(function (c) {
          return '<button class="chip f' + (homeChip === c[0] ? ' on' : '') + '" role="tab" aria-selected="' + (homeChip === c[0]) + '" data-act="homeChip" data-arg="' + c[0] + '" data-fid="hc-' + c[0] + '">' + c[1] + '</button>';
        }).join('') + '<button class="chip f" data-act="nav" data-arg="utils">' + IC.grid + 'Todas las secciones</button></div>';
        var ci = chipItems(homeChip, movies, series, anime, kd);
        var cname = HCHIPS.find(function (c) { return c[0] === homeChip; });
        return o + (ci.length ? row(homeChip === 'all' ? 'Sugerido para ti' : cname[1], ci.slice(0, 30), 'poster', '', homeChip === 'all' ? '' : homeChip) :
          '<p class="muted" style="margin:4px 4px 22px">Todavía no hay ' + esc(cname[1].toLowerCase()) + ' en tus listas.</p>');
      },
      live: function () { return row('En vivo', coFirst(live).slice(0, 30), 'ch', live.length + ' canales', 'live'); },
      cont: function () { return tel ? '' : row('Continuar viendo', cont.map(function (c) { return MV.resolve(c); }), 'wide'); },
      reading: function () {
        var rd = recentBooks()
          .filter(function (b) { return bookPctOf(b) < 99 && !isRead(b); }).slice(0, 20);
        return rd.length && !MV.isKids() ? '<section class="row"><h3>Seguir leyendo <small>' + rd.length + '</small></h3><div class="strip">' + rd.map(function (b) { return bookCard(b).replace('data-act="bookInfo"', 'data-act="openBook"'); }).join('') +
          '<button class="btn ghost sm f" style="align-self:center;flex:0 0 auto" data-act="nav" data-arg="books">Toda la biblioteca</button></div></section>' : '';
      },
      favs: function () { return row('Favoritos', favs.slice(0, 30)); },
      mylist: function () { return saved.length ? row('Mi lista', saved.slice(0, 30)) : ''; },
      trend: function () { var th = (DISC.rows.trend || []).filter(function (t) { return t.have; }); return th.length ? row('Tendencia esta semana', th.slice(0, 20), 'poster', 'Lo más visto en el mundo que ya tienes', 'discover') : ''; },
      platforms: function () { return platRow(platformCounts()); },
      books: function () {
        var bks = visibleBooks();
        return bks.length ? '<section class="row"><h3>Mangas y libros <small>' + bks.length + ' para leer</small></h3><div class="strip">' + bks.slice(0, 24).map(bookCard).join('') +
          '<button class="btn ghost sm f" style="align-self:center;flex:0 0 auto" data-act="nav" data-arg="books">Ver todo</button></div></section>' : '';
      }
    };
    var t10done = false;
    hw.rows.forEach(function (r) {
      if (r.on && ROWS[r.id]) out += ROWS[r.id]();
      // Top 10 de hoy (TMDB) con lo que ya tienes, justo después de la primera fila
      if (!t10done) { t10done = true; out += top10Row('daym', 'Top 10 películas de hoy') + top10Row('dayt', 'Top 10 series de hoy'); }
    });
    return out;
  }

  // ---------- Widgets del Inicio: navegador, lectura, música y radio, soporte ----------
  // Widgets compactos (en la columna de la derecha, junto a deportes, hora y continuar viendo)
  function wgTile(id, icon, title, sub, act, arg, extra) {
    return '<button class="wgc f"' + (id ? ' id="' + id + '"' : '') + ' data-act="' + act + '"' + (arg ? ' data-arg="' + esc(arg) + '"' : '') + (extra || '') + '>' +
      '<span class="wgi">' + icon + '</span><span class="tx"><b>' + title + '</b><small>' + esc(sub) + '</small></span></button>';
  }
  function musicWidget() {
    var c = AU.current();
    return c ? wgTile('wgMusic', c.kind === 'radio' ? IC.radio : IC.music, AU.playing && AU.playing() ? 'Sonando' : 'En pausa', c.title, 'npOpen')
      : wgTile('wgMusic', IC.music, 'Música y radio', 'Tu música y emisoras', 'nav', 'music');
  }
  // Reproductor de música en el encabezado del Inicio (en TV y PC); en el celular sigue el flotante de abajo
  function hdrNow() {
    var c = AU.current();
    if (!c) return '<div id="hdrNow" hidden></div>';
    var playing = AU.playing && AU.playing(), many = AU.list && AU.list().length > 1;
    return '<div id="hdrNow" class="hdrnow">' +
      '<button class="hn-open f" data-act="npOpen" aria-label="Abrir el reproductor: ' + esc(c.title) + '"><span class="art" style="--h:' + MV.hue(c.title || '') + '">' + (c.art ? '<img src="' + esc(c.art) + '" alt="" onerror="this.remove()">' : (c.kind === 'radio' ? IC.radio : IC.music)) + '</span>' +
        '<span class="t"><b>' + esc(c.title) + '</b><small>' + esc(AU.status || c.sub || '') + '</small></span></button>' +
      (many ? '<button class="hn-b f" data-act="auPrev" aria-label="Anterior">' + IC.prev + '</button>' : '') +
      '<button class="hn-b play f" data-act="auToggle" aria-label="' + (playing ? 'Pausa' : 'Reproducir') + '">' + (playing ? IC.pause : IC.play) + '</button>' +
      (many ? '<button class="hn-b f" data-act="auNext" aria-label="Siguiente">' + IC.next + '</button>' : '') +
      '<button class="hn-b f" data-act="auStop" aria-label="Detener">' + IC.close + '</button></div>';
  }
  function repaint(id, html) {
    var b = document.getElementById(id); if (!b) return;
    var a = document.activeElement, act = a && b.contains(a) ? a.getAttribute('data-act') : (a === b ? b.getAttribute('data-act') : '');
    b.outerHTML = html;
    var nb = document.getElementById(id);
    if (act && nb) { var n = nb.getAttribute('data-act') === act ? nb : nb.querySelector('[data-act="' + act + '"]'); if (n) n.focus({ preventScroll: true }); }
    headMode();
  }
  MV.wgMusicPaint = function () { repaint('wgMusic', musicWidget()); repaint('hdrNow', hdrNow()); };
  // En pantallas anchas, si el Inicio tiene el reproductor arriba, se esconde el flotante de abajo
  function headMode() { var h = document.getElementById('hdrNow'); document.body.classList.toggle('np-inhead', !!(h && !h.hidden && window.innerWidth > 760)); }
  window.addEventListener('resize', headMode);
  MV.headMode = headMode;
  // ---------- Personalizar el Inicio: widgets (mostrar, orden, tamaño, nuevos) y filas ----------
  var HWI = {
    edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/></svg>',
    cal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
    quote: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 7h4v4c0 3-2 5-4 6M15 7h4v4c0 3-2 5-4 6"/></svg>',
    timer: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/></svg>',
    bag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 8h14l-1 12H6z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>',
    photo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-8 8"/></svg>',
    run: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="14" cy="4" r="2"/><path d="M6 21l3-6 3 2 1 4M8 11l3-4 4 2 2 3h3M11 7l-1 6"/></svg>'
  };
  // Widgets que se pueden agregar
  var HW_ALL = {
    browser: ['Navegador', 'Google, YouTube y más'], books: ['Lectura', 'Lo que estás leyendo'], music: ['Música y radio', 'Lo que suena'], support: ['Soporte', 'Actualizar y optimizar'],
    calendar: ['Calendario', 'El mes y la fecha de hoy'], quote: ['Frase del día', 'Un refrán distinto cada día'], countdown: ['Cuenta regresiva', 'Días para una fecha especial'],
    games: ['Juegos', 'Consolas y juegos'], tienda: ['GameStore', 'Los juegos de MiVibra'], libreria: ['MiVibra eBook Store', 'Libros gratis'], podcast: ['MiVibra Podcast', 'Graba con tu avatar'], 
    photos: ['Fotos', 'Tus álbumes'], radio: ['Radio', 'Emisoras'], youtube: ['YouTube', 'Videos y tendencias']
  };
  var HW_ROWS = { suggest: 'Sugerido para ti', live: 'En vivo', cont: 'Continuar viendo', reading: 'Seguir leyendo', favs: 'Favoritos', mylist: 'Mi lista', trend: 'Tendencia esta semana', platforms: 'Plataformas', books: 'Mangas y libros' };
  var HW_SIDE = { fotos: 'Marco de fotos', deportes: 'Deportes', hora: 'Hora y clima', continuar: 'Continuar viendo (recuadro)' };
  function hwDefault() {
    var y = new Date().getFullYear(), xm = new Date(y, 11, 24) < new Date() ? y + 1 : y;
    return { side: { fotos: true, deportes: true, hora: true, continuar: true }, tiles: ['browser', 'books', 'music', 'support'].map(function (id) { return { id: id, size: 's' }; }),
      rows: Object.keys(HW_ROWS).map(function (id) { return { id: id, on: true }; }), countdown: { t: 'Navidad', d: xm + '-12-24' } };
  }
  function hwGet() {
    var h = MV.load('homeW', null), d = hwDefault(); if (!h) return d;
    h.side = Object.assign({}, d.side, h.side || {}); h.tiles = (h.tiles || d.tiles).filter(function (t) { return HW_ALL[t.id]; }); h.countdown = h.countdown || d.countdown;
    var have = {}; h.rows = (h.rows || []).filter(function (r) { if (!HW_ROWS[r.id] || have[r.id]) return false; have[r.id] = 1; return true; });
    d.rows.forEach(function (r) { if (!have[r.id]) h.rows.push(r); });   // filas nuevas de futuras versiones
    return h;
  }
  function hwSave(h) { MV.save('homeW', h); }
  var QUOTES = ['Al que madruga, Dios lo ayuda.', 'Poco a poco se va lejos.', 'No hay mal que por bien no venga.', 'El que persevera alcanza.', 'Más vale tarde que nunca.', 'Camarón que se duerme se lo lleva la corriente.',
    'A mal tiempo, buena cara.', 'Querer es poder.', 'El saber no ocupa lugar.', 'De tal palo, tal astilla.', 'Haz bien y no mires a quién.', 'La unión hace la fuerza.', 'Más vale prevenir que lamentar.',
    'Paso a paso se llega lejos.', 'Dime con quién andas y te diré quién eres.', 'Agua que no has de beber, déjala correr.', 'El tiempo es oro.', 'Gota a gota se llena el vaso.', 'En la variedad está el gusto.',
    'Hoy por ti, mañana por mí.', 'No dejes para mañana lo que puedas hacer hoy.', 'Cada día trae su afán.', 'Donde hay alegría, hay vida.', 'Las cosas claras y el chocolate espeso.', 'El que no arriesga no gana.',
    'Cría fama y échate a dormir.', 'Lo bueno se hace esperar.', 'Con paciencia se gana el cielo.', 'Hablando se entiende la gente.', 'Una sonrisa abre muchas puertas.'];
  function hwTile(t) {
    var sz = t.size || 's', cls = 'wgc f wg-' + sz, d = new Date(), title, sub, icon, act = 'hwOpen', arg = t.id, big = '';
    if (t.id === 'calendar') {
      icon = HWI.cal; title = cap(d.toLocaleDateString('es-CO', { weekday: 'long' })); sub = d.toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' });
      if (sz !== 's') {
        var f = new Date(d.getFullYear(), d.getMonth(), 1), off = (f.getDay() + 6) % 7, n = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(), cells = '';
        ['L', 'M', 'M', 'J', 'V', 'S', 'D'].forEach(function (x) { cells += '<i class="h">' + x + '</i>'; });
        for (var k = 0; k < off; k++) cells += '<i></i>';
        for (var q = 1; q <= n; q++) cells += '<i' + (q === d.getDate() ? ' class="on"' : '') + '>' + q + '</i>';
        big = '<span class="wgcal">' + cells + '</span>';
      }
      act = 'hwNoop';
    } else if (t.id === 'quote') {
      var day = Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 864e5); icon = HWI.quote; title = 'Frase del día'; sub = QUOTES[day % QUOTES.length]; act = 'hwNoop';
    } else if (t.id === 'countdown') {
      var c = hwGet().countdown, to = new Date(c.d + 'T00:00:00'), left = Math.ceil((to - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
      icon = HWI.timer; title = left > 0 ? (left === 1 ? 'Falta 1 día' : 'Faltan ' + left + ' días') : left === 0 ? '¡Es hoy!' : 'Ya pasó'; sub = 'para ' + (c.t || 'la fecha'); act = 'homeEdit';
    } else {
      var m = { games: [IC.games, 'consoleOpen', ''], tienda: [HWI.bag, 'hwOpen', 'tienda'], libreria: [IC.book, 'hwOpen', 'libreria'], movimiento: [HWI.run, 'hwOpen', 'movimiento'], photos: [HWI.photo, 'hwOpen', 'photos'], radio: [IC.radio, 'nav', 'radio'], youtube: [IC.yt, 'nav', 'youtube'] }[t.id] || [IC.grid, 'hwNoop', ''];
      icon = m[0]; act = m[1]; arg = m[2]; title = HW_ALL[t.id][0]; sub = HW_ALL[t.id][1];
    }
    return '<button class="' + cls + (big ? ' wg-big' : '') + '" data-act="' + act + '"' + (arg ? ' data-arg="' + esc(arg) + '"' : '') + '><span class="wgi">' + icon + '</span><span class="tx"><b>' + esc(title) + '</b><small>' + esc(sub) + '</small></span>' + big + '</button>';
  }
  function hwEditor() {
    var h = hwGet(), tog = function (on, act, arg) { return '<button class="toggle f' + (on ? ' on' : '') + '" data-act="' + act + '" data-arg="' + arg + '" aria-label="Mostrar u ocultar"></button>'; };
    var mv = function (kind, i, n) { return '<button class="hwb f" data-act="hwMove" data-arg="' + kind + ':' + i + ':-1"' + (i ? '' : ' disabled') + ' aria-label="Subir">▲</button><button class="hwb f" data-act="hwMove" data-arg="' + kind + ':' + i + ':1"' + (i < n - 1 ? '' : ' disabled') + ' aria-label="Bajar">▼</button>'; };
    var avail = Object.keys(HW_ALL).filter(function (id) { return !h.tiles.some(function (t) { return t.id === id; }); });
    return '<h2>Personalizar el Inicio</h2><p class="muted">Elige qué ver, en qué orden y de qué tamaño. Se guarda en este equipo.</p>' +
      '<h4 class="hwh">Widgets</h4>' + h.tiles.map(function (t, i) {
        return '<div class="hwrow"><b>' + esc(HW_ALL[t.id][0]) + '</b><span class="chips hwsz">' + [['s', 'Pequeño'], ['m', 'Mediano'], ['l', 'Grande']].map(function (z) { return '<button class="chip f' + ((t.size || 's') === z[0] ? ' on' : '') + '" data-act="hwSize" data-arg="' + i + ':' + z[0] + '">' + z[1] + '</button>'; }).join('') + '</span>' +
          mv('tiles', i, h.tiles.length) + '<button class="hwb f" data-act="hwDel" data-arg="' + i + '" aria-label="Quitar">✕</button></div>';
      }).join('') +
      (avail.length ? '<h4 class="hwh">Agregar widget</h4><div class="chips">' + avail.map(function (id) { return '<button class="chip f" data-act="hwAdd" data-arg="' + id + '">+ ' + esc(HW_ALL[id][0]) + '</button>'; }).join('') + '</div>' : '') +
      (h.tiles.some(function (t) { return t.id === 'countdown'; }) ? '<h4 class="hwh">Cuenta regresiva</h4><div class="hwrow"><input class="in f" id="hwCdT" value="' + esc(h.countdown.t) + '" placeholder="Ej: Navidad, mi cumpleaños"><input class="in f" id="hwCdD" type="date" value="' + esc(h.countdown.d) + '"><button class="btn sm f" data-act="hwCd">Guardar</button></div>' : '') +
      '<h4 class="hwh">Recuadros de arriba</h4>' + Object.keys(HW_SIDE).map(function (k) { return '<div class="hwrow"><b>' + HW_SIDE[k] + '</b>' + tog(h.side[k], 'hwSide', k) + '</div>'; }).join('') +
      '<h4 class="hwh">Filas</h4>' + h.rows.map(function (r, i) { return '<div class="hwrow"><b>' + esc(HW_ROWS[r.id]) + '</b>' + mv('rows', i, h.rows.length) + tog(r.on, 'hwRow', i) + '</div>'; }).join('') +
      '<div class="btns" style="margin-top:16px"><button class="btn f" data-act="hwDone">Listo</button><button class="btn ghost f" data-act="hwReset">Como venía</button></div>';
  }
  function hwRedraw(focus) {
    var d = document.querySelector('#modal .dialog') || document.querySelector('.dialog'); if (!d) return;
    var y = d.scrollTop; d.innerHTML = hwEditor(); d.scrollTop = y;
    var el = focus && d.querySelector('[data-act="' + focus[0] + '"][data-arg="' + focus[1] + '"]'); if (el && !el.disabled) el.focus({ preventScroll: true }); else { var f = d.querySelector('.f'); if (f) f.focus({ preventScroll: true }); }
  }
  function hwChange(fn, focus) { var h = hwGet(); fn(h); hwSave(h); hwRedraw(focus); }
  var HW_ACT = ({
    homeEdit: function () { MV.modal(hwEditor(), { onOpen: function (d) { d.style.maxWidth = '780px'; d.style.width = 'min(780px, 94vw)'; }, onClose: function () { if (view.name === 'home') MV.rerender(); } }); },
    hwDone: function () { MV.closeModal(); },
    hwNoop: function () {},
    hwOpen: function (v) { if (VIEWS[v] || (MV.VIEWS && MV.VIEWS[v])) MV.go(v); },
    hwSize: function (a) { var p = a.split(':'); hwChange(function (h) { h.tiles[+p[0]].size = p[1]; }, ['hwSize', a]); },
    hwDel: function (i) { hwChange(function (h) { h.tiles.splice(+i, 1); }); },
    hwAdd: function (id) { hwChange(function (h) { h.tiles.push({ id: id, size: id === 'calendar' || id === 'quote' ? 'm' : 's' }); }); },
    hwMove: function (a) { var p = a.split(':'), k = p[0], i = +p[1], d = +p[2]; hwChange(function (h) { var L = h[k], j = i + d; if (j < 0 || j >= L.length) return; var t = L[i]; L[i] = L[j]; L[j] = t; }, ['hwMove', k + ':' + (i + d) + ':' + d]); },
    hwSide: function (k) { hwChange(function (h) { h.side[k] = !h.side[k]; }, ['hwSide', k]); },
    hwRow: function (i) { hwChange(function (h) { h.rows[+i].on = !h.rows[+i].on; }, ['hwRow', i]); },
    hwCd: function () { var t = document.getElementById('hwCdT'), d = document.getElementById('hwCdD'); hwChange(function (h) { h.countdown = { t: (t && t.value.trim()) || 'la fecha', d: (d && d.value) || h.countdown.d }; }); MV.toast('Cuenta regresiva guardada', 2000); },
    hwReset: function () { MV.save('homeW', null); hwRedraw(); MV.toast('El Inicio quedó como venía', 2000); }
  });
  (function () {
    var st = document.createElement('style');
    st.textContent = '.wgc.wg-m{grid-column:span 2}.wgc.wg-l{grid-column:1/-1;height:auto;min-height:86px;padding:12px 14px}.wgc.wg-l b{font-size:17px}.wgc.wg-m small,.wgc.wg-l small{white-space:normal}' +
      '.wgc.wg-big{flex-wrap:wrap;height:auto;padding:12px}.wgcal{display:grid;grid-template-columns:repeat(7,1fr);gap:2px;width:100%;margin-top:8px;font-size:12px;text-align:center}.wgcal i{font-style:normal;padding:3px 0;border-radius:8px;opacity:.85}.wgcal i.h{opacity:.55;font-weight:700}.wgcal i.on{background:var(--accent);color:var(--on-accent,#000);opacity:1;font-weight:800}' +
      '.wg-edit{opacity:.8}.hwh{margin:16px 0 6px;font-size:13px;letter-spacing:.12em;text-transform:uppercase;color:var(--accent-text,var(--accent))}' +
      '.hwrow{display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:14px;background:var(--glass);border:1px solid var(--line);margin-bottom:6px;flex-wrap:wrap}.hwrow>b{flex:1;min-width:120px;font-size:15px}.hwrow .in{flex:1;min-width:140px}' +
      '.hwsz{margin:0}.hwsz .chip{padding:4px 10px;font-size:12px}.hwb{width:38px;height:38px;border-radius:50%;border:1px solid var(--line);background:var(--glass);color:var(--text)}.hwb[disabled]{opacity:.3}';
    document.head.appendChild(st);
  })();
  function homeWidgets() {
    if (MV.isKids()) return '';
    var rr = MV.readRecent ? MV.readRecent() : [], last = rr[0], lb = last && ((S.bookByKey && S.bookByKey[last.key]) || last);
    if (lb) MV.reg[lb.key] = lb;
    var upd = MV.pendingUpdate, diag = A && A.openDiag && !(MV.device && MV.device.webtv);
    var hw = hwGet();
    return '<div class="wgrid">' + hw.tiles.map(function (t) {
      var sz = ' wg-' + (t.size || 's'), x = function (h) { return h.replace('class="wgc f"', 'class="wgc f' + sz + '"'); };
      switch (t.id) {
        case 'browser': return x(wgTile('', IC.globe, 'Navegador', 'Google, YouTube y más', 'nav', 'browser'));
        case 'books': return x(wgTile('', IC.book, 'Lectura', lb ? 'Leyendo: ' + (lb.name || '') : 'Mangas, cómics y libros', 'nav', 'books'));
        case 'music': return x(musicWidget());
        case 'support': if (MV.autoActualiza) return x(wgTile('', IC.gear || IC.refresh, 'Ajustes', 'Listas, perfiles y +18', 'nav', 'settings'));
          return x(upd ? wgTile('', IC.download, 'Actualizar', 'Versión ' + upd.version + ' lista', 'showUpdate') :
          diag ? wgTile('', IC.refresh, 'Soporte', MV.device && MV.device.desktop ? 'Soporte MiVibra PC' : 'Optimizar el equipo', 'openDiag') : wgTile('', IC.download, 'Soporte', 'Buscar actualizaciones', 'showUpdate'));
        default: return hwTile(t);
      }
    }).join('') + '<button class="wgc f wg-s wg-edit" data-act="homeEdit"><span class="wgi">' + HWI.edit + '</span><span class="tx"><b>Personalizar</b><small>Widgets del Inicio</small></span></button></div>';
  }
  // Píldora que se desliza: la orilla de adelante sale primero y la de atrás la alcanza
  var pillLast = {};
  function e3o(x) { return 1 - Math.pow(1 - x, 3); }
  function e3io(x) { return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }
  function pillFx(key, box, on, vertical, tries) {
    if (!box || !on) { delete pillLast[key]; return; }
    // Si todavía no tiene medidas (la pantalla se está acomodando), se intenta en el siguiente cuadro
    if (!on.offsetWidth) { if ((tries || 0) < 20) requestAnimationFrame(function () { if (on.isConnected) pillFx(key, box, on, vertical, (tries || 0) + 1); }); return; }
    var pill = document.createElement('i'); pill.className = 'mvpill'; pill.setAttribute('aria-hidden', 'true');
    box.insertBefore(pill, box.firstChild);
    var to = vertical ? [on.offsetTop, on.offsetTop + on.offsetHeight] : [on.offsetLeft, on.offsetLeft + on.offsetWidth];
    var cross = vertical ? null : [on.offsetTop, on.offsetHeight];
    var put = function (a, b) {
      if (vertical) { pill.style.top = a + 'px'; pill.style.height = (b - a) + 'px'; }
      else { pill.style.left = a + 'px'; pill.style.width = (b - a) + 'px'; pill.style.top = cross[0] + 'px'; pill.style.height = cross[1] + 'px'; }
    };
    var from = pillLast[key]; pillLast[key] = to;
    if (!from || (from[0] === to[0] && from[1] === to[1]) || P.anim === false) { put(to[0], to[1]); return; }
    var fwd = to[0] > from[0], t0 = performance.now();
    put(from[0], from[1]);
    (function step(now) {
      if (!pill.isConnected) return;
      var el = now - t0, pl = e3o(Math.min(1, el / 360)), pt = e3io(Math.min(1, el / 550));
      // fwd: la orilla final (b) va adelante; atrás: la inicial (a)
      var a = from[0] + (to[0] - from[0]) * (fwd ? pt : pl), b = from[1] + (to[1] - from[1]) * (fwd ? pl : pt);
      put(a, b);
      if (el < 550) requestAnimationFrame(step);
    })(t0);
  }
  MV.pillFx = pillFx;
  /** Tarjetas de categorías del Inicio (4 columnas en TV, PC y tablet; 2 en celular). */
  function homeCats(list) {
    var n = function (x) { return x ? x.toLocaleString('es-CO') : ''; };
    return '<section class="hcats" aria-label="Categorías">' + list.map(function (c, i) {
      return '<button class="hcat ' + c[5] + ' f" data-act="nav" data-arg="' + c[0] + '" data-fid="hc-' + c[0] + '"' + (i === 0 ? ' data-autofocus' : '') + '>' +
        '<span class="ic">' + c[2] + '</span><span class="tx"><b>' + c[1] + '</b><small>' + (c[3] ? n(c[3]) + ' ' + c[4] : 'Ver') + '</small></span>' +
        '<svg class="ch" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>';
    }).join('') + '</section>';
  }
  VIEWS.home.after = function () {
    if (MV.isKids()) return;
    MV._heroIt = null;   // ya no hay canal reproduciéndose en el Inicio
  };
  /* Canal en vivo del recuadro grande del Inicio. En Android lo reproduce un reproductor nativo puesto encima
     (abre .ts y HLS como el reproductor principal); en PC y TV web, un <video>. Si no abre, queda el logo. */
  var PV = { on: false, key: '', sig: '', t: 0, fail: {}, mute: MV.load('heroMute', !(MV.device && MV.device.tv)) };
  MV.heroMuted = function () { return PV.mute; };
  function heroBox() { return document.querySelector('.vlive .scr'); }
  function pvVisible(box) {
    if (view.name !== 'home' || document.hidden || MV.modalOpen()) return false;
    var r = box.getBoundingClientRect();
    if (r.width < 20 || r.top < 0 || r.left < 0 || r.bottom > window.innerHeight || r.right > window.innerWidth) return false;
    // Si algo queda encima (menú abierto, avisos, tutorial…), el video se esconde para no taparlo
    var pts = [[.5, .5], [.03, .05], [.97, .05], [.03, .95], [.97, .95]];
    for (var i = 0; i < pts.length; i++) {
      var el = document.elementFromPoint(r.left + r.width * pts[i][0], r.top + r.height * pts[i][1]);
      if (!el || !box.contains(el)) return false;
    }
    return true;
  }
  function pvSync() {
    if (!PV.on) return;
    var box = heroBox();
    if (!box) { pvStop(); return; }
    var r = box.getBoundingClientRect(), v = pvVisible(box);
    var sig = [v, Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height), window.innerWidth].join();
    if (sig === PV.sig) return;
    PV.sig = sig;
    if (PV.mode === 'web') {
      if (!HL) return;
      HL.style.cssText = 'left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px;display:' + (v ? 'block' : 'none');
      return;
    }
    A.previewMove(r.left, r.top, r.width, r.height, window.innerWidth, v);
  }
  var pvRaf = 0;
  document.addEventListener('scroll', function () { if (PV.on && !pvRaf) pvRaf = requestAnimationFrame(function () { pvRaf = 0; pvSync(); }); }, true);
  window.addEventListener('resize', function () { PV.sig = ''; pvSync(); });
  function pvStop() {
    if (PV.on && PV.mode !== 'web' && A && A.previewHide) A.previewHide();
    if (HL) { HL.remove(); HL = null; }
    PV.on = false; PV.mode = ''; PV.key = ''; PV.sig = ''; clearInterval(PV.t);
  }
  MV.onPreview = function (st) {
    if (st === 'on') { var b = heroBox(); if (b) b.classList.add('playing'); }
    else if (st === 'fail') { PV.fail[PV.key] = Date.now(); PV.on = false; PV.key = ''; clearInterval(PV.t); }
    else if (st === 'stopped') { PV.on = false; PV.key = ''; PV.sig = ''; clearInterval(PV.t); }
  };
  // Twitch y Kick: su reproductor oficial (iframe) en una capa encima del recuadro; así no se recarga cada vez que se redibuja el Inicio
  var HL = null;
  function hlShow(it) {
    if (PV.on && PV.mode === 'native') pvStop();
    if (!HL) { HL = document.createElement('div'); HL.id = 'heroLayer'; HL.setAttribute('aria-hidden', 'true'); document.body.appendChild(HL); }
    var src = streamUrl(it.tab, it.ch).replace('muted=false', 'muted=' + PV.mute);
    if (HL.dataset.src !== src) { HL.innerHTML = '<iframe src="' + esc(src) + '" allow="autoplay; encrypted-media" tabindex="-1"></iframe>'; HL.dataset.src = src; }
    PV.on = true; PV.mode = 'web'; PV.key = it.key; PV.sig = '';
    clearInterval(PV.t); PV.t = setInterval(pvSync, MV.lite ? 400 : 150); pvSync();
  }
  function heroPreview() {
    var it = MV._heroIt, box = heroBox();
    if (!box || !it || document.hidden || MV.playing) return;   // dos videos a la vez traban el TV
    // Lo último fue YouTube: al abrir la app se carga en el recuadro, en pausa donde ibas (una sola vez; luego, con el botón)
    if (it.yt) { pvStop(); if (!MV._ytAutoDone && MV.ytPlayer && !MV.ytPlayer.isOpen()) { MV._ytAutoDone = true; MV.ytPlayer.resume(true); } return; }
    // Hay un video de YouTube minimizado: se ve en este recuadro en lugar del canal
    if (MV.ytPlayer && MV.ytPlayer.isMini()) { pvStop(); return; }
    // TV liviano: el canal de Inicio no se reproduce solo (un video detrás del menú gastaba memoria y frenaba el control)
    if (MV.lite && MV.device.tv && P.heroPrevOn !== true) return;
    if (it.stream) { hlShow(it); return; }
    if (PV.on && PV.mode === 'web') pvStop();
    if (it.type !== 'live' || !it.url || it.stk) return;
    if (A && A.previewShow) {
      if (PV.on && PV.key === it.key) { PV.sig = ''; pvSync(); return; }
      if (PV.fail[it.key] && Date.now() - PV.fail[it.key] < 10 * 60e3) return;
      var r = box.getBoundingClientRect();
      PV.on = true; PV.mode = 'native'; PV.key = it.key; PV.sig = '';
      A.previewShow(it.url, it.ua || '', it.ref || '', r.left, r.top, r.width, r.height, window.innerWidth, 14, PV.mute);
      clearInterval(PV.t); PV.t = setInterval(pvSync, MV.lite ? 400 : 150);
      setTimeout(pvSync, 50);
      return;
    }
    var v = box.querySelector('video'); if (!v) return;
    var done = false;
    v.muted = PV.mute;
    v.addEventListener('playing', function () { done = true; v.classList.add('on'); box.classList.add('playing'); });
    v.addEventListener('error', function () { v.remove(); });
    setTimeout(function () { if (!done && v.isConnected) { try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) {} v.remove(); } }, 15000);
    v.src = it.url;
    var pr = v.play(); if (pr && pr.catch) pr.catch(function () { if (!v.muted) { v.muted = true; v.play().catch(function () {}); } });
  }
  // Al salir de Inicio o abrir el reproductor se corta la vista previa (al volver a dibujar el Inicio sigue sonando el mismo canal)
  function stopHeroPreview(leaving) {
    var v = document.querySelector('.vlive .scr video'); if (v) { try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) {} }
    if (leaving !== false) pvStop();
  }
  MV.stopHeroPreview = stopHeroPreview;
  document.addEventListener('visibilitychange', function () { if (document.hidden) stopHeroPreview(); else if (view.name === 'home') setTimeout(heroPreview, 400); });
  function suggested() {
    var h0 = MV.pdata().history, hk = (h0[0] && h0[0].key) || '';
    return MV.memoCat('sug:' + MV.visSig() + ':' + h0.length + ':' + hk, suggested0);
  }
  function suggested0() {
    var hist = MV.pdata().history, seen = {}, groups = {};
    hist.forEach(function (h) { seen[h.key] = 1; if (h.group) groups[h.group] = (groups[h.group] || 0) + 1; });
    var top3 = Object.keys(groups).sort(function (a, b) { return groups[b] - groups[a]; }).slice(0, 3);
    var pool = MV.visible(S.items.filter(function (i) { return i.type !== 'live' && !seen[i.key]; }));
    var out = pool.filter(function (i) { return top3.indexOf(i.group) >= 0; }).slice(0, 14);
    var seed = new Date().getDate();
    for (var k = 0; out.length < 20 && k < pool.length; k++) {
      var it = pool[(k * 37 + seed * 11) % pool.length];
      if (out.indexOf(it) < 0) out.push(it);
      if (k > 200) break;
    }
    return out;
  }

  // ---------- En vivo ----------
  // País: por defecto Colombia (si tus listas tienen canales colombianos), igual que en Radio
  var liveCat = 'Todos', liveSec = 'all', liveCountry = 'auto';
  function liveSections(all) {
    var out = [{ id: 'all', name: 'Todos', count: all.length }];
    var fcount = MV.favs().filter(function (f) { return f.type === 'live'; }).length;
    if (fcount) out.push({ id: 'fav', name: 'Favoritos', count: fcount });
    var matched = {};
    D.TV_SECTIONS.forEach(function (sec) {
      var n = all.filter(function (i) { var ok = sec.test(i, (i.group || '') + ' ' + i.name); if (ok) matched[i.key] = 1; return ok; }).length;
      if (n) out.push({ id: sec.id, name: sec.name, count: n });
    });
    var pm = {}; all.forEach(function (i) { if (i.platform) { pm[i.platform] = (pm[i.platform] || 0) + 1; matched[i.key] = 1; } });
    D.PLATFORMS.forEach(function (p) { if (pm[p.id]) out.push({ id: 'pl:' + p.id, name: p.name, count: pm[p.id] }); });
    var other = all.filter(function (i) { return !matched[i.key]; }).length;
    if (other && other < all.length) out.push({ id: 'other', name: 'Otros', count: other });
    return out;
  }
  function inSection(all, sec) {
    if (sec === 'all') return all;
    if (sec === 'fav') { var f = {}; MV.favs().forEach(function (x) { f[x.key] = 1; }); return all.filter(function (i) { return f[i.key]; }); }
    if (sec.indexOf('pl:') === 0) { var pid = sec.slice(3); return all.filter(function (i) { return i.platform === pid; }); }
    if (sec === 'other') return all.filter(function (i) { return !i.platform && !D.TV_SECTIONS.some(function (x) { return x.test(i, (i.group || '') + ' ' + i.name); }); });
    var def = D.TV_SECTIONS.find(function (x) { return x.id === sec; });
    return def ? all.filter(function (i) { return def.test(i, (i.group || '') + ' ' + i.name); }) : all;
  }
  function countriesOf(list) {
    var m = {}, none = 0;
    list.forEach(function (i) { if (i.country) m[i.country] = (m[i.country] || 0) + 1; else none++; });
    var out = Object.keys(m).map(function (k) { return { id: k, name: D.countryFlag(k) + ' ' + D.countryName(k), count: m[k] }; })
      .sort(function (a, b) { return (b.id === 'co') - (a.id === 'co') || (b.id === 'latam') - (a.id === 'latam') || b.count - a.count; });
    if (out.length && none) out.push({ id: 'none', name: 'Sin país', count: none });
    return out;
  }
  /** Colombia primero en cualquier lista de canales. */
  function coFirst(l) { var co = [], rest = []; l.forEach(function (i) { (i.country === 'co' ? co : rest).push(i); }); return co.concat(rest); }
  function effCountry(list) {
    if (liveCountry !== 'auto') return liveCountry;
    return (list || MV.visible(S.live)).some(function (i) { return i.country === 'co'; }) ? 'co' : 'all';
  }
  function liveBase() {
    var l = coFirst(inSection(MV.visible(S.live), liveSec));
    var lc = effCountry(l);
    if (lc === 'all') return l;
    if (liveCountry === 'auto' && !l.some(function (i) { return i.country === 'co'; })) return l;
    return l.filter(function (i) { return lc === 'none' ? !i.country : i.country === lc; });
  }
  function countryChips() {
    var secList = inSection(MV.visible(S.live), liveSec), cs = countriesOf(secList);
    if (!cs.length) return '';
    if (liveCountry !== 'all' && liveCountry !== 'auto' && !cs.some(function (c) { return c.id === liveCountry; })) liveCountry = 'all';
    var cur = liveCountry === 'auto' ? (cs.some(function (c) { return c.id === 'co'; }) ? 'co' : 'all') : liveCountry;
    return '<div class="chips" aria-label="Países">' + [{ id: 'all', name: 'Todos los países', count: secList.length }].concat(cs).map(function (x) {
      return '<button class="chip f' + (x.id === cur ? ' on' : '') + '" data-act="liveCountry" data-arg="' + esc(x.id) + '">' + esc(x.name) + ' <small>' + x.count + '</small></button>';
    }).join('') + '</div>';
  }
  function secChips() {
    var secs = liveSections(MV.visible(S.live));
    return '<div class="chips" aria-label="Secciones de TV">' + secs.map(function (x) {
      return '<button class="chip f' + (x.id === liveSec ? ' on' : '') + '" data-act="liveSec" data-arg="' + esc(x.id) + '">' + esc(x.name) + ' <small>' + x.count + '</small></button>';
    }).join('') + '</div>';
  }
  VIEWS.live = function () {
    if (!S.lists.some(MV.listOn)) return top('En vivo', tvTabs('live')) + emptyLists();
    var filt = secChips() + countryChips();
    var all = liveBase();
    var cats = [{ name: 'Todos', count: all.length }].concat(MV.groups(all));
    if (liveCat !== 'Todos' && !cats.some(function (c) { return c.name === liveCat; })) liveCat = 'Todos';
    var list = channelsOf(liveCat, all);
    if ((SECQ.live || '').trim()) list = secMatch(all, SECQ.live);
    // «Solo los que funcionan»: se esconden los que no abrieron y se van probando los de esta categoría
    var canChk = !!(MV.native && A && A.probe && MV.probeOf), liveOk = canChk && !!P.liveOk, okNote = '';
    if (liveOk) {
      var nBad = 0, nUnk = 0;
      list = list.filter(function (i) { var r = MV.probeOf(i); if (r === false) { nBad++; return false; } if (r === undefined) nUnk++; return true; });
      var st = MV.liveCheckState();
      if (nUnk && !st.total) { var cat0 = liveCat; MV.liveCheck(list, 800, function (end) { if (VIEWS.live && MV.viewName() === 'live' && liveCat === cat0) liveOkRefresh(end); }); st = MV.liveCheckState(); }
      okNote = '<p class="muted" id="liveOkNote" style="margin:0 0 10px;font-size:13px">' + (st.total ? 'Probando canales: ' + st.done + ' de ' + st.total + '… ' : '') + (nBad ? nBad.toLocaleString('es') + ' sin señal ocultos.' : st.total ? '' : 'Todos los de esta categoría funcionan.') + '</p>';
    } else if (MV.liveCheckStop && MV.liveCheckState && MV.liveCheckState().total) MV.liveCheckStop();
    var okChip = canChk ? '<div class="chips filt" style="margin-bottom:8px"><button class="chip f' + (liveOk ? ' on' : '') + '" data-act="liveOk">' + (liveOk ? '✓ ' : '') + 'Solo los que funcionan</button></div>' : '';
    var lim = limits.live || 150;
    if ((SECQ.live || '').trim()) return top('En vivo', tvTabs('live')) + loadingBlock() + secBox('live', 'canales en vivo') + '<div id="secBody"><div class="fsum"><b>' + list.length + '</b> <span>canales para “' + esc(SECQ.live.trim()) + '”</span></div>' + (list.length ? grid(list.slice(0, 300), 'ch', 'live-q') : '<div class="empty glass"><p class="muted">No hay canales con ese nombre.</p></div>') + '</div>';
    return top('En vivo', tvTabs('live')) + loadingBlock() + secBox('live', 'canales en vivo') + '<div id="secBody">' + okChip + okNote + filt +
      '<div class="live"><div class="cats glass">' + cats.map(function (c) {
        return '<button class="cat f' + (c.name === liveCat ? ' on' : '') + '" data-act="liveCat" data-arg="' + esc(c.name) + '" data-fid="cat-' + MV.hash(c.name) + '"><span>' + esc(c.name) + '</span><small>' + c.count + '</small></button>';
      }).join('') + '</div><div class="chlist glass">' +
      (list.length ? list.slice(0, lim).map(function (it, i) {
        reg(it); var nn = MV.nowNext(it), fav = MV.isFav(it.key);
        return '<button class="chrow f" style="--h:' + MV.hue(it.name) + ';animation-delay:' + Math.min(i, 15) * 0.03 + 's" data-act="playLive" data-key="' + esc(it.key) + '" data-fid="ch-' + MV.hash(it.key) + '">' +
          '<div class="lg">' + (it.logo ? '<img loading="lazy" src="' + esc(it.logo) + '" alt="" onerror="this.remove()">' : esc(MV.mono(it.name))) + '</div>' +
          '<div class="tx"><b>' + (it.num ? esc(it.num) + ' · ' : '') + esc(it.name) + '</b><span>' + esc(nn.now ? 'Ahora: ' + nn.now.t + (nn.next ? ' · Después: ' + nn.next.t : '') : (it.group || '')) + '</span>' +
          (nn.now ? '<div class="prog"><i style="width:' + Math.round((Date.now() - nn.now.s) / (nn.now.e - nn.now.s) * 100) + '%"></i></div>' : '') + '</div>' +
          (fav ? '<span class="fav">' + IC.starFill.replace('<svg', '<svg width="18" height="18"') + '</span>' : '') + '</button>';
      }).join('') + (list.length > lim ? '<button class="btn ghost more f" data-act="more" data-arg="live">Ver más (' + (list.length - lim) + ')</button>' : '') : '<p class="muted" style="padding:20px">No hay canales en esta categoría.</p>') +
      '</div></div></div>' + (MV.device.tv ? '<p class="muted" style="margin-top:10px;font-size:13px">Consejo: con el botón Menú del control (o Y en el mando) agregas el canal enfocado a favoritos.</p>' : '');
  };
  // Mientras se prueban, la lista se actualiza sola (sin tocar la caja de búsqueda ni moverte de lugar)
  var lokT = 0;
  function liveOkRefresh(end) {
    var now = Date.now(); if (!end && now - lokT < 4000) { var st = MV.liveCheckState(), n = document.getElementById('liveOkNote'); if (n && st.total) n.firstChild && (n.textContent = 'Probando canales: ' + st.done + ' de ' + st.total + '…'); return; }
    lokT = now;
    if (Date.now() - (MV._lastKey || 0) < 3000 || Date.now() - (MV._lastTouch || 0) < 2500) return;
    var ob = document.getElementById('secBody'); if (!ob) return;
    var main = document.querySelector('.main'), top0 = main ? main.scrollTop : 0;
    var tmp = document.createElement('div'); tmp.innerHTML = VIEWS.live(); var nb = tmp.querySelector('#secBody'); if (nb) ob.innerHTML = nb.innerHTML;
    if (main) main.scrollTop = top0;
  }
  function channelsOf(cat, all) {
    if (cat === 'Todos') return all;
    if (cat === 'Favoritos') { var f = {}; MV.favs().forEach(function (x) { f[x.key] = 1; }); return all.filter(function (i) { return f[i.key]; }); }
    return all.filter(function (i) { return (i.group || 'Sin categoría') === cat; });
  }

  // ---------- Guía ----------
  VIEWS.guide = function () {
    if (!S.lists.some(MV.listOn)) return top('Guía') + emptyLists();
    var filt = secChips() + countryChips();
    var all = liveBase();
    if (liveCat !== 'Todos' && !all.some(function (i) { return i.group === liveCat; })) liveCat = 'Todos';
    var list = channelsOf(liveCat, all).slice(0, 80);
    var cats = ['Todos'].concat(MV.groups(all).map(function (g) { return g.name; }));
    var start = Math.floor((Date.now() - 30 * 60e3) / (30 * 60e3)) * 30 * 60e3, hours = 4, slot = 220, end = start + hours * 3600e3;
    var pxPerMs = slot / (30 * 60e3), width = hours * 2 * slot;
    var hdr = '<div class="hdr"><div class="c0"></div>';
    for (var t = start; t < end; t += 30 * 60e3) hdr += '<div class="t">' + MV.fmtTime(t) + '</div>';
    hdr += '</div>';
    var anyEpg = Object.keys(S.epg.progs).length > 0;
    var rows = list.map(function (it) {
      reg(it);
      var ps = MV.progsFor(it).filter(function (p) { return p.e > start && p.s < end; });
      var cells = ps.length ? ps.map(function (p) {
        var l = Math.max(p.s, start), r = Math.min(p.e, end), now = p.s <= Date.now() && p.e > Date.now();
        return '<button class="pr f' + (now ? ' now' : '') + '" style="left:' + ((l - start) * pxPerMs) + 'px;width:' + ((r - l) * pxPerMs) + 'px" data-act="playLive" data-key="' + esc(it.key) + '" title="' + esc(p.t) + '"><div class="in"><b>' + esc(p.t) + '</b><span>' + MV.fmtTime(p.s) + ' – ' + MV.fmtTime(p.e) + '</span></div></button>';
      }).join('') : '<button class="pr f" style="left:0;width:' + width + 'px" data-act="playLive" data-key="' + esc(it.key) + '"><div class="in"><b>' + esc(it.name) + '</b><span>Sin guía para este canal</span></div></button>';
      return '<div class="ln"><div class="who glass">' + (it.logo ? '<img loading="lazy" src="' + esc(it.logo) + '" alt="" onerror="this.remove()">' : '') + '<span>' + esc(it.name) + '</span></div><div class="tl" style="width:' + width + 'px">' + cells + '</div></div>';
    }).join('');
    return top('Guía de programación', tvTabs('guide') + '<button class="pill f" data-act="reloadEpg">' + IC.refresh.replace('<svg', '<svg width="18" height="18"') + 'Actualizar guía</button>') +
      filt + chips(cats, liveCat, 'liveCat') +
      (!anyEpg ? '<div class="panel glass"><p style="margin:0">Aún no hay guía cargada. Si tu lista trae una guía EPG (XMLTV) se carga sola; también puedes poner el enlace en Ajustes › Listas.</p></div>' : '') +
      '<div class="epg glass" style="--slot:' + slot + 'px">' + hdr + '<div style="position:relative">' + rows +
      '<div class="nowline" style="left:calc(var(--c0) + ' + ((Date.now() - start) * pxPerMs) + 'px)"></div></div></div>';
  };

  // ---------- Películas, series, anime, k-drama, documentales ----------
  var catSel = {}, genreSel = {}, platSel = {}, sortSel = MV.load('sortSel', {});
  /** Nombre de categoría limpio: "|ES| ACCION 4K" → "Acción"; agrupa variantes del mismo nombre. */
  var GROUP_CACHE = {};
  function cleanGroup(g) {
    g = String(g || '').trim();
    if (GROUP_CACHE[g] !== undefined) return GROUP_CACHE[g];
    var c = g.replace(/[\u{1F300}-\u{1FAFF}☀-➿]/gu, ' ')
      .replace(/^\s*[\[|(]?\s*[A-Za-z]{2,5}\s*[\]|):]\s*/, '')
      .replace(/^\s*(vod|movies?|pel[ií]culas?|series?)\s*[-|:]\s*/i, '')
      .replace(/\b(4k|uhd|fhd|hd|sd|hevc|h265|x265|1080p?|720p?)\b/gi, ' ')
      .replace(/[|_]+/g, ' ').replace(/\s{2,}/g, ' ').replace(/^[\s\-–:.]+|[\s\-–:.]+$/g, '').trim();
    if (!c) c = g || 'Sin categoría';
    if (c === c.toUpperCase() && /[A-ZÁÉÍÓÚÑ]{3}/.test(c)) c = c.toLowerCase().replace(/(^|\s)(\S)/g, function (m, a, b) { return a + b.toUpperCase(); });
    c = c.replace(/\bAccion\b/g, 'Acción').replace(/\bAnimacion\b/g, 'Animación').replace(/\bCiencia Ficcion\b/gi, 'Ciencia ficción').replace(/\bComedia\b/g, 'Comedia').replace(/\bInfantil(es)?\b/g, 'Infantil');
    GROUP_CACHE[g] = c;
    return c;
  }
  /** Categoría de un título para filtros y filas: sin categorías genéricas ("Películas", "VOD", "Series 2024"…)
      y uniendo las repetidas ("ACCION", "Acción HD", "Películas - Acción" → "Acción"). Las genéricas usan el género. */
  var GENERIC_W = /^(peliculas?|pelis?|movies?|cine|films?|vod|series?|shows?|tv|anime|animes?|estrenos?|latino|latinos|latam|castellano|espanol|subtitulad[oa]s?|sub|dual|audio|internet|todas?|todos?|todo|varias?|varios?|otras?|otros?|mix|full|general|coleccion|completas?|completos?|nuevas?|nuevos?|y|de|del|la|las|los|el|en|para|con|hd|online|lat|esp|eng|vose|multi|ultimas?|ultimos?|recientes?|agregad[oa]s?|top|\d{2,4})$/;
  var CAT_KEY = {}, CAT_NAME = {};
  function catKey(c) {
    return MV.norm(c).split(' ').filter(function (w) { return w && !GENERIC_W.test(w); })
      .map(function (w) { return w.length > 4 ? w.replace(/(es|s)$/, '') : w; }).join(' ');
  }
  function catOf(i) {
    if ((i.genres || []).indexOf('religiosa') >= 0) return 'Religiosas';   // clasificadas por TMDB o por su categoría
    // Con ficha de TMDB, la categoría es su género principal (más estricto que la categoría de la lista)
    if (i.tmdbG && i.genres && i.genres.length) return D.genreName(i.genres[0]);
    var g = i.group || '', c = cleanGroup(g), k = CAT_KEY[g];
    if (k === undefined) { k = CAT_KEY[g] = catKey(c); if (k && !CAT_NAME[k]) CAT_NAME[k] = c; }
    if (k) return CAT_NAME[k];
    var gen = (i.genres || []).filter(function (x) { return x !== 'infantil' || i.kids; })[0];
    return gen ? D.genreName(gen) : 'Otras';
  }
  function groupsClean(list) {
    var m = {};
    list.forEach(function (i) { var c = catOf(i); m[c] = (m[c] || 0) + 1; });
    return Object.keys(m).map(function (k) { return { name: k, count: m[k] }; }).sort(function (a, b) { return b.count - a.count || a.name.localeCompare(b.name); });
  }
  var SORTS = [['rec', 'Recientes'], ['az', 'A-Z'], ['year', 'Año'], ['rating', 'Calificación']];
  function sortList(list, how) {
    if (!how || how === 'rec') return list;
    var l = list.slice();
    if (how === 'az') l.sort(function (a, b) { return MV.cleanTitle(a.name).localeCompare(MV.cleanTitle(b.name), 'es'); });
    if (how === 'year') l.sort(function (a, b) { return (+b.year || 0) - (+a.year || 0); });
    if (how === 'rating') l.sort(function (a, b) { return (+b.rating || 0) - (+a.rating || 0); });
    return l;
  }
  function genreChips(list, cur, vkey, act, label) {
    if (!list.length) return '';
    return '<div class="chips filt" aria-label="' + (label || 'Género') + '"><span class="flabel">' + (label || 'GÉNERO') + '</span>' +
      [{ id: '', name: 'Todos' }].concat(list).map(function (g) {
        return '<button class="chip f' + ((cur || '') === g.id ? ' on' : '') + '" data-act="' + (act || 'genre') + '" data-arg="' + esc(g.id) + '" data-v="' + vkey + '">' + esc(g.name) + (g.count ? ' <small>' + g.count + '</small>' : '') + '</button>';
      }).join('') + '</div>';
  }
  var CAT_TOP = 10, viewMode = MV.load('viewMode', {}), rowLimit = {};
  /** Vista por filas: una fila por categoría (como Inicio), con "Ver todo" que abre la categoría completa. */
  // Las agrupaciones (categorías, estrenos, años, Óscar…) se calculan una vez por catálogo: antes se recorría
  // todo el catálogo en cada redibujo y entrar a Películas tardaba varios segundos en TV
  var CRM = {};
  function crData(vkey, list) {
    var sig = list.length + '|' + (list[0] && list[0].key) + '|' + (list[list.length - 1] && list[list.length - 1].key) + '|' + (list[list.length >> 1] && list[list.length >> 1].key) + '|' + MV._catVer + '|' + S.pid;
    var m = CRM[vkey]; if (m && (m.list === list || m.sig === sig)) return m;
    var by = {}, order = [];
    list.forEach(function (i) { var c = catOf(i); if (!by[c]) { by[c] = []; order.push(c); } by[c].push(i); });
    order.sort(function (a, b) { return by[b].length - by[a].length; });
    if (by['Otras']) { order.splice(order.indexOf('Otras'), 1); order.push('Otras'); }
    var yr = {}, thisYear = new Date().getFullYear();
    list.forEach(function (i) { var y = +itemYear(i); if (y >= 1900 && y <= thisYear + 1) (yr[y] = yr[y] || []).push(i); });
    var oscBy = { p: [], a: [], i: [], o: [] };
    list.forEach(function (i) { if (i.type !== 'movie') return; var c = isOscar(i); if (c) oscBy[c].push(i); });
    Object.keys(oscBy).forEach(function (k) { oscBy[k].sort(function (a, b) { return (+itemYear(b) || 0) - (+itemYear(a) || 0); }); });
    m = CRM[vkey] = { list: list, sig: sig, by: by, order: order,
      est: vkey !== 'anime' ? list.filter(isEstreno).sort(byRelease) : [],
      recent: list.filter(function (i) { return i.added; }).sort(function (a, b) { return (b.added || 0) - (a.added || 0); }).slice(0, 20),
      yr: yr, years: Object.keys(yr).map(Number).filter(function (y) { return yr[y].length >= 3; }).sort(function (a, b) { return b - a; }),
      oscBy: oscBy, top: list.filter(function (i) { return +i.rating >= 7; }).sort(function (a, b) { return (+b.rating || 0) - (+a.rating || 0); }).slice(0, 20) };
    return m;
  }
  function catRows(vkey, list, kind) {
    var G = crData(vkey, list), by = G.by, order = G.order;
    var html = '', K = kind || 'poster';
    // Estrenos siempre primero (se actualiza solo: lo del año actual y el anterior, lo más nuevo arriba)
    if (vkey !== 'anime') {
      var est = G.est;
      if (est.length >= 3) html += '<section class="row"><h3>Estrenos <small>' + est.length + '</small></h3><div class="strip">' +
        est.slice(0, 24).map(function (it, i) { return card(it, K, i); }).join('') +
        (est.length > 24 ? '<button class="card poster f seeall" data-act="cat" data-arg="Estrenos" data-v="' + vkey + '"><div class="th"><b>Ver todo ›</b><span>' + est.length + ' títulos</span></div></button>' : '') + '</div></section>';
    }
    // Anime: primero lo que está en emisión esta temporada
    if (vkey === 'anime') {
      loadAiring();
      var air = []; // «En emisión» quitado: no cruzaba bien con las listas
      if (air.length) html += '<section class="row"><h3>En emisión <small>' + air.length + '</small></h3><div class="strip">' + air.slice(0, 24).map(function (it, i) { return card(it, K, i); }).join('') +
        (air.length > 6 ? '<button class="card poster f seeall" data-act="animeMode" data-arg="airing"><div class="th"><b>Ver todo ›</b><span>' + air.length + ' en emisión</span></div></button>' : '') + '</div></section>';
    }
    // Lo más nuevo arriba: agregados recientemente y luego una fila por año (2026, 2025, 2024…)
    var recent = G.recent;
    if (recent.length >= 6) html += row('Agregados recientemente', recent, K);
    var yr = G.yr, years = G.years;
    var ylim = rowLimit[vkey + ':y'] || 6;
    var ylabel = vkey === 'movies' ? 'Películas ' : vkey === 'series' ? 'Series ' : vkey === 'anime' ? 'Anime ' : '';
    years.slice(0, ylim).forEach(function (y) {
      var items = yr[y];
      html += '<section class="row"><h3>' + (ylabel ? ylabel : 'Del ') + y + ' <small>' + items.length + '</small></h3><div class="strip">' +
        items.slice(0, 20).map(function (it, i) { return card(it, K, i); }).join('') +
        (items.length > 20 ? '<button class="card poster f seeall" data-act="yearAll" data-arg="' + y + '" data-v="' + vkey + '"><div class="th"><b>Ver todo ›</b><span>' + items.length + ' títulos</span></div></button>' : '') + '</div></section>';
    });
    if (years.length > ylim) html += '<button class="btn ghost more f" data-act="moreRows" data-arg="' + vkey + ':y">Ver más años (' + (years.length - ylim) + ')</button>';
    // Ganadoras del Óscar (solo películas), una fila por premio
    var oscBy = G.oscBy;
    [['p', 'Óscar a Mejor película'], ['a', 'Óscar a Mejor película animada'], ['i', 'Óscar a Mejor película internacional'], ['o', 'Otras ganadoras del Óscar']].forEach(function (r) {
      var arr = oscBy[r[0]];
      if (arr.length) html += row(r[1], arr.slice(0, 30), K, arr.length + '');
    });
    var top = G.top;
    if (top.length >= 6) html += row('Mejor calificadas', top, K);
    var lim = rowLimit[vkey] || 14;
    order.slice(0, lim).forEach(function (c) {
      var items = by[c];
      html += '<section class="row"><h3>' + (items.length > 20 ? '<button class="rowtitle" data-act="cat" data-arg="' + esc(c) + '" data-v="' + vkey + '">' + esc(c) + ' <small>' + items.length + ' · Ver todo ›</small></button>' : esc(c) + ' <small>' + items.length + '</small>') + '</h3><div class="strip">' +
        items.slice(0, 20).map(function (it, i) { return card(it, kind || 'poster', i); }).join('') +
        (items.length > 20 ? '<button class="card poster f seeall" data-act="cat" data-arg="' + esc(c) + '" data-v="' + vkey + '"><div class="th"><b>Ver todo ›</b><span>' + items.length + ' títulos</span></div></button>' : '') + '</div></section>';
    });
    if (order.length > lim) html += '<button class="btn ghost more f" data-act="moreRows" data-arg="' + vkey + '">Ver más categorías (' + (order.length - lim) + ')</button>';
    return html;
  }
  /** ¿Ganó el Óscar? Compara el título (sin año ni calidad) con la lista; si la película trae año, debe coincidir (±1). */
  var OSC_IDX = null;
  function isOscar(i) {
    if (!OSC_IDX) {
      OSC_IDX = {};
      D.OSCARS.forEach(function (o) { o[1].split('|').forEach(function (t) { var k = MV.norm(t); if (k) (OSC_IDX[k] = OSC_IDX[k] || []).push(o); }); });
    }
    if (i.__oN === i.name && i.__oY === i.year) return i.__osc;
    i.__oN = i.name; i.__oY = i.year; i.__osc = '';
    var k = MV.norm(MV.cleanTitle(i.name)), os = OSC_IDX[k];
    if (!os) return '';
    var y = +itemYear(i);
    if (!y) return k.length >= 6 ? os[0][2] : '';        // sin año: solo títulos largos (evita "Up", "Soul"…)
    var hit = os.find(function (o) { return Math.abs(o[0] - y) <= 1; });
    return (i.__osc = hit ? hit[2] : '');
  }
  var yearSel = {};
  // Estreno: del año actual o del anterior (con año confirmado); "Estrenos" en la categoría solo cuenta si no se sabe el año
  /** Del estreno más reciente al más antiguo: fecha de TMDB; si no hay, el año; después lo agregado a la lista. */
  function byRelease(a, b) {
    var da = a.rdate || (itemYear(a) ? itemYear(a) + '-00-00' : ''), db = b.rdate || (itemYear(b) ? itemYear(b) + '-00-00' : '');
    if (da !== db) return da < db ? 1 : -1;
    return (b.added || 0) - (a.added || 0);
  }
  function isEstreno(i) {
    var y = +itemYear(i), now = new Date().getFullYear();
    if (y) return y >= now - 1;
    return /\bestrenos?\b/i.test(i.group || '');
  }
  /** Del oeste / vaqueros / western: por género (categoría o ficha de TMDB) o por el nombre. */
  var WEST_RX = /\b(western|westerns|wéstern|vaqueros?|cowboys?|del oeste|lejano oeste|far west|pistoleros?)\b/i;
  function isWestern(i) { return (i.genres || []).indexOf('western') >= 0 || WEST_RX.test(i.group || '') || WEST_RX.test(i.name || ''); }
  // ---------- Buscador propio de cada pestaña (Películas, Series, Anime, K-drama, Novelas, Documentales, Infantil, En vivo) ----------
  var SECQ = {};
  function secBox(vkey, label) {
    return '<div class="booksearch secq" style="margin:0 0 12px"><input class="in f" id="secQ" data-v="' + vkey + '" placeholder="Buscar en ' + esc(label) + '…" value="' + esc(SECQ[vkey] || '') + '" autocomplete="off" enterkeyhint="search"></div>';
  }
  function secMatch(list, q) {
    var w = MV.norm(q).split(' ').filter(Boolean); if (!w.length) return list;
    var out = list.filter(function (i) { var t = MV.norm((i.name || '') + ' ' + (i.orig || '')); return w.every(function (x) { return t.indexOf(x) >= 0; }); });
    var q0 = MV.norm(q);
    return out.sort(function (a, b) { return (MV.norm(a.name).indexOf(q0) === 0 ? 0 : 1) - (MV.norm(b.name).indexOf(q0) === 0 ? 0 : 1); });
  }
  // Al escribir solo se cambia lo de abajo (la caja no se vuelve a dibujar: así el teclado no pierde el espacio ni las letras)
  document.addEventListener('input', function (e) {
    var el = e.target; if (!el || el.id !== 'secQ') return;
    clearTimeout(el._t); el._t = setTimeout(function () {
      var v = el.getAttribute('data-v'); SECQ[v] = el.value;
      if (v === 'adult') { ADQ = el.value; limits['adult-live'] = limits['adult-vod'] = 60; }
      var ob = document.getElementById('secBody'), fn = VIEWS[v];
      if (!ob || !fn) return;
      var tmp = document.createElement('div'); tmp.innerHTML = fn();
      var nb = tmp.querySelector('#secBody'); if (nb) ob.innerHTML = nb.innerHTML;
    }, 280);
  });
  document.addEventListener('keydown', function (e) { var el = e.target; if (el && el.id === 'secQ' && e.key === 'Enter') { MV._typedAt = Date.now(); el.blur(); } });
  /** Lo ya mostrado conserva su lugar; lo nuevo entra al final */
  function joinItems(a, b) { var h = {}; a.forEach(function (i) { h[i.key] = 1; }); return a.concat(b.filter(function (i) { return !h[i.key]; })); }
  // Lo que tus addons tienen y no está en esta pestaña (solo películas y series)
  var SECADD = {};
  function secAddons(vkey, q, have) {
    var el = document.getElementById('secAdd'); if (!el || !MV.stSearchAll || MV.isKids() || vkey === 'infantil') return;
    var k = vkey + '|' + MV.norm(q); if (MV.norm(q).length < 3) return;
    var fill = function () {
      var r = SECADD[k], el2 = document.getElementById('secAdd'); if (!el2 || MV.norm(SECQ[vkey] || '') !== MV.norm(q)) return;
      if (!r) r = { items: [], more: true };
      var it = r.items.filter(function (i) { if (have[i.key]) return false; if (vkey === 'movies') return i.type === 'movie'; if (vkey === 'series' || vkey === 'kdrama' || vkey === 'novelas') return i.type === 'series'; return true; }).slice(0, 40)
        .map(function (i) { var b = S.byKey[i.key]; if (!b) reg(i); return b || i; });
      addFill(el2, it, it.length, r.more);
    };
    if (!SECADD[k]) { SECADD[k] = { items: MV.stFound(q), more: true }; var old0 = SECADD[k].items; MV.stSearchAll(q, function (p) { SECADD[k] = { items: joinItems(old0, p), more: true }; fill(); }).then(function (items) { SECADD[k] = { items: joinItems(old0, items) }; }, function () { SECADD[k] = { items: old0 }; }).then(fill); }
    fill();
  }
  function catalogView(vkey, title, items, kind) {
    if (!S.lists.some(MV.listOn)) return top(title) + emptyLists();
    var all = MV.visible(items);
    var sq = (SECQ[vkey] || '').trim();
    if (sq) {
      var found = secMatch(all, sq), have = {}; found.forEach(function (i) { have[i.key] = 1; });
      setTimeout(function () { secAddons(vkey, sq, have); }, 0);
      return top(title) + loadingBlock() + secBox(vkey, title.toLowerCase()) + '<div id="secBody"><div id="secAdd"></div>' +
        '<div class="fsum"><b>' + found.length + '</b> <span>' + (found.length === 1 ? 'resultado' : 'resultados') + ' en ' + esc(title.toLowerCase()) + ' para “' + esc(sq) + '”</span></div>' +
        (found.length ? grid(found.slice(0, 300), kind, vkey) : '<div class="empty glass"><p class="muted">No está en ' + esc(title.toLowerCase()) + '. Mira arriba si tus addons lo tienen.</p></div>') + '</div>';
    }
    // "Solo títulos con enlaces": los de esta sección se revisan primero; mientras tanto se avisa cuántos faltan
    var stPend = 0;
    if (P.stOnlyLinked && MV.stLinked) {
      var prio = {};
      items.forEach(function (i) { if (i.st && !i.url && MV.stLinked(i) === undefined) { stPend++; prio[i.key] = 1; } });
      MV._stPrio = stPend ? prio : null;
      if (stPend && MV.stCheckLinks) setTimeout(MV.stCheckLinks, 300);
    }
    var cats = groupsClean(all);
    var nEst = vkey === 'anime' ? 0 : all.filter(isEstreno).length;
    if (nEst) cats = [{ name: 'Estrenos', count: nEst }].concat(cats.filter(function (c) { return c.name !== 'Estrenos'; }));
    var airAll = [];
    if (airAll.length) cats = [{ name: 'En emisión', count: airAll.length }].concat(cats.filter(function (c) { return c.name !== 'En emisión'; }));
    var cur = catSel[vkey] || '', gen = genreSel[vkey] || '', plat = platSel[vkey] || '', sort = sortSel[vkey] || 'rec';
    if (cur && !cats.some(function (c) { return c.name === cur; })) cur = catSel[vkey] = '';
    var list = cur === 'Estrenos' ? all.filter(isEstreno).sort(byRelease) : cur === 'En emisión' && vkey === 'anime' ? airAll : cur ? all.filter(function (i) { return catOf(i) === cur; }) : all;
    var pm = {}; list.forEach(function (i) { if (i.platform) pm[i.platform] = (pm[i.platform] || 0) + 1; });
    var plats = vkey.indexOf('pl-') === 0 ? [] : D.PLATFORMS.filter(function (p) { return pm[p.id]; }).map(function (p) { return { id: p.id, name: p.name, count: pm[p.id] }; });
    if (plat) list = list.filter(function (i) { return i.platform === plat; });
    var genres = MV.genresOf(list);
    if (gen) list = list.filter(function (i) { return gen === 'western' ? isWestern(i) : (i.genres || []).indexOf(gen) >= 0; });
    var ysel = yearSel[vkey] || '';
    if (ysel) list = list.filter(function (i) { return itemYear(i) === ysel; });
    list = sortList(list, sort);
    MV._catAll = MV._catAll || {}; MV._catAll[vkey] = cats;

    // Categorías: las más grandes a la vista; el resto en "Más categorías"
    var shown = cats.slice(0, CAT_TOP);
    if (cur && !shown.some(function (c) { return c.name === cur; })) shown = [cats.find(function (c) { return c.name === cur; })].concat(shown.slice(0, CAT_TOP - 1));
    var catRow = '<div class="chips filt"><span class="flabel">CATEGORÍA</span><button class="chip f' + (!cur ? ' on' : '') + '" data-act="cat" data-arg="" data-v="' + vkey + '">Todas <small>' + all.length + '</small></button>' +
      shown.map(function (c) { return '<button class="chip f' + (cur === c.name ? ' on' : '') + '" data-act="cat" data-arg="' + esc(c.name) + '" data-v="' + vkey + '">' + esc(c.name) + ' <small>' + c.count + '</small></button>'; }).join('') +
      (cats.length > CAT_TOP ? '<button class="chip more f" data-act="catMore" data-arg="' + vkey + '">Más categorías (' + (cats.length - CAT_TOP) + ') ▾</button>' : '') + '</div>';
    var mode = viewMode[vkey] || 'rows';
    var sortSeg = '<div class="seg sortseg">' + (!cur ? '<button class="chip f" data-act="viewMode" data-arg="' + (mode === 'rows' ? 'grid' : 'rows') + '" data-v="' + vkey + '">' + (mode === 'rows' ? '▦ Cuadrícula' : '☰ Filas') + '</button>' : '') + SORTS.map(function (s) { return '<button class="chip f' + (sort === s[0] ? ' on' : '') + '" data-act="sortBy" data-arg="' + s[0] + '" data-v="' + vkey + '">' + s[1] + '</button>'; }).join('') + '</div>';
    var active = [cur, plat ? D.platformName(plat) : '', gen ? D.genreName(gen) : '', ysel ? 'Año ' + ysel : ''].filter(Boolean);
    var summary = '<div class="fsum"><b>' + list.length + '</b> <span>' + (list.length === 1 ? 'título' : 'títulos') + (active.length ? ' · ' + esc(active.join(' · ')) : '') + '</span>' +
      (active.length ? '<button class="btn ghost sm f" data-act="clearFilters" data-arg="' + vkey + '">' + IC.close.replace('<svg', '<svg width="16" height="16"') + 'Limpiar filtros</button>' : '') + '</div>';
    // Filtros compactos en una sola línea; cada botón abre su selector
    MV._pick = MV._pick || {};
    MV._pick[vkey] = { cats: [{ id: '', name: 'Todas', count: all.length }].concat(cats.map(function (c) { return { id: c.name, name: c.name, count: c.count }; })), plats: [{ id: '', name: 'Todas' }].concat(plats), genres: [{ id: '', name: 'Todos' }].concat(genres), sort: SORTS.map(function (x) { return { id: x[0], name: x[1] }; }) };
    var fb = function (kind, label, val, on) { return '<button class="fbtn f' + (on ? ' on' : '') + '" data-act="pick" data-arg="' + kind + '" data-v="' + vkey + '"><small>' + label + '</small> ' + esc(val) + ' ▾</button>'; };
    var bar = '<div class="fbar">' + (MV._fbarPre || '') +
      fb('cats', 'Categoría', cur || 'Todas', !!cur) +
      (plats.length ? fb('plats', 'Plataforma', plat ? D.platformName(plat) : 'Todas', !!plat) : '') +
      (genres.length ? fb('genres', 'Género', gen ? D.genreName(gen) : 'Todos', !!gen) : '') +
      fb('sort', 'Orden', (SORTS.find(function (x) { return x[0] === sort; }) || SORTS[0])[1], false) +
      // Filtro rápido: Western (del oeste, vaqueros) en Películas y Series
      ((vkey === 'movies' || vkey === 'series') && (gen === 'western' || all.some(isWestern)) ? '<button class="fbtn f' + (gen === 'western' ? ' on' : '') + '" data-act="westernToggle" data-v="' + vkey + '">Western</button>' : '') +
      (!cur ? '<button class="fbtn f" data-act="viewMode" data-arg="' + (mode === 'rows' ? 'grid' : 'rows') + '" data-v="' + vkey + '">' + (mode === 'rows' ? '▦ Cuadrícula' : '☰ Filas') + '</button>' : '') +
      (active.length ? '<button class="fbtn f" data-act="clearFilters" data-arg="' + vkey + '">✕ Limpiar</button>' : '') + '</div>';
    MV._fbarPre = '';
    // Aviso: cuántos títulos de esta sección esconden los filtros automáticos, con opción de verlos
    var hid = MV.hiddenByFilters(items);
    if (hid) bar += '<div class="fsum hidn"><span>' + hid + (hid === 1 ? ' título oculto' : ' títulos ocultos') + ' por ' + [P.hideUnreleased !== false ? '“Ocultar lo que no se ha estrenado”' : '', P.latOnly ? '“Solo español latino”' : '', P.stOnlyLinked ? '“Solo títulos con enlaces”' : ''].filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' y $1') + '</span><button class="btn ghost sm f" data-act="showHidden">Verlos también</button></div>';
    else if (MV._showHidden && (P.latOnly || P.stOnlyLinked || P.hideUnreleased !== false)) bar += '<div class="fsum hidn"><span>Mostrando también lo que ocultan tus filtros</span><button class="btn ghost sm f" data-act="showHidden">Volver a ocultarlos</button></div>';
    return top(title) + loadingBlock() + secBox(vkey, title.toLowerCase()) + '<div id="secBody">' + bar + (active.length || cur || mode !== 'rows' ? summary : '') +
      (list.length ? (mode === 'rows' && !cur && !ysel ? catRows(vkey, list, kind) : grid(list, kind, vkey)) : stPend && !active.length ? '<div class="empty glass"><h2>Revisando qué títulos tienen enlaces…</h2><p class="muted">Tienes activado “Solo títulos con enlaces”. Faltan ' + stPend + ' por revisar en esta sección; van apareciendo solos a medida que se confirman.</p><div class="btns" style="justify-content:center"><button class="btn f" data-act="stLinkToggle">Mostrar todo mientras tanto</button></div></div>' : '<div class="empty glass"><h2>' + (active.length ? 'Nada con esos filtros' : 'No hay contenido aquí todavía') + '</h2><p class="muted">' + (active.length ? 'Prueba quitando algún filtro.' : 'Se llena con lo que traen tus listas M3U o tu cuenta Xtream.') + '</p>' + (active.length ? '<div class="btns" style="justify-content:center"><button class="btn f" data-act="clearFilters" data-arg="' + vkey + '">Limpiar filtros</button></div>' : '') + '</div>') + '</div>';
  }
  function catMoreModal(vkey, filter) {
    var cats = (MV._catAll || {})[vkey] || [], q = MV.norm(filter || '');
    var shown = q ? cats.filter(function (c) { return MV.norm(c.name).indexOf(q) >= 0; }) : cats;
    return '<h2>Categorías</h2><input class="in f" id="catFind" placeholder="Buscar categoría" value="' + esc(filter || '') + '" autocomplete="off" style="margin:8px 0 12px">' +
      '<div class="catgrid" id="catGrid">' + shown.map(function (c) { return '<button class="chip f' + ((catSel[vkey] || '') === c.name ? ' on' : '') + '" data-act="catPick" data-arg="' + esc(c.name) + '" data-v="' + vkey + '">' + esc(c.name) + ' <small>' + c.count + '</small></button>'; }).join('') +
      (shown.length ? '' : '<p class="muted">No hay categorías con ese nombre.</p>') + '</div>';
  }
  // ---------- Plataformas (separadores por servicio, según las categorías de tus listas) ----------
  function platformCounts() { return MV.memoCat('plat:' + MV.visSig(), platformCounts0); }
  function platformCounts0() {
    var m = {};
    // Crunchyroll reúne todo el anime (también el que viene marcado de otra plataforma)
    MV.visible(S.items).forEach(function (i) { if (i.type === 'live') return; if (i.platform) m[i.platform] = (m[i.platform] || 0) + 1; });
    return D.PLATFORMS.filter(function (p) { return m[p.id]; }).map(function (p) { return { id: p.id, name: p.name, count: m[p.id] }; });
  }
  // Logos de las plataformas (colección Logos Apps, MIT): fondo de la tarjeta y si el logo va en sus colores o en blanco
  var BRAND = {
    youtube: ['#0F0F0F', 'c'], twitch: ['linear-gradient(135deg,#7C3AED,#2E1065)', 'w'], kick: ['#0B0E0F', 'c'],
    netflix: ['#000', 'c'], disney: ['linear-gradient(135deg,#0B1A4A,#0E7490)', 'w'], prime: ['linear-gradient(135deg,#00A8E1,#0F1B2D)', 'w'],
    max: ['linear-gradient(135deg,#002BE7,#0A0F3D)', 'w'], paramount: ['linear-gradient(135deg,#0064FF,#001A4D)', 'w'], apple: ['#111', 'w'],
    hulu: ['#0B0C0F', 'c'], crunchyroll: ['#111', 'c'], peacock: ['#000', 'w'], mubi: ['#111', 'w'], starz: ['#000', 'w'], showtime: ['linear-gradient(135deg,#B10000,#3A0000)', 'w'],
    vix: ['#FF5A01', 'c', 'png'], discovery: ['linear-gradient(135deg,#0B4A8B,#071A33)', 'c', 'png'], pluto: ['#000', 'c', 'png'],
    amc: ['linear-gradient(135deg,#3A3420,#14120B)', 'c', 'png'], viki: ['#0C9BFF', 'c', 'png'], star: ['linear-gradient(135deg,#2A2350,#120F26)', 'c', 'png']
  };
  function brandTh(id, name) {
    var b = BRAND[id];
    if (!b) return '<div class="th" style="height:120px"><span class="mono" style="font-size:30px;letter-spacing:-.5px">' + esc(name) + '</span></div>';
    return '<div class="th brandth" style="height:120px;background:' + b[0] + '"><img class="' + (b[1] === 'w' ? 'wh' : '') + '" src="img/brands/' + id + '.' + (b[2] || 'svg') + '" alt="' + esc(name) + '"></div>';
  }
  /** Fila Plataformas del Inicio: YouTube, Twitch y Kick primero, luego las plataformas de tus listas. */
  function platRow(pls) {
    var apps = (MV.isKids() ? [] : [['youtube', 'YouTube', '#B91C1C', 'Videos y tendencias'], ['twitch', 'Twitch', '#6D28D9', 'Canales en vivo'], ['kick', 'Kick', '#15803D', 'Canales en vivo']]);
    var tiles = apps.map(function (a, i) {
      return '<button class="card wide f" style="--h:' + a[2] + ';animation-delay:' + i * 0.04 + 's" data-act="' + (a[0] === 'youtube' ? 'nav' : 'openStreams') + '" data-arg="' + a[0] + '" data-fid="pl-' + a[0] + '">' +
        brandTh(a[0], a[1]) + '<div class="meta"><b>' + a[1] + '</b><span>' + a[3] + '</span></div></button>';
    }).join('') + pls.map(function (p, i) { return platformTile(p, i + apps.length); }).join('');
    return tiles ? '<section class="row"><h3>Plataformas</h3><div class="strip">' + tiles + '</div></section>' : '';
  }
  /** En segundo plano: pregunta a TMDB en qué plataforma está cada película y serie (de a una, sin trabar) */
  var PROVQ = { run: false, left: 0, done: {} };
  function provClassify() {
    if (PROVQ.run || !P.tmdbKey || MV.isKids() || !MV.provKnown) return;
    var todo = MV.visible((S.movies || []).concat(S.series || [])).filter(function (i) { return !MV.provKnown(i.key) && !PROVQ.done[i.key]; }).slice(0, 400);
    PROVQ.left = todo.length; if (!todo.length) return;
    PROVQ.run = true;
    var n = 0, found = 0;
    (function next() {
      if (n >= todo.length || view.name !== 'platforms') { PROVQ.run = false; PROVQ.left = Math.max(0, todo.length - n); if (found && view.name === 'platforms') { MV._catVer++; MV.rerenderQuiet(); } return; }
      var it = todo[n++]; PROVQ.done[it.key] = 1; PROVQ.left = todo.length - n;
      MV.meta(it).then(function (m) { if (m && m.prov && m.prov.length) found++; }).catch(function () {}).then(function () {
        if (found && n % 25 === 0 && view.name === 'platforms') { MV._catVer++; MV.rerenderQuiet(); }
        setTimeout(next, Date.now() - (MV._lastKey || 0) < 3000 ? 900 : 250);
      });
    })();
  }
  function platformTile(p, i) {
    return '<button class="card wide f" style="--h:' + MV.hue(p.id + 'mv') + ';animation-delay:' + Math.min(i, 12) * 0.04 + 's" data-act="platform" data-arg="' + p.id + '" data-fid="pl-' + p.id + '">' +
      brandTh(p.id, p.name) + '<div class="meta"><b>' + esc(p.name) + '</b><span>' + p.count + ' títulos</span></div></button>';
  }
  VIEWS.platforms = function (id) {
    if (!S.lists.some(MV.listOn)) return top('Plataformas') + emptyLists();
    if (id) {
      var items = S.items.filter(function (i) { return i.platform === id && i.type !== 'live'; });
      return '<div class="top"><button class="iconbtn f" data-act="back" aria-label="Volver">' + IC.back + '</button></div>' + catalogView('pl-' + id, D.platformName(id), items);
    }
    // Todas las plataformas de streaming; el contenido se ubica solo (TMDB dice dónde se ve cada título en Colombia)
    var have = {}; platformCounts().forEach(function (p) { have[p.id] = p.count; });
    var list = D.PLATFORMS.map(function (p) { return { id: p.id, name: p.name, count: have[p.id] || 0 }; }).sort(function (a, b) { return (b.count > 0) - (a.count > 0) || b.count - a.count; });
    provClassify();
    return top('Plataformas', '<span class="muted">' + (PROVQ.left ? 'Ubicando títulos en su plataforma… faltan ' + PROVQ.left : 'Cada título sale en la plataforma donde se ve') + '</span>') + loadingBlock() +
      (list.length ? '<div class="pgrid">' + list.map(function (p, i) { return platformTile(p, i); }).join('') + '</div>'
        : '<div class="empty glass"><h2>No encontramos plataformas en tus listas</h2><p class="muted">Aparecen cuando las categorías de tus listas llevan el nombre del servicio, por ejemplo “Netflix Series” o “Disney+ Películas”.</p></div>');
  };

  VIEWS.movies = function () { return catalogView('movies', 'Películas', S.movies); };
  VIEWS.series = function () { return catalogView('series', 'Series', S.series); };
  /** TMDB va clasificando en segundo plano (géneros, religiosas…) lo que todavía no tiene ficha. */
  var tmdbTried = {}, tmdbRunning = false;
  function tmdbClassify(list) {
    if (tmdbRunning || !P.tmdbKey || MV.isKids()) return;
    // Primero lo que no tiene ficha; luego lo que falta por fecha de estreno (lo más nuevo primero)
    var todo = MV.visible(list).filter(function (i) { return !tmdbTried[i.key] && !i.anime && (!MV.hasLearned(i.key) || !i.rdate); })
      .sort(function (a, b) { return (MV.hasLearned(a.key) ? 1 : 0) - (MV.hasLearned(b.key) ? 1 : 0) || (+itemYear(b) || 0) - (+itemYear(a) || 0); });
    if (!todo.length) return;
    tmdbRunning = true;
    var here = view.name, n = 0, changed = 0;
    (function next() {
      if (view.name !== here || n >= todo.length) { tmdbRunning = false; if (changed && view.name === here && !MV.modalOpen()) MV.rerender(); return; }
      var it = todo[n++]; tmdbTried[it.key] = 1;
      MV.meta(it).then(function (m) {
        if (m) changed++;
        // Solo se reorganiza cuando no estás moviéndote con el control (así no se traba)
        var idle = Date.now() - (MV._lastKey || 0) > 4000;
        if (changed >= 40 && idle && view.name === here && !MV.modalOpen() && !(document.activeElement && document.activeElement.tagName === 'INPUT')) { changed = 0; MV.rerender(); }
        setTimeout(next, MV.lite ? 900 : MV.device.tv ? 500 : 250);
      });
    })();
  }
  VIEWS.movies.after = function () { setTimeout(function () { tmdbClassify(S.movies); }, 1500); };
  VIEWS.series.after = function () { setTimeout(function () { tmdbClassify(S.series); }, 1500); };
  // ---------- Anime: Todo · En emisión · Por año ----------
  var animeMode = 'all', animeYear = '', AIRING = { list: null, loading: false, ts: 0, error: '' };
  /** Año del título: el de la lista o el de la ficha; del nombre solo "(2024)" o "2024" al final (no "2097" o "2067" del título). */
  function itemYear(i) {
    var my = i._meta && i._meta.year;
    if (i.__yN === i.name && i.__yY === i.year && i.__yM === my) return i.__y;
    i.__yN = i.name; i.__yY = i.year; i.__yM = my;
    return (i.__y = itemYear0(i));
  }
  function itemYear0(i) {
    var now = new Date().getFullYear(), ok = function (y) { y = +y; return y >= 1900 && y <= now + 1 ? String(y) : ''; };
    var y = ok(i.year) || ok(i._meta && i._meta.year);
    if (y) return y;
    var n = String(i.name || ''), m = n.match(/[([]\s*((?:19|20)\d{2})\s*[)\]]/) || n.match(/[\s\-–]((?:19|20)\d{2})\s*$/);
    return m ? ok(m[1]) : '';
  }
  /** Anime que se está emitiendo esta temporada (MyAnimeList vía Jikan), cruzado con tus listas. */
  function loadAiring() {
    if (AIRING.loading || (AIRING.list && AIRING.ts > Date.now() - 12 * 3600e3)) return;
    var cached = MV.load('airingNow2', null);
    if (cached && cached.ts > Date.now() - 12 * 3600e3) { AIRING.list = cached.titles; AIRING.ts = cached.ts; return; }
    AIRING.loading = true; AIRING.error = '';
    var titles = [];
    function page(n) {
      return MV.getJSON('https://api.jikan.moe/v4/seasons/now?sfw=true&page=' + n).then(function (j) {
        (j.data || []).forEach(function (a) {
          var names = [a.title, a.title_english, a.title_japanese].concat((a.titles || []).map(function (t) { return t.title; })).filter(Boolean);
          titles.push({ keys: names.map(titleKey).filter(Boolean), title: a.title_english || a.title, eps: a.episodes, score: a.score });
        });
        if (j.pagination && j.pagination.has_next_page && n < 4) return new Promise(function (r) { setTimeout(r, 450); }).then(function () { return page(n + 1); });
      });
    }
    // Además de la temporada actual, los que siguen en emisión de temporadas anteriores (One Piece, Boruto…)
    function topAir(n) {
      return MV.getJSON('https://api.jikan.moe/v4/top/anime?filter=airing&sfw=true&page=' + n).then(function (j) {
        (j.data || []).forEach(function (a) {
          var names = [a.title, a.title_english, a.title_japanese].concat((a.titles || []).map(function (t) { return t.title; })).filter(Boolean);
          titles.push({ keys: names.map(titleKey).filter(Boolean), title: a.title_english || a.title, eps: a.episodes, score: a.score });
        });
        if (j.pagination && j.pagination.has_next_page && n < 3) return new Promise(function (r) { setTimeout(r, 450); }).then(function () { return topAir(n + 1); });
      }).catch(function () {});
    }
    page(1).then(function () { return new Promise(function (r) { setTimeout(r, 450); }).then(function () { return topAir(1); }); }).then(function () { AIRING.list = titles; AIRING.ts = Date.now(); MV.save('airingNow2', { ts: AIRING.ts, titles: titles }); })
      .catch(function (e) { AIRING.list = AIRING.list || []; AIRING.error = e.message; })
      .then(function () { AIRING.loading = false; if (view.name === 'anime') MV.rerender(); });
  }
  var AIR_GROUP = /\b(en emisi[oó]n|emisi[oó]n|simulcast|airing|en curso|ongoing|temporada actual|nuevos cap[ií]tulos)\b/i;
  function airingMatches(items) {
    var idx = {};
    (AIRING.list || []).forEach(function (a) { a.keys.forEach(function (k) { idx[k] = a; }); });
    var keys = Object.keys(idx).filter(function (k) { return k.length >= 6; });
    return items.filter(function (i) {
      // La lista misma lo dice ("En emisión", "Simulcast", "Airing"…)
      if (AIR_GROUP.test(i.group || '')) return true;
      var k = titleKey(String(i.name || '').replace(/\b(s\d{1,2}(e\d{1,3})?|cap(itulo)?\.? ?\d+|ep(isodio)?\.? ?\d+)\b.*$/i, '')); if (idx[k]) return true;
      // "Solo Leveling Temporada 2 Latino" ↔ "Solo Leveling Season 2": que uno empiece con el otro
      if (k.length >= 6 && keys.some(function (x) { return k.indexOf(x + ' ') === 0 || x.indexOf(k + ' ') === 0; })) return true;
      // "Nombre Temporada 2" / "Nombre 2nd Season": compara sin la parte de temporada
      var base = k.replace(/\b(temporada|season|part|parte|cour)\b.*$/, '').replace(/\b\d+(st|nd|rd|th)\b.*$/, '').trim();
      return base.length > 3 && !!idx[base];
    });
  }
  // Anime y doramas: separar series de películas
  var typeSel = {};
  function typeBtns(vkey, items) {
    var nS = 0, nM = 0; MV.visible(items).forEach(function (i) { if (i.type === 'series') nS++; else if (i.type === 'movie') nM++; });
    var t = typeSel[vkey] || 'all';
    return [['all', 'Todo'], ['series', 'Series ' + nS], ['movie', 'Películas ' + nM]].map(function (m) { return '<button class="fbtn f' + (t === m[0] ? ' on' : '') + '" data-act="typeSel" data-arg="' + m[0] + '" data-v="' + vkey + '">' + m[1] + '</button>'; }).join('');
  }
  function byType(vkey, items) { var t = typeSel[vkey]; return t && t !== 'all' ? items.filter(function (i) { return i.type === t; }) : items; }
  setTimeout(function () { MV.ACT.typeSel = function (t, el) { var v = el && el.dataset.v; if (!v) return; typeSel[v] = t; catSel[v] = ''; MV.rerender(); }; }, 0);
  VIEWS.anime = function () {
    var all0 = S.items.filter(function (i) { return i.anime && i.type !== 'live'; });
    var tb = typeBtns('anime', all0), items = byType('anime', all0);
    var modes = '<div class="chips filt" style="margin-bottom:10px"><span class="flabel">VER</span>' + [['all', 'Todo'], ['year', 'Por año']].map(function (m) {
      return '<button class="chip f' + (animeMode === m[0] ? ' on' : '') + '" data-act="animeMode" data-arg="' + m[0] + '">' + m[1] + '</button>'; }).join('') + '</div>';
    if (animeMode === 'all' || !S.lists.length) {
      MV._fbarPre = tb + [['all', 'Por categoría'], ['year', 'Por año']].map(function (m) { return '<button class="fbtn f' + (animeMode === m[0] ? ' on' : '') + '" data-act="animeMode" data-arg="' + m[0] + '">' + m[1] + '</button>'; }).join('');
      return catalogView('anime', 'Anime', items);
    }
    var vis = MV.visible(items);
    if (animeMode === 'airing') animeMode = 'all';
    if (animeMode === 'airing') {
      loadAiring();
      var head = top('Anime') + modes + '<p class="muted" style="margin:0 0 12px">Lo que se está emitiendo esta temporada (según MyAnimeList) y ya está en tus listas.</p>';
      if (!AIRING.list) return head + '<div class="panel glass" style="display:flex;gap:14px;align-items:center"><div class="spinner"></div><b>Revisando la temporada actual…</b></div>';
      var m = airingMatches(vis);
      if (!m.length) return head + '<div class="empty glass"><h2>Nada en emisión en tus listas</h2><p class="muted">' + (AIRING.error ? 'No se pudo consultar la temporada: ' + esc(AIRING.error) : 'Ninguno de los ' + AIRING.list.length + ' anime de esta temporada está en tus listas todavía.') + '</p></div>';
      return head + '<div class="fsum"><b>' + m.length + '</b> <span>en emisión</span></div>' + grid(m, 'poster', 'anime-air');
    }
    // Por año
    var by = {}; vis.forEach(function (i) { var y = itemYear(i) || 'Sin año'; (by[y] = by[y] || []).push(i); });
    var years = Object.keys(by).sort(function (a, b) { return a === 'Sin año' ? 1 : b === 'Sin año' ? -1 : b - a; });
    var chipsY = '<div class="chips filt"><span class="flabel">AÑO</span><button class="chip f' + (!animeYear ? ' on' : '') + '" data-act="animeYear" data-arg="">Todos</button>' +
      years.map(function (y) { return '<button class="chip f' + (animeYear === y ? ' on' : '') + '" data-act="animeYear" data-arg="' + esc(y) + '">' + esc(y) + ' <small>' + by[y].length + '</small></button>'; }).join('') + '</div>';
    var html = top('Anime') + modes + '<div class="filters glass">' + chipsY + '</div>';
    if (animeYear && by[animeYear]) return html + '<div class="fsum"><b>' + by[animeYear].length + '</b> <span>de ' + esc(animeYear) + '</span></div>' + grid(by[animeYear], 'poster', 'anime-y');
    var lim = rowLimit['anime-y'] || 14;
    years.slice(0, lim).forEach(function (y) {
      var list = by[y];
      html += '<section class="row"><h3>' + esc(y) + ' <small>' + list.length + '</small>' + (list.length > 20 ? '<button class="btn ghost sm rowall" data-act="animeYear" data-arg="' + esc(y) + '">Ver todo ›</button>' : '') + '</h3><div class="strip">' +
        list.slice(0, 20).map(function (it, i) { return card(it, 'poster', i); }).join('') +
        (list.length > 20 ? '<button class="card poster f seeall" data-act="animeYear" data-arg="' + esc(y) + '"><div class="th"><b>Ver todo ›</b><span>' + list.length + ' títulos</span></div></button>' : '') + '</div></section>';
    });
    if (years.length > lim) html += '<button class="btn ghost more f" data-act="moreRows" data-arg="anime-y">Ver más años (' + (years.length - lim) + ')</button>';
    return html;
  };
  VIEWS.novelas = function () { return catalogView('novelas', 'Novelas', S.novelas || []); };
  VIEWS.novelas.after = function () { setTimeout(function () { tmdbClassify(S.novelas || []); }, 1500); };
  VIEWS.kdrama = function () {
    var all0 = S.items.filter(function (i) { return i.kdrama && i.type !== 'live'; });
    MV._fbarPre = typeBtns('kdrama', all0);
    return catalogView('kdrama', 'Doramas', byType('kdrama', all0));
  };
  /** Infantil (perfiles de adultos): películas y series para niños, sin anime. */
  VIEWS.infantil = function () {
    return catalogView('infantil', 'Infantil', S.items.filter(function (i) {
      if (i.type === 'live' || i.anime || i.adult || i.doc) return false;
      return !!(i.kids || (i.age != null && i.age <= 7 && i.learnedKids) || (i.animated && i.age != null && i.age <= 13));
    }));
  };
  /** Contenido +18 (solo desde Utilidades, con PIN). */
  // ---------- Carátulas +18: imagen sacada del propio video cuando la lista no trae carátula ----------
  var ADTQ = [], adBusy = 0, adSeen = {}, ACT_EXTRA = {};
  function adultThumbCan(it) { return MV.native && it && it.url && it.type !== 'live' && it.type !== 'series' && !/\.m3u8?(\?|$)/i.test(it.url) && !/^yt:/.test(it.url); }
  MV.adultThumbWant = function (it, force) {
    if (!adultThumbCan(it)) return;
    var t = MV.thumbs()[it.key];
    if (!force && (adSeen[it.key] || (t && (t.u || Date.now() - (t.fail || 0) < 7 * 864e5)) || (it.poster && !it._posterBad) || (P.covers && P.covers[it.key]))) return;
    adSeen[it.key] = 1; ADTQ.push(it); adPump();
  };
  MV.adultImgFail = function (el) {
    var k = el.getAttribute('data-k'), it = S.byKey[k] || MV.reg[k];
    var t = MV.thumbs()[k];
    if (t && t.u && el.getAttribute('src') === t.u) { delete MV.thumbs()[k]; MV.saveThumbs(); }
    if (it) { it._posterBad = 1; MV.adultThumbWant(it); }
    var sp = document.createElement('span'); sp.className = 'mono ad'; sp.innerHTML = '<i>' + esc(it ? (MV.cleanTitle(it.name) || it.name) : '') + '</i><em>+18</em>';
    el.replaceWith(sp);
  };
  function adPump() {
    while (adBusy < 2 && ADTQ.length) {
      var it = ADTQ.shift();
      if (!MV.adultOk() || (view.name !== 'adult' && view.name !== 'detail')) { ADTQ = []; adSeen = {}; return; }
      adBusy++;
      (function (it) {
        MV.call('videoFrame', [it.url, JSON.stringify({ 'User-Agent': it.ua || '', Referer: it.ref || '' }), 0.15]).then(function (u) {
          MV.thumbs()[it.key] = { u: u, at: Date.now() }; MV.saveThumbs(); adPaint(it);
        }).catch(function () {
          MV.thumbs()[it.key] = { fail: Date.now() }; MV.saveThumbs();
        }).then(function () { adBusy--; adPump(); });
      })(it);
    }
  }
  function adPaint(it) {
    var u = MV.poster(it); if (!u) return;
    Array.prototype.forEach.call(document.querySelectorAll('[data-key="' + (window.CSS && CSS.escape ? CSS.escape(it.key) : it.key) + '"] .th, #ps'), function (th) {
      if (th.id === 'ps' && MV._detailKey !== it.key) return;
      var old = th.querySelector('img, .mono');
      var im = document.createElement('img'); im.referrerPolicy = 'no-referrer'; im.src = u; im.alt = ''; im.setAttribute('data-k', it.key); im.setAttribute('onerror', 'MV.adultImgFail(this)');
      if (old) old.replaceWith(im); else th.insertBefore(im, th.firstChild);
    });
  }
  /** Cambiar la carátula de un título +18: otra imagen del video, una dirección de imagen o volver a la original. */
  MV.adultCoverMenu = function (key) {
    var it = S.byKey[key] || MV.reg[key]; if (!it) return;
    var t = MV.thumbs()[key], mine = (P.covers && P.covers[key]) || (t && t.m);
    MV.modal('<h2>Carátula</h2><p class="muted" style="margin-top:-4px">' + esc(MV.cleanTitle(it.name) || it.name) + '</p><div class="btns" style="flex-direction:column;align-items:stretch">' +
      (adultThumbCan(it) ? '<button class="btn f" data-act="adCoverFrame" data-arg="' + esc(key) + '" data-autofocus>Otra imagen del video</button>' : '') +
      '<button class="btn ghost f" data-act="adCoverUrl" data-arg="' + esc(key) + '">Usar una imagen de internet (dirección)</button>' +
      (mine ? '<button class="btn ghost f" data-act="adCoverReset" data-arg="' + esc(key) + '">Volver a la original</button>' : '') +
      '<button class="btn ghost f" data-act="confirmNo">Cancelar</button></div><p class="muted" style="font-size:13px">Las imágenes del video se guardan solo en este equipo.</p>');
  };
  var adFrameN = {};
  function adRefresh(key) { var it = S.byKey[key] || MV.reg[key]; if (!it) return; if (view.name === 'detail') { var ps = document.getElementById('ps'); if (ps) ps.innerHTML = posterImg([MV.poster(it)], it.name); } adPaint(it); }
  Object.assign(ACT_EXTRA, {
    adultCover: function (k) { MV.adultCoverMenu(k); },
    adCoverFrame: function (k) {
      var it = S.byKey[k] || MV.reg[k]; if (!it) return;
      var steps = [0.3, 0.5, 0.7, 0.85, 0.1, 0.4, 0.6], at = steps[(adFrameN[k] = ((adFrameN[k] || 0) + 1)) % steps.length];
      MV.closeModal(true); MV.toast('Sacando una imagen del video…');
      MV.call('videoFrame', [it.url, JSON.stringify({ 'User-Agent': it.ua || '', Referer: it.ref || '' }), at]).then(function (u) {
        if (P.covers) delete P.covers[k];
        MV.thumbs()[k] = { u: u, m: 1, at: Date.now() }; MV.saveThumbs(); MV.savePrefs(); adRefresh(k); MV.toast('Carátula actualizada · repite para ver otra');
      }).catch(function (e) { MV.toast((e && e.message) || 'No se pudo sacar una imagen de este video', 5000); });
    },
    adCoverUrl: function (k) {
      MV.closeModal(true);
      MV.modal('<h2>Imagen de internet</h2><label class="field">Dirección de la imagen<input class="in f" id="adUrl" placeholder="https://…/portada.jpg" autocomplete="off" inputmode="url" data-autofocus></label><div class="btns"><button class="btn f" data-act="adCoverUrlOk" data-arg="' + esc(k) + '">Usar</button><button class="btn ghost f" data-act="confirmNo">Cancelar</button></div>');
    },
    adCoverUrlOk: function (k) {
      var u = ((document.getElementById('adUrl') || {}).value || '').trim();
      if (!/^https?:\/\/\S+$/i.test(u)) { MV.toast('Escribe una dirección que empiece por http'); return; }
      P.covers = P.covers || {}; P.covers[k] = u; MV.savePrefs(); MV.closeModal(true); adRefresh(k); MV.toast('Carátula actualizada');
    },
    adCoverReset: function (k) {
      if (P.covers) delete P.covers[k]; var t = MV.thumbs()[k]; if (t && t.m) delete MV.thumbs()[k];
      MV.saveThumbs(); MV.savePrefs(); MV.closeModal(true); adRefresh(k); var it = S.byKey[k] || MV.reg[k]; if (it) { adSeen[k] = 0; MV.adultThumbWant(it); } MV.toast('Carátula original');
    }
  });
  function adultItems() { return MV.adultOk() ? S.items.filter(function (i) { return i.adult; }) : []; }
  VIEWS.adult = function () {
    if (!MV.adultOk()) return top('Adultos') + '<div class="empty glass"><h2>Contenido bloqueado</h2><p class="muted">Ábrelo desde Utilidades con el PIN.</p><div class="btns" style="justify-content:center"><button class="btn f" data-act="adultOpen" data-autofocus>Ingresar PIN</button></div></div>';
    var all = adultItems();
    var head = top('Adultos', '<button class="pill f" data-act="adultLock">' + IC.lock.replace('<svg', '<svg width="18" height="18"') + 'Bloquear</button>') +
      '<p class="muted" style="margin:0 0 12px">Se bloquea solo a los 30 minutos, al salir de la app o al tocar Bloquear.</p>';
    if (!all.length) return head + '<div class="empty glass"><h2>No hay contenido +18 en tus listas</h2></div>';
    // Buscador y filtros propios de esta sección (no aparecen en el buscador general)
    var q = MV.norm(ADQ.trim()), groups = {};
    all.forEach(function (i) { var g = (i.group || '').trim(); if (g && (ADT === 'all' || (ADT === 'live') === (i.type === 'live'))) groups[g] = (groups[g] || 0) + 1; });
    var gnames = Object.keys(groups).sort(function (a, b) { return groups[b] - groups[a]; }).slice(0, 40);
    if (ADG && !groups[ADG]) ADG = '';
    var list = all.filter(function (i) {
      return (ADT === 'all' || (ADT === 'live') === (i.type === 'live')) && (!ADG || (i.group || '').trim() === ADG) && (!q || MV.norm(i.name || '').indexOf(q) >= 0 || MV.norm(i.group || '').indexOf(q) >= 0);
    });
    if (ADS === 'az') list = list.slice().sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
    else if (ADS === 'new') list = list.slice().sort(function (a, b) { return (b.added || 0) - (a.added || 0); });
    // Lo de addons que ya se sabe que no tiene enlaces no se muestra; lo que se ve se va revisando solo
    var dead = 0, per = {};
    // Si de un addon ya se revisaron varios y ninguno tiene enlace (p. ej. solo da torrents), se esconde todo lo de ese addon
    list.forEach(function (i) { if (!i.st || i.url || !MV.stLinked) return; var p = per[i.st.list] = per[i.st.list] || { ok: 0, no: 0 }; if (MV.stNoLinks(i)) p.no++; else if (MV.stLinked(i) === true) p.ok++; });
    list = list.filter(function (i) {
      if (!i.st || i.url) return true;
      if (MV.stNoLinks && MV.stNoLinks(i)) { dead++; return false; }
      var p = per[i.st.list]; if (p && p.no >= 6 && !p.ok && MV.stLinked(i) !== true) { dead++; return false; }
      return true;
    });
    var live = list.filter(function (i) { return i.type === 'live'; }), vod = list.filter(function (i) { return i.type !== 'live'; });
    var chk = {}, nchk = 0; vod.slice(0, (limits['adult-vod'] || 60) + 20).forEach(function (i) { if (i.st && !i.url && MV.stLinked && MV.stLinked(i) === undefined) { chk[i.key] = 1; nchk++; } });
    if (nchk && MV.stCheckLinks) { MV._stPrio = chk; clearTimeout(MV._adChk); MV._adChk = setTimeout(function () { MV.stCheckLinks(chk); }, 800); }
    if (dead || nchk) head += '<p class="muted" style="margin:-4px 0 10px;font-size:13px">' + (nchk ? 'Revisando cuáles tienen enlace… ' : '') + (dead ? dead + ' sin enlace ocultos.' : '') + '</p>';
    var nLive = all.filter(function (i) { return i.type === 'live'; }).length, nVod = all.length - nLive;
    var bar = '<div class="chips" style="align-items:center">' +
      [['all', 'Todo', all.length], ['live', 'Canales', nLive], ['vod', 'Películas y series', nVod]].filter(function (t) { return t[0] === 'all' || t[2]; }).map(function (t) { return '<button class="chip f' + (ADT === t[0] ? ' on' : '') + '" data-act="adultType" data-arg="' + t[0] + '">' + t[1] + ' <small>' + t[2] + '</small></button>'; }).join('') +
      [['', 'Orden de la lista'], ['az', 'A–Z'], ['new', 'Recientes']].map(function (o) { return '<button class="chip f' + (ADS === o[0] ? ' on' : '') + '" data-act="adultSort" data-arg="' + o[0] + '">' + o[1] + '</button>'; }).join('') +
      '</div>' +
      (gnames.length > 1 ? '<div class="chips"><button class="chip f' + (!ADG ? ' on' : '') + '" data-act="adultGroup" data-arg="">Todas las categorías</button>' + gnames.map(function (g) { return '<button class="chip f' + (ADG === g ? ' on' : '') + '" data-act="adultGroup" data-arg="' + esc(g) + '">' + esc(g) + ' <small>' + groups[g] + '</small></button>'; }).join('') + '</div>' : '');
    head += secBox('adult', 'adultos');
    if (!list.length) return head + '<div id="secBody">' + bar + '<div class="empty glass"><h2>Nada con ese filtro</h2><p class="muted">Prueba otra palabra o quita los filtros.</p><div class="btns" style="justify-content:center"><button class="btn f" data-act="adultClear">Quitar filtros</button></div></div></div>';
    return head + '<div id="secBody">' + bar + (live.length ? '<h3 style="margin:8px 0">Canales <small class="muted">' + live.length + '</small></h3>' + grid(live, 'ch', 'adult-live') : '') +
      (vod.length ? '<h3 style="margin:18px 0 8px">Películas y series <small class="muted">' + vod.length + '</small></h3>' + grid(vod, 'poster', 'adult-vod') : '') + '</div>';
  };
  var ADQ = '', ADT = 'all', ADG = '', ADS = '';
  VIEWS.adult.after = function () {
    if (SECQ.adult != null && SECQ.adult !== ADQ) SECQ.adult = ADQ;
  };
  VIEWS.docs = function () { return catalogView('docs', 'Documentales', S.items.filter(function (i) { return i.doc && i.type !== 'live'; })); };

  // ---------- Ficha ----------
  var SEASEL = {};
  /** Ficha en el celular (maqueta aprobada): fondo grande, un botón principal y las acciones con ícono */
  function telDetail(it, prog, fav, img, facts) {
    var ta = function (act, at, ic, tx, cls) { return '<button class="ta f' + (cls || '') + '" data-act="' + act + '" ' + at + '>' + ic + '<span>' + tx + '</span></button>'; }, K = 'data-key="' + esc(it.key) + '"', R = 'data-arg="' + esc(it.key) + '"';
    var dl = it.type !== 'series' && A && A.dlStartVideo && it.url && !/\.m3u8|\/live\//i.test(it.url) ? MV.dlOf(it.key) : false;
    return '<div class="detail tdet"><button class="gs-back f" data-act="back" aria-label="Volver">' + BACK + '</button><div class="bd" id="bd"></div>' +
      '<div class="ps" style="--h:' + MV.hue(it.name) + '" id="ps">' + posterImg([img], it.name) + '</div>' +
      '<div class="info"><h1 id="mtitle">' + esc(MV.cleanTitle(it.name) || it.name) + '</h1>' +
      '<div class="facts" id="facts">' + facts.map(function (f) { return '<span class="pill">' + esc(f) + '</span>'; }).join('') + '</div>' +
      '<div class="btns">' + (it.type === 'series' ? '<span id="splay" style="display:contents"><button class="btn f" disabled>' + IC.play + 'Cargando capítulos…</button></span>' :
        prog ? '<button class="btn f" data-act="resume" ' + K + ' data-autofocus>' + IC.play + 'Continuar · ' + MV.fmtDur(prog.pos) + '</button><button class="btn ghost f" data-act="play" ' + K + '>Desde el inicio</button>'
          : '<button class="btn f" data-act="play" ' + K + ' data-autofocus>' + IC.play + 'Reproducir</button>') + '</div>' +
      '<div class="tas">' + ta('saveLater', K, MV.isSaved(it.key) ? IC.bookmarkFill : IC.bookmark, MV.isSaved(it.key) ? 'Guardado' : 'Mi lista') +
        ta('fav', K, fav ? IC.heartFill : IC.heart, 'Favorito', fav ? ' favon' : '') +
        (it.type !== 'live' && !it.adult ? ta('trailer', R, IC.trailer || IC.play, 'Tráiler') : '') +
        (dl !== false ? ta('dlItem', K, IC.download, dl ? dlLabel(dl) : 'Descargar') : '') +
        ta('langMenu', R, IC.settings, 'Audio') + (it.adult ? ta('adultCover', R, IC.search, 'Carátula') : '') + '</div>' +
      '<p id="plot" class="clamp">' + esc(it.plot || '') + '</p><button class="more f" id="plotMore" data-act="plotMore" hidden>Leer más</button>' +
      (it.type === 'series' ? '<div id="eps" class="eps"><div class="spinner"></div></div>' : '') +
      rateHtml(it) + '<div id="where"></div><div id="cast"></div><span class="badge" id="metaSrc">' + (it.ia ? 'DOMINIO PÚBLICO · INTERNET ARCHIVE' : '') + '</span></div></div>' +
      '<div id="related">' + relatedHtml(it) + '</div>';
  }
  var BACK = MV.BACKI = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
  VIEWS.detail = function (key) {
    var it = S.byKey[key] || MV.reg[key];
    if (!it) return top('Ficha') + '<p class="muted">Este contenido ya no está en tus listas.</p>';
    if (MV.isKids() && !MV.kidsOk(it)) return top('No disponible') + '<div class="empty glass"><h2>Esto no es para niños</h2><p class="muted">Pide a un adulto que cambie de perfil.</p><div class="btns" style="justify-content:center"><button class="btn f" data-act="nav" data-arg="kids" data-autofocus>Volver al inicio</button></div></div>';
    reg(it); MV._detailKey = it.key; if (it.adult && !MV.poster(it)) MV.adultThumbWant(it, false);
    var prog = MV.progressOf(it.key), fav = MV.isFav(it.key), img = MV.poster(it);
    var facts = [it.year, it.type === 'series' ? 'Serie' : 'Película', it.group, it.rating ? '★ ' + it.rating : ''].concat((it.genres || []).map(D.genreName)).filter(Boolean);
    if (MV.tel()) return telDetail(it, prog, fav, img, facts);
    return '<div class="detail"><div class="bd" id="bd"></div>' +
      '<div class="ps" style="--h:' + MV.hue(it.name) + '" id="ps">' + posterImg([img], it.name) + '</div>' +
      '<div class="info"><span class="badge" id="metaSrc">' + (it.ia ? 'DOMINIO PÚBLICO · INTERNET ARCHIVE' : '') + '</span>' +
      '<h1 id="mtitle">' + esc(MV.cleanTitle(it.name) || it.name) + '</h1>' +
      '<div class="facts" id="facts">' + facts.map(function (f) { return '<span class="pill">' + esc(f) + '</span>'; }).join('') + '</div>' +
      '<p id="plot" class="clamp">' + esc(it.plot || '') + '</p><button class="more f" id="plotMore" data-act="plotMore" hidden>Leer más</button>' + rateHtml(it) + '<div id="where"></div><div id="cast"></div>' +
      '<div class="btns">' + (it.type === 'series' ? '<span id="splay" style="display:contents"><button class="btn f" disabled>' + IC.play + 'Cargando capítulos…</button></span>' :
        (prog ? '<button class="btn f" data-act="resume" data-key="' + esc(it.key) + '" data-autofocus>' + IC.play + 'Continuar · ' + MV.fmtDur(prog.pos) + '</button><button class="btn ghost f" data-act="play" data-key="' + esc(it.key) + '">Desde el inicio</button>'
          : '<button class="btn f" data-act="play" data-key="' + esc(it.key) + '" data-autofocus>' + IC.play + 'Reproducir</button>')) +
      (it.type !== 'series' && A && A.dlStartVideo && it.url && !/\.m3u8|\/live\//i.test(it.url) ? (function () { var d = MV.dlOf(it.key); return '<button class="btn ghost f" data-act="dlItem" data-key="' + esc(it.key) + '">' + IC.download + (d ? dlLabel(d) : 'Descargar') + '</button>'; })() : '') +
      '<button class="btn ghost f" data-act="saveLater" data-key="' + esc(it.key) + '">' + (MV.isSaved(it.key) ? IC.bookmarkFill + 'Guardado' : IC.bookmark + 'Mi lista') + '</button>' +
      '<button class="btn ghost f' + (fav ? ' favon' : '') + '" data-act="fav" data-key="' + esc(it.key) + '">' + (fav ? IC.heartFill : IC.heart) + (fav ? 'En favoritos' : 'Favorito') + '</button>' +
      (it.type !== 'live' && !it.adult ? '<button class="btn ghost f" data-act="trailer" data-arg="' + esc(it.key) + '">' + (IC.trailer || '') + 'Tráiler</button>' : '') +
      '<button class="btn ghost f" data-act="langMenu" data-arg="' + esc(it.key) + '">Audio y subtítulos</button>' +
      (it.adult ? '<button class="btn ghost f" data-act="adultCover" data-arg="' + esc(it.key) + '">Carátula</button>' : '') +
      '</div>' +
      (it.type === 'series' ? '<div id="eps" class="eps"><div class="spinner"></div></div>' : '') + '</div></div>' +
      '<div id="related">' + relatedHtml(it) + '</div>';
  };
  /** Tu calificación (1 a 5 estrellas), se guarda en tu perfil y se sincroniza. */
  function rateHtml(it) {
    var v = MV.myRate ? MV.myRate(it.key) : 0;
    return '<div class="rate"><span>Tu calificación</span>' + [1, 2, 3, 4, 5].map(function (n) { return '<button class="rstar f' + (n <= v ? ' on' : '') + '" data-act="rate" data-key="' + esc(it.key) + '" data-arg="' + n + '" aria-label="' + n + ' estrellas">' + (n <= v ? IC.starFill : IC.star) + '</button>'; }).join('') + (v ? '<small>' + ['', 'No me gustó', 'Regular', 'Buena', 'Muy buena', '¡Excelente!'][v] + '</small>' : '') + '</div>';
  }
  /** Relacionadas: misma saga, mismos géneros (de la ficha), misma categoría o plataforma y años cercanos. */
  function relatedOf(it) {
    var pool = MV.visible(it.type === 'series' ? S.series : S.movies);
    var g = it.genres || [], grp = catOf(it), y = +itemYear(it) || 0;
    var me = MV.norm(MV.cleanTitle(it.name)), w = me.split(' ').filter(function (x) { return x.length > 2; }).slice(0, 2).join(' ');
    var scored = [];
    pool.forEach(function (o) {
      if (o.key === it.key) return;
      var on = MV.norm(MV.cleanTitle(o.name)); if (on === me) return;
      var sc = 0;
      if (w.length > 4 && on.indexOf(w) === 0) sc += 8;                        // misma saga: "Toy Story", "Rápidos y furiosos"…
      var shared = (o.genres || []).filter(function (x) { return g.indexOf(x) >= 0; }).length; sc += shared * 3;
      if (grp && grp !== 'Otras' && catOf(o) === grp) sc += 2;
      if (it.platform && o.platform === it.platform) sc += 2;
      if (it.anime && o.anime) sc += 4; if (it.kdrama && o.kdrama) sc += 4; if (it.doc && o.doc) sc += 4;
      var oy = +itemYear(o) || 0; if (y && oy && Math.abs(oy - y) <= 3) sc += 1;
      if (+o.rating >= 7) sc += 0.5;
      if (sc >= 3) scored.push({ o: o, sc: sc + ((o.key.length * 7) % 10) / 100 });
    });
    return scored.sort(function (a, b) { return b.sc - a.sc; }).slice(0, 20).map(function (x) { return x.o; });
  }
  function relatedHtml(it) {
    var rel = relatedOf(it);
    return rel.length ? row(it.type === 'series' ? 'Series relacionadas' : 'Películas relacionadas', rel, 'poster') : '';
  }
  /** Sinopsis: más compacta, con "Leer más"; si viene en inglés se traduce al español. */
  function setPlot(txt) {
    var el = document.getElementById('plot'); if (!el) return;
    el.textContent = txt || '';
    plotMoreCheck();
    if (MV.looksEnglish(txt)) MV.trEs(txt).then(function (t) { if (t && el.isConnected && el.textContent === txt) { el.textContent = t; plotMoreCheck(); } });
  }
  function plotMoreCheck() {
    var el = document.getElementById('plot'), b = document.getElementById('plotMore'); if (!el || !b) return;
    requestAnimationFrame(function () { var open = !el.classList.contains('clamp'); b.hidden = !open && el.scrollHeight <= el.clientHeight + 2; b.textContent = open ? 'Leer menos' : 'Leer más'; });
  }
  function plotMore() { var el = document.getElementById('plot'); if (el) { el.classList.toggle('clamp'); plotMoreCheck(); } }
  VIEWS.detail.after = function (key) {
    var it = S.byKey[key] || MV.reg[key]; if (!it) return;
    // Reproducción instantánea: los enlaces de los addons se piden ya (película o el capítulo que sigue)
    if (MV.stremioPrefetch) setTimeout(function () {
      if (it.st && it.st.id && it.type !== 'series') MV.stremioPrefetch(it.st.type, it.st.id);
      else if (it.type === 'movie' && it.url) { var im = (it._meta && it._meta.imdb) || it.imdb; if (im) MV.stremioPrefetch('movie', im); else if ((S.lists || []).some(function (l) { return l.type === 'stremio'; })) setTimeout(function () { if (!document.getElementById('metaSrc')) return; imdbFor(it, 'movie', MV.cleanTitle(it.name)).then(function (id) { if (id) MV.stremioPrefetch('movie', id); }).catch(function () {}); }, 900); }
      else if (it.episodes && it.episodes.length) {
        // El que toca: después del último que se vio (o el primero)
        var nx = 0;
        it.episodes.forEach(function (ep, k) { var pr = MV.progressOf(it.key + '#' + ep.season + 'x' + ep.ep); if (pr) nx = pr.dur && pr.pos / pr.dur > 0.9 ? k + 1 : k; });
        var e = it.episodes[Math.min(nx, it.episodes.length - 1)];
        if (e && !e.url && e.stId) MV.stremioPrefetch('series', e.stId);
      }
    }, 30);
    setPlot(it.plot || '');
    // Si la ficha tarda mucho, no se queda en "Buscando ficha…" para siempre
    Promise.race([MV.meta(it), new Promise(function (r) { setTimeout(function () { r(null); }, 15000); })]).catch(function () { return null; }).then(function (m) {
      var src = document.getElementById('metaSrc'); if (!src) return;
      if (!m) {
        src.textContent = it.ia ? 'DOMINIO PÚBLICO · INTERNET ARCHIVE' : (S.prefs.tmdbKey || it.anime ? 'SIN FICHA EN LÍNEA' : 'AGREGA TU CLAVE DE TMDB EN AJUSTES PARA VER SINOPSIS');
        return;
      }
      it._meta = m;
      src.textContent = 'FICHA: ' + m.source;
      // Con los géneros de la ficha, las relacionadas salen más precisas
      var rb = document.getElementById('related'); if (rb) rb.innerHTML = relatedHtml(it);
      // Si TMDB solo tiene el título en chino, japonés, coreano… se deja el que ya se ve (en español o inglés)
      var nl = /[\u0400-\u04FF\u0590-\u06FF\u0E00-\u0E7F\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]/;
      document.getElementById('mtitle').textContent = m.title && !(nl.test(m.title) && !nl.test(it.name || '')) ? m.title : it.name;
      if (m.overview) setPlot(m.overview);
      var facts = [m.year, m.runtime, m.rating ? '★ ' + m.rating : ''].concat(m.genres || []).filter(Boolean);
      document.getElementById('facts').innerHTML = facts.map(function (f) { return '<span class="pill">' + esc(f) + '</span>'; }).join('');
      var cb = document.getElementById('cast');
      if (cb && m.people && m.people.length) cb.innerHTML = '<div class="castlbl"><b>REPARTO</b>' + (m.creator ? '<span>' + (it.type === 'series' ? 'Creada por ' : 'Dirigida por ') + esc(m.creator) + '</span>' : '') + '</div>' +
        '<div class="castrow">' + m.people.map(function (c) { return '<button class="castp f" data-act="castFind" data-arg="' + esc(c.n) + '"><span class="ph" style="--h:' + MV.hue(c.n) + '">' + (c.img ? '<img loading="lazy" src="' + esc(c.img) + '" alt="" onerror="this.remove()">' : '') + '<i>' + esc(c.n.split(' ').map(function (w) { return w[0]; }).slice(0, 2).join('')) + '</i></span><b>' + esc(c.n) + '</b><small>' + esc(c.ch) + '</small></button>'; }).join('') + '</div>';
      else if (cb && m.cast && m.cast.length) cb.innerHTML = '<p class="muted">Reparto: ' + esc(m.cast.join(', ')) + '</p>';
      if (it.type === 'series' && m.tmdbId) { it._tvId = m.tmdbId; if (MV._epsRender) MV._epsRender(); }
      if (m.tmdbId && P.saKey && MV.whereToWatch) MV.whereToWatch(it.type === 'series' ? 'tv' : 'movie', m.tmdbId).then(function (opts) {
        var wb = document.getElementById('where'); if (!wb || !opts || !opts.length) return;
        var lbl = { subscription: 'Suscripción', free: 'Gratis', rent: 'Alquiler', buy: 'Compra', addon: 'Canal adicional' };
        wb.innerHTML = '<div class="castlbl"><b>DÓNDE VERLO</b><span>' + esc((P.saCountry || 'co').toUpperCase()) + ' · Streaming Availability</span></div><div class="where">' +
          opts.map(function (o) { return '<button class="wsvc f" data-act="openSa" data-arg="' + esc(o.link) + '">' + (o.logo ? '<img src="' + esc(o.logo) + '" alt="" onerror="this.remove()">' : '') + '<b>' + esc(o.name) + '</b><small>' + esc(lbl[o.type] || o.type) + (o.price ? ' · ' + esc(o.price) : '') + (o.quality ? ' · ' + esc(String(o.quality).toUpperCase()) : '') + '</small></button>'; }).join('') + '</div>';
      });
      if (m.backdrop) document.getElementById('bd').style.backgroundImage = 'url("' + m.backdrop + '")';
      // Carátula: la elegida por ti, luego la de TMDB y luego la de la lista (si alguna no carga, pasa a la siguiente)
      if (!(P.covers && P.covers[it.key])) { var ps = document.getElementById('ps'); if (ps) ps.innerHTML = posterImg(it.poster ? [it.poster, m.poster, m.posters && m.posters[0]] : [m.poster, m.posters && m.posters[0]], it.name); }
      if (m.poster && !it.poster) it.poster = m.poster;
      // La carátula de la lista es la que corresponde a ese archivo; la de la ficha puede ser de otra película con el mismo nombre
    });
    if (it.type === 'series') {
      // Si en segundo plano llegan capítulos nuevos, la ficha se vuelve a dibujar sola
      MV.loadEpisodes(it, function () { if (view.name === 'detail' && view.arg === key) MV.rerender(); }).then(function (eps) {
        var box = document.getElementById('eps'); if (!box) return;
        if (eps.length && it.st && MV.stMarkAlive) MV.stMarkAlive(it);
        if (!eps.length) { if (it.st && MV.stMarkDead) MV.stMarkDead(it); box.innerHTML = '<p class="muted">No se encontraron episodios.</p>'; var sp0 = document.getElementById('splay'); if (sp0) sp0.innerHTML = ''; return; }
        eps.sort(function (a, b) { return a.season - b.season || a.ep - b.ep; });
        it.episodes = eps;
        // Botón principal: continúa el último capítulo visto (o el siguiente si ya lo terminó); si no, empieza por el primero
        (function () {
          var sp = document.getElementById('splay'); if (!sp) return;
          var li = -1, lt = 0;
          eps.forEach(function (e, i) { var pr = MV.progressOf(it.key + '#' + e.season + 'x' + e.ep); if (pr && (pr.ts || 1) >= lt) { lt = pr.ts || 1; li = i; } });
          var idx = 0, resume = false, lbl = 'Reproducir';
          if (li >= 0) {
            var pr = MV.progressOf(it.key + '#' + eps[li].season + 'x' + eps[li].ep);
            if (pr && pr.dur && pr.pos / pr.dur > 0.9 && li + 1 < eps.length) { idx = li + 1; lbl = 'Siguiente'; }
            else { idx = li; resume = true; lbl = 'Continuar'; }
          }
          var e0 = eps[idx];
          sp.innerHTML = '<button class="btn f" data-act="' + (resume ? 'resumeEp' : 'playEp') + '" data-key="' + esc(it.key) + '" data-arg="' + idx + '">' + IC.play + lbl + ' · T' + e0.season + ' E' + e0.ep + '</button>';
        })();
        var seasons = {}; eps.forEach(function (e) { (seasons[e.season] = seasons[e.season] || []).push(e); });
        var keys = Object.keys(seasons).sort(function (a, b) { return a - b; });
        // Temporada inicial: la del último episodio que viste, si no la primera
        var cur = keys[0], last = 0;
        eps.forEach(function (e) { var pr = MV.progressOf(it.key + '#' + e.season + 'x' + e.ep); if (pr && (pr.ts || 0) >= last) { last = pr.ts || 1; cur = String(e.season); } });
        // La temporada que elegiste se mantiene aunque la ficha se vuelva a dibujar (antes saltaba sola a la 1)
        if (SEASEL[it.key] && keys.indexOf(SEASEL[it.key]) >= 0) cur = SEASEL[it.key];
        var tm = {}, absInfo = null, absTried = false, allInfo = null, allTried = false;
        // Anime: cada parte (cour) suele venir como "temporada 1" de otra ficha, y TMDB la numera distinto.
        // Ahí la descripción se busca por fecha de emisión; si no se puede, se usa la de la propia fuente (nunca la de otro capítulo).
        var isAnimeIt = /^(kitsu|mal|anilist|anidb)[:_]/i.test((it.st && it.st.id) || '') || it.genre && /anim/i.test(it.genre) && /japon|anime/i.test((it.group || '') + ' ' + (it.genre || '')) || /anime/i.test(it.group || '');
        var hasDates = eps.some(function (e) { return e.date; });
        function dayDiff(a, b) { return Math.abs((Date.parse(a) - Date.parse(b)) / 86400e3); }
        function epInfo(e, info) {
          if (e.date && allInfo && allInfo.length) {
            var best = null, bd = 2;
            allInfo.forEach(function (x) { if (x.date) { var d = dayDiff(x.date, e.date); if (d < bd) { bd = d; best = x; } } });
            if (best) return best;
            if (isAnimeIt) return {};
          }
          if (isAnimeIt) {
            var listLen = (seasons[cur] || []).length;
            if (absInfo && listLen > info.length + 2) return absInfo[(+e.ep) - 1] || {};
            if (Math.abs(listLen - info.length) > 1) return {};   // otra cantidad de capítulos: la numeración no coincide
          }
          var t = info.filter(function (x) { return x.ep === +e.ep; })[0] || {};
          if (!t.name && absInfo) t = absInfo[(+e.ep) - 1] || {};
          return t;
        }
        // Sin imagen del capítulo: se usa el fondo o la carátula de la serie
        var fbImg = (it._meta && (it._meta.backdrop || it._meta.poster)) || MV.poster(it) || '';
        function render(focusChip) {
          fbImg = (it._meta && (it._meta.backdrop || it._meta.poster)) || fbImg;
          var list = seasons[cur] || [], seen = 0, dlMap = {};
          MV.dlList().forEach(function (d) { dlMap[d.key] = d; });
          list.forEach(function (e) { var pr = MV.progressOf(it.key + '#' + e.season + 'x' + e.ep); if (pr && pr.dur && pr.pos / pr.dur > 0.9) seen++; });
          var info = tm[cur] || [];
          box.innerHTML = (keys.length > 1 ? '<div class="seasons">' + keys.map(function (k) { return '<button class="chip f' + (k === cur ? ' on' : '') + '" data-act="season" data-arg="' + k + '">Temporada ' + k + '</button>'; }).join('') + '</div>' : '') +
            '<h3 class="sh">Temporada ' + cur + ' <small>' + list.length + ' episodios' + (seen ? ' · ' + seen + ' vistos' : '') + '</small></h3>' +
            list.map(function (e) {
              var k = it.key + '#' + e.season + 'x' + e.ep, pr = MV.progressOf(k), t = epInfo(e, info);
              var still = isAnimeIt ? (e.img || t.still || '') : (t.still || e.img || ''), ov = isAnimeIt ? (e.plot || t.overview || '') : (t.overview || e.plot || '');
              var pct = pr && pr.dur ? Math.round(pr.pos / pr.dur * 100) : 0, done = pct > 90;
              // "Dragon Ball Super - S01E01 - ¡El gran premio…" → "¡El gran premio…"
              var raw = String(e.title || '').replace(/^.*?\bS\d{1,2}\s*E\d{1,4}\b\s*[-–:.]?\s*/i, '').trim();
              var name = /^(episodio|episode|cap[ií]tulo|ep\.?)?\s*\d+$/i.test(raw) || !raw ? (t.name || raw) : raw;
              var dl = dlMap[k], canDl = A && A.dlStartVideo && e.url && !/\.m3u8/i.test(e.url);
              return '<div class="eprow"><button class="ep2 f" data-act="playEp" data-key="' + esc(it.key) + '" data-arg="' + eps.indexOf(e) + '"><span class="n">' + e.ep + '</span>' +
                '<span class="st' + (still ? '' : ' fb') + '" style="--h:' + MV.hue(it.name) + (still || !fbImg ? '' : ';--fb:url(&quot;' + esc(fbImg) + '&quot;)') + '">' + (still ? '<img loading="lazy" src="' + esc(still) + '" alt="" onerror="this.parentNode.classList.add(\'fb\');this.remove()">' : '') + (done ? '<em>✓ Visto</em>' : '') + (pct && !done ? '<u style="width:' + pct + '%"></u>' : '') + '</span>' +
                '<span class="tx"><b>' + esc(name || ('Episodio ' + e.ep)) + (t.runtime ? ' <small>' + t.runtime + ' min</small>' : '') + '</b>' + (ov ? '<span>' + esc(ov) + '</span>' : '') + '</span></button>' +
                (canDl ? '<button class="epdl f' + (dl ? ' on' : '') + '" data-act="dlEp" data-key="' + esc(it.key) + '" data-arg="' + eps.indexOf(e) + '" aria-label="Descargar" title="' + (dl ? esc(dlLabel(dl)) : 'Descargar para ver sin internet') + '">' + (dl && dl.status === 'done' ? '✓' : IC.download) + '</button>' : '') + '</div>';
            }).join('');
          if (focusChip) { var c = box.querySelector('.seasons .chip.on'); if (c) c.focus(); }
          // Sinopsis de capítulos en inglés (anime, addons): se traducen de a una, con caché
          var spans = Array.prototype.slice.call(box.querySelectorAll('.ep2 .tx > span, .ep2 .tx > b'));
          (function trNext() {
            var sp = spans.shift(); if (!sp || !sp.isConnected) return;
            var node = sp.tagName === 'B' ? sp.firstChild : sp, txt = node && node.textContent;
            if (!txt || !MV.looksEnglish(txt, sp.tagName === 'B')) return trNext();
            MV.trEs(txt).then(function (t) { if (t && node.isConnected && node.textContent === txt) node.textContent = t; trNext(); });
          })();
        }
        function rerender() {
          if (document.getElementById('eps') !== box) return;
          var f = document.activeElement, inBox = box.contains(f), idx = inBox ? [].indexOf.call(box.querySelectorAll('.f'), f) : -1; render(); if (idx >= 0) { var nf = box.querySelectorAll('.f')[idx]; if (nf) nf.focus({ preventScroll: true }); }
        }
        function fetchSeason() {
          if (!MV.tmdbSeason) return;
          // Anime (ficha de otra fuente): se busca la serie en TMDB solo para las imágenes de los capítulos
          if (!it._tvId) { if (!it._tvIdTried && MV.tmdbTvId) { it._tvIdTried = true; MV.tmdbTvId(it).then(function (id) { if (id) { it._tvId = id; fetchSeason(); } }); } return; }
          if (hasDates && !allTried && MV.tmdbAllEps) { allTried = true; MV.tmdbAllEps(it._tvId).then(function (all) { if (all && all.length) { allInfo = all; rerender(); } }); }
          if (tm[cur]) return;
          var want = cur;
          MV.tmdbSeason(it._tvId, want).then(function (d) {
            tm[want] = d || [];
            // La lista numera seguido (más capítulos que los de esa temporada en TMDB): se usan todos los de TMDB en orden
            if ((seasons[want] || []).length > tm[want].length + 2 && !absTried) { absTried = true; MV.tmdbAllEps(it._tvId).then(function (all) { if (all && all.length) { absInfo = all; rerender(); } }); }
            if (d) { if (cur === want && document.getElementById('eps') === box) { var f = document.activeElement, inBox = box.contains(f), idx = inBox ? [].indexOf.call(box.querySelectorAll('.f'), f) : -1; render(); if (idx >= 0) { var nf = box.querySelectorAll('.f')[idx]; if (nf) nf.focus({ preventScroll: true }); } } } });
        }
        MV._epsRender = function () { fetchSeason(); };
        MV._epsSeason = function (k) { cur = String(k); SEASEL[it.key] = cur; render(true); fetchSeason(); };
        render();
        fetchSeason();
        MV.focusFirst(document.querySelector('.main'));
      }).catch(function (e) { var box = document.getElementById('eps'); if (box) box.innerHTML = '<p class="muted">' + esc(e.message) + '</p>'; var sp = document.getElementById('splay'); if (sp) sp.innerHTML = ''; });
    }
  };

  // ---------- Teclado en pantalla para TV (QWERTY compacto) ----------
  /** Teclado pequeño para el control remoto. "target" es el id de la caja de texto que escribe. */
  // Teclado en pantalla: se pliega al bajar a los resultados y vuelve al enfocar la caja de texto
  document.addEventListener('focusin', function (e) {
    var t = e.target, kb = document.querySelector('.kbd2'); if (!kb || !t) return;
    if (kb.contains(t)) return;
    if (t.id && t.id === kb.dataset.v) kb.classList.remove('fold');
    else kb.classList.add('fold');
  });
  // ---------- Versión nativa (Android TV / celular): se le pasan listas, perfiles y control parental ----------
  function natW(x) {
    var pn = '';
    try { if (x.parent && MV.resolve) { var pr = MV.resolve(x.parent); pn = (pr && pr.name) || ''; } } catch (e) {}
    return { key: x.key || '', type: x.type || '', name: x.name || '', poster: x.poster || x.logo || '', url: x.url || '', ep: x.ep || '', pname: pn, pos: x.pos || 0, dur: x.dur || 0, ts: x.ts || 0, device: x.device || '' };
  }
  /** Lo que se vio en la versión de TV queda también en el Historial y Continuar viendo del celular */
  MV.natRecordPlay = function (o) {
    try {
      var it = (S.items || []).filter(function (i) { return i.url && i.url === o.url; })[0];
      if (!it && MV.resolve && o.key) it = MV.resolve(o.key);
      if (!it) return;
      MV.recordPlay(it, { position: o.pos || 0, duration: o.dur || 0, live: false });
    } catch (e) {}
  };
  function natPayload() {
    var P = S.prefs || {};   // las preferencias pueden cambiar después de arrancar (antes se mandaba la clave de TMDB vacía)
    var ls = (S.lists || []).filter(function (l) { return MV.listOn(l); }).map(function (l) { return { id: l.id, name: l.name, type: l.type || 'm3u', url: l.url || '', host: l.host || '', user: l.user || '', pass: l.pass || '', epg: l.epg || '', ua: l.ua || '' }; });
    return { lists: ls, tmdb: P.tmdbKey || '', ytKey: P.ytKey || '', streamKeys: P.streamKeys || {}, streamFavs: MV.load('streamFavs', { twitch: [], kick: [] }),
      favs: (function () { try { var f = MV.pdata().favs || {}; return Object.keys(f).map(function (k) { return f[k]; }).filter(function (x) { return x && !x.del && (x.type === 'movie' || x.type === 'series'); }).slice(0, 400).map(function (x) { return { key: x.key, name: x.name || '', type: x.type, year: String(x.year || '') }; }); } catch (e) { return []; } })(),
      games: (MV.load('roms', []) || []).slice(0, 3000).map(function (r) { var s = romSystem(r);
        var n = ((MV.coverName && MV.coverName(r)) || String(r.name || '').replace(/\.[^.]+$/, '')).replace(/[&*\/:`<>?\\|"]/g, '_');
        return { path: r.path, name: (MV.romTitle && MV.romTitle(r)) || (MV.cleanRomName && MV.cleanRomName(r.name)) || String(r.name || '').replace(/\.[a-z0-9]{1,5}$/i, ''), sys: s ? s.name : 'Otros', color: s ? s.color : '#6B7280',
          thumb: s && s.thumbs ? 'https://thumbnails.libretro.com/' + encodeURIComponent(s.thumbs) + '/Named_Boxarts/' + encodeURIComponent(n) + '.png' : '',
          // Lo que la versión de TV necesita para abrirlo sola (los casos especiales siguen pasando por aquí)
          nat: natGameSimple(r, s) ? { core: s.core, src: s.src || '', sys: s.id, exts: s.exts, shader: P.shader || 'default' } : undefined }; }),
      recentGames: (MV.load('recentGames', []) || []).slice(0, 20).map(function (r) { return r.path; }),
      gameSys: (function () { try { return D.SYSTEMS.filter(function (s) { return s.core && !s.extern && !s.ra && !s.port; }).map(function (s) { return { id: s.id, name: s.name, eng: gameEngine(s) }; }); } catch (e) { return []; } })(),
      pspEngine: P.pspEngine || '',
      // Historial y Continuar viendo del celular (mismo perfil) para la versión de TV
      hist: (function () { try { return (MV.pdata().history || []).slice(0, 80).map(natW); } catch (e) { return []; } })(),
      prog: (function () { try { var pr = MV.pdata().progress || {}; return Object.keys(pr).map(function (k) { return pr[k]; }).filter(function (x) { return x && x.dur > 0 && x.url; }).sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); }).slice(0, 40).map(natW); } catch (e) { return []; } })(),
      pid: S.pid || '', kidsGroups: P.kidsGroups || [], adultPin: (P.adult && P.adult.pin) || '',
      accent: (getComputedStyle(document.documentElement).getPropertyValue('--accent') || '').trim(), base: (getComputedStyle(document.documentElement).getPropertyValue('--base') || '').trim(),
      profiles: (S.profiles || []).map(function (p) { return { id: p.id, name: p.name, kids: !!p.kids, pin: p.pin || '', avatar: MV.avatarOf ? MV.avatarOf(p.avatar) : (p.avatar || '') }; }) };
  }
  // Listas que solo la app sabe leer (portales MAC, Stremio, plugins…): se pasan ya armadas
  function natImport(ls) {
    if (!A || !A.natImport) return;
    var NATIVE_T = { m3u: 1, url: 1, file: 1, xtream: 1, stremio: 1, '': 1 };   // los addons de Stremio los lee la versión de TV directo
    ls.filter(function (l) { return !NATIVE_T[l.type]; }).forEach(function (l) { natImportItems(l, (S.items || []).filter(function (i) { return i.list === l.id; })); });
  }
  function natGameSimple(r, s) {
    try {
      if (!s || s.extern || s.geolith || s.port || /^(gdrive|content):/.test(r.path || '') || /^(tar|gz)$/i.test(r.ext || '')) return false;
      if (s.id === 'neogeo' || s.id === 'arcade') return false;
      if (s.id === 'psp' && MV.pspEngine && MV.pspEngine() === 'ppsspp') return false;
      if (gameEngine(s) === 'retroarch') return false;
      return !!s.core;
    } catch (e) { return false; }
  }
  function natImportItems(l, items) {
      var its = (items || []).filter(function (i) { return i.type !== 'book'; }).map(function (i, n) {
        return { key: i.key, type: i.type, name: i.name, group: i.group, poster: i.poster || '', logo: i.logo || '', url: i.url || '', tvg: i.tvg || '', stk: i.stk || undefined, ord: n,
          episodes: i.type === 'series' ? (i.episodes || []).map(function (e) { return { season: e.season, ep: e.ep, title: e.title, url: e.url || '', stk: e.stk || undefined }; }) : undefined,
          st: i.st ? { id: i.st.id, type: i.st.type, ty: i.st.ty || '' } : undefined, base: i.st && l.url ? String(l.url).replace(/\/manifest\.json.*$/, '') : undefined };
      });
      if (!its.length) return;   // la app todavía no la ha cargado: se pasa la próxima vez
      for (var k = 0; k < its.length; k += 1500) A.natImport(l.id, JSON.stringify(its.slice(k, k + 1500)), k === 0, k + 1500 >= its.length);
  }
  // Con la versión de TV abierta la app no arma su catálogo: igual lee las listas que solo ella sabe leer y se las pasa (cada 6 horas)
  setTimeout(function natOthers() {
    if (!A || !A.natImport || !A.hasNative || !A.hasNative() || !MV.natLoadOthers || !S.lists) return;
    if (Date.now() - MV.load('natOthersAt', 0) < 6 * 3600e3) return;
    MV.natLoadOthers(natImportItems).then(function () { MV.save('natOthersAt', Date.now()); });
  }, 12000);
  // La versión nativa pide abrir una sección (Música, Lectura, Juegos…) con el mismo perfil
  MV.natGo = function (act, arg, pid) {
    (function w(n) {
      if (!(MV.ACT && S && S.profiles)) { if (n < 60) setTimeout(function () { w(n + 1); }, 300); return; }
      try {
        // Cambiar de perfil lleva al Inicio, y el Inicio devolvía a la nativa: por eso Juegos «se salía»
        MV._natGoing = true; clearTimeout(MV._natGoT);
        if (pid && S.pid !== pid && MV.ACT.pickProfile) MV.ACT.pickProfile(pid);
        setTimeout(function () { var f = MV.ACT[act]; if (f) f(arg || ''); MV._natGoT = setTimeout(function () { MV._natGoing = false; }, 1500); }, 350);
      } catch (e) {}
    })(0);
  };
  MV.natOpen = function () { var p = natPayload(); natImport(p.lists); A.openNative(JSON.stringify(p)); };
  // Se mantiene al día sola (listas, perfiles, PIN) para que la versión nativa abra directo
  var natLast = '';
  function natSync() {
    if (!A || !A.natSync || !S.lists || (A.hasNative && !A.hasNative())) return;   // la app de celular no trae la versión nativa
    var j = JSON.stringify(natPayload()); if (j === natLast) return; natLast = j; A.natSync(j);
  }
  if (MV.on) { MV.on('acct', function () { setTimeout(natSync, 1500); }); MV.on('profile', natSync); MV.on('catalog', MV.debounce(function () { natSync(); var day = MV.load('natImpAt', 0); if (Date.now() - day > 12 * 3600e3 && S.items && S.items.length) { MV.save('natImpAt', Date.now()); natImport(natPayload().lists); } }, 8000)); }
  setTimeout(natSync, 6000);
  MV.natSyncNow = function () { natLast = ''; natSync(); };   // la versión nativa lo pide al abrir
  MV.tvKbd = function (t, f) { return tvKbd(t, f); };
  function tvKbd(target, first) {
    var rows = ['1234567890', 'qwertyuiop', 'asdfghjklñ', 'zxcvbnm'];
    var k = function (c, n) { return '<button class="f"' + (first !== false && n === 'q' ? ' data-autofocus' : '') + ' data-act="kb" data-arg="' + esc(c) + '" data-v="' + target + '">' + esc(c.toUpperCase()) + '</button>'; };
    return '<div class="kbd2 glass" data-v="' + target + '">' + rows.map(function (r, ri) {
      return '<div class="kr">' + r.split('').map(function (c) { return k(c, c); }).join('') +
        (ri === 3 ? '<button class="f w2" data-act="kbDel" data-v="' + target + '" aria-label="Borrar letra">⌫</button>' : '') + '</div>';
    }).join('') +
      '<div class="kr">' + (voiceOk() ? '<button class="f w2 mic" data-act="kbVoice" data-v="' + target + '" aria-label="Buscar por voz">' + IC.mic + '</button>' : '') + '<button class="f w3" data-act="kbClear" data-v="' + target + '">Limpiar</button><button class="f ' + (voiceOk() ? 'w4' : 'w5') + '" data-act="kb" data-arg=" " data-v="' + target + '">Espacio</button><button class="f w3 go" data-act="kbGo" data-v="' + target + '">Listo</button></div></div>';
  }
  /** Escribe en la caja indicada (el buscador general busca mientras escribes). */
  var kbT = null;
  // ---------- Dictado por voz (micrófono del teclado y del buscador) ----------
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  function voiceOk() { return !!((A && A.voiceInput) || SR); }
  MV.voiceText = function (target, t) {
    t = String(t || '').trim(); if (!t) return;
    var i = document.getElementById(target); if (!i) return;
    if (target === 'searchIn') searchDone = false;
    kbSet(target, function () { return t; });
    if (target !== 'searchIn') { i.dispatchEvent(new Event('input', { bubbles: true })); }
    else { clearTimeout(kbT); showResults(); saveRecent(t); }
    MV.toast('«' + t + '»', 1800);
  };
  function voiceStart(target) {
    if (A && A.voiceInput) { A.voiceInput(target); return; }
    if (!SR) return MV.toast('Este navegador no permite dictar');
    try {
      var r = new SR(); r.lang = 'es-CO'; r.interimResults = false; r.maxAlternatives = 1;
      MV.toast('Habla ahora…', 4000);
      r.onresult = function (e) { MV.voiceText(target, e.results[0][0].transcript); };
      r.onerror = function (e) { MV.toast(e.error === 'not-allowed' ? 'Permite el micrófono para dictar' : 'No te escuché, intenta otra vez'); };
      r.start();
    } catch (e) { MV.toast('No se pudo usar el micrófono'); }
  }
  MV.voiceStart = voiceStart;
  function kbSet(target, fn) {
    var i = document.getElementById(target); if (!i) return;
    i.value = fn(i.value || '');
    // Buscar espera una pausa corta entre letras (en TV box lentos cada búsqueda trababa el teclado)
    if (target === 'searchIn') { query = i.value; clearTimeout(kbT); kbT = setTimeout(showResults, MV.lite ? 420 : MV.device.tv ? 300 : 220); saveRecentLater(query); MV.save('lastQuery', query); }
    else if (target === 'ytmIn' || target === 'ytIn' || target === 'musicIn') { /* se busca con Listo */ }
  }

  // ---------- Buscar ----------
  var query = MV.load('lastQuery', '') || '';   // lo último que buscaste sigue ahí al volver (aunque cierres la app)
  // ---------- Buscador: relevancia, tolerante a errores y por tipo ----------
  var SIDX = { size: -1, rows: [] }, searchType = 'all', SEARCH_LIM = 60;
  var SRCH = {}, VISC = {}, FUZZY = true, GENC = {};
  /** Qué títulos puede ver este perfil (se recalcula solo si cambian las listas, el perfil o los filtros). */
  function visibleMap() {
    var k = [S.pid, MV.isKids(), !!P.latOnly, P.hideUnreleased !== false, MV.adultOk ? MV.adultOk() : 0, P.stOnlyLinked ? (MV._stLinkV || 0) : -1, MV._showHidden ? 1 : 0].join('|');
    if (VISC.ref === S.items && VISC.k === k) return VISC.map;
    var m = {}; MV.visible(S.items).forEach(function (i) { m[i.key] = 1; });
    VISC = { ref: S.items, k: k, map: m };
    return m;
  }
  function searchIndex() {
    if (SIDX.size === S.items.length && SIDX.ref === S.items) return SIDX.rows;
    SIDX.rows = S.items.map(idxRow);
    SIDX.size = S.items.length; SIDX.ref = S.items;
    return SIDX.rows;
  }
  function idxRow(i) {
    var title = MV.norm(MV.cleanTitle(i.name) || i.name);
    return { it: i, title: title, words: title.split(' '), extra: MV.norm([i.name, i.group, i.year, (i.genres || []).map(D.genreName).join(' '), i.platform ? D.platformName(i.platform) : ''].join(' ')) };
  }
  /** El mismo índice, armado en pedazos para no trabar el control en TV box. */
  function searchIndexBg() {
    var items = S.items, rows = new Array(items.length);
    if (SIDX.ref === items && SIDX.size === items.length) return;
    MV.chunked([items], function (it, i) { rows[i] = idxRow(it); }).then(function () {
      if (S.items !== items || SIDX.ref === items) return;
      SIDX.rows = rows; SIDX.size = items.length; SIDX.ref = items;
      visibleMap();
    });
  }
  /** ¿Se parecen dos palabras con un error de tipeo? (una letra de más, de menos o cambiada) */
  function near(a, b) {
    // Distancia de edición ≤ 1 (incluye dos letras invertidas: "jhon" ↔ "john")
    if (a.length < 3 || Math.abs(a.length - b.length) > 1) return false;
    if (a === b) return true;
    var la = a.length, lb = b.length, prev2 = null, prev = [], cur;
    for (var j = 0; j <= lb; j++) prev[j] = j;
    for (var i = 1; i <= la; i++) {
      cur = [i]; var rowMin = i;
      for (var k = 1; k <= lb; k++) {
        var c = a[i - 1] === b[k - 1] ? 0 : 1;
        var v = Math.min(prev[k] + 1, cur[k - 1] + 1, prev[k - 1] + c);
        if (prev2 && i > 1 && k > 1 && a[i - 1] === b[k - 2] && a[i - 2] === b[k - 1]) v = Math.min(v, prev2[k - 2] + 1);
        cur[k] = v; if (v < rowMin) rowMin = v;
      }
      if (rowMin > 1) return false;
      prev2 = prev; prev = cur;
    }
    return prev[lb] <= 1;
  }
  function scoreRow(r, q, qw) {
    var t = r.title, sc = 0;
    if (t === q) sc = 1000;
    else if (t.indexOf(q) === 0) sc = 700;
    else if ((' ' + t).indexOf(' ' + q) >= 0) sc = 500;
    else if (t.indexOf(q) >= 0) sc = 300;
    var all = true;
    for (var k = 0; k < qw.length; k++) {
      var w = qw[k], hit = 0;
      for (var m = 0; m < r.words.length; m++) {
        var rw = r.words[m];
        if (rw === w) { hit = 60; break; }
        if (rw.indexOf(w) === 0) hit = Math.max(hit, 45);
        else if (FUZZY && w.length >= 3 && hit < 25 && (near(w, rw) || (rw.length > w.length && (near(w, rw.slice(0, w.length)) || near(w, rw.slice(0, w.length + 1)))))) hit = 25;
        else if (rw.indexOf(w) >= 0) hit = Math.max(hit, 20);
      }
      if (!hit && r.extra.indexOf(w) >= 0) hit = 10;
      if (!hit) { all = false; break; }
      sc += hit;
    }
    if (!all && sc < 300) return 0;
    if (r.it.type !== 'live' && r.it.poster) sc += 3;
    return sc;
  }
  var STYPES = [['all', 'Todo'], ['live', 'Canales'], ['movie', 'Películas'], ['series', 'Series'], ['anime', 'Anime'], ['kdrama', 'K-Drama'], ['novelas', 'Novelas'], ['games', 'Juegos']];
  function typeOk(i, t) {
    if (t === 'all') return true;
    if (t === 'anime') return i.anime && i.type !== 'live';
    if (t === 'kdrama') return i.kdrama && i.type !== 'live';
    if (t === 'novelas') return i.novela && i.type !== 'live';
    return i.type === t;
  }
  function recentSearches() { return MV.load('recentSearch', []); }
  function saveRecent(q) {
    q = String(q || '').trim(); if (q.length < 2) return;
    var r = recentSearches().filter(function (x) { return MV.norm(x) !== MV.norm(q); }); r.unshift(q);
    MV.save('recentSearch', r.slice(0, 8));
  }
  var saveRecentLater = MV.debounce(saveRecent, 2500);
  VIEWS.search = function () {
    var kb = MV.device.tv ? tvKbd('searchIn') : '';
    return top('Buscar') + '<div class="searchbar glass">' + IC.search + '<input class="in f" id="searchIn" value="' + esc(query) + '" placeholder="' + (MV.isKids() ? 'Busca tus dibujos, películas y canales…' : 'Título, canal, actor del título, género, año…') + '" autocomplete="off" enterkeyhint="search"' + (MV.device.tv ? ' inputmode="none"' : ' data-autofocus') + '>' +
      (voiceOk() && !MV.device.tv ? '<button class="iconbtn f" data-act="kbVoice" data-v="searchIn" aria-label="Buscar por voz">' + IC.mic + '</button>' : '') +
      '<button class="iconbtn f" data-act="kbClear" aria-label="Borrar búsqueda">' + IC.close + '</button></div>' + kb +
      '<div class="chips ssug" id="ssug"></div><div class="chips" id="stypes"></div><div id="results"></div>';
  };
  // Después de buscar (Enter, abrir un resultado o volver a Buscar), al escribir de nuevo se empieza desde cero
  var searchDone = false;
  VIEWS.search.after = function () {
    var inp = document.getElementById('searchIn');
    searchDone = !!query;
    var rb = document.getElementById('results'); if (rb) rb.addEventListener('focusin', function () { if (query) searchDone = true; });
    var tb = document.getElementById('stypes'); if (tb) tb.addEventListener('focusin', function () { if (query) searchDone = true; });
    inp.addEventListener('input', MV.debounce(function () { query = inp.value; MV.save('lastQuery', query); showResults(); saveRecentLater(query); }, 180));
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { saveRecent(query); searchDone = !!query; var f = document.querySelector('#results .card, #results .f'); if (f) f.focus(); } });
    showResults();
  };
  // Sugerencias mientras escribes: títulos que completan lo escrito (toca uno y se busca ese)
  function searchSug(q, scored) {
    var sb = document.getElementById('ssug'); if (!sb) return;
    var out = [], seen = {}, last = q.split(' ').pop();
    for (var i = 0; i < scored.length && out.length < 8; i++) {
      var it = scored[i].it, nm = (MV.cleanTitle ? MV.cleanTitle(it.name) : '') || it.name || '';
      nm = nm.replace(/\s*[\(\[].*$/, '').replace(/\s+S\d+\s*E\d+.*$/i, '').trim();
      var n = MV.norm(nm); if (!n || seen[n] || n === q || nm.length > 48) continue;
      if (n.indexOf(q) < 0 && !n.split(' ').some(function (w) { return w.indexOf(last) === 0; })) continue;
      seen[n] = 1; out.push(nm);
    }
    sb.innerHTML = out.map(function (t) { return '<button class="chip f" data-act="searchFor" data-arg="' + esc(t) + '">' + IC.search + esc(t) + '</button>'; }).join('');
  }
  function showResults() {
    if (MV.norm(query).length < 2) { var sg = document.getElementById('ssug'); if (sg) sg.innerHTML = ''; }
    var box = document.getElementById('results'), tbox = document.getElementById('stypes'); if (!box) return;
    if (smart && !query) return showSmart(box, tbox);
    smart = '';
    var q = MV.norm(query);
    if (q.length >= 3) setTimeout(function () { actorLookup(query); }, 0);
    if (q.length < 2) {
      tbox.innerHTML = '';
      var rec = recentSearches();
      var vm = visibleMap();
      if (GENC.map !== vm) GENC = { map: vm, list: MV.genresOf(S.items.filter(function (i) { return i.type !== 'live' && vm[i.key]; })).slice(0, 10) };
      var gens = GENC.list;
      box.innerHTML = (P.tmdbKey && !MV.isKids() ? '<section class="row"><h3>Búsqueda inteligente</h3><div class="chips"><button class="chip f" data-act="smartNow">' + IC.movie + ' En cartelera</button><button class="chip f" data-act="smartSoon">Próximos estrenos</button></div><p class="muted" style="font-size:13px;margin:6px 0 0">También puedes escribir el nombre de un actor o director: te muestro sus películas y series que tienes.</p></section>' : '') +
        (rec.length ? '<section class="row"><h3>Búsquedas recientes <button class="btn ghost sm f" data-act="clearRecent" style="margin-left:8px">Borrar</button></h3><div class="chips">' + rec.map(function (r) { return '<button class="chip f" data-act="searchFor" data-arg="' + esc(r) + '">' + IC.history.replace('<svg', '<svg width="15" height="15"') + ' ' + esc(r) + '</button>'; }).join('') + '</div></section>' : '') +
        (gens.length ? '<section class="row"><h3>Explora por género</h3><div class="chips">' + gens.map(function (g) { return '<button class="chip f" data-act="searchFor" data-arg="' + esc(g.name) + '">' + esc(g.name) + ' <small>' + g.count + '</small></button>'; }).join('') + '</div></section>' : '') +
        '<p class="muted">Escribe al menos 2 letras. No importan las tildes ni las mayúsculas, y entiende pequeños errores de escritura.</p>';
      return;
    }
    var qw = q.split(' ').filter(Boolean), vis = visibleMap();
    var scored = [], idx = searchIndex();
    // Al seguir escribiendo ("amo" → "amor") solo se revisan los que ya coincidían, no todo el catálogo
    var pool = SRCH.q && q.indexOf(SRCH.q) === 0 && SRCH.ref === idx && SRCH.vis === vis ? SRCH.rows : idx, hits = [];
    // Primero sin errores de tipeo (rápido); si casi no hay resultados, se vuelve a buscar aceptando una letra cambiada
    FUZZY = false;
    for (var pi = 0; pi < pool.length; pi++) { var r = pool[pi]; if (!vis[r.it.key]) continue; var sc = scoreRow(r, q, qw); if (sc > 0) { scored.push({ it: r.it, sc: sc }); hits.push(r); } }
    if (scored.length < 25 && q.length >= 3) {
      FUZZY = true; scored = []; hits = [];
      for (pi = 0; pi < pool.length; pi++) { r = pool[pi]; if (!vis[r.it.key]) continue; sc = scoreRow(r, q, qw); if (sc > 0) { scored.push({ it: r.it, sc: sc }); hits.push(r); } }
    }
    SRCH = { q: q, ref: idx, vis: vis, rows: hits };
    SHOWN = {}; scored.forEach(function (x) { SHOWN[x.it.key] = 1; });
    scored.sort(function (a, b) { return b.sc - a.sc; });
    searchSug(q, scored);
    var roms = MV.isKids() ? [] : (MV.load('roms', []) || []).filter(isGame).filter(function (r) { var n = MV.norm(r.name); return qw.every(function (w) { return n.indexOf(w) >= 0 || n.split(' ').some(function (x) { return near(w, x); }); }); }).slice(0, 30);
    var counts = {}; STYPES.forEach(function (t) { counts[t[0]] = t[0] === 'games' ? roms.length : t[0] === 'all' ? scored.length + roms.length : scored.filter(function (x) { return typeOk(x.it, t[0]); }).length; });
    if (searchType !== 'all' && !counts[searchType]) searchType = 'all';
    tbox.innerHTML = STYPES.filter(function (t) { return t[0] === 'all' || counts[t[0]]; }).map(function (t) { return '<button class="chip f' + (searchType === t[0] ? ' on' : '') + '" data-act="stype" data-arg="' + t[0] + '">' + t[1] + ' <small>' + counts[t[0]] + '</small></button>'; }).join('');
    if (!scored.length && !roms.length) { setTimeout(function () { addonFind(query); }, 0); box.innerHTML = '<div id="actorRes"></div><div id="addonRes"></div><div class="empty glass" id="noRes"' + (q.length >= 3 && !MV.isKids() && MV.stHasSearch && MV.stHasSearch() ? ' hidden' : '') + '><h2>Sin resultados para “' + esc(query) + '”</h2><p class="muted">Revisa la escritura o prueba con menos palabras.' + (P.tmdbKey ? ' También puedes buscarlo en Descubrir.' : '') + '</p></div>'; return; }
    var html = '';
    if (searchType === 'all') {
      var best = scored.filter(function (x) { return x.sc >= 700; }).slice(0, 12).map(function (x) { return x.it; });
      var live = scored.filter(function (x) { return x.it.type === 'live'; }).map(function (x) { return x.it; });
      var vod = scored.filter(function (x) { return x.it.type !== 'live'; }).map(function (x) { return x.it; });
      if (best.length && scored.length > best.length) html += row('Mejores coincidencias', best, best.every(function (b) { return b.type === 'live'; }) ? 'ch' : 'poster');
      var nL = MV.device.tv ? 18 : 30, nV = MV.device.tv ? 24 : 40;   // menos tarjetas por fila en TV: se dibuja mucho más rápido
      if (live.length) html += row('Canales', live.slice(0, nL), 'ch', live.length + '');
      if (vod.length) html += row('Películas y series', vod.slice(0, nV), 'poster', vod.length + '');
      if (roms.length) html += '<section class="row"><h3>Juegos</h3><div class="strip">' + roms.slice(0, 12).map(function (r, i) { return romCard(r, i); }).join('') + '</div></section>';
    } else if (searchType === 'games') {
      html = '<div class="grid">' + roms.map(function (r, i) { return romCard(r, i); }).join('') + '</div>';
    } else {
      var items = scored.filter(function (x) { return typeOk(x.it, searchType); }).map(function (x) { return x.it; });
      html = grid(items, searchType === 'live' ? 'ch' : 'poster', 'search');
    }
    box.innerHTML = '<div id="actorRes"></div><div id="addonRes"></div>' + html;
    fillActor(); addonFind(query);
  }
  // ---------- Buscar también en tus addons (lo que no está en los catálogos ya leídos) ----------
  var ADDQ = {}, addonTimer = null, addonQ = '', SHOWN = {};
  function addonFind(q0) {
    if (MV.isKids() || !MV.stSearchAll || !(S.lists || []).some(function (l) { return l.type === 'stremio'; })) return;
    var k = MV.norm(q0); if (k.length < 3) return;
    addonQ = k;
    // Al instante: lo que tus addons ya habían encontrado para estas palabras (de esta búsqueda o de otras)
    if (!ADDQ[k]) ADDQ[k] = { items: MV.stFound(q0), more: true, tmp: true };
    fillAddon();
    clearTimeout(addonTimer);
    addonTimer = setTimeout(function () {
      if (ADDQ[k] && !ADDQ[k].tmp) return fillAddon();
      var old = (ADDQ[k] || {}).items || []; ADDQ[k] = { items: old, more: true };
      MV.stSearchAll(q0, function (p) { ADDQ[k] = { items: joinItems(old, p), more: true }; fillAddon(); }).then(function (items) {
        ADDQ[k] = { items: joinItems(old, items) };
      }, function () { ADDQ[k] = { items: old }; }).then(fillAddon);
    }, 160);
  }
  function fillAddon() {
    var el = document.getElementById('addonRes'), r = ADDQ[addonQ];
    if (!el || MV.norm(query) !== addonQ) return;
    if (!r) return;
    // Solo lo que no salió ya arriba (aunque esté en tus listas escondido como repetido)
    var all = (r.items || []).filter(function (it) { return !SHOWN[it.key]; });
    var items = all.slice(0, 40).map(function (it) { var b = S.byKey[it.key]; if (!b) reg(it); return b || it; });
    addFill(el, items, all.length, r.more);
  }
  /** Siluetas de portadas mientras llega lo primero (sin letreros de espera) */
  function ghosts() { var h = ''; for (var i = 0; i < 8; i++) h += '<span class="card poster ghost"><span class="th"></span></span>'; return '<section class="row" aria-hidden="true"><div class="strip">' + h + '</div></section>'; }
  function SHOWN_N() { return document.querySelector('#results .card:not(.ghost), #secBody .grid .card'); }
  // Cada addon suma sus títulos apenas responde; si el control está sobre una carátula, no lo pierde
  function addFill(el, items, n, more) {
    var a = document.activeElement, key = a && el.contains(a) ? a.getAttribute('data-act') + '|' + a.getAttribute('data-arg') : '', sc = el.querySelector('.strip'), x = sc ? sc.scrollLeft : 0;
    el.innerHTML = (items.length ? row('En tus addons', items, 'poster', n + '') : '') + (!items.length && more && !SHOWN_N() ? ghosts() : '');
    // «Sin resultados» solo cuando ya respondieron todos
    var no = document.getElementById('noRes'); if (no) no.hidden = !!(items.length || more);
    if (key) { [].some.call(el.querySelectorAll('[data-act]'), function (b) { if (b.getAttribute('data-act') + '|' + b.getAttribute('data-arg') === key) { b.focus({ preventScroll: true }); return true; } }); sc = el.querySelector('.strip'); if (sc) sc.scrollLeft = x; }
  }
  // ---------- Búsqueda inteligente: actores y directores (TMDB) y cartelera ----------
  var smart = '', SMART = {}, PERSON = {}, personQ = '';
  function haveOf(t) { var k = S.byTid && S.byTid[t.mtype + ':' + t.id]; return k ? k.key : t.have; }
  function tmdbCards(list) { return list.map(function (t, i) { reg(t); return card(t, 'poster', i); }).join(''); }
  /** Busca si lo escrito es un actor o director y trae sus títulos (con espera corta para no consultar en cada letra). */
  var actorTimer = null;
  function actorLookup(q) {
    if (!P.tmdbKey || MV.isKids()) return;
    clearTimeout(actorTimer);
    actorTimer = setTimeout(function () {
      var k = MV.norm(q); personQ = k;
      if (PERSON[k]) return fillActor();
      PERSON[k] = { loading: true };
      MV.tmdb('/search/person', '&query=' + encodeURIComponent(q)).then(function (j) {
        var words = k.split(' ').filter(Boolean);
        var ppl = (j.results || []).filter(function (p) {
          var n = MV.norm(p.name || '');
          return (p.popularity || 0) > 1 && /Acting|Directing/.test(p.known_for_department || '') && words.every(function (w) { return n.indexOf(w) >= 0; });
        }).slice(0, 3);
        if (!ppl.length) { PERSON[k] = { none: true }; return; }
        var p = ppl[0];
        return MV.tmdb('/person/' + p.id + '/combined_credits', '').then(function (c) {
          var seen = {}, all = [];
          (c.cast || []).concat((c.crew || []).filter(function (x) { return x.job === 'Director'; })).forEach(function (r) {
            if (seen[r.media_type + r.id] || (r.media_type === 'tv' && (r.episode_count || 0) < 3 && !r.job)) return;   // sin apariciones de invitado
            seen[r.media_type + r.id] = 1;
            var t = toItem(r); if (t && t.name) { t.have = haveOf(t); all.push(t); }
          });
          all.sort(function (a, b) { return (b.year || 0) - (a.year || 0); });
          PERSON[k] = { person: p, others: ppl.slice(1), owned: all.filter(function (t) { return t.have; }).map(function (t) { return S.byKey[t.have]; }).filter(Boolean), missing: all.filter(function (t) { return !t.have && t.poster; }).slice(0, 20) };
        });
      }).catch(function () { PERSON[k] = { none: true }; }).then(fillActor);
    }, 450);
  }
  function fillActor() {
    var el = document.getElementById('actorRes'), r = PERSON[personQ];
    if (!el || !r || r.loading || r.none || MV.norm(query) !== personQ) return;
    var vis = MV.visible(r.owned || []), p = r.person, role = /Directing/.test(p.known_for_department) ? 'Dirigidas por ' : 'Con ';
    var html = '<section class="row"><h3>' + role + esc(p.name) + ' <small>' + vis.length + ' en tus listas</small></h3>' +
      (vis.length ? '<div class="strip">' + vis.map(function (it, i) { return card(it, 'poster', i); }).join('') + '</div>' : '<p class="muted">No tienes títulos de ' + esc(p.name) + ' en tus listas.</p>') + '</section>' +
      (r.missing.length ? '<section class="row"><h3>Más de ' + esc(p.name) + ' <small>no están en tus listas</small></h3><div class="strip">' + tmdbCards(r.missing) + '</div></section>' : '') +
      (r.others.length ? '<div class="chips" style="margin:-4px 0 10px"><span class="flabel">¿BUSCABAS?</span>' + r.others.map(function (o) { return '<button class="chip f" data-act="searchFor" data-arg="' + esc(o.name) + '">' + esc(o.name) + '</button>'; }).join('') + '</div>' : '');
    el.innerHTML = IMGH(html);
    // Si no había resultados por título, se quita el "Sin resultados"
    var empty = document.querySelector('#results .empty'); if (empty && vis.length) empty.remove();
  }
  /** Cartelera (en cines en Colombia) y próximos estrenos, marcando lo que ya tienes. */
  function showSmart(box, tbox) {
    tbox.innerHTML = '<button class="chip f' + (smart === 'now' ? ' on' : '') + '" data-act="smartNow">En cartelera</button><button class="chip f' + (smart === 'soon' ? ' on' : '') + '" data-act="smartSoon">Próximos estrenos</button><button class="chip f" data-act="smartOff">' + IC.close + 'Quitar</button>';
    var d = SMART[smart];
    if (!d || d.loading) {
      if (!d) {
        SMART[smart] = { loading: true }; var which = smart;
        Promise.all([1, 2].map(function (pg) { return MV.tmdb(which === 'now' ? '/movie/now_playing' : '/movie/upcoming', '&region=CO&page=' + pg).catch(function () { return {}; }); })).then(function (rs) {
          var list = [], seen = {}; rs.forEach(function (j) { (j.results || []).forEach(function (r) { if (seen[r.id]) return; seen[r.id] = 1; var t = toItem(r, 'movie'); if (t && t.poster) { t.have = haveOf(t); list.push(t); } }); });
          SMART[which] = { list: list, ts: Date.now() };
          if (smart === which && view.name === 'search') showResults();
        });
      }
      box.innerHTML = '<div class="panel glass" style="display:flex;gap:14px;align-items:center"><div class="spinner"></div><b>Consultando la cartelera…</b></div>';
      return;
    }
    var mine = MV.visible(d.list.filter(function (t) { return t.have; }).map(function (t) { return S.byKey[t.have]; }).filter(Boolean)), rest = d.list.filter(function (t) { return !t.have; });
    var name = smart === 'now' ? 'En cartelera' : 'Próximos estrenos';
    box.innerHTML = (mine.length ? '<section class="row"><h3>' + name + ' que ya tienes <small>' + mine.length + '</small></h3><div class="strip">' + mine.map(function (it, i) { return card(it, 'poster', i); }).join('') + '</div></section>' : '<p class="muted">Ninguna película ' + (smart === 'now' ? 'en cartelera' : 'de los próximos estrenos') + ' está todavía en tus listas.</p>') +
      (rest.length ? '<section class="row"><h3>' + name + (smart === 'now' ? ' en Colombia' : '') + ' <small>' + rest.length + '</small></h3><div class="grid">' + tmdbCards(rest) + '</div></section>' : '');
  }
  MV.remoteText = function (v) {
    var el = document.activeElement;
    if (view.name !== 'search') { query = v; MV.go('search'); return; }
    var inp = document.getElementById('searchIn');
    if (el && el.tagName === 'INPUT' && el !== inp) { el.value = v; el.dispatchEvent(new Event('input')); return; }
    query = v; if (inp) inp.value = v; showResults();
  };

  // ---------- Favoritos e historial ----------
  VIEWS.favs = function () {
    var f = MV.favs().map(MV.resolve);
    return top('Favoritos') + (f.length ? grid(f, 'poster', 'favs') : '<div class="empty glass"><h2>Aún no tienes favoritos</h2><p class="muted">Abre un canal o película y toca “Favorito”, o presiona Menú en el control sobre cualquier tarjeta.</p></div>');
  };
  // ---------- Descargas para ver sin internet ----------
  MV.dlList = function () { try { return A && A.dlList ? JSON.parse(A.dlList()) : []; } catch (e) { return []; } };
  MV.dlOf = function (key) { var l = MV.dlList(); for (var i = 0; i < l.length; i++) if (l[i].key === key) return l[i]; return null; };
  MV.dlLocal = function (key) { var d = MV.dlOf(key); return d && d.status === 'done' && d.file ? 'file://' + d.file : ''; };
  function dlPct(d) { return d.total > 0 ? Math.min(99, Math.round(d.bytes / d.total * 100)) : 0; }
  function dlLabel(d) { return !d ? '' : d.status === 'done' ? 'Descargado' : d.status === 'error' ? 'Falló · reintentar' : d.status === 'paused' ? 'En pausa (esperando red)' : 'Descargando ' + dlPct(d) + '%'; }
  function fmtMB(b) { return b > 1e9 ? (b / 1e9).toFixed(1) + ' GB' : Math.round((b || 0) / 1e6) + ' MB'; }
  function dlStart(info) {
    if (!A || !A.dlStartVideo) { MV.toast('Las descargas funcionan en la app de Android'); return false; }
    var r = A.dlStartVideo(JSON.stringify(info));
    if (/^error:/.test(r)) { MV.toast(r.slice(6), 6000); return false; }
    MV.toast(r === 'ya' ? 'Ya está en tus descargas' : 'Descargando… lo verás en Descargas (también sin internet)', 4500);
    return true;
  }
  VIEWS.downloads = function () {
    var l = MV.dlList().sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
    var free = A && A.dlFree ? A.dlFree() : 0;
    return top('Descargas') + '<p class="muted" style="margin:-4px 0 14px">Para ver sin internet: en un vuelo o sin señal. ' + (free ? 'Espacio libre: ' + fmtMB(free) + '.' : '') + '</p>' +
      (l.length ? '<div class="dls">' + l.map(function (d) {
        return '<div class="dlrow glass"><span class="dlp" style="--h:' + MV.hue(d.title || '') + '">' + (d.poster ? '<img loading="lazy" src="' + esc(d.poster) + '" alt="" onerror="this.remove()">' : '') + '</span>' +
          '<span class="dlt"><b>' + esc(d.title || '') + '</b><span>' + esc(d.sub || '') + '</span><small data-dlk="' + esc(d.key) + '">' + esc(dlLabel(d)) + (d.total > 0 ? ' · ' + fmtMB(d.total) : '') + '</small>' + (d.status !== 'done' ? '<i class="dlbar"><u style="width:' + dlPct(d) + '%"></u></i>' : '') + '</span>' +
          (d.status === 'done' ? '<button class="btn sm f" data-act="dlPlay" data-arg="' + esc(d.key) + '">' + IC.play + 'Ver</button>' : d.status === 'error' ? '<button class="btn sm ghost f" data-act="dlRetry" data-arg="' + esc(d.key) + '">Reintentar</button>' : '') +
          '<button class="iconbtn f" data-act="dlDel" data-arg="' + esc(d.key) + '" aria-label="Borrar">' + IC.trash + '</button></div>';
      }).join('') + '</div>' : '<div class="empty glass"><h2>Aún no tienes descargas</h2><p class="muted">En la ficha de una película toca “Descargar”, o en una serie el botón ⤓ de cada capítulo. Funciona con películas y series (no con canales en vivo).</p></div>');
  };
  VIEWS.downloads.after = function () {
    clearInterval(MV._dlT);
    MV._dlT = setInterval(function () {
      if (!document.querySelector('.dls')) { clearInterval(MV._dlT); return; }
      var l = MV.dlList(), changed = false;
      l.forEach(function (d) { var el = document.querySelector('[data-dlk="' + (window.CSS && CSS.escape ? CSS.escape(d.key) : d.key) + '"]'); if (!el) return; var bar = el.parentNode.querySelector('.dlbar u'); if (d.status === 'done' && bar) changed = true; el.textContent = dlLabel(d) + (d.total > 0 ? ' · ' + fmtMB(d.total) : ''); if (bar) bar.style.width = dlPct(d) + '%'; });
      if (changed) MV.rerender();
    }, 2000);
  };
  // ---------- Más (celular): GameStore arriba y todas las secciones ----------
  VIEWS.mas = function () {
    var hid = P.navHidden || [], T = [['nav', 'movies', IC.movie, 'Películas'], ['nav', 'series', IC.series, 'Series'], ['nav', 'music', IC.music, 'Música'], ['nav', 'books', IC.book, 'Lectura'], ['nav', 'sports', IC.live, 'Deportes'], ['nav', 'podcast', IC.mic, 'Podcast'],
      ['nav', 'downloads', IC.download, 'Descargas'], ['nav', 'settings', IC.settings, 'Ajustes']].filter(function (t) { return VIEWS[t[1]] && hid.indexOf(t[1]) < 0; });
    var ya = {}; T.forEach(function (t) { ya[t[1]] = 1; });
    var img = function (f) { return '<img class="navimg" src="img/brands/' + f + '" alt="">'; };
    var L = navItems().filter(function (n) { return n[0] !== 'home' && n[0] !== 'live' && !ya[n[0]]; }).map(function (n) { return ['nav', n[0], n[2], n[1]]; }).concat([
      ['nav', 'games', IC.games, 'Emuladores'], ['nav', 'mangas', IC.anime || IC.book, 'Mangas'], ['navAudiobooks', '', IC.headphones, 'Audiolibros'], ['nav', 'radio', IC.radio, 'Radio'], ['nav', 'cursos', IC.play, 'Cursos'],
      ['nav', 'youtube', IC.yt, 'YouTube'], ['openStreams', 'twitch', img('twitch.svg'), 'Twitch'], ['openStreams', 'kick', img('kick.svg'), 'Kick'], ['nav', 'browser', IC.globe, 'Navegador'], ['nav', 'telegram', IC.send, 'Telegram'], ['nav', 'party', IC.party, 'Fiesta'],
      ['nav', 'favs', IC.heart, 'Favoritos'], ['nav', 'history', IC.history, 'Historial'], ['nav', 'utils', IC.grid, 'Utilidades'], ['adultOpen', '', IC.lock, '+18'], ['openDiag', '', IC.diag, 'Diagnóstico']
    ]).filter(function (t) { return t[0] !== 'nav' || VIEWS[t[1]]; });
    var at = function (t) { return ' data-act="' + t[0] + '"' + (t[1] ? ' data-arg="' + t[1] + '"' : '') + ' data-fid="ms-' + (t[1] || t[0]) + '"'; };
    return '<div class="mas"><h1>Más</h1>' + (VIEWS.tienda ? '<button class="gs-ban f" data-act="nav" data-arg="tienda" data-fid="ms-tienda"><img src="https://simank19.github.io/mivibra-tv/movimiento/tienda/rc/portada.jpg" alt="" onerror="this.remove()"><span><b>GameStore</b><small>Todos los juegos en un solo lugar</small></span></button>' : '') +
      '<div class="mas-g">' + T.map(function (t) { return '<button class="f"' + at(t) + '>' + t[2] + '<span>' + t[3] + '</span></button>'; }).join('') + '</div>' +
      '<h2>Otras secciones</h2><div class="mas-l">' + L.map(function (t) { return '<button class="f"' + at(t) + '>' + t[2] + '<span>' + t[3] + '</span></button>'; }).join('') + '</div></div>';
  };
  VIEWS.saved = function () {
    var f = MV.savedList().map(MV.resolve);
    return top('Mi lista') + (f.length ? grid(f, 'poster', 'saved') : '<div class="empty glass"><h2>Tu lista está vacía</h2><p class="muted">En la ficha de una película o serie toca “Mi lista” para verla después.</p></div>');
  };
  VIEWS.history = function () {
    var h = MV.pdata().history;
    if (!h.length) return top('Historial') + '<div class="empty glass"><h2>Tu historial está vacío</h2><p class="muted">Aquí verás lo último que reprodujiste en cualquiera de tus dispositivos.</p></div>';
    var groups = {};
    h.forEach(function (x) { var d = new Date(x.ts).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' }); (groups[d] = groups[d] || []).push(x); });
    return top('Historial', '<button class="pill f" data-act="clearHistory">' + IC.trash.replace('<svg', '<svg width="18" height="18"') + 'Borrar historial</button>') +
      Object.keys(groups).map(function (d) {
        return '<section class="row"><h3>' + esc(d) + '</h3>' + groups[d].map(function (x) {
          var it = MV.resolve(x); reg(it);
          return '<div class="line"><div class="t"><b>' + esc(x.name) + '</b><span>' + MV.fmtTime(x.ts) + ' · ' + esc(x.device || '') + ' · ' + esc(x.group || '') + '</span></div><button class="btn sm f" data-act="' + (x.type === 'live' ? 'playLive' : 'play') + '" data-key="' + esc(x.key) + '">' + IC.play + 'Ver</button></div>';
        }).join('') + '</section>';
      }).join('');
  };

  // ---------- Infantil ----------
  var kidCat = 'all';
  VIEWS.kids = function () {
    var items = MV.visible(S.items);
    var cats = [['all', 'Todo', '#FF6900', '★'], ['live', 'Canales de TV', '#2F6FEB', 'TV'], ['movie', 'Películas', '#E0447C', '▶'], ['series', 'Series', '#14A38B', '◆']];
    var list = items.filter(function (i) { if (kidCat === 'live') return i.type === 'live'; if (i.type === 'live') return false; return kidCat === 'all' || i.type === kidCat; });
    var p = MV.profile() || {};
    return '<div class="top"><img src="' + esc(MV.avatarOf(p.avatar)) + '" alt="" style="width:58px;height:58px;border-radius:50%;background:#F3EFEA;box-shadow:0 0 0 4px var(--accent)"><div><h1>¡Hola, ' + esc(p.name || '') + '!</h1><span class="muted">¿Qué quieres ver hoy?</span></div><div class="sp"></div>' +
      '<span class="pill">Te quedan ' + MV.kidsLeft() + ' min</span><button class="pill f" data-act="kidsExit">' + IC.lock.replace('<svg', '<svg width="18" height="18"') + 'Salir</button></div>' +
      '<div class="kidcats">' + cats.map(function (c) { return '<button class="kidcat f' + (kidCat === c[0] ? ' on' : '') + '" data-act="kidCat" data-arg="' + c[0] + '"><span class="bub" style="background:' + c[2] + '">' + c[3] + '</span>' + c[1] + '</button>'; }).join('') + '</div>' +
      seasonBanner() + '<button class="kidsearch f" data-act="nav" data-arg="search">' + IC.search + '<span>Buscar dibujos, películas o canales</span></button>' +
      (!list.length ? '<div class="empty glass"><h2>' + (kidsChecking ? 'Buscando contenido para tu edad…' : 'Aún no hay contenido infantil') + '</h2><p class="muted">' + (kidsChecking ? 'Estamos revisando en TMDB qué películas y series son para niños (0 a 7 años, y animación hasta 13).' : (S.items && S.items.length ? 'Tus listas tienen ' + S.items.length + ' títulos, pero ninguna categoría está marcada como infantil. Un adulto puede elegir cuáles pueden ver los niños.' : 'Pide a un adulto que agregue canales infantiles en Ajustes › Listas (hay una lista gratuita de canales para niños).')) + '</p>' + (!kidsChecking && S.items && S.items.length ? '<div class="btns" style="justify-content:center"><button class="btn f" data-act="kidsPickGroups">Elegir categorías para niños (adulto)</button></div>' : '') + '</div>'
        : kidCat === 'all' ? kidsRows(items) : grid(list, kidCat === 'live' ? 'ch' : 'poster', 'kids'));
  };
  /** "Todo" en filas: lo que estaba viendo, canales, películas, series y anime. */
  function kidsRows(items) {
    var cont = (MV.continueList ? MV.continueList() : []).filter(function (i) { return MV.kidsOk(i); });
    var live = items.filter(function (i) { return i.type === 'live'; });
    var mov = items.filter(function (i) { return i.type === 'movie' && !i.anime; });
    var ser = items.filter(function (i) { return i.type === 'series' && !i.anime; });

    var r = function (t, arr, kind) { return arr.length ? row(t, arr.slice(0, 24), kind, arr.length + '') : ''; };
    return r('Seguir viendo', cont, 'poster') + r('Canales infantiles', live, 'ch') + r('Películas', mov, 'poster') + r('Series', ser, 'poster') +
      (kidsChecking ? '<p class="muted" style="margin-top:8px">Buscando más películas y series para tu edad…</p>' : '') +
      (!P.tmdbKey ? '<p class="muted" style="margin-top:8px">Para mostrar películas y series hace falta la clave de TMDB (la configura un adulto).</p>' : '');
  }
  /** Revisa en segundo plano la edad recomendada (TMDB / MyAnimeList) para dejar solo lo apto para niños. */
  var kidsChecked = {}, kidsChecking = false;
  function kidsVerify() {
    if (kidsChecking || !MV.isKids()) return;
    var todo = S.items.filter(function (i) {
      return i.type !== 'live' && !i.anime && i.age == null && !kidsChecked[i.key] && !i.adult &&
        (i.kids || i.platform === 'disney' || (i.genres || []).indexOf('infantil') >= 0) && P.tmdbKey;
    }).slice(0, 400);
    if (!todo.length) return;
    kidsChecking = true;
    if (view.name === 'kids') MV.rerender();
    var n = 0, changed = 0;
    (function next() {
      if (!MV.isKids() || n >= todo.length) {
        kidsChecking = false;
        if (view.name === 'kids') MV.rerender();
        return;
      }
      var it = todo[n++]; kidsChecked[it.key] = 1;
      var before = MV.kidsOk(it);
      MV.meta(it).then(function () {
        if (MV.kidsOk(it) !== before) changed++;
        if (changed >= 8 && view.name === 'kids') { changed = 0; MV.rerender(); }
        setTimeout(next, 120);
      });
    })();
  }
  VIEWS.kids.after = function () { setTimeout(kidsVerify, 800); };

  // ---------- Juegos y ports ----------
  var sysSel = 'all', gameGenre = '';
  function romGenres(r) { var s = romSystem(r); var g = D.classifyGenres(r.name, D.GAME_GENRES); if (s && s.port && g.indexOf('disparos') < 0 && /doom|quake|wolf/.test(s.id)) g.push('disparos'); if (s && s.id === 'cave' && g.indexOf('aventura') < 0) g.push('aventura'); return g; }
  /** ¿Es de verdad un juego? Descarta APK, documentos (README.md), listas .m3u y .zip/.iso que no son de juegos. */
  var ROM_DIR = /\/(roms?|juegos|games|emuladore?s?|emulators?|emulation|retro\w*|arcade|mame|fbneo|fba|neogeo|cps\d?|snes|nes|sfc|genesis|megadrive|mega drive|gba|gbc|gb|n64|nds|psx|ps1|playstation|psp|gamecube|gcn|ngc|dreamcast|dc|sega|nintendo|atari|pce|ports?|doom|quake|saturn|3do|segacd|megacd|32x|jaguar|coleco|colecovision|c64|commodore|amiga|amstrad|cpc|spectrum|zx|virtualboy|vb|sg1000|ps2|ps3|ps4|playstation ?[234]|vita|psvita|xbox|xbox ?360|x360|wii|wiiu|wii u|3ds|n3ds)\//i;
  function isGame(r) {
    if ((MV.load('romsHidden', []) || []).indexOf(r.path) >= 0) return false;
    // En Windows las rutas usan "\\": se igualan a "/" para reconocer las carpetas de juegos
    var name = String(r.name || ''), low = name.toLowerCase(), path = String(r.path || '').toLowerCase().replace(/\\/g, '/'), size = +r.size || 0, ext = r.ext;
    // Juegos que el usuario eligió uno por uno: siempre cuentan
    if (r.pick) return !/\.(apk|xapk|apks)$/i.test(low);
    // La carpeta propia de MiVibra (ROMs enviadas desde el celular o descargadas) vive en Android/data (o en la de la app en el PC): esa sí cuenta
    var own = path.indexOf('/android/data/co.mivibra.tv/') >= 0 || path.indexOf('/mivibra tv/roms/') >= 0;
    if (/\.apk|\.xapk|\.apks/i.test(low) || (!own && /\/android\/(data|obb)\//.test(path))) return false;
    if (/^(readme|license|licence|changelog|copying|authors|contributing|notice|history|install)\b/i.test(low)) return false;
    if (own && /\/_bios\//.test(path)) return false;
    // Lo que enviaste desde el celular siempre aparece (si no se sabe la consola, en "Sin sistema")
    if (own) return !/\.(part|tmp|txt|nfo|jpg|png|srm|state|pdf|epub|cbz|cbr|cb7)$/i.test(low);
    var mine = own || path.indexOf('/co.mivibra.tv/') >= 0 || ROM_DIR.test(path + '/');
    if (ext === 'zip' || ext === '7z' || ext === 'rar') return mine;                                 // .zip solo en carpetas de juegos (roms, arcade…)
    if (ext === 'm3u') return /psx|ps1|playstation/.test(path);      // .m3u también son listas de TV
    if (ext === 'iso') return size > 30e6 && (mine || /psx|ps1|ps2|ps3|playstation|psp|gamecube|dreamcast|saturn|3do|segacd|sega cd|megacd|mega cd|xbox|x360|wii/.test(path));
    if (ext === 'exe' || ext === 'pak') return true;                 // ya filtrados por nombre (Doukutsu.exe, pak0.pak)
    if (['md', 'gen', 'smd', '32x'].indexOf(ext) >= 0 && size && size < 65536) return false; // un .md de 5 KB es un documento
    if (['dsk', 'prg', 'sna', 'pkg', 'xex'].indexOf(ext) >= 0 && !mine) return false;   // extensiones comunes en otros programas: solo en carpetas de juegos
    if (size && size < 1024) return false;
    return true;
  }
  MV.isGame = isGame;
  // Lo que trae cada .zip se mira una sola vez y se recuerda
  var ZIPX = MV.load('zipExts', {}) || {}, zipSaveT = null;
  function zipInner(r) {
    if (ZIPX[r.path] && ZIPX[r.path].length) return ZIPX[r.path];
    // Juegos de Google Drive: no están en el equipo hasta jugarlos (no se puede mirar adentro)
    if (/^gdrive:/.test(r.path || '')) return [];
    var out = [];
    if (A && A.zipExts && !/^content:/.test(r.path)) { try { out = JSON.parse(A.zipExts(r.path)) || []; } catch (e) {} }
    ZIPX[r.path] = out;
    clearTimeout(zipSaveT); zipSaveT = setTimeout(function () { MV.save('zipExts', ZIPX); }, 1500);
    return out;
  }
  // ¿Es un juego de Neo Geo? (por el nombre corto o por lo que trae adentro). Se mira una vez y se recuerda.
  var ARCX = MV.load('arcIds3', {}) || {}, arcSaveT = null, arcTried = {};
  function arcId(r) {
    if (!r || !/^(zip|7z|rar)$/.test(r.ext || '')) return null;
    if (ARCX[r.path]) return ARCX[r.path];
    if (/^gdrive:/.test(r.path || '')) return null;
    if (r.path in ARCX && ARCX[r.path] === null && arcTried[r.path]) return null;
    arcTried[r.path] = 1;
    var out = null;
    if (A && A.arcadeId && !/^content:/.test(r.path)) { try { out = JSON.parse(A.arcadeId(r.path)); } catch (e) {} }
    ARCX[r.path] = out;
    clearTimeout(arcSaveT); arcSaveT = setTimeout(function () { MV.save('arcIds3', ARCX); }, 1500);
    return out;
  }
  MV.arcId = arcId;
  MV.romTitle = function (r) { var cn = MV.romCustomName && MV.romCustomName(r); if (cn) return cn; var a = arcId(r); return a && a.title ? a.title.replace(/\s*\([^)]*\)\s*$/, '') : null; };
  var NEOGEO = function () { return D.SYSTEMS.find(function (s) { return s.id === 'neogeo'; }); };
  function romSystem(r) {
    if (r && r.native) return null;   // juego instalado en el equipo (Android / PC), no es una ROM
    var ov = P.romSystem[r.path];
    // Juegos de Google Drive: la consola sale del nombre de su carpeta
    if (!ov && r.drive && r.sys) ov = r.sys;
    // Lo que se marcó como Arcade y en realidad es Neo Geo va a su propia consola
    if ((ov === 'arcade' || !ov) && /^(zip|7z|rar)$/.test(r.ext || '') && arcId(r)) return NEOGEO();
    // Un .zip marcado como Arcade que en realidad trae una ROM de consola (enviado con la versión anterior) se corrige solo
    if (ov === 'arcade' && (r.ext === 'zip' || r.ext === '7z' || r.ext === 'rar')) {
      var zin = zipInner(r);
      for (var zq = 0; zq < zin.length; zq++) {
        var real = D.SYSTEMS.find(function (s) { return !s.port && s.id !== 'arcade' && s.exts.indexOf(zin[zq]) >= 0; });
        if (real) return real;
      }
    }
    if (ov) return D.SYSTEMS.find(function (s) { return s.id === ov; });
    var name = (r.name || '').toLowerCase(), path = (r.path || '').toLowerCase().replace(/\\/g, '/');
    if (r.ext === 'zip' || r.ext === '7z' || r.ext === 'rar') {
      // ROM de consola comprimida (Super Mario World.zip con el .sfc adentro): se mira qué trae, aunque esté en una carpeta de Arcade
      var inner = zipInner(r);
      for (var zi = 0; zi < inner.length; zi++) {
        var zs = D.SYSTEMS.find(function (s) { return !s.port && s.id !== 'arcade' && s.exts.indexOf(inner[zi]) >= 0; });
        if (zs) return zs;
      }
      if (/arcade|mame|fbneo|fba|neogeo|cps/.test(path)) return D.SYSTEMS.find(function (s) { return s.id === 'arcade'; });
      // Sin pistas: la carpeta (snes/, gba/, psx/…) dice la consola
      var byDir = D.SYSTEMS.find(function (s) { return !s.port && s.id !== 'arcade' && new RegExp('/(' + s.id + (s.id === 'md' ? '|genesis|megadrive' : s.id === 'psx' ? '|ps1|playstation' : s.id === 'snes' ? '|sfc|supernintendo' : '') + ')/').test(path); });
      return byDir || null;
    }
    // Discos de PSP, GameCube y Dreamcast: se reconocen por la carpeta (psp/, gamecube/, dreamcast/)
    if (['iso', 'chd', 'cue', 'cso', 'rvz', 'gcm', 'gdi', 'cdi', 'pkg', 'xiso'].indexOf(r.ext) >= 0) {
      var byPath = D.SYSTEMS.find(function (s) { return s.path && s.path.test(path); });
      if (byPath) return byPath;
    }
    return D.SYSTEMS.find(function (s) { return s.exts.indexOf(r.ext) >= 0 && (!s.match || s.match.test(name)); }) || null;
  }
  function romCard(r, i) {
    var s = romSystem(r); var k = 'rom:' + r.path; MV.reg[k] = { key: k, rom: r, name: r.name, type: 'rom' };
    return '<button class="card wide f" style="--h:' + (s ? s.color : '#6B7280') + ';animation-delay:' + Math.min(i, 12) * 0.04 + 's" data-act="playRom" data-key="' + esc(k) + '"><div class="th"><span class="mono">' + (MV.sysIcon ? MV.sysIcon(s ? s.id : '?') : esc(s ? s.mono : '?')) + '</span><span class="tag">' + esc(s ? s.name : 'Elegir sistema') + '</span></div><div class="meta"><b>' + esc(r.name.replace(/\.[^.]+$/, '')) + '</b><span>' + esc(r.path.split('/').slice(-2, -1)[0] || '') + '</span></div></button>';
  }
  VIEWS.games = function () {
    var roms = (MV.load('roms', []) || []).filter(function (r) { return !r.ext || r.ext !== 'exe' || /doukutsu\.exe$/i.test(r.name); }).filter(function (r) { return r.ext !== 'pak' || /^pak0\.pak$/i.test(r.name); }).filter(isGame);
    var counts = {}; roms.forEach(function (r) { var s = romSystem(r); var id = s ? s.id : 'unknown'; counts[id] = (counts[id] || 0) + 1; });
    var bySys = roms.filter(function (r) { var s = romSystem(r); if (sysSel === 'all') return true; if (sysSel === 'ports') return s && s.port; return s && s.id === sysSel; });
    var gcount = {}; bySys.forEach(function (r) { romGenres(r).forEach(function (g) { gcount[g] = (gcount[g] || 0) + 1; }); });
    var ggList = D.GAME_GENRES.filter(function (g) { return gcount[g.id]; }).map(function (g) { return { id: g.id, name: g.name, count: gcount[g.id] }; });
    var shown = gameGenre ? bySys.filter(function (r) { return romGenres(r).indexOf(gameGenre) >= 0; }) : bySys;
    var recent = (MV.load('recentGames', []) || []).filter(function (r) { return roms.some(function (x) { return x.path === r.path; }); });
    var access = A ? A.hasStorageAccess() : true;
    var pads = A ? JSON.parse(A.gamepads()) : [];
    return top('Juegos', '<button class="pill f" data-act="consoleOpen">' + IC.games.replace('<svg', '<svg width="18" height="18"') + 'Modo consola</button><button class="pill f" data-act="remoteQR">' + IC.phone.replace('<svg', '<svg width="18" height="18"') + 'Celular como mando</button>') +
      (MV.VIEWS.tienda ? '<button class="gs-ban f" data-act="nav" data-arg="tienda" data-fid="g-store"><img src="https://simank19.github.io/mivibra-tv/movimiento/tienda/rc/portada.jpg" alt="" loading="lazy" onerror="this.remove()"><span><b>GameStore</b><small>Los juegos de MiVibra, tus consolas y tu avatar</small></span></button>' : '') +
      (!access ? '<div class="banner glass"><div class="t"><b>Permite el acceso a la memoria, USB y discos duros</b><br><span class="muted">Así MiVibra TV encuentra tus ROMs en cualquier unidad conectada.</span></div><button class="btn f" data-act="storageAccess">Permitir acceso</button></div>' : '') +
      '<div class="btns" style="margin-bottom:16px"><button class="btn f" data-act="scanRoms">' + IC.refresh + 'Buscar juegos</button><button class="btn ghost f" data-act="romRoots">' + IC.usb + 'Carpetas y unidades</button><button class="btn ghost f" data-act="romsFromPhone">' + IC.phone + 'Enviar desde el celular</button><button class="btn ghost f" data-act="romDownload">' + IC.download + 'Descargar desde enlace</button><button class="btn ghost f" data-act="importBios">Importar BIOS</button></div>' +
      '<p class="muted" style="margin:-6px 0 14px">' + (pads.length ? 'Mandos conectados: ' + pads.map(function (p) { return esc(p.name); }).join(', ') : 'Sin mandos físicos conectados. Usa un mando Bluetooth/USB o tu celular.') + '</p>' +
      chips([{ name: 'all', label: 'Todo' }, { name: 'ports', label: 'Ports' }].concat(D.SYSTEMS.map(function (s) { return { name: s.id, label: s.name }; })).map(function (s) { return s.name; }), sysSel, 'sysSel')
        .replace(/data-arg="([^"]+)">([^<]+)</g, function (m, id) {
          var label = id === 'all' ? 'Todo' : id === 'ports' ? 'Ports' : D.SYSTEMS.find(function (s) { return s.id === id; }).name;
          var n = id === 'all' ? roms.length : id === 'ports' ? D.SYSTEMS.filter(function (s) { return s.port; }).reduce(function (a, s) { return a + (counts[s.id] || 0); }, 0) : (counts[id] || 0);
          return 'data-arg="' + id + '">' + label + ' <small>' + n + '</small><';
        }) +
      genreChips(ggList, gameGenre, 'games', 'gameGenre') +
      (sysSel === 'ports' ? '<div class="panel glass"><h2>Ports</h2><p>Juegos de PC que corren con motores libres: Doom (archivos .wad), Quake (pak0.pak), Wolfenstein 3D (.wl6) y Cave Story (Doukutsu.exe). Usa tus propios archivos del juego o empieza con Freedoom, que es libre y gratuito.</p><button class="btn f" data-act="getFreedoom">' + IC.download + 'Descargar Freedoom</button></div>' : '') +
      (recent.length && sysSel === 'all' ? '<section class="row"><h3>Jugados recientemente</h3><div class="strip">' + recent.slice(0, 12).map(function (r, i) { return romCard(r, i); }).join('') + '</div></section>' : '') +
      (shown.length ? '<div class="pgrid">' + shown.slice(0, limits.games || 120).map(function (r, i) { return romCard(r, i % 12); }).join('') + '</div>' +
        (shown.length > (limits.games || 120) ? '<button class="btn ghost more f" data-act="more" data-arg="games">Ver más</button>' : '')
        : '<div class="empty glass"><h2>' + (roms.length ? 'No hay juegos de este sistema' : 'Aún no hay juegos') + '</h2><p class="muted">Conecta una USB o disco duro con tus ROMs (o cópialas a la memoria) y toca “Buscar juegos”. Los emuladores se descargan solos la primera vez que juegas cada sistema.</p></div>');
  };

  /**
   * La carpeta propia de MiVibra (juegos enviados desde el celular o descargados) se revisa sola al entrar a Juegos:
   * lo nuevo se agrega y lo borrado se quita, sin tener que usar "Buscar juegos".
   */
  var ownSyncAt = 0;
  MV.syncOwnRoms = function () {
    if (!A || !A.downloadsDir || Date.now() - ownSyncAt < 1500) return;
    ownSyncAt = Date.now();
    var dl = A.downloadsDir();
    MV.call('scanRoms', [JSON.stringify([dl]), JSON.stringify(['*'])]).then(function (found) {
      found = (found || []).filter(isGame);
      var list = MV.load('roms', []) || [], before = JSON.stringify(list.map(function (r) { return r.path; }));
      var inDl = function (r) { return String(r.path || '').indexOf(dl) === 0; };
      list = list.filter(function (r) { return !inDl(r) || found.some(function (f) { return f.path === r.path; }); });
      found.forEach(function (f) { if (!list.some(function (r) { return r.path === f.path; })) list.push(f); });
      if (JSON.stringify(list.map(function (r) { return r.path; })) !== before) { MV.save('roms', list); if (view.name === 'games' && !MV.modalOpen()) MV.rerender(); }
    }).catch(function () {});
  };
  // Juegos abre el modo consola (salvo que se haya elegido la vista clásica)
  VIEWS.games.after = function () { MV.syncOwnRoms(); if (!MV.load('gamesClassic', false) && MV.console && !MV.console.isOpen()) MV.console.open(); };

  // ---------- Ajustes ----------
  var setTab = 'lists';
  VIEWS.settings = function (tab) {
    if (tab) setTab = tab;
    var tabs = [['lists', 'Listas'], ['profiles', 'Perfiles'], ['look', 'Temas'], ['playback', 'Reproducción'], ['parental', 'Control parental y +18'], ['remote', 'Mando con celular'], ['sync', 'Sincronización'], ['meta', 'Sinopsis y carátulas'], ['tasks', 'Mis cargas' + (MV.bg && MV.bg.busy() ? ' (' + MV.bg.busy() + ')' : '')], ['feedback', MV.acct && MV.acct.isAdmin && MV.acct.isAdmin() ? 'Comentarios de usuarios' : 'Enviar comentarios'], ['about', 'Acerca de']];
    if (!MV.acct.managed()) tabs.splice(1, 0, ['menu', 'Menú']);
    if (MV.acct.managed()) {
      tabs = tabs.map(function (t) { return t[0] === 'sync' ? ['account', 'Cuenta'] : t; });
      if (MV.acct.isAdmin()) tabs.splice(1, 0, ['users', 'Usuarios'], ['menu', 'Menú']);
      // Usuarios: ven Listas (las incluidas, con su interruptor, y las suyas); las claves de Sinopsis solo el superadministrador
      else { tabs = tabs.filter(function (t) { return t[0] !== 'meta'; }); if (setTab === 'users' || setTab === 'meta') setTab = 'lists'; }
      if (setTab === 'sync') setTab = 'account';
    }
    var html = top('Ajustes') + '<div class="chips">' + tabs.map(function (t) { return '<button class="chip f' + (setTab === t[0] ? ' on' : '') + '" data-act="setTab" data-arg="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div>';
    return html + (SETTINGS[setTab] || SETTINGS.lists)();
  };
  var SETTINGS = {};
  MV.SETTINGS = SETTINGS;
  VIEWS.settings.after = function () { var x = SETTINGS[setTab]; if (x && x.after) x.after(); };
  function dupesPanel() {
    var d = S.dupes || {};
    var txt = !MV.native ? 'Disponible en la app instalada.' : d.running ? 'Probando señales… ' + d.done + ' de ' + d.total :
      d.total ? d.total + ' canales repetidos revisados · se dejó la señal que funciona' + (d.fixed ? ' (' + d.fixed + ' cambiadas)' : '') : 'No hay canales repetidos entre tus listas.';
    return '<div class="panel glass"><h2>Canales repetidos</h2><p>Si un canal está en varias listas, la app prueba todas sus señales y se queda con la que responde más rápido. Las que no funcionan se descartan; las demás quedan de respaldo por si la principal se cae.</p>' +
      '<div class="line"><div class="t"><b id="dupesTxt">' + esc(txt) + '</b><span>Se vuelve a revisar cada 6 horas</span></div><button class="btn ghost sm f" data-act="checkDupes"' + (d.running ? ' disabled' : '') + '>' + IC.refresh + 'Verificar ahora</button></div></div>';
  }
  // Selección de varias listas para borrarlas juntas (null = modo normal)
  var LSEL = null;
  function listKind(l) { if (MV.SRC && MV.SRC[l.type]) return MV.SRC[l.type].label + (l.server ? ' · ' + l.server : ''); return l.type === 'books' ? 'Enlaces de libros' + (MV.acct.canEditList(l) && l.url ? ' · ' + l.url : '') : l.type === 'mvplugin' ? 'Plugin de MiVibra' : l.type === 'stremio' ? 'Addon de Stremio' : l.type === 'fb' ? 'Firebase' + (MV.acct.canEditList(l) ? ' · ' + ((l.fb || {}).projectId || '') : '') : l.type === 'web' ? 'Página web' + (MV.acct.canEditList(l) ? ' · ' + (l.url || '') : '') : l.type === 'jellyfin' ? 'Jellyfin' : l.type === 'plex' ? 'Plex' : l.type === 'xtream' ? 'Xtream Codes' : l.type === 'stalker' ? 'Portal MAC · ' + (l.mac || '') : l.type === 'file' ? 'Archivo' : 'Lista M3U'; }
  // Listas agrupadas por tipo y con su estado (para que no sea una lista interminable)
  var LGROUPS = [['m3u', 'M3U'], ['xtream', 'Xtream Codes'], ['stalker', 'Portal MAC'], ['stremio', 'Addons'], ['other', 'Otras']];
  function listGroup(l) { return l.type === 'xtream' ? 'xtream' : l.type === 'stalker' ? 'stalker' : l.type === 'stremio' || l.type === 'mvplugin' ? 'stremio' : (!l.type || l.type === 'm3u' || l.type === 'file') ? 'm3u' : 'other'; }
  /** ok = cargó con contenido · bad = falló o llegó vacía · off = apagada · wait = aún no ha cargado */
  function listState(l) {
    if (l.enabled === false) return 'off';
    if (l.error) return /^Algunas secciones/.test(l.error) && l.count ? 'warn' : 'bad';
    if (l.type === 'stremio' || l.type === 'mvplugin') return 'ok';   // los addons de solo enlaces no traen catálogo
    if (l.count) return 'ok';
    return l.count === 0 ? 'bad' : 'wait';
  }
  var LSTATE = { ok: ['✓ Funciona', '#3ecf8e'], bad: ['✕ No funciona', '#ff6b6b'], off: ['○ Apagada', '#9aa0a6'], warn: ['⚠ A medias', '#f5a524'], wait: ['… Cargando', '#f5c84c'] };
  function stateTag(l) { var st = LSTATE[listState(l)]; return '<span style="display:inline-block;margin-right:6px;padding:1px 8px;border-radius:999px;font-weight:700;font-size:.85em;color:' + st[1] + ';border:1px solid ' + st[1] + '">' + st[0] + '</span>'; }
  // Desplegables por tipo: al tocar uno se abre solo ese (y se cierra el que estaba abierto)
  var ACC = {};
  function listAccordion(key, ED, rowFn, stateOf) {
    stateOf = stateOf || listState;
    if (ED.length < 4) return ED.map(rowFn).join('');
    var by = {}; ED.forEach(function (l) { var g = listGroup(l); (by[g] = by[g] || []).push(l); });
    var groups = LGROUPS.filter(function (g) { return by[g[0]]; });
    var cnt = function (arr, st) { return arr.filter(function (l) { return stateOf(l) === st; }).length; };
    var cur = ACC[key] || {};
    return groups.map(function (g) {
      var a = by[g[0]], open = cur.g === g[0], ok = cnt(a, 'ok'), bad = cnt(a, 'bad'), off = cnt(a, 'off'), warn = cnt(a, 'warn');
      var sum = [ok ? '<span style="color:#3ecf8e">✓ ' + ok + '</span>' : '', bad ? '<span style="color:#ff6b6b">✕ ' + bad + '</span>' : '', warn ? '<span style="color:#f5a524">⚠ ' + warn + '</span>' : '', off ? '<span style="color:#9aa0a6">○ ' + off + '</span>' : ''].filter(Boolean).join(' &nbsp; ');
      var h = '<button class="line f" style="width:100%;text-align:left;cursor:pointer;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);border-radius:14px;color:inherit;font:inherit;margin:6px 0;padding:12px 14px" data-act="accTog" data-arg="' + key + ':' + g[0] + '" aria-expanded="' + open + '" data-fid="acc-' + key + '-' + g[0] + '"><div class="t"><b>' + (open ? '▾ ' : '▸ ') + g[1] + ' (' + a.length + ')</b><span>' + (sum || 'Sin probar') + '</span></div></button>';
      if (!open) return h;
      var st = cur.st || 'all';
      var sts = [['all', 'Todas'], ['ok', 'Funcionan'], ['bad', 'No funcionan'], ['warn', 'A medias'], ['off', 'Apagadas']].filter(function (x) { return x[0] === 'all' || cnt(a, x[0]); });
      if (st !== 'all' && !cnt(a, st)) st = 'all';
      var shown = st === 'all' ? a : a.filter(function (l) { return stateOf(l) === st; });
      return h + '<div style="padding:0 0 8px 14px;border-left:2px solid rgba(255,255,255,.15);margin:0 0 8px 6px">' +
        (sts.length > 2 ? '<div class="chips" style="margin:6px 0">' + sts.map(function (x) { return '<button class="chip f' + (st === x[0] ? ' on' : '') + '" data-act="accSt" data-arg="' + key + ':' + x[0] + '">' + x[1] + (x[0] === 'all' ? '' : ' (' + cnt(a, x[0]) + ')') + '</button>'; }).join('') + '</div>' : '') +
        shown.map(rowFn).join('') + '</div>';
    }).join('');
  }
  function selBar() {
    if (edLists().length < 2) return '';
    if (!LSEL) return '<div class="btns" style="margin:4px 0 10px"><button class="btn ghost sm f" data-act="lselStart">' + IC.check + 'Seleccionar varias</button></div>';
    var n = Object.keys(LSEL).length, hasErr = edLists().some(function (l) { return l.error; }), hasMac = edLists().some(function (l) { return l.type === 'stalker'; }), hasOff = edLists().some(function (l) { return l.enabled === false; });
    return '<div class="selbar glass"><b>' + (n ? n + (n === 1 ? ' seleccionada' : ' seleccionadas') : 'Toca las listas que quieres borrar') + '</b><div class="chips">' +
      '<button class="chip f" data-act="lselPick" data-arg="all">Todas</button><button class="chip f" data-act="lselPick" data-arg="none">Ninguna</button>' +
      (hasErr ? '<button class="chip f" data-act="lselPick" data-arg="err">Las que fallan</button>' : '') +
      (hasOff ? '<button class="chip f" data-act="lselPick" data-arg="off">Desactivadas</button>' : '') +
      (edLists().some(function (l) { return !l.count; }) ? '<button class="chip f" data-act="lselPick" data-arg="empty">Con 0 elementos</button>' : '') +
      (hasMac ? '<button class="chip f" data-act="lselPick" data-arg="mac">Portal MAC</button>' : '') + '</div>' +
      '<div class="btns"><button class="btn danger f" data-act="lselDelete"' + (n ? '' : ' disabled') + '>' + IC.trash + 'Eliminar' + (n ? ' (' + n + ')' : '') + '</button><button class="btn ghost f" data-act="lselCancel">Cancelar</button></div></div>';
  }
  /** Listas que este equipo puede cambiar: todas (sin cuenta o superadministrador) o solo las propias del cliente. */
  function edLists() { return MV.acct.canEdit() ? S.lists : S.lists.filter(function (l) { return MV.acct.isOwn(l); }); }
  var UL_ACTS = {};
  /** Superadministrador: listas que agregaron tus usuarios (apagadas hasta que decidas usarlas). */
  function ulKey(d, l) { return d.uid + ':' + l.id; }
  function ulCopy(k) { return S.lists.find(function (x) { return x.srcKey === k; }); }
  /** Compartir con todos: la lista deja de ser "solo para ti" (también sus copias repetidas, que se quitan). */
  function sameSrc(a, b) { return a !== b && ((a.srcKey && a.srcKey === b.srcKey) || (a.url && a.url === b.url) || (a.type === 'xtream' && b.type === 'xtream' && a.host === b.host && a.user === b.user) || (a.type === 'stalker' && b.type === 'stalker' && a.url === b.url && a.mac === b.mac)); }
  function shareList(c) {
    var dup = S.lists.filter(function (x) { return x.own && sameSrc(c, x); });
    if (dup.length) { S.lists = S.lists.filter(function (x) { return dup.indexOf(x) < 0; }); }
    c.own = false; c.enabled = true; c.updatedAt = Date.now();
    MV.saveLists(); if (MV.acct.publishLists) MV.acct.publishLists().catch(function () {}); MV.rerender();
  }
  UL_ACTS.lsShare = function (id) {
    var c = S.lists.find(function (x) { return x.id === id; }); if (!c) return;
    if (c.type === 'file') { MV.toast('Las listas en archivo no se pueden compartir: agrégala con su enlace (URL) para que les llegue a todos.', 6000); return; }
    MV.confirm('¿Compartir «' + c.name + '» con todos?', 'Todos tus usuarios la recibirán.', 'Compartir').then(function (ok) { if (ok) { shareList(c); MV.toast('Compartida con todos'); } });
  };
  function userListsBlock() {
    var A2 = MV.acct;
    if (A2.userLists == null && !A2.userListsLoading) setTimeout(function () { A2.loadUserLists(); }, 0);
    var head = '<div class="panel glass"><h2>Listas de tus usuarios</h2><p>Las listas que cada usuario agrega para él. Aquí aparecen apagadas: actívalas para usarlas en este equipo y, si quieres, compártelas con todos.</p>';
    if (A2.userListsLoading || A2.userLists == null) return head + '<div style="display:flex;gap:12px;align-items:center"><div class="spinner"></div><span class="muted">Buscando…</span></div></div>';
    var rows = [], items = [];
    (A2.userLists || []).forEach(function (d) { (d.lists || []).forEach(function (l) { items.push({ d: d, l: l, type: l.type }); }); });
    // Estado: el de la copia activada en este equipo; si nunca la activaste, "sin probar"
    var ulState = function (x) { var c = ulCopy(ulKey(x.d, x.l)); return c ? listState(c) : 'wait'; };
    var ulRow = function (x) {
        var d = x.d, l = x.l, k = ulKey(d, l), c = ulCopy(k), on = !!(c && c.enabled !== false);
        return ('<div class="line"><div class="t"><b>' + esc(l.name || 'Lista') + '</b><span>' + (c ? stateTag(c) : '') + esc(listKind(l)) + (l.url ? ' · ' + esc(l.url) : l.host ? ' · ' + esc(l.host) : l.server ? ' · ' + esc(l.server) : '') + ' · de ' + esc(d.name || d.email) + (d.name ? ' (' + esc(d.email) + ')' : '') + (c && !c.own ? ' · compartida con todos' : c ? ' · solo para ti' : '') + '</span></div>' +
          (c && c.own ? '<button class="btn ghost sm f" data-act="ulShare" data-arg="' + esc(k) + '">Compartir con todos</button>' : '') +
          '<button class="toggle f' + (on ? ' on' : '') + '" data-act="ulToggle" data-arg="' + esc(k) + '" aria-label="Usar esta lista"></button></div>');
    };
    return head + (A2.userListsErr ? '<p style="color:#FF8A80">' + esc(A2.userListsErr) + '</p>' : '') + (items.length ? listAccordion('users', items, ulRow, ulState) : '<p class="muted">Ningún usuario ha agregado listas propias todavía.</p>') +
      '<div class="btns"><button class="btn ghost sm f" data-act="ulReload">' + IC.refresh + 'Actualizar</button></div></div>';
  }
  UL_ACTS.ulReload = function () { MV.acct.userLists = null; MV.acct.loadUserLists(); MV.rerender(); };
  UL_ACTS.ulToggle = function (k) {
    var c = ulCopy(k);
    if (c) { c.enabled = c.enabled === false; c.updatedAt = Date.now(); }
    else {
      var src = null, who = null;
      (MV.acct.userLists || []).forEach(function (d) { (d.lists || []).forEach(function (l) { if (ulKey(d, l) === k) { src = l; who = d; } }); });
      if (!src) return;
      c = Object.assign(JSON.parse(JSON.stringify(src)), { id: 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), own: true, fromUser: who.email, srcKey: k, enabled: true, added: Date.now(), updatedAt: Date.now() });
      S.lists.push(c);
    }
    // En la prueba, la lista del usuario también entra (o sale) de las encendidas en este equipo
    var T = MV.testOn(); if (T) { var i = T.indexOf(c.id); if (c.enabled !== false && i < 0) T.push(c.id); else if (c.enabled === false && i >= 0) T.splice(i, 1); MV.setTestOn(T); }
    MV.saveLists(); MV.syncCatalog().then(MV.rerender); MV.rerender();
    MV.toast(c.enabled !== false ? 'Lista activada' + (c.own ? ' (solo para ti)' : '') : 'Lista apagada');
  };
  UL_ACTS.ulShare = function (k) {
    var c = ulCopy(k); if (!c) return;
    MV.confirm('¿Compartir «' + c.name + '» con todos?', 'Todos tus usuarios la recibirán con sus listas incluidas.', 'Compartir').then(function (ok) {
      if (!ok) return;
      shareList(c); MV.toast('Compartida con todos');
    });
  };
  UL_ACTS.testStart = function () {
    MV.setTestOn([]); MV.toast('Todas las listas apagadas en este equipo. Enciende las que quieras probar.', 4500);
    MV.syncCatalog().then(MV.rerender); MV.rerender();
  };
  UL_ACTS.testEnd = function () {
    MV.setTestOn(null); MV.toast('Prueba terminada: vuelves a ver todas tus listas', 3500);
    MV.syncCatalog().then(MV.rerender); MV.rerender();
  };
  UL_ACTS.myListsToggle = function () {
    var off = !MV.myOff(); try { localStorage.setItem('mv:myOff', off ? '1' : '0'); } catch (e) {}
    MV.toast(off ? 'Tus listas apagadas en este equipo (modo de prueba)' : 'Tus listas activadas de nuevo', 3500);
    MV.syncCatalog().then(MV.rerender); MV.rerender();
  };
  UL_ACTS.provToggle = function () {
    P.provOff = !P.provOff; MV.savePrefs();
    MV.toast(P.provOff ? 'Listas incluidas apagadas: ves solo tus listas' : 'Listas incluidas activadas', 3500);
    MV.syncCatalog().then(MV.rerender); MV.rerender();
  };
  SETTINGS.lists = function () {
    var provBlock = '';
    if (!MV.acct.canEdit()) {
      var prov = S.lists.filter(function (l) { return !MV.acct.isOwn(l); });
      // El usuario no ve cuáles son las listas incluidas: solo decide si las usa o no
      provBlock = '<div class="panel glass"><h2>Contenido incluido</h2><p>' + (prov.length ? 'El contenido que trae tu servicio se actualiza solo.' : 'Tu servicio aún no trae contenido incluido.') + '</p>' +
        '<div class="line"><div class="t"><b>Usar el contenido incluido</b><span>' + (P.provOff ? 'Apagadas: solo ves el contenido de tus propias listas.' : 'Apágalo si prefieres ver solo el contenido de tus propias listas.') + '</span></div><button class="toggle f' + (P.provOff ? '' : ' on') + '" data-act="provToggle" aria-label="Usar el contenido incluido"></button></div>' +
        '</div>';
    }
    var ED = edLists();
    var share = '';
    if (MV.acct.isAdmin()) {
      var cl = ((MV.acct.config || {}).lists || []).length, mineN = S.lists.filter(function (l) { return l.type !== 'file'; }).length;
      var pv = MV.acct.listsVer ? MV.acct.listsVer() : { ver: 0, n: cl }, pend = MV.acct.listsPending ? MV.acct.listsPending() : null;
      share = '<div class="panel glass"><h2>Compartidas con tus usuarios</h2>' +
        '<div class="line"><div class="t"><b>' + (MV.acct.pushing ? 'Publicando…' : MV.acct.pushError ? 'No se pudo publicar' : 'Versión ' + (pv.ver || 0) + ' · ' + pv.n + (pv.n === 1 ? ' lista publicada' : ' listas publicadas')) + '</b><span>' +
          esc(MV.acct.pushError || (pv.at ? 'Publicada el ' + new Date(pv.at).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) + (pv.by ? ' desde ' + pv.by : '') + '. Todos tus equipos y usuarios ven esta versión.' : 'Aún no has publicado con versión: toca Publicar listas.')) + '</span></div>' +
        '<button class="btn sm f' + (pend ? '' : ' ghost') + '" data-act="pushNow">' + IC.refresh + 'Publicar listas</button></div>' +
        (pend ? '<div class="line"><div class="t"><b>⚠ Cambios sin publicar en este equipo</b><span>' + [pend.add ? pend.add + (pend.add === 1 ? ' lista nueva' : ' listas nuevas') : '', pend.del ? pend.del + (pend.del === 1 ? ' lista quitada' : ' listas quitadas') : '', !pend.add && !pend.del ? 'listas editadas' : ''].filter(Boolean).join(' · ') + '. Tus usuarios y tus otros equipos no los ven hasta que publiques.</span></div><button class="btn sm f" data-act="lsDiscard">Dejar igual a lo publicado</button></div>' : '') +
        '<div class="line"><div class="t"><b>Copia lista para usuarios nuevos</b><span>' + esc(MV.imgStatus || 'Se sube sola desde este equipo cuando termina de armar el catálogo con las listas publicadas. Quien instala la app la baja y ve todo en segundos.') + '</span></div><button class="btn ghost sm f" data-act="imgPush">Subir ahora</button></div>' +
        (function () {
          var kb = Math.round((MV.acct.configSize ? MV.acct.configSize() : 0) / 1024), warn = kb > 800 || (MV.acct.partsDenied && MV.acct.partsDenied());
          return '<div class="line"><div class="t"><b>' + (warn ? '⚠ ' : '') + 'Espacio de lo compartido: ' + kb + ' KB de 1024</b><span>' +
            (MV.acct.partsDenied && MV.acct.partsDenied() ? 'Faltan las reglas nuevas de Firestore: la Librería y la Tienda se guardan junto a las listas y pueden llenar el espacio. Publica las reglas de firestore.rules en Firebase.' : kb > 800 ? 'Casi lleno: si pasa de 1024 KB las listas dejan de llegar a tus usuarios.' : 'Listas, claves y ajustes. La Librería, la Tienda y los Cursos van aparte.') + '</span></div></div>';
        })() + '</div>';
    }
    if (MV.acct.isAdmin()) {
      var TT = MV.testOn();
      share += '<div class="panel glass"><h2>Probar con algunas listas</h2><div class="line"><div class="t"><b>' + (TT ? 'Prueba activa · ' + TT.length + (TT.length === 1 ? ' lista encendida' : ' listas encendidas') : 'Apagar todas las listas para mí') + '</b><span>' +
        (TT ? 'Solo ves lo que traen las listas que enciendas abajo con su interruptor. Es solo en este equipo: tus usuarios siguen viendo todo igual.' : 'Apaga todas las listas solo en este equipo; luego enciendes con su interruptor las que quieras probar y ves solo su contenido. Tus usuarios no notan nada.') + '</span></div>' +
        (TT ? '<button class="btn sm f" data-act="testEnd">Terminar prueba</button>' : '<button class="btn sm f" data-act="testStart">Apagar todas</button>') + '</div></div>';
    }
    if (MV.acct.isAdmin()) share += '<div class="panel glass"><h2>Modo de prueba</h2><div class="line"><div class="t"><b>Usar mis listas en este equipo</b><span>' + (MV.myOff() ? 'Apagadas solo aquí: ves las listas de tus usuarios que activaste y las de este equipo. Tus usuarios no notan nada.' : 'Apágalo para probar solo con las listas de tus usuarios. No cambia nada para tus usuarios.') + '</span></div><button class="toggle f' + (MV.myOff() ? '' : ' on') + '" data-act="myListsToggle" aria-label="Usar mis listas en este equipo"></button></div></div>' + userListsBlock();
    // Resumen de este equipo: para comparar con otro equipo cuando "no se ve lo mismo"
    var sumB = (function () {
      var on = S.lists.filter(function (l) { return MV.listOn(l); }), all = S.items || [];
      var cnt = { movie: 0, series: 0, live: 0 }; all.forEach(function (i) { if (cnt[i.type] !== undefined) cnt[i.type]++; });
      var hid = MV.hiddenByFilters ? MV.hiddenByFilters(all) : 0;
      var why = [];
      if (P.stOnlyLinked) why.push('Solo títulos con enlaces');
      if (P.latOnly) why.push('Solo latino');
      if (P.hideUnreleased !== false) why.push('Ocultar lo que no se ha estrenado');
      if (MV.isKids()) why.push('Perfil infantil');
      if (MV.testOn && MV.testOn()) why.push('Prueba con algunas listas');
      if (MV.myOff && MV.myOff()) why.push('Modo de prueba (tus listas apagadas aquí)');
      if (P.provOff) why.push('Listas incluidas apagadas');
      var loading = on.filter(function (l) { return !l.count && !l.error && l.type !== 'stremio' && l.type !== 'mvplugin'; }).length;
      var notShared = MV.acct.isAdmin() ? S.lists.filter(function (l) { return MV.listOn(l) && (l.own || l.type === 'file'); }) : [];
      return '<div class="panel glass"><h2>Resumen de este equipo</h2><p>Si otro equipo muestra menos contenido, compara este resumen en los dos.</p>' +
        '<div class="line"><div class="t"><b>' + on.length + ' de ' + S.lists.length + ' listas encendidas · versión ' + esc(String((MV.device && MV.device.versionCode) || '—')) + '</b><span>' +
        cnt.movie.toLocaleString('es') + ' películas · ' + cnt.series.toLocaleString('es') + ' series · ' + cnt.live.toLocaleString('es') + ' canales' + (loading ? ' · aún cargando' : '') + '</span></div></div>' +
        '<div class="line"><div class="t"><b>Filtros que esconden contenido' + (hid ? ' (' + hid.toLocaleString('es') + ' títulos ocultos)' : '') + '</b><span>' + (why.length ? esc(why.join(' · ')) : 'Ninguno') + '</span></div></div>' +
        (notShared.length ? '<h3 style="margin:14px 0 6px">Solo tuyas (no les llegan a tus usuarios)</h3>' + notShared.map(function (l) {
          return '<div class="line"><div class="t"><b>' + esc(l.name) + '</b><span>' + (l.type === 'file' ? 'Lista en archivo: solo existe en este equipo. Para compartirla, agrégala con su enlace.' : 'Solo para ti' + (l.fromUser ? ' · la activaste de ' + esc(l.fromUser) : '')) + '</span></div>' +
            (l.type === 'file' ? '' : '<button class="btn sm f" data-act="lsShare" data-arg="' + l.id + '">Compartir con todos</button>') + '</div>';
        }).join('') : '') +
        '</div>';
    })();
    return provBlock + share + sumB + '<div class="panel glass"><h2>' + (provBlock ? 'Mis listas' : 'Tus listas') + '</h2><p>' + (provBlock ? 'Agrega también tus propias listas: se suman a las incluidas (o las reemplazan si apagas las incluidas) y las usas cuando quieras. El administrador del servicio puede verlas y decidir si las incluye para todos. ' : '') + 'Todo el contenido de tus listas se combina: los canales repetidos aparecen una sola vez y se queda la señal que funciona.' + (MV.acct.isAdmin() ? ' <b>Eres superadministrador:</b> lo que cambies aquí llega a todos los usuarios (las listas en archivo solo quedan en este equipo; usa enlaces para compartirlas).' : '') + '</p>' +
      selBar() +
      (ED.length ? listAccordion('my', ED, function (l) {
        if (LSEL) {
          var on = !!LSEL[l.id];
          return '<button class="line selrow f' + (on ? ' on' : '') + '" data-act="lselToggle" data-arg="' + l.id + '" data-fid="ls-' + l.id + '" aria-pressed="' + on + '"><i class="chk"></i><div class="t"><b>' + esc(l.name) + '</b><span>' + stateTag(l) + esc(listKind(l)) + ' · ' + (l.count || 0) + ' elementos' + (l.enabled === false ? ' · desactivada' : '') + (l.error ? ' · ' + esc(l.error) : '') + '</span></div></button>';
        }
        return '<div class="line"><div class="t"><b>' + esc(l.name) + '</b><span>' + stateTag(l) + (MV.SRC && MV.SRC[l.type] ? esc(listKind(l)) : l.type === 'xtream' ? 'Xtream Codes · ' + esc(l.host) : l.type === 'fb' ? 'Firebase' + (MV.acct.canEditList(l) ? ' · ' + esc((l.fb || {}).projectId || '') + (l.coll ? ' / ' + esc(l.coll) : '') : '') : l.type === 'web' ? 'Página web' + (MV.acct.canEditList(l) ? ' · ' + esc(l.url) : '') : l.type === 'mvplugin' ? 'Plugin de MiVibra · ' + esc(l.ref || '') : l.type === 'stremio' ? 'Addon de Stremio' : l.type === 'jellyfin' ? 'Jellyfin · ' + esc(l.server) : l.type === 'plex' ? 'Plex · ' + esc(l.server) : l.type === 'stalker' ? 'Portal MAC · ' + esc(l.mac) + ((l.macs || []).length > 1 ? ' (+' + (l.macs.length - 1) + ' de respaldo)' : '') : l.type === 'file' ? 'Archivo' : esc(l.url)) + ' · ' + (l.type === 'stremio' && !l.count ? 'solo da enlaces (sin catálogo)' : (l.count || 0) + ' elementos' + (l.counts ? ' (' + [['live', 'canales'], ['movie', 'películas'], ['series', 'series']].filter(function (t) { return l.counts[t[0]]; }).map(function (t) { return l.counts[t[0]].toLocaleString('es-CO') + ' ' + t[1]; }).join(', ') + ')' : '')) + ((S.hiddenDupes || {})[l.id] ? ' · ' + S.hiddenDupes[l.id] + ' repetidos ocultos' : '') + (l.epg ? ' · con guía' : '') + (l.error ? ' · ' + esc(l.error) : '') + '</span></div>' +
          (l.type === 'stremio' ? '<button class="iconbtn f" data-act="stPrio" data-arg="' + l.id + '" aria-label="' + (MV.stIsPrio(l.id) ? 'Quitar de addon principal' : 'Marcar como addon principal') + '" title="Addon principal: se busca primero y sus enlaces salen arriba" style="font-size:20px;color:' + (MV.stIsPrio(l.id) ? '#ffd166' : 'inherit') + '">' + (MV.stIsPrio(l.id) ? '★' : '☆') + '</button>' : '') +
          '<button class="toggle f' + ((MV.testOn() ? MV.listOn(l) : l.enabled !== false) ? ' on' : '') + '" data-act="listToggle" data-arg="' + l.id + '" aria-label="Activar lista"></button>' +
          '<button class="iconbtn f" data-act="listEpg" data-arg="' + l.id + '" aria-label="Guía EPG">' + IC.guide + '</button>' +
          '<button class="iconbtn f" data-act="listDelete" data-arg="' + l.id + '" aria-label="Eliminar">' + IC.trash + '</button></div>';
      }) : '<p class="muted">' + (provBlock ? 'Aún no has agregado listas propias.' : 'No has agregado listas.') + '</p>') +
      '<div class="line"><div class="t"><b>Elegir de dónde reproducir</b><span>Encendido: antes de ver una película o capítulo te muestra tus fuentes (listas, Xtream y addons); mientras eliges, la app las prueba y te marca cuál funciona. Apagado: arranca sola con el mejor enlace.</span></div><button class="toggle f' + (P.askSource !== false ? ' on' : '') + '" data-act="askSrcToggle" aria-label="Elegir de dónde reproducir"></button></div>' +
      '<div class="line"><div class="t"><b>YouTube minimizado fuera del Inicio</b><span>' + (P.ytMiniMode === 'pause' ? 'Se pausa al salir del Inicio y sigue solo cuando regresas (en su recuadro).' : 'Sigue sonando en una ventanita pequeña que se aparta de lo que vas a elegir.') + '</span></div>' +
        '<div class="seg"><button class="chip f' + (P.ytMiniMode !== 'pause' ? ' on' : '') + '" data-act="ytMiniMode" data-arg="float">Ventanita</button><button class="chip f' + (P.ytMiniMode === 'pause' ? ' on' : '') + '" data-act="ytMiniMode" data-arg="pause">Pausar</button></div></div>' +
      '<div class="line"><div class="t"><b>Cargar el catálogo completo de los addons</b><span>Después de abrir, sigue pidiendo en segundo plano todas las páginas de cada catálogo (anime, películas, series…) hasta traerlo todo. Apágalo si tu equipo va lento.</span></div><button class="toggle f' + (P.stDeep !== false ? ' on' : '') + '" data-act="stDeepToggle"></button></div>' +
      '<div class="line"><div class="t"><b>Actualizar addons al abrir la app</b><span>Vuelve a pedir los catálogos de tus addons cada vez que abres MiVibra (si está apagado, se guardan 12 horas).</span></div><button class="toggle f' + (P.stAutoRefresh ? ' on' : '') + '" data-act="stAutoToggle" aria-label="Actualizar addons al abrir la app"></button></div>' +
      '<div class="line"><div class="t"><b>Actualizar addons ahora</b><span>Vuelve a cargar todos los addons y plugins (catálogos nuevos, cambios de configuración).</span></div><button class="btn ghost f" data-act="stRefreshNow">Actualizar</button></div>' +
      (function () {
        // Addon preferido para reproducir (solo los que dan enlaces)
        var sl = S.lists.filter(function (l) { return l.type === 'stremio' && MV.listOn(l) && (!l.man || !l.man.resources || (l.man.resources || []).some(function (r) { return r === 'stream' || (r && r.name === 'stream'); })); });
        // Los usuarios no lo ven: así no se muestran los addons del servicio
        if (!sl.length || !MV.acct.canEdit()) return '';
        return '<div class="line" style="flex-wrap:wrap"><div class="t"><b>Addon preferido para reproducir</b><span>Al darle Reproducir se busca primero en este y, si tiene enlace, empieza de una sin mostrar la lista. Si no tiene, se buscan todos como siempre.</span></div><div class="chips" style="margin-top:8px">' +
          '<button class="chip f' + (!P.stPref ? ' on' : '') + '" data-act="stPrefSet" data-arg="">Ninguno (elegir siempre)</button>' +
          sl.map(function (l) { return '<button class="chip f' + (P.stPref === l.id ? ' on' : '') + '" data-act="stPrefSet" data-arg="' + esc(l.id) + '">' + esc(l.name || 'Addon') + '</button>'; }).join('') + '</div></div>';
      })() +
      '<div class="line"><div class="t"><b>Solo títulos con enlaces</b><span>En los catálogos de addons (Cinemeta, TMDB, anime…) oculta lo que tus addons de enlaces no pueden reproducir. Se revisa poco a poco en segundo plano, así que al activarlo los títulos van apareciendo a medida que se confirman.</span></div><button class="toggle f' + (P.stOnlyLinked ? ' on' : '') + '" data-act="stLinkToggle" aria-label="Solo títulos con enlaces"></button></div>' +
      '<div class="line"><div class="t"><b>Ocultar lo que no se ha estrenado</b><span>Esconde películas y series de los addons cuya fecha de estreno todavía no llega (aún no tienen enlaces). Lo que tus listas ya traen se sigue viendo.</span></div><button class="toggle f' + (P.hideUnreleased !== false ? ' on' : '') + '" data-act="unrelToggle" aria-label="Ocultar lo que no se ha estrenado"></button></div>' +
      '<div class="line"><div class="t"><b>Solo español latino</b><span>Muestra únicamente contenido en español latino (o sin idioma indicado). En K-Drama y Anime también deja el subtitulado con idioma original. Oculta castellano, inglés y otros idiomas; en TV en vivo deja canales de Latinoamérica e hispanos de EE. UU.</span></div><button class="toggle f' + (P.latOnly ? ' on' : '') + '" data-act="latToggle" aria-label="Solo español latino"></button></div>' +
      '<div class="line"><div class="t"><b>Eliminar listas vacías</b><span>Si una lista carga con 0 elementos (vencida, MAC rechazada o enlace caído) se borra sola. Si antes funcionaba, espera a que llegue vacía dos veces seguidas para no borrarla por una falla pasajera.</span></div><button class="toggle f' + (P.pruneEmpty !== false ? ' on' : '') + '" data-act="pruneToggle" aria-label="Eliminar listas vacías"></button></div>' +
      '<div class="line"><div class="t"><b>Ocultar contenido repetido</b><span>Si una película, serie o canal está en varias listas (aunque se llame distinto, como "Animales" y "Animals"), se muestra una sola vez con la versión de mejor calidad: 4K, luego Full HD, HD y SD; latino primero. Las otras quedan de respaldo por si la principal falla.</span></div><button class="toggle f' + (P.dedupe !== false ? ' on' : '') + '" data-act="dedupeToggle" aria-label="Ocultar repetidos"></button></div>' +
      '<div class="btns" style="margin-top:14px"><button class="btn f" data-act="addList">' + IC.plus + 'Agregar lista</button><button class="btn ghost f" data-act="plugins">Plugins</button>' + (MV.listsWelcome ? '<button class="btn ghost f" data-act="listsWelcome">Desde el celular o la web</button>' : '') + '<button class="btn ghost f" data-act="presets">Canales gratis</button><button class="btn ghost f" data-act="reloadAll">' + IC.refresh + 'Actualizar todo</button></div></div>' + extractPanel() + dupesPanel();
  };
  SETTINGS.menu = function () {
    var all = allNavItems().filter(function (n) { return n[0] !== 'home' && n[0] !== 'settings'; });
    var hidden = P.navHidden || [];
    var visible = navOrderIds(), off = all.filter(function (n) { return visible.indexOf(n[0]) < 0; }).map(function (n) { return n[0]; });
    var ids = visible.concat(off), byId = {}; all.forEach(function (n) { byId[n[0]] = n; });
    return '<div class="panel glass"><h2>Orden del menú</h2><p>Elige qué botón va después de Inicio y en qué orden' + (MV.acct.managed() ? '. Se aplica para todos los usuarios.' : '.') + ' Inicio va siempre primero. Ajustes está arriba, en el botón del perfil.</p>' +
      '<div class="line"><div class="t"><b>1. Inicio</b><span>Fijo</span></div></div>' +
      ids.map(function (id, i) {
        var n = byId[id], hid = hidden.indexOf(id) >= 0;
        return '<div class="line navline' + (hid ? ' off' : '') + '" data-fid="nav-' + id + '"><span class="navic">' + n[2] + '</span><div class="t"><b>' + (hid ? '' : (i + 2) + '. ') + esc(n[1]) + '</b><span>' + (hid ? 'Oculto' : 'Visible') + '</span></div>' +
          '<button class="iconbtn f" data-act="navMove" data-arg="' + id + ':-1" aria-label="Subir"' + (i === 0 || hid ? ' disabled' : '') + '>▲</button>' +
          '<button class="iconbtn f" data-act="navMove" data-arg="' + id + ':1" aria-label="Bajar"' + (i >= visible.length - 1 || hid ? ' disabled' : '') + '>▼</button>' +
          '<button class="toggle f' + (hid ? '' : ' on') + '" data-act="navToggle" data-arg="' + id + '" aria-label="Mostrar"></button></div>';
      }).join('') +
      '<div class="line"><div class="t"><b>Ajustes</b><span>Arriba, en el botón del perfil</span></div></div>' +
      '<div class="btns" style="margin-top:12px"><button class="btn ghost f" data-act="navReset">Restablecer el orden original</button></div></div>';
  };
  var UCOUNT = { n: null, t: 0, err: '' };
  function countUsers() {
    UCOUNT.t = Date.now();
    MV.sync.load().then(function (f) {
      var q = f.firestore().collection('mivibra');
      return typeof q.count === 'function' ? q.count().get().then(function (r) { return r.data().count; }) : q.get().then(function (r) { return r.size; });
    }).then(function (n) { UCOUNT.n = n; UCOUNT.err = ''; }, function (e) {
      UCOUNT.err = /permission/i.test(String(e && (e.code || e.message))) ? 'Para ver cuántos hay, publica las reglas nuevas de Firestore (firestore.rules: «allow list» en mivibra).' : 'No se pudo contar: ' + ((e && e.message) || '');
    }).then(function () { if (view.name === 'settings' && setTab === 'users') MV.rerender(); });
  }
  SETTINGS.users = function () {
    var cfg = MV.acct.config || {}, list = cfg.allowed || [];
    if (!UCOUNT.t || Date.now() - UCOUNT.t > 120000) countUsers();
    return '<div class="panel glass"><h2>Usuarios</h2>' +
      // cuántas cuentas han entrado a la app (cada una tiene su documento con perfiles e historial)
      '<div class="ucount"><div><b>' + (UCOUNT.n == null ? '…' : UCOUNT.n.toLocaleString('es')) + '</b><span>usuarios registrados</span></div><div><b>' + (cfg.open ? '∞' : list.length.toLocaleString('es')) + '</b><span>' + (cfg.open ? 'acceso abierto' : 'correos con acceso') + '</span></div></div>' +
      (UCOUNT.err ? '<p class="muted" style="font-size:13px">' + esc(UCOUNT.err) + '</p>' : '') +
      '<p>Quienes estén en esta lista entran con su cuenta de Google y ven todo tu contenido ya cargado. No pueden cambiar listas ni claves.</p>' +
      '<div class="line"><div class="t"><b>Cualquier cuenta de Google puede entrar</b><span>Si lo activas, no hace falta agregar correos (cualquiera con la app vería tus listas)</span></div><button class="toggle f' + (cfg.open ? ' on' : '') + '" data-act="acctOpen"></button></div>' +
      (list.length ? list.map(function (e) { return '<div class="line"><div class="t"><b>' + esc(e) + '</b><span>Usuario</span></div><button class="iconbtn f" data-act="acctRevoke" data-arg="' + esc(e) + '" aria-label="Quitar">' + IC.trash + '</button></div>'; }).join('') : '<p class="muted">Aún no has agregado usuarios.</p>') +
      '<label class="field">Correo de Gmail del nuevo usuario<input class="in f" id="acctMail" type="email" autocomplete="off" placeholder="nombre@gmail.com"></label><div class="btns"><button class="btn f" data-act="acctAllow">' + IC.plus + 'Agregar usuario</button></div></div>' + syncPanel();
  };
  /** Sincronía: qué versión de las listas tiene cada equipo y cuánto contenido le cargó */
  var DEVT = 0, DEVBAD = false;
  function syncPanel() {
    if (!MV.acct.loadDevices) return '';
    if (!DEVT || Date.now() - DEVT > 60000) { DEVT = Date.now(); MV.acct.loadDevices(); }
    var cur = (MV.acct.config || {}).listsVer || 0, ds = MV.acct.devices;
    var tot = function (d) { return (d.live || 0) + (d.movie || 0) + (d.series || 0); };
    var ok = (ds || []).filter(function (d) { return d.ver === cur; }), ref = 0;
    ok.forEach(function (d) { ref = Math.max(ref, tot(d)); });
    var state = function (d) {
      if (d.ver !== cur) return { bad: 1, t: 'Versión ' + d.ver + ' (falta la ' + cur + ')' };
      if (ref && tot(d) < ref * 0.8) return { bad: 1, t: 'Le cargó menos contenido (' + Math.round(tot(d) * 100 / ref) + '%)' };
      if (d.bad && d.bad.length) return { bad: 1, t: d.bad.length + (d.bad.length === 1 ? ' lista con error' : ' listas con error') };
      return { bad: 0, t: '✓ Al día' };
    };
    var rows = (ds || []).map(function (d) { return { d: d, s: state(d) }; }), nb = rows.filter(function (r) { return r.s.bad; }).length;
    if (DEVBAD) rows = rows.filter(function (r) { return r.s.bad; });
    var n = function (x) { return (x || 0).toLocaleString('es'); };
    return '<div class="panel glass"><h2>Sincronía de equipos</h2>' +
      '<p>Cada equipo con la app avisa qué versión de las listas tiene y cuánto contenido le cargó. Versión publicada: <b>' + cur + '</b>.</p>' +
      (MV.acct.devicesErr ? '<p class="muted">' + esc(MV.acct.devicesErr) + '</p>' : ds == null ? '<p class="muted">Cargando…</p>' :
        '<div class="line"><div class="t"><b>' + ds.length + ' equipos · ' + (nb ? '⚠ ' + nb + ' desfasados' : '✓ todos al día') + '</b><span>Se actualiza cuando cada equipo abre la app</span></div><button class="btn ghost sm f" data-act="devBad">' + (DEVBAD ? 'Ver todos' : 'Solo desfasados') + '</button></div>' +
        rows.slice(0, 120).map(function (r) {
          var d = r.d;
          return '<div class="line"><div class="t"><b>' + (r.s.bad ? '⚠ ' : '') + esc(d.dev || 'Equipo') + (d.tv ? ' (TV)' : '') + ' · ' + esc(d.email || '') + '</b><span>' + esc(r.s.t) + ' · ' + n(d.live) + ' canales · ' + n(d.movie) + ' películas · ' + n(d.series) + ' series · ' + d.lists + ' listas' + (d.app ? ' · app ' + d.app : '') + ' · ' + new Date(d.at || 0).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) + (d.bad && d.bad.length ? ' · con error: ' + esc(d.bad.join(', ')) : '') + '</span></div></div>';
        }).join('')) + '</div>';
  }
  SETTINGS.account = function () {
    var u = MV.acct.user();
    return '<div class="panel glass"><h2>Cuenta</h2>' +
      (u ? '<div class="line"><div class="t"><b>' + esc(u.email || '') + '</b><span>' + (MV.acct.isAdmin() ? 'Superadministrador · puedes cambiar listas, claves y usuarios' : 'Usuario · el contenido lo administra el superadministrador') + '</span></div><button class="btn ghost sm f" data-act="loginOut">Cerrar sesión</button></div>' +
        '<p>Perfiles, favoritos, historial y “continuar viendo” se sincronizan con esta cuenta en la TV, el celular y la tablet.</p>' +
        (function () {
          var d = MV.acct.diag ? MV.acct.diag() : null; if (!d) return '';
          var st = d.status === 'ok' ? (d.cache ? 'Sin conexión: mostrando lo último guardado' : 'Conectado') : d.status === 'denied' ? 'Sin permiso' : d.status === 'pending' ? 'Conectando…' : 'Sin conexión con la nube' + (d.error ? ' (' + d.error + ')' : '');
          var cc = MV.acct.catCounts ? MV.acct.catCounts() : null;
          return '<div class="line"><div class="t"><b>Versión de las listas: ' + (d.ver || 0) + ' · ' + d.here + (d.here === 1 ? ' lista' : ' listas') + '</b><span>' + (cc ? cc.live.toLocaleString('es') + ' canales · ' + cc.movie.toLocaleString('es') + ' películas · ' + cc.series.toLocaleString('es') + ' series cargados en este equipo. Compara este número en tus otros equipos.' : '') + '</span></div></div>' +
            '<div class="line"><div class="t"><b>En la nube: ' + d.cloud + (d.cloud === 1 ? ' lista' : ' listas') + '</b><span>' + esc(st) + (d.last ? ' · última vez ' + new Date(d.last).toLocaleTimeString() : '') + (d.hiddenHere ? ' · ' + d.hiddenHere + ' ocultas porque se borraron en este equipo' : '') + '</span></div><button class="btn ghost sm f" data-act="acctResync">Traer listas de la nube</button></div>';
        })() +
        '<div class="line"><div class="t"><b>Nombre de este dispositivo</b></div><button class="btn ghost sm f" data-act="deviceName">' + esc(P.deviceName) + '</button><button class="btn sm f" data-act="syncNow">Sincronizar ahora</button></div>'
        : '<p>No has iniciado sesión.</p>') + '</div>' + extractPanel();
  };
  /** Extraer listas y addons: descarga de nuevo todo lo sincronizado y muestra lo conseguido */
  function extractRows(E) {
    var n = function (x) { return (x || 0).toLocaleString('es'); };
    return (E.rows || []).map(function (r) {
      var bad = !r.count || r.err;
      return '<div class="line"><div class="t"><b>' + (bad ? '⚠ ' : '✓ ') + esc(r.name) + '</b><span>' + (r.count ? (r.live ? n(r.live) + ' canales · ' : '') + (r.movie ? n(r.movie) + ' películas · ' : '') + (r.series ? n(r.series) + ' series · ' : '') + n(r.count) + ' en total' : 'No trajo nada') + (r.err ? ' · ' + esc(r.err) : '') + (r.s ? ' · ' + r.s + ' s' : '') + '</span></div></div>';
    }).join('');
  }
  function extractSummary(E) {
    var tot = 0, lv = 0, mv = 0, sr = 0, bad = 0;
    (E.rows || []).forEach(function (r) { tot += r.count || 0; lv += r.live || 0; mv += r.movie || 0; sr += r.series || 0; if (!r.count || r.err) bad++; });
    return (E.running ? (E.paused && E.paused() ? 'En pausa · ' : E.task && E.task.stopped && E.task.stopped() ? 'Deteniendo · ' : '') + 'Extrayendo ' + E.i + ' de ' + E.n + (E.cur ? ': ' + E.cur : '') : (E.stopped ? 'Detenida en ' : 'Terminó: ') + (E.rows || []).length + ' de ' + E.n + ' listas') +
      ' · ' + lv.toLocaleString('es') + ' canales · ' + mv.toLocaleString('es') + ' películas · ' + sr.toLocaleString('es') + ' series' + (bad ? ' · ' + bad + ' con problemas' : '');
  }
  function extCtl(E) {
    if (!E || !E.running || !E.task) return '';
    var p = E.paused && E.paused();
    return '<button class="btn ghost f" data-act="extPause">' + (p ? '▶ Seguir' : '⏸ Pausar') + '</button><button class="btn ghost f" data-act="extStop">■ Detener</button>';
  }
  function extractPanel() {
    var E = MV.EXT;
    return '<div class="panel glass"><h2>Extraer listas y addons</h2><p>Descarga de nuevo, una por una, todas las listas y addons sincronizados en este equipo (los addons completos, con todas sus páginas) y te muestra qué trajo cada una.</p>' +
      '<div class="btns"><button class="btn f" data-act="extNow"' + (E && E.running ? ' disabled' : '') + '>' + IC.refresh + 'Extraer ahora</button><button class="btn ghost f" data-act="extBg"' + (E && E.running ? ' disabled' : '') + '>Extraer en segundo plano</button>' + (E && E.running ? '<button class="btn ghost f" data-act="extNow">Ver el avance</button>' + extCtl(E) : '') + '</div>' +
      (E ? '<div class="line"><div class="t"><b>' + esc(extractSummary(E)) + '</b><span>' + (E.running ? 'También lo ves en Ajustes › Mis cargas, donde puedes pausarla o detenerla' : 'Última extracción: ' + new Date(E.end || E.at).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })) + '</span></div></div>' + extractRows(E) : '') +
      '</div>';
  }
  SETTINGS.profiles = function () {
    return '<div class="panel glass"><h2>Perfiles</h2>' + S.profiles.map(function (p) {
      return '<div class="line"><img src="' + esc(MV.avatarOf(p.avatar)) + '" alt="" style="width:44px;height:44px;border-radius:14px;background:#F3EFEA"><div class="t"><b>' + esc(p.name) + '</b><span>' + (p.kids ? 'Infantil · ' : '') + (p.pin ? 'Con PIN' : 'Sin PIN') + '</span></div><button class="btn ghost sm f" data-act="editProfile" data-arg="' + p.id + '">Editar</button></div>';
    }).join('') + '<div class="btns" style="margin-top:12px"><button class="btn f" data-act="go" data-arg="profileEdit">' + IC.plus + 'Nuevo perfil</button></div></div>';
  };
  SETTINGS.look = function () {
    var ss = MV.season();
    var im = P.introMode || 'daily';
    return '<div class="panel glass"><h2>Intro de bienvenida</h2><p class="muted">La animación con el logo, las secciones y las consolas al abrir la app. Se salta con OK.</p>' +
      '<div class="chips">' + [['always', 'Siempre'], ['daily', 'Una vez al día'], ['never', 'Nunca']].map(function (o) { return '<button class="chip f' + (im === o[0] ? ' on' : '') + '" data-act="introMode" data-arg="' + o[0] + '">' + o[1] + '</button>'; }).join('') + '</div>' +
      '<div class="line"><div class="t"><b>Sonido de la intro</b><span>Banda sonora sintetizada</span></div><button class="toggle f' + (P.introSound !== false ? ' on' : '') + '" data-act="introSound"></button></div>' +
      '<div class="btns"><button class="btn sm f" data-act="introNow">Ver la intro ahora</button></div></div>' +
      '<div class="panel glass"><h2>Tutorial</h2><div class="line"><div class="t"><b>Volver a ver el tutorial</b><span>Explica de nuevo cada botón la próxima vez que entres a cada sección</span></div><button class="btn sm f" data-act="tourAgain">Ver de nuevo</button></div></div>' +
      (MV.acct.isAdmin() ? '<div class="panel glass"><h2>Tema de temporada para todos</h2><p class="muted">Lo ven todos tus usuarios en el TV, el celular y el PC. Solo tú lo cambias.</p><div class="chips">' +
        [['off', 'Apagado'], ['auto', 'Automático por fecha']].concat(D.SEASONS.map(function (x) { return [x.id, x.deco[0] + ' ' + x.name]; })).map(function (o) { return '<button class="chip f' + (seasonSet().id === o[0] ? ' on' : '') + '" data-act="seasonAll" data-arg="' + o[0] + '">' + esc(o[1]) + '</button>'; }).join('') + '</div></div>' : '') +
      '<div class="panel glass"><h2>Temas por celebración</h2>' +
      '<div class="line"><div class="t"><b>' + (MV.acct.managed && MV.acct.managed() ? 'Mostrar los temas de temporada de MiVibra' : 'Cambiar el tema solo en fechas especiales') + '</b><span>' + (MV.acct.managed && MV.acct.managed() ? 'Navidad, Halloween, Amor y Amistad, fútbol, vacaciones… cuando MiVibra los active.' : 'Halloween, Navidad, Amor y Amistad, Día de la Madre, del Padre, del Niño, 20 de julio, Año Nuevo…') + (ss ? ' Ahora: ' + esc(ss.name) + ' ' + ss.deco[0] : '') + '</span></div><button class="toggle f' + (P.autoTheme !== false ? ' on' : '') + '" data-act="prefToggle" data-arg="autoTheme"></button></div></div>' +
      '<div class="panel glass"><h2>Tema</h2>' + (ss && P.autoTheme !== false ? '<p class="muted">Ahora se ve el tema de ' + esc(ss.name) + '; el que elijas aquí vuelve cuando termine la celebración.</p>' : '') + '<div class="themes">' + D.THEMES.map(function (t) {
      return '<button class="theme f' + ((P.theme || 'gris') === t.id ? ' on' : '') + '" data-act="theme" data-arg="' + t.id + '"><i style="background:linear-gradient(135deg,' + t.a + ',' + t.b + ')"></i>' + t.name + '</button>';
    }).join('') + '</div><div class="line"><div class="t"><b>Diseño del Inicio</b><span>Vidrio: saludo, canal en vivo grande y categorías · Tarjetas: las 8 categorías de colores</span></div><div class="seg">' +
      [['vidrio', 'Vidrio'], ['cards', 'Tarjetas de color']].map(function (o) { return '<button class="chip f' + ((P.homeStyle || 'vidrio') === o[0] ? ' on' : '') + '" data-act="homeStyle" data-arg="' + o[0] + '">' + o[1] + '</button>'; }).join('') +
      '</div></div></div><div class="panel glass"><h2>Efecto vidrio y animaciones</h2>' +
      '<div class="line"><div class="t"><b>Intensidad del vidrio</b></div><div class="seg">' + [['low', 'Suave'], ['mid', 'Media'], ['high', 'Intensa']].map(function (g) { return '<button class="chip f' + (P.glass === g[0] ? ' on' : '') + '" data-act="glass" data-arg="' + g[0] + '">' + g[1] + '</button>'; }).join('') + '</div></div>' +
      '<div class="line"><div class="t"><b>Animaciones y transiciones</b><span>Apágalas en TV box lentos</span></div><button class="toggle f' + (P.anim !== false ? ' on' : '') + '" data-act="prefToggle" data-arg="anim"></button></div>' +
      '<div class="line"><div class="t"><b>Fondo con luces en movimiento</b></div><button class="toggle f' + (P.bgAnim !== false ? ' on' : '') + '" data-act="prefToggle" data-arg="bgAnim"></button></div></div>' + perfPanel();
  };
  function perfPanel() {
    var d = MV.device || {}, names = { low: 'Liviano', mid: 'Equilibrado', high: 'Completo' };
    var spec = [d.model, d.soc && d.soc !== d.model ? d.soc : '', d.ramMb ? (Math.round(d.ramMb / 102.4) / 10) + ' GB RAM' : '', d.cores ? d.cores + ' núcleos' : '', d.maxMhz ? (d.maxMhz / 1000).toFixed(1) + ' GHz' : ''].filter(Boolean).join(' · ');
    return '<div class="panel glass"><h2>Rendimiento</h2><p class="muted">La app detecta tu equipo y se ajusta sola: en TV box modestos quita el vidrio, el fondo animado y las transiciones para que vaya fluida.</p>' +
      '<p class="muted" style="font-size:13px">' + esc(spec) + '<br>Detectado: <b>' + names[MV.perfAuto] + '</b> · Ahora: <b>' + names[MV.perf] + '</b>' + (MV.perfFps ? ' · ' + MV.perfFps + ' fps' : '') + '</p>' +
      '<div class="chips">' + [['auto', 'Automático'], ['max', 'Máximo rendimiento'], ['quality', 'Máxima calidad']].map(function (o) { return '<button class="chip f' + (MV.perfMode === o[0] ? ' on' : '') + '" data-act="perfMode" data-arg="' + o[0] + '">' + o[1] + '</button>'; }).join('') + '</div>' +
      (A && A.imgCacheSize ? '<p class="muted" style="font-size:13px;margin-top:14px">Carátulas guardadas en este equipo: <b>' + (Math.round(A.imgCacheSize() / 1048576)) + ' MB</b>. Aparecen al instante y sin internet; las que hace más tiempo no ves se borran solas.</p><div class="btns"><button class="btn sm ghost f" data-act="imgCacheClear">Borrar carátulas guardadas</button></div>' : '') +
            (A && A.openDiag && !MV.device.webtv ? '<div class="btns"><button class="btn sm ghost f" data-act="openDiag">' + (MV.device.desktop ? 'Abrir Soporte MiVibra PC' : 'Optimizar el equipo (Soporte MiVibra)') + '</button></div>' : '') + '</div>';
  }
  SETTINGS.playback = function () {
    var langs = [['es', 'Español'], ['en', 'Inglés'], ['pt', 'Portugués'], ['ja', 'Japonés'], ['ko', 'Coreano']];
    return '<div class="panel glass"><h2>Reproductor</h2><p>Puedes abrir canales, películas y series en otra app (VLC, MX Player, Just Player…). La primera vez Android pregunta cuál usar: elige <b>Siempre</b> para no volver a preguntar. Con MX Player y VLC se recuerda dónde quedaste.</p>' +
      '<div class="line"><div class="t"><b>Reproducir con</b></div><div class="seg">' + [['', 'MiVibra TV'], ['ext', 'Reproductor externo']].map(function (o) { return '<button class="chip f' + ((P.extPlayer || '') === o[0] ? ' on' : '') + '" data-act="pref" data-arg="extPlayer:' + o[0] + '">' + o[1] + '</button>'; }).join('') + '</div></div></div>' +
      '<div class="panel glass"><h2>Idioma y subtítulos</h2><p>El reproductor elige estas pistas cuando el contenido las trae. Durante la reproducción puedes cambiarlas con el botón de subtítulos y el de ajustes.</p>' +
      '<div class="line"><div class="t"><b>Audio preferido</b></div><div class="seg">' + langs.map(function (l) { return '<button class="chip f' + (P.audioLang === l[0] ? ' on' : '') + '" data-act="pref" data-arg="audioLang:' + l[0] + '">' + l[1] + '</button>'; }).join('') + '</div></div>' +
      '<div class="line"><div class="t"><b>Subtítulos</b></div><div class="seg">' + [['', 'Desactivados']].concat(langs).map(function (l) { return '<button class="chip f' + (P.subLang === l[0] ? ' on' : '') + '" data-act="pref" data-arg="subLang:' + l[0] + '">' + l[1] + '</button>'; }).join('') + '</div></div></div>' +
      '<div class="panel glass"><h2>Xtream Codes</h2><div class="line"><div class="t"><b>Formato de los canales</b><span>Si un canal no carga, prueba el otro formato</span></div><div class="seg">' + [['m3u8', 'HLS (m3u8)'], ['ts', 'MPEG-TS (ts)']].map(function (f) { return '<button class="chip f' + (P.xtFormat === f[0] ? ' on' : '') + '" data-act="pref" data-arg="xtFormat:' + f[0] + '">' + f[1] + '</button>'; }).join('') + '</div></div>' +
      '<div class="line"><div class="t"><b>Nombre de este dispositivo</b><span>Se muestra en “Continúa donde lo dejaste”</span></div><button class="btn ghost sm f" data-act="deviceName">' + esc(P.deviceName) + '</button></div></div>';
  };
  SETTINGS.parental = function () {
    var a = P.adult;
    // Categorías de tus listas: cuántos títulos ve hoy un perfil infantil y cuáles categorías se marcaron como infantiles
    var kn = (S.items || []).filter(function (i) { return MV.kidsOk(i); }).length, kg = P.kidsGroups || [];
    var kidsCats = '<div class="panel glass"><h2>Contenido de los perfiles infantiles</h2><p>Hoy un perfil infantil ve <b>' + kn.toLocaleString('es') + ' títulos y canales</b>: los que tus listas ponen en categorías infantiles (Infantil, Kids, Animación, Familia…) y los que la ficha dice que son para niños. Si tus listas usan otros nombres, elige aquí qué categorías son para niños.</p>' +
      '<div class="line"><div class="t"><b>Categorías infantiles elegidas</b><span>' + (kg.length ? esc(kg.slice(0, 8).join(' · ')) + (kg.length > 8 ? ' y ' + (kg.length - 8) + ' más' : '') : 'Ninguna (se detectan solas)') + '</span></div><button class="btn sm f" data-act="kidsGroups">Elegir categorías</button></div></div>';
    return kidsCats + '<div class="panel glass"><h2>PIN de control parental</h2><p>Se pide para salir de un perfil infantil o darle más tiempo.</p><div class="btns"><button class="btn f" data-act="setParentPin">' + (P.parentPin ? 'Cambiar PIN' : 'Crear PIN') + '</button></div>' +
      '<div class="line"><div class="t"><b>Tiempo diario para perfiles infantiles</b></div><div class="seg">' + [30, 60, 90, 120, 0].map(function (m) { return '<button class="chip f' + (+P.kidsLimit === m ? ' on' : '') + '" data-act="pref" data-arg="kidsLimit:' + m + '">' + (m ? m + ' min' : 'Sin límite') + '</button>'; }).join('') + '</div></div></div>' +
      '<div class="panel glass"><h2>Contenido +18</h2><p>Las categorías para adultos de tus listas nunca aparecen en las secciones normales. Están solo en Utilidades › +18, se abren con el PIN, nunca en perfiles infantiles, y se bloquean solas a los 30 minutos.</p>' +
      (a ? '<div class="line"><div class="t"><b>Usuario: ' + esc(a.user) + '</b><span>' + (MV.adultOk() ? 'Desbloqueado' : 'Bloqueado') + '</span></div><button class="btn f sm" data-act="adultToggle">' + (MV.adultOk() ? 'Bloquear ahora' : 'Desbloquear') + '</button><button class="btn danger sm f" data-act="adultDelete">Eliminar</button></div>'
        : '<label class="field">Usuario<input class="in f" id="adUser" autocomplete="off"></label><label class="field">Contraseña (mínimo 8)<input class="in f" id="adPass" type="password"></label><label class="field">PIN rápido para el control (4 dígitos)<input class="in f" id="adPin" type="password" inputmode="numeric" maxlength="4"></label><button class="btn f" data-act="adultCreate">Crear usuario protegido</button>') + '</div>';
  };
  SETTINGS.remote = function () {
    // En el celular lo útil es controlar la TV (buscarla y escanear su código), no mostrar un código propio
    if (isPhoneCtl()) return phoneRemotePanel() + '<div class="panel glass"><h2>Otro celular como mando de este</h2><p>Si quieres que otro celular controle este equipo (por ejemplo una tablet conectada a la TV), toca el botón para ver el código.</p><div class="btns"><button class="btn ghost f" data-act="remoteQR">Mostrar código QR</button></div></div>';
    return '<div class="panel glass"><h2>Usa tu celular como control o mando</h2><p>Conecta el celular a la misma red Wi-Fi que este equipo y escanea el código. Funciona como control remoto, teclado para el buscador y mando de juego con joysticks (cada celular es un jugador).</p><div id="qrBox" style="display:flex;gap:24px;align-items:center;flex-wrap:wrap"><div class="spinner"></div></div></div>';
  };
  SETTINGS.remote.after = function () { var b = document.getElementById('qrBox'); if (b) showQR(b); };
  function isPhoneCtl() { return !!(A && A.remoteFind && !(MV.device && MV.device.tv)); }
  SETTINGS.sync = function () {
    var u = MV.sync.user;
    return '<div class="panel glass"><h2>Sincronización entre dispositivos</h2><p>Perfiles, favoritos, historial, “continuar viendo” y tus listas se guardan en tu propio proyecto de Firebase (gratis) para seguir viendo desde la TV, el celular o la tablet.</p>' +
      (u ? '<div class="line"><div class="t"><b>Conectado como ' + esc(u.email) + '</b><span>Este dispositivo: ' + esc(P.deviceName) + '</span></div><button class="btn sm f" data-act="syncNow">Sincronizar ahora</button><button class="btn ghost sm f" data-act="syncOut">Cerrar sesión</button></div>' +
        '<div class="line"><div class="t"><b>Sincronizar también las listas</b><span>Incluye enlaces y cuentas Xtream</span></div><button class="toggle f' + (P.syncLists ? ' on' : '') + '" data-act="prefToggle" data-arg="syncLists"></button></div>'
        : '<label class="field">Configuración de Firebase (pega el objeto firebaseConfig de tu proyecto)<textarea class="in f" id="fbCfg" placeholder="{ apiKey: &quot;…&quot;, authDomain: &quot;…&quot;, projectId: &quot;…&quot;, appId: &quot;…&quot; }">' + esc(P.firebase || '') + '</textarea></label>' +
        '<label class="field">Correo<input class="in f" id="fbMail" type="email" autocomplete="off"></label><label class="field">Contraseña<input class="in f" id="fbPass" type="password"></label>' +
        '<button class="btn f" data-act="syncIn">' + IC.cloud + 'Iniciar sesión o crear cuenta</button><p style="margin-top:12px;font-size:13px">En Firebase activa Authentication (correo y contraseña) y Firestore. Usa la misma cuenta en todos tus dispositivos.</p>') + '</div>';
  };
  SETTINGS.meta = function () {
    return '<div class="panel glass"><h2>Sinopsis y carátulas automáticas</h2><p>Para películas y series se usa TMDB (gratis para uso personal; crea tu clave en themoviedb.org › Ajustes › API). Para anime se usa MyAnimeList a través de Jikan, sin clave.</p>' +
      (MV.acct.canEdit() ? '<label class="field">Clave de TMDB (API Key o token de lectura)' + (MV.acct.isAdmin() ? ' · se comparte con todos los usuarios' : '') + '<input class="in f" id="tmdbKey" value="' + esc(P.tmdbKey || '') + '" autocomplete="off"></label><div class="btns"><button class="btn f" data-act="saveTmdb">Guardar</button><button class="btn ghost f" data-act="clearMeta">Volver a buscar todas las fichas</button></div>'
        : '<div class="line"><div class="t"><b>' + (P.tmdbKey ? 'Clave configurada por el administrador' : 'El administrador aún no ha puesto la clave') + '</b></div><button class="btn ghost sm f" data-act="clearMeta">Volver a buscar las fichas</button></div>') +
      '<p style="margin-top:14px;font-size:12px">Este producto usa la API de TMDB pero no está respaldado ni certificado por TMDB.</p></div>' +
      '<div class="panel glass"><h2>Subtítulos externos</h2><p>Con una clave gratuita de subdl.com (crea tu cuenta y copia tu API Key en tu panel) el reproductor busca subtítulos en español para cada película o episodio, desde el menú Audio y subtítulos.</p>' +
      (MV.acct.canEdit() ? '<label class="field">Clave de SubDL' + (MV.acct.isAdmin() ? ' · se comparte con todos los usuarios' : '') + '<input class="in f" id="subKey" value="' + esc(P.subKey || '') + '" autocomplete="off"></label><div class="btns"><button class="btn f" data-act="saveSubKey">Guardar</button></div>'
        : '<div class="line"><div class="t"><b>' + (P.subKey ? 'Clave configurada por el administrador' : 'El administrador aún no ha puesto la clave') + '</b></div></div>') + '</div>' +
      '<div class="panel glass"><h2>Dónde verlo (Streaming Availability)</h2><p>Con tu clave de Streaming Availability API (RapidAPI › Movie of the Night) la ficha de cada película y serie muestra en qué plataformas está disponible en tu país (Netflix, Prime Video, Disney+, Max…) y abre la app de esa plataforma.</p>' +
      (MV.acct.canEdit() ? '<label class="field">Clave de RapidAPI' + (MV.acct.isAdmin() ? ' · se comparte con todos los usuarios' : '') + '<input class="in f" id="saKey" value="' + esc(P.saKey || '') + '" autocomplete="off"></label><label class="field">País (código de 2 letras)<input class="in f" id="saCountry" value="' + esc(P.saCountry || 'co') + '" maxlength="2" autocomplete="off"></label><div class="btns"><button class="btn f" data-act="saveSaKey">Guardar</button></div>'
        : '<div class="line"><div class="t"><b>' + (P.saKey ? 'Clave configurada por el administrador' : 'El administrador aún no ha puesto la clave') + '</b></div></div>') + '</div>' +
      '<div class="panel glass"><h2>YouTube dentro de la app</h2><p>Con una clave gratuita de la API de YouTube (Google Cloud › APIs y servicios › YouTube Data API v3) puedes buscar y ver videos sin salir de MiVibra TV. El cupo gratis alcanza para unas 100 búsquedas al día entre todos los usuarios; las tendencias casi no gastan cupo.</p>' +
      (MV.acct.canEdit() ? '<label class="field">Clave de la API de YouTube' + (MV.acct.isAdmin() ? ' · se comparte con todos los usuarios' : '') + '<input class="in f" id="ytKey" value="' + esc(P.ytKey || '') + '" autocomplete="off" placeholder="AIza…"></label><div class="btns"><button class="btn f" data-act="saveYtKey">Guardar</button></div>'
        : '<div class="line"><div class="t"><b>' + (P.ytKey ? 'Clave configurada por el administrador' : 'El administrador aún no ha puesto la clave') + '</b></div></div>') + '</div>' +
      '<div class="panel glass"><h2>Voces de Google para el lector</h2><p>Con una clave de Google Cloud (APIs y servicios › Cloud Text-to-Speech API, activa la API y crea una clave) el lector de libros puede leer con las voces en línea de Google, que suenan casi como una persona (con acento latino). Google regala cada mes 1 millón de caracteres con las voces Neural2 (unos 15 libros) y cobra lo que pase de ahí. Si usas la misma clave de YouTube, activa también esta API en ese proyecto.</p>' +
      (MV.acct.canEdit() ? '<label class="field">Clave de Google Cloud (Text-to-Speech)' + (MV.acct.isAdmin() ? ' · se comparte con todos los usuarios' : '') + '<input class="in f" id="ttsKey" value="' + esc(P.ttsKey || '') + '" autocomplete="off" placeholder="AIza…"></label><div class="btns"><button class="btn f" data-act="saveTtsKey">Guardar</button></div>'
        : '<div class="line"><div class="t"><b>' + (P.ttsKey ? 'Clave configurada por el administrador' : 'El administrador aún no ha puesto la clave') + '</b></div></div>') + '</div>' +
      '<div class="panel glass"><h2>Imágenes de los juegos (SteamGridDB)</h2><p>Con una clave gratis de SteamGridDB (crea tu cuenta en steamgriddb.com › Preferencias › API) la sección Juegos muestra fondos grandes y el logo de cada juego, como en las consolas modernas.</p>' +
      (MV.acct.canEdit() ? '<label class="field">Clave de SteamGridDB' + (MV.acct.isAdmin() ? ' · se comparte con todos los usuarios' : '') + '<input class="in f" id="sgdbKey" value="' + esc(P.sgdbKey || '') + '" autocomplete="off"></label><div class="btns"><button class="btn f" data-act="saveSgdbKey">Guardar</button></div>'
        : '<div class="line"><div class="t"><b>' + (P.sgdbKey ? 'Clave configurada por el administrador' : 'El administrador aún no ha puesto la clave') + '</b></div></div>') + '</div>' +
      (function () {
        var k = P.streamKeys || {}, fld = function (id, label, v) { return '<label class="field">' + label + '<input class="in f" id="' + id + '" value="' + esc(v || '') + '" autocomplete="off"></label>'; };
        return '<div class="panel glass"><h2>Canales en vivo de Twitch y Kick</h2><p>Para ver la lista de canales que están transmitiendo ahora, registra una aplicación gratis: en dev.twitch.tv › Console › Register Your Application (URL de redirección: http://localhost), y en kick.com › Ajustes › Developer › Crear aplicación. Copia aquí el Client ID y el Client Secret de cada una.' + (MV.acct.isAdmin() ? ' Se comparten con todos los usuarios.' : '') + '</p>' +
          (MV.acct.canEdit() ? fld('twId', 'Twitch · Client ID', k.twitchId) + fld('twSec', 'Twitch · Client Secret', k.twitchSecret) + fld('kkId', 'Kick · Client ID', k.kickId) + fld('kkSec', 'Kick · Client Secret', k.kickSecret) + '<div class="btns"><button class="btn f" data-act="saveStreamKeys">Guardar</button></div>'
            : '<div class="line"><div class="t"><b>' + (k.twitchId || k.kickId ? 'Configurado por el administrador' : 'El administrador aún no lo ha configurado') + '</b></div></div>') + '</div>';
      })();
  };
  SETTINGS.about = function () {
    return '<div class="panel glass"><h2>MiVibra TV</h2><p>Versión ' + esc(MV.device.version || '') + ' · ' + esc(MV.device.model || '') + '</p>' +
      '<div class="line"><div class="t"><b>Versión instalada: ' + esc(MV.device.versionCode || '—') + '</b><span>' + (MV.latestVersion ? (MV.latestVersion > (MV.device.versionCode || 0) ? 'Hay una versión nueva: ' + MV.latestVersion : 'Estás al día (última publicada: ' + MV.latestVersion + ')') : 'Toca Buscar para comparar con la última publicada') + '</span></div>' +
      (MV.autoActualiza ? '<span class="muted">Se actualiza sola al abrir</span>' : '<button class="btn f" data-act="checkUpdate">' + IC.refresh + (MV.pendingUpdate ? 'Actualizar ahora' : 'Buscar actualizaciones') + '</button>') + '</div>' +
      '<p>Reproductor de listas IPTV para Android TV, celular y tablet. MiVibra TV no incluye ni vende contenido: reproduce las listas que tú agregas y canales gratuitos públicos.</p>' +
      '<h3>Licencias y créditos</h3><p style="font-size:13px;line-height:1.6">Código de MiVibra TV: GPL-3.0 · Emulación: LibretroDroid y núcleos libretro (GPL; algunos núcleos solo permiten uso no comercial) · Avatares: alohe/avatars (MIT) · Reproductor: AndroidX Media3 (Apache 2.0) · Servidor del mando: NanoHTTPD (BSD) · Código QR: qrcode-generator (MIT) · Canales gratis: Free-TV/IPTV e iptv-org · Fichas: TMDB y MyAnimeList (Jikan) · Cine clásico: Internet Archive · Freedoom (BSD) · Íconos de consolas: KyleBing/retro-game-console-icons (CC BY 4.0) · Marcos de consolas: libretro/overlay-borders (MIT; colecciones Nosh01 y NyNy77).</p>' +
      '<p style="font-size:12px">Este producto usa la API de TMDB pero no está respaldado ni certificado por TMDB.</p></div>';
  };

  // ---------- Celular como mando (QR) ----------
  var remoteClients = 0;
  function showQR(box) {
    if (!box) return;
    if (!A) { box.innerHTML = '<p class="muted">Disponible en la app instalada.</p>'; return; }
    var r = JSON.parse(A.remoteStart());
    if ((!r.ok || !r.url) && MV.cloudRemote && MV.cloudRemote.ok()) {
      // Samsung / LG: el control funciona por internet (no hace falta estar en el mismo Wi-Fi)
      MV.cloudRemote.start();
      var cq = window.qrcode(0, 'M'); cq.addData(MV.cloudRemote.link()); cq.make();
      box.innerHTML = '<div class="qr">' + cq.createSvgTag({ cellSize: 6, margin: 24, scalable: true }) + '</div><div><p style="margin:0 0 6px">Escanea el código con la cámara del celular: se abre el control en el navegador, sin instalar nada.</p><p style="margin:0 0 10px">Código de esta TV: <b style="font:800 22px var(--brand);letter-spacing:2px">' + esc(MV.deviceCodePretty()) + '</b> · clave <b style="font:800 22px var(--brand);letter-spacing:3px">' + esc(MV.cloudRemote.key()) + '</b></p><p class="muted" id="remoteCount">Funciona por internet: cruceta, OK, Atrás, Inicio, reproducir, canales, accesos directos y escribir en el buscador.</p></div>';
      return;
    }
    if (!r.ok || !r.url) { box.innerHTML = '<p>Conecta este equipo a una red Wi-Fi para usar el celular como mando.</p>'; return; }
    var qr = window.qrcode(0, 'M'); qr.addData(MV.remoteLink(r, '')); qr.make();
    box.innerHTML = '<div class="qr">' + qr.createSvgTag({ cellSize: 6, margin: 24, scalable: true }) + '</div><div><p style="margin:0 0 6px">O abre en el navegador del celular:</p><h2 style="font:800 26px var(--brand);margin:0 0 10px">' + esc(r.url.replace(/^http:\/\//, '').replace(/\/$/, '')) + '</h2>' + keyLine(r) + '<p class="muted" id="remoteCount">' + countText(remoteClients) + '</p></div>';
  }
  /** Enlace del celular con la clave de vinculación (va dentro del QR). */
  MV.remoteLink = function (r, path) { return String(r.url || '').replace(/\/?$/, '/') + (path || '') + (r.key ? '?k=' + r.key : ''); };
  function keyLine(r) { return r.key ? '<p style="margin:0 0 10px">Clave: <b style="font:800 22px var(--brand);letter-spacing:3px">' + esc(r.key) + '</b> <span class="muted" style="font-size:13px">(ya va dentro del código)</span></p>' : ''; }
  MV.remoteKeyLine = keyLine;
  function countText(n) { return n ? n + (n === 1 ? ' celular conectado' : ' celulares conectados') : 'Esperando celulares…'; }
  MV.onRemoteClients = function (n, names) {
    if (n > remoteClients) MV.toast((names[n - 1] || 'Celular') + ' conectado como mando');
    remoteClients = n;
    var el = document.getElementById('remoteCount'); if (el) el.textContent = countText(n);
  };

  // ---------- Reproducción ----------
  var playing = null, replaced = null;
  /** Datos para buscar subtítulos externos de una película o episodio. */
  function subInfo(it, season, ep) {
    var m = it._meta || {};
    var o = { sTitle: MV.cleanTitle(it.name), sYear: String(it.year || m.year || ''), sTmdb: m.tmdbId || '', sImdb: m.imdb || '', sKind: it.type === 'series' || season ? 'tv' : 'movie', sSeason: season || 0, sEpisode: ep || 0 };
    // Id para los addons de subtítulos (Stremio): el del addon o el de IMDb
    // Los addons de subtítulos (OpenSubtitles) solo entienden IDs de IMDb (tt…): otros IDs (tmdb:, kitsu:) no sirven ahí
    if (it.st && it.st.id && /^tt\d+/.test(it.st.id)) { o.stSubId = season ? '' : it.st.id; if (!o.sImdb) o.sImdb = it.st.id.split(':')[0]; }
    if (!o.sImdb && it.st && /^tt\d+$/.test(it.st.id)) o.sImdb = it.st.id;
    return o;
  }
  function q(it, extra) {
    var nn = it.type === 'live' ? MV.nowNext(it) : {};
    // Nombre de la lista de cada enlace: en el reproductor se puede cambiar de lista (Ajustes › Lista)
    var srcNames = {};
    if (it.srcs) Object.keys(it.srcs).forEach(function (u) { var l = S.lists.find(function (x) { return x.id === it.srcs[u]; }); if (l) srcNames[u] = l.name; });
    else if (it.list) { var l0 = S.lists.find(function (x) { return x.id === it.list; }); if (l0 && it.url) srcNames[it.url] = l0.name; }
    return Object.assign({ srcNames: srcNames, id: it.key, url: it.url, title: it.name, subtitle: nn.now ? nn.now.t : (it.group || ''), num: it.num || '', ua: it.ua || '', ref: it.ref || '', alts: it.alts || [], poster: it.type === 'live' ? '' : MV.poster(it), logo: it.type === 'live' ? (it.logo || '') : '', cn: it.type === 'live' && it.country ? D.countryName(it.country) : '', sp: it.type === 'live' && (D.RX.sports.test(it.group || '') || /\b(espn|fox sports|tyc|dsports|directv sports|win sports|bein|gol ?tv|tudn|claro sports|sky sports|eurosport|dazn|nba|nfl|f1)\b/i.test(it.name || '')), fav: MV.isFav(it.key), private: !!it.adult, stk: it.stk || null }, it.type === 'live' ? {} : subInfo(it), extra || {});
  }
  /** Jellyfin: antes de abrir, se piden los segmentos de intro/resumen/créditos (máx. 1,5 s; si no responde, se abre igual). */
  function withSkips(req, ctx, go) {
    if (req.live || !MV.jfSegments) return go();
    var it = ctx.item || {}, items = (req.queue || []).slice(0, 40), jobs = [];
    items.forEach(function (x, n) {
      var ep = ctx.episodes ? ctx.episodes[(ctx.start || 0) + n] : null;
      var id = ep ? ep.jfId : (n === 0 ? it.jfId : ''), lid = ep ? ep.jfList : it.list;
      if (id && !x.skips) jobs.push(MV.jfSegments(lid, id).then(function (g) { if (g && g.length) x.skips = g; }));
    });
    if (!jobs.length) return go();
    var sent = false, fire = function () { if (!sent) { sent = true; go(); } };
    setTimeout(fire, 1500);
    Promise.all(jobs).then(fire, fire);
  }
  function launch(req, ctx) {
    // Lo último que abriste en el reproductor (canal, película, capítulo): el Inicio lo pone en el recuadro antes que YouTube
    if (!ctx.markTs) { ctx.markTs = 1; MV.save('lastPlayTs', Date.now()); if (MV.ytPlayer && MV.ytPlayer.isOpen()) MV.ytPlayer.close(); }
    if (!ctx.skipsDone) { ctx.skipsDone = true; return withSkips(req, ctx, function () { launch(req, ctx); }); }
    var isRom = ctx.item && ctx.item.type === 'rom';
    // Reproductor externo (Ajustes › Reproducción): canales, películas y series se abren en otra app
    if (P.extPlayer === 'ext' && !isRom) { req.ext = true; ctx.hinted = true; }
    if (!ctx.hinted && A && !(ctx.item && ctx.item.type === 'rom')) { ctx.hinted = true; return playerHint(!!req.live, function () { launch(req, ctx); }); }
    stopHeroPreview();
    if (MV.isKids() && +P.kidsLimit > 0 && MV.kidsLeft() <= 0) { kidsTimeUp(); return; }
    if (MV.audio && MV.audio.current() && !ctx.noRecord) MV.audio.stop();
    // Si había otro video abierto (por ejemplo en la ventana flotante), se cierra y su avance se guarda aparte
    if (playing) replaced = playing;
    playing = Object.assign({ started: Date.now() }, ctx); MV.kidsSessionStart(); MV.playing = true;
    // enlaces de Xtream con la clave y el servidor actuales de la lista (los guardados pueden ser viejos)
    if (MV.xtFresh && req.queue) req.queue.forEach(function (x) { if (!x) return; if (x.url) x.url = MV.xtFresh(x.url); if (Array.isArray(x.alts)) x.alts = x.alts.map(function (a) { return typeof a === 'string' ? MV.xtFresh(a) : a; }); });
    req.audioLang = P.audioLang; req.subLang = P.subLang; req.subKey = P.subKey || '';
    req.subAddons = MV.stremioSubBases ? MV.stremioSubBases() : [];
    // Los addons de subtítulos buscan por el ID de IMDb: si aún no se conoce (no se abrió la ficha), se pide antes de abrir el reproductor
    var q0 = (req.queue || [])[0], it0 = ctx.item;
    if (A && req.subAddons.length && !req.live && !req.ext && q0 && !q0.sImdb && !q0.stSubId && it0 && it0.type !== 'rom' && !ctx._metaTried && MV.meta) {
      ctx._metaTried = true;
      var done = false, play = function (m) {
        if (done) return; done = true;
        if (m && m.imdb) (req.queue || []).forEach(function (x) { if (!x.sImdb) x.sImdb = m.imdb; if (!x.sTmdb && m.tmdbId) x.sTmdb = m.tmdbId; });
        if (m && m.tmdbId && !it0._meta) it0._meta = m;
        A.play(JSON.stringify(req));
      };
      // Sin ID de IMDb en la ficha: se busca por nombre y año en Cinemeta (el catálogo de Stremio, sin claves)
      var go = function (m) {
        if (done) return;
        if (m && m.imdb) return play(m);
        if (!MV.cinemetaImdb) return play(m);
        MV.cinemetaImdb(MV.cleanTitle(it0.orig || it0.name) || it0.name, it0.year || (m && m.year) || '', it0.type === 'series' ? 'series' : 'movie')
          .then(function (tt) { play(tt ? Object.assign({}, m || {}, { imdb: tt }) : m); }, function () { play(m); });
      };
      setTimeout(function () { play(null); }, 4000);
      MV.meta(it0).then(go, function () { go(null); });
      return;
    }
    if (A) A.play(JSON.stringify(req));
    else { window.open(req.queue[req.index || 0].url, '_blank'); MV.onPlayerClosed({ id: ctx.item.key, position: 0, duration: 0, live: !!req.live }); }
  }
  MV.playItem = function (it, resume) {
    if (!it) return;
    // Al ver otra cosa (TV en vivo, película, serie…) YouTube se cierra: así el Inicio muestra lo último que viste
    if (it.type !== 'series' && it.type !== 'rom' && MV.ytPlayer && MV.ytPlayer.isOpen()) MV.ytPlayer.close();
    if (it.type === 'series') { MV.go('detail', it.key); return; }
    if (it.type === 'rom') { playRom(it.rom); return; }
    if (it.type === 'live') {
      // En el reproductor van todos los canales (con su país y si son de deportes) para la lista lateral
      var list = it.adult ? adultItems().filter(function (i) { return i.type === 'live'; }) : MV.visible(S.live);
      var CAP = MV.perf === 'high' ? 3000 : 1000;   // en TV box modestos se le pasan menos canales al reproductor (abre más rápido)
      var idx = Math.max(0, list.indexOf(it)), from = Math.max(0, Math.min(idx - CAP / 2, list.length - CAP)), slice = list.slice(from, from + CAP);
      // Recientes para la lista de canales del reproductor
      var recent = (MV.pdata().history || []).filter(function (h) { return h.type === 'live'; }).slice(0, 30).map(function (h) { return h.key; });
      launch({ queue: slice.map(function (c) { return q(c); }), index: slice.indexOf(it) < 0 ? 0 : slice.indexOf(it), live: true, recent: recent }, { item: it, list: slice });
      return;
    }
    // Enlaces que se resuelven al abrir (Internet Archive, MediaFire…): se averigua el archivo y se abre
    if (it.url && MV.srcNeedsResolve && MV.srcNeedsResolve(it.url) && !MV.dlLocal(it.key)) {
      MV.toast('Abriendo…', 1500);
      MV.srcResolve(it.url).then(function (u) { it.url = u; MV.playItem(it, resume); }, function (e) { MV.toast((e && e.message) || 'No se pudo abrir', 5000); });
      return;
    }
    var prog = resume ? MV.progressOf(it.key) : null;
    // Descargada: se ve desde el archivo (funciona sin internet)
    var local = MV.dlLocal(it.key);
    if (local) { launch({ queue: [q(it, { url: local, alts: [] })], index: 0, live: false, startMs: prog ? prog.pos : 0 }, { item: it }); return; }
    var go = function (url) {
      // Con varias fuentes (la misma película en varias listas) se muestra la lista para elegir de dónde verla
      var alts = (it.alts || []).filter(function (u) { return u && u !== url && !/^stalker:|^yt:/.test(u); });
      // Todas tus fuentes juntas: si los addons ya tienen enlaces de esta película (se piden al abrir la ficha), van de respaldo
      // detrás de tus listas (M3U, Xtream…). No se espera a nadie: solo se suman los que ya están listos.
      var imdb = (it._meta && it._meta.imdb) || it.imdb || '';
      var fromAddons = imdb && MV.stCached && it.type === 'movie' ? MV.stCached('movie', imdb) : null;
      if (fromAddons && fromAddons.length) {
        var extra = MV.stAutoSort(fromAddons.slice(), { name: MV.cleanTitle(it.name) || it.name, alt: it.orig || '', year: it.year || '' }).map(function (x) { return x.url; }).slice(0, 6);
        it.alts = (it.alts || []).concat(extra.filter(function (u) { return (it.alts || []).indexOf(u) < 0 && u !== url; }));
        alts = alts.concat(extra.filter(function (u) { return alts.indexOf(u) < 0 && u !== url; }));
      }
      if (P.askSource !== false && !/^stalker:|^file:/.test(url)) {
        var srcs = it.srcs || {}, nm0 = MV.cleanTitle(it.name) || it.name;
        var lst = [url].concat(alts).filter(function (u, k, a) { return u && a.indexOf(u) === k; }).map(function (u, k) {
          var lid = srcs[u] || (k === 0 ? it.list : ''), ln = listName(lid), lo = S.lists.find(function (x) { return x.id === lid; });
          return { url: u, kind: 'tu lista', name: ln || (k === 0 ? 'Tu lista' : 'Otra fuente · ' + (hostOf(u) || '')), ua: (lo && lo.ua) || (k === 0 ? it.ua : '') || '', lid: lid };
        });
        var hasAd = it.type === 'movie' && MV.stHasStreamers && MV.stHasStreamers();
        smartPick({ title: nm0, it: it, list: lst, opts: { name: nm0, alt: it.orig || '', year: it.year || '', olang: it.olang || '' },
          addon: hasAd ? function () { return imdbFor(it, 'movie', nm0).then(function (id) { return id ? { type: 'movie', id: id } : it._tmdbFound ? { type: 'movie', id: 'tmdb:' + it._tmdbFound } : null; }); } : null
        }).then(function (r) {
          if (r.lid) it._stLid = r.lid;
          launch({ queue: [q(it, { url: r.url, ua: r.ua || it.ua || '', ref: r.ref || it.ref || '', alts: r.alts })], index: 0, live: false, startMs: prog ? prog.pos : 0 }, { item: it });
        }).catch(function () {});
        return;
      }
      // Antes de abrir, se elige entre la versión principal y las de respaldo la que responde (así el video arranca de una).
      // Primero desde donde viene (tu lista); si ningún enlace abre, se busca en tus addons.
      var fb = it.type === 'movie' && MV.stremioPick && MV.stHasStreamers && MV.stHasStreamers();
      pickWorking(it, url).then(function (r) { launch({ queue: [q(it, { url: r.url, alts: r.alts, fallback: !!fb })], index: 0, live: false, startMs: prog ? prog.pos : 0 }, { item: it, fallbackSearch: fb ? function () { searchElsewhere(it, prog); } : null }); });
    };
    if (it.ia) { MV.toast('Preparando película…'); MV.archiveUrl(it).then(go).catch(function (e) { MV.toast(e.message); }); }
    else if (it.url) go(it.url);
    else if (it.st && P.askSource !== false && MV.stremioStreams && (MV.stAlt(it.st.id, it._meta && it._meta.imdb), true)) {
      var nmA = MV.cleanTitle(it.name) || it.name;
      smartPick({ title: nmA, it: it, list: [], opts: { name: nmA, alt: it.orig || '', year: it.year || '', olang: it.olang || '' }, addon: function () { return Promise.resolve({ type: it.st.type, id: it.st.id }); } })
        .then(function (r) { it._stLid = r.lid; launch({ queue: [q(it, { url: r.url, ua: r.ua || '', ref: r.ref || '', alts: r.alts })], index: 0, live: false, startMs: prog ? prog.pos : 0 }, { item: it }); }).catch(function () {});
    }
    else if (it.st && MV.stremioPick && (MV.stAlt(it.st.id, it._meta && it._meta.imdb), true)) MV.stremioPick(it.st.type, it.st.id, MV.cleanTitle(it.name) || it.name, false, false, { year: it.year || '', alt: it.orig || '', olang: it.olang || '' }).then(function (s) { it._stLid = s.lid; if (s.ua) it.ua = s.ua; if (s.ref) it.ref = s.ref; it.alts = s.rest || []; go(s.url); }).catch(function (e) { if (e.message !== 'cancelado') MV.toast(e.message, 6000); });
    else MV.toast('Este contenido ya no está disponible en tus listas');
  };
  /** Número de IMDb de un título por su nombre. Cinemeta conoce sobre todo los nombres en inglés; las novelas,
   *  los doramas y lo que en tu lista viene con nombre en español se buscan además en TMDB (en español). */
  /** IMDb de un título: el que ya trae, o por su ficha de TMDB (la de la lista o la que se aprendió), o por el nombre. */
  function imdbFor(it, type, name) {
    var tv = type === 'series', m0 = it._meta || {}, chain = Promise.resolve(null);
    var step = function (f) { chain = chain.then(function (id) { return id || Promise.resolve().then(f).catch(function () { return null; }); }); };
    var D = it._idDiag = [];
    var byTid = function (t) { t = String(t || '').replace(/^[a-z]+:/, ''); if (!/^\d+$/.test(t) || !MV.tmdb) return null; it._tmdbFound = t; return MV.tmdb('/' + (tv ? 'tv' : 'movie') + '/' + t + '/external_ids', '').then(function (x) { if (!(x && x.imdb_id)) D.push('TMDB ' + t + ' sin IMDb'); return x && /^tt\d+/.test(x.imdb_id || '') ? x.imdb_id : null; }, function (e) { D.push('TMDB: ' + ((e && e.message) || 'sin respuesta')); return null; }); };
    var im = m0.imdb || it.imdb || '', IM = MV.load('imdbOf', {}) || {}; if (!im && it.key && IM[it.key]) im = IM[it.key];   // el que ya se encontró antes
    step(function () { return /^tt\d+/.test(im) ? im : null; });
    // 1) por la ficha de TMDB (la que se ve en pantalla, la que trae la lista o la que se aprendió)
    [m0.tmdbId, it.ltid, it.tid].filter(function (t, k, a) { return t && a.indexOf(t) === k; }).forEach(function (t) { step(function () { return byTid(t); }); });
    // 2) pidiendo la ficha ahora (trae el IMDb)
    step(function () { return MV.meta ? MV.meta(it).then(function (m) { if (!m) return null; if (!it._meta) it._meta = m; return /^tt\d+/.test(m.imdb || '') ? m.imdb : byTid(m.tmdbId); }) : null; });
    // 3) por el nombre: el de la lista, el de la ficha, el original y sin el subtítulo ("John Carter: Entre dos mundos" → "John Carter")
    var n0 = name || MV.cleanTitle(it.name) || it.name;
    [n0, (it._meta && it._meta.title) || '', it.orig || '', String(n0).split(/\s*[:\-–]\s+/)[0]].filter(function (n, k, a) { return n && n.length > 1 && a.indexOf(n) === k; })
      .forEach(function (n) { step(function () { return findImdb(n, it.year || '', type, it.orig, D); }); });
    return chain.then(function (id) { if (id) { it.imdb = id; if (it.key && IM[it.key] !== id) { IM = MV.load('imdbOf', {}) || {}; var ks = Object.keys(IM); if (ks.length > 600) ks.slice(0, 200).forEach(function (k) { delete IM[k]; }); IM[it.key] = id; MV.save('imdbOf', IM); } } return id; });
  }
  MV.imdbFor = imdbFor;
  function findImdb(name, year, type, orig, D) {
    var tv = type === 'series', ym = String(name || '').match(/[(\[]\s*((19|20)\d{2})\s*[)\]]/);
    if (ym && !year) year = ym[1];
    name = (MV.cleanTitle(name) || name).replace(/[(\[]\s*(19|20)\d{2}\s*[)\]]/g, ' ').replace(/\s{2,}/g, ' ').trim();
    return MV.cinemetaImdb(name, year, type).then(function (id) {
      if (!id && D && !MV.tmdb) D.push('sin TMDB');
      if (id || !MV.tmdb) return id;
      var q = function (txt, lang) {
        return MV.tmdb('/search/' + (tv ? 'tv' : 'movie'), '&language=' + lang + '&query=' + encodeURIComponent(txt) + (year ? (tv ? '&first_air_date_year=' : '&year=') + year : '')).catch(function (e) { if (D) D.push('TMDB: ' + ((e && e.message) || 'sin respuesta')); throw e; }).then(function (r) {
          if (D && !(r && r.results && r.results.length)) D.push('TMDB no encontró «' + txt + '»');
          var rs = (r && r.results) || [], n = MV.norm(txt);
          var m = rs.filter(function (x) { return [x.name, x.title, x.original_name, x.original_title].some(function (t) { return t && MV.norm(t) === n; }); })[0] || rs[0];
          return m ? MV.tmdb('/' + (tv ? 'tv' : 'movie') + '/' + m.id + '/external_ids', '').then(function (x) { return x && /^tt\d+/.test(x.imdb_id || '') ? x.imdb_id : null; }) : null;
        });
      };
      return q(name, 'es-MX').then(function (id2) { return id2 || (orig && orig !== name ? q(orig, 'en-US') : null); });
    }).catch(function () { return null; });
  }
  /** La película no abrió desde tu lista: se busca la misma en tus addons (por su número de IMDb). */
  function searchElsewhere(it, prog) {
    var name = MV.cleanTitle(it.name) || it.name;
    MV.toast('Buscando «' + name + '» en otras fuentes…', 3000);
    imdbFor(it, 'movie', name).then(function (id) {
      if (!id) { MV.markDeadKey(it.key, true); throw new Error('No encontré «' + name + '» en otras fuentes'); }
      return MV.stremioPick('movie', id, name, false, false, { year: it.year || '', alt: it.orig || '', olang: it.olang, startMs: prog ? prog.pos : 0 });
    }).then(function (s) {
      // Se reproduce lo encontrado (sin volver a buscar si tampoco abre, para no quedar en un ciclo)
      if (!s || !s.url) throw new Error('No se encontró en otras fuentes');
      MV.markAliveKey(it.key);
      launch({ queue: [q(it, { url: s.url, ua: s.ua || '', ref: s.ref || '', alts: s.rest || [] })], index: 0, live: false, startMs: prog ? prog.pos : 0 }, { item: it });
    }).catch(function (e) { if (e && e.message === 'cancelado') return; if (!/^No encontré/.test((e && e.message) || '')) MV.markDeadKey(it.key, true); MV.toast((e && e.message) || 'No se encontró en otras fuentes', 4000); });
  }
  /** Capítulo de tus listas que no abrió: se busca en tus addons. Anime de 1.ª temporada: por Kitsu
   *  (como lo cuentan los addons de anime); lo demás, por IMDb con temporada y capítulo. */
  var KITSU = {};
  function kitsuId(name) {
    var k = MV.norm(name); if (KITSU[k] !== undefined) return Promise.resolve(KITSU[k]);
    // API pública de Kitsu (sin clave): se busca por nombre y se prefiere el que coincide exacto
    return MV.getJSON('https://kitsu.io/api/edge/anime?page%5Blimit%5D=5&filter%5Btext%5D=' + encodeURIComponent(name)).then(function (j) {
      var ds = (j && j.data) || [], n = MV.norm(name);
      var same = function (d) { var a = d.attributes || {}, t = a.titles || {}; return [a.canonicalTitle, t.en, t.en_jp, t.en_us].some(function (x) { return x && MV.norm(x) === n; }); };
      var m = ds.filter(same)[0] || ds[0];
      KITSU[k] = m && m.id ? 'kitsu:' + m.id : null; return KITSU[k];
    }).catch(function () { return null; });
  }
  function searchEpisodeElsewhere(series, eps, e) {
    var name = MV.cleanTitle(series.name) || series.name, label = name + ' T' + e.season + ' E' + e.ep;
    MV.toast('Buscando «' + label + '» en otras fuentes…', 3000);
    var anime = (MV.isAnimeIt && MV.isAnimeIt(series)) || series.anime;
    var opts = { name: name, alt: series.orig || '', olang: series.olang || '', year: series.year || '' };
    var byImdb = function () {
      return imdbFor(series, 'series', name).then(function (id) {
        if (!id) throw new Error('No encontré «' + name + '» en otras fuentes');
        return MV.stremioPick('series', id + ':' + e.season + ':' + e.ep, label, false, false, opts);
      });
    };
    // En Kitsu cada temporada es una ficha aparte: se usa para la 1.ª temporada; las demás, por IMDb (temporada y capítulo)
    (anime && +e.season <= 1 ? kitsuId(name).then(function (kid) {
      if (!kid) return byImdb();
      return MV.stremioPick('series', kid + ':' + e.ep, label, false, false, opts);
    }) : byImdb()).then(function (s) {
      if (!s || !s.url) throw new Error('No se encontró en otras fuentes');
      // Se reproduce el capítulo encontrado; si tampoco abre, no se vuelve a buscar (sin ciclos)
      e.url = s.url; e.ua = s.ua || ''; e.ref = s.ref || ''; e.alts = s.rest || []; e._fbDone = true;
      series._stLid = s.lid || ''; series._stSrc = s.src || '';
      var i = eps.indexOf(e); if (i >= 0) MV.playEpisode(series, i);
    }).catch(function (er) { if (er && er.message === 'cancelado') return; MV.toast((er && er.message) || 'No se encontró en otras fuentes', 4000); });
  }
  /** Siguiente capítulo de un addon: se busca en el mismo addon que funcionó, con la misma fuente si está (sin preguntar). */
  function sameAddonLink(series, e) {
    var lid = series._stLid; if (!lid || !e.stId || !MV.stremioStreams) return Promise.reject(new Error('sin addon'));
    if (series._meta && series._meta.imdb && !/^tt/.test(e.stId)) MV.stAlt(e.stId, series._meta.imdb + ':' + e.season + ':' + e.ep);
    return MV.stremioStreams('series', e.stId, lid).then(function (st) {
      st = (st || []).filter(function (x) { return x.url; });
      if (!st.length) throw new Error('sin enlaces');
      var same = st.filter(function (x) { return x.src === series._stSrc; });
      var lat = S.prefs.latOnly && MV.stLatLink ? (same.length ? same : st).filter(function (x) { return MV.stLatLink(x, MV.isAnimeIt && MV.isAnimeIt(series), series.olang === 'es'); }) : [];
      var pick = (lat.length ? lat : same.length ? same : st)[0];
      e.url = pick.url; e.ua = pick.ua; e.ref = pick.ref; e.alts = st.filter(function (x) { return x !== pick; }).map(function (x) { return x.url; }).slice(0, 6);
      return e;
    });
  }
  /** Mientras se ve un capítulo de addon, se deja listo el enlace del siguiente en el reproductor. */
  var nextWatch = null;
  function watchNextEp(series, eps, start) {
    clearInterval(nextWatch);
    if (!A || !A.playerQueue || !series._stLid) return;
    var busy = {}, ticks = 0;
    nextWatch = setInterval(function () {
      var q; try { q = JSON.parse(A.playerQueue()); } catch (e) { q = null; }
      if (!q || !q.open) { if (++ticks > 5) clearInterval(nextWatch); return; }
      ticks = 0;
      var ni = q.index + 1;
      if (ni >= q.len || (q.empty || []).indexOf(ni) < 0 || busy[ni]) return;
      var e = eps[start + ni]; if (!e) return;
      busy[ni] = 1;
      (e.url ? Promise.resolve(e) : sameAddonLink(series, e)).then(function (x) {
        A.playerSetUrl(ni, JSON.stringify({ url: x.url, ua: x.ua || '', ref: x.ref || '', alts: x.alts || [] }));
      }).catch(function () { busy[ni] = 0; busy[ni] = 'fail'; });
    }, 4000);
  }
  MV.playEpisode = function (series, i, resume, picked) {
    var eps = series.episodes || []; var e = eps[i]; if (!e) return;
    // Elegir de dónde reproducir el capítulo (tu lista y tus addons, probados en segundo plano)
    if (P.askSource !== false && !picked && !e._fbDone && !(series._stAuto && series._stLid) && !(e.url && /^(file:|stalker:)/.test(e.url)) && !e.stk && !MV.dlLocal(series.key + '#' + e.season + 'x' + e.ep)) {
      var nmS = MV.cleanTitle(series.name) || series.name, lstE = [];
      if (e.url) lstE.push({ url: e.url, ua: e.ua, ref: e.ref, kind: 'tu lista', name: listName(series.list) || 'Tu lista' });
      (e.alts || []).forEach(function (u) { lstE.push({ url: u, name: 'Otra fuente · ' + (hostOf(u) || '') }); });
      smartPick({ title: nmS + ' · T' + e.season + ' E' + e.ep, it: null, list: lstE, opts: { name: nmS, alt: series.orig || '', olang: series.olang || '', year: series.year || '' }, addon: function () { return epAddonId(series, e); } })
        .then(function (r) {
          if (r.url !== e.url) { e.url = r.url; e.ua = r.ua || ''; e.ref = r.ref || ''; }
          e.alts = r.alts; if (r.lid) { series._stLid = r.lid; series._stSrc = r.src || ''; }
          MV.playEpisode(series, i, resume, true);
        }).catch(function () {});
      return;
    }
    // Capítulo de un addon de Stremio: primero se pide el enlace (y se elige si hay varios)
    if (!e.url && e.stId && MV.stremioPick && !MV.dlLocal(series.key + '#' + e.season + 'x' + e.ep)) {
      if (series._meta && series._meta.imdb && !/^tt/.test(e.stId)) MV.stAlt(e.stId, series._meta.imdb + ':' + e.season + ':' + e.ep);
      // Si el capítulo anterior abrió bien con un addon, se usa el mismo sin preguntar
      if (series._stLid && series._stAuto) {
        series._stAuto = false;
        MV.toast('Siguiente capítulo: T' + e.season + ' E' + e.ep + '…', 3000);
        return sameAddonLink(series, e).then(function () { MV.playEpisode(series, i, resume, true); }).catch(function () { series._stLid = ''; MV.playEpisode(series, i, resume, true); });
      }
      MV.stremioPick('series', e.stId, (MV.cleanTitle(series.name) || series.name) + ' T' + e.season + ' E' + e.ep, false, false, { name: MV.cleanTitle(series.name) || series.name, alt: series.orig || '', olang: series.olang || '' }).then(function (s) { e.url = s.url; e.ua = s.ua; e.ref = s.ref; series._stLid = s.lid || ''; series._stSrc = s.src || ''; MV.playEpisode(series, i, resume); }).catch(function (er) { if (er.message !== 'cancelado') MV.toast(er.message, 6000); });
      return;
    }
    var poster = MV.poster(series);
    var queue = eps.slice(i).map(function (x) { return Object.assign({ id: series.key + '#' + x.season + 'x' + x.ep, url: x.url, title: series.name, subtitle: 'T' + x.season + ' E' + x.ep + ' · ' + x.title, ua: x.ua || '', ref: x.ref || '', alts: x.alts || [], poster: poster, stk: x.stk || null }, subInfo(series, x.season, x.ep), x.stId ? { stSubId: x.stId } : {}); });
    var k = series.key + '#' + e.season + 'x' + e.ep, prog = resume !== false ? MV.progressOf(k) : null;
    // Capítulos descargados: se ven desde el archivo
    var dls = {}; MV.dlList().forEach(function (d) { if (d.status === 'done') dls[d.key] = 'file://' + d.file; });
    queue.forEach(function (x) { if (dls[x.id]) x.url = dls[x.id]; });
    // Si el capítulo no abre desde tu lista, se busca el mismo capítulo en tus addons
    var fb = !!(MV.stremioPick && MV.stHasStreamers && MV.stHasStreamers());
    if (fb) queue.forEach(function (x, k) { var ek = eps[i + k]; if (!/^file:/.test(x.url || '') && !(ek && ek._fbDone) && !(picked && k === 0)) x.fallback = true; });
    launch({ queue: queue, index: 0, live: false, startMs: prog ? prog.pos : 0 }, { item: series, episodes: eps, start: i, fallbackSearch: fb ? function (r) { var ep = eps[i + ((r && r.index) || 0)]; if (ep) searchEpisodeElsewhere(series, eps, ep); } : null });
    if (series._stLid) setTimeout(function () { watchNextEp(series, eps, i); }, 3000);
  };
  /** Desde "Continuar viendo" del inicio de Android TV: sigue donde iba (espera a que cargue el catálogo). */
  MV.openFromHome = function (id, tries, detail) {
    tries = tries || 0;
    var base = String(id).split('#')[0], it = S.byKey[base] || (MV.reg && MV.reg[base]);
    if (!it || !MV.profile()) { if (tries < 60) setTimeout(function () { MV.openFromHome(id, tries + 1, detail); }, 500); return; }
    if (MV.isKids() && !MV.kidsOk(it)) return;
    if (detail) { MV.go('detail', it.key); return; }
    var m = String(id).match(/#(\d+)x(\d+)$/);
    if (it.type === 'series' && m) {
      MV.loadEpisodes(it).then(function (eps) {
        eps.sort(function (a, b) { return a.season - b.season || a.ep - b.ep; });
        it.episodes = eps;
        var i = eps.findIndex(function (e) { return +e.season === +m[1] && +e.ep === +m[2]; });
        if (i >= 0) MV.playEpisode(it, i, true); else MV.go('detail', it.key);
      }).catch(function () { MV.go('detail', it.key); });
      return;
    }
    MV.playItem(it, true);
  };
  // Idiomas que trae cada contenido (aprendidos al reproducirlo o informados por tu servidor Jellyfin)
  var TRK = MV.load('tracks', {});
  var LANG_NAMES = { es: 'Español', spa: 'Español', en: 'Inglés', eng: 'Inglés', ja: 'Japonés', jpn: 'Japonés', ko: 'Coreano', kor: 'Coreano', pt: 'Portugués', por: 'Portugués', fr: 'Francés', fra: 'Francés', fre: 'Francés', it: 'Italiano', ita: 'Italiano', de: 'Alemán', deu: 'Alemán', ger: 'Alemán', zh: 'Chino', zho: 'Chino', chi: 'Chino', ru: 'Ruso', rus: 'Ruso', hi: 'Hindi', hin: 'Hindi', tr: 'Turco', tur: 'Turco', ar: 'Árabe', ara: 'Árabe', th: 'Tailandés', tha: 'Tailandés' };
  var LANG2 = { spa: 'es', eng: 'en', jpn: 'ja', kor: 'ko', por: 'pt', fra: 'fr', fre: 'fr', ita: 'it', deu: 'de', ger: 'de', zho: 'zh', chi: 'zh', rus: 'ru', hin: 'hi', tur: 'tr', ara: 'ar', tha: 'th' };
  /** "spa|Latino" → { code: 'es', label: 'Español · Latino' }; sin repetir. */
  function langList(arr) {
    var out = [], seen = {};
    (arr || []).forEach(function (v) {
      var p = String(v).split('|'), raw = (p[0] || '').toLowerCase().split(/[-_]/)[0], extra = (p.slice(1).join('|') || '').trim();
      var code = LANG2[raw] || raw; if (!code || code === 'und') code = '';
      var name = LANG_NAMES[code] || (code ? code.toUpperCase() : '');
      if (/lat|419|m[eé]x/i.test(extra + ' ' + (p[0] || '')) && code === 'es') name = 'Español latino';
      else if (/castellano|espa[nñ]a|spain|es-es/i.test(extra + ' ' + (p[0] || '')) && code === 'es') name = 'Español (castellano)';
      var label = name || extra || 'Sin idioma indicado';
      if (extra && name && label.toLowerCase().indexOf(extra.toLowerCase()) < 0 && !/^(audio|track|pista|stereo|est[eé]reo|aac|ac3|eac3|dts|mp3|5\.1|2\.0|default)/i.test(extra)) label += ' · ' + extra;
      if (seen[label]) return; seen[label] = 1;
      out.push({ code: code, label: label });
    });
    return out;
  }
  function saveTracks(map) {
    Object.keys(map || {}).forEach(function (id) {
      var v = map[id]; if (!v) return;
      TRK[id] = { a: v.a || [], s: v.s || [], ts: Date.now() };
      // Capítulo de una serie: también cuenta para la serie completa
      var parent = id.indexOf('#') > 0 ? id.split('#')[0] : '';
      if (parent) { var pv = TRK[parent] || { a: [], s: [] }; (v.a || []).forEach(function (x) { if (pv.a.indexOf(x) < 0) pv.a.push(x); }); (v.s || []).forEach(function (x) { if (pv.s.indexOf(x) < 0) pv.s.push(x); }); pv.ts = Date.now(); TRK[parent] = pv; }
    });
    var ks = Object.keys(TRK); if (ks.length > 4000) ks.sort(function (a, b) { return (TRK[a].ts || 0) - (TRK[b].ts || 0); }).slice(0, ks.length - 3500).forEach(function (k) { delete TRK[k]; });
    MV.save('tracks', TRK);
  }
  // Enlaces que de verdad funcionaron y salud de cada servidor (para elegir la versión que arranca de una)
  var LINKS = MV.load('linkOk', {}), HOSTS = MV.load('hostHealth', {});
  function hostOf(u) { var m = String(u || '').match(/^https?:\/\/([^\/:?#]+)/i); return m ? m[1].toLowerCase() : ''; }
  function learnWorked(map) {
    Object.keys(map || {}).forEach(function (id) {
      var w = map[id]; if (!w || !w.url) return;
      var good = hostOf(w.url), orig = hostOf(w.orig);
      if (good) { HOSTS[good] = HOSTS[good] || { ok: 0, bad: 0 }; HOSTS[good].ok++; }
      if (w.tries > 0 && orig && orig !== good) { HOSTS[orig] = HOSTS[orig] || { ok: 0, bad: 0 }; HOSTS[orig].bad++; }
      if (w.url !== w.orig && !/^stalker:/.test(w.orig || '')) LINKS[id] = w.url; else delete LINKS[id];
    });
    var lk = Object.keys(LINKS); if (lk.length > 3000) lk.slice(0, lk.length - 2500).forEach(function (k) { delete LINKS[k]; });
    MV.save('linkOk', LINKS); MV.save('hostHealth', HOSTS);
  }
  MV.hostPenalty = function (u) { var h = HOSTS[hostOf(u)]; return h && h.bad >= 3 && h.bad > h.ok * 2 ? -12 : 0; };
  /** Lista de fuentes de un título (principal y respaldos de otras listas) para elegir antes de reproducir. */
  function sourcePick(it, urls) {
    var main = S.lists.find(function (l) { return l.id === it.list; });
    function tagsOf(u) {
      var t = [], low = u.toLowerCase();
      [['2160|4k|uhd', '4K'], ['1440|\\b2k\\b|qhd', '2K'], ['1080|fhd|full.?hd', '1080p'], ['720', '720p'], ['480|576|\\bsd\\b', '480p'], ['latino|lat\\b', 'Latino'], ['castellano', 'Castellano'], ['\\bsub', 'Subtitulado']].forEach(function (r) { if (new RegExp(r[0]).test(low)) t.push(r[1]); });
      var ext = (low.split('?')[0].match(/\.(mp4|mkv|m3u8|avi|ts)$/) || [])[1]; if (ext) t.push(ext.toUpperCase());
      if (LINKS[it.key] === u) t.unshift('Funcionó la última vez');
      if (MV.hostPenalty(u) < 0) t.push('Ha fallado antes');
      return t;
    }
    return new Promise(function (resolve, reject) {
      MV._srcPick = function (i) { MV.closeModal(true); var u = urls[+i]; resolve({ url: u, alts: urls.filter(function (x) { return x !== u; }) }); };
      MV.modal('<h2>¿De dónde quieres verla?</h2><p class="muted">' + urls.length + ' fuentes para “' + esc(MV.cleanTitle(it.name) || it.name) + '”. Si una no arranca, el reproductor prueba sola la siguiente.</p><div class="stpick">' +
        urls.map(function (u, i) {
          var name = i === 0 ? (main ? main.name : 'Fuente principal') : 'Fuente ' + (i + 1) + ' · ' + (hostOf(u) || 'otra lista');
          var tg = tagsOf(u);
          return '<button class="stopt f" data-act="srcPick" data-arg="' + i + '"' + (i ? '' : ' data-autofocus') + '><b>' + esc(name) + '</b>' + (tg.length ? '<span>' + tg.map(esc).join(' · ') + '</span>' : '') + '</button>';
        }).join('') + '</div><div class="btns"><button class="btn ghost f" data-act="confirmNo">Cancelar</button></div>', { onClose: function () { reject(new Error('cancelado')); } });
    });
  }
  /**
   * Elegir de dónde reproducir, con prueba en segundo plano: se muestran tus fuentes al instante, se van probando
   * (y se suman las de tus addons cuando llegan); la que responde se marca "✓ Funciona" y queda arriba para tocarla.
   * o = { title, it, list: [{url, name, ua, ref}], addon: () => Promise<{type,id}|null>, opts }
   */
  function smartPick(o) {
    // Si se acaba de elegir fuente para este mismo título, no se vuelve a abrir la ventana (toques dobles)
    if (MV._spLast && MV._spLast.t === o.title && Date.now() - MV._spLast.at < 2500) return Promise.reject(new Error('repetido'));
    var SRC = [], done = false, best = -1, touched = false, addonsDone = !o.addon, probing = 0, qi = 0, BUSY = {};
    // cuenta de un enlace Xtream (servidor + usuario): de a una prueba por cuenta
    function acctOf(u) { var m = /^https?:\/\/([^\/]+)\/(?:movie|series|live)\/([^\/]+)\//i.exec(String(u || '')); return m ? (m[1] + '|' + m[2]).toLowerCase() : ''; }
    var canProbe = !!(A && A.probe);
    function tagsOf(u) {
      var t = [], low = String(u).toLowerCase();
      [['latino|lat\\b', 'Latino'], ['castellano', 'Castellano'], ['\\bsub', 'Subtitulado']].forEach(function (r) { if (new RegExp(r[0]).test(low)) t.push(r[1]); });
      var ext = (low.split('?')[0].match(/\.(mp4|mkv|m3u8|avi|ts)$/) || [])[1]; if (ext) t.push(ext.toUpperCase());
      if (o.it && LINKS[o.it.key] === u) t.unshift('Funcionó la última vez');
      return t;
    }
    // Calidad de cada fuente (4K, 2K, 1080p, 720p…): sale del nombre, la descripción del addon o el enlace;
    // si es HLS (.m3u8) y no lo dice, se lee de la lista de calidades al probarla.
    function qualityOf(txt) {
      var t = ' ' + String(txt || '').toLowerCase().replace(/[._\-\[\]()|]/g, ' ') + ' ', Q = [[/\b(2160p?|4k|uhd|ultra ?hd)\b/, '4K', 6], [/\b(1440p?|2k|qhd)\b/, '2K', 5], [/\b(1080p?|1080i|fhd|full ?hd)\b/, '1080p', 4], [/\b(720p?|hd ?rip|hdtv)\b/, '720p', 3], [/\b(576p?|540p?|480p?|sd|dvd ?rip)\b/, '480p', 2], [/\b(hdcam|cam|cam ?rip|ts ?rip|telesync)\b/, 'CAM', 0], [/\b(360p?|240p?)\b/, '360p', 1]];
      for (var k = 0; k < Q.length; k++) if (Q[k][0].test(t)) return { q: Q[k][1], r: Q[k][2], hdr: /\b(hdr10\+?|hdr|dolby ?vision|dovi|dv)\b/.test(t) };
      return null;
    }
    function qFromHeight(h) { return h >= 2000 ? '4K' : h >= 1400 ? '2K' : h >= 1000 ? '1080p' : h >= 700 ? '720p' : h >= 460 ? '480p' : h ? '360p' : ''; }
    var QCOL = { '4K': '#b388ff', '2K': '#5ec8ff', '1080p': '#3ecf8e', '720p': '#ffd166', '480p': '#c9c2ba', '360p': '#9aa0a6', 'CAM': '#ff6b6b' };
    function qBadge(x) { if (!x.q) return ''; return '<em style="display:inline-block;margin-right:8px;padding:2px 8px;border-radius:8px;font-style:normal;font-size:.78em;font-weight:800;vertical-align:1px;background:' + QCOL[x.q] + ';color:#111">' + x.q + (x.hdr ? ' HDR' : '') + '</em>'; }
    function setQ(i, q, hdr) { var x = SRC[i]; if (!x || !q) return; x.q = q; x.hdr = !!hdr; var b = document.querySelector('#spR' + i + ' b'); if (b) b.innerHTML = qBadge(x) + esc(x.name); banner(); }
    // Lee la calidad real de una lista HLS (RESOLUTION=…x…), sin bajar el video
    function hlsQuality(i) {
      var x = SRC[i]; if (!x || x.q || !/\.m3u8(\?|$)/i.test(x.url) || !MV.getText) return;
      var hd = {}; if (x.ua || (o.it && o.it.ua)) hd['User-Agent'] = x.ua || o.it.ua; if (x.ref || (o.it && o.it.ref)) hd.Referer = x.ref || o.it.ref;
      MV.getText(MV.xtFresh ? MV.xtFresh(x.url) : x.url, hd, true).then(function (txt) {
        var m, max = 0, re = /RESOLUTION=(\d+)x(\d+)/gi; while ((m = re.exec(String(txt || '')))) max = Math.max(max, +m[2], Math.round(+m[1] * 9 / 16));
        if (max) setQ(i, qFromHeight(max), /VIDEO-RANGE=PQ|VIDEO-RANGE=HLG/i.test(txt));
      }).catch(function () {});
    }
    // Por qué una cuenta Xtream no deja abrir: se le pregunta al servidor (vencida, conexiones en uso, bloqueada…)
    var WHY = {};
    function xtWhy(i, url, code) {
      var u = MV.xtFresh ? MV.xtFresh(url) : url, m = /^(https?:\/\/[^\/]+)\/(?:movie|series|live)\/([^\/]+)\/([^\/]+)\//i.exec(u); if (!m) return;
      var k = m[1] + '|' + m[2], k0 = k.toLowerCase();
      var p = WHY[k] || (WHY[k] = (MV.getSmallJSON || MV.getJSON)(m[1] + '/player_api.php?username=' + m[2] + '&password=' + m[3]).catch(function () { return null; }));
      p.then(function (j) {
        var ui = j && j.user_info, msg;
        if (!ui) msg = 'El servidor no responde a la cuenta (' + code + ')';
        else if (+ui.auth === 0) msg = 'Usuario o contraseña ya no son válidos: actualízalos en Ajustes › Listas';
        else if (ui.status && !/^active$/i.test(ui.status)) msg = 'La cuenta está ' + ({ Expired: 'vencida', Banned: 'bloqueada', Disabled: 'desactivada' }[ui.status] || ui.status);
        else if (ui.exp_date && +ui.exp_date * 1000 < Date.now()) msg = 'La cuenta venció el ' + new Date(+ui.exp_date * 1000).toLocaleDateString('es-CO');
        else if (+ui.max_connections && +ui.active_cons >= +ui.max_connections) msg = 'La cuenta está en uso (' + ui.active_cons + ' de ' + ui.max_connections + ' conexiones): cierra la otra pantalla';
        else {
          // activa: se prueba como reproductor conocido y por la dirección que da el servidor (a veces cambió)
          var si = j.server_info || {}, alt = si.url ? ((si.server_protocol || 'http') + '://' + si.url + ((si.server_protocol === 'https' ? si.https_port : si.port) ? ':' + (si.server_protocol === 'https' ? si.https_port : si.port) : '')) : '';
          var tries = [], uas = ['IPTVSmartersPro', 'VLC/3.0.20 LibVLC/3.0.20', 'okhttp/4.12.0'];
          uas.forEach(function (ua) { tries.push({ url: u, ua: ua }); }); if (alt && alt.toLowerCase() !== m[1].toLowerCase()) { tries.push({ url: alt + u.slice(m[1].length), ua: '' }); tries.push({ url: alt + u.slice(m[1].length), ua: uas[0] }); }
          status(i, '… La cuenta está activa: probando otra forma de abrirlo', '#ffd166');
          (function next(k) {
            if (k >= tries.length) { status(i, '✕ ' + esc('La cuenta está activa pero el servidor rechazó este video (' + code + '): puede que ya no lo tengan'), '#ff6b6b', true); return; }
            MV.call('probe', [JSON.stringify([tries[k]])]).then(function (res) { var r = res && res[0];
              if (r && r.ok) { var x = SRC[i]; x.url = tries[k].url; x.ua = tries[k].ua; x.ok = true; x.ms = r.ms; try { var U = MV.load('xtStreamUa', {}) || {}; U[k0] = { ua: tries[k].ua, base: tries[k].url === u ? '' : alt }; MV.save('xtStreamUa', U); } catch (e) {}
                var rr = document.getElementById('spR' + i); if (rr) rr.style.opacity = 1; status(i, '✓ Funciona · ' + (r.ms / 1000).toFixed(1) + ' s', '#3ecf8e'); if (best < 0) best = i; banner(); }
              else next(k + 1); }).catch(function () { next(k + 1); });
          })(0);
          return;
        }
        status(i, '✕ ' + esc(msg), '#ff6b6b', true);
      });
    }
    function row(x, i) {
      var tg = (x.tags || []).concat(tagsOf(x.url)).filter(function (v, k, a) { return v && a.indexOf(v) === k; });
      if (!x.q) { var qq = qualityOf([x.name, x.src, (x.tags || []).join(' '), String(x.url).split('?')[0]].join(' ')); if (qq) { x.q = qq.q; x.hdr = qq.hdr; } }
      return '<button class="stopt f" data-act="spPick" data-arg="' + i + '" id="spR' + i + '"><b>' + qBadge(x) + esc(x.name) + '</b>' +
        '<span id="spS' + i + '" style="font-weight:700">' + (canProbe ? '… Probando' : '') + '</span>' + (tg.length ? '<span>' + tg.map(esc).join(' · ') + '</span>' : '') + '</button>';
    }
    function add(list) {
      var box = document.getElementById('spList'); if (!box) return;
      var U = MV.load('xtStreamUa', {}) || {};
      list.forEach(function (x) {
        if (!x.url || SRC.some(function (y) { return y.url === x.url; })) return;
        var mm = /^(https?:\/\/[^\/]+)\/(?:movie|series|live)\/([^\/]+)\//i.exec(x.url), lk = mm && U[(mm[1] + '|' + mm[2]).toLowerCase()];
        if (lk) { if (lk.ua && !x.ua) x.ua = lk.ua; if (lk.base) x.url = lk.base + x.url.slice(mm[1].length); }
        // Si una fila no se puede dibujar completa, sale simple: un enlace que funciona nunca se pierde
        var i = SRC.length, h;
        try { h = row(x, i); } catch (e) { h = '<button class="stopt f" data-act="spPick" data-arg="' + i + '" id="spR' + i + '"><b>' + esc(String(x.name || x.src || 'Enlace')) + '</b><span id="spS' + i + '" style="font-weight:700">' + (canProbe ? '… Probando' : '') + '</span></button>'; }
        SRC.push(x);
        // Tu addon principal sale arriba de la lista
        if (x.lid && MV.stIsPrio(x.lid)) { var tmp = document.createElement('div'); tmp.innerHTML = h; var el0 = tmp.firstChild, firstNon = [].filter.call(box.children, function (c) { var k = SRC[+c.getAttribute('data-arg')]; return !(k && k.lid && MV.stIsPrio(k.lid)); })[0]; if (el0) box.insertBefore(el0, firstNon || null); }
        else box.insertAdjacentHTML('beforeend', h);
      });
      try { pump(); } catch (e) { banner(); }
    }
    function status(i, html, color, dim) {
      var el = document.getElementById('spS' + i); if (el) { el.innerHTML = html; el.style.color = color; }
      var r = document.getElementById('spR' + i); if (r && dim) r.style.opacity = '.55';
    }
    var adMsg = '';
    function banner() {
      var b = document.getElementById('spBest'); if (!b) return;
      var ad = adMsg ? '<p class="muted" style="margin:2px 0 8px;font-size:.88em">' + esc(adMsg) + '</p>' : '';
      if (best >= 0) {
        // Todas las que funcionan, la más rápida primero (de tu lista y de cada addon)
        var okL = SRC.map(function (x, i) { return { x: x, i: i }; }).filter(function (o2) { return o2.x.ok; }).sort(function (a2, b2) { var pa = a2.x.lid && MV.stIsPrio(a2.x.lid) ? 0 : 1, pb = b2.x.lid && MV.stIsPrio(b2.x.lid) ? 0 : 1; return pa - pb || (a2.x.ms || 0) - (b2.x.ms || 0); }).slice(0, 5);
        var first = !document.getElementById('spGo');
        b.innerHTML = okL.map(function (o2, k) {
          return '<button class="btn f" data-act="spPick" data-arg="' + o2.i + '"' + (k ? '' : ' id="spGo"') + ' style="width:100%;margin-bottom:6px;justify-content:flex-start;background:' + (k ? 'rgba(62,207,142,.18)' : '#3ecf8e') + ';color:' + (k ? '#c9f5e2' : '#0b1a12') + ';border-color:#3ecf8e">▶ ' + qBadge(o2.x) + 'Funciona en: ' + esc(o2.x.name) + (o2.x.kind ? ' <small style="opacity:.75;margin-left:6px">' + esc(o2.x.kind) + '</small>' : '') + '</button>';
        }).join('') + ad;
        if (!touched && first) { var g = document.getElementById('spGo'); if (g) g.focus(); }
      } else if (addonsDone && SRC.every(function (y) { return y.qd; }) && !probing && canProbe) {
        b.innerHTML = '<p class="muted" style="margin:4px 0">' + (SRC.length ? 'Ninguna fuente respondió a la prueba. Puedes intentar igual con cualquiera.' : 'No encontré fuentes para este título.') + '</p>' + ad;
      } else {
        // Sin letreros de espera: siluetas hasta que llega la primera fuente
        b.innerHTML = (SRC.length ? '' : '<div class="stopt ghost"></div><div class="stopt ghost"></div><div class="stopt ghost"></div>') + ad;
      }
    }
    // Se prueban de a 6 a la vez (nunca dos de la misma cuenta); cada resultado se muestra apenas llega
    function pump() {
      if (!canProbe) { banner(); return; }
      while (probing < 6 && !done) {
        // la siguiente sin probar cuya cuenta no se esté probando ya
        var nx = -1; for (var j = 0; j < SRC.length; j++) if (!SRC[j].qd && !BUSY[acctOf(SRC[j].url)] && SRC[j].lid && MV.stIsPrio(SRC[j].lid)) { nx = j; break; }
        if (nx < 0) for (j = 0; j < SRC.length; j++) if (!SRC[j].qd && !BUSY[acctOf(SRC[j].url)]) { nx = j; break; }
        if (nx < 0) break; SRC[nx].qd = true; qi++;
        (function (i) {
          probing++;
          var x = SRC[i], acc = acctOf(x.url); if (acc) BUSY[acc] = 1;
          var one = function () { return MV.call('probe', [JSON.stringify([{ url: MV.xtFresh ? MV.xtFresh(x.url) : x.url, ua: x.ua || (o.it && o.it.ua) || '', ref: x.ref || (o.it && o.it.ref) || '' }])]).then(function (res) { return res && res[0]; }); };
          one().then(function (r) { return r && !r.ok && (r.code === 401 || r.code === 403 || r.code === 458 || r.code === 509) ? new Promise(function (ok) { setTimeout(ok, 1500); }).then(one) : r; }).then(function (r) {
            if (acc) delete BUSY[acc];
            if (r && r.ok) { x.ok = true; x.ms = r.ms; status(i, '✓ Funciona · ' + (r.ms / 1000).toFixed(1) + ' s', '#3ecf8e'); if (best < 0) best = i; hlsQuality(i); }
            else if (r && (r.code === 401 || r.code === 403) && acc) { status(i, '✕ La cuenta no deja abrirlo (' + r.code + ') · revisando la cuenta…', '#ff6b6b', true); xtWhy(i, x.url, r.code); }
            else status(i, r && (r.code === 401 || r.code === 403) ? '✕ La cuenta no deja abrirlo (' + r.code + '): puede estar en uso en otro equipo' : '✕ No responde' + (r && r.code ? ' (' + r.code + ')' : ''), '#ff6b6b', true);
          }).catch(function () { if (acc) delete BUSY[acc]; status(i, 'Sin probar', '#9aa0a6'); }).then(function () { probing--; banner(); pump(); });
        })(nx);
      }
      banner();
    }
    return new Promise(function (resolve, reject) {
      MV._spPick = function (i) {
        var x = SRC[+i]; if (!x) return; done = true;
        // El toque que eligió la fuente no debe caer en el capítulo o botón que queda debajo al cerrarse (volvía a abrir esta ventana)
        var until = Date.now() + 900, blk = function (ev) { if (Date.now() < until) { ev.stopPropagation(); ev.preventDefault(); } };
        ['click', 'pointerup', 'touchend', 'mouseup'].forEach(function (t) { document.addEventListener(t, blk, true); });
        setTimeout(function () { ['click', 'pointerup', 'touchend', 'mouseup'].forEach(function (t) { document.removeEventListener(t, blk, true); }); }, 950);
        MV._spLast = { t: o.title, at: Date.now() };
        MV.closeModal(true);
        // Las demás quedan de respaldo: primero las que respondieron
        var rest = SRC.filter(function (y) { return y !== x; }).sort(function (a, b) { return (b.ok ? 1 : 0) - (a.ok ? 1 : 0); }).map(function (y) { return y.url; });
        resolve({ url: x.url, ua: x.ua || '', ref: x.ref || '', lid: x.lid || '', src: x.src || '', alts: rest.slice(0, 8) });
      };
      MV.modal('<h2>¿De dónde quieres verla?</h2><p class="muted">“' + esc(o.title) + '”. ' + (canProbe ? 'Mientras eliges, la app prueba cada fuente y te muestra cuál funciona.' : 'Elige una fuente.') + '</p>' +
        '<div id="spBest"></div><div class="stpick" id="spList"></div><div class="btns"><button class="btn ghost f" data-act="confirmNo">Cancelar</button></div>',
        { onClose: function () { done = true; reject(new Error('cancelado')); } });
      var md = document.querySelector('.modal') || document.body;
      md.addEventListener('keydown', function () { touched = true; }, { once: true });
      md.addEventListener('pointerdown', function () { touched = true; }, { once: true });
      add(o.list || []);
      if (!SRC.length) { var f = document.querySelector('[data-act="confirmNo"]'); if (f) f.focus(); } else { var r0 = document.getElementById('spR0'); if (r0) r0.focus(); }
      if (o.addon) {
        var addonT = new Promise(function (_, rej) { setTimeout(function () { rej(new Error('lento')); }, 25000); });
        Promise.race([o.addon().then(function (ad) {
          if (!ad || !ad.id || done) { var dg = (o.it && o.it._idDiag || []).filter(function (v, k, a) { return a.indexOf(v) === k; }).slice(0, 3).join(' · '); adMsg = 'No pude identificar este título para buscarlo en tus addons.' + (dg ? ' (' + dg + ')' : ''); return []; }
          MV._stTorrents = 0; MV._stTorSrc = []; MV._stDiag = {};
          // Cada addon se muestra y se empieza a probar apenas responde (sin esperar al más lento)
          var toRow = function (x) {
            var lang = MV.stLang ? MV.stLang(x) : '', ln = listName(x.lid) || 'Addon';
            var label = String(x.src || '').replace(/\s+/g, ' ').trim();
            return { url: x.url, ua: x.ua, ref: x.ref, lid: x.lid, src: x.src, kind: 'addon', name: ln + (label && label.toLowerCase() !== ln.toLowerCase() ? ' · ' + label.slice(0, 30) : ''), tags: [lang === 'lat' ? 'Latino' : lang === 'cast' ? 'Castellano' : lang === 'sub' ? 'Subtitulado' : '', String(x.title || '').split(/\n/)[0].slice(0, 60)] };
          };
          var onPart = function (part) {
            if (done || !part || !part.length) return;
            var pp = part.filter(function (x) { return x.url; }); if (MV.stAutoSort) pp = MV.stAutoSort(pp.slice(), o.opts || { name: o.title }, ad.anime);
            var nAd = SRC.filter(function (y) { return y.kind === 'addon'; }).length; if (nAd >= 24) return;
            add(pp.slice(0, Math.min(8, 24 - nAd)).map(toRow));
          };
          return MV.stremioStreams(ad.type, ad.id, '', onPart).then(function (st) {
            st = (st || []).filter(function (x) { return x.url; });
            if (MV.stAutoSort) st = MV.stAutoSort(st.slice(), o.opts || { name: o.title }, ad.anime);
            // Qué dijo cada addon (para que sepas por qué alguno no aparece)
            var D = MV._stDiag || {}, names = Object.keys(D);
            var withL = names.filter(function (n) { return typeof D[n] === 'number' && D[n] > 0; });
            if (!names.length) st.forEach(function (x) { var n = listName(x.lid); if (n && withL.indexOf(n) < 0) withL.push(n); });   // (ya estaban pedidos)
            var without = names.filter(function (n) { return withL.indexOf(n) < 0; }).map(function (n) { return n + (typeof D[n] === 'string' && D[n] ? ' (' + D[n] + ')' : D[n] === undefined ? ' (aún no responde: sus enlaces aparecen aquí apenas llegue)' : ' (sin enlaces)'); });
            adMsg = (withL.length ? 'Addons con enlaces: ' + withL.join(', ') + '. ' : 'Tus addons no tienen enlaces directos para este título. ') + (without.length ? 'Sin enlaces: ' + without.join(', ') + '.' : '');
            return st.slice(0, 14).map(toRow);
          });
        }), addonT]).catch(function (e) { adMsg = e && e.message === 'lento' ? 'Tus addons tardaron demasiado en responder (revisa tu conexión o los addons en Ajustes).' : 'Tus addons no respondieron.'; return []; }).then(function (list) { addonsDone = true; if (!done) { try { add(list); } catch (e) {} banner(); } });
      }
    });
  }
  MV.smartPick = smartPick;
  /** Para un capítulo: el id con el que lo buscan tus addons (Kitsu para anime de 1.ª temporada; si no, IMDb:temporada:capítulo). */
  function epAddonId(series, e) {
    if (e.stId) return Promise.resolve({ type: 'series', id: e.stId });
    if (!(MV.stHasStreamers && MV.stHasStreamers())) return Promise.resolve(null);
    var name = MV.cleanTitle(series.name) || series.name, anime = (MV.isAnimeIt && MV.isAnimeIt(series)) || series.anime;
    var byImdb = function () {
      return imdbFor(series, 'series', name).then(function (id) { return id ? { type: 'series', id: id + ':' + e.season + ':' + e.ep } : null; });
    };
    return anime && +e.season <= 1 ? kitsuId(name).then(function (kid) { return kid ? { type: 'series', id: kid + ':' + e.ep, anime: true } : byImdb(); }) : byImdb();
  }
  function listName(id) { var l = S.lists.find(function (x) { return x.id === id; }); return l ? l.name : ''; }
  /** Elige el enlace que responde: primero el que ya funcionó antes, luego la mejor calidad que conteste (máx. 3 s de espera). */
  function pickWorking(it, url) {
    var alts = (it.alts || []).filter(function (u) { return u && !/^stalker:|^yt:/.test(u); });
    var cands = [LINKS[it.key], url].concat(alts).filter(function (u, i, a) { return u && a.indexOf(u) === i && (u === url || u === LINKS[it.key] || alts.indexOf(u) >= 0); });
    var plain = function (first) { var rest = cands.filter(function (u) { return u !== first; }); return { url: first, alts: rest }; };
    if (!A || it.stk || cands.length < 2) return Promise.resolve(plain(cands[0] || url));
    var probe = MV.call('probe', [JSON.stringify(cands.slice(0, 4).map(function (u) { return { url: MV.xtFresh ? MV.xtFresh(u) : u, ua: it.ua || '', ref: it.ref || '' }; }))]).catch(function () { return null; });
    var timer = new Promise(function (r) { setTimeout(function () { r(null); }, 3000); });
    return Promise.race([probe, timer]).then(function (res) {
      if (!res || !res.length) return plain(cands[0]);
      for (var i = 0; i < res.length; i++) if (res[i] && res[i].ok) return plain(cands[i]);
      return plain(cands[0]);
    });
  }
  MV.onPlayerClosed = function (r) {
    var ctx;
    if (r && r.worked) try { learnWorked(r.worked); } catch (e) {}
    if (r && r.tracks) try { saveTracks(r.tracks); } catch (e) {}
    // Favoritos marcados desde el reproductor
    // (Con el APK nuevo vienen como estado final y guardados en el equipo; si no, como cambios)
    var favDone = false; try { favDone = MV.applyPendingFavs(); } catch (e) {}
    if (!favDone && r && r.favToggles && r.favToggles.length) r.favToggles.forEach(function (id) {
      var it = S.byKey[id] || (MV.reg && MV.reg[id]) || (id.indexOf('#') > 0 ? S.byKey[id.split('#')[0]] : null);
      if (it) MV.toggleFav(it);
    });
    MV.playing = false;
    if (MV.rerenderAfterPlayer) MV.rerenderAfterPlayer();
    if (MV.imgScan) setTimeout(function () { MV.imgScan(document); }, 400);
    if (r && r.replaced) { ctx = replaced; replaced = null; if (!ctx) return; }
    else if (playing) { ctx = playing; playing = null; }
    else {
      // En TV con poca memoria, Android a veces reinicia la app mientras ves algo y se pierde qué se estaba viendo.
      // Con lo que devuelve el reproductor (id y posición) se guarda igual en "Seguir viendo".
      if (!r || !r.id) return;
      var id = r.id, base = id.split('#')[0], par = S.byKey[base] || (MV.reg && MV.reg[base]);
      var m = id.indexOf('#') > 0 && id.split('#')[1].match(/^(\d+)x(\d+)$/);
      if (par && m) { MV.recordPlay({ key: id, type: 'episode', name: par.name + ' · T' + m[1] + ' E' + m[2], poster: MV.poster(par), group: par.group, parent: par.key }, r); MV.recordPlay(par, null); }
      else { var it1 = S.byKey[id] || (MV.reg && MV.reg[id]); if (it1) MV.recordPlay(it1, r); }
      MV.rerender(); return;
    }
    // El addon que te funcionó (viste más de un minuto) va primero la próxima vez
    if (ctx.item && ctx.item._stLid && r && r.position > 60000) try { var wl = MV.load('stWorkedLid', {}) || {}; wl[ctx.item._stLid] = Date.now(); MV.save('stWorkedLid', wl); } catch (e) {}
    if (MV.ach) try { MV.ach.onWatched(ctx, r || {}); } catch (e) {}
    MV.kidsSessionEnd();
    if (ctx.noRecord) { MV.rerender(); return; }
    if (r && r.failed && ctx.fallbackSearch) { ctx.fallbackSearch(r); return; }
    // Se vio de verdad: deja de contar como "sin enlaces"
    if (r && !r.failed && r.position > 30000 && ctx.item && MV.markAliveKey) MV.markAliveKey(ctx.item.key);
    if (ctx.list && r.index != null && ctx.list[r.index]) { MV.recordPlay(ctx.list[r.index], r); }
    else if (ctx.episodes) {
      var e = ctx.episodes[ctx.start + (r.index || 0)];
      if (e) MV.recordPlay({ key: ctx.item.key + '#' + e.season + 'x' + e.ep, type: 'episode', name: ctx.item.name + ' · T' + e.season + ' E' + e.ep, poster: MV.poster(ctx.item), url: e.url, group: ctx.item.group, parent: ctx.item.key }, r);
      MV.recordPlay(ctx.item, null);
    } else MV.recordPlay(ctx.item, r);
    if (r && r.wantNext && ctx.episodes && ctx.item) {
      var nx = ctx.start + (r.index || 0) + 1;
      if (ctx.episodes[nx]) { ctx.item._stAuto = true; setTimeout(function () { MV.playEpisode(ctx.item, nx, false); }, 300); }
    }
    if (r.live && ctx.list && ctx.list[r.index]) { var ch = ctx.list[r.index]; var el = document.querySelector('[data-key="' + ch.key.replace(/"/g, '\\"') + '"]'); }
    MV.rerender();
  };

  // ---------- Juegos: abrir ROM ----------
  /** Motor de cada consola: 'interno' (emulador de MiVibra) o 'retroarch' (app RetroArch). */
  function gameEngine(s) { var e = (P.gameEngine || {})[s.id]; return s.ra ? 'retroarch' : (e || 'interno'); }
  MV.gameEngine = gameEngine;
  /** PSP: emulador de MiVibra (por defecto, con su menú y marco), RetroArch, o la app PPSSPP si se eligió. */
  MV.pspEngine = function () { if (P.pspEngine === 'ppsspp' && A && A.ppssppInstalled && A.ppssppInstalled()) return 'ppsspp'; var s = D.SYSTEMS.find(function (x) { return x.id === 'psp'; }); return gameEngine(s); };
  MV.setPspEngine = function (e) { P.pspEngine = e === 'ppsspp' ? 'ppsspp' : ''; MV.savePrefs(); };
  MV.setGameEngine = function (sysId, eng) { P.gameEngine = P.gameEngine || {}; P.gameEngine[sysId] = eng; MV.savePrefs(); };
  function rememberGame(r) { if (r && r.orig) { r = Object.assign({}, r, { path: r.orig }); delete r.orig; } var rec = (MV.load('recentGames', []) || []).filter(function (x) { return x.path !== r.path; }); rec.unshift(r); MV.save('recentGames', rec.slice(0, 30)); }
  function playPpsspp(r, s) {
    if (!MV.load('pspFrameTip', 0)) { MV.save('pspFrameTip', 1); MV.toast('PSP se abre con la app PPSSPP, que no lleva marco. Para usar el emulador de MiVibra (con menú y marco): Juegos › Opciones › Emuladores › PSP › Dejar la app PPSSPP.', 9000); }
    unzipBox(r, 0);
    MV.call('playPpsspp', [JSON.stringify({ rom: r.path, exts: ['iso', 'cso', 'pbp', 'chd'] })], function (p) { unzipBox(r, p); })
      .then(function () { unzipBox(null); rememberGame(r); })
      .catch(function (e) { unzipBox(null); MV.toast(e.message, 6000); });
  }
  // Consolas modernas: el juego se abre en el emulador de esa consola instalado en el equipo (MiVibra no lo trae ni lo descarga)
  function playExternal(r, s) {
    var pc = !!MV.device.desktop;
    if (!A || MV.device.webtv) { MV.toast(s.name + ' no se puede jugar en este TV. Juégalo en el Android TV o en el PC.', 6000); return; }
    if (!pc && !(s.android && s.android.length)) { MV.toast(s.name + ' todavía no tiene emulador para Android: juégalo en el PC con ' + s.pc.name + '.', 6000); return; }
    var need = function () {
      var name = pc ? s.pc.name : s.app, site = pc ? s.pc.site : s.androidSite;
      MV._extSite = site; MV._extSys = s.id; MV._extRom = r;
      MV.modal('<h2>' + esc(s.name) + ' se juega con ' + esc(name) + '</h2>' +
        '<p>' + esc(s.name) + ' necesita mucha potencia, así que MiVibra abre tus juegos en <b>' + esc(name) + '</b>, el emulador gratuito y de código abierto de esa consola. Instálalo una vez en este equipo y vuelve a abrir el juego.</p>' +
        (s.heavy ? '<p class="muted">Pide un equipo potente' + (pc ? ' (procesador y tarjeta de video recientes)' : ' (celular o TV box de gama alta)') + '. En equipos modestos puede ir lento o no abrir.</p>' : '') +
        (s.early ? '<p class="muted">Este emulador todavía está en desarrollo: solo algunos juegos funcionan.</p>' : '') +
        (s.biosNote ? '<p class="muted">' + esc(s.biosNote) + '.</p>' : '') +
        '<p class="muted">MiVibra no incluye BIOS, firmware ni llaves de las consolas: si el emulador las pide, se sacan de tu propia consola.</p>' +
        '<div class="btns">' + (site ? '<button class="btn f" data-act="extSite">Ver dónde descargarlo</button>' : '') + (pc ? '<button class="btn ghost f" data-act="extPick">Ya lo tengo: buscar el programa</button>' : '') + '<button class="btn ghost f" data-act="closeModal">Cerrar</button></div>');
    };
    if (!pc && !A.extInstalled(JSON.stringify(s.android))) { need(); return; }
    unzipBox(r, 0);
    var job = pc ? MV.call('playExternal', [JSON.stringify({ rom: r.path, sys: s.id, pc: s.pc, exts: s.exts })], function (p) { unzipBox(r, p); })
      : MV.call('playExternal', [JSON.stringify({ rom: r.path, pkgs: s.android, exts: s.exts })], function (p) { unzipBox(r, p); });
    job.then(function (x) {
      unzipBox(null); rememberGame(r);
      if (x && x.opened === 'app') MV.toast('Se abrió ' + s.app + '. Si no arranca solo, elige el juego ahí: ' + String(x.path || '').split('/').pop(), 8000);
      if (s.heavy && !MV.load('extHeavyTip:' + s.id, 0)) { MV.save('extHeavyTip:' + s.id, 1); }
    }).catch(function (e) {
      unzipBox(null);
      if (e && /NOEXE|NOAPP/.test(e.message || '')) need(); else MV.toast(e.message, 6000);
    });
  }
  function playRetroArch(r, s) {
    var info = {}; try { info = JSON.parse(A.retroArch()); } catch (e) {}
    if (!info.installed) {
      MV.confirm('Falta RetroArch', (s.ra ? s.name + ' se juega con RetroArch. ' : '') + 'Instálalo gratis desde Play Store y descarga el núcleo “' + (s.raCore || s.core) + '” en RetroArch → Actualizador en línea → Descargar núcleos.', 'Abrir Play Store')
        .then(function (y) { if (y) A.openExternal('market://details?id=' + (MV.raPkg || 'com.retroarch.ra32')); });
      return;
    }
    // PSP y otras: exts de la consola + discos, para sacarlos del comprimido
    var ex = (s.exts || []).concat(['iso', 'cso', 'chd', 'cue', 'pbp', 'gdi', 'cdi', 'rvz', 'gcm']);
    unzipBox(r, 0);
    MV.call('playRetroArch', [JSON.stringify({ rom: r.path, core: s.raCore || s.core, exts: ex, sys: s.id })], function (p) { unzipBox(r, p); })
      .then(function () { unzipBox(null); rememberGame(r); })
      .catch(function (e) { unzipBox(null); MV.toast(e.message, 6000); });
  }
  // Aviso con porcentaje mientras se descomprime un .zip / .7z
  function unzipBox(r, pct) {
    var b = document.getElementById('unzipBox');
    if (!r) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement('div'); b.id = 'unzipBox'; b.style.cssText = 'position:fixed;left:50%;bottom:8vh;transform:translateX(-50%);z-index:99;background:rgba(14,13,12,.92);color:#F3EFEA;padding:1.2vw 2.4vw;border-radius:1vw;font:600 1.4vw var(--ui);box-shadow:0 1vw 3vw rgba(0,0,0,.6);min-width:30vw;text-align:center'; document.body.appendChild(b); }
    var known = typeof pct === 'number' && pct >= 0 && pct <= 100; pct = known ? pct : 0;
    b.innerHTML = 'Preparando “' + esc(String(r.name || '').replace(/\.[^.]+$/, '')) + '”… ' + (known ? pct + '%' : '') + '<div style="margin-top:.8vw;height:.5vw;border-radius:1vw;background:rgba(255,255,255,.15);overflow:hidden"><i style="display:block;height:100%;width:' + (known ? pct : 100) + '%;background:var(--accent,#FF6900)' + (known ? '' : ';opacity:.5') + '"></i></div>';
  }
  function playRom(r) {
    if (/^gdrive:/.test(r.path || '') && MV.drivePlay) { MV.drivePlay(r); return; }
    if (/^(tar|gz)$/i.test(r.ext || '')) { MV.toast('El formato .' + r.ext + ' no se puede abrir. Envíalo en .zip, .7z, .rar o sin comprimir.'); return; }
    var s = romSystem(r);
    if (!s) { chooseSystem(r); return; }
    // Neo Geo en formato .neo (NeoSD/TerraOnion, un solo archivo): lo abre el emulador Geolith, no FBNeo
    if (s.id === 'neogeo' && (r.ext === 'neo' || (/^(zip|7z|rar)$/.test(r.ext || '') && zipInner(r).indexOf('neo') >= 0)))
      s = Object.assign({}, s, { core: 'geolith', src: 'bb', exts: ['neo'], geolith: true });
    if (s.extern) { playExternal(r, s); return; }
    // PSP con la app PPSSPP solo si se eligió en Emuladores; si no, va con el emulador de MiVibra (mismo menú y marco que las demás)
    if (A && s.id === 'psp' && MV.pspEngine() === 'ppsspp') { playPpsspp(r, s); return; }
    if (A && gameEngine(s) === 'retroarch') { playRetroArch(r, s); return; }
    var start = function () {
      // Geolith busca neogeo.zip en la carpeta de BIOS: si la enviaste como juego, se copia ahí primero
      if (s.geolith && !MV._neoBiosChecked) { MV._neoBiosChecked = 1; MV.call('importBios', [JSON.stringify([A.downloadsDir()])]).then(start, start); return; }
      var go = function (rom) {
        return MV.call('playGame', [JSON.stringify({ rom: rom, core: s.core, title: MV.romTitle(r) || r.name, shader: P.shader, sys: s.id, vars: s.geolith ? { geolith_system_type: 'mvs' } : undefined })]).then(function () { rememberGame(r); });
      };
      // ROM de consola en .zip: se descomprime una vez (Arcade se juega tal cual)
      // Neo Geo: el .zip necesita su nombre corto (kof98.zip) y la BIOS neogeo.zip al lado
      var arc = !s.geolith && (s.id === 'neogeo' || s.id === 'arcade') && /^(zip|7z|rar)$/.test(r.ext || '') && !/^content:/.test(r.path), neo = arc ? arcId(r) : null;
      // Neo Geo que no se pudo reconocer: mostrar qué trae el archivo en vez del error del emulador
      if (s.id === 'neogeo' && arc && !neo && !MV._neoForce) {
        var inside = []; try { inside = JSON.parse(A.archiveNames(r.path)); } catch (e) {}
        MV._neoRom = r;
        MV.modal('<h2>No reconozco este juego de Neo Geo</h2><p>El emulador necesita el juego con su nombre corto (por ejemplo <b>kof2003.zip</b>) y no pude saber cuál es por lo que trae adentro.</p>' +
          '<p class="muted">Archivo: ' + esc(r.name) + '</p><div style="max-height:30vh;overflow:auto;font:13px monospace;background:rgba(0,0,0,.25);padding:10px;border-radius:8px">' +
          (inside.length ? inside.map(esc).join('<br>') : 'No se pudo leer el contenido (¿archivo dañado?)') + '</div>' +
          '<p class="muted">Mándale una foto de esta lista a quien te ayuda con MiVibra, o renombra el .zip con su nombre corto de MAME.</p>' +
          '<div class="btns"><button class="btn f" data-act="neoForce">Intentar igual</button><button class="btn ghost f" data-act="closeModal">Cerrar</button></div>');
        return;
      }
      MV._neoForce = false;
      var job = arc ? MV.call('arcadePrepare', [JSON.stringify({ path: r.path, set: neo ? neo.set : '' })]).then(function (p) {
          if (neo && !p.bios) MV.toast('Falta la BIOS de Neo Geo (neogeo.zip). Envíala desde el celular eligiendo “BIOS”.', 6000);
          if (p.renamed && p.path !== r.path) {
            // Lo enviado desde el celular quedó renombrado: se actualiza la biblioteca
            var list = MV.load('roms', []) || [], old = r.path;
            list.forEach(function (x) { if (x.path === old) { x.path = p.path; x.name = p.path.split('/').pop(); } });
            MV.save('roms', list);
            ARCX[p.path] = ARCX[old]; if (P.romSystem[old]) { P.romSystem[p.path] = P.romSystem[old]; MV.savePrefs(); }
            MV.save('arcIds3', ARCX);
            r = Object.assign({}, r, { path: p.path, name: p.path.split('/').pop() });
          }
          return go(p.path);
        })
        : (r.ext === 'zip' || r.ext === '7z' || r.ext === 'rar') && s.id !== 'arcade'
        ? (unzipBox(r, 0), MV.call('unzipRom', [JSON.stringify({ path: r.path, exts: s.exts })], function (p) { unzipBox(r, p); }).then(function (x) { unzipBox(null); return go(x); }, function (e) { unzipBox(null); throw e; }))
        : go(r.path);
      job.catch(function (e) { MV.toast(e.message, 4000); });
    };
    if (!A) { MV.toast('Los juegos funcionan en la app instalada'); return; }
    if (A.coreInstalled(s.core)) { start(); return; }
    var dlg = MV.modal('<h2>Preparando ' + esc(s.name) + '</h2><p>Descargando el emulador (solo la primera vez)…</p><div class="bar"><i id="coreBar"></i></div><p class="muted" id="corePct">0%</p>');
    MV.call('downloadCore', [s.core, s.src || ''], function (pct) {
      var b = document.getElementById('coreBar'), t = document.getElementById('corePct');
      if (b && pct >= 0) b.style.width = pct + '%'; if (t) t.textContent = pct >= 0 ? pct + '%' : 'Descargando…';
    }).then(function () { MV.closeModal(true); start(); }).catch(function (e) { MV.closeModal(true); MV.toast(e.message, 5000); });
  }
  MV.unzipBox = unzipBox;
  MV.playRom = playRom; MV.romSystem = romSystem; MV.chooseSystem = function (r) { chooseSystem(r); };
  function chooseSystem(r) {
    MV._romPending = r;
    MV.modal('<h2>¿De qué consola es “' + esc(r.name) + '”?</h2><p class="muted">No se pudo saber por el nombre ni por lo que trae adentro. Lo recordaremos para la próxima vez.</p><div class="sys">' +
      D.SYSTEMS.map(function (s) { return '<button class="sysb f" data-act="romSys" data-arg="' + s.id + '"><i style="background:' + s.color + '">' + (MV.sysIcon ? MV.sysIcon(s.id) : s.mono) + '</i><b>' + s.name + '</b></button>'; }).join('') + '</div>');
  }

  // ---------- Diálogos ----------
  function pinPad(title, onDone) {
    var pin = '';
    MV._pin = function (d) {
      if (d === 'del') pin = pin.slice(0, -1); else if (d === 'x') { MV.closeModal(); return; } else if (pin.length < 4) pin += d;
      var dots = document.getElementById('pinDots'); if (dots) dots.innerHTML = [0, 1, 2, 3].map(function (i) { return '<i class="' + (i < pin.length ? 'on' : '') + '"></i>'; }).join('');
      if (pin.length === 4) {
        var v = pin; pin = '';
        MV.sha256(v).then(function (h) {
          if (onDone(h, v)) return;
          var dd = document.getElementById('pinDots'); if (dd) { dd.classList.add('shake'); setTimeout(function () { dd.classList.remove('shake'); MV._pin('none'); }, 420); }
        });
      }
    };
    MV.modal('<h2 style="text-align:center">' + esc(title) + '</h2><div class="dots" id="pinDots"><i></i><i></i><i></i><i></i></div><div class="pinpad">' +
      ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'x', '0', 'del'].map(function (k) { return '<button class="f" data-act="pin" data-arg="' + k + '"' + (k === '5' ? ' data-autofocus' : '') + '>' + (k === 'x' ? '✕' : k === 'del' ? '⌫' : k) + '</button>'; }).join('') + '</div>');
  }
  function askParentPin() {
    return new Promise(function (res) {
      if (!P.parentPin) { res(true); return; }
      pinPad('PIN de control parental', function (h) { if (h === P.parentPin) { MV.closeModal(true); res(true); return true; } return false; });
    });
  }
  function kidsTimeUp() {
    MV.modal('<h2>¡Se acabó el tiempo por hoy!</h2><p>Pide a un adulto que ingrese el PIN para darte 30 minutos más.</p><div class="btns"><button class="btn f" data-act="kidsMore" data-autofocus>Más tiempo (PIN)</button><button class="btn ghost f" data-act="go" data-arg="profiles">Cambiar de perfil</button></div>');
  }
  function addListDialog(tab) {
    tab = tab || 'url';
    var tabs = [['url', 'Enlace M3U / W3U'], ['multi', 'Varias (.txt)'], ['file', 'Archivo'], ['xtream', 'Xtream Codes'], ['stalker', 'Portal y MAC'], ['jellyfin', 'Jellyfin / Emby'], ['plex', 'Plex'], ['more', 'Más fuentes'], ['web', 'Página web'], ['fb', 'Mi Firebase'], ['plugins', 'Plugins']];
    if (tab === 'plugins' && MV.pluginsDialog) { setTimeout(MV.pluginsDialog, 0); return; }
    if (tab === 'more' && MV.sourcesDialog) { setTimeout(MV.sourcesDialog, 0); return; }
    var body = tab === 'multi'
      ? '<p>Pega tus direcciones (una por línea) o elige tu archivo .txt. Puedes poner un nombre antes de cada una: <code>Mi lista, https://…</code>. Los enlaces de Xtream (get.php?username=…) se agregan como cuenta Xtream con películas y series. También acepta cuentas de <b>Portal y MAC</b> (la URL del portal y debajo sus MAC).</p>' +
        '<label class="field">Direcciones<textarea class="in f" id="lMulti" rows="6" placeholder="https://…/lista1.m3u&#10;Deportes, https://…/lista2.m3u" data-autofocus></textarea></label><p class="muted" id="lMultiCount" style="font-size:13px;margin:-4px 0 8px"></p>' +
        '<label class="line" id="lMacOpt" hidden style="cursor:pointer"><input type="checkbox" class="f" id="lMacBk" style="width:22px;height:22px;accent-color:var(--accent)"><div class="t"><b>Las MAC de un mismo portal tienen el mismo contenido</b><span>Márcalo solo si son copias de la misma suscripción: se agrega una lista por portal y las otras MAC quedan de respaldo. Si cada MAC trae contenido distinto, déjalo sin marcar.</span></div></label>'
      : tab === 'web'
      ? '<label class="field">Nombre<input class="in f" id="lName" placeholder="Mis libros educativos" data-autofocus></label><label class="field">Dirección de la página<input class="in f" id="lWeb" placeholder="https://mipagina.com" autocomplete="off" inputmode="url"></label><label class="line" style="cursor:pointer"><input type="checkbox" class="f" id="lDeep" checked style="width:22px;height:22px;accent-color:var(--accent)"><div class="t"><b>Revisar también las páginas enlazadas</b><span>Recorre las páginas del mismo sitio buscando videos y libros. Las secciones del menú de tu página quedan como categorías.</span></div></label><p class="muted" style="font-size:13px;margin:4px 0 8px">Encuentra videos (MP4, M3U8, YouTube, Vimeo…) y libros (EPUB, PDF, CBZ…). Los videos aparecen en Utilidades › Mis páginas y los libros en Utilidades › Lectura. La dirección queda guardada solo en tu cuenta.</p><p id="lErr" style="color:#FF8A80;font-size:14px;margin:0 0 8px"></p>'
      : tab === 'fb'
      ? '<label class="field">Nombre<input class="in f" id="lName" placeholder="Mis libros educativos" data-autofocus></label>' +
        '<label class="field">Configuración de Firebase de tu página<textarea class="in f" id="lFb" rows="6" style="min-height:130px;font:13px monospace" placeholder="const firebaseConfig = {&#10;  apiKey: &quot;AIza…&quot;,&#10;  projectId: &quot;mi-proyecto&quot;,&#10;  storageBucket: &quot;mi-proyecto.appspot.com&quot;&#10;};"></textarea></label>' +
        '<label class="field">Colección de los libros (opcional)<input class="in f" id="lColl" placeholder="libros" autocomplete="off"></label>' +
        '<p class="muted" style="font-size:13px;margin:-4px 0 8px">Copia el <b>firebaseConfig</b> del código de tu página (o de la consola de Firebase › Configuración del proyecto). MiVibra lee tu catálogo directo de Firestore: título, portada, categoría, autor y el archivo EPUB/PDF (de Storage o de una dirección). Si no escribes la colección, prueba con las más comunes (libros, books, catalogo…). Los libros aparecen en Utilidades › Lectura y se actualizan cada hora.</p><p id="lErr" style="color:#FF8A80;font-size:14px;margin:0 0 8px"></p>'
      : tab === 'jellyfin'
      ? '<label class="field">Nombre<input class="in f" id="lName" placeholder="Mi servidor" data-autofocus></label><label class="field">Dirección del servidor<input class="in f" id="lSrv" placeholder="http://192.168.1.10:8096" autocomplete="off" inputmode="url"></label><label class="field">Usuario<input class="in f" id="lUser" autocomplete="off"></label><label class="field">Contraseña<input class="in f" id="lPass" type="password"></label><p class="muted" style="font-size:13px;margin:-4px 0 8px">La misma dirección con la que abres Jellyfin o Emby en el navegador (puerto 8096 por defecto). Tus archivos se ven tal cual: con varios audios y subtítulos eliges latino, original o subtitulado en "Audio y subtítulos".</p><p id="lErr" style="color:#FF8A80;font-size:14px;margin:0 0 8px"></p>'
      : tab === 'plex'
      ? '<label class="field">Nombre<input class="in f" id="lName" placeholder="Mi Plex" data-autofocus></label><label class="field">Dirección del servidor<input class="in f" id="lSrv" placeholder="http://192.168.1.10:32400" autocomplete="off" inputmode="url"></label><label class="field">Token de Plex (X-Plex-Token)<input class="in f" id="lTok" autocomplete="off"></label><p class="muted" style="font-size:13px;margin:-4px 0 8px">Puerto 32400 por defecto. El token lo ves en Plex Web: abre cualquier película › ⋯ › Obtener información › Ver XML; en la dirección que se abre aparece <code>X-Plex-Token=…</code>.</p><p id="lErr" style="color:#FF8A80;font-size:14px;margin:0 0 8px"></p>'
      : tab === 'stalker'
      ? '<label class="field">Nombre<input class="in f" id="lName" placeholder="Mi proveedor" data-autofocus></label><label class="field">URL del portal<input class="in f" id="lPortal" placeholder="http://servidor:puerto/c/" autocomplete="off" inputmode="url"></label><label class="field">Dirección MAC<input class="in f" id="lMac" placeholder="00:1A:79:XX:XX:XX" autocomplete="off" style="text-transform:uppercase"></label><p class="muted" style="font-size:13px;margin:-4px 0 8px">Copia la URL y la MAC tal como te las envió tu proveedor (tipo MAG / Stalker). Cargar películas y series del portal puede tardar uno o dos minutos la primera vez.</p><div class="pastebox"><b>¿Tienes varias MAC o te las mandaron en un texto?</b><span>Pega el texto copiado (WhatsApp, correo…) o sube el archivo .txt: la app encuentra el portal y todas las MAC.</span><div class="btns"><button class="btn sm f" data-act="pasteText">Pegar texto</button><button class="btn ghost sm f" data-act="multiPick">Subir .txt</button><button class="btn ghost sm f" data-act="multiImage">Desde imagen</button></div></div><p id="lErr" style="color:#FF8A80;font-size:14px;margin:0 0 8px"></p>'
      : tab === 'xtream'
      ? '<label class="field">Nombre<input class="in f" id="lName" placeholder="Mi proveedor" data-autofocus></label><label class="field">Servidor<input class="in f" id="lHost" placeholder="http://servidor:puerto" autocomplete="off"></label><label class="field">Usuario<input class="in f" id="lUser" autocomplete="off"></label><label class="field">Contraseña<input class="in f" id="lPass" type="password"></label><p class="muted" style="font-size:13px;margin:-4px 0 8px">Servidor: solo la dirección y el puerto, por ejemplo http://servidor.com:8080</p><p id="lErr" style="color:#FF8A80;font-size:14px;margin:0 0 8px"></p>'
      : tab === 'file'
        ? '<label class="field">Nombre<input class="in f" id="lName" placeholder="Lista descargada" data-autofocus></label><p>Elige un archivo .m3u del dispositivo, una USB o el administrador de archivos.</p>'
        : '<label class="field">Nombre<input class="in f" id="lName" placeholder="Mi lista" data-autofocus></label><label class="field">Enlace de la lista M3U, M3U8 o W3U<input class="in f" id="lUrl" placeholder="https://…/lista.m3u o .w3u" autocomplete="off" inputmode="url"></label><label class="field">Guía EPG XMLTV (opcional)<input class="in f" id="lEpg" placeholder="https://…/guia.xml" autocomplete="off" inputmode="url"></label>';
    MV.modal('<h2>Agregar lista</h2><div class="chips">' + tabs.map(function (t) { return '<button class="chip f' + (t[0] === tab ? ' on' : '') + '" data-act="listTab" data-arg="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div>' + body +
      '<div class="btns"><button class="btn f" data-act="listSave" data-arg="' + tab + '">' + (tab === 'xtream' || tab === 'stalker' || tab === 'jellyfin' || tab === 'plex' ? 'Conectar' : tab === 'web' ? 'Revisar la página' : tab === 'fb' ? 'Leer mis libros' : tab === 'file' ? 'Elegir archivo' : tab === 'multi' ? 'Importar' : 'Cargar lista') + '</button>' + (tab === 'multi' ? '<button class="btn ghost f" data-act="pasteText">Pegar texto</button><button class="btn ghost f" data-act="multiPick">Subir .txt</button><button class="btn ghost sm f" data-act="multiImage">Desde imagen</button>' : '') + '<button class="btn ghost f" data-act="confirmNo">Cancelar</button></div>',
      { onOpen: function (root) { var ta = root.querySelector('#lMulti'); if (ta) ta.addEventListener('input', multiCount); var cb = root.querySelector('#lMacBk'); if (cb) cb.addEventListener('change', multiCount); } });
  }

  /** Muestra la pestaña "Varias" con el texto del archivo elegido (si al volver del selector la ventana se cerró, se vuelve a abrir). */
  MV.multiWith = function (txt) { if (view.name !== 'settings') MV.go('settings'); setTimeout(function () { multiWith(txt); }, 300); };
  function multiWith(txt) {
    var ta = document.getElementById('lMulti');
    if (!ta) { while (MV.modalOpen()) MV.closeModal(true); addListDialog('multi'); ta = document.getElementById('lMulti'); }
    if (!ta) return;
    ta.value = String(txt || '').replace(/\u0000/g, '').replace(/^\uFEFF/, '');
    multiCount();
    var n = document.getElementById('lMultiCount');
    if (n && !n.textContent) n.textContent = 'No encontré direcciones de listas ni cuentas de Portal y MAC en el archivo.';
    var go = document.querySelector('#modal [data-act="listSave"]'); if (go) go.focus();
  }
  MV.multiWith = multiWith;
  function multiCount() {
    var ta = document.getElementById('lMulti'), el = document.getElementById('lMultiCount'); if (!ta || !el) return;
    var bk = !!(document.getElementById('lMacBk') || {}).checked, mc = MV.parseMacList(ta.value, bk);
    var box = document.getElementById('lMacOpt'); if (box) box.hidden = !mc.length;
    if (mc.length) {
      var nm = mc.reduce(function (a, g) { return a + g.macs.length; }, 0);
      el.textContent = mc.groups + (mc.groups === 1 ? ' portal' : ' portales') + ' con ' + nm + ' MAC' + (nm === 1 ? '' : 's') + ' → se agregarán ' + mc.length + (mc.length === 1 ? ' lista' : ' listas') + (bk ? ' (las demás MAC de respaldo)' : ' (una por MAC)');
      return;
    }
    var r = MV.parseUrlList(ta.value);
    el.textContent = r === null ? 'Esto es una lista M3U o W3U: usa la pestaña Archivo o Enlace.' : r.length ? r.length + (r.length === 1 ? ' dirección encontrada' : ' direcciones encontradas') + ' (' + r.filter(function (x) { return x.type === 'xtream'; }).length + ' Xtream)' : '';
  }
  function importMany(arr) {
    if (!arr || !arr.length) { MV.toast('No encontré direcciones http:// o https://'); return; }
    MV.closeModal(true);
    MV.modal('<h2>Importando listas</h2><div style="height:8px;border-radius:8px;background:var(--glass-strong);overflow:hidden;margin:14px 0"><i id="impFill" style="display:block;height:100%;width:0;background:var(--accent);transition:width .3s"></i></div><p class="muted" id="impTxt">Preparando ' + arr.length + ' listas…</p>');
    // Detalle de lo que se está cargando ahora (páginas de películas del portal, etc.) y opción de seguir en segundo plano
    var box = document.querySelector('#modal .dialog');
    if (box) box.insertAdjacentHTML('beforeend', '<p class="muted" id="impSub" style="font-size:13px;margin:-6px 0 12px"></p><div class="btns"><button class="btn ghost f" data-act="closeModal" data-autofocus>Seguir en segundo plano</button></div>');
    var subT = setInterval(function () { var x = document.getElementById('impSub'); if (!x) return; x.textContent = S.loadMsg || ''; }, 600);
    MV.addLists(arr, function (n, total, name) {
      var f = document.getElementById('impFill'), t = document.getElementById('impTxt');
      if (f) f.style.width = Math.round(n / total * 100) + '%';
      if (t) t.textContent = 'Listas listas: ' + n + ' de ' + total + ' · última: ' + name;
    }).then(function (r) {
      clearInterval(subT);
      if (document.getElementById('impFill')) MV.closeModal(true);
      MV.toast(r.added + ' listas agregadas' + (r.skipped ? ' · ' + r.skipped + ' ya estaban' : '') + (r.failed.length ? ' · ' + r.failed.length + ' no cargaron' : ''), 5000);
      MV.rerender();
    }).catch(function (e) { clearInterval(subT); if (document.getElementById('impFill')) MV.closeModal(true); MV.toast(e.message, 4000); MV.rerender(); });
  }

  // ---------- Acciones ----------
  var ACT = {
    /** Pega lo copiado en el portapapeles; si no hay nada, deja la caja lista para pegar a mano. */
    pasteText: function () {
      var t = '';
      try { if (A && A.clipText) t = A.clipText() || ''; } catch (e) {}
      var done = function (txt) {
        if (txt && txt.trim()) { multiWith(txt); return; }
        multiWith('');
        var n = document.getElementById('lMultiCount'); if (n) n.textContent = 'No hay nada copiado. Copia el texto (en WhatsApp: mantén presionado el mensaje › Copiar) o pégalo aquí a mano.';
        var ta = document.getElementById('lMulti'); if (ta && !MV.device.tv) ta.focus();
      };
      if (t) return done(t);
      if (navigator.clipboard && navigator.clipboard.readText) navigator.clipboard.readText().then(done, function () { done(''); }); else done('');
    },
    /** Foto o captura de pantalla de una lista: se leen las direcciones, usuarios y MAC del texto de la imagen. */
    multiImage: function () {
      if (!MV.native) return MV.toast('Disponible en la app instalada');
      MV.call('ocrImage', []).then(function (d) {
        if (!String(d.text || '').trim()) return MV.toast('No encontré texto en la imagen. Prueba con una foto más nítida.', 5000);
        multiWith(d.text); MV.toast('Texto leído de la imagen: revisa y toca Importar', 5000);
      }).catch(function (e) { if (e.message !== 'cancel') MV.toast(e.message === 'nopicker' ? 'Este equipo no tiene selector de archivos.' : e.message, 5000); });
    },
    multiPick: function () {
      MV.call('pickFile', []).then(function (d) { return fetch(d.path).then(function (r) { return r.text(); }); }).then(function (txt) {
        multiWith(txt);
      }).catch(function (e) { if (e.message !== 'cancel') MV.toast(e.message === 'nopicker' ? 'Este equipo no tiene selector de archivos. Pega el texto.' : e.message); });
    },
    nav: function (a) { stack = []; MV.go(a, null, { replace: true }); },
    // Desde Juegos de la versión de TV: abre ese juego directo en su emulador
    // Juego con preparación especial abierto desde la versión de TV sin mostrar esta versión (solo aparece si hace falta elegir algo)
    natRomBg: function (path) {
      var r = (MV.load('roms', []) || []).filter(function (x) { return x.path === path; })[0]; if (!r) return;
      MV._natBack = Date.now(); playRom(r);
      var n = 0; (function chk() { if (++n > 10) return; setTimeout(function () { if (MV.modalOpen && MV.modalOpen() && A && A.natShowWeb) A.natShowWeb(); else chk(); }, 600); })();
    },
    natBios: function () { ACT.importBios(); },
    // ---------- Lo que antes pedía ventanas de esta versión, ahora con datos que manda la versión de TV ----------
    natParentPin: function (h) { P.parentPin = h; MV.savePrefs(); MV.toast('PIN guardado'); ACT.natSettings(); if (MV.natSyncNow) MV.natSyncNow(); },
    natKidsGroups: function (j) { try { P.kidsGroups = JSON.parse(j); MV._catVer = (MV._catVer || 0) + 1; MV.savePrefs(); MV.toast('Categorías infantiles guardadas'); } catch (e) {} ACT.natSettings(); if (MV.natSyncNow) MV.natSyncNow(); },
    natAdultCreate: function (j) {
      try { var o = JSON.parse(j); if (!o.user || String(o.pass || '').length < 8 || !/^\d{4}$/.test(o.pin || '')) { MV.toast('Usuario, contraseña de 8 o más y PIN de 4 dígitos'); return; }
        Promise.all([MV.sha256(o.pass), MV.sha256(o.pin)]).then(function (h) { P.adult = { user: o.user, pass: h[0], pin: h[1] }; MV.savePrefs(); MV.toast('Usuario +18 creado'); ACT.natSettings(); if (MV.natSyncNow) MV.natSyncNow(); });
      } catch (e) {}
    },
    natAdultDel: function (pass) { MV.sha256(pass || '').then(function (h) { if (!P.adult || h !== P.adult.pass) { MV.toast('Contraseña incorrecta'); return; } P.adult = null; S.adultUntil = 0; MV.savePrefs(); MV.toast('Usuario +18 eliminado'); ACT.natSettings(); if (MV.natSyncNow) MV.natSyncNow(); }); },
    natDeviceName: function (v) { v = String(v || '').trim(); if (v) { P.deviceName = v.slice(0, 40); MV.savePrefs(); } ACT.natSettings(); },
    natLogout: function () { MV.acct.signOut().then(function () { S.pid = null; MV.save('pid', null); ACT.natSettings(); if (A.natReply) A.natReply('login', JSON.stringify({ out: 1 })); }); },
    natLogin: function () {
      MV.acct.startCode(function (c) { if (A.natReply) A.natReply('login', JSON.stringify({ code: c.code, url: c.url })); })
        .then(function () { if (A.natReply) A.natReply('login', JSON.stringify({ done: 1 })); MV.acct.waitUserData().then(function () { continueBoot(); setTimeout(function () { ACT.natSettings(); if (MV.natSyncNow) MV.natSyncNow(); }, 1500); }); })
        .catch(function (e) { if (A.natReply) A.natReply('login', JSON.stringify({ err: (e && e.message) || 'No se pudo iniciar sesión' })); });
    },
    natLoginStop: function () { MV.acct.stopCode && MV.acct.stopCode(); },
    natRootAdd: function (uri) { if (P.romRoots.indexOf(uri) < 0) P.romRoots.push(uri); MV.savePrefs(); ACT.natRoots(); },
    natMusic: function () {
      // La música de la tienda se lee de la nube al iniciar sesión: mientras llega se avisa «cargando» y la TV vuelve a preguntar
      var ac = MV.acct || {}, logged = !!(ac.user && ac.user()), st = ac.partReady && ac.partReady('musica'), den = ac.partsDenied && ac.partsDenied();
      var store = MV.natMusicData ? MV.natMusicData() : [];
      var why = store.length ? '' : (!logged ? 'Inicia sesión con tu cuenta (Ajustes › Cuenta) para ver la música de MiVibra Music Store.' : den ? 'Tu cuenta no tiene permiso para leer la música. Revisa las reglas de Firestore.' : '');
      if (A.natReply) A.natReply('music', JSON.stringify({ loading: !store.length && logged && !st && !den, why: why, store: store, local: (MUSIC.local || MV.load('musicCache', []) || []).slice(0, 3000).map(function (t) { return { t: t.title, s: t.sub || '', u: t.url }; }), scanning: !!MUSIC.scanning })); },
    natMusicScan: function () { scanMusic(); var n = 0; (function c() { if (++n > 30) return; setTimeout(function () { ACT.natMusic(); if (MUSIC.scanning) c(); }, 2000); })(); },
    natSong: function (id) { (MV.natSongSrc ? MV.natSongSrc(id) : Promise.reject(new Error('x'))).then(function (u) { A.natReply('song:' + id, JSON.stringify({ u: u })); }, function (e) { A.natReply('song:' + id, JSON.stringify({ err: e.message || 'No se pudo abrir' })); }); },
    // ---------- Ajustes completos para la versión de TV: la app describe cada opción y la versión de TV la dibuja ----------
    natSettings: function () {
      var u = MV.acct && MV.acct.user ? MV.acct.user() : null, admin = MV.acct && MV.acct.isAdmin && MV.acct.isAdmin(), edit = !MV.acct || !MV.acct.canEdit || MV.acct.canEdit();
      var langs = [['es', 'Español'], ['en', 'Inglés'], ['pt', 'Portugués'], ['ja', 'Japonés'], ['ko', 'Coreano']];
      var chips = function (label, key, opts, val) { return { t: 'chips', label: label, value: String(val == null ? '' : val), opts: opts.map(function (o) { return { v: String(o[0]), l: o[1], act: 'pref', arg: key + ':' + o[0] }; }) }; };
      var sec = [];
      sec.push({ title: 'Perfiles', rows: [{ t: 'profiles', list: (S.profiles || []).map(function (p) { return { id: p.id, name: p.name, kids: !!p.kids, pin: !!p.pin, avatar: MV.avatarOf(p.avatar) }; }), avatars: D.DEFAULT_AVATARS }] });
      sec.push({ title: 'Tema', rows: [{ t: 'chips', label: 'Colores de la app', value: P.theme || 'gris', opts: D.THEMES.map(function (t) { return { v: t.id, l: t.name, act: 'theme', arg: t.id, a: t.a, b: t.b }; }) }] });
      sec.push({ title: 'Reproductor', rows: [chips('Reproducir con', 'extPlayer', [['', 'MiVibra TV'], ['ext', 'Reproductor externo']], P.extPlayer || ''), chips('Audio preferido', 'audioLang', langs, P.audioLang), chips('Subtítulos', 'subLang', [['', 'Desactivados']].concat(langs), P.subLang || ''), chips('Formato de canales Xtream', 'xtFormat', [['m3u8', 'HLS (m3u8)'], ['ts', 'MPEG-TS (ts)']], P.xtFormat || 'm3u8')] });
      var a = P.adult;
      sec.push({ title: 'Control parental', rows: [
        chips('Tiempo diario para perfiles infantiles', 'kidsLimit', [[30, '30 min'], [60, '60 min'], [90, '90 min'], [120, '120 min'], [0, 'Sin límite']], +P.kidsLimit),
        { t: 'parentpin', label: 'PIN parental: ' + (P.parentPin ? 'creado' : 'sin crear') },
        { t: 'kidsgroups', label: 'Categorías infantiles', value: P.kidsGroups || [] },
        { t: 'adult', label: a ? 'Usuario +18: ' + a.user : 'Usuario +18: sin crear', has: a ? 1 : 0 }] });
      if (edit) sec.push({ title: 'Claves de servicios', rows: [
        { t: 'field', label: 'YouTube (API Key de Google)', key: 'ytKey', value: P.ytKey || '' },
        { t: 'field', label: 'Twitch · Client ID', key: 'sk:twitchId', value: (P.streamKeys || {}).twitchId || '' }, { t: 'field', label: 'Twitch · Client Secret', key: 'sk:twitchSecret', value: (P.streamKeys || {}).twitchSecret || '', secret: 1 },
        { t: 'field', label: 'Kick · Client ID', key: 'sk:kickId', value: (P.streamKeys || {}).kickId || '' }, { t: 'field', label: 'Kick · Client Secret', key: 'sk:kickSecret', value: (P.streamKeys || {}).kickSecret || '', secret: 1 }] });
      sec.push({ title: 'Cuenta', rows: [{ t: 'account', label: u ? (u.email || '') + (admin ? ' · Superadministrador' : ' · Usuario') : 'Sin iniciar sesión', in: u ? 1 : 0 },
        { t: 'devname', label: 'Nombre de este dispositivo', value: P.deviceName || '' }] });
      if (A.natReply) A.natReply('settings', JSON.stringify(sec));
    },
    natDo: function (j) { try { var o = JSON.parse(j); var f = ACT[o.act]; if (f) f(o.arg == null ? '' : o.arg); } catch (e) {} setTimeout(function () { ACT.natSettings(); if (MV.natSyncNow) MV.natSyncNow(); }, 400); },
    natGoSet: function (tab) { MV.go('settings', tab); },
    natSetKey: function (j) {
      try { var o = JSON.parse(j), k = o.key, v = String(o.value || '').trim();
        if (k.indexOf('sk:') === 0) { P.streamKeys = P.streamKeys || {}; P.streamKeys[k.slice(3)] = v; if (MV.streamReset) MV.streamReset(); } else P[k] = v;
        MV.savePrefs(); if (MV.acct && MV.acct.isAdmin && MV.acct.isAdmin() && MV.acct.publishConfig) MV.acct.publishConfig(); MV.toast('Clave guardada');
      } catch (e) {}
      setTimeout(function () { ACT.natSettings(); if (MV.natSyncNow) MV.natSyncNow(); }, 300);
    },
    natProfileSave: function (j) {
      try { var o = JSON.parse(j), p = S.profiles.find(function (x) { return x.id === o.id; });
        if (!p) { p = { id: 'p' + Date.now().toString(36) }; S.profiles.push(p); }
        p.name = String(o.name || '').trim() || 'Perfil'; if (o.avatar) p.avatar = o.avatar; p.kids = !!o.kids; if (o.pin != null) p.pin = o.pin; p.updatedAt = Date.now();
        MV.saveProfiles(); MV.toast('Perfil guardado');
      } catch (e) {}
      setTimeout(function () { ACT.natSettings(); if (MV.natSyncNow) MV.natSyncNow(); }, 300);
    },
    natProfileDel: function (id) {
      S.profiles = S.profiles.filter(function (x) { return x.id !== id; }); MV.saveProfiles(); try { localStorage.removeItem('mv:pdata:' + id); } catch (e) {}
      if (S.pid === id) { S.pid = null; MV.save('pid', null); }
      setTimeout(function () { ACT.natSettings(); if (MV.natSyncNow) MV.natSyncNow(); }, 300);
    },
    // Código QR para el celular (mando o enviar juegos), carpetas de juegos y descargar desde enlace, pedidos por la versión de TV
    natQr: function (kind) {
      var out = { msg: '' };
      try {
        var r = JSON.parse(A.remoteStart()), link = '';
        if ((!r.ok || !r.url) && !kind && MV.cloudRemote && MV.cloudRemote.ok()) { MV.cloudRemote.start(); link = MV.cloudRemote.link(); out.url = 'por internet'; }
        else if (r.ok && r.url) { link = MV.remoteLink(r, kind || ''); out.url = (r.url + (kind || '')).replace(/^http:\/\//, '').replace(/\/$/, ''); out.key = r.key || ''; }
        else out.msg = 'Conecta este equipo a una red Wi-Fi para usar el celular.';
        if (link) { var q = window.qrcode(0, 'M'); q.addData(link); q.make(); out.svg = q.createSvgTag({ cellSize: 8, margin: 32, scalable: true }); }
      } catch (e) { out.msg = e.message || 'No se pudo preparar el código'; }
      if (A.natReply) A.natReply('qr:' + (kind || 'pad'), JSON.stringify(out));
    },
    natRoots: function () { if (A.natReply) A.natReply('roots', JSON.stringify({ roots: JSON.parse(A.storageRoots()), sel: P.romRoots })); },
    natRootToggle: function (p) { var i = P.romRoots.indexOf(p); if (i >= 0) P.romRoots.splice(i, 1); else P.romRoots.push(p); MV.savePrefs(); ACT.natRoots(); },
    natDl: function (j) { try { var o = JSON.parse(j); if (!/^https?:\/\//i.test(o.url)) { MV.toast('El enlace debe empezar con http:// o https://'); return; } downloadGame(o.url, o.name || '', o.unzip !== false); } catch (e) {} },
    natEngine: function (a) { var i = a.indexOf(':'); MV.setGameEngine(a.slice(0, i), a.slice(i + 1)); if (MV.natSyncNow) MV.natSyncNow(); },
    natPsp: function (e) { MV.setPspEngine(e); if (MV.natSyncNow) MV.natSyncNow(); },
    natRom: function (path) { var r = (MV.load('roms', []) || []).filter(function (x) { return x.path === path; })[0]; if (r) { MV._natBack = Date.now(); playRom(r); } else MV.go('games'); },
    // Desde la versión de TV: busca juegos en memoria, USB y discos y le pasa la lista nueva
    natScan: function () { if (ACT.scanRoms) ACT.scanRoms(); var n = 0; (function c() { if (++n > 24) return; setTimeout(function () { if (MV.natSyncNow) MV.natSyncNow(); c(); }, 5000); })(); },
    /** Botón del perfil arriba: Ajustes, cambiar de perfil y cuenta. */
    profMenu: function () {
      var p = MV.profile() || {}, u = MV.acct && MV.acct.user ? MV.acct.user() : null;
      MV.modal('<div style="display:flex;gap:14px;align-items:center;margin-bottom:14px"><img class="avatar" src="' + esc(MV.avatarOf(p.avatar)) + '" alt="" style="width:54px;height:54px;border-radius:50%"><div><h2 style="margin:0">' + esc(p.name || 'Perfil') + '</h2>' + (u && u.email ? '<span class="muted" style="font-size:13px">' + esc(u.email) + '</span>' : '') + '</div></div>' +
        (MV.isKids() ? '' : '<div class="pgrid">' + [['favs', IC.star, 'Favoritos'], ['saved', IC.bookmark, 'Mi lista'], ['history', IC.history, 'Historial']].concat(A && A.dlList ? [['downloads', IC.download, 'Descargas']] : []).concat([['achievements', IC.trophy, 'Logros']]).concat(A && A.remoteFind && !(MV.device && MV.device.tv) ? [['phoneRemote', IC.phone, 'Control de la TV']] : []).concat(MV.adultOk() ? [['adult', IC.adult, 'Adultos']] : []).concat((MV.load('freezes', []) || []).length ? [['freezeLog', IC.diag, 'Trabas']] : []).concat(A && A.openNative && (!A.hasNative || A.hasNative()) ? [['nativeBeta', IC.bolt || IC.star, 'Versión nativa (beta)']] : []).map(function (x, i) {
          return '<button class="ptile f" data-act="profGo" data-arg="' + x[0] + '"' + (i ? '' : ' data-autofocus') + '>' + x[1] + '<span>' + x[2] + '</span></button>';
        }).join('') + '</div>') +
        '<div class="menulist">' +
        '<button class="line f" data-act="go" data-arg="settings"' + (MV.isKids() ? ' data-autofocus' : '') + '>' + IC.settings + '<div class="t"><b>Ajustes</b><span>Tema, reproducción, listas, cuenta…</span></div></button>' +
        '<button class="line f" data-act="go" data-arg="profiles">' + IC.user + '<div class="t"><b>Cambiar de perfil</b><span>Elige otro perfil de esta cuenta</span></div></button>' +
        (u ? '<button class="line f" data-act="loginOut">' + IC.lock + '<div class="t"><b>Cerrar sesión</b><span>Salir de ' + esc(u.email || 'tu cuenta') + ' en este equipo</span></div></button>' : '') +
        '</div><div class="btns"><button class="btn ghost f" data-act="closeModal">Cerrar</button></div>');
    },
    profGo: function (v) { if (v === 'freezeLog') return ACT.freezeLog();
      if (v === 'nativeBeta') { MV.closeModal(true); MV.natOpen(); return; }
      MV.closeModal(true); stack = []; if (v === 'musicMv') { MUSIC.tab = 'mivibra'; MUSIC.lq = ''; v = 'music'; } MV.go(v, null, { replace: true }); },
    hintGo: function () { MV.closeModal(); },
    smartNow: function () { smart = 'now'; query = ''; var i = document.getElementById('searchIn'); if (i) i.value = ''; if (SMART.now && Date.now() - SMART.now.ts > 3 * 3600e3) delete SMART.now; showResults(); var c = document.querySelector('#stypes .chip.on'); if (c) c.focus(); },
    smartSoon: function () { smart = 'soon'; query = ''; var i = document.getElementById('searchIn'); if (i) i.value = ''; if (SMART.soon && Date.now() - SMART.soon.ts > 3 * 3600e3) delete SMART.soon; showResults(); var c = document.querySelector('#stypes .chip.on'); if (c) c.focus(); },
    smartOff: function () { smart = ''; showResults(); },
    kytCat: function (c) { KYT.cat = c; KYT.q = ''; KYT.key = ''; MV.rerender(); },
    kytSearch: function () { MV._typedAt = Date.now(); KYT.q = ((document.getElementById('kytIn') || {}).value || '').trim(); KYT.key = ''; MV.rerender(); },
    kytPlay: function (i) {
      if (+P.kidsLimit > 0 && MV.kidsLeft() <= 0) { kidsTimeUp(); return; }
      YTP.play(MV._kytList || [], +i);
    },
    webAdd: function () { addListDialog('web'); },
    webCat: function (g) { webCat = g || ''; MV.rerender(); var m = document.querySelector('.main'); if (m) m.scrollTop = 0; },
    webPlay: function (_, el) { MV.playWebVideo(S.byKey[el.dataset.key] || MV.reg[el.dataset.key]); },
    webSeries: function (_, el) { MV.go('webseries', el.dataset.key); },
    webEp: function (i, el) {
      var s = S.byKey[el.dataset.key] || MV.reg[el.dataset.key]; if (!s || !s.eps) return;
      var e = s.eps[+i]; if (!e) return;
      // Archivos (MP4/M3U8) seguidos en el reproductor de la app: al terminar uno empieza el siguiente
      if (!e.yt && !e.embed) {
        var rest = s.eps.slice(+i).filter(function (x) { return !x.yt && !x.embed; });
        launch({ queue: rest.map(function (x, n) { return { id: s.key + '#1x' + (+i + n + 1), url: x.url, title: s.name, subtitle: x.title, poster: x.img || s.poster, alts: [] }; }), index: 0, live: false, startMs: 0 }, { item: s });
        return;
      }
      MV.playWebVideo({ key: s.key + '#' + i, name: s.name + ' · ' + e.title, yt: e.yt, embed: e.embed, url: e.url, poster: e.img || s.poster, group: s.group, type: 'video' });
    },
    stPrefSet: function (id) { P.stPref = id || ''; MV.savePrefs(); var l = MV.stPrefList && MV.stPrefList(); MV.toast(l ? 'Se reproducirá primero desde ' + l.name : 'Se mostrará la lista de enlaces para elegir'); MV.rerender(); },
    showHidden: function () { MV._showHidden = !MV._showHidden; MV.rerender(); },
    srcPick: function (i) { if (MV._srcPick) MV._srcPick(i); },
    spPick: function (i) { if (MV._spPick) MV._spPick(i); },
    ytMiniMode: function (m) { P.ytMiniMode = m; MV.savePrefs(); MV.rerender(); MV.toast(m === 'pause' ? 'YouTube se pausará al salir del Inicio' : 'YouTube seguirá sonando en una ventanita pequeña'); },
    askSrcToggle: function (_, el) { P.askSource = P.askSource === false; MV.savePrefs(); if (el) el.classList.toggle('on', P.askSource !== false); MV.toast(P.askSource !== false ? 'Antes de reproducir podrás elegir la fuente (la app te muestra cuál funciona)' : 'Se reproducirá solo con el mejor enlace'); },
    stDeepToggle: function (_, el) {
      P.stDeep = P.stDeep === false; MV.savePrefs(); if (el) el.classList.toggle('on', P.stDeep !== false);
      MV.toast(P.stDeep !== false ? 'Los addons se completarán en segundo plano (puede tardar unos minutos)' : 'Los addons cargarán solo lo principal');
      if (P.stDeep !== false && MV.startCatalog) setTimeout(function () { MV.startCatalog(); }, 500);
    },
    stAutoToggle: function (_, el) { P.stAutoRefresh = !P.stAutoRefresh; MV.savePrefs(); if (el) el.classList.toggle('on', P.stAutoRefresh); MV.toast(P.stAutoRefresh ? 'Los addons se actualizarán al abrir la app' : 'Los addons se guardan 12 horas'); },
    stRefreshNow: function () {
      MV.toast('Actualizando tus addons…', 3000);
      MV.reloadCatalog(function (l) { return l.type === 'stremio' || l.type === 'mvplugin'; }).then(function () { MV.toast('Addons actualizados'); MV.rerender(); });
    },
    stLinkToggle: function (_, el) { P.stOnlyLinked = !P.stOnlyLinked; MV.savePrefs(); if (el) el.classList.toggle('on', P.stOnlyLinked); MV.toast(P.stOnlyLinked ? 'Revisando qué títulos tienen enlaces… irán apareciendo' : 'Mostrando todos los títulos de los catálogos'); if (P.stOnlyLinked && MV.stCheckLinks) MV.stCheckLinks(); if (view.name !== 'settings') MV.rerender(); },
    unrelToggle: function (_, el) { P.hideUnreleased = P.hideUnreleased === false; MV.savePrefs(); if (el) el.classList.toggle('on', P.hideUnreleased); MV.toast(P.hideUnreleased ? 'Lo que aún no se estrena queda oculto' : 'Mostrando también los próximos estrenos'); MV.reloadCatalog(false).then(function () { if (view.name === 'settings') MV.rerender(); }); },
    latToggle: function (_, el) { P.latOnly = !P.latOnly; MV.savePrefs(); if (el) el.classList.toggle('on', P.latOnly); MV.toast(P.latOnly ? 'Mostrando solo español latino (K-Drama y Anime con subtitulado)' : 'Mostrando todos los idiomas'); MV.reloadCatalog(false).then(function () { if (view.name === 'settings') MV.rerender(); }); },
    pruneToggle: function (_, el) { P.pruneEmpty = P.pruneEmpty === false; MV.savePrefs(); if (el) el.classList.toggle('on', P.pruneEmpty !== false); MV.toast(P.pruneEmpty !== false ? 'Las listas con 0 elementos se eliminarán solas' : 'Las listas vacías ya no se eliminan solas'); if (P.pruneEmpty !== false) MV.reloadCatalog(false).then(function () { if (view.name === 'settings') MV.rerender(); }); },
    dedupeToggle: function () { P.dedupe = P.dedupe === false; MV.savePrefs(); MV.toast(P.dedupe ? 'Mostrando solo la mejor versión de cada título' : 'Mostrando todas las versiones'); MV.reloadCatalog(false).then(MV.rerender); },
    tourAgain: function () { MV.tourReset(); MV.toast('Listo: el tutorial aparecerá otra vez en cada sección'); MV.go('home'); },
    go: function (a) { MV.closeModal(true); if (a === 'profileEdit') { editSel = null; pendingName = null; } MV.go(a); },
    more: function (k) { limits[k] = (limits[k] || (k === 'live' ? 150 : k === 'games' ? 120 : k === 'music' ? 200 : 60)) + (k === 'live' ? 150 : k === 'music' ? 200 : 60); keepPlace(); },
    open: function (_, el) { var it = S.byKey[el.dataset.key] || MV.reg[el.dataset.key]; if (!it) return;
      if (it.type === 'video') { if (it.eps && it.eps.length) MV.go('webseries', it.key); else MV.playWebVideo(it); return; }
      if (it.type === 'tmdb') {
        var mine = it.have && S.byKey[it.have];
        if (!mine) { tmdbInfo(it); return; }
        if (!it.haveUnsure) { MV.go('detail', it.have); return; }
        // Tu lista no dice el año: confirma con TMDB que sea la misma película antes de abrirla
        MV.toast('Verificando que sea la misma versión…');
        MV.meta(mine).then(function (m) {
          if (m && m.tmdbId && String(m.tmdbId) === String(it.id)) { it.haveUnsure = false; MV.go('detail', it.have); }
          else { it.have = ''; it.other = mine.key; it.otherYear = (m && m.year) || ''; tmdbInfo(it); MV.rerender(); }
        });
        return;
      }
      if (it.type === 'live' || it.type === 'rom') MV.playItem(it); else MV.go('detail', it.key); },
    play: function (_, el) { MV.playItem(S.byKey[el.dataset.key] || MV.reg[el.dataset.key], false); },
    heroPick: function (_, el) { MV.save('heroPick', { k: el.dataset.key, ts: Date.now() }); MV.rerender(); },
    heroSound: function () {
      PV.mute = !PV.mute; MV.save('heroMute', PV.mute);
      if (PV.on && PV.mode === 'web') { var hi = MV._heroIt; if (hi && hi.stream) hlShow(hi); }
      else if (PV.on && A && A.previewMute) A.previewMute(PV.mute);
      var v = document.querySelector('.vlive .scr video'); if (v) v.muted = PV.mute;
      var b = document.querySelector('.vsound'); if (b) { b.innerHTML = soundInner(); b.setAttribute('aria-pressed', String(!PV.mute)); }
    },
    homeChip: function (c) { homeChip = c; MV.rerender(); },
    homeMode: function (m) {
      if (m.indexOf('sec:') === 0) { liveSec = m.slice(4); liveCat = 'Todos'; limits.live = 150; MV.go('live'); return; }
      MV.go(m);
    },
    homeStyle: function (v) { P.homeStyle = v; MV.savePrefs(); MV.rerender(); },
    resume: function (_, el) {
      var k = el.dataset.key, it = S.byKey[k] || MV.reg[k];
      if (it && it.type === 'episode' && it.parent) { var s = S.byKey[it.parent]; if (s) { MV.loadEpisodes(s).then(function (eps) { var m = k.split('#')[1].split('x'); var i = eps.findIndex(function (e) { return e.season === +m[0] && e.ep === +m[1]; }); MV.playEpisode(s, Math.max(0, i), true); }); return; } }
      MV.playItem(it, true);
    },
    playLive: function (_, el) { MV.playItem(S.byKey[el.dataset.key] || MV.reg[el.dataset.key]); },
    dlItem: function (_, el) {
      var it = S.byKey[el.dataset.key] || MV.reg[el.dataset.key]; if (!it) return;
      var d = MV.dlOf(it.key); if (d && d.status === 'done') { MV.go('downloads'); return; }
      var url = it.url; if (!url) { MV.toast('Este contenido no tiene un archivo para descargar'); return; }
      if (dlStart({ key: it.key, url: url, title: MV.cleanTitle(it.name) || it.name, sub: it.year ? String(it.year) : 'Película', poster: MV.poster(it), ua: it.ua || '', ref: it.ref || '', type: 'movie' })) el.innerHTML = IC.download + 'Descargando…';
    },
    dlEp: function (i, el) {
      var s = S.byKey[el.dataset.key] || MV.reg[el.dataset.key]; if (!s || !s.episodes) return;
      var e = s.episodes[+i]; if (!e) return;
      var k = s.key + '#' + e.season + 'x' + e.ep, d = MV.dlOf(k);
      if (d && d.status === 'done') { MV.toast('Ya está descargado: búscalo en Descargas'); return; }
      if (dlStart({ key: k, url: e.url, title: MV.cleanTitle(s.name) || s.name, sub: 'T' + e.season + ' E' + e.ep + ' · ' + (e.title || ''), poster: MV.poster(s), ua: e.ua || s.ua || '', ref: e.ref || s.ref || '', type: 'episode', parent: s.key })) el.classList.add('on');
    },
    dlPlay: function (key) {
      var d = MV.dlOf(key); if (!d || d.status !== 'done') return;
      var base = key.split('#')[0], it = S.byKey[base] || { key: base, type: d.type === 'episode' ? 'series' : 'movie', name: d.title, poster: d.poster };
      var prog = MV.progressOf(key);
      launch({ queue: [{ id: key, url: 'file://' + d.file, title: d.title, subtitle: d.sub || '', poster: d.poster || '', ua: '', ref: '', alts: [] }], index: 0, live: false, startMs: prog ? prog.pos : 0 }, { item: it });
    },
    dlRetry: function (key) { var d = MV.dlOf(key); if (!d) return; A.dlRemove(key); delete d.dmId; delete d.status; dlStart(d); MV.rerender(); },
    dlDel: function (key) { MV.confirm('¿Borrar esta descarga?', 'Se libera el espacio. Podrás descargarla otra vez.', 'Borrar').then(function (y) { if (y) { A.dlRemove(key); MV.toast('Descarga borrada'); MV.rerender(); } }); },
    saveLater: function (_, el) { var it = S.byKey[el.dataset.key] || MV.reg[el.dataset.key]; if (!it) return; var on = MV.toggleSaved(it); MV.toast(on ? 'Guardado en Mi lista' : 'Quitado de Mi lista'); if (el.classList.contains('sb-ic')) { el.textContent = on ? '✓' : '+'; return; } if (el.classList.contains('ta')) { el.innerHTML = (on ? IC.bookmarkFill : IC.bookmark) + '<span>' + (on ? 'Guardado' : 'Mi lista') + '</span>'; return; } el.innerHTML = (on ? IC.bookmarkFill + 'Guardado' : IC.bookmark + 'Mi lista'); },
    rate: function (n, el) {
      var it = S.byKey[el.dataset.key] || MV.reg[el.dataset.key]; if (!it) return;
      var v = MV.myRate(it.key) === +n ? 0 : +n; MV.setRate(it, v);
      var box = el.closest('.rate'); if (box) { box.outerHTML = rateHtml(it); var nb = document.querySelector('.rate .rstar:nth-of-type(' + (+n) + ')'); if (nb) nb.focus(); }
      MV.toast(v ? 'Calificaste con ' + v + (v === 1 ? ' estrella' : ' estrellas') : 'Calificación quitada');
    },
    season: function (k) { if (MV._epsSeason) MV._epsSeason(k); },
    castFind: function (name) { ACT.voiceGo(name); },
    plotMore: function () { plotMore(); },
    resumeEp: function (i, el) { var s = S.byKey[el.dataset.key] || MV.reg[el.dataset.key]; MV.playEpisode(s, +i, true); },
    playEp: function (i, el) { var s = S.byKey[el.dataset.key] || MV.reg[el.dataset.key]; MV.playEpisode(s, +i); },
    fav: function (_, el) { var it = S.byKey[el.dataset.key] || MV.reg[el.dataset.key]; var on = MV.toggleFav(it); MV.toast(on ? 'Agregado a favoritos' : 'Quitado de favoritos'); MV.rerender(); },
    covers: function (_, el) {
      var it = S.byKey[el.dataset.key] || MV.reg[el.dataset.key]; var m = it && it._meta; if (!m) return;
      MV._coverItem = it;
      MV.modal('<h2>Elige la carátula</h2><div class="covers">' + m.posters.map(function (p) { return '<button class="card poster f" style="width:auto" data-act="coverPick" data-arg="' + esc(p) + '"><div class="th"><img loading="lazy" src="' + esc(p) + '" alt=""></div></button>'; }).join('') + '</div>');
    },
    coverPick: function (url) { P.covers[MV._coverItem.key] = url; MV.savePrefs(); MV.closeModal(true); MV.toast('Carátula actualizada'); MV.rerender(); },
    liveCat: function (c) { liveCat = c; limits.live = 150; MV.rerender(); },
    liveSec: function (x) { liveSec = x; liveCat = 'Todos'; limits.live = 150; MV.rerender(); },
    liveCountry: function (x) { liveCountry = x; liveCat = 'Todos'; limits.live = 150; MV.rerender(); },
    cat: function (c, el) { MV.closeModal(true); catSel[el.dataset.v] = c; genreSel[el.dataset.v] = ''; platSel[el.dataset.v] = ''; limits[el.dataset.v] = 60; MV.rerender(); },
    catMore: function (vkey) {
      MV.modal(catMoreModal(vkey, ''), { onOpen: function (root) {
        var inp = root.querySelector('#catFind');
        inp.addEventListener('input', MV.debounce(function () { var g = document.getElementById('catGrid'); var tmp = document.createElement('div'); tmp.innerHTML = catMoreModal(vkey, inp.value); g.innerHTML = tmp.querySelector('#catGrid').innerHTML; }, 150));
      } });
    },
    catPick: function (c, el) { var v = el.dataset.v; MV.closeModal(true); catSel[v] = c; genreSel[v] = ''; platSel[v] = ''; limits[v] = 60; MV.rerender(); },
    sortBy: function (s2, el) { MV.closeModal(true); sortSel[el.dataset.v] = s2; MV.save('sortSel', sortSel); MV.rerender(); },
    animeMode: function (m) { animeMode = m; animeYear = ''; MV.rerender(); },
    animeYear: function (y) { animeYear = y; MV.rerender(); },
    viewMode: function (m, el) { viewMode[el.dataset.v] = m; MV.save('viewMode', viewMode); MV.rerender(); },
    moreRows: function (v) { rowLimit[v] = (rowLimit[v] || 14) + 14; keepPlace(); },
    clearFilters: function (v) { catSel[v] = ''; genreSel[v] = ''; platSel[v] = ''; yearSel[v] = ''; limits[v] = 60; MV.rerender(); },
    westernToggle: function (_, el) { var v = el.dataset.v; genreSel[v] = genreSel[v] === 'western' ? '' : 'western'; limits[v] = 60; MV.rerender(); },
    yearAll: function (y, el) { var v = el.dataset.v; yearSel[v] = String(y); limits[v] = 60; MV.go(view.name, view.arg, { replace: true }); },
    plat: function (p, el) { MV.closeModal(true); platSel[el.dataset.v] = p; genreSel[el.dataset.v] = ''; limits[el.dataset.v] = 60; MV.rerender(); },
    platform: function (id) { MV.go('platforms', id); },
    back: function () { MV.onBack(); },
    genre: function (g, el) { MV.closeModal(true); genreSel[el.dataset.v] = g; limits[el.dataset.v] = 60; MV.rerender(); },
    gameGenre: function (g) { gameGenre = g; MV.rerender(); },
    kidCat: function (c) { kidCat = c; MV.rerender(); },
    reloadEpg: function () { MV.toast('Actualizando guía…'); MV.loadEpg(true).then(function () { MV.rerender(); MV.toast('Guía actualizada'); }); },
    confirmOk: function () { var r = MV._confirmRes; MV._confirmRes = null; MV.closeModal(true); if (r) r(true); },
    confirmNo: function () { MV.closeModal(); },
    promptOk: function () { var v = document.getElementById('promptIn').value; var r = MV._promptRes; MV._promptRes = null; MV.closeModal(true); if (r) r(v); },
    // Perfiles
    pickProfile: function (id) {
      var p = S.profiles.find(function (x) { return x.id === id; });
      var enter = function () { S.pid = id; MV.save('pid', id); stack = []; MV.applyLook(); MV.go(p.kids ? 'kids' : 'home', null, { replace: true }); MV.emit('profile'); };
      if (p.pin) pinPad('PIN de ' + p.name, function (h) { if (h === p.pin) { MV.closeModal(true); enter(); return true; } return false; });
      else enter();
    },
    manageProfiles: function () { MV.go('settings', 'profiles'); },
    editProfile: function (id) { editSel = null; pendingName = null; MV.go('profileEdit', id); },
    avTab: function (t) { editTab = t === 'coleccion' ? 'coleccion' : 'crear'; keepName(); MV.rerender(); },
    avTone: function (t) { AV.tone = t; avUpdate(); },
    avType: function (t) { AV.t = t; if (!isRole(t)) AV.h = t; if (isRole(t)) AV.acc = ''; avUpdate(); },
    avHair: function (h) { AV.hair = h; avUpdate(); },
    avGl: function (g) { AV.gl = g; avUpdate(); },
    avAcc: function (a) { AV.acc = a; avUpdate(); },
    colCat: function (c) { colCat = c; colLim = 60; keepName(); MV.rerender(); },
    colTone: function (t) { AV.tone = t; keepName(); MV.rerender(); },
    colMore: function () { colLim += 60; keepName(); MV.rerender(); },
    colPick: function (u) {
      keepName(); AV.custom = 'col';
      // Se guarda como imagen dentro del perfil (así funciona sin internet)
      loadImg(u, true).then(function (img) {
        var cv = document.createElement('canvas'); cv.width = cv.height = 240; cv.getContext('2d').drawImage(img, 0, 0, 240, 240);
        try { editSel = cv.toDataURL('image/webp', 0.9); } catch (e) { editSel = u; }
      }).catch(function () { editSel = u; }).then(function () { MV.rerender(); });
    },
    avPick: function (f) { editSel = f; keepName(); MV.rerender(); },
    editKids: function () { editKids = !editKids; keepName(); MV.rerender(); },
    saveProfile: function (id) {
      var name = (document.getElementById('profName').value || '').trim() || 'Perfil';
      var p = S.profiles.find(function (x) { return x.id === id; });
      if (!p) { p = { id: 'p' + Date.now().toString(36) }; S.profiles.push(p); }
      p.name = name; p.avatar = editSel; p.kids = editKids; p.updatedAt = Date.now();
      p.avatarCfg = AV && !AV.custom && /^avatars\/fluent\/|^data:image/.test(editSel) ? { t: AV.t, h: AV.h, tone: AV.tone, hair: AV.hair, gl: AV.gl, acc: AV.acc } : null;
      MV.saveProfiles(); editSel = null; pendingName = null;
      if (!S.pid) { S.pid = p.id; MV.save('pid', p.id); }
      stack = []; MV.go(S.profiles.length > 1 ? 'profiles' : (p.kids ? 'kids' : 'home'), null, { replace: true });
    },
    profilePin: function (id) {
      var p = S.profiles.find(function (x) { return x.id === id; });
      if (p.pin) { p.pin = ''; p.updatedAt = Date.now(); MV.saveProfiles(); MV.rerender(); MV.toast('PIN eliminado'); return; }
      pinPad('Nuevo PIN para ' + p.name, function (h) { p.pin = h; p.updatedAt = Date.now(); MV.saveProfiles(); MV.closeModal(true); MV.rerender(); MV.toast('PIN guardado'); return true; });
    },
    deleteProfile: function (id) {
      MV.confirm('¿Eliminar este perfil?', 'Se borran sus favoritos e historial en este dispositivo.', 'Eliminar').then(function (y) {
        if (!y) return;
        S.profiles = S.profiles.filter(function (x) { return x.id !== id; }); MV.saveProfiles();
        localStorage.removeItem('mv:pdata:' + id);
        if (S.pid === id) { S.pid = null; MV.save('pid', null); }
        stack = []; MV.go('profiles', null, { replace: true });
      });
    },
    kidsPickGroups: function () { askParentPin().then(function (ok) { if (ok) ACT.kidsGroups(); }); },
    kidsExit: function () { askParentPin().then(function (ok) { if (ok) { stack = []; MV.go('profiles', null, { replace: true }); } }); },
    kidsMore: function () {
      askParentPin().then(function (ok) {
        if (!ok) return; MV.kidsGive(30);
        MV.closeModal(true); MV.toast('30 minutos más'); MV.rerender();
      });
    },
    pin: function (d) { MV._pin && MV._pin(d); },
    // Listas
    addList: function () { addListDialog('url'); },
    closeModal: function () { MV.closeModal(); },
    pick: function (kind, el) {
      var v = el.dataset.v, d = (MV._pick || {})[v]; if (!d) return;
      var cur = kind === 'cats' ? (catSel[v] || '') : kind === 'plats' ? (platSel[v] || '') : kind === 'genres' ? (genreSel[v] || '') : (sortSel[v] || 'rec');
      var act = { cats: 'cat', plats: 'plat', genres: 'genre', sort: 'sortBy' }[kind];
      var title = { cats: 'Categoría', plats: 'Plataforma', genres: 'Género', sort: 'Ordenar por' }[kind];
      MV.modal('<h2>' + title + '</h2>' + (d[kind].length > 14 ? '<input class="in f" id="pickFind" placeholder="Buscar" autocomplete="off" style="margin:6px 0 12px">' : '') +
        '<div class="catgrid" id="pickGrid">' + d[kind].map(function (o) { return '<button class="chip f' + (String(cur) === String(o.id) ? ' on' : '') + '" data-act="' + act + '" data-arg="' + esc(o.id) + '" data-v="' + v + '" data-n="' + esc(MV.norm(o.name)) + '"' + (String(cur) === String(o.id) ? ' data-autofocus' : '') + '>' + esc(o.name) + (o.count != null ? ' <small>' + o.count + '</small>' : '') + '</button>'; }).join('') + '</div>',
        { onOpen: function (root) { var f = root.querySelector('#pickFind'); if (f) f.addEventListener('input', function () { var q = MV.norm(f.value); root.querySelectorAll('#pickGrid .chip').forEach(function (b) { b.style.display = !q || b.dataset.n.indexOf(q) >= 0 ? '' : 'none'; }); }); } });
    },
    extPause: function () { var E = MV.EXT; if (E && E.task) { E.task.toggle(); MV.toast(E.paused() ? 'En pausa: se detiene al terminar la lista actual' : 'Sigue extrayendo'); } if (document.getElementById('extBox') && MV._extPaint) MV._extPaint(E); else MV.rerender(); },
    extStop: function () { var E = MV.EXT; if (E && E.task) { E.task.stop(); MV.toast('Deteniendo: lo ya extraído queda guardado'); } if (document.getElementById('extBox') && MV._extPaint) MV._extPaint(E); else MV.rerender(); },
    extBg: function () {
      if (!MV.extractLists) return;
      MV.extractLists(); MV.toast('Extrayendo en segundo plano: mira el avance en Ajustes › Mis cargas', 4500); MV.rerender();
    },
    extNow: function () {
      if (!MV.extractLists) return;
      var paint = function (E) {
        var b = document.getElementById('extBox'); if (!b) { if (view.name === 'settings' && !MV.modalOpen()) MV.rerenderQuiet ? MV.rerenderQuiet() : MV.rerender(); return; }
        var pc = E.n ? Math.round((E.running ? Math.max(0, E.i - 1) : E.rows.length) * 100 / E.n) : 0;
        b.innerHTML = '<div style="height:8px;border-radius:9px;background:rgba(255,255,255,.12);overflow:hidden;margin:6px 0 10px"><div style="height:100%;width:' + pc + '%;background:var(--accent);transition:width .4s"></div></div>' +
          '<p><b>' + esc(extractSummary(E)) + '</b></p><div style="max-height:46vh;overflow:auto">' + extractRows(E) + '</div>';
        var c = document.getElementById('extCtl'); if (c) c.innerHTML = extCtl(E);
      };
      MV._extPaint = paint;
      MV.modal('<h2>Extraer listas y addons</h2><div id="extBox"><p class="muted">Empezando…</p></div><p class="muted" style="font-size:13px">La pausa y el detener se aplican al terminar la lista que está cargando; lo ya extraído queda guardado.</p><div class="btns" style="margin-top:12px"><span id="extCtl" style="display:contents"></span><button class="btn f" data-act="closeModal">Seguir en segundo plano</button></div>');
      MV.extractLists(paint);
      if (MV.EXT) paint(MV.EXT);
    },
    imgPush: function () {
      if (!MV.pushCatalogImage) return;
      if (!window.CompressionStream) return MV.toast('Este equipo no puede preparar la copia; súbela desde tu celular', 5000);
      MV.toast('Subiendo la copia del catálogo para usuarios nuevos…', 4000);
      MV.pushCatalogImage(true).then(function (ok) { MV.toast(ok ? 'Copia subida' : (MV.imgStatus || 'No se subió'), 6000); MV.rerender(); });
    },
    spotGo: function (i) { MV.spotGo(+i); },
    discMode: function (m) { EXP.mode = m; MV.save('discMode', m); MV.rerender(); },
    expType: function (v) { EXP.type = v; EXP.genre = ''; limits.explore = 60; keepPlace(); },
    expGenre: function (v) { EXP.genre = v; limits.explore = 60; keepPlace(); },
    expYear: function (v) { EXP.year = v; limits.explore = 60; keepPlace(); },
    expSort: function (v) { EXP.sort = v; limits.explore = 60; keepPlace(); },
    navAudiobooks: function () { MV.go('podcast'); setTimeout(function () { if (MV.ACT.pcTab) MV.ACT.pcTab('aul'); }, 60); },
    devBad: function () { DEVBAD = !DEVBAD; MV.rerender(); },
    lsDiscard: function () {
      var pd = MV.acct.listsPending && MV.acct.listsPending(); if (!pd) return;
      MV.confirm('¿Dejar este equipo igual a lo publicado?', 'Se quitan de este equipo las listas que agregaste aquí sin publicar' + (pd.del ? ' y vuelven las que quitaste' : '') + '.', 'Dejar igual').then(function (ok) { if (ok) { MV.acct.discardLocalLists(); MV.toast('Este equipo quedó igual a lo publicado'); MV.rerender(); } });
    },
    pushNow: function () { MV.toast('Publicando listas a todos tus equipos y usuarios…'); MV.acct.publishLists().then(function () { if (!MV.acct.pushError) MV.toast('Listo: tus usuarios ya tienen todo'); MV.rerender(); }); },
    recheck: function () { MV.toast('Revisando…'); MV.acct.retry().then(function () { MV.rerender(); MV.toast(S.lists.length ? 'Listas recibidas' : 'El administrador aún no ha enviado listas', 3500); }); },
    navMove: function (v) {
      var id = v.split(':')[0], d = +v.split(':')[1], ids = navOrderIds(), i = ids.indexOf(id), j = i + d;
      if (i < 0 || j < 0 || j >= ids.length) return;
      ids.splice(i, 1); ids.splice(j, 0, id);
      P.navOrder = ids; MV.savePrefs(); MV.rerender();
      setTimeout(function () { var el = document.querySelector('[data-act="navMove"][data-arg="' + id + ':' + d + '"]'); if (el && !el.disabled) el.focus(); else { el = document.querySelector('[data-act="navMove"][data-arg="' + id + ':' + (-d) + '"]'); if (el) el.focus(); } }, 40);
    },
    navToggle: function (id) {
      var h = (P.navHidden || []).slice(), i = h.indexOf(id);
      if (i >= 0) h.splice(i, 1); else h.push(id);
      P.navHidden = h; MV.savePrefs(); MV.rerender();
    },
    navReset: function () { P.navOrder = []; P.navHidden = []; MV.savePrefs(); MV.rerender(); MV.toast('Menú restablecido'); },
    webGo: function () { var v = ((document.getElementById('webIn') || {}).value || '').trim(); openBrowser(v); },
    webOpen: function (u) { openBrowser(u); },
    stype: function (t) { searchType = t; showResults(); var el = document.querySelector('[data-act="stype"][data-arg="' + t + '"]'); if (el) el.focus(); },
    pspGet: function () { MV.closeModal(true); P.pspEngine = ''; MV.savePrefs(); A.openExternal('market://details?id=org.ppsspp.ppsspp'); },
    pspUseRA: function () { MV.closeModal(true); P.pspEngine = 'retroarch'; MV.savePrefs(); playRom(MV._pspRom); },
    neoForce: function () { MV.closeModal(true); MV._neoForce = true; playRom(MV._neoRom); },
    voiceGo: function (q) { MV.go('search'); setTimeout(function () { ACT.searchFor(q); }, 80); },
    searchFor: function (q) { query = q; MV.save('lastQuery', q); var i = document.getElementById('searchIn'); if (i) i.value = q; saveRecent(q); showResults(); },
    clearRecent: function () { MV.save('recentSearch', []); showResults(); },
    langMenu: function (key) {
      var it = key ? (S.byKey[key] || MV.reg[key]) : null;
      var tr = it ? (it.tracks || TRK[key]) : null;
      var chip = function (k, code, label) { return '<button class="chip f' + ((P[k] || '') === code ? ' on' : '') + '" data-act="langSet" data-arg="' + k + ':' + code + (key ? ':' + esc(key) : '') + '">' + esc(label) + '</button>'; };
      var html = '<h2>Audio y subtítulos</h2>';
      if (tr && ((tr.a || []).length || (tr.s || []).length)) {
        var aud = langList(tr.a), subs = langList(tr.s);
        html += '<p class="muted">Estos son los idiomas que trae este contenido. El que elijas queda como preferido y se aplica al reproducir.</p>' +
          '<h3 style="margin:14px 0 8px">Idioma del audio</h3>' + (aud.length ? '<div class="chips">' + aud.map(function (x) { return chip('audioLang', x.code, x.label); }).join('') + '</div>' + (aud.length === 1 ? '<p class="muted" style="font-size:13px">Solo trae este idioma.</p>' : '') : '<p class="muted">El video no informa el idioma de su audio.</p>') +
          '<h3 style="margin:14px 0 8px">Subtítulos</h3><div class="chips">' + chip('subLang', '', 'Desactivados') + subs.map(function (x) { return chip('subLang', x.code, x.label); }).join('') + '</div>' +
          (subs.length ? '' : '<p class="muted" style="font-size:13px">No trae subtítulos propios.' + (P.subKey ? ' En el reproductor puedes buscar subtítulos en internet.' : '') + '</p>');
      } else {
        // Aún no se sabe: se informa lo que dice la lista y se aprende al reproducirlo una vez
        var l = it ? it.lang : '', guess = l === 'lat' ? 'Español latino' : l === 'es' ? 'Español' : l === 'cast' ? 'Español (castellano)' : l === 'sub' ? 'Idioma original con subtítulos en español' : l === 'en' ? 'Inglés' : '';
        html += '<p>' + (guess ? 'Según tu lista: <b>' + esc(guess) + '</b>.' : 'Tu lista no dice en qué idioma viene.') + '</p>' +
          '<p class="muted">Los idiomas exactos de audio y subtítulos aparecen aquí después de reproducirlo una vez. Dentro del reproductor, el botón "Audio y subtítulos" ya muestra solo los que trae.</p>';
      }
      html += '<div class="btns">' + (it && it.type !== 'series' && !(tr && (tr.a || []).length) ? '<button class="btn f" data-act="play" data-key="' + esc(key) + '">' + IC.play + 'Reproducir</button>' : '') + '<button class="btn ghost f" data-act="closeModal" data-autofocus>Listo</button></div>';
      MV.modal(html);
    },
    langSet: function (v) {
      var parts = v.split(':'), k = parts[0], val = parts[1] || '', key = parts.slice(2).join(':');
      P[k] = val; MV.savePrefs();
      MV.closeModal(true); ACT.langMenu(key);
      MV.toast(k === 'audioLang' ? 'Audio preferido guardado' : (val ? 'Subtítulos activados' : 'Subtítulos desactivados'));
    },
    auToggle: function () { AU.toggle(); },
    npOpen: function () { npOpen(); },
    npClose: function () { MV.closeModal(); },
    npSkip: function (d) { AU.seek(AU.time() + (+d || 0)); MV.npTick(); },
    npSpeed: function () { var r = [0.75, 1, 1.25, 1.5, 2], c = AU.rate(), i = r.indexOf(c); AU.rate(r[(i + 1) % r.length]); },
    npRepeat: function () { var m = AU.repeat(), n = m === 'off' ? 'all' : m === 'all' ? 'one' : 'off'; AU.repeat(n); MV.toast(n === 'one' ? 'Repetir esta canción' : n === 'all' ? 'Repetir toda la lista' : 'Sin repetir'); },
    npInfo: function () { var c = AU.current(); if (c) MV.toast([c.title, c.sub, npBadge(c)].filter(Boolean).join(' · '), 4000); },
    npQueue: function () {
      var q = AU.list(), i0 = AU.index();
      MV.modal('<h2>Lista de reproducción</h2><div class="npq">' + q.map(function (t, i) {
        return '<button class="npqi f' + (i === i0 ? ' on' : '') + '" data-act="npJump" data-arg="' + i + '"' + (i === i0 ? ' data-autofocus' : '') + '><span class="n">' + (i === i0 ? IC.music : (i + 1)) + '</span><span class="t"><b>' + esc(t.title) + '</b><small>' + esc(t.sub || '') + '</small></span></button>';
      }).join('') + '</div>');
    },
    npJump: function (i) { MV.closeModal(); AU.jump(+i); },
    auNext: function () { AU.next(); },
    auPrev: function () { AU.prev(); },
    auStop: function () { AU.stop(); if (view.name === 'radio' || view.name === 'music') MV.rerender(); },
    openApp: function (k) { openApp(k); },
    freezeLog: function () {
      var l = MV.load('freezes', []) || [];
      var txt = l.map(function (f) { return new Date(f.at).toLocaleString('es') + ' · ' + (f.ms / 1000).toFixed(1) + ' s · pantalla: ' + (f.v || '?') + (f.a ? ' · después de: ' + f.a : '') + (f.play ? ' · con video' : ''); }).join('\n');
      MV.modal('<h2>Trabas registradas</h2><p class="muted">Cada vez que la app dejó de responder más de 1,5 s. Copia esta lista y mándamela para encontrar la causa.</p><textarea class="in f" readonly style="width:100%;height:260px;font-size:12px">' + esc(txt || 'Ninguna') + '</textarea><div class="btns"><button class="btn f" data-act="freezeCopy">Copiar</button><button class="btn ghost f" data-act="freezeClear">Borrar lista</button><button class="btn ghost f" data-act="closeModal">Cerrar</button></div>');
    },
    freezeCopy: function () { var t = document.querySelector('.modal textarea'); if (t) { t.select(); try { navigator.clipboard.writeText(t.value); } catch (e) { document.execCommand('copy'); } MV.toast('Copiado'); } },
    freezeClear: function () { MV.save('freezes', []); MV.closeModal(true); MV.rerender(); },
    openDiag: function () { if (AU.current()) AU.stop(); if (A && A.openDiag) A.openDiag(); else MV.toast('Disponible en la app instalada'); },
    ytResume: function () {
      if (MV.ytPlayer.isOpen()) { if (MV.ytPlayer.isMini()) MV.ytPlayer.act('max'); MV.ytPlayer.act('toggle'); return; }
      MV.ytPlayer.resume(false);
    },
    ytRecent: function (a) { var q = a.slice(2); if (a[0] === 'm') { YTM.q = q; YTM.list = null; } else { YT.q = q; YT.list = null; } ytRecentAdd(a[0], q); MV.rerender(); },
    ytRecentDel: function (a) { var k = a[0] === 'm' ? 'ytmRecent' : 'ytRecent', l = (MV.load(k, []) || []).filter(function (x) { return x !== a.slice(2); }); MV.save(k, l); MV.rerender(); },
    ytSearch: function () { MV._typedAt = Date.now(); var v = ((document.getElementById('ytIn') || {}).value || '').trim(); if (!P.ytKey) { if (v) ytOpen(v); else openApp('youtube'); return; } YT.q = v; YT.list = null; ytRecentAdd('y', v); MV.rerender(); },
    ytCat: function (c) { YT.cat = c; YT.q = ''; YT.list = null; MV.rerender(); },
    ytPlay: function (i) {
      var l = MV._ytList || [], v = l[+i];
      if (v && v.pl) { YT.cat = 'pli:' + v.pl; YT.q = ''; YT.list = null; MV.rerender(); return; }   // una de tus listas: se abre
      YTP.play(l.filter(function (x) { return !x.pl; }), Math.max(0, l.filter(function (x) { return !x.pl; }).indexOf(v)));
    },
    ytLogin: function () {
      ytLogin().then(function () { MV.toast('¡Listo! Ya ves tus suscripciones, Me gusta y listas', 4000); YT.cat = 'me:subs'; YT.q = ''; YT.list = null; YT.key = ''; MV.rerender(); })
        .catch(function (e) { if (e.message !== 'cancelado') MV.toast('No se pudo iniciar sesión: ' + e.message, 7000); });
    },
    // ⋮ de cada video: reproducir a continuación, agregar a la cola, agregar a una lista (o crear una)
    ytMenu: function (arg) {
      var p2 = String(arg).split(':'), l = p2[0] === 'ytm' ? MV._ytmList : MV._ytList, v = (l || [])[+p2[1]]; if (!v || v.pl) return;
      MV._ytMenuV = v;
      var playing = YTP.isOpen();
      MV.modal('<h2 style="margin-bottom:2px">' + esc(v.title) + '</h2><p class="muted" style="margin:0 0 10px">' + esc(v.channel || '') + '</p><div class="menulist">' +
        '<button class="line f" data-act="ytQ" data-arg="now" data-autofocus>' + IC.play + '<div class="t"><b>Reproducir ahora</b></div></button>' +
        (playing ? '<button class="line f" data-act="ytQ" data-arg="next">' + IC.next + '<div class="t"><b>Reproducir a continuación</b><span>Suena después de la actual</span></div></button>' +
          '<button class="line f" data-act="ytQ" data-arg="end">' + IC.plAdd + '<div class="t"><b>Agregar a la cola</b><span>Al final de lo que está sonando</span></div></button>' : '') +
        '<button class="line f" data-act="ytQ" data-arg="list">' + IC.music + '<div class="t"><b>Agregar a una lista</b><span>Tus listas de MiVibra (o crea una nueva)</span></div></button>' +
        '</div><div class="btns"><button class="btn ghost f" data-act="closeModal">Cancelar</button></div>');
    },
    ytQ: function (how) {
      var v = MV._ytMenuV; if (!v) return; MV.closeModal(true);
      if (how === 'list') { MV.plAddDialog({ kind: 'yt', id: v.id, title: v.title, sub: v.channel || '', art: v.thumb || '', url: 'yt:' + v.id }); return; }
      if (how === 'now' || !YTP.isOpen()) { if (AU.current()) AU.stop(); YTP.play([v], 0); return; }
      YTP.enqueue(v, how === 'next'); MV.toast(how === 'next' ? 'Sonará a continuación' : 'Agregado a la cola', 2500);
    },
    ytMyLists: function () { MUSIC.tab = 'lists'; MV.go('music'); },
    ytLogout: function () { YTA = {}; MV.save('ytTok', null); MV.save('ytAcct', null); if (/^(me:|pli:)/.test(YT.cat)) YT.cat = 'trend'; YT.list = null; YT.key = ''; MV.rerender(); MV.toast('Saliste de tu cuenta de YouTube en este equipo'); },
    ytKeySetup: function () { setTab = 'meta'; MV.go('settings'); },
    radioScope: function (c) { RADIO.scope = c; RADIO.list = null; limits.radio = 60; MV.rerender(); },
    radioTag: function (t) { RADIO.tag = t; RADIO.list = null; limits.radio = 60; MV.rerender(); },
    radioSearch: function () { RADIO.q = ((document.getElementById('radioIn') || {}).value || '').trim(); RADIO.list = null; MV.rerender(); },
    radioPlay: function (i) { var l = MV._radioList || []; AU.play(l, +i); setTimeout(MV.rerender, 50); },
    radioFav: function (i) {
      var s = (MV._radioList || [])[+i]; if (!s) return;
      var f = radioFavs(), at = f.findIndex(function (x) { return x.url === s.url; });
      if (at >= 0) { f.splice(at, 1); MV.toast('Quitada de favoritas'); } else { f.unshift(s); MV.toast('Agregada a favoritas'); }
      MV.save('radioFavs', f.slice(0, 100)); if (RADIO.scope === 'fav') RADIO.key = ''; MV.rerender();
    },
    musicTab: function (t) { MUSIC.tab = t; MV.rerender(); },
    streamTab: function (t) { STREAM.tab = t; MV.rerender(); },
    openStreams: function (t) { STREAM.tab = t === 'kick' ? 'kick' : 'twitch'; MV.go('streams'); },
    liveLang: function (a) { LIVE.lang = a; MV.rerender(); },
    streamGo: function (a) { var i = a.indexOf(':'); streamPlay(a.slice(0, i), a.slice(i + 1)); },
    streamOpenIn: function () { var v = ((document.getElementById('streamIn') || {}).value || '').trim(); if (!v) { MV.toast('Escribe el nombre del canal'); return; } streamPlay(STREAM.tab, v); },
    streamClose: function () { MV.streamClose(); },
    streamFav: function (a) { var i = a.indexOf(':'), t = a.slice(0, i), c = a.slice(i + 1).toLowerCase(), f = streamFavs(); f[t] = (f[t] || []).filter(function (x) { return x !== c; }); f[t].unshift(c); MV.save('streamFavs', f); MV.toast('Canal guardado'); },
    streamUnfav: function (a) { var i = a.indexOf(':'), t = a.slice(0, i), c = a.slice(i + 1), f = streamFavs(); f[t] = (f[t] || []).filter(function (x) { return x !== c; }); MV.save('streamFavs', f); MV.rerender(); },
    streamBrowse: function () { openBrowser(STREAM.tab === 'kick' ? 'https://kick.com/browse' : 'https://www.twitch.tv/directory'); },
    ytmCat: function (c) { YTM.cat = c; YTM.q = ''; YTM.list = null; MV.rerender(); },
    ytmSearch: function () { MV._typedAt = Date.now(); YTM.q = ((document.getElementById('ytmIn') || {}).value || '').trim(); YTM.list = null; ytRecentAdd('m', YTM.q); MV.rerender(); },
    ytmPlay: function (i) {
      var l = MV._ytmList || [], v = l[+i];
      if (v && v.pl) { YTM.cat = 'pli:' + v.pl; YTM.q = ''; YTM.list = null; MV.rerender(); return; }
      if (AU.current()) AU.stop(); var vids = l.filter(function (x) { return !x.pl; }); YTP.play(vids, Math.max(0, vids.indexOf(v)));
    },
    ytmLogin: function () {
      ytLogin().then(function () { MV.toast('¡Listo! Ya ves tus Me gusta y tus listas', 4000); YTM.cat = 'me:mlikes'; YTM.q = ''; YTM.list = null; YTM.key = ''; MV.rerender(); })
        .catch(function (e) { if (e.message !== 'cancelado') MV.toast('No se pudo iniciar sesión: ' + e.message, 7000); });
    },
    musicScan: function () { scanMusic(); },
    musicShuffle: function () { var l = (MUSIC.local || []).slice(); for (var i = l.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = l[i]; l[i] = l[j]; l[j] = t; } AU.play(l, 0); setTimeout(MV.rerender, 50); },
    localPlay: function (i) { AU.play(MUSIC.local || [], +i); setTimeout(MV.rerender, 50); },
    mqPlay: function (i) { AU.play((MUSIC.lres || []).slice(), +i); setTimeout(MV.rerender, 50); },
    audPlay: function (i) { AU.play(MUSIC.aud || [], +i); setTimeout(MV.rerender, 50); },
    musicGenre: function (g) { MUSIC.genre = g; MUSIC.q = ''; MUSIC.aud = null; MV.rerender(); },
    musicSearch: function () { MUSIC.q = ((document.getElementById('musicIn') || {}).value || '').trim(); MUSIC.aud = null; MV.rerender(); },
    discOnly: function () { DISC.onlyHave = !DISC.onlyHave; MV.rerender(); },
    discReload: function () { DISC.error = ''; loadDiscover(true); MV.rerender(); },
    tmdbTrailer: function (key) {
      var t = MV.reg[key]; if (!t) return;
      MV.tmdb('/' + t.mtype + '/' + t.id + '/videos', '&include_video_language=es,en').then(function (j) {
        var v = (j.results || []).filter(function (x) { return x.site === 'YouTube'; });
        v.sort(function (a, b) { return (b.type === 'Trailer') - (a.type === 'Trailer') || (b.iso_639_1 === 'es') - (a.iso_639_1 === 'es'); });
        if (!v.length) return MV.tmdb('/' + t.mtype + '/' + t.id + '/videos', '&language=en-US').then(function (j2) { return (j2.results || []).filter(function (x) { return x.site === 'YouTube'; }); });
        return v;
      }).then(function (v) {
        if (!v || !v.length) return MV.toast('No hay tráiler disponible');
        MV.closeModal(true);
        // Se ve dentro de la app; con ▲ ▼ pasas entre los demás videos (teasers, clips)
        YTP.play(v.slice(0, 8).map(function (x) { return { id: x.key, title: t.name + ' · ' + (x.name || 'Tráiler'), channel: (x.type === 'Trailer' ? 'Tráiler' : x.type || 'Video') + (x.iso_639_1 === 'es' ? ' · Español' : '') }; }), 0);
      }).catch(function () { MV.toast('No se pudo cargar el tráiler'); });
    },
    tmdbSearch: function (key) { var t = MV.reg[key]; if (!t) return; MV.closeModal(true); query = t.name; MV.go('search'); },
    showUpdate: function () { if (!MV.pendingUpdate) MV.toast('Buscando actualizaciones…'); MV.showUpdate(); },
    checkUpdate: function () { if (MV.pendingUpdate) { MV.showUpdate(); return; } MV.toast('Buscando actualizaciones…'); MV.checkUpdate(true).then(function () { if (view.name === 'settings') MV.rerender(); }); },
    checkDupes: function () { MV.checkDupes(true); MV.toast('Probando las señales de los canales repetidos…'); setTimeout(MV.rerender, 300); },
    loginGoogle: function () {
      loginBusy = true; MV.acct.error = ''; MV.rerender();
      MV.acct.signInGoogle().then(afterLogin).catch(loginFail);
    },
    loginCode: function () {
      if (loginAsk || loginCode) return;   // OK presionado dos veces: no se pide otro código
      MV.acct.error = ''; loginAsk = true; MV.rerender();
      MV.acct.startCode(function (c) { loginAsk = false; loginCode = c; loginShownAt = Date.now(); MV.rerender(); }).then(afterLogin).catch(function (e) {
        loginAsk = false; loginCode = null; loginFail(e);
        // La respuesta de Google se perdió: se muestra un código nuevo solo
        if (e && e.code === 'exchanged') setTimeout(function () { var m = MV.acct.error; MV.ACT.loginCode(); MV.acct.error = m; }, 400);
      });
    },
    loginCancel: function () {
      // En algunos TV el mismo OK que pidió el código llega otra vez y caía en "Cancelar"
      if (Date.now() - loginShownAt < 2500) return;
      MV.acct.stopCode(); loginCode = null; MV.rerender();
    },
    loginRetry: function () {
      MV.toast('Revisando acceso…');
      MV.acct.retry().then(function (ok) {
        if (ok) { MV.toast('¡Listo, ya tienes acceso!'); afterLogin(); }
        else { MV.toast('Todavía sin acceso. Pídele al administrador que agregue tu correo.', 4000); MV.rerender(); }
      });
    },
    loginOut: function () { while (MV.modalOpen()) MV.closeModal(true); MV.confirm('¿Cerrar sesión en este equipo?', 'Tus datos quedan guardados en tu cuenta.', 'Cerrar sesión').then(function (y) { if (!y) return; MV.acct.signOut().then(function () { S.pid = null; MV.save('pid', null); MV.go('login', null, { replace: true }); }); }); },
    acctAllow: function () {
      var m = (document.getElementById('acctMail').value || '').trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(m)) return MV.toast('Escribe un correo válido');
      MV.acct.allow(m).then(function () { MV.toast('Usuario agregado'); MV.rerender(); });
    },
    acctRevoke: function (e) { MV.confirm('¿Quitar el acceso a ' + e + '?', '', 'Quitar').then(function (y) { if (y) MV.acct.revoke(e).then(MV.rerender); }); },
    acctOpen: function () { var c = MV.acct.config || {}; MV.acct.setOpen(!c.open).then(MV.rerender); },
    plugins: function () { if (MV.pluginsDialog) MV.pluginsDialog(); },
    listTab: function (t) { MV.closeModal(true); addListDialog(t); },
    listSave: function (tab) {
      var name = (document.getElementById('lName') || {}).value;
      if (tab === 'fb') {
        var cfg = MV.parseFbConfig(document.getElementById('lFb').value), errb = document.getElementById('lErr');
        if (!cfg.apiKey || !cfg.projectId) { if (errb) errb.textContent = 'No encontré apiKey y projectId en lo que pegaste. Copia el bloque firebaseConfig completo.'; return; }
        var fl = { type: 'fb', name: name || 'Mi biblioteca', fb: { apiKey: cfg.apiKey, projectId: cfg.projectId, storageBucket: cfg.storageBucket || '', databaseURL: cfg.databaseURL || '' }, coll: (document.getElementById('lColl').value || '').trim() };
        if (errb) errb.textContent = '';
        MV.toast('Leyendo tus libros de Firebase…', 4000);
        MV.addList(fl).then(function () {
          var l = S.lists.find(function (x) { return x.id === fl.id; }) || {};
          if (l.error || !l.count) { var em = l.error || 'No encontré libros'; MV.removeList(fl.id); if (errb) errb.textContent = em; MV.toast(em, 9000); return; }
          MV.closeModal(true); MV.toast((l.count || 0) + ' libros · están en Utilidades › Lectura', 6000); MV.go('books');
        }).catch(function (e) { if (errb) errb.textContent = e.message; MV.toast(e.message, 8000); });
        return;
      }
      if (tab === 'web') {
        var wl = { type: 'web', name: name || 'Mi página', url: document.getElementById('lWeb').value.trim(), deep: !!document.getElementById('lDeep').checked };
        if (!wl.url) { MV.toast('Escribe la dirección de la página'); return; }
        MV.closeModal(true); MV.toast('Revisando la página… (puede tardar un minuto)', 4000);
        MV.addList(wl).then(function () {
          var n = (S.lists.find(function (l) { return l.id === wl.id; }) || {}).count || 0;
          var nb = (S.books || []).filter(function (b) { return b.list === wl.id; }).length, nv = n - nb;
          MV.toast(n ? [nv > 0 ? nv + ' videos (Utilidades › Mis páginas)' : '', nb ? nb + ' libros (Utilidades › Lectura)' : ''].filter(Boolean).join(' · ') : 'No encontré videos ni libros en esa página', 6000);
          MV.rerender();
        }).catch(function (e) { MV.toast(e.message, 6000); });
        return;
      }
      if (tab === 'jellyfin' || tab === 'plex') {
        var ml = { type: tab, name: name || (tab === 'plex' ? 'Plex' : 'Jellyfin'), server: document.getElementById('lSrv').value.trim() };
        if (tab === 'plex') ml.token = document.getElementById('lTok').value.trim(); else { ml.user = document.getElementById('lUser').value.trim(); ml.pass = document.getElementById('lPass').value; }
        if (!ml.server || (tab === 'plex' ? !ml.token : !ml.user)) { MV.toast(tab === 'plex' ? 'Completa la dirección y el token' : 'Completa la dirección y el usuario'); return; }
        var me = document.getElementById('lErr'); if (me) me.textContent = '';
        MV.toast('Conectando con tu servidor…');
        MV.mediaLogin(ml).then(function () {
          delete ml.pass;   // se guarda el token de sesión, no la contraseña
          MV.closeModal(true); MV.toast('Conectado. Cargando tus películas y series…', 4000);
          return MV.addList(ml);
        }).then(function () { MV.rerender(); }).catch(function (e) { var el = document.getElementById('lErr'); if (el) el.textContent = '' + e.message; MV.toast(e.message, 6000); });
        return;
      }
      if (tab === 'stalker') {
        var sl = { type: 'stalker', name: name || 'Portal', portal: document.getElementById('lPortal').value.trim(), mac: document.getElementById('lMac').value.trim() };
        if (!sl.portal || !sl.mac) { MV.toast('Completa la URL del portal y la MAC'); return; }
        var se = document.getElementById('lErr'); if (se) se.textContent = '';
        MV.toast('Conectando con el portal…');
        MV.stkLogin(sl).then(function (info) {
          MV.closeModal(true);
          MV.toast('Conectado' + (info && (info.phone || info.end_date) ? ' · vence ' + (info.phone || info.end_date) : '') + '. Cargando canales, películas y series…', 5000);
          return MV.addList(sl);
        }).then(function () { MV.rerender(); }).catch(function (e) { var el = document.getElementById('lErr'); if (el) el.textContent = '' + e.message; MV.toast(e.message, 6000); });
        return;
      }
      if (tab === 'xtream') {
        var l = { type: 'xtream', name: name || 'Xtream', host: document.getElementById('lHost').value.trim(), user: document.getElementById('lUser').value.trim(), pass: document.getElementById('lPass').value };
        if (!l.host || !l.user) { MV.toast('Completa servidor y usuario'); return; }
        MV.toast('Iniciando sesión…');
        var errEl = document.getElementById('lErr'); if (errEl) errEl.textContent = '';
        MV.xtLogin(l).then(function (j) {
          MV.closeModal(true);
          var exp = j.user_info.exp_date ? new Date(+j.user_info.exp_date * 1000).toLocaleDateString('es-CO') : '';
          MV.toast('Conectado' + (exp ? ' · vence ' + exp : ''), 3500);
          return MV.addList(l);
        }).then(function () { MV.rerender(); }).catch(function (e) { var el = document.getElementById('lErr'); if (el) el.textContent = '' + e.message; MV.toast(e.message, 6000); });
      } else if (tab === 'multi') {
        var txtAll = document.getElementById('lMulti').value, macs = MV.parseMacList(txtAll, !!(document.getElementById('lMacBk') || {}).checked);
        if (macs.length) { importMany(macs); return; }
        var parsed = MV.parseUrlList(txtAll);
        if (parsed === null) { MV.toast('Eso es una lista M3U o W3U completa: usa la pestaña Archivo'); return; }
        importMany(parsed);
      } else if (tab === 'file') {
        MV.call('pickFile', []).then(function (d) {
          return fetch(d.path).then(function (r) { return r.text(); }).then(function (txt) {
            // Un .txt con cuentas de Portal y MAC: se muestra en "Varias" para revisar antes de importar
            if (!/#EXTINF/i.test(txt.slice(0, 20000)) && MV.parseMacList(txt).length) { multiWith(txt); return; }
            // Un .txt con direcciones (no una lista M3U): se importa como varias listas
            var many = MV.parseUrlList(txt);
            if (many && many.length) { importMany(many); return; }
            var l = { type: 'file', name: name || (d.name || 'Lista').replace(/\.[^.]+$/, '') };
            MV.closeModal(true); MV.toast('Cargando lista…');
            l.id = 'l' + Date.now().toString(36);
            return MV.idbSet('raw:' + l.id, txt).then(function () { l.enabled = true; l.added = Date.now(); l.updatedAt = Date.now(); S.lists.push(l); MV.saveLists(); return MV.reloadCatalog(true); });
          });
        }).then(function () { MV.rerender(); }).catch(function (e) { if (e.message !== 'cancel') MV.toast(e.message === 'nopicker' ? 'Este equipo no tiene selector de archivos. Usa un enlace.' : e.message); });
      } else {
        var url = document.getElementById('lUrl').value.trim();
        if (!/^https?:\/\//i.test(url)) { MV.toast('El enlace debe empezar con http:// o https://'); return; }
        var epg = document.getElementById('lEpg').value.trim();
        MV.closeModal(true); MV.toast('Cargando lista…');
        MV.addList({ type: 'url', name: name || 'Mi lista', url: url, epg: epg }).then(function () { MV.rerender(); }).catch(function (e) { MV.toast(e.message, 4000); MV.rerender(); });
      }
    },
    presets: function () {
      MV.modal('<h2>Canales gratis</h2><p>Listas públicas de canales que se emiten gratis de forma legal.</p>' + D.PRESETS.map(function (p, i) {
        var has = S.lists.some(function (l) { return l.url === p.url; });
        return '<div class="line"><div class="t"><b>' + esc(p.name) + '</b><span>' + esc(p.note) + '</span></div><button class="btn sm f" data-act="presetAdd" data-arg="' + i + '"' + (has ? ' disabled' : '') + '>' + (has ? 'Agregada' : 'Agregar') + '</button></div>';
      }).join(''));
    },
    presetAdd: function (i) {
      var p = D.PRESETS[+i]; MV.closeModal(true); MV.toast('Agregando “' + p.name + '”…');
      MV.addList({ type: 'url', name: p.name, url: p.url, preset: true }).then(function () { MV.rerender(); MV.toast('Lista agregada'); }).catch(function (e) { MV.toast(e.message); });
    },
    stPrio: function (id) {
      var p = MV.stPrioList(), i = p.indexOf(id);
      if (i >= 0) p.splice(i, 1); else p.push(id);
      MV.save('stPrio', p); MV.rerender();
      var l = (S.lists || []).filter(function (x) { return x.id === id; })[0];
      MV.toast(i >= 0 ? 'Ya no es principal: ' + (l ? l.name : '') : '★ ' + (l ? l.name : 'Addon') + ' es principal: se busca primero y sus enlaces salen arriba', 4000);
    },
    listToggle: function (id) {
      var l = S.lists.find(function (x) { return x.id === id; });
      var T = MV.testOn();
      if (T && l) {   // modo de prueba: solo cambia en este equipo, no se guarda ni se envía a nadie
        var i = T.indexOf(id); if (i >= 0) T.splice(i, 1); else T.push(id);
        MV.setTestOn(T); MV.syncCatalog().then(MV.rerender); MV.rerender(); return;
      }
      if (!MV.acct.canEditList(l)) return; l.enabled = l.enabled === false; if (l.enabled === false) l.error = ''; l.updatedAt = Date.now(); MV.saveLists(); MV.syncCatalog().then(MV.rerender); MV.rerender(); },
    lselStart: function () { LSEL = {}; MV.rerender(); var r = document.querySelector('.selrow'); if (r) r.focus(); },
    lselCancel: function () { LSEL = null; MV.rerender(); },
    accTog: function (a) { var k = a.split(':')[0], g = a.split(':')[1], c = ACC[k] || {}; ACC[k] = c.g === g ? {} : { g: g, st: 'all' }; MV.rerender(); },
    accSt: function (a) { var k = a.split(':')[0]; ACC[k] = Object.assign({}, ACC[k], { st: a.split(':')[1] }); MV.rerender(); },
    lselToggle: function (id, el) {
      if (!LSEL) return;
      if (LSEL[id]) delete LSEL[id]; else LSEL[id] = 1;
      // Se marca en su sitio (sin redibujar la página) y se actualiza la barra
      if (el) { el.classList.toggle('on', !!LSEL[id]); el.setAttribute('aria-pressed', !!LSEL[id]); }
      var bar = document.querySelector('.selbar'); if (bar) bar.outerHTML = selBar();
    },
    lselPick: function (k) {
      if (!LSEL) return;
      LSEL = {};
      edLists().forEach(function (l) { if (k === 'all' || (k === 'err' && l.error) || (k === 'off' && l.enabled === false) || (k === 'empty' && !l.count) || (k === 'mac' && l.type === 'stalker')) LSEL[l.id] = 1; });
      MV.rerender();
    },
    lselDelete: function () {
      var ids = Object.keys(LSEL || {}).filter(function (id) { return MV.acct.canEditList(S.lists.find(function (x) { return x.id === id; })); }); if (!ids.length) return;
      MV.confirm('¿Eliminar ' + ids.length + (ids.length === 1 ? ' lista?' : ' listas?'), 'Se quitan de este equipo' + (MV.acct.isAdmin() ? ' y de todos tus usuarios' : '') + '. No se puede deshacer.', 'Eliminar').then(function (y) {
        if (!y) return;
        LSEL = null;
        MV.toast(ids.length + (ids.length === 1 ? ' lista eliminada' : ' listas eliminadas'));
        MV.removeLists(ids).then(function () { if (view.name === 'settings') MV.rerender(); });
        MV.rerender();
      });
    },
    listDelete: function (id, btn) {
      if (!MV.acct.canEditList(S.lists.find(function (x) { return x.id === id; }))) return;
      var row = btn && btn.closest ? btn.closest('.line') : null;
      MV.confirm('¿Eliminar esta lista?', '', 'Eliminar').then(function (y) {
        if (!y) return;
        // Se quita la fila de inmediato (sin redibujar todo ni volver arriba) y el foco pasa a la lista de abajo
        var fs = Array.prototype.slice.call(document.querySelectorAll('.view-in .f'));
        var idx = row ? fs.indexOf(row.querySelector('.f')) : -1;
        if (row && row.isConnected) { row.style.transition = 'opacity .25s'; row.style.opacity = '0'; setTimeout(function () { if (row.isConnected) row.remove(); var nf = document.querySelectorAll('.view-in .f'); var n = idx >= 0 ? nf[Math.min(idx, nf.length - 1)] : null; if (n && !MV.modalOpen()) n.focus({ preventScroll: true }); }, 250); }
        MV._lastFocusIdx = idx;
        MV.toast('Lista eliminada');
        MV.removeList(id).then(function () { if (view.name === 'settings') MV.rerender(); });
      });
    },
    listEpg: function (id) {
      var l = S.lists.find(function (x) { return x.id === id; });
      MV.prompt('Guía EPG de “' + l.name + '”', 'Enlace XMLTV (.xml o .xml.gz)', l.epg || '', 'url').then(function (v) {
        if (v == null) return; l.epg = v.trim(); l.updatedAt = Date.now(); MV.saveLists(); MV.loadEpg(true).then(MV.rerender);
      });
    },
    reloadAll: function () { MV.toast('Actualizando listas…'); MV.reloadCatalog(true).then(function () { MV.rerender(); MV.toast('Listas actualizadas'); }); },
    // Ajustes
    setTab: function (t) { setTab = t; MV.rerender(); var s = SETTINGS[t]; if (s && s.after) s.after(); },
    theme: function (t) { P.theme = t; MV.savePrefs(); MV.rerender(); },
    seasonAll: function (id) {
      var v = { id: id, at: Date.now() };
      MV.acct.push({ season: v }).then(function () { if (MV.acct.pushError) return; if (MV.acct.config) MV.acct.config.season = v; MV.save('seasonAll', v); MV.applyLook(); MV.rerender();
        var x = D.SEASONS.filter(function (s) { return s.id === id; })[0]; MV.toast(id === 'off' ? 'Tema de temporada apagado para todos' : id === 'auto' ? 'Los temas cambian solos según la fecha' : 'Tema de ' + x.name + ' activado para todos', 3500); });
    },
    glass: function (g) { P.glass = g; MV.savePrefs(); MV.rerender(); },
    introMode: function (m) { P.introMode = m; MV.savePrefs(); MV.rerender(); },
    introSound: function (_, el) { P.introSound = P.introSound === false; MV.savePrefs(); if (el) el.classList.toggle('on', P.introSound !== false); },
    introNow: function () { if (MV.playIntro) MV.playIntro(true); },
    imgCacheClear: function () { try { A.imgCacheClear(); } catch (e) {} MV.toast('Carátulas borradas: se vuelven a guardar al verlas', 3000); MV.rerender(); },
    perfMode: function (m) {
      MV.setPerfMode(m);
      MV.toast('Aplicando…');
      setTimeout(function () { location.reload(); }, 500);
    },
    extSite: function () { if (MV._extSite) A.openExternal(MV._extSite); },
    extPick: function () {
      MV.closeModal(true);
      MV.call('pickEmulator', [MV._extSys]).then(function (ok) { if (ok && MV._extRom) playRom(MV._extRom); }).catch(function (e) { MV.toast(e.message, 5000); });
    },
    prefToggle: function (k, el) {
      P[k] = P[k] === false ? true : !P[k]; MV.savePrefs();
      if (el) el.classList.toggle('on', P[k] !== false);
      MV.applyLook();
      if (k === 'autoTheme') MV.rerender();
    },
    // Elegir qué categorías de tus listas son para niños (se agrupan por tipo, con cuántos títulos trae cada una)
    kidsGroups: function () {
      var by = {}; (S.items || []).forEach(function (i) { if (i.adult || !i.group || i.type === 'book') return; var g = MV.noEmoji(i.group); var k = (i.type === 'live' ? 'Canales' : i.type === 'series' ? 'Series' : 'Películas'); by[g] = by[g] || { n: 0, t: k }; by[g].n++; });
      var names = Object.keys(by).sort(function (a, b) { return by[a].t.localeCompare(by[b].t) || a.localeCompare(b); });
      MV._kgSel = (P.kidsGroups || []).slice();
      var sug = /infan|kid|niñ|anima|famil|dibuj|caricatur|cartoon|disney|nick|pixar|dreamworks|junior/i;
      MV.modal('<h2>Categorías para niños</h2><p class="muted">Marca las categorías de tus listas que pueden ver los perfiles infantiles. Las que parecen infantiles salen primero.</p><div class="menulist" style="max-height:52vh;overflow:auto">' +
        names.sort(function (a, b) { return (sug.test(b) ? 1 : 0) - (sug.test(a) ? 1 : 0); }).map(function (g) {
          var on = MV._kgSel.indexOf(g) >= 0;
          return '<button class="line selrow f' + (on ? ' on' : '') + '" data-act="kgTog" data-arg="' + esc(g) + '" aria-pressed="' + on + '"><i class="chk"></i><div class="t"><b>' + esc(g) + '</b><span>' + by[g].t + ' · ' + by[g].n + '</span></div></button>';
        }).join('') + '</div><div class="btns"><button class="btn f" data-act="kgSave">Guardar</button><button class="btn ghost f" data-act="closeModal">Cancelar</button></div>');
    },
    kgTog: function (g, el) { var i = MV._kgSel.indexOf(g); if (i >= 0) MV._kgSel.splice(i, 1); else MV._kgSel.push(g); if (el) { el.classList.toggle('on', i < 0); el.setAttribute('aria-pressed', i < 0); } },
    kgSave: function () { P.kidsGroups = MV._kgSel.slice(); MV.savePrefs(); MV._catVer++; if (MV.acct.isAdmin() && MV.acct.push) MV.acct.push({ forced: Date.now() }).catch(function () {}); MV.closeModal(true); MV.rerender(); MV.toast('Listo: los perfiles infantiles ya ven esas categorías'); },
    pref: function (kv) { var i = kv.indexOf(':'), k = kv.slice(0, i), v = kv.slice(i + 1); P[k] = k === 'kidsLimit' ? +v : v; MV.savePrefs(); MV.rerender(); if (k === 'xtFormat') MV.reloadCatalog(true); },
    acctResync: function () { MV.toast('Trayendo las listas de la nube…', 2500); MV.acct.resync().then(function (ok) { var d = MV.acct.diag(); MV.toast(ok ? 'Listo: ' + d.here + ' listas en este equipo (' + d.cloud + ' en la nube)' : 'No pude conectar con la nube: revisa el internet de este equipo', 5000); MV.rerender(); }); },
    deviceName: function () { MV.prompt('Nombre de este dispositivo', 'Ej: TV de la sala', P.deviceName).then(function (v) { if (v) { P.deviceName = v.trim().slice(0, 30); MV.savePrefs(); MV.rerender(); } }); },
    setParentPin: function () { pinPad('Nuevo PIN parental', function (h) { P.parentPin = h; MV.savePrefs(); MV.closeModal(true); MV.toast('PIN guardado'); MV.rerender(); return true; }); },
    adultCreate: function () {
      var u = document.getElementById('adUser').value.trim(), p = document.getElementById('adPass').value, pin = document.getElementById('adPin').value;
      if (!u || p.length < 8 || !/^\d{4}$/.test(pin)) { MV.toast('Usuario, contraseña de 8+ caracteres y PIN de 4 números'); return; }
      Promise.all([MV.sha256(p), MV.sha256(pin)]).then(function (h) { P.adult = { user: u, pass: h[0], pin: h[1] }; MV.savePrefs(); MV.toast('Usuario +18 creado'); MV.rerender(); });
    },
    adultDelete: function () {
      MV.prompt('Confirma la contraseña', 'Contraseña del usuario +18', '', 'password').then(function (v) {
        if (v == null) return; MV.sha256(v).then(function (h) { if (h !== P.adult.pass) { MV.toast('Contraseña incorrecta'); return; } P.adult = null; S.adultUntil = 0; MV.savePrefs(); MV.rerender(); });
      });
    },
    adultToggle: function () {
      if (MV.isKids()) { MV.toast('No disponible en perfiles infantiles'); return; }
      if (!P.adult) { MV.toast('Primero crea el usuario +18 en Ajustes › Control parental'); MV.go('settings', 'parental'); return; }
      if (MV.adultOk()) { S.adultUntil = 0; MV.toast('Contenido +18 bloqueado'); MV.rerender(); return; }
      var unlock = function () { S.adultUntil = Date.now() + 30 * 60e3; MV.closeModal(true); MV.toast('Desbloqueado por 30 minutos'); MV.rerender(); };
      MV.modal('<h2>Contenido +18</h2><p>Ingresa con el usuario adulto o usa el PIN rápido.</p><label class="field">Contraseña de ' + esc(P.adult.user) + '<input class="in f" id="adIn" type="password" data-autofocus></label><div class="btns"><button class="btn f" data-act="adultPass">Entrar</button><button class="btn ghost f" data-act="adultPin">Usar PIN</button></div>');
      MV._adultUnlock = unlock;
    },
    /** Utilidades › +18: solo con el PIN del usuario adulto. */
    adultOpen: function () {
      if (MV.isKids()) { MV.toast('No disponible en perfiles infantiles'); return; }
      if (!P.adult) { MV.toast('Primero crea el usuario +18 y su PIN en Ajustes › Control parental'); MV.go('settings', 'parental'); return; }
      if (MV.adultOk()) { MV.go('adult'); return; }
      pinPad('PIN +18', function (h) {
        if (h !== P.adult.pin) return false;
        S.adultUntil = Date.now() + 30 * 60e3; MV.closeModal(true); MV.go('adult'); return true;
      });
    },
    adultLock: function () { S.adultUntil = 0; MV.toast('Contenido +18 bloqueado'); MV.go('home', null, { replace: true }); },
    adultPass: function () { var v = document.getElementById('adIn').value; MV.sha256(v).then(function (h) { if (h === P.adult.pass) MV._adultUnlock(); else MV.toast('Contraseña incorrecta'); }); },
    adultPin: function () { MV.closeModal(true); pinPad('PIN +18', function (h) { if (h === P.adult.pin) { MV._adultUnlock(); return true; } return false; }); },
    syncIn: function () {
      P.firebase = document.getElementById('fbCfg').value.trim(); MV.savePrefs(true);
      var mail = document.getElementById('fbMail').value.trim(), pass = document.getElementById('fbPass').value;
      if (!mail || pass.length < 6) { MV.toast('Correo y contraseña de al menos 6 caracteres'); return; }
      MV.toast('Conectando…');
      MV.sync.signIn(mail, pass).then(function () { MV.toast('Sincronización activa'); MV.rerender(); }).catch(function (e) { MV.toast(e.message || 'No se pudo iniciar sesión', 5000); });
    },
    syncNow: function () { MV.sync.push().then(function () { MV.toast('Sincronizado'); }); },
    syncOut: function () { MV.sync.signOut().then(MV.rerender); },
    saveSubKey: function () { P.subKey = document.getElementById('subKey').value.trim(); MV.savePrefs(); MV.toast('Clave de subtítulos guardada'); },
    saveStreamKeys: function () {
      var g = function (id) { return ((document.getElementById(id) || {}).value || '').trim(); };
      P.streamKeys = { twitchId: g('twId'), twitchSecret: g('twSec'), kickId: g('kkId'), kickSecret: g('kkSec') };
      MV.savePrefs(); MV.streamReset(); MV.toast('Claves de Twitch y Kick guardadas');
    },
    saveSgdbKey: function () { P.sgdbKey = document.getElementById('sgdbKey').value.trim(); MV.savePrefs(); MV.save('sgdbArt', {}); MV.toast(P.sgdbKey ? 'Clave de SteamGridDB guardada: los juegos tendrán fondos y logos' : 'Clave quitada'); },
    saveTtsKey: function () { P.ttsKey = document.getElementById('ttsKey').value.trim(); MV.savePrefs(); if (A && A.ttsSetKey) try { A.ttsSetKey(P.ttsKey); } catch (e) {} MV.toast(P.ttsKey ? 'Clave de voces de Google guardada: elígelas en el lector › Voz' : 'Clave borrada'); },
    saveYtKey: function () { P.ytKey = document.getElementById('ytKey').value.trim(); MV.savePrefs(); YT.key = ''; YT.list = null; MV.toast('Clave de YouTube guardada'); },
    saveSaKey: function () { P.saKey = document.getElementById('saKey').value.trim(); P.saCountry = (document.getElementById('saCountry').value.trim() || 'co').toLowerCase().slice(0, 2); MV.savePrefs(); MV.toast('Clave guardada: las fichas mostrarán dónde verlo'); },
    openSa: function (u) { if (!u) return; if (A && A.openExternal) A.openExternal(u); else window.open(u, '_blank'); },
    saveTmdb: function () { P.tmdbKey = document.getElementById('tmdbKey').value.trim(); MV.savePrefs(); MV.toast('Clave guardada'); },
    clearMeta: function () { MV.toast('Las fichas se volverán a buscar'); S.items.forEach(function (i) { MV.idbDel('meta2:' + i.key); }); },
    // Búsqueda con teclado en pantalla
    kb: function (c, el) { var t = (el && el.dataset.v) || 'searchIn'; kbSet(t, function (v) { return v + c; }); },
    kbDel: function (_, el) { var t = (el && el.dataset.v) || 'searchIn'; if (t === 'searchIn') searchDone = false; kbSet(t, function (v) { return v.slice(0, -1); }); },
    kbVoice: function (_, el) { voiceStart((el && el.dataset.v) || 'searchIn'); },
    kbClear: function (_, el) { kbSet((el && el.dataset.v) || 'searchIn', function () { return ''; }); },
    kbGo: function (_, el) {
      var t = (el && el.dataset.v) || 'searchIn';
      if (t === 'searchIn') { saveRecent(query); var f = document.querySelector('#results .card, #results .f'); if (f) f.focus(); }
      else if (t === 'streamIn') ACT.streamOpenIn();
      else if (t === 'ytmIn') ACT.ytmSearch();
      else if (t === 'kytIn') ACT.kytSearch();
    },
    clearHistory: function () { MV.confirm('¿Borrar el historial?', 'También se borra “Continuar viendo” de este perfil.', 'Borrar').then(function (y) { if (!y) return; var d = MV.pdata(); d.history = []; d.progress = {}; MV.savePdata(d); MV.rerender(); }); },
    // Juegos
    sysSel: function (s) { sysSel = s; MV.rerender(); },
    playRom: function (_, el) { var it = MV.reg[el.dataset.key]; if (it) playRom(it.rom); },
    romSys: function (id) { var r = MV._romPending; P.romSystem[r.path] = id; MV.savePrefs(); MV.closeModal(true); MV.rerender(); playRom(r); },
    storageAccess: function () { A && A.requestStorageAccess(); },
    romRoots: function () {
      var roots = A ? JSON.parse(A.storageRoots()) : [];
      MV.modal('<h2>Carpetas y unidades</h2><p>Marca dónde buscar juegos: memoria interna, USB o disco duro. También puedes elegir una carpeta con el selector de Android.</p>' +
        roots.map(function (r, i) { var on = P.romRoots.indexOf(r.path) >= 0; return '<div class="line"><div class="t"><b>' + esc(r.name) + '</b><span>' + esc(r.path) + (r.readable ? '' : ' · sin permiso') + '</span></div><button class="toggle f' + (on ? ' on' : '') + '" data-act="rootToggle" data-arg="' + esc(r.path) + '"></button></div>'; }).join('') +
        P.romRoots.filter(function (p) { return p.indexOf('content://') === 0; }).map(function (p) { return '<div class="line"><div class="t"><b>Carpeta elegida</b><span>' + esc(decodeURIComponent(p.split('/tree/')[1] || p)) + '</span></div><button class="toggle on f" data-act="rootToggle" data-arg="' + esc(p) + '"></button></div>'; }).join('') +
        '<div class="btns" style="margin-top:12px"><button class="btn f" data-act="pickRomFolder">Elegir carpeta…</button><button class="btn ghost f" data-act="scanRoms">Buscar juegos ahora</button></div>');
    },
    rootToggle: function (p) {
      var i = P.romRoots.indexOf(p); if (i >= 0) P.romRoots.splice(i, 1); else P.romRoots.push(p);
      MV.savePrefs(); MV.closeModal(true); ACT.romRoots();
    },
    pickRomFolder: function () {
      MV.call('pickFolder', []).then(function (uri) { if (P.romRoots.indexOf(uri) < 0) P.romRoots.push(uri); MV.savePrefs(); MV.closeModal(true); ACT.romRoots(); })
        .catch(function (e) { if (e.message !== 'cancel') MV.toast(e.message === 'nopicker' ? 'Este equipo no tiene selector de carpetas: usa la lista de unidades y permite el acceso.' : e.message, 4500); });
    },
    /** Elegir uno o varios juegos con el selector de archivos (celular y PC; no necesita permisos especiales). */
    openBook: function (key) {
      var b = (S.bookByKey && S.bookByKey[key]) || MV.reg[key];
      if (b && b.kind === 'pack') { MV.closeModal(true); return MV.openPack(b); }
      if (!b) { var r = (MV.readRecent ? MV.readRecent() : []).filter(function (x) { return x.key === key; })[0]; if (r) b = r; }
      if (b) MV.openBook(b);
    },
    bookTab: function (k) { BOOKF = k; BOOKLIM = 120; MV.rerender(); },
    // Antes de abrir: ficha con sinopsis, avance y recomendaciones
    bookInfo: function (key, el) {
      var b = (S.bookByKey && S.bookByKey[key]) || MV.reg[key];
      if (!b || b.kind === 'pack' || !MV.bookShelf || !MV.bookShelf.detail) return ACT.openBook(key);
      if (MV.modalOpen && MV.modalOpen()) { MV.closeModal(true); el = null; }
      MV.bookShelf.detail(b, el);
    },
    bookMore: function () { BOOKLIM += 120; MV.rerender(); },
    bookView: function (v) { P.bookGrid = v === 'grid'; MV.savePrefs(); MV.rerender(); },
    myLibrary: function () { MV.openLibrary(); },
    bookGroup: function (g) { BOOKG = g || ''; BOOKLIM = 120; MV.rerender(); },
    bookWebSearch: function () { var i = document.getElementById('bookQ'); if (i) BOOKQ = i.value; bookSearchWeb(BOOKQ); },
    // Agregar libros: archivos del equipo, enlaces (bibliotecas OPDS, listas, archivos) o tu página
    bookAdd: function () {
      var adm = MV.acct.isAdmin(), canWeb = MV.acct.canAdd ? MV.acct.canAdd() : MV.acct.canEdit();
      MV.modal('<h2>Agregar libros</h2><p class="muted">' + (adm ? 'Lo que agregues con enlaces se sincroniza con todos tus usuarios.' : 'Quedan en tu Lectura; puedes agregar varios a la vez.') + '</p><div class="btns" style="flex-direction:column;align-items:stretch">' +
        '<button class="btn f" data-act="bookFile" data-autofocus>Archivos de tu equipo (varios a la vez)</button>' +
        '<button class="btn ghost f" data-act="bookLinks">Enlaces: MEGA, Drive, MediaFire o biblioteca virtual</button>' +
        (canWeb ? '<button class="btn ghost f" data-act="listTab" data-arg="web">Una página web con libros</button><button class="btn ghost f" data-act="listTab" data-arg="fb">Mi página hecha con Firebase</button>' : '') +
        '<button class="btn ghost f" data-act="confirmNo">Cancelar</button></div>');
    },
    bookLinks: function () {
      MV.closeModal(true);
      var adm = MV.acct.isAdmin();
      MV.modal('<h2>Libros por enlace</h2><p class="muted">Pega el enlace de una carpeta o archivo de <b>MEGA</b>, <b>Google Drive</b> o <b>MediaFire</b> (compartido como público), de tu biblioteca virtual (catálogo <b>OPDS</b> de Calibre, Kavita, Komga…), de una página o de una lista (.txt o .json). MiVibra trae todos los libros con su portada y sinopsis' + (adm ? ' y los sincroniza con tus usuarios' : '') + '. Solo agrega libros de dominio público o que te pertenezcan.</p>' +
        '<label class="field">Nombre<input class="in f" id="blName" placeholder="Mi biblioteca" autocomplete="off" data-autofocus></label>' +
        '<label class="field">Enlace<input class="in f" id="blUrl" placeholder="https://mega.nz/folder/…  ·  drive.google.com/…" inputmode="url" autocomplete="off"></label>' +
        '<label class="field">O pega varios enlaces a archivos (uno por línea)<textarea class="in f" id="blLinks" rows="4" placeholder="https://…/libro1.epub&#10;https://…/libro2.pdf" style="resize:vertical;min-height:90px"></textarea></label>' +
        '<details style="margin:0 0 10px"><summary class="muted" style="cursor:pointer">Si tu biblioteca pide usuario y contraseña</summary><label class="field">Usuario<input class="in f" id="blUser" autocomplete="off"></label><label class="field">Contraseña<input class="in f" id="blPass" type="password" autocomplete="off"></label></details>' +
        '<p id="blErr" style="color:#FF8A80;font-size:14px;margin:0 0 8px"></p>' +
        '<div class="btns"><button class="btn f" data-act="bookLinksSave">Traer libros</button><button class="btn ghost f" data-act="confirmNo">Cancelar</button></div>');
    },
    bookLinksSave: function () {
      var v = function (id) { var e = document.getElementById(id); return e ? e.value.trim() : ''; };
      var url = v('blUrl'), links = (v('blLinks').match(/https?:\/\/[^\s"'<>]+/g) || []).slice(0, 2000), err = document.getElementById('blErr');
      if (!url && !links.length) { if (err) err.textContent = 'Pega un enlace o varios enlaces a archivos.'; return; }
      var name = v('blName') || (url ? (url.replace(/^https?:\/\//, '').split('/')[0]) : 'Mis enlaces');
      var list = { type: 'books', name: name, url: url, links: links };
      if (v('blUser')) { list.user = v('blUser'); list.pass = v('blPass'); }
      MV.closeModal(true);
      MV.toast('Buscando libros en «' + name + '»…', 3000);
      MV.addList(list).then(function () {
        var n = (S.books || []).filter(function (b) { return b.list === list.id; }).length;
        MV.toast(n ? n + (n === 1 ? ' libro agregado' : ' libros agregados') + (MV.acct.isAdmin() ? ' · sincronizado con tus usuarios' : '') : (list.error || 'No encontré libros en ese enlace'), 5000);
        if (view.name === 'books') MV.rerender(); else MV.go('books');
      }).catch(function (e) { MV.toast(e.message || 'No se pudo leer el enlace', 5000); MV.rerender(); });
    },
    bookWebAdd: function () {
      MV.modal('<h2>Agregar tus libros</h2><div class="btns" style="flex-direction:column;align-items:stretch">' +
        '<button class="btn f" data-act="listTab" data-arg="fb" data-autofocus>Mi página hecha con Firebase</button>' +
        '<button class="btn ghost f" data-act="listTab" data-arg="web">Otra página web (con enlaces a los EPUB)</button>' +
        '<button class="btn ghost f" data-act="confirmNo">Cancelar</button></div>');
    },
    // Agregar uno o varios libros del equipo a tu biblioteca de Lectura
    bookFile: function () {
      if (!A || !A.pickFiles) return MV.toast('Disponible en la app instalada');
      MV.closeModal(true);
      var pctEl = null;
      MV.call('pickFiles', MV.device.desktop ? ['books'] : [], function (p) {
        if (!pctEl) { MV.modal('<h2>Agregando libros…</h2><div class="spinner" style="margin:20px auto"></div><p class="muted" id="pgPct">0%</p>'); pctEl = document.getElementById('pgPct'); }
        if (pctEl) pctEl.textContent = p + '%';
      }).then(function (items) {
        if (pctEl) MV.closeModal(true);
        var ok = (items || []).filter(function (x) { return /^(pdf|epub|cbz|cbr|cb7|zip|rar|7z)$/i.test(x.ext || ''); });
        if (!ok.length) return MV.toast('Elige archivos PDF, EPUB, CBZ, CBR o CB7', 4500);
        var mine = myBooks(), added = 0, last = null;
        ok.forEach(function (f) {
          var b = { key: 'file:' + f.path, name: String(f.name).replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim(), path: f.path, type: 'book', fmt: String(f.ext).toLowerCase(), kind: /^(cb|zip|rar|7z)/i.test(f.ext) ? 'comic' : 'libro', group: 'De tu equipo', at: Date.now() };
          if (!mine.some(function (x) { return x.key === b.key; })) { mine.unshift(b); added++; }
          last = b;
        });
        MV.save('myBooks', mine.slice(0, 2000));
        // Portada y sinopsis de cada libro nuevo apenas se agrega (del propio archivo o de internet)
        if (MV.bookShelf) mine.slice(0, added).forEach(function (b) { MV.bookShelf.want(b); });
        var skip = ok.length - added, bad = (items || []).length - ok.length;
        if (ok.length === 1 && !bad) { MV.rerender(); return MV.openBook(last); }
        MV.toast((added === 1 ? '1 libro agregado' : added + ' libros agregados') + (skip ? ' · ' + skip + ' ya estaban' : '') + (bad ? ' · ' + bad + ' no son libros' : ''), 5000);
        BOOKF = 'all'; BOOKG = ''; BOOKQ = '';
        if (view.name === 'books') MV.rerender(); else MV.go('books');
      }).catch(function (e) {
        if (pctEl) MV.closeModal(true);
        if (e.message !== 'cancel') MV.toast(e.message === 'nopicker' ? 'Este equipo no tiene selector de archivos' : String(e.message).replace('el juego', 'el libro'), 5000);
      });
    },
    bookForget: function (key) {
      MV.save('myBooks', myBooks().filter(function (x) { return x.key !== key; }));
      MV.closeModal(true); MV.toast('Quitado de tu biblioteca (el archivo sigue en tu equipo)'); MV.rerender();
    },
    pickGames: function () {
      if (!A || !A.pickFiles) return MV.toast('Disponible en la app instalada');
      MV.closeModal(true);
      var pctEl = null;
      MV.call('pickFiles', [], function (p) {
        if (!pctEl) { MV.modal('<h2>Copiando juegos…</h2><div class="spinner" style="margin:20px auto"></div><p class="muted" id="pgPct">0%</p>'); pctEl = document.getElementById('pgPct'); }
        if (pctEl) pctEl.textContent = p + '%';
      }).then(function (items) {
        if (pctEl) MV.closeModal(true);
        var games = (items || []).map(function (g) { g.pick = 1; return g; }).filter(isGame);
        if (!games.length) return MV.toast((items || []).length ? 'Ese archivo no es un juego compatible (usa ROMs .nes, .sfc, .gba, .iso, .zip, .7z, .rar…)' : 'No elegiste ningún juego', 5000);
        var list = MV.load('roms', []) || [];
        games.forEach(function (g) { if (!list.some(function (r) { return r.path === g.path; })) list.push(g); });
        MV.save('roms', list);
        MV.toast(games.length === 1 ? 'Juego agregado: ' + ((MV.romTitle && MV.romTitle(games[0])) || String(games[0].name).replace(/\.[^.]+$/, '')) : games.length + ' juegos agregados', 4500);
        MV.rerender(); if (MV.console && MV.console.refresh) MV.console.refresh();
      }).catch(function (e) {
        if (pctEl) MV.closeModal(true);
        if (e.message !== 'cancel') MV.toast(e.message === 'nopicker' ? 'Este equipo no tiene selector de archivos: usa “Explorar carpetas”.' : e.message, 5000);
      });
    },
    // Elegir en qué unidad buscar: memoria, USB, disco o una carpeta
    scanChooser: function () {
      if (!A) return;
      var PC = !!MV.device.desktop, PHONE = !MV.device.tv && !PC;
      var roots = JSON.parse(A.storageRoots()).filter(function (r) { return !/Descargas de MiVibra/.test(r.name); });
      // En el celular, las carpetas donde suelen quedar los juegos descargados
      if (PHONE && roots.some(function (r) { return r.path === '/storage/emulated/0'; })) {
        [['Documentos', '/storage/emulated/0/Documents'], ['Descargas del celular', '/storage/emulated/0/Download']].forEach(function (x) {
          if (!roots.some(function (r) { return r.path === x[1]; })) roots.unshift({ name: x[0], path: x[1], removable: false, readable: true });
        });
      }
      var anyLocked = roots.some(function (r) { return !r.readable; });
      var rp = roots.map(function (r) { return r.path; }), picked = P.romRoots.filter(function (p) { return rp.indexOf(p) < 0 && p !== A.downloadsDir(); });
      MV._scanRoots = roots.map(function (r) { return r.path; }).concat(picked);
      var noAccess = A.hasStorageAccess && !A.hasStorageAccess();
      MV.modal('<h2>¿Dónde están tus juegos?</h2><p class="muted">' + (PC ? 'Elige los archivos, una carpeta o un disco del computador.' : PHONE ? 'Elige los juegos que tienes en el celular o la carpeta donde están.' : 'Elige la memoria o la USB donde están. Si conectaste la USB después de abrir esto, toca “Actualizar”.') + '</p>' +
        '<div class="btns" style="flex-direction:column;align-items:stretch">' +
        (PC || PHONE ? '<button class="btn f" data-act="pickGames">📄 Elegir juegos (archivos)…</button>' +
          '<button class="btn ghost f" data-act="scanPick">📁 Elegir una carpeta…</button>' : '') +
        (PHONE && noAccess ? '<button class="btn ghost f" data-act="storageAccess">🔓 Permitir ver todos mis archivos</button><p class="muted" style="margin:0 4px 6px;font-size:13px">Android no deja que las apps vean los .zip y ROMs de tus carpetas sin este permiso. Con “Elegir juegos” no hace falta.</p>' : '') +
        roots.map(function (r, i) {
          var usb = r.removable || /usb|disco|sd/i.test(r.name);
          return '<button class="btn ' + (i || PC || PHONE ? 'ghost ' : '') + 'f" data-act="scanIn" data-arg="' + i + '"' + (r.readable ? '' : ' disabled') + '>' + (usb ? '💾 ' : '📱 ') + esc(r.name) + (r.readable ? '' : ' (sin permiso)') + '</button>';
        }).join('') +
        '<button class="btn ghost f" data-act="scanIn" data-arg="all">🔎 Buscar en todo</button>' +
        '<button class="btn ghost f" data-act="scanBrowse" data-arg="/">📂 Elegir otra carpeta…</button>' +
        (!PHONE && !PC && (anyLocked || noAccess) ? '<button class="btn ghost f" data-act="storageAccess">🔓 Dar permiso para leer USB y discos</button>' : '') +
        '<button class="btn ghost f" data-act="scanChooser">🔄 Actualizar</button>' +
        '</div>' + (roots.length <= 1 && !PC && !PHONE ? '<p class="muted" style="margin-top:10px">No veo ninguna USB ni disco. Revisa que esté bien conectada, toca “Dar permiso” si aparece, o usa “Elegir otra carpeta”.</p>' : ''));
    },
    // Explorador propio (no depende del selector de Android, que muchas TV no traen)
    scanBrowse: function (path) {
      path = path || '/';
      if (MV.device.desktop && path === '/') {
        // En el PC la raíz son las unidades (C:, D:, USB…) y las carpetas personales
        var rs = JSON.parse(A.storageRoots());
        MV._browse = { path: '/', dirs: rs.map(function (r) { return r.path; }), up: null };
        MV.closeModal(true);
        MV.modal('<h2>📂 Este equipo</h2><div class="btns" style="flex-direction:column;align-items:stretch;max-height:52vh;overflow:auto">' +
          rs.map(function (r, i) { return '<button class="btn ghost f" data-act="scanBrowseIdx" data-arg="' + i + '">' + (r.removable ? '💾 ' : '📁 ') + esc(r.name) + '</button>'; }).join('') + '</div>');
        return;
      }
      MV.call('listDir', [path]).then(function (items) {
        var dirs = (items || []).filter(function (f) { return f.dir; });
        var games = (items || []).filter(function (f) { return !f.dir && D.ROM_EXTS.indexOf(String(f.name).split('.').pop().toLowerCase()) >= 0; }).length;
        var up = path === '/' ? null : MV.device.desktop ? (/^[A-Za-z]:\\?$/.test(path) ? '/' : path.replace(/[\\\/][^\\\/]+[\\\/]?$/, '') || '/') : path.replace(/\/[^\/]+\/?$/, '') || '/';
        if (MV.device.desktop && /^[A-Za-z]:$/.test(up)) up += '\\';
        MV._browse = { path: path, dirs: dirs.map(function (d) { return d.path; }), up: up };
        MV.closeModal(true);
        MV.modal('<h2>📂 ' + esc(path) + '</h2><p class="muted">' + dirs.length + ' carpetas' + (games ? ' · ' + games + ' archivos de juegos aquí' : '') + '</p>' +
          '<div class="btns" style="flex-direction:column;align-items:stretch;max-height:52vh;overflow:auto">' +
          '<button class="btn f" data-act="scanHere">🔎 Buscar juegos en esta carpeta</button>' +
          (up ? '<button class="btn ghost f" data-act="scanBrowseIdx" data-arg="up">⬆ Subir</button>' : '') +
          (path === '/' && !MV.device.desktop ? ['/storage', '/mnt', '/sdcard'].map(function (q) { return '<button class="btn ghost f" data-act="scanBrowse" data-arg="' + q + '">📁 ' + q + '</button>'; }).join('') : '') +
          dirs.slice(0, 200).map(function (d, i) { return '<button class="btn ghost f" data-act="scanBrowseIdx" data-arg="' + i + '">📁 ' + esc(d.name) + '</button>'; }).join('') +
          '</div>');
      }).catch(function () {
        MV.toast('No se puede abrir ' + path + (A.hasStorageAccess && !A.hasStorageAccess() ? '. Toca “Dar permiso para leer USB y discos”.' : ''), 4500);
      });
    },
    scanBrowseIdx: function (i) { var b = MV._browse || {}; ACT.scanBrowse(i === 'up' ? b.up : b.dirs[+i]); },
    scanHere: function () {
      var p = (MV._browse || {}).path; if (!p) return;
      if (P.romRoots.indexOf(p) < 0) { P.romRoots.push(p); MV.savePrefs(); }
      MV._scanRoots = [p]; ACT.scanIn('0');
    },
    scanIn: function (arg) {
      var all = MV._scanRoots || [];
      var roots = arg === 'all' ? all.filter(function (p, i) { return true; }) : [all[+arg]].filter(Boolean);
      var dl = A.downloadsDir(); if (arg === 'all' && roots.indexOf(dl) < 0) roots.push(dl);
      MV.closeModal(true);
      MV.modal('<h2>Buscando juegos…</h2><div class="spinner" style="margin:20px auto"></div><p class="muted">Revisando ' + (roots.length === 1 ? esc(decodeURIComponent(String(roots[0]).split('/tree/').pop())) : roots.length + ' ubicaciones') + '.</p>');
      MV.call('scanRoms', [JSON.stringify(roots), JSON.stringify(D.ROM_EXTS)]).then(function (found) {
        found = found.filter(isGame);
        // Se suman a la biblioteca; lo de otras unidades se conserva
        var inScanned = function (p) { return roots.some(function (r) { return String(p).indexOf(r) === 0; }); };
        var list = (MV.load('roms', []) || []).filter(function (r) { return !inScanned(r.path); });
        found.forEach(function (f) { if (!list.some(function (r) { return r.path === f.path; })) list.push(f); });
        MV.save('roms', list); MV.closeModal(true);
        MV.toast(found.length + (found.length === 1 ? ' juego encontrado' : ' juegos encontrados')); MV.rerender();
      }).catch(function (e) { MV.closeModal(true); MV.toast(e.message); });
    },
    scanPick: function () {
      MV.call('pickFolder', []).then(function (uri) {
        if (P.romRoots.indexOf(uri) < 0) { P.romRoots.push(uri); MV.savePrefs(); }
        MV._scanRoots = (MV._scanRoots || []).concat([uri]);
        ACT.scanIn(String(MV._scanRoots.length - 1));
      }).catch(function (e) { if (e.message !== 'cancel') MV.toast(e.message === 'nopicker' ? 'Esta TV no trae el selector de carpetas de Android. Usa “Dar permiso para leer USB y discos”.' : e.message, 5000); });
    },
    scanRoms: function () {
      if (!A) return;
      var roots = P.romRoots.slice();
      if (!roots.length) roots = JSON.parse(A.storageRoots()).filter(function (r) { return r.readable; }).map(function (r) { return r.path; });
      var dl = A.downloadsDir(); if (roots.indexOf(dl) < 0) roots.push(dl);
      MV.closeModal(true);
      MV.modal('<h2>Buscando juegos…</h2><div class="spinner" style="margin:20px auto"></div><p class="muted">Revisando ' + roots.length + ' ubicaciones (memoria, USB y discos).</p>');
      MV.call('scanRoms', [JSON.stringify(roots), JSON.stringify(D.ROM_EXTS)]).then(function (list) {
        list = list.filter(isGame); MV.save('roms', list); MV.closeModal(true); MV.toast(list.length + ' juegos encontrados'); MV.rerender();
      }).catch(function (e) { MV.closeModal(true); MV.toast(e.message); });
    },
    romDownload: function () {
      MV.modal('<h2>Descargar desde enlace</h2><p>Pega el enlace directo de un juego que te pertenezca o que sea libre (homebrew, juegos de dominio público, tus propias copias de seguridad). Se guarda en “Descargas de MiVibra” y aparece en tu biblioteca.</p>' +
        '<label class="field">Enlace<input class="in f" id="dlUrl" placeholder="https://…/juego.zip" inputmode="url" autocomplete="off" data-autofocus></label><label class="field">Nombre del archivo (opcional)<input class="in f" id="dlName" autocomplete="off"></label>' +
        '<div class="line"><div class="t"><b>Descomprimir si es .zip</b><span>Desactívalo para juegos de arcade (van en .zip)</span></div><button class="toggle on f" id="dlUnzip" data-act="dlToggle"></button></div>' +
        '<div class="btns"><button class="btn f" data-act="dlStart">' + IC.download + 'Descargar</button></div>');
    },
    dlToggle: function (_, el) { el.classList.toggle('on'); },
    dlStart: function () {
      var url = document.getElementById('dlUrl').value.trim(), name = document.getElementById('dlName').value.trim(), unzip = document.getElementById('dlUnzip').classList.contains('on');
      if (!/^https?:\/\//i.test(url)) { MV.toast('El enlace debe empezar con http:// o https://'); return; }
      downloadGame(url, name, unzip);
    },
    getFreedoom: function () { downloadGame(D.FREEDOOM.url, D.FREEDOOM.file, true); },
    importBios: function () {
      if (!A) return;
      var roots = P.romRoots.slice(); if (!roots.length) roots = JSON.parse(A.storageRoots()).filter(function (r) { return r.readable; }).map(function (r) { return r.path; });
      MV.call('importBios', [JSON.stringify(roots)]).then(function (arr) { MV.toast(arr.length ? 'BIOS importadas: ' + arr.join(', ') : 'No se encontraron archivos BIOS conocidos', 4500); });
    },
    remoteQR: function () { MV.modal('<h2>Celular como mando</h2><p>Mismo Wi-Fi, escanea el código y elige “Mando de juego”. Cada celular es un jugador; el joystick sirve para N64, PlayStation y los ports.</p><div id="qrBox2" style="display:flex;gap:20px;align-items:center;flex-wrap:wrap"></div>', { onOpen: function () { showQR(document.getElementById('qrBox2')); } }); }
  };
  // ---------- Enviar ROMs desde el celular ----------
  var phoneRoms = 0;
  ACT.romsFromPhone = function () {
    phoneRoms = 0;
    MV.modal('<h2>Enviar juegos desde el celular</h2><p>Con el celular en el mismo Wi-Fi, escanea el código, elige tus ROMs (o BIOS) y toca “Enviar a la TV”. Aparecen solas en Juegos.</p><div id="qrRoms" style="display:flex;gap:20px;align-items:center;flex-wrap:wrap"></div><p class="muted" id="romsCount" style="margin-top:12px">Esperando archivos…</p>', {
      onOpen: function () {
        var box = document.getElementById('qrRoms'); if (!box) return;
        if (!A) { box.innerHTML = '<p class="muted">Disponible en la app instalada.</p>'; return; }
        var r = JSON.parse(A.remoteStart());
        if (!r.ok || !r.url) { box.innerHTML = '<p>Conecta la TV a una red Wi-Fi para recibir archivos del celular.</p>'; return; }
        var url = r.url + 'roms', qr = window.qrcode(0, 'M'); qr.addData(MV.remoteLink(r, 'roms')); qr.make();
        box.innerHTML = '<div class="qr">' + qr.createSvgTag({ cellSize: 6, margin: 24, scalable: true }) + '</div><div><p style="margin:0 0 6px">O abre en el navegador del celular:</p><h2 style="font:800 26px var(--brand);margin:0 0 10px">' + esc(url.replace(/^http:\/\//, '')) + '</h2>' + keyLine(r) + '</div>';
      }
    });
  };
  MV.onRomReceived = function (r) {
    if (r.bios) { MV.toast('BIOS recibida: ' + r.name); return; }
    var list = MV.load('roms', []) || [];
    if (!list.some(function (x) { return x.path === r.path; })) list.push({ name: r.name, path: r.path, ext: r.ext, size: r.size });
    MV.save('roms', list);
    if (r.sys && r.sys !== 'bios') { P.romSystem[r.path] = r.sys; MV.savePrefs(); }
    phoneRoms++;
    var c = document.getElementById('romsCount'); if (c) c.textContent = phoneRoms + (phoneRoms === 1 ? ' juego recibido' : ' juegos recibidos') + ' · el último: ' + r.name;
    else MV.toast('Llegó ' + r.name);
    if (view.name === 'games' && !MV.modalOpen()) MV.rerender();
  };
  ACT.consoleOpen = function () { MV.save('gamesClassic', false); if (MV.console) MV.console.open(); };
  Object.assign(ACT, ACT_EXTRA);
  ACT.adultType = function (t) { ADT = t; ADG = ''; limits['adult-live'] = limits['adult-vod'] = 60; MV.rerender(); };
  ACT.adultGroup = function (g) { ADG = g || ''; limits['adult-live'] = limits['adult-vod'] = 60; MV.rerender(); };
  ACT.adultSort = function (v) { ADS = v || ''; MV.rerender(); };
  ACT.liveOk = function () { P.liveOk = !P.liveOk; MV.savePrefs(); if (!P.liveOk && MV.liveCheckStop) MV.liveCheckStop(); MV.rerender(); };
  ACT.adultClear = function () { ADQ = ''; SECQ.adult = ''; ADT = 'all'; ADG = ''; ADS = ''; MV.rerender(); };
  Object.assign(ACT, UL_ACTS, HW_ACT);
  MV.ACT = ACT;
  // Búsqueda por voz con el botón del control: en Juegos busca juegos, en lo demás busca películas, series y canales
  MV.voiceSearch = function (q) {
    if (MV.console && MV.console.isOpen() && MV.console.search) { MV.console.search(q); return; }
    ACT.voiceGo(q);
  };   // el frontend de juegos (console.js) usa las mismas acciones
  var pendingName = null;
  function keepName() { var i = document.getElementById('profName'); if (i) pendingName = i.value; }
  VIEWS.profileEdit.after = function () {
    var i = document.getElementById('profName'); if (i && pendingName != null) i.value = pendingName;
    if (editTab === 'crear') setTimeout(avThumbs, 50);   // profesiones con tu color de cabello y lentes
  };

  function downloadGame(url, name, unzip) {
    MV.closeModal(true);
    MV.modal('<h2>Descargando…</h2><div class="bar"><i id="dlBar"></i></div><p class="muted" id="dlPct">Conectando…</p>');
    MV.call('downloadFile', [url, name || ''], function (pct) {
      var b = document.getElementById('dlBar'), t = document.getElementById('dlPct');
      if (b && pct >= 0) b.style.width = pct + '%'; if (t) t.textContent = pct >= 0 ? pct + '%' : 'Descargando…';
    }).then(function (f) {
      if (unzip && /\.zip$/i.test(f.name)) return MV.call('unzip', [f.path]).then(function () { return f; });
      return f;
    }).then(function (f) { MV.closeModal(true); MV.toast('Descargado: ' + f.name); ACT.scanRoms(); })
      .catch(function (e) { MV.closeModal(true); MV.toast(e.message, 4500); });
  }

  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act]'); if (!el || el.disabled) return;
    var fn = ACT[el.dataset.act]; if (!fn) return; MV._lastAct = el.dataset.act;
    e.preventDefault(); fn(el.dataset.arg, el);
  });

  // ---------- Descubrir (TMDB) ----------
  var DISC = { rows: {}, loading: false, ts: 0, onlyHave: false, idx: null, idxSize: -1 };
  var DISC_ROWS = [
    ['trend', 'Tendencias de la semana', '/trending/all/week', ''],
    ['daym', 'Top 10 películas de hoy', '/trending/movie/day', ''],
    ['dayt', 'Top 10 series de hoy', '/trending/tv/day', ''],
    ['now', 'Estrenos en cines', '/movie/now_playing', '&region=CO'],
    ['popm', 'Películas populares', '/movie/popular', '&region=CO'],
    ['popt', 'Series populares', '/tv/popular', ''],
    ['topm', 'Películas mejor valoradas', '/movie/top_rated', ''],
    ['topt', 'Series mejor valoradas', '/tv/top_rated', ''],
    ['anime', 'Anime popular', '/discover/tv', '&with_genres=16&with_original_language=ja&sort_by=popularity.desc'],
    ['kd', 'K-Drama popular', '/discover/tv', '&with_original_language=ko&with_genres=18&sort_by=popularity.desc'],
    ['doc', 'Documentales', '/discover/movie', '&with_genres=99&sort_by=popularity.desc'],
    ['kids', 'Para niños', '/discover/movie', '&with_genres=16,10751&sort_by=popularity.desc&certification_country=US&certification.lte=PG']
  ];
  /** Índice de títulos de tus listas para saber qué ya tienes. */
  function titleKey(n) { return MV.norm(MV.cleanTitle(String(n || '')).replace(/[(\[]?\b(19|20)\d{2}\b[)\]]?/g, ' ')); }
  function haveIndex() {
    var vod = S.items.filter(function (i) { return i.type === 'movie' || i.type === 'series'; });
    if (DISC.idx && DISC.idxSize === vod.length) return DISC.idx;
    var idx = {};
    vod.forEach(function (i) {
      var k = titleKey(i.name); if (!k) return;
      (idx[k] = idx[k] || []).push(i);
    });
    DISC.idx = idx; DISC.idxSize = vod.length;
    return idx;
  }
  /** ¿Tienes ESTE título? Mismo nombre, mismo tipo y año compatible (no confunde un remake con la original). */
  function itemYearOf(i) { return String(i.year || ((i.name || '').match(/\b(19|20)\d{2}\b/) || [''])[0] || ''); }
  function matchHave(t) {
    var idx = haveIndex(), want = t.mtype === 'tv' ? 'series' : 'movie', exact = null, unsure = null;
    [t.name, t.original].forEach(function (n) {
      if (exact || !n) return;
      (idx[titleKey(n)] || []).forEach(function (i) {
        if (i.type !== want || exact) return;
        var iy = itemYearOf(i);
        if (t.year && iy) { if (Math.abs(+iy - +t.year) <= 1) exact = i; return; }   // año distinto = otra película
        if (!unsure) unsure = i;                                                       // sin año: se verifica al abrir
      });
    });
    t.haveUnsure = !exact && !!unsure;
    return exact ? exact.key : unsure ? unsure.key : '';
  }

  function toItem(r, forced) {
    var mtype = forced || r.media_type || (r.title ? 'movie' : 'tv');
    if (mtype !== 'movie' && mtype !== 'tv') return null;
    var it = {
      key: 'tmdb:' + mtype + ':' + r.id, type: 'tmdb', mtype: mtype, id: r.id,
      name: r.title || r.name || '', original: r.original_title || r.original_name || '',
      year: (r.release_date || r.first_air_date || '').slice(0, 4),
      poster: r.poster_path ? MV.TMDB_IMG + 'w342' + r.poster_path : '',
      backdrop: r.backdrop_path ? MV.TMDB_IMG + 'w1280' + r.backdrop_path : '',
      overview: r.overview || '', rating: r.vote_average ? r.vote_average.toFixed(1) : ''
    };
    it.group = (mtype === 'tv' ? 'Serie' : 'Película') + (it.rating ? ' · ★ ' + it.rating : '');
    it.have = matchHave(it);
    return it;
  }
  function loadDiscover(force) {
    if (!P.tmdbKey || DISC.loading) return;
    if (!force && DISC.ts > Date.now() - 3 * 3600e3) return;
    DISC.loading = true;
    Promise.all(DISC_ROWS.map(function (r) {
      var forced = r[2].indexOf('/tv') >= 0 ? 'tv' : r[2].indexOf('/movie') >= 0 ? 'movie' : '';
      return MV.tmdb(r[2], r[3]).then(function (j) {
        DISC.rows[r[0]] = (j.results || []).map(function (x) { return toItem(x, forced); }).filter(function (x) { return x && x.name && x.poster; });
      }).catch(function (e) { DISC.error = e.message; });
    })).then(function () {
      DISC.loading = false; DISC.ts = Date.now();
      if (view.name === 'discover' || view.name === 'home') MV.rerenderQuiet();
    });
  }
  MV.on('catalog', function () {
    // Al cambiar tus listas, recalcula qué títulos ya tienes
    Object.keys(DISC.rows).forEach(function (k) { DISC.rows[k].forEach(function (t) { t.have = matchHave(t); }); });
  });
  // ---------- Descubrir › Explorar: cuadrícula de todo tu catálogo con filtros por tipo, género y año ----------
  var EXP = { mode: MV.load('discMode', 'explore'), type: 'all', genre: '', year: '', sort: 'new' };
  var EXP_TYPES = [['all', 'Todo'], ['movie', 'Películas'], ['series', 'Series'], ['anime', 'Anime'], ['kd', 'Doramas'], ['novela', 'Novelas'], ['doc', 'Documentales']];
  var EXP_YEARS = [['', 'Cualquier año'], ['y0', 'Este año'], ['y1', 'Año pasado'], ['2020', '2020s'], ['2010', '2010s'], ['2000', '2000s'], ['1990', '1990s'], ['old', 'Antes de 1990']];
  var EXP_SORT = [['new', 'Recién agregadas'], ['year', 'Más nuevas'], ['az', 'A-Z']];
  function expBase() {
    var t = EXP.type, all = MV.visible(S.items || []).filter(function (i) { return i.type === 'movie' || i.type === 'series'; });
    return all.filter(function (i) {
      return t === 'all' || (t === 'movie' && i.type === 'movie' && !i.anime && !i.novela) || (t === 'series' && i.type === 'series' && !i.anime && !i.kdrama && !i.novela) ||
        (t === 'anime' && i.anime) || (t === 'kd' && i.kdrama) || (t === 'novela' && i.novela) || (t === 'doc' && i.doc);
    });
  }
  function expView(head) {
    var base = expBase(), y = new Date().getFullYear();
    var gens = MV.genresOf(base).slice(0, 16);
    var items = base.filter(function (i) {
      if (EXP.genre && (i.genres || []).indexOf(EXP.genre) < 0) return false;
      if (!EXP.year) return true;
      var iy = +itemYear(i) || 0; if (!iy) return false;
      return EXP.year === 'y0' ? iy === y : EXP.year === 'y1' ? iy === y - 1 : EXP.year === 'old' ? iy < 1990 : iy >= +EXP.year && iy < +EXP.year + 10;
    });
    if (EXP.sort === 'year') items = items.slice().sort(function (a, b) { return (+itemYear(b) || 0) - (+itemYear(a) || 0); });
    else if (EXP.sort === 'az') items = items.slice().sort(function (a, b) { return String(a.name).localeCompare(String(b.name), 'es'); });
    else items = items.slice().sort(function (a, b) { return (b.added || 0) - (a.added || 0); });
    var ch = function (list, cur, act) { return '<div class="chips">' + list.map(function (c) { return '<button class="chip f' + (cur === c[0] ? ' on' : '') + '" data-act="' + act + '" data-arg="' + esc(c[0]) + '">' + esc(c[1]) + (c[2] != null ? ' <small>' + c[2] + '</small>' : '') + '</button>'; }).join('') + '</div>'; };
    return head +
      '<div class="expf">' + ch(EXP_TYPES, EXP.type, 'expType') +
      ch([['', 'Todos los géneros']].concat(gens.map(function (g) { return [g.id, g.name, g.count]; })), EXP.genre, 'expGenre') +
      ch(EXP_YEARS, EXP.year, 'expYear') + ch(EXP_SORT, EXP.sort, 'expSort') + '</div>' +
      '<p class="muted" style="margin:6px 0 12px">' + items.length.toLocaleString('es') + ' títulos</p>' +
      (items.length ? grid(items, 'poster', 'explore') : '<div class="empty glass"><p class="muted">No hay títulos con esos filtros.</p></div>');
  }
  VIEWS.discover = function () {
    var tabs = '<div class="chips" style="margin:-4px 0 14px">' + [['explore', 'Explorar tu catálogo'], ['trend', 'Tendencias']].map(function (t) { return '<button class="chip f' + (EXP.mode === t[0] ? ' on' : '') + '" data-act="discMode" data-arg="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div>';
    if (EXP.mode === 'explore') {
      if (!S.lists.some(MV.listOn)) return top('Descubrir') + tabs + emptyLists();
      return expView(top('Descubrir') + tabs);
    }
    var head = top('Descubrir', '<button class="pill f" data-act="discOnly">' + (DISC.onlyHave ? '✓ ' : '') + 'Solo lo que tengo</button>') + tabs;
    if (!P.tmdbKey) {
      return head + '<div class="empty glass"><h2>Falta la clave de TMDB</h2><p class="muted">' +
        (MV.acct.canEdit() ? 'Pon tu clave gratuita de themoviedb.org en Ajustes › Sinopsis y carátulas para ver tendencias, estrenos y lo más popular.' : 'El administrador aún no ha configurado esta sección.') + '</p>' +
        (MV.acct.canEdit() ? '<div class="btns" style="justify-content:center"><button class="btn f" data-act="go" data-arg="settings" data-autofocus>Ir a Ajustes</button></div>' : '') + '</div>';
    }
    loadDiscover(false);
    var any = Object.keys(DISC.rows).length;
    if (!any) return head + (DISC.error ? '<div class="panel glass"><p>No se pudo conectar con TMDB: ' + esc(DISC.error) + '</p><div class="btns"><button class="btn f" data-act="discReload">Reintentar</button></div></div>' : '<div class="panel glass" style="display:flex;gap:14px;align-items:center"><div class="spinner"></div><b>Buscando lo más popular…</b></div>');
    var kids = MV.isKids(), html = head + '<p class="muted" style="margin:-6px 0 14px">Lo más visto según TMDB. Las marcadas <b style="color:var(--accent-text)">EN TUS LISTAS</b> se pueden ver ya.</p>';
    DISC_ROWS.forEach(function (r) {
      if (kids && r[0] !== 'kids' && r[0] !== 'anime') return;
      var items = DISC.rows[r[0]] || [];
      if (DISC.onlyHave) items = items.filter(function (t) { return t.have; });
      var n = items.filter(function (t) { return t.have; }).length;
      html += row(r[1], items, 'poster', n ? n + ' en tus listas' : '');
    });
    if (DISC.onlyHave && !html.match(/class="row"/)) html += '<div class="empty glass"><p class="muted">Ninguno de los títulos populares está en tus listas todavía.</p></div>';
    return html + '<p class="muted" style="font-size:12px;margin-top:18px">Datos de TMDB. Este producto usa la API de TMDB pero no está respaldado ni certificado por TMDB.</p>';
  };
  function tmdbInfo(t) {
    MV.modal('<div style="display:flex;gap:16px;align-items:flex-start;flex-wrap:wrap">' +
      (t.poster ? '<img src="' + esc(t.poster) + '" alt="" style="width:130px;border-radius:14px;flex:0 0 auto">' : '') +
      '<div style="flex:1;min-width:200px"><h2 style="margin:0 0 4px">' + esc(t.name) + '</h2><p class="muted" style="margin:0 0 10px">' + esc([t.year, t.mtype === 'tv' ? 'Serie' : 'Película', t.rating ? '★ ' + t.rating : ''].filter(Boolean).join(' · ')) + '</p>' +
      '<p style="max-height:32vh;overflow:auto;font-size:14px;line-height:1.5">' + esc(t.overview || 'Sin sinopsis en español.') + '</p>' +
      '<p class="muted" style="font-size:13px">' + (t.other ? 'Esta versión no está en tus listas. Tienes otra con el mismo nombre' + (t.otherYear ? ' (' + esc(t.otherYear) + ')' : '') + '.' : 'No está en tus listas.') + '</p></div></div>' +
      (t.other ? '<div class="btns" style="margin-bottom:0"><button class="btn ghost f" data-key2="' + esc(t.other) + '" onclick="MV.closeModal(true);MV.go(\'detail\',this.dataset.key2);event.stopPropagation()">Ver la versión que tienes' + (t.otherYear ? ' (' + esc(t.otherYear) + ')' : '') + '</button></div>' : '') +
      '<div class="btns"><button class="btn f" data-act="tmdbTrailer" data-arg="' + esc(t.key) + '" data-autofocus>' + IC.play + 'Ver tráiler</button><button class="btn ghost f" data-act="tmdbSearch" data-arg="' + esc(t.key) + '">' + IC.search + 'Buscar parecidos</button><button class="btn ghost f" data-act="closeModal">Cerrar</button></div>');
  }

  // Botones de la notificación de música / lectura (Pausar, Siguiente, Detener)
  MV.bgMedia = function (cmd) {
    if (MV._readerMedia) { try { if (MV._readerMedia(cmd)) return; } catch (e) {} }
    if (!MV.audio) return;
    if (cmd === 'toggle') MV.audio.toggle(); else if (cmd === 'next') MV.audio.next(); else if (cmd === 'stop') MV.audio.stop();
  };
  // ---------- Reproductor de audio (radio y música) ----------
  var AU = MV.audio = (function () {
    // Dos reproductores: uno normal y otro que pasa por el ecualizador (Web Audio). Si una canción de internet no permite
    // el ecualizador (sin permiso CORS del servidor), esa canción vuelve al normal sin que se note.
    var plain = new Audio(), eqEl = null, el = plain, queue = [], idx = -1, cur = null, triedNative = false, shuffle = !!MV.load('auShuffle', false), played = {};
    var ctx = null, filters = [];
    function eqOn() { return !!(P.eq && P.eq.on); }
    function ensureEq() {
      if (ctx) return true;
      try {
        var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
        ctx = new AC(); eqEl = new Audio(); eqEl.crossOrigin = 'anonymous'; bind(eqEl);
        var node = ctx.createMediaElementSource(eqEl);
        EQ_BANDS.forEach(function (f, i) {
          var b = ctx.createBiquadFilter();
          b.type = i === 0 ? 'lowshelf' : i === EQ_BANDS.length - 1 ? 'highshelf' : 'peaking';
          b.frequency.value = f; b.Q.value = 1.1; node.connect(b); node = b; filters.push(b);
        });
        node.connect(ctx.destination);
        applyEq();
        return true;
      } catch (e) { ctx = null; return false; }
    }
    function applyEq() { var g = (P.eq && P.eq.on && P.eq.g) || []; filters.forEach(function (b, i) { b.gain.value = +g[i] || 0; }); }
    function useEl(a) { if (el !== a) { try { el.pause(); el.removeAttribute('src'); el.load(); } catch (e) {} el = a; } }
    function box() { return document.getElementById('mini'); }
    var repeat = MV.load('auRepeat', 'off'), rate = 1;
    // Con música sonando, Android deja la app viva en segundo plano (notificación con Pausar / Siguiente / Detener)
    var keepSig = '';
    function keepSync() {
      var A0 = window.Android; if (!A0 || !A0.mediaKeep) return;
      var on = !!cur, pl = on && !el.paused, t = on ? String(cur.title || cur.name || 'Música') : '', x = on ? String(cur.artist || cur.sub || cur.group || '') : '';
      var sig = on + '|' + pl + '|' + t + '|' + x; if (sig === keepSig) return; keepSig = sig;
      try { A0.mediaKeep(on, t, x, pl, 'music'); } catch (e) {}
    }
    function draw() {
      keepSync();
      if (MV.npDraw) MV.npDraw();
      if (MV.wgMusicPaint) MV.wgMusicPaint();
      var b = box(); if (!b) return;
      if (!cur) { b.hidden = true; b.innerHTML = ''; document.body.classList.remove('has-mini'); return; }
      b.hidden = false; document.body.classList.add('has-mini');
      // Al redibujar se conserva el botón elegido (antes el foco se perdía y con el control no se podía seguir)
      var fa = document.activeElement, keep = fa && b.contains(fa) ? fa.getAttribute('data-act') : '';
      setTimeout(function () { if (!keep) return; var n = b.querySelector('[data-act="' + keep + '"]') || b.querySelector('[data-act="auToggle"]'); if (n && document.activeElement !== n && (document.activeElement === document.body || !document.activeElement)) n.focus({ preventScroll: true }); }, 0);
      var playingNow = !el.paused, music = cur.kind !== 'radio';
      b.innerHTML = '<button class="mopen f" data-act="npOpen" aria-label="Abrir el reproductor: ' + esc(cur.title) + '"><span class="art">' + (cur.art ? '<img src="' + esc(cur.art) + '" alt="" onerror="this.remove()">' : '') + '<span>' + (cur.kind === 'radio' ? IC.radio : IC.music) + '</span></span>' +
        '<span class="t"><b>' + esc(cur.title) + '</b><span id="miniSub">' + esc(AU.status || cur.sub || '') + '</span></span></button>' +
        // Mini reproductor sencillo: anterior, reproducir/pausa, siguiente y cerrar; lo demás está en el reproductor completo
        (queue.length > 1 ? '<button class="mb prev f" data-act="auPrev" aria-label="Anterior">' + IC.prev + '</button>' : '') +
        '<button class="mb play f" data-act="auToggle" aria-label="' + (playingNow ? 'Pausa' : 'Reproducir') + '">' + (playingNow ? IC.pause : IC.play) + '</button>' +
        (queue.length > 1 ? '<button class="mb f" data-act="auNext" aria-label="Siguiente">' + IC.next + '</button>' : '') +
        '<button class="mb f" data-act="auStop" aria-label="Cerrar">' + IC.close + '</button>' +
        (music ? '<span class="mprog" aria-hidden="true"><i id="miniProg"></i></span>' : '');
    }
    function setStatus(t) { AU.status = t; var s = document.getElementById('miniSub'); if (s) s.textContent = t || (cur && cur.sub) || ''; var n = document.getElementById('npStat'); if (n) n.textContent = t || ''; }
    function start() {
      cur = queue[idx]; triedNative = false; clearTimeout(retryT); clearTimeout(stallT); if (!cur) return;
      plan = -2; played[idx] = 1;
      setStatus('Conectando…'); draw();
      // Con el ecualizador encendido se usa el reproductor que pasa por él (si esa canción lo permite)
      useEl(eqOn() && !cur._noEq && ensureEq() ? eqEl : plain);
      if (el === eqEl && ctx && ctx.state === 'suspended') ctx.resume().catch(function () {});
      // Canciones de la nube (Drive, MediaFire, MEGA…): primero se averigua la dirección que se puede reproducir
      // Canciones de MiVibra guardadas en tus listas: se abren con su enlace real o la descargada
      if (!cur.src && !cur._src && MV.trackSrc) { var rs = MV.trackSrc(cur); if (rs) cur.src = rs; }
      if (cur.src && !cur._src) { var me = cur; setStatus('Preparando…'); getSrc(me).then(function () { if (queue[idx] === me) start(); }, function (e) { if (queue[idx] === me) giveUp((e && e.message) || 'No se pudo abrir la canción'); }); return; }
      el.src = cur._src || cur.url;
      if (cur._at > 1) { var ra = cur._at, e0 = el; e0.addEventListener('loadedmetadata', function f() { e0.removeEventListener('loadedmetadata', f); try { e0.currentTime = ra; } catch (e) {} }); }
      cur._at = 0;
      var p = el.play(); if (p && p.catch) p.catch(function () {});
      watch();
      if (cur.kind === 'radio' && cur.uuid) MV.getText(RB() + '/url/' + cur.uuid).catch(function () {});
    }
    // ---- Que la música no se corte: enlace de la siguiente listo antes de tiempo, y si algo falla se reintenta en el mismo segundo
    var plan = -2, retryT = 0, stallT = 0, bad = 0;
    /** Enlace real de la canción (se pide una sola vez aunque lo necesiten dos a la vez) */
    function getSrc(t) { if (t._src || !t.src) return Promise.resolve(); return t._srcP || (t._srcP = t.src().then(function (u) { t._src = u; t._srcP = null; }, function (e) { t._srcP = null; throw e; })); }
    /** Vuelve a abrir la canción donde iba, con un enlace nuevo (los de MediaFire y MEGA vencen) */
    function again() { if (!cur) return; var t = el.currentTime || cur._at || 0; if (cur.src) cur._src = ''; cur._at = cur.kind === 'radio' ? 0 : t; start(); }
    function fails() {
      if (!cur) return;
      if (cur.kind === 'radio' ? cur._n >= 4 : cur._n >= 3) return giveUp('No se pudo reproducir');
      cur._n = (cur._n || 0) + 1; var me = cur, wait = [800, 3000, 7000, 12000][cur._n - 1] || 12000;
      setStatus(navigator.onLine === false ? 'Sin internet: sigo apenas vuelva…' : 'Se cortó. Reconectando…');
      clearTimeout(retryT);
      if (navigator.onLine === false) { me._n = 0; var on = function () { window.removeEventListener('online', on); if (cur === me) again(); }; window.addEventListener('online', on); return; }
      retryT = setTimeout(function () { if (cur === me) again(); }, wait);
    }
    /** Esta canción no abre: sigue la próxima; si van 5 seguidas se detiene (no recorre la lista entera sin sonar nada) */
    function giveUp(msg) {
      setStatus(msg); draw();
      if (!cur || cur.kind === 'radio') return;
      cur._n = 0; if (cur.src) cur._src = '';
      var n = nextIdx(), me = cur;
      if (n < 0) return;
      if (++bad >= 5) { bad = 0; setStatus('Varias canciones no abrieron. Revisa tu internet y toca ▶'); return; }
      clearTimeout(retryT); retryT = setTimeout(function () { if (cur === me) { idx = n; start(); } }, 1500);
    }
    /** Si se queda «Cargando…» sin avanzar 25 s, se vuelve a abrir */
    function watch() {
      clearTimeout(stallT); var t0 = el.currentTime, me = cur;
      stallT = setTimeout(function () { if (cur !== me) return; if (el.paused) return watch(); if (el.currentTime === t0 && !el.ended) return fails(); watch(); }, 25000);
    }
    function nextIdx() { if (plan === -2 || plan >= queue.length) plan = nextIdx0(); return plan; }
    function nextIdx0() {
      if (!shuffle || queue.length < 3) return idx < queue.length - 1 ? idx + 1 : -1;
      var left = []; for (var i = 0; i < queue.length; i++) if (!played[i]) left.push(i);
      return left.length ? left[Math.floor(Math.random() * left.length)] : -1;
    }
    function bind(a) {
      a.preload = 'none';
      a.addEventListener('playing', function () { if (a === el) { if (cur) cur._ok = 1; setStatus(''); draw(); } });
      a.addEventListener('pause', function () { if (a === el) draw(); });
      a.addEventListener('waiting', function () { if (a === el) setStatus('Cargando…'); });
      a.addEventListener('ended', function () {
        if (a !== el) return;
        if (repeat === 'one') { a.currentTime = 0; a.play().catch(function () {}); return; }
        var n = nextIdx();
        if (n < 0 && repeat === 'all' && queue.length) { played = {}; n = shuffle && queue.length > 2 ? Math.floor(Math.random() * queue.length) : 0; }
        if (n >= 0) { idx = n; start(); } else draw();
      });
      a.addEventListener('timeupdate', function () {
        if (a !== el) return; if (MV.npTick) MV.npTick();
        if (!cur || a.currentTime < 3) return;
        if (cur._n || bad) { cur._n = 0; bad = 0; }
        // Faltan 40 s: se deja listo el enlace de la siguiente (o se baja, si está en MEGA), y así no hay silencio entre canciones
        if (a.duration && isFinite(a.duration) && a.duration - a.currentTime < 40) { var n = nextIdx(), t = queue[n]; if (t && !t._pre) { t._pre = 1; if (!t.src && !t._src && MV.trackSrc) { var rs = MV.trackSrc(t); if (rs) t.src = rs; } getSrc(t).catch(function () {}); } }
      });
      a.addEventListener('loadedmetadata', function () { if (a === el) { a.playbackRate = rate; if (MV.npTick) MV.npTick(); } });
      a.addEventListener('error', function () {
        if (a !== el || !cur || !a.getAttribute('src')) return;
        // El servidor no deja pasar la canción por el ecualizador: se reproduce normal
        if (a === eqEl && !cur._noEq) { cur._noEq = true; var t = el.currentTime; useEl(plain); el.src = cur._src || cur.url; if (t) el.currentTime = t; var p = el.play(); if (p && p.catch) p.catch(function () {}); return; }
        // Emisoras HLS o formatos que el navegador no abre: se pasan al reproductor del equipo
        if (cur.kind === 'radio' && !triedNative && !cur._ok && A) {
          triedNative = true; var c = cur; AU.stop();
          launch({ queue: [{ id: 'radio:' + (c.uuid || c.url), url: c.url, title: c.title, subtitle: c.sub || 'Radio', alts: [] }], index: 0, live: true }, { item: { key: 'radio:' + c.url, name: c.title }, noRecord: true });
          return;
        }
        fails();
      });
    }
    bind(plain);
    return {
      status: '',
      play: function (list, i) { queue = list.slice(); played = {}; bad = 0; idx = i || 0; if (queue[idx]) queue[idx]._n = 0; start(); },
      /** Añadir a la cola: a continuación (next) o al final; si no suena nada, empieza a sonar */
      enqueue: function (t, next) { if (!cur || !queue.length) { queue = [t]; played = {}; idx = 0; start(); return; } if (next) { queue.splice(idx + 1, 0, t); if (!shuffle) plan = -2; } else queue.push(t); if (plan === -1) plan = -2; draw(); },
      toggle: function () { if (!cur) return; if (el.paused && (el.error || !el.getAttribute('src'))) { cur._n = 0; again(); draw(); return; } if (el.paused) { if (el === eqEl && ctx && ctx.state === 'suspended') ctx.resume().catch(function () {}); var pp = el.play(); if (pp && pp.catch) pp.catch(function () {}); } else { clearTimeout(retryT); el.pause(); } draw(); },
      next: function () { var n = nextIdx(); if (n >= 0) { idx = n; start(); } },
      prev: function () { if (el.currentTime > 5) el.currentTime = 0; else if (idx > 0) { idx--; start(); } },
      stop: function () { clearTimeout(retryT); clearTimeout(stallT); el.pause(); el.removeAttribute('src'); el.load(); cur = null; queue = []; draw(); },
      current: function () { return cur; },
      time: function () { return el.currentTime || 0; },
      shuffle: function (v) { if (v != null) { shuffle = !!v; plan = -2; MV.save('auShuffle', shuffle); draw(); } return shuffle; },
      // Cambios del ecualizador: se aplican al momento; si se enciende con algo sonando, se pasa al reproductor con ecualizador
      eqChanged: function () {
        applyEq();
        if (cur && eqOn() && el === plain && !cur._noEq && ensureEq()) { var t = el.currentTime, playing = !el.paused; useEl(eqEl); applyEq(); el.src = cur._src || cur.url; el.currentTime = t; if (playing) { if (ctx.state === 'suspended') ctx.resume().catch(function () {}); el.play().catch(function () {}); } }
        draw();
      },
      draw: draw,
      // Para el reproductor completo
      list: function () { return queue; }, index: function () { return idx; },
      jump: function (i) { if (queue[i]) { idx = i; start(); } },
      dur: function () { return isFinite(el.duration) ? el.duration : 0; },
      seek: function (t) { try { el.currentTime = Math.max(0, Math.min(t, (isFinite(el.duration) ? el.duration : t))); } catch (e) {} },
      playing: function () { return !el.paused; },
      repeat: function (v) { if (v != null) { repeat = v; MV.save('auRepeat', v); draw(); } return repeat; },
      rate: function (v) { if (v != null) { rate = v; el.playbackRate = v; draw(); } return rate; },
      eqActive: eqOn
    };
  })();

  // ---------- Reproductor de música a pantalla completa (estilo mpvRx): portada grande, barra, controles y botones de letra y ecualizador ----------
  var NPI = {
    down: '<path d="M6 9l6 6 6-6"/>', info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>',
    back10: '<path d="M11 6L5 12l6 6M19 6l-6 6 6 6"/>', fwd10: '<path d="M13 6l6 6-6 6M5 6l6 6-6 6"/>',
    repeat: '<path d="M17 2l3 3-3 3"/><path d="M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3"/><path d="M20 13v2a4 4 0 0 1-4 4H4"/>',
    queue: '<path d="M4 6h12M4 12h12M4 18h8"/><path d="M16 15v6l5-3z"/>', speed: '<path d="M12 14l4-4"/><path d="M3.5 18a9 9 0 1 1 17 0"/>',
    bars: '<path d="M6 20V10M12 20V4M18 20v-7"/>'
  };
  function npi(n) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + NPI[n] + '</svg>'; }
  function npFmt(t) { t = Math.max(0, Math.floor(t || 0)); var h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = t % 60; return (h ? h + ':' + (m < 10 ? '0' : '') : (m < 10 ? '0' : '')) + m + ':' + (s < 10 ? '0' : '') + s; }
  function npBadge(c) {
    if (c.kind === 'radio') return 'RADIO EN VIVO';
    var ext = (String(c.url || '').split('?')[0].match(/\.(flac|wav|alac|aiff?|ape|mp3|m4a|aac|ogg|opus|wma)$/i) || [])[1];
    ext = ext ? ext.toLowerCase() : '';
    return /flac|wav|alac|aif|ape/.test(ext) ? 'SIN PÉRDIDA · ' + ext.toUpperCase() : ext ? ext.toUpperCase() : 'MÚSICA';
  }
  function npHtml() {
    var c = AU.current(); if (!c) return '<p class="muted">No hay nada sonando.</p>';
    var q = AU.list(), i = AU.index(), radio = c.kind === 'radio', rep = AU.repeat(), playing = AU.playing();
    return '<div class="nphead"><button class="nprb f" data-act="npClose" aria-label="Cerrar el reproductor">' + npi('down') + '</button><span>Reproduciendo</span>' +
        '<button class="nprb f" data-act="npInfo" aria-label="Información">' + npi('info') + '</button></div>' +
      '<div class="npbadge">' + esc(npBadge(c)) + '</div>' +
      '<div class="npart" style="--h:' + MV.hue(c.title || '') + '">' + (c.art ? '<img src="' + esc(c.art) + '" alt="" onerror="this.remove()">' : '') + '<span>' + (radio ? IC.radio : IC.music) + '</span></div>' +
      '<div class="npinfo"><div class="t"><h2>' + esc(c.title) + '</h2><span>' + esc(c.sub || '') + '</span><small id="npStat">' + esc(AU.status || '') + '</small></div></div>' +
      '<div class="npmeta"><span>' + (q.length > 1 ? 'Canción ' + (i + 1) + '/' + q.length : radio ? 'En vivo' : 'Canción') + '</span>' +
        (radio ? '' : '<i></i><button class="npchip f" data-act="npSpeed" aria-label="Velocidad">' + npi('speed') + AU.rate().toFixed(2) + 'x</button>') +
        '<span class="sp"></span>' + (function () { var fv = !radio && MV.musicaFav && MV.musicaFav(AU.current()); return fv ? '<button class="nprb plain f" data-act="npFav" aria-label="' + (fv.on ? 'Quitar de favoritas' : 'Añadir a favoritas') + '" style="font-size:22px;color:' + (fv.on ? '#ff4d6d' : 'inherit') + '">' + (fv.on ? '♥' : '♡') + '</button>' : ''; })() + (!radio ? '<button class="nprb plain f" data-act="plAddCur" aria-label="Añadir a una lista">' + IC.plAdd + '</button>' : '') + '</div>' +
      (radio ? '<div class="nplive"><span class="live-dot"></span>Transmisión en vivo</div>' :
        '<div class="npbar"><input type="range" class="f" id="npSeek" min="0" max="1000" value="0" aria-label="Posición de la canción"><div class="npt"><span id="npCur">00:00</span><span id="npLeft">-00:00</span></div></div>') +
      '<div class="npctl">' +
        '<button class="nprb f" data-act="auPrev" aria-label="Anterior"' + (q.length > 1 ? '' : ' disabled') + '>' + IC.prev + '</button>' +
        (radio ? '' : '<button class="nprb f" data-act="npSkip" data-arg="-10" aria-label="Atrás 10 segundos">' + npi('back10') + '</button>') +
        '<button class="npplay f" data-act="auToggle" data-fid="np-play" data-autofocus aria-label="' + (playing ? 'Pausa' : 'Reproducir') + '">' + (playing ? IC.pause : IC.play) + '</button>' +
        (radio ? '' : '<button class="nprb f" data-act="npSkip" data-arg="10" aria-label="Adelantar 10 segundos">' + npi('fwd10') + '</button>') +
        '<button class="nprb f" data-act="auNext" aria-label="Siguiente"' + (q.length > 1 ? '' : ' disabled') + '>' + IC.next + '</button></div>' +
      '<div class="npbot"><button class="npround f' + (AU.eqActive() ? ' on' : '') + '" data-act="eqOpen" aria-label="Ecualizador">' + npi('bars') + '</button>' +
        '<div class="nppill">' +
          '<button class="nprb f' + (AU.shuffle() ? ' on' : '') + '" data-act="auShuffle" aria-label="Aleatorio" aria-pressed="' + AU.shuffle() + '">' + IC.shuffle + '</button>' +
          '<button class="nprb f' + (rep !== 'off' ? ' on' : '') + '" data-act="npRepeat" aria-label="Repetir: ' + (rep === 'one' ? 'esta canción' : rep === 'all' ? 'toda la lista' : 'no') + '">' + npi('repeat') + (rep === 'one' ? '<em>1</em>' : '') + '</button>' +
          (radio ? '' : '<button class="nprb f" data-act="lyrics" aria-label="Letra">' + IC.lyrics + '</button>') +
          '<button class="nprb f" data-act="auStop" aria-label="Detener y cerrar">' + IC.close + '</button>' +
        '</div><button class="npround f" data-act="npQueue" aria-label="Lista de reproducción"' + (q.length > 1 ? '' : ' disabled') + '>' + npi('queue') + '</button></div>';
  }
  var npOpenNow = false;
  MV.npDraw = function () {
    var b = document.getElementById('npBox'); if (!b) return;
    if (!AU.current()) { MV.closeModal(); return; }
    var a = document.activeElement, fid = a && b.contains(a) ? (a.getAttribute('data-fid') || a.getAttribute('data-act') + ':' + (a.getAttribute('data-arg') || '')) : '';
    b.innerHTML = npHtml();
    var sk = document.getElementById('npSeek');
    if (sk) {
      sk.addEventListener('input', function () { var d = AU.dur(); if (d) { sk._drag = true; document.getElementById('npCur').textContent = npFmt(sk.value / 1000 * d); fill(sk); } });
      sk.addEventListener('change', function () { var d = AU.dur(); if (d) AU.seek(sk.value / 1000 * d); sk._drag = false; });
    }
    MV.npTick();
    if (fid) {
      var f = b.querySelector('[data-fid="' + fid + '"]') || b.querySelector('[data-act="' + fid.split(':')[0] + '"]' + (fid.split(':')[1] ? '[data-arg="' + fid.split(':')[1] + '"]' : ''));
      if (f) f.focus();
    }
  };
  function fill(sk) { sk.style.setProperty('--p', (sk.value / 10) + '%'); }
  MV.npTick = function () {
    var mp = document.getElementById('miniProg');
    if (mp) { var dd = AU.dur(); mp.style.width = dd ? Math.min(100, AU.time() / dd * 100) + '%' : '0'; }
    var sk = document.getElementById('npSeek'); if (!sk || sk._drag) return;
    var d = AU.dur(), t = AU.time();
    sk.value = d ? Math.round(t / d * 1000) : 0; fill(sk);
    var c = document.getElementById('npCur'), l = document.getElementById('npLeft');
    if (c) c.textContent = npFmt(t); if (l) l.textContent = d ? '-' + npFmt(d - t) : '--:--';
  };
  function npOpen() {
    if (!AU.current()) return;
    MV.modal('<div id="npBox"></div>', {
      onOpen: function (d) { npOpenNow = true; document.body.classList.add('np-open'); d.classList.add('npdlg'); document.getElementById('modal').classList.add('np'); MV.npDraw(); var p = d.querySelector('[data-autofocus]'); if (p) p.focus(); },
      onClose: function () { npOpenNow = false; document.body.classList.remove('np-open'); document.getElementById('modal').classList.remove('np'); }
    });
  }

  // ---------- Otras apps ----------
  var APPS = {
    youtube: { name: 'YouTube', pkgs: ['com.google.android.youtube.tv', 'com.google.android.youtube.googletv', 'com.google.android.youtube'], web: 'https://www.youtube.com' },
    ytkids: { name: 'YouTube Kids', pkgs: ['com.google.android.youtube.tvkids', 'com.google.android.apps.youtube.kids'], web: 'https://www.youtubekids.com' },
    ytmusic: { name: 'YouTube Music', pkgs: ['com.google.android.apps.youtube.music'], web: 'https://music.youtube.com' },
    spotify: { name: 'Spotify', pkgs: ['com.spotify.tv.android', 'com.spotify.music'], web: 'https://open.spotify.com' },
    deezer: { name: 'Deezer', pkgs: ['deezer.android.tv', 'deezer.android.app'], web: 'https://www.deezer.com' },
    amazon: { name: 'Amazon Music', pkgs: ['com.amazon.mp3'], web: 'https://music.amazon.com' },
    apple: { name: 'Apple Music', pkgs: ['com.apple.android.music'], web: 'https://music.apple.com' },
    brave: { name: 'Brave', pkgs: ['com.brave.browser'], web: 'https://brave.com/download/' },
    kick: { name: 'Kick', pkgs: ['com.kick.mobile'], web: 'https://kick.com' },
    twitch: { name: 'Twitch', pkgs: ['tv.twitch.android.viewer', 'tv.twitch.android.app'], web: 'https://www.twitch.tv' }
  };
  var installed = null, PCD = !!(MV.device && MV.device.desktop);
  function appsInstalled() {
    if (installed || !A || !A.appsInstalled) return installed || {};
    var all = []; Object.keys(APPS).forEach(function (k) { all = all.concat(APPS[k].pkgs); });
    try { installed = JSON.parse(A.appsInstalled(JSON.stringify(all))); } catch (e) { installed = {}; }
    return installed;
  }
  function hasApp(k) { var m = appsInstalled(); return APPS[k].pkgs.some(function (p) { return m[p]; }); }
  function openApp(k, url) {
    if (AU.current()) AU.stop();
    var a = APPS[k];
    // Apps que no están en la tienda: si no está instalada, abre su página de descargas
    if (a.noStore && A && !PCD && !hasApp(k)) {
      if (a.web) A.openExternal(a.web);
      else MV.toast('La app ' + a.name + ' no está instalada en este equipo. Instala su APK y vuelve a intentar.', 5000);
      return;
    }
    // En el PC: la página web de cada servicio en el navegador
    if (A && A.openApp && !PCD) A.openApp(JSON.stringify({ pkgs: a.pkgs, url: url || '' }));
    else window.open(url || a.web, '_blank');
  }
  function appTile(k, sub) {
    var a = APPS[k], ok = !A || PCD || hasApp(k);
    return '<button class="apptile glass f" data-act="openApp" data-arg="' + k + '"><b>' + esc(a.name) + '</b><span>' + esc(ok ? (sub || 'Abrir') : a.noStore ? 'Descargar desde GitHub' : 'Instalar desde la tienda') + '</span></button>';
  }

  // ---------- YouTube dentro de la app (reproductor oficial incrustado + YouTube Data API) ----------
  // Búsquedas recientes de YouTube y YouTube Music (quedan guardadas aunque cierres la app)
  function ytRecentAdd(w, q) {
    q = String(q || '').trim(); if (!q || MV.isKids()) return;
    var k = w === 'm' ? 'ytmRecent' : 'ytRecent', l = (MV.load(k, []) || []).filter(function (x) { return x.toLowerCase() !== q.toLowerCase(); });
    l.unshift(q); MV.save(k, l.slice(0, 12));
  }
  function ytRecentRow(w, cur) {
    var l = MV.isKids() ? [] : (MV.load(w === 'm' ? 'ytmRecent' : 'ytRecent', []) || []); if (!l.length) return '';
    return '<div class="chips scrollx" aria-label="Búsquedas recientes"><span class="muted" style="align-self:center;font-size:13px">Recientes:</span>' + l.map(function (q) {
      return '<button class="chip f' + (cur === q ? ' on' : '') + '" data-act="ytRecent" data-arg="' + esc(w + ':' + q) + '">' + IC.search.replace('<svg', '<svg width="14" height="14"') + esc(q) + '</button>';
    }).join('') + (cur && l.indexOf(cur) >= 0 ? '<button class="chip f" data-act="ytRecentDel" data-arg="' + esc(w + ':' + cur) + '" aria-label="Quitar «' + esc(cur) + '» de recientes">✕ Quitar</button>' : '') + '</div>';
  }
  var YT = { cat: 'trend', q: '', list: null, loading: false, key: '', error: '', cache: {} };
  var YT_CATS = [['trend', 'Tendencias', ''], ['10', 'Música', ''], ['17', 'Deportes', ''], ['24', 'Entretenimiento', ''], ['23', 'Comedia', ''], ['20', 'Videojuegos', ''], ['25', 'Noticias', 's'], ['27', 'Educación', 's'], ['s:recetas fáciles', 'Recetas', 's'], ['s:documental completo', 'Documentales', 's'], ['s:podcast en español', 'Podcasts', 's']];
  function ytApi(path) {
    var url = 'https://www.googleapis.com/youtube/v3/' + path + '&key=' + encodeURIComponent(P.ytKey);
    var c = YT.cache[url]; if (c && c.ts > Date.now() - 30 * 60e3) return Promise.resolve(c.data);
    return MV.getText(url).then(function (t) {
      var j = JSON.parse(t);
      if (j.error) throw new Error(j.error.message || 'Error de YouTube');
      YT.cache[url] = { ts: Date.now(), data: j }; return j;
    });
  }
  function ytItem(v) {
    var id = typeof v.id === 'string' ? v.id : (v.id && v.id.videoId); var sn = v.snippet || {};
    if (!id) return null;
    var th = sn.thumbnails || {};
    return { id: id, title: (sn.title || '').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'), channel: sn.channelTitle || '', thumb: (th.high || th.medium || th.default || {}).url || '', live: sn.liveBroadcastContent === 'live' };
  }
  // ---------- YouTube con tu cuenta (solo lectura: suscripciones, Me gusta, tus listas) ----------
  var YTA = MV.load('ytTok', null) || {};
  function ytSigned() { return !!(YTA.tok && YTA.exp > Date.now() + 60e3); }
  function ytHasAcct() { return !!MV.load('ytAcct', null); }
  function ytLogin() {
    if (!A || !A.ytAuth) return Promise.reject(new Error('Iniciar sesión en YouTube funciona en la app de Android (celular, tablet o TV)'));
    return MV.call('ytAuth', []).then(function (t) { YTA = { tok: t, exp: Date.now() + 55 * 60e3 }; MV.save('ytTok', YTA); MV.save('ytAcct', 1); return t; });
  }
  function ytMe(path, retry) {
    var go = function () {
      return MV.getText('https://www.googleapis.com/youtube/v3/' + path, { Authorization: 'Bearer ' + YTA.tok }).then(function (t) {
        var j = JSON.parse(t); if (j.error) { var e = new Error(j.error.message || 'Error de YouTube'); e.code = j.error.code; throw e; } return j;
      });
    };
    return (ytSigned() ? Promise.resolve() : ytLogin()).then(go).catch(function (e) {
      // Token vencido: se pide otro (sin preguntar si ya diste permiso) y se reintenta una vez
      if (!retry && (e.code === 401 || /401|invalid|credential/i.test(e.message || ''))) { YTA = {}; return ytMe(path, true); }
      throw e;
    });
  }
  function ytPlItem(v) {
    var sn = v.snippet || {}, id = sn.resourceId && sn.resourceId.videoId; if (!id || /^(Private|Deleted) video$/.test(sn.title || '')) return null;
    var th = sn.thumbnails || {};
    return { id: id, title: (sn.title || '').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'), channel: sn.videoOwnerChannelTitle || sn.channelTitle || '', thumb: (th.high || th.medium || th.default || {}).url || '', at: sn.publishedAt || '' };
  }
  /** Listas de reproducción públicas que coinciden con la búsqueda (se abren con todos sus videos). */
  function ytPlSearch(q, music) {
    return ytApi('search?part=snippet&type=playlist&maxResults=12&regionCode=CO&relevanceLanguage=es&safeSearch=' + (MV.isKids() ? 'strict' : 'moderate') + '&q=' + encodeURIComponent(q + (music ? ' playlist música' : ''))).then(function (j) {
      return (j.items || []).map(function (x) { var id = x.id && x.id.playlistId, sn = x.snippet || {}, th = sn.thumbnails || {}; return id ? { pl: id, id: 'pl-' + id, title: sn.title || 'Lista', channel: 'Lista de reproducción · ' + (sn.channelTitle || ''), thumb: (th.high || th.medium || th.default || {}).url || '' } : null; }).filter(Boolean);
    }).catch(function () { return []; });
  }
  function ytMine(cat) {
    if (cat === 'me:likes' || cat === 'me:mlikes') return ytMe('videos?part=snippet&myRating=like&maxResults=50').then(function (j) { return (j.items || []).filter(function (v) { return cat !== 'me:mlikes' || (v.snippet && v.snippet.categoryId === '10'); }).map(ytItem).filter(Boolean); });
    if (cat === 'me:pl') return ytMe('playlists?part=snippet,contentDetails&mine=true&maxResults=50').then(function (j) {
      return (j.items || []).map(function (p) { var sn = p.snippet || {}, th = sn.thumbnails || {}; return { pl: p.id, id: 'pl-' + p.id, title: sn.title || 'Lista', channel: ((p.contentDetails || {}).itemCount || 0) + ' videos', thumb: (th.high || th.medium || th.default || {}).url || '' }; });
    });
    if (cat.indexOf('pli:') === 0) { var pq = 'playlistItems?part=snippet&maxResults=50&playlistId=' + encodeURIComponent(cat.slice(4)); return (ytHasAcct() ? ytMe(pq).catch(function () { return ytApi(pq + ''); }) : ytApi(pq + '')).then(function (j) { return (j.items || []).map(ytPlItem).filter(Boolean); }); }
    // Suscripciones: lo último que subieron tus canales (los 20 primeros), del más nuevo al más viejo
    return ytMe('subscriptions?part=snippet&mine=true&maxResults=50&order=relevance').then(function (j) {
      var ch = (j.items || []).map(function (x) { return x.snippet && x.snippet.resourceId && x.snippet.resourceId.channelId; }).filter(Boolean).slice(0, 20);
      return Promise.all(ch.map(function (c) { return ytMe('playlistItems?part=snippet&maxResults=4&playlistId=UU' + c.slice(2)).then(function (r) { return (r.items || []).map(ytPlItem).filter(Boolean); }).catch(function () { return []; }); }));
    }).then(function (arr) { return arr.reduce(function (a, b) { return a.concat(b); }, []).sort(function (a, b) { return a.at < b.at ? 1 : -1; }); });
  }
  function loadYT() {
    var key = YT.cat + '|' + YT.q;
    if (YT.key === key || YT.loading || !P.ytKey) return;
    YT.loading = true; YT.error = '';
    var safe = MV.isKids() ? 'strict' : 'moderate', job;
    if (!YT.q && /^(me:|pli:)/.test(YT.cat)) job = ytMine(YT.cat).then(function (l) { return { items: null, list: l }; });
    else if (YT.q || YT.cat.indexOf('s:') === 0 || ['25', '27'].indexOf(YT.cat) >= 0) {
      var q = YT.q || (YT.cat.indexOf('s:') === 0 ? YT.cat.slice(2) : YT.cat === '25' ? 'noticias en vivo' : 'clase explicada');
      job = ytApi('search?part=snippet&type=video&videoEmbeddable=true&maxResults=40&regionCode=CO&relevanceLanguage=es&safeSearch=' + safe + '&q=' + encodeURIComponent(q));
    } else {
      job = ytApi('videos?part=snippet,status&chart=mostPopular&maxResults=40&regionCode=CO&hl=es' + (YT.cat !== 'trend' ? '&videoCategoryId=' + YT.cat : '')).then(function (j) { j.items = (j.items || []).filter(function (x) { return !x.status || x.status.embeddable !== false; }); return j; });
    }
    if (YT.q) job = Promise.all([job, ytPlSearch(YT.q)]).then(function (r) { return { list: r[1].slice(0, 6).concat((r[0].items || []).map(ytItem).filter(Boolean)) }; });
    job.then(function (j) { YT.list = j.list || (j.items || []).map(ytItem).filter(Boolean); })
      .catch(function (e) { YT.list = []; YT.error = e.message; })
      .then(function () { YT.loading = false; YT.key = key; if (view.name === 'youtube') MV.rerender(); });
  }
  VIEWS.youtube = function () {
    var kids = MV.isKids();
    if (kids) return kidsYouTube();
    if (false) return top('YouTube Kids') + '<div class="panel glass"><p>Videos para niños en la app oficial de YouTube Kids.</p><div class="apps">' + appTile('ytkids', 'Abrir YouTube Kids') + '</div></div>';
    var html = top('YouTube', '<button class="pill f" data-act="openApp" data-arg="youtube">' + IC.yt.replace('<svg', '<svg width="18" height="18"') + 'Abrir app de YouTube</button>');
    if (!P.ytKey) {
      return html + '<div class="empty glass"><h2>Ver YouTube aquí mismo</h2><p class="muted">Para buscar y ver videos dentro de MiVibra TV hace falta una clave gratuita de la API de YouTube. ' +
        (MV.acct.canEdit() ? 'Ponla en Ajustes › Sinopsis y carátulas.' : 'El administrador aún no la ha configurado.') + ' Mientras tanto puedes usar la app oficial.</p>' +
        '<div class="btns" style="justify-content:center">' + (MV.acct.canEdit() ? '<button class="btn f" data-act="ytKeySetup" data-autofocus>Configurar clave</button>' : '') + '<button class="btn ghost f" data-act="openApp" data-arg="youtube">Abrir app de YouTube</button></div></div>' +
        '<h3 style="margin:18px 0 10px">Más apps de YouTube</h3><div class="apps">' + appTile('ytkids', 'Para niños') + '</div>';
    }
    loadYT();
    html += '<div style="display:flex;gap:10px;margin:0 0 12px;flex-wrap:wrap"><input class="in f" id="ytIn" value="' + esc(YT.q) + '" placeholder="Buscar en YouTube" style="flex:1;min-width:220px" autocomplete="off" enterkeyhint="search"><button class="btn f" data-act="ytSearch">' + IC.search + 'Buscar</button></div>' + ytRecentRow('y', YT.q) +
      '<div class="chips">' + (ytHasAcct() ? [['me:subs', 'Suscripciones'], ['me:likes', 'Me gusta'], ['me:pl', 'Mis listas']].map(function (c) { return '<button class="chip f' + (!YT.q && (YT.cat === c[0] || (c[0] === 'me:pl' && YT.cat.indexOf('pli:') === 0)) ? ' on' : '') + '" data-act="ytCat" data-arg="' + c[0] + '">' + c[1] + '</button>'; }).join('') + '<button class="chip f" data-act="ytLogout">Salir de mi cuenta</button>' : '<button class="chip f" data-act="ytLogin" style="border-color:#ff4e45">Iniciar sesión con mi cuenta</button>') +
      '<button class="chip f" data-act="ytMyLists">♫ Listas de MiVibra</button>' + YT_CATS.map(function (c) { return '<button class="chip f' + (!YT.q && YT.cat === c[0] ? ' on' : '') + '" data-act="ytCat" data-arg="' + esc(c[0]) + '">' + esc(c[1]) + '</button>'; }).join('') + '</div>';
    if (YT.loading && !YT.list) return html + '<div class="panel glass" style="display:flex;gap:14px;align-items:center"><div class="spinner"></div><b>Cargando videos…</b></div>';
    if (YT.error) return html + '<div class="panel glass"><p>YouTube respondió: ' + esc(YT.error) + '</p><p class="muted" style="font-size:13px">Si dice "quota", se acabó el cupo gratis del día (se renueva a medianoche, hora del Pacífico). Puedes usar la app oficial mientras tanto.</p></div>';
    var list = YT.list || [];
    if (!list.length) return html + '<div class="empty glass"><p class="muted">No encontré videos.</p></div>';
    MV._ytList = list;
    return html + '<div class="vgrid">' + list.map(function (v, i) {
      return '<button class="vcard f" data-act="ytPlay" data-arg="' + i + '" data-fid="y-' + v.id + '" style="animation-delay:' + Math.min(i, 12) * 0.03 + 's"><div class="th"><img loading="lazy" src="' + esc(v.thumb) + '" alt="" onerror="this.remove()">' + (v.live ? '<span class="tag">EN VIVO</span>' : '') + (v.pl ? '<span class="tag">LISTA</span>' : '<span class="vmore" data-act="ytMenu" data-arg="yt:' + i + '" role="button" aria-label="Más opciones">⋮</span>') + '</div><b>' + esc(v.title) + '</b><span>' + esc(v.channel) + '</span></button>';
    }).join('') + '</div>';
  };
  VIEWS.youtube.after = function () { var i = document.getElementById('ytIn'); if (i) i.addEventListener('keydown', function (e) { if (e.key === 'Enter') ACT.ytSearch(); }); var k = document.getElementById('kytIn'); if (k) k.addEventListener('keydown', function (e) { if (e.key === 'Enter') ACT.kytSearch(); }); };
  // ---------- YouTube para niños dentro de MiVibra (la app YouTube Kids ya no está para Android TV) ----------
  // Doble filtro: búsqueda con SafeSearch estricto y, además, solo videos que YouTube marca como "hechos para niños" (madeForKids)
  var KYT = { cat: 'canciones', q: '', list: null, loading: false, key: '', error: '' };
  var KYT_CATS = [['canciones', 'Canciones', 'canciones infantiles en español'], ['dibujos', 'Dibujos animados', 'dibujos animados para niños en español capítulos completos'], ['cuentos', 'Cuentos', 'cuentos infantiles para niños en español'], ['aprender', 'Aprender', 'aprender colores números letras para niños en español'], ['bebes', 'Para bebés', 'videos para bebés canciones de cuna estimulación'], ['animales', 'Animales', 'animales para niños videos educativos español'], ['manualidades', 'Manualidades', 'manualidades fáciles para niños'], ['ciencia', 'Ciencia', 'ciencia para niños experimentos en español'], ['ingles', 'Inglés', 'aprender inglés para niños canciones']];
  function kidsYtLoad() {
    var c = KYT_CATS.find(function (x) { return x[0] === KYT.cat; }) || KYT_CATS[0];
    var q = KYT.q ? KYT.q + ' para niños' : c[2], key = 'kyt:' + q;
    if (KYT.key === key || KYT.loading || !P.ytKey) return;
    // Lo ya buscado se guarda 12 horas en el equipo (ahorra el cupo gratis de YouTube)
    var cached = MV.load(key, null);
    if (cached && cached.ts > Date.now() - 12 * 3600e3) { KYT.list = cached.list; KYT.key = key; return; }
    KYT.loading = true; KYT.error = ''; KYT.list = null;
    ytApi('search?part=snippet&type=video&maxResults=50&regionCode=CO&relevanceLanguage=es&safeSearch=strict&videoEmbeddable=true&q=' + encodeURIComponent(q)).then(function (j) {
      var found = (j.items || []).map(ytItem).filter(Boolean);
      if (!found.length) return [];
      // Segundo filtro: estado "hecho para niños" de cada video
      return ytApi('videos?part=status,contentDetails&id=' + found.map(function (v) { return v.id; }).join(',')).then(function (d) {
        var ok = {}; (d.items || []).forEach(function (v) { if (v.status && v.status.madeForKids && v.status.embeddable !== false) ok[v.id] = 1; });
        return found.filter(function (v) { return ok[v.id] && !v.live; });
      });
    }).then(function (list) { KYT.list = list; MV.save(key, { ts: Date.now(), list: list }); })
      .catch(function (e) { KYT.list = []; KYT.error = e.message; })
      .then(function () { KYT.loading = false; KYT.key = key; if (view.name === 'youtube') MV.rerender(); });
  }
  function kidsYouTube() {
    var html = top('YouTube para niños');
    if (!P.ytKey) return html + '<div class="empty glass"><h2>Pídele a un adulto</h2><p class="muted">Para ver videos aquí hace falta que el administrador ponga la clave de YouTube en Ajustes.</p></div>';
    kidsYtLoad();
    html += '<div style="display:flex;gap:10px;margin:0 0 12px;flex-wrap:wrap"><input class="in f" id="kytIn" value="' + esc(KYT.q) + '" placeholder="Buscar videos para niños" style="flex:1;min-width:220px" autocomplete="off" enterkeyhint="search"' + (MV.device.tv ? ' inputmode="none"' : '') + '><button class="btn f" data-act="kytSearch">' + IC.search + 'Buscar</button></div>' +
      (MV.device.tv ? tvKbd('kytIn', false) : '') +
      '<div class="chips">' + KYT_CATS.map(function (c) { return '<button class="chip f' + (!KYT.q && KYT.cat === c[0] ? ' on' : '') + '" data-act="kytCat" data-arg="' + c[0] + '">' + c[1] + '</button>'; }).join('') + '</div>';
    if (KYT.loading || !KYT.list) return html + '<div class="panel glass" style="display:flex;gap:14px;align-items:center"><div class="spinner"></div><b>Buscando videos para niños…</b></div>';
    if (KYT.error) return html + '<div class="panel glass"><p>No se pudieron cargar los videos. Pídele ayuda a un adulto.</p></div>';
    if (!KYT.list.length) return html + '<div class="empty glass"><p class="muted">No encontré videos para niños con eso. Prueba otra búsqueda.</p></div>';
    MV._kytList = KYT.list;
    return html + '<div class="vgrid">' + KYT.list.map(function (v, i) {
      return '<button class="vcard f" data-act="kytPlay" data-arg="' + i + '" data-fid="k-' + v.id + '" style="animation-delay:' + Math.min(i, 12) * 0.03 + 's"><div class="th"><img loading="lazy" src="' + esc(v.thumb) + '" alt="" onerror="this.remove()"></div><b>' + esc(v.title) + '</b><span>' + esc(v.channel) + '</span></button>';
    }).join('') + '</div><p class="muted" style="font-size:12px;margin-top:14px">Solo aparecen videos que YouTube marca como hechos para niños, con búsqueda segura estricta.</p>';
  }
  function ytOpen(q) { openApp('youtube', 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q)); }

  // Reproductor a pantalla completa con controles para control remoto
  // Ventana flotante: mientras haya un video de YouTube, Twitch o Kick abierto, al salir con Inicio sigue visible en una ventanita
  function pipSet() {
    var on = !!((MV.ytPlayer && MV.ytPlayer.isOpen()) || (MV.streamOpen && MV.streamOpen()));
    try { if (A && A.setPip) A.setPip(on); } catch (e) {}
  }
  MV.onPip = function (on) {
    document.documentElement.classList.toggle('pip', !!on);
    if (!on && MV.ytPlayer && MV.ytPlayer.isOpen()) MV.ytPlayer.touch();
  };
  // La app dejó de verse (pantalla apagada, ventana flotante cerrada): YouTube se pausa
  MV.onHidden = function () { if (MV.ytPlayer && MV.ytPlayer.isOpen()) MV.ytPlayer.pause(); };
  var YTP = MV.ytPlayer = (function () {
    var player = null, list = [], idx = 0, apiReady = null, hideT = null, open = false, kidIv = null, kidT0 = 0, skips = 0;
    function api() {
      if (apiReady) return apiReady;
      apiReady = new Promise(function (res, rej) {
        if (window.YT && window.YT.Player) return res();
        window.onYouTubeIframeAPIReady = function () { res(); };
        var s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.onerror = function () { apiReady = null; rej(new Error('Sin conexión con YouTube')); };
        document.head.appendChild(s);
      });
      return apiReady;
    }
    function box() { return document.getElementById('ytp'); }
    function showBar() {
      var b = box(); if (!b || mini) return; b.classList.add('ui');
      clearTimeout(hideT); hideT = setTimeout(function hide() {
        // En pausa los controles se quedan a la vista
        try { if (player && player.getPlayerState && player.getPlayerState() === 2) { hideT = setTimeout(hide, 3000); return; } } catch (e) {}
        b.classList.remove('ui'); var ae = document.activeElement; if (ae && b.contains(ae)) ae.blur();
      }, MV.device.tv ? 6000 : 4000);
    }
    function frame() {
      var v = list[idx] || {};
      var b = box();
      var nx = list[idx + 1];
      b.innerHTML = '<div class="ytvid"><div id="ytFrame"></div><div class="yttap" data-yt="tap"></div></div><button class="iconbtn x" data-yt="close" aria-label="Cerrar video">' + IC.close + '</button><button class="iconbtn xm" data-yt="mini" aria-label="Minimizar"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></button>' +
        '<div class="ytmc"><div class="t"><b>' + esc(v.title || '') + '</b><span>' + esc(v.channel || '') + '</span></div><button class="iconbtn f" data-yt="prev" aria-label="Anterior">' + IC.prev + '</button><button class="iconbtn f ytm10" data-yt="back10" aria-label="Atrás 10 s">−10</button><button class="iconbtn on f" data-yt="toggle" aria-label="Pausa">' + IC.pause + '</button><button class="iconbtn f ytm10" data-yt="fwd10" aria-label="Adelante 10 s">+10</button><button class="iconbtn f" data-yt="next" aria-label="Siguiente">' + IC.next + '</button><button class="iconbtn f" data-yt="max" aria-label="Pantalla completa"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14v6h6M20 10V4h-6M4 20l7-7M20 4l-7 7"/></svg></button><button class="iconbtn f" data-yt="close" aria-label="Cerrar">' + IC.close + '</button></div>' + '<div class="ytside" id="ytSide" hidden></div>' +
        '<div class="bar"><div class="ythint" id="ytHint"></div><div class="ytprog"><span id="ytCur">0:00</span><div class="trk" data-yt="seek" tabindex="0" role="slider" aria-label="Avance (← → para moverte 10 s)"><i id="ytFill"><b></b></i></div><span id="ytDur">0:00</span></div><div class="t"><b>' + esc(v.title || '') + '</b><span>' + esc(v.channel || '') + (list.length > 1 ? ' · ' + (idx + 1) + ' de ' + list.length : '') + (nx ? ' · Sigue: ' + esc(nx.title.slice(0, 50)) : '') + '</span></div>' +
        '<div class="ctl"><button class="iconbtn" data-yt="mini" aria-label="Minimizar (sigue sonando mientras navegas)"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></button><button class="iconbtn" data-yt="prev" aria-label="Anterior">' + IC.prev + '</button><button class="iconbtn" data-yt="back10" aria-label="Atrás 10 s">−10</button><button class="iconbtn on" data-yt="toggle" aria-label="Pausa">' + IC.pause + '</button><button class="iconbtn" data-yt="fwd10" aria-label="Adelante 10 s">+10</button><button class="iconbtn" data-yt="next" aria-label="Siguiente">' + IC.next + '</button>' + (MV.isKids() ? '' : '<button class="iconbtn" data-yt="queue" aria-label="Cola (lo que sigue)"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 6h12M4 12h12M4 18h8M18 15v6M15 18h6"/></svg></button><button class="iconbtn" data-yt="info" aria-label="Detalles y comentarios" style="font-size:12px;width:auto;padding:0 12px">💬<span class="ytlbl"> Comentarios</span></button><button class="iconbtn" data-yt="lyrics" aria-label="Letra">' + IC.lyrics + '</button><button class="iconbtn" data-yt="addpl" aria-label="Añadir a una lista">' + IC.plAdd + '</button>') + '<button class="iconbtn" data-yt="close" aria-label="Cerrar">' + IC.close + '</button></div></div>';
      b.querySelectorAll('[data-yt]').forEach(function (btn) { btn.onclick = function (e) { e.stopPropagation(); act(btn.dataset.yt, e); }; });
      // Al abrir, el foco va a Pausa (si se queda en la caja de búsqueda de atrás, la cruceta no llega a los botones)
      if (!mini) setTimeout(function () { var t = b.querySelector('.bar .ctl [data-yt="toggle"]'); if (t && open && !mini) { var ae = document.activeElement; if (ae && ae.blur && !b.contains(ae)) ae.blur(); t.focus(); hint(t); } }, 60);
    }
    // Barra de avance: tiempo actual / duración (se toca para saltar a ese punto)
    var progIv = null;
    function fmt(t) { t = Math.max(0, Math.floor(t || 0)); var h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s2 = t % 60; return (h ? h + ':' + (m < 10 ? '0' : '') : '') + m + ':' + (s2 < 10 ? '0' : '') + s2; }
    function prog() {
      if (!player || !player.getDuration) return;
      var d = player.getDuration() || 0, c = player.getCurrentTime() || 0;
      var f = document.getElementById('ytFill'), a1 = document.getElementById('ytCur'), a2 = document.getElementById('ytDur');
      if (f) f.style.width = (d ? Math.min(100, c / d * 100) : 0) + '%'; if (a1) a1.textContent = fmt(c); if (a2) a2.textContent = fmt(d);
      if (c > 0 && Date.now() - lastSave > 10000) saveLast(c);
    }
    // Lo último que viste en YouTube: al volver a abrir la app aparece en el recuadro del Inicio, listo para seguir
    var lastSave = 0, cue = null;
    function saveLast(t) {
      lastSave = Date.now(); var v = list[idx]; if (!v) return;
      var from = Math.max(0, idx - 5);
      // Los perfiles infantiles guardan aparte (para retomar si el TV cierra la app), sin aparecer en el Inicio de los adultos
      try { var ls = MV.load('lastSpot', null); if (ls && S.pid && ls.pid === S.pid) { ls.yt = true; ls.at = Date.now(); MV.save('lastSpot', ls); } } catch (e) {}
      MV.save(MV.isKids() ? 'ytLastK' : 'ytLast', { list: list.slice(from, from + 30), idx: idx - from, t: Math.floor(t || 0), ts: Date.now() });
    }
    // Detalles y comentarios (solo lectura, con tu clave de YouTube)
    function num(n) { n = +n || 0; return n >= 1e6 ? (n / 1e6).toFixed(1).replace('.0', '') + ' M' : n >= 1e3 ? (n / 1e3).toFixed(1).replace('.0', '') + ' mil' : String(n); }
    function side(show) {
      var el = document.getElementById('ytSide'); if (!el) return;
      if (show === false || (show === undefined && !el.hidden)) { el.hidden = true; box().classList.remove('ytsideon'); return; }
      el.hidden = false; el.dataset.mode = 'info'; box().classList.add('ytsideon');
      var v = list[idx] || {};
      el.innerHTML = '<div class="ythd"><b>Detalles y comentarios</b><button class="iconbtn" data-yt="info" aria-label="Cerrar">' + IC.close + '</button></div><div class="ytsc" id="ytSc" tabindex="0"><p class="muted">Cargando…</p></div>';
      el.querySelector('[data-yt]').onclick = function (e) { e.stopPropagation(); side(false); };
      var sc = document.getElementById('ytSc'); setTimeout(function () { if (sc) sc.focus(); }, 50);
      Promise.all([
        ytApi('videos?part=snippet,statistics&id=' + v.id).catch(function () { return {}; }),
        ytApi('commentThreads?part=snippet&maxResults=40&order=relevance&textFormat=plainText&videoId=' + v.id).catch(function (e) { return { err: e.message }; })
      ]).then(function (r) {
        var d = ((r[0].items || [])[0]) || {}, sn = d.snippet || {}, st = d.statistics || {};
        var cs = r[1].items || [];
        var h = '<h3 style="margin:0 0 4px">' + esc(sn.title || v.title || '') + '</h3><p class="muted" style="margin:0 0 8px">' + esc(sn.channelTitle || v.channel || '') + ' · ' + num(st.viewCount) + ' vistas · ' + num(st.likeCount) + ' me gusta' + (sn.publishedAt ? ' · ' + new Date(sn.publishedAt).toLocaleDateString('es') : '') + '</p>' +
          (sn.description ? '<p style="white-space:pre-wrap;font-size:13px;line-height:1.45;max-height:9.5em;overflow:hidden" id="ytDesc">' + esc(sn.description.slice(0, 1500)) + '</p>' : '') +
          '<h3 style="margin:14px 0 8px">Comentarios' + (st.commentCount ? ' · ' + num(st.commentCount) : '') + '</h3>' +
          (r[1].err ? '<p class="muted">' + (/disabled/i.test(r[1].err) ? 'Los comentarios están desactivados en este video.' : 'No se pudieron cargar los comentarios.') + '</p>' :
            !cs.length ? '<p class="muted">Aún no hay comentarios.</p>' :
            cs.map(function (c) { var t = (c.snippet && c.snippet.topLevelComment && c.snippet.topLevelComment.snippet) || {}; return '<div class="ytcm"><b>' + esc(t.authorDisplayName || '') + '</b><p>' + esc(String(t.textDisplay || '').slice(0, 600)) + '</p><span>' + (t.likeCount ? '👍 ' + num(t.likeCount) + ' · ' : '') + (c.snippet.totalReplyCount ? c.snippet.totalReplyCount + ' respuestas' : '') + '</span></div>'; }).join(''));
        if (sc) sc.innerHTML = h;
      });
    }
    // Cola: lo que sigue (tocar para saltar a ese, ✕ para quitarlo)
    function queuePanel() {
      var el = document.getElementById('ytSide'); if (!el) return;
      el.hidden = false; el.dataset.mode = 'q'; box().classList.add('ytsideon');
      el.innerHTML = '<div class="ythd"><b>A continuación · ' + Math.max(0, list.length - idx - 1) + '</b><button class="iconbtn f" data-q="x" aria-label="Cerrar">' + IC.close + '</button></div><div class="ytsc" id="ytSc">' +
        list.map(function (x, k) {
          if (k < idx) return '';
          return '<div class="ytqrow' + (k === idx ? ' now' : '') + '"><button class="f" data-q="go" data-k="' + k + '"><img src="' + esc(x.thumb || '') + '" alt="" onerror="this.remove()"><span><b>' + esc(x.title) + '</b><small>' + (k === idx ? 'Sonando ahora' : esc(x.channel || '')) + '</small></span></button>' +
            (k > idx ? '<button class="iconbtn f" data-q="rm" data-k="' + k + '" aria-label="Quitar">' + IC.close + '</button>' : '') + '</div>';
        }).join('') + '</div>';
      el.querySelectorAll('[data-q]').forEach(function (b2) {
        b2.onclick = function (e) {
          e.stopPropagation(); var k = +b2.dataset.k;
          if (b2.dataset.q === 'x') { side(false); return; }
          if (b2.dataset.q === 'rm') { list.splice(k, 1); queuePanel(); return; }
          if (b2.dataset.q === 'go') { idx = k; side(false); load(); }
        };
      });
      setTimeout(function () { var f = el.querySelector('.ytqrow:not(.now) [data-q="go"]') || el.querySelector('[data-q="x"]'); if (f) f.focus(); }, 30);
    }
    // Al terminar la lista, se buscan más videos del mismo canal o tema (sigue reproduciendo como en YouTube)
    // Más videos para seguir: parecidos al actual; si no hay, del mismo canal; en perfiles infantiles, dibujos para niños
    function more() {
      var v = list[idx] || {}; if (!P.ytKey || !v.title) return Promise.resolve(false);
      var qs = [(v.channel ? v.channel + ' ' : '') + v.title.split(/[|\-–(\[]/)[0].split(' ').slice(0, 5).join(' '), v.channel || '', MV.isKids() ? 'dibujos animados para niños en español' : ''].filter(Boolean);
      var i = 0;
      return (function next() {
        var q = qs[i++]; if (!q) return Promise.resolve(false);
        return ytApi('search?part=snippet&type=video&maxResults=15&regionCode=CO&relevanceLanguage=es&videoEmbeddable=true&safeSearch=' + (MV.isKids() ? 'strict' : 'moderate') + '&q=' + encodeURIComponent(q)).then(function (j) {
          var have = {}; list.forEach(function (x) { have[x.id] = 1; });
          var add = (j.items || []).map(ytItem).filter(function (x) { return x && !have[x.id] && !x.live; });
          if (!add.length) return next();
          list = list.concat(add); return true;
        }, function () { return next(); });
      })();
    }
    function load() {
      var v = list[idx]; if (!v) return;
      frame(); showBar(); if (!cue) saveLast(0);
      api().then(function () {
        if (player && player.destroy) { try { player.destroy(); } catch (e) {} }
        player = new window.YT.Player('ytFrame', {
          width: '100%', height: '100%', videoId: v.id,
          playerVars: { autoplay: cue && cue.paused ? 0 : 1, start: cue && cue.start ? cue.start : 0, playsinline: 1, rel: 0, modestbranding: 1, fs: 0, hl: 'es', cc_lang_pref: 'es', origin: location.origin },
          events: {
            onReady: function (e) { var c = cue; cue = null; try { if (!(c && c.paused)) e.target.playVideo(); } catch (x) {} },
            onStateChange: function (e) {
              box().querySelectorAll('[data-yt="toggle"]').forEach(function (t) { t.innerHTML = e.data === 1 ? IC.pause : IC.play; });
              if (e.data === 1) skips = 0;
              if (e.data === 0) act('next');
            },
            onError: function (e) {
              var m = { 2: 'Video no válido', 5: 'No se puede reproducir aquí', 100: 'El video ya no existe', 101: 'El dueño no permite verlo fuera de YouTube', 150: 'El dueño no permite verlo fuera de YouTube', 152: 'YouTube bloqueó la reproducción aquí', 153: 'YouTube bloqueó la reproducción aquí' }[e.data] || 'Error ' + e.data;
              // No se sale a la app de YouTube: se salta al siguiente que sí se pueda ver aquí (hasta 8 seguidos)
              v.blocked = true; skips++;
              if (skips <= 8 && (idx < list.length - 1)) { MV.toast(m + ': pasando al siguiente…', 2500); idx++; load(); return; }
              if (skips <= 8) { more().then(function (ok) { if (ok && open) { MV.toast(m + ': pasando al siguiente…', 2500); idx++; load(); } else { MV.toast(m + '. Puedes verlo en la app de YouTube.', 5000); close(); } }); return; }
              MV.toast(m + '. Puedes verlo en la app de YouTube.', 5000); close();
            }
          }
        });
        var f = box().querySelector('iframe'); if (f) { f.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture'); f.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin'); }
      }).catch(function (e) { MV.toast(e.message); close(); });
    }
    // Mini reproductor: el video sigue sonando en una ventanita mientras navegas por la app
    var mini = false;
    // En el Inicio, el mini reproductor se acomoda en el recuadro grande (donde va el canal en vivo)
    var dockIv = null;
    function dock() {
      var b = box(); if (!b || !mini) return;
      // En el Inicio se queda en su recuadro aunque bajes (sigue sonando y se mueve con la página); en otra pantalla, ventanita flotante
      var hb = view.name === 'home' && !MV.modalOpen() ? document.querySelector('.vlive .scr') : null, r = hb && hb.getBoundingClientRect();
      var ok = r && r.width > 120;
      b.classList.toggle('ythero', !!ok);
      // Con el video dentro del recuadro, el botón de debajo queda tapado: el control va a los botones del reproductor
      var under = document.querySelector('.vlive .scr');
      if (under) { under.disabled = !!ok; if (ok && document.activeElement === under) { var pb = b.querySelector('.ytmc [data-yt="toggle"], .ytmc .iconbtn.f'); if (pb) pb.focus({ preventScroll: true }); } }
      if (!ok) {
        b.style.cssText = '';
        if (P.ytMiniMode === 'pause' && view.name !== 'home') {
          // Fuera del Inicio: en pausa y sin ventanita; al volver al Inicio sigue sola
          if (!autoPaused) { try { if (player && player.getPlayerState && player.getPlayerState() === 1) { player.pauseVideo(); autoPaused = true; MV.toast('YouTube en pausa: sigue cuando vuelvas al Inicio', 3000); } else autoPaused = 'idle'; } catch (e) {} }
          b.classList.add('ytaway'); return;
        }
        b.classList.remove('ytaway'); if (autoPaused) { var w0 = autoPaused; autoPaused = false; if (w0 === true) try { player.playVideo(); } catch (e) {} } dodge(); return;
      }
      b.classList.remove('ytaway', 'ytc-l', 'ytc-t');
      if (autoPaused) { var was = autoPaused; autoPaused = false; if (was === true) try { player.playVideo(); } catch (e) {} }
      // Se recorta lo que quedaría encima de la barra de arriba o del menú de abajo
      var qb = document.querySelector('.qbar'), topLim = qb ? Math.max(0, qb.getBoundingClientRect().bottom) : 0;
      var sd = document.querySelector('.side'), sr = sd && sd.getBoundingClientRect(), botLim = sr && sr.top > window.innerHeight / 2 ? sr.top : window.innerHeight;
      var cT = Math.max(0, topLim - r.top), cB = Math.max(0, r.bottom - botLim), gone = cT + cB >= r.height - 2;
      b.style.cssText = 'left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px;right:auto;bottom:auto;' +
        'clip-path:inset(' + Math.round(cT) + 'px 0 ' + Math.round(cB) + 'px 0 round 18px);' + (gone ? 'visibility:hidden;' : '');
    }
    var autoPaused = false;
    // Ventanita flotante: si lo que vas a elegir queda debajo, salta a otra esquina (nunca tapa el foco)
    function dodge() {
      var b = box(); if (!b || !mini || b.classList.contains('ythero') || b.classList.contains('ytaway')) return;
      var f = document.activeElement; if (!f || b.contains(f) || !f.getBoundingClientRect) return;
      var fr = f.getBoundingClientRect(), w = b.offsetWidth, h = b.offsetHeight, W = window.innerWidth, H = window.innerHeight, m = 16;
      var corners = [['', ''], ['ytc-l', ''], ['', 'ytc-t'], ['ytc-l', 'ytc-t']];
      var cur = [b.classList.contains('ytc-l') ? 'ytc-l' : '', b.classList.contains('ytc-t') ? 'ytc-t' : ''];
      var rectOf = function (c) { var x = c[0] ? m : W - m - w, y = c[1] ? m : H - m - h; return { l: x, t: y, r: x + w, b: y + h }; };
      var hit = function (c) { var r = rectOf(c); return !(fr.right < r.l || fr.left > r.r || fr.bottom < r.t || fr.top > r.b); };
      if (!hit(cur)) return;
      var best = corners.find(function (c) { return !hit(c); }); if (!best) return;
      b.classList.toggle('ytc-l', !!best[0]); b.classList.toggle('ytc-t', !!best[1]);
    }
    document.addEventListener('focusin', function () { if (mini) setTimeout(dodge, 0); });
    var dockRaf = 0;
    document.addEventListener('scroll', function () { if (mini && !dockRaf) dockRaf = requestAnimationFrame(function () { dockRaf = 0; dock(); }); }, true);
    window.addEventListener('resize', function () { if (mini) dock(); });
    function setMini(on) {
      mini = !!on; var b = box(); if (!b) return;
      clearInterval(dockIv); dockIv = null;
      if (mini) { try { pvStop(); } catch (e) {} dockIv = setInterval(dock, 100); setTimeout(dock, 0); }
      else { b.classList.remove('ythero', 'ytaway', 'ytc-l', 'ytc-t'); b.style.cssText = ''; if (autoPaused === true) { try { player.playVideo(); } catch (e) {} } autoPaused = false; }
      b.classList.toggle('ytmini', mini); document.body.classList.toggle('yt-open', !mini); document.body.classList.toggle('yt-mini', mini);
      var sd = document.getElementById('ytSide'); if (sd && mini) { sd.hidden = true; b.classList.remove('ytsideon'); }
      if (mini) { b.classList.remove('ui'); clearTimeout(hideT); setTimeout(function () { MV.focusFirst && MV.focusFirst(); }, 30); }
      else { showBar(); setTimeout(function () { var t = b.querySelector('.ctl [data-yt="toggle"]'); if (t) t.focus(); }, 30); }
    }
    function act(a, ev) {
      if (a === 'mini') { setMini(true); return; }
      if (a === 'max' || (a === 'tap' && mini)) { setMini(false); return; }
      if (a === 'tap') { var bx = box(); if (bx.classList.contains('ui')) { bx.classList.remove('ui'); clearTimeout(hideT); } else showBar(); return; }
      showBar();
      if (a === 'close') return close();
      if (a === 'info') { side(); return; }
      if (a === 'queue') { var sq = document.getElementById('ytSide'); if (sq && !sq.hidden && sq.dataset.mode === 'q') side(false); else queuePanel(); return; }
      if (a === 'seek' && ev && player && player.getDuration) { var r = ev.currentTarget.getBoundingClientRect(); player.seekTo(Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)) * player.getDuration(), true); setTimeout(prog, 200); return; }
      // Al terminar sin más videos ya no se cierra (en TV volvía al Inicio): la lista vuelve a empezar o se queda en el video
      if (a === 'next') { while (idx < list.length - 1 && list[idx + 1].blocked) idx++; if (idx < list.length - 1) { idx++; load(); } else more().then(function (ok) { if (!open) return; if (ok) { idx++; load(); } else if (list.length > 1) { idx = 0; MV.toast('Volvemos al primer video de la lista', 3000); load(); } else { MV.toast('Terminó el video. Toca ▶ para verlo otra vez o elige otro', 5000); showBar(); } }); return; }
      if (a === 'prev') { if (idx > 0) { idx--; load(); } return; }
      var cv = list[idx] || {};
      if (a === 'lyrics') { MV.lyricsOpen({ title: cv.title, artist: cv.channel, src: 'yt' }); return; }
      if (a === 'addpl') { MV.plAddDialog({ kind: 'yt', id: cv.id, title: cv.title, sub: cv.channel || '', art: cv.thumb || '', url: 'yt:' + cv.id }); return; }
      if (!player || !player.getPlayerState) return;
      if (a === 'toggle') { if (player.getPlayerState() === 1) player.pauseVideo(); else player.playVideo(); }
      if (a === 'back10' || a === 'fwd10') { player.seekTo(Math.max(0, player.getCurrentTime() + (a === 'fwd10' ? 10 : -10)), true); setTimeout(prog, 200); }
    }
    function close() {
      open = false; clearInterval(progIv); progIv = null;
      try { var ls = MV.load('lastSpot', null); if (ls && ls.yt) { ls.yt = false; MV.save('lastSpot', ls); } } catch (e) {}
      pipSet();
      if (kidIv) { clearInterval(kidIv); kidIv = null; } MV.kidsSessionEnd();
      if (player && player.destroy) { try { player.destroy(); } catch (e) {} }
      player = null;
      var b = box(); b.hidden = true; b.innerHTML = ''; b.classList.remove('ui', 'ytmini');
      document.body.classList.remove('yt-open', 'yt-mini'); var wasMini = mini; mini = false;
      clearInterval(dockIv); dockIv = null; b.classList.remove('ythero', 'ytaway', 'ytc-l', 'ytc-t'); b.style.cssText = ''; autoPaused = false;
      if (view.name === 'home') setTimeout(function () { try { heroPreview(); } catch (e) {} }, 300);
      if (wasMini) return;
      setTimeout(function () { var el = document.querySelector('[data-fid="y-' + ((list[idx] || {}).id || '') + '"]'); if (el) el.focus(); else MV.focusFirst(); }, 50);
    }
    // Control remoto mientras el video está abierto: OK pausa, ◀ ▶ adelanta/atrasa, ▲ ▼ anterior/siguiente
    document.addEventListener('keydown', function (e) {
      if (!open || (MV.modalOpen && MV.modalOpen())) return;
      if (mini) { var mk = { MediaPlayPause: 'toggle', MediaTrackNext: 'next', MediaTrackPrevious: 'prev' }[e.key]; if (mk) { e.preventDefault(); act(mk); } return; }
      var sd = document.getElementById('ytSide');
      if (sd && !sd.hidden) {
        var sc = document.getElementById('ytSc');
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopImmediatePropagation(); if (sc) sc.scrollBy(0, e.key === 'ArrowDown' ? 160 : -160); return; }
        if (e.key === 'Escape' || e.key === 'GoBack' || e.key === 'BrowserBack' || e.key === 'ArrowLeft') { e.preventDefault(); e.stopImmediatePropagation(); side(false); return; }
      }
      if (e.key === 'ContextMenu' || e.key === 'Info' || e.key === 'i') { e.preventDefault(); e.stopImmediatePropagation(); act('info'); return; }
      var k = e.key, b = box();
      var media = { MediaPlayPause: 'toggle', MediaTrackNext: 'next', MediaTrackPrevious: 'prev', MediaFastForward: 'fwd10', MediaRewind: 'back10', Escape: 'mini' }[k];
      if (media) { e.preventDefault(); e.stopImmediatePropagation(); act(media); return; }
      var nav = { ArrowLeft: 1, ArrowRight: 1, ArrowUp: 1, ArrowDown: 1, Enter: 1, ' ': 1 };
      if (!nav[k]) return;
      e.preventDefault(); e.stopImmediatePropagation();
      var ae = document.activeElement, trk = b.querySelector('.ytprog .trk');
      var btns = Array.prototype.filter.call(b.querySelectorAll('.bar .ctl [data-yt]'), function (x) { return x.offsetWidth > 0; });
      var shown = b.classList.contains('ui'), inBar = shown && ae && b.contains(ae) && (ae === trk || btns.indexOf(ae) >= 0);
      var focusBtn = function (el) { if (!el) return; el.focus(); hint(el); };
      if (!inBar) {
        // Controles escondidos: ← → adelantan/atrasan 10 s; OK pausa; ↑ ↓ muestran los controles con el foco en Pausa
        if (k === 'ArrowLeft' || k === 'ArrowRight') { act(k === 'ArrowLeft' ? 'back10' : 'fwd10'); focusBtn(trk); return; }
        if (k === 'Enter' || k === ' ') { if (shown) act('toggle'); showBar(); focusBtn(b.querySelector('.bar .ctl [data-yt="toggle"]')); return; }
        showBar(); focusBtn(b.querySelector('.bar .ctl [data-yt="toggle"]')); return;
      }
      showBar();
      if (ae === trk) {
        if (k === 'ArrowLeft' || k === 'ArrowRight') { act(k === 'ArrowLeft' ? 'back10' : 'fwd10'); hint(trk); return; }
        if (k === 'Enter' || k === ' ') { act('toggle'); return; }
        if (k === 'ArrowDown') { focusBtn(b.querySelector('.bar .ctl [data-yt="toggle"]')); return; }
        return;   // ↑ no hace nada
      }
      var p = btns.indexOf(ae);
      if (k === 'ArrowLeft' || k === 'ArrowRight') { focusBtn(btns[Math.max(0, Math.min(btns.length - 1, p + (k === 'ArrowLeft' ? -1 : 1)))]); return; }
      if (k === 'ArrowUp') { focusBtn(trk); return; }
      if (k === 'ArrowDown') { b.classList.remove('ui'); clearTimeout(hideT); ae.blur(); hint(null); return; }
      if (k === 'Enter' || k === ' ') { var a = ae.dataset.yt; act(a); if (a === 'toggle' || a === 'back10' || a === 'fwd10') ae.focus(); return; }
    }, true);
    // Nombre del botón enfocado (en el TV los íconos solos no se entienden)
    function hint(el) {
      var h = document.getElementById('ytHint'); if (!h) return;
      if (!el) { h.classList.remove('on'); return; }
      var r = el.getBoundingClientRect(), br = h.parentNode.getBoundingClientRect();
      h.textContent = (el.getAttribute('aria-label') || '').replace(/\s*\(.*\)$/, '');
      h.style.left = Math.max(8, Math.min(br.width - 8, r.left - br.left + r.width / 2)) + 'px';
      h.style.top = (r.top - br.top - 40) + 'px';
      h.classList.add('on');
    }
    window.addEventListener('blur', function () { if (open) setTimeout(function () { if (document.activeElement && document.activeElement.tagName === 'IFRAME') window.focus(); }, 0); });
    return {
      isOpen: function () { return open; },
      isMini: function () { return open && mini; },
      enqueue: function (v, next) {
        if (!open) { YTP.play([v], 0); return; }
        list = list.filter(function (x, k) { return k <= idx || x.id !== v.id; });
        if (next) list.splice(idx + 1, 0, v); else list.push(v);
        var sp = box().querySelector('.bar .t span'); if (sp && list[idx + 1]) sp.textContent = (list[idx].channel || '') + ' · ' + (idx + 1) + ' de ' + list.length + ' · Sigue: ' + list[idx + 1].title.slice(0, 50);
        var sd = document.getElementById('ytSide'); if (sd && !sd.hidden && sd.dataset.mode === 'q') queuePanel();
      },
      mini: function () { setMini(true); },
      /** Abre lo último visto en el mini reproductor (en el recuadro del Inicio), en pausa en el punto donde ibas. */
      resume: function (paused) {
        var L = MV.load(MV.isKids() ? 'ytLastK' : 'ytLast', null); if (!L || !L.list || !L.list.length) return false;
        cue = { start: L.t > 5 ? L.t - 3 : 0, paused: !!paused };
        YTP.play(L.list, L.idx || 0); if (paused) setMini(true);
        return true;
      },
      play: function (l, i) {
        if (AU.current()) AU.stop();
        // Perfil infantil: el tiempo de YouTube cuenta para el límite diario; si se acaba, se cierra
        if (MV.isKids()) { MV.kidsSessionStart(); clearInterval(kidIv); kidIv = setInterval(function () { if (!open) return; if (+P.kidsLimit > 0 && MV.kidsLeft() <= 0) { close(); kidsTimeUp(); } }, 30000); }
        list = l.slice(); idx = i || 0; open = true;
        clearInterval(progIv); progIv = setInterval(prog, 500);
        // La vista previa en vivo del Inicio se apaga: dos videos a la vez hacían que el TV cerrara la app cada pocos minutos
        try { pvStop(); } catch (e) {}
        // En el TV, con el video en pantalla completa la app de atrás deja de dibujarse (menos memoria: Android cerraba la app con videos largos)
        if (MV.device.tv && !document.getElementById('ytLowMem')) { var st = document.createElement('style'); st.id = 'ytLowMem'; st.textContent = 'body.yt-open #app{visibility:hidden}body.yt-open #app *{animation-play-state:paused!important}'; document.head.appendChild(st); }
        var b = box(); b.hidden = false; b.classList.toggle('tv', !!MV.device.tv); b.classList.remove('ytmini'); mini = false; document.body.classList.remove('yt-mini'); document.body.classList.add('yt-open');
        load(); pipSet();
      },
      pause: function () { try { if (player && player.pauseVideo) player.pauseVideo(); } catch (e) {} },
      current: function () { return open ? list[idx] : null; },
      time: function () { try { return player && player.getCurrentTime ? player.getCurrentTime() : 0; } catch (e) { return 0; } },
      close: close,
      act: act,
      touch: showBar
    };
  })();

  MV.tvTabs = function (c) { return tvTabs(c); };
  function tvTabs(cur) {
    return '<div class="seg sortseg">' + [['live', 'Canales'], ['sports', 'Partidos'], ['guide', 'Guía']].map(function (t) { return '<button class="chip f' + (cur === t[0] ? ' on' : '') + '" data-act="nav" data-arg="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div>';
  }
  // ---------- Utilidades ----------
  MV.remoteTab = function () { setTab = 'remote'; };
  // ---- TV: un celular con la app pidió emparejarse → se muestra el código QR ----
  MV.remotePair = function () { if (MV.modalOpen && MV.modalOpen()) MV.closeModal(true); MV.toast('Un celular quiere conectarse como control', 4000); ACT.remoteQR(); };
  // ---- TV: accesos directos desde el control del celular ----
  MV.remoteGo = function (v) {
    if (MV.modalOpen && MV.modalOpen()) MV.closeModal(true);
    if (v === 'games' && MV.console && MV.console.open) { MV.console.open(); return; }
    if (VIEWS[v]) ACT.nav(v);
  };
  // ---- Celular: control remoto dentro de la app ----
  function rcSaved() { return MV.load('rcTv', null); }
  VIEWS.phoneRemote = function () { return top('Control remoto') + phoneRemotePanel(); };
  function phoneRemotePanel() {
    var t = rcSaved(), found = MV._rcFound;
    return '<div class="panel glass"><h2>Tu celular como control de la TV</h2><p>Con el celular y la TV en el mismo Wi-Fi: busca tu TV, toca <b>Conectar</b> y escanea el código QR que aparece en la TV. Desde el control tienes la cruceta, el teclado, el mando de juego y accesos directos a Juegos, Buscar, Enviar listas, Enviar juegos y Google Drive.</p>' +
      (t ? '<div class="btns"><button class="btn f" data-act="rcOpen" data-autofocus>' + IC.play + 'Abrir control · ' + esc(t.name || t.ip) + '</button></div>' : '') +
      '<div class="btns"><button class="btn ' + (t ? 'ghost ' : '') + 'f" data-act="rcFind"' + (t ? '' : ' data-autofocus') + '>' + IC.search + (MV._rcBusy ? 'Buscando…' : 'Buscar mi TV') + '</button><button class="btn ghost f" data-act="rcScanOnly">Escanear código QR</button></div>' +
      (A && A.castScreen ? '<div class="line"><div class="t"><b>Pantalla inalámbrica (Miracast)</b><span>Duplica la pantalla del celular en un TV que lo admita (Samsung, LG, TV Box…). En Google TV usa “Transmitir pantalla” desde la app Google Home.</span></div><button class="btn sm ghost f" data-act="castScreen">Transmitir</button></div>' : '') +
      (found ? (found.length ? found.map(function (x) { return '<div class="line"><div class="t"><b>' + esc(x.name) + '</b><span>' + esc(x.ip) + '</span></div><button class="btn sm f" data-act="rcPair" data-arg="' + esc(x.ip) + '" data-name="' + esc(x.name) + '">Conectar</button></div>'; }).join('')
        : '<p class="muted">No encontré ninguna TV. Revisa que MiVibra TV esté abierta en la TV y que los dos equipos estén en el mismo Wi-Fi.</p>') : '') +
      '</div>';
  };
  function rcConnect(url, name) {
    var m = /^http:\/\/([\d.]+):(\d+)\/?\?k=(\d{6})/.exec(String(url || '').trim());
    if (!m) { MV.toast('Ese código no es de MiVibra TV', 5000); return; }
    var t = { ip: m[1], port: m[2], key: m[3], name: name || (rcSaved() || {}).name || 'Mi TV' };
    MV.save('rcTv', t);
    A.remoteOpen('http://' + t.ip + ':' + t.port + '/?k=' + t.key + '&app=1');
    MV.rerender();
  }
  ACT.castScreen = function () { if (A && A.castScreen) A.castScreen(); };
  ACT.rcOpen = function () { var t = rcSaved(); if (t) A.remoteOpen('http://' + t.ip + ':' + (t.port || 8765) + '/?k=' + t.key + '&app=1'); };
  ACT.rcFind = function () {
    if (MV._rcBusy) return; MV._rcBusy = true; MV._rcFound = null; MV.rerender();
    MV.call('remoteFind', []).then(function (l) { MV._rcFound = l || []; })
      .catch(function (e) { MV._rcFound = []; MV.toast(e.message, 5000); })
      .then(function () { MV._rcBusy = false; MV.rerender(); });
  };
  ACT.rcPair = function (ip, el) {
    var name = el && el.getAttribute('data-name');
    MV.call('remotePairAsk', [ip]).then(function () {
      MV.toast('Mira la TV: apareció un código QR. Escanéalo.', 5000);
      return MV.call('remoteScan', []);
    }).then(function (raw) { rcConnect(raw, name); })
      .catch(function (e) { if (e.message !== 'cancelado') MV.toast(e.message, 6000); });
  };
  ACT.rcScanOnly = function () { MV.call('remoteScan', []).then(function (raw) { rcConnect(raw); }).catch(function (e) { if (e.message !== 'cancelado') MV.toast(e.message, 6000); }); };
  // ---------- Lectura: libros, mangas, cómics y revistas de tus listas ----------
  var BOOKSHELF = null;
  var BOOKV = 'all', BOOKA = '', BOOKGEN = '', BSEL = null;
  var BOOKF = 'all', BOOKLIM = 120, BOOKQ = '', BOOKG = '', WEBB = { q: '', loading: false, items: [], done: false };
  function webBookLists() { return S.lists.filter(function (l) { return l.type === 'web' && MV.listOn(l); }); }
  function bookSearchWeb(q) {
    q = (q || '').trim(); if (!q || !webBookLists().length) return;
    if (WEBB.q === q && (WEBB.loading || WEBB.done)) return;
    WEBB = { q: q, loading: true, items: [], done: false }; MV.rerender();
    MV.webBookSearch(q).then(function (r) { if (WEBB.q !== q) return; WEBB.items = r; }).catch(function () {}).then(function () { if (WEBB.q !== q) return; WEBB.loading = false; WEBB.done = true; if (view.name === 'books') { var a = document.activeElement, id = a && a.id; MV.rerender(); var n = id && document.getElementById(id); if (n) n.focus(); } });
  }
  var BOOK_ADULT = /\+18|adult|xxx|hentai|ecchi|erotic|er[oó]tic/i;
  function myBooks() { return MV.load('myBooks', []) || []; }
  // ---------- Leídos, favoritos, ocultos y colecciones comprimidas ----------
  function bookFavs() { return MV.load('bookFavs', {}) || {}; }
  function bookReadSet() { return MV.load('bookRead', {}) || {}; }
  function bookHidden() { return MV.load('bookHidden', {}) || {}; }
  function packStore() { return MV.load('packBooks', {}) || {}; }
  function bookPctOf(b) { var pr = MV.readProgress ? MV.readProgress(b.key) : null; return pr && pr.pct != null ? Math.round(pr.pct * 100) : pr && pr.total ? Math.round(((b.fmt === 'epub' ? pr.chap : pr.page) + 1) / pr.total * 100) : 0; }
  function isRead(b) { var r = bookReadSet()[b.key]; return r === 1 || (r !== 0 && bookPctOf(b) >= 97); }
  MV.bookFlags = { fav: function (k) { return !!bookFavs()[k]; }, read: function (b) { return isRead(b); } };
  function bookMeta(b) { return MV.bookShelf && MV.bookShelf.metaOf ? MV.bookShelf.metaOf(b) : null; }
  function bookAuthor(b) { var m = bookMeta(b); return String(b.author || (m && m.a) || '').trim(); }
  function bookGenres(b) { var m = bookMeta(b); return (b.genres && b.genres.length ? b.genres : (m && m.g) || []).map(function (g) { return String(g).split('/')[0].trim(); }).filter(Boolean); }
  function entryTitle(n) { n = String(n).split('/').pop(); return n.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_+]+/g, ' ').trim() || 'Libro'; }
  /** Libros de las colecciones (.zip/.rar/.7z) que ya se abrieron: cada uno se saca del comprimido al leerlo. */
  function packBooks() {
    var st = packStore(), out = [];
    Object.keys(st).forEach(function (pk) {
      var p = st[pk];
      (p.books || []).forEach(function (e) {
        var fx = (String(e[0]).match(/\.(pdf|epub|cbz|cbr|cb7)$/i) || ['', ''])[1].toLowerCase();
        var b = { key: 'pk:' + MV.hash(pk) + ':' + e[0], name: entryTitle(e[0]), group: p.name, type: 'book', fmt: fx, kind: /^cb/.test(fx) ? 'comic' : 'libro', entry: e[0], packUrl: p.url, auth: p.auth || '', packOf: pk, links: 1 };
        MV.reg[b.key] = b; out.push(b);
      });
    });
    return out;
  }
  MV.openPack = function (b) {
    if (!A || !A.bookPack) return MV.toast('Las colecciones comprimidas se abren en la app instalada');
    MV.modal('<h2>Abriendo «' + esc(b.name) + '»</h2><p class="muted">Descargando la colección para ver qué libros trae. Puede tardar si es grande.</p><div class="spinner" style="margin:18px auto"></div><p class="muted" id="pkPct" style="text-align:center">0%</p>');
    var src = MV.bookSrc ? MV.bookSrc(b) : Promise.resolve(b.url);
    src.then(function (u) { return MV.call('bookPack', [JSON.stringify({ url: u, auth: b.auth || '', ua: b.ua || '', ref: b.ref || '' })], function (p) { var e = document.getElementById('pkPct'); if (e) e.textContent = p >= 0 ? p + '%' : 'Descargando…'; }); }).then(function (d) {
      MV.closeModal(true);
      var es = (d.entries || []).slice(0, 5000);
      if (!es.length) return MV.toast('Ese comprimido no trae libros (PDF, EPUB, CBZ, CBR o CB7)', 5000);
      var st = packStore(); st[b.key] = { name: b.name, url: b.url, auth: b.auth || '', books: es.map(function (e) { return [e.name, e.size || 0]; }), at: Date.now() };
      try { MV.save('packBooks', st); } catch (e) {}
      BOOKG = b.name; BOOKF = 'all'; MV.rerender();
      MV.toast(es.length + (es.length === 1 ? ' libro' : ' libros') + ' de «' + b.name + '»', 4500);
    }).catch(function (e) { MV.closeModal(true); MV.toast(e.message || 'No se pudo abrir la colección', 5000); });
  };
  /** Saca un libro de su colección y devuelve la ruta en el equipo. */
  /** Lo último que abriste, venga de donde venga: listas, tu equipo, enlaces, la eBook Store o una colección.
      (Antes solo salían los de tus listas y los de tu equipo, y sin su portada.) Respeta borrados, +18 y perfil infantil. */
  function recentBooks() {
    var hid = bookHidden(), kids = MV.isKids && MV.isKids(), mine = {};
    myBooks().concat(MV.libreriaSaved ? MV.libreriaSaved() : []).forEach(function (b) { mine[b.key] = b; });
    return (MV.readRecent ? MV.readRecent() : []).map(function (r) {
      var b = (S.bookByKey && S.bookByKey[r.key]) || mine[r.key];
      if (!b && (r.path || r.url || r.entry)) b = { key: r.key, name: r.name, path: r.entry ? '' : r.path, url: r.entry ? '' : r.url, entry: r.entry || undefined, packUrl: r.packUrl || undefined, ua: r.ua, ref: r.ref, kind: r.kind, fmt: r.fmt || '', author: r.author || '', type: 'book', group: r.group || (r.path ? 'De tu equipo' : '') };
      if (!b || hid[b.key] || b.kind === 'pack' || BOOK_ADULT.test((b.group || '') + ' ' + b.name) || (kids && b.kind !== 'comic' && b.kind !== 'manga')) return null;
      if (!b.poster && r.poster) b.poster = r.poster;
      MV.reg[b.key] = b;
      return b;
    }).filter(Boolean);
  }
  MV.packPath = function (b) {
    var src = MV.bookSrc ? MV.bookSrc({ url: b.packUrl }) : Promise.resolve(b.packUrl);
    return src.then(function (u) { return MV.call('bookPack', [JSON.stringify({ url: u, auth: b.auth || '', entry: b.entry })]); }).then(function (d) { return d.path; });
  };
  MV.myBooks = myBooks;
  /** Recomendaciones para la ficha: mismo autor, luego mismo género, luego misma categoría. */
  MV.bookRecs = function (b, n) {
    var all = visibleBooks().filter(function (x) { return x.key !== b.key && x.kind !== 'pack' && !isRead(x); });
    var au = bookAuthor(b), ge = bookGenres(b), seen = {}, out = [];
    function add(arr) { arr.forEach(function (x) { if (out.length < n && !seen[x.key]) { seen[x.key] = 1; out.push(x); } }); }
    if (au) add(all.filter(function (x) { return bookAuthor(x) === au; }));
    if (ge.length) add(all.filter(function (x) { return bookGenres(x).some(function (g) { return ge.indexOf(g) >= 0; }); }));
    if (b.group) add(all.filter(function (x) { return x.group === b.group && x.kind === b.kind; }).slice(0, 200).sort(function () { return Math.random() - 0.5; }));
    return out;
  };
  function visibleBooks() {
    var kids = MV.isKids && MV.isKids(), have = {};
    (S.books || []).forEach(function (b) { have[b.key] = 1; });
    var mine = myBooks().concat(MV.libreriaSaved ? MV.libreriaSaved() : []).filter(function (b) { if (have[b.key]) return false; have[b.key] = 1; MV.reg[b.key] = b; return true; });
    var hid = bookHidden(), packs = packStore(), packed = packBooks();
    return (S.books || []).filter(function (b) { return !(b.kind === 'pack' && packs[b.key]); }).concat(mine, packed).filter(function (b) { return !hid[b.key]; }).filter(function (b) { var a = BOOK_ADULT.test((b.group || '') + ' ' + b.name); return !a && (!kids || b.kind === 'comic' || b.kind === 'manga'); });
  }
  var BOOK_KINDS = { manga: 'Manga', manhwa: 'Manhwa', comic: 'Cómic', libro: 'Libro', revista: 'Revista', pack: 'Colección' };
  function bookCard(b) {
    var prog = MV.readProgress ? MV.readProgress(b.key) : null, pct = prog && prog.pct != null ? Math.round(prog.pct * 100) : prog && prog.total ? Math.round(((b.fmt === 'epub' ? prog.chap : prog.page) + 1) / prog.total * 100) : 0;
    MV.reg[b.key] = b;
    return '<button class="bcard f' + (BSEL && BSEL[b.key] ? ' sel' : '') + '" style="--h:' + MV.hue(b.name) + '" data-act="' + (BSEL ? 'bookSel' : 'bookInfo') + '" data-arg="' + esc(b.key) + '">' + (BSEL ? '<i class="bchk">' + (BSEL[b.key] ? '✓' : '') + '</i>' : '') +
      (b.poster || (b.poster = (MV.bookShelf && MV.bookShelf.coverOf(b)) || (MV.bookCover && MV.bookCover(b.key))), b.poster || !MV.bookShelf || setTimeout(function () { MV.bookShelf.want(b); }, 0), '') + '<div class="bc">' + (b.poster ? '<img src="' + esc(b.poster) + '" alt="" loading="lazy" onerror="this.remove()">' : '') + '<i>' + esc(b.name) + '</i><em>' + (BOOK_KINDS[b.kind] || 'Libro') + (b.fmt ? ' · ' + esc(String(b.fmt).toUpperCase()) : '') + '</em>' +
      (pct ? '<div class="bp"><b style="width:' + pct + '%"></b></div>' : '') + '</div><b>' + esc(b.name) + '</b><span>' + esc(b.group || '') + '</span></button>';
  }
  // Mangas aparte de Lectura: Mangas = manga, manhwa y cómic; Lectura = libros, revistas y colecciones
  var MANGA_K = { manga: 1, manhwa: 1, comic: 1 }, BOOKMODE = 'libros';
  VIEWS.mangas = function () { BOOKMODE = 'manga'; if (BOOKF !== 'all' && !MANGA_K[BOOKF]) BOOKF = 'all'; return VIEWS.books(true); };
  VIEWS.books = function (fromMangas) {
    if (fromMangas !== true) { BOOKMODE = 'libros'; if (MANGA_K[BOOKF]) BOOKF = 'all'; }
    // Manga también si la categoría o la colección lo dice (lo publicado antes como «Libro»)
    var isM = function (b) { return !!MANGA_K[b.kind] || (b.kind !== 'pack' && /\b(manga|manhwa|manhua|webtoon|c[oó]mics?)\b/i.test((b.group || '') + ' ' + (b.cat || '') + ' ' + (b.category || ''))); };
    var all = visibleBooks().filter(function (b) { var m = isM(b); return BOOKMODE === 'manga' ? m : !m; }).map(function (b) { return BOOKMODE === 'manga' && !MANGA_K[b.kind] ? Object.assign(b, { kind: /manhwa|webtoon/i.test((b.group || '') + ' ' + (b.cat || '')) ? 'manhwa' : 'manga' }) : b; }), counts = {};
    all.forEach(function (b) { counts[b.kind] = (counts[b.kind] || 0) + 1; });
    var q = MV.norm ? MV.norm(BOOKQ) : BOOKQ.toLowerCase();
    var groups = {}; all.forEach(function (b) { if (BOOKF === 'all' || b.kind === BOOKF) groups[b.group || ''] = (groups[b.group || ''] || 0) + 1; });
    var gnames = Object.keys(groups).filter(Boolean).sort(function (a, b) { return groups[b] - groups[a]; });
    if (BOOKG && !groups[BOOKG]) BOOKG = '';
    var favs = bookFavs();
    var vcount = { reading: 0, read: 0, fav: 0 };
    all.forEach(function (b) { if (favs[b.key]) vcount.fav++; if (b.kind !== 'pack') { if (isRead(b)) vcount.read++; else if (bookPctOf(b) > 0) vcount.reading++; } });
    var viewOk = function (b) { return BOOKV === 'all' || (BOOKV === 'fav' ? !!favs[b.key] : BOOKV === 'read' ? b.kind !== 'pack' && isRead(b) : b.kind !== 'pack' && !isRead(b) && bookPctOf(b) > 0); };
    var list = all.filter(function (b) { return viewOk(b) && (!BOOKA || bookAuthor(b) === BOOKA) && (!BOOKGEN || bookGenres(b).indexOf(BOOKGEN) >= 0) && (!BOOKG || (b.group || '') === BOOKG) && (BOOKF === 'all' || b.kind === BOOKF) && (!q || (MV.norm ? MV.norm(b.name + ' ' + (b.group || '')) : (b.name + ' ' + b.group).toLowerCase()).indexOf(q) >= 0); });
    var rr = recentBooks();
    var tabs = [['all', 'Todo', all.length], ['manga', 'Mangas', counts.manga], ['manhwa', 'Manhwas', counts.manhwa], ['comic', 'Cómics', counts.comic], ['libro', 'Libros', counts.libro], ['revista', 'Revistas', counts.revista], ['pack', 'Colecciones', counts.pack]].filter(function (t) { return t[0] === 'all' || t[2]; });
    var webs = webBookLists(), canWeb = MV.acct.canAdd ? MV.acct.canAdd() : MV.acct.canEdit();
    // Categorías: las de tus listas/páginas; si todo viene de una sola, los géneros de los libros
    var gens = {}; if (gnames.length <= 1) all.forEach(function (b) { if (BOOKF === 'all' || b.kind === BOOKF) bookGenres(b).forEach(function (g) { gens[g] = (gens[g] || 0) + 1; }); });
    var gennames = Object.keys(gens).filter(function (g) { return gens[g] >= 2; }).sort(function (a, b) { return gens[b] - gens[a]; }).slice(0, 30);
    var html = top(BOOKMODE === 'manga' ? 'Mangas' : 'Lectura', BOOKMODE === 'manga' ? ((MV.acct.isAdmin && MV.acct.isAdmin()) ? '<button class="pill f" data-act="lbTg">' + IC.send + 'Desde Telegram</button><button class="pill f" data-act="lbFolderManga">' + IC.plus + 'Publicar carpeta</button>' : '') : '<button class="pill f" data-act="lbGo">' + IC.book + 'MiVibra eBook Store</button><button class="pill f" data-act="bookAdd">' + IC.plus + 'Agregar libros</button>'), headHtml = html;
    html += (all.length ? '<div class="booksearch"><input class="in f" id="bookQ" placeholder="' + (webs.length ? 'Buscar libro (también en tus páginas)…' : 'Buscar título o autor…') + '" value="' + esc(BOOKQ) + '" autocomplete="off" enterkeyhint="search"></div>' +
        '<div class="chips scrollx">' + tabs.map(function (t) { return '<button class="chip f' + (BOOKF === t[0] ? ' on' : '') + '" data-act="bookTab" data-arg="' + t[0] + '">' + t[1] + ' <small>' + (t[2] || 0) + '</small></button>'; }).join('') + '</div>' +
        (gnames.length > 1 ? '<div class="chips scrollx"><button class="chip f' + (!BOOKG ? ' on' : '') + '" data-act="bookGroup" data-arg="">Todas las categorías</button>' + gnames.slice(0, 80).map(function (g) { return '<button class="chip f' + (BOOKG === g ? ' on' : '') + '" data-act="bookGroup" data-arg="' + esc(g) + '">' + esc(g.replace(/^[^·]+·\s*/, '') || g) + ' <small>' + groups[g] + '</small></button>'; }).join('') + '</div>'
          : gennames.length > 1 ? '<div class="chips scrollx"><button class="chip f' + (!BOOKGEN ? ' on' : '') + '" data-act="bookFltGen" data-arg="">Todas las categorías</button>' + gennames.map(function (g) { return '<button class="chip f' + (BOOKGEN === g ? ' on' : '') + '" data-act="bookFltGen" data-arg="' + esc(g) + '">' + esc(g) + ' <small>' + gens[g] + '</small></button>'; }).join('') + '</div>' : '') +
        '<div class="chips">' + [['all', 'Todos', 0], ['reading', 'Leyendo', vcount.reading], ['read', 'Leídos', vcount.read], ['fav', 'Favoritos', vcount.fav]].map(function (t) { return '<button class="chip f' + (BOOKV === t[0] ? ' on' : '') + '" data-act="bookV" data-arg="' + t[0] + '">' + (t[0] === 'fav' ? '★ ' : t[0] === 'read' ? '✓ ' : '') + t[1] + (t[0] !== 'all' ? ' <small>' + t[2] + '</small>' : '') + '</button>'; }).join('') +
        '<button class="chip f' + (BOOKA || BOOKGEN || (BOOKG && gnames.length > 40) ? ' on' : '') + '" data-act="bookFilter">' + IC.filter.replace('<svg', '<svg width="16" height="16"') + 'Filtrar' + (BOOKA ? ': ' + esc(BOOKA) : BOOKGEN ? ': ' + esc(BOOKGEN) : BOOKG && gnames.length > 40 ? ': ' + esc(BOOKG) : '') + '</button>' +
        '<button class="chip f' + (BSEL ? ' on' : '') + '" data-act="bookSelMode">' + IC.trash.replace('<svg', '<svg width="16" height="16"') + (BSEL ? 'Cancelar selección' : 'Seleccionar para borrar') + '</button></div>' +
        (BSEL ? '<div class="panel glass" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><b style="flex:1">' + Object.keys(BSEL).length + ' seleccionados</b><button class="btn ghost sm f" data-act="bookSelAll">Seleccionar todos los que se ven</button><button class="btn danger sm f" data-act="bookSelDel"' + (Object.keys(BSEL).length ? '' : ' disabled') + '>' + IC.trash + 'Borrar</button></div>' : '') : '');
    // Búsqueda directa en tus páginas (trae también lo que subiste hace poco)
    if (webs.length && BOOKQ.trim()) {
      var have = {}; all.forEach(function (b) { have[b.url] = 1; });
      var extra = WEBB.q === BOOKQ.trim() ? WEBB.items.filter(function (b) { return !have[b.url]; }) : [];
      if (WEBB.q !== BOOKQ.trim()) html += '<div class="panel glass" style="display:flex;gap:12px;align-items:center;flex-wrap:wrap"><span class="muted" style="flex:1">¿No está aquí? Búscalo directamente en ' + esc(webs.map(function (l) { return l.name; }).join(', ')) + '.</span><button class="btn sm f" data-act="bookWebSearch">' + IC.search + 'Buscar en tus páginas</button></div>';
      else if (WEBB.loading) html += '<div class="panel glass" style="display:flex;gap:14px;align-items:center"><div class="spinner"></div><b>Buscando «' + esc(WEBB.q) + '» en tus páginas…</b></div>';
      else if (extra.length) html += '<section class="row"><h3>Encontrado en tus páginas <small>' + extra.length + '</small></h3><div class="bookgrid">' + extra.slice(0, 60).map(bookCard).join('') + '</div></section>';
      else if (WEBB.done && !list.length) html += '<p class="muted">Tampoco lo encontré en tus páginas.</p>';
    }
    // Sin libros en listas: el estante muestra lo que abriste de tu equipo
    // El estante (carrusel) muestra solo lo que estás leyendo; "Toda la biblioteca" abre la cuadrícula completa
    var reading = rr.filter(function (b) { var m = isM(b) || /\.(cbz|cbr|cb7)$/i.test(b.path || b.url || b.name || ''); return bookPctOf(b) < 99 && !isRead(b) && (BOOKMODE === 'manga' ? m : !m); });
    var filtering = BOOKQ.trim() || BOOKV !== 'all' || BOOKG || BOOKA || BOOKGEN || BOOKF !== 'all';
    var shelfList = reading;
    var shelf = !BSEL && !P.bookGrid && !filtering && MV.bookShelf && shelfList.length;
    BOOKSHELF = shelf ? shelfList : null;
    // El estante va primero, justo bajo el título; el buscador y los filtros quedan debajo
    if (shelf) html = headHtml + MV.bookShelf.html(shelfList) + html.slice(headHtml.length);
    if (!all.length && BOOKMODE === 'manga') {
      var adm = MV.acct.isAdmin && MV.acct.isAdmin();
      html += '<div class="panel glass" style="text-align:center;padding:40px 24px"><h2>Mangas y manhwas</h2><p class="muted">Aquí solo aparecen mangas, manhwas y cómics (los libros quedan en Lectura). ' + (adm ? 'Publica capítulos desde tu canal de Telegram o una carpeta de Drive, MEGA o MediaFire.' : 'Todavía no hay obras publicadas.') + '</p>' +
        (adm ? '<div class="btns" style="justify-content:center"><button class="btn f" data-act="lbTg" data-autofocus>' + IC.send + 'Desde Telegram</button><button class="btn ghost f" data-act="lbFolderManga">' + IC.plus + 'Publicar carpeta</button></div>' : '') + '</div>';
      return html;
    }
    if (!all.length) {
      html += '<div class="panel glass" style="text-align:center;padding:40px 24px"><h2>Tu biblioteca de lectura</h2><p class="muted">Ninguna de tus listas trae libros, mangas o cómics todavía. Puedes elegir varios archivos de tu equipo a la vez y quedan guardados aquí. Cuando una lista los incluya (PDF, EPUB, CBZ, CBR o CB7) aparecen aquí solos. También puedes agregar la página web donde publicas tus libros: MiVibra los encuentra y los ordena por las categorías de tu página.</p>' +
        '<div class="btns" style="justify-content:center"><button class="btn f" data-act="bookAdd" data-autofocus>' + IC.plus + 'Agregar libros</button></div></div>';
      return html;
    }
    if (shelf) { html += '<div class="btns" style="justify-content:center;margin:6px 0 18px"><button class="btn f" data-act="bookView" data-arg="grid">' + IC.grid + 'Toda la biblioteca (' + list.length + ')</button></div>'; return html; }
    if (!BSEL && !filtering && reading.length) html += '<div class="btns" style="margin:0 0 12px"><button class="btn ghost sm f" data-act="bookView" data-arg="shelf">Ver lo que estoy leyendo (' + reading.length + ')</button></div>';
    html += '<div class="bookgrid' + (BSEL ? ' selmode' : '') + '">' + list.slice(0, BOOKLIM).map(bookCard).join('') + '</div>';
    if (list.length > BOOKLIM) html += '<button class="btn ghost more f" data-act="bookMore">Ver más (' + (list.length - BOOKLIM) + ')</button>';
    if (!list.length && !(webs.length && BOOKQ.trim())) html += '<p class="muted">Nada coincide con tu búsqueda.</p>';
    return html;
  };
  ACT.bookV = function (v) { BOOKV = v; BOOKLIM = 120; MV.rerender(); };
  ACT.bookFav = function (k) {
    var f = bookFavs(); if (f[k]) delete f[k]; else f[k] = Date.now(); MV.save('bookFavs', f);
    MV.toast(f[k] ? 'Agregado a favoritos' : 'Quitado de favoritos'); MV.closeModal(true); MV.rerender();
  };
  ACT.bookRead = function (k) {
    var b = MV.reg[k] || (S.bookByKey || {})[k]; if (!b) return;
    var r = bookReadSet(), was = isRead(b); r[k] = was ? 0 : 1; MV.save('bookRead', r);
    MV.toast(was ? 'Marcado como no leído' : 'Marcado como leído'); MV.closeModal(true); MV.rerender();
  };
  /** Borrar: los libros de tu equipo y de colecciones se quitan; los de listas y enlaces se ocultan (no se borran para los demás). */
  function delBooks(keys) {
    var mine = myBooks(), st = packStore(), hid = bookHidden(), n = 0;
    keys.forEach(function (k) {
      var b = MV.reg[k] || (S.bookByKey || {})[k];
      if (mine.some(function (x) { return x.key === k; })) { mine = mine.filter(function (x) { return x.key !== k; }); n++; }
      else if (b && b.packOf && st[b.packOf]) { st[b.packOf].books = st[b.packOf].books.filter(function (e) { return e[0] !== b.entry; }); if (!st[b.packOf].books.length) delete st[b.packOf]; n++; }
      else if (b && b.kind === 'pack' && st[k]) { delete st[k]; hid[k] = Date.now(); n++; }
      else { hid[k] = Date.now(); n++; }
    });
    MV.save('myBooks', mine); try { MV.save('packBooks', st); } catch (e) {} MV.save('bookHidden', hid);
    return n;
  }
  ACT.bookDel = function (k) {
    var b = MV.reg[k] || (S.bookByKey || {})[k];
    MV.confirm('¿Borrar «' + (b ? b.name : 'este libro') + '»?', b && b.path ? 'Se quita de tu Lectura; el archivo sigue en tu equipo.' : 'Se quita de tu Lectura.', 'Borrar').then(function (ok) {
      if (!ok) return; delBooks([k]); MV.closeModal(true); MV.toast('Libro borrado'); MV.rerender();
    });
  };
  ACT.bookSelMode = function () { BSEL = BSEL ? null : {}; MV.rerender(); };
  ACT.bookSel = function (k) {
    if (!BSEL) return; if (BSEL[k]) delete BSEL[k]; else BSEL[k] = 1;
    var el = document.querySelector('.bcard[data-arg="' + (window.CSS && CSS.escape ? CSS.escape(k) : k) + '"]');
    if (el) { el.classList.toggle('sel', !!BSEL[k]); var c = el.querySelector('.bchk'); if (c) c.textContent = BSEL[k] ? '✓' : ''; }
    var bar = document.querySelector('[data-act="bookSelDel"]'), lb = bar && bar.parentNode.querySelector('b');
    if (lb) lb.textContent = Object.keys(BSEL).length + ' seleccionados';
    if (bar) bar.disabled = !Object.keys(BSEL).length;
  };
  ACT.bookSelAll = function () { Array.prototype.forEach.call(document.querySelectorAll('.bookgrid .bcard[data-arg]'), function (el) { BSEL[el.getAttribute('data-arg')] = 1; }); MV.rerender(); };
  ACT.bookSelDel = function () {
    var ks = Object.keys(BSEL || {}); if (!ks.length) return;
    MV.confirm('¿Borrar ' + ks.length + (ks.length === 1 ? ' libro?' : ' libros?'), 'Se quitan de tu Lectura. Los archivos de tu equipo no se borran.', 'Borrar').then(function (ok) {
      if (!ok) return; var n = delBooks(ks); BSEL = null; MV.toast(n + (n === 1 ? ' libro borrado' : ' libros borrados')); MV.rerender();
    });
  };
  ACT.bookFilter = function () {
    var all = visibleBooks(), au = {}, ge = {}, gr = {};
    all.forEach(function (b) { var a = bookAuthor(b); if (a) au[a] = (au[a] || 0) + 1; bookGenres(b).forEach(function (g) { ge[g] = (ge[g] || 0) + 1; }); if (b.group) gr[b.group] = (gr[b.group] || 0) + 1; });
    var chips = function (obj, act, cur, max) {
      var ks = Object.keys(obj).sort(function (a, b) { return obj[b] - obj[a] || a.localeCompare(b); }).slice(0, max);
      if (!ks.length) return '<p class="muted">Aún no hay datos (se completan a medida que se cargan las fichas).</p>';
      return '<div class="chips" style="flex-wrap:wrap"><button class="chip f' + (!cur ? ' on' : '') + '" data-act="' + act + '" data-arg="">Todos</button>' + ks.map(function (k) { return '<button class="chip f' + (cur === k ? ' on' : '') + '" data-act="' + act + '" data-arg="' + esc(k) + '">' + esc(k) + ' <small>' + obj[k] + '</small></button>'; }).join('') + '</div>';
    };
    var nh = Object.keys(bookHidden()).length;
    MV.modal('<h2>Filtrar libros</h2>' +
      '<h3 style="margin:10px 0 6px">Categorías</h3>' + chips(gr, 'bookFltG', BOOKG, 80) +
      '<h3 style="margin:14px 0 6px">Autores</h3>' + chips(au, 'bookFltA', BOOKA, 80) +
      '<h3 style="margin:14px 0 6px">Géneros</h3>' + chips(ge, 'bookFltGen', BOOKGEN, 60) +
      '<div class="btns" style="margin-top:14px"><button class="btn f" data-act="bookFltClear">Quitar filtros</button>' + (nh ? '<button class="btn ghost f" data-act="bookUnhide">Mostrar los ' + nh + ' borrados de listas</button>' : '') + '<button class="btn ghost f" data-act="confirmNo">Cerrar</button></div>');
  };
  ACT.bookFltG = function (v) { BOOKG = v || ''; BOOKLIM = 120; MV.closeModal(true); MV.rerender(); };
  ACT.bookFltA = function (v) { BOOKA = v || ''; BOOKLIM = 120; MV.closeModal(true); MV.rerender(); };
  ACT.bookFltGen = function (v) { BOOKGEN = v || ''; BOOKLIM = 120; MV.closeModal(true); MV.rerender(); };
  ACT.bookFltClear = function () { BOOKG = ''; BOOKA = ''; BOOKGEN = ''; BOOKV = 'all'; MV.closeModal(true); MV.rerender(); };
  ACT.bookUnhide = function () { MV.save('bookHidden', {}); MV.closeModal(true); MV.toast('Libros restaurados'); MV.rerender(); };
  VIEWS.books.after = function () {
    if (MV.bookShelf) MV.bookShelf.mount(BOOKSHELF || []);
    var q = document.getElementById('bookQ');
    if (q) q.addEventListener('keydown', function (e) { if (e.key === 'Enter') { MV._typedAt = Date.now(); BOOKQ = q.value; bookSearchWeb(q.value); } });
    if (q) q.addEventListener('input', function () { clearTimeout(q.t); q.t = setTimeout(function () { BOOKQ = q.value; BOOKLIM = 120; MV.rerender(); var n = document.getElementById('bookQ'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, 350); });
  };

  VIEWS.utils = function () {
    // Organizadas por secciones, con tarjetas compactas (ícono + nombre + una línea)
    var U = {}; UTILS.forEach(function (u) { U[u[0]] = u; });
    var n = 0;
    function t(act, arg, ic, name, sub, fid, extra) { return '<button class="utile glass f" data-act="' + act + '"' + (arg ? ' data-arg="' + arg + '"' : '') + ' data-fid="u-' + fid + '"' + (extra || '') + ' style="animation-delay:' + (n++) * 0.03 + 's"><span class="uic">' + ic + '</span><span class="ut"><b>' + name + '</b><span>' + sub + '</span></span></button>'; }
    function u(id) { var x = U[id]; return x ? t('nav', x[0], IC[x[2]], x[1], x[3], x[0]) : ''; }
    function sec(title, tiles) { tiles = tiles.filter(Boolean); return tiles.length ? '<h3 class="usec">' + title + '</h3><div class="utilgrid">' + tiles.join('') + '</div>' : ''; }
    var frz = (MV.load('freezes', []) || []).length;
    var diag = (frz ? t('freezeLog', '', IC.diag, 'Trabas registradas', frz + ' veces la app dejó de responder · mándame esta lista', 'frz') : '') + t('openDiag', '', IC.settings, MV.device.desktop ? 'Soporte MiVibra PC' : MV.device.tv ? 'Soporte MiVibra · TV box' : 'Diagnóstico MiVibra', MV.device.desktop ? 'Diagnóstico, limpieza y optimización' : 'Revisa y mejora tu equipo', 'diag');
    return top('Utilidades') +
      sec('Música y audio', [u('music'), u('podcast'), u('radio')]) +
      sec('Videos y en vivo', [u('youtube'), t('nav', 'party', IC.chat || IC.play, 'Fiesta', MV.party && MV.party.on ? 'Sala ' + MV.party.code + ' · ver juntos' : 'Ver juntos con amigos, chat y voz', 'party'), t('nav', 'streams', IC.play, 'Twitch y Kick', 'Transmisiones en vivo aquí mismo', 'streams'), u('telegram')]) +
      sec('Juegos, lectura y cursos', [u('games'), u('books'), u('cursos'), t('nav', 'achievements', IC.trophy, 'Logros', MV.ach ? 'Nivel ' + MV.ach.level().n + ' · ' + MV.ach.level().title : 'Tu nivel y medallas', 'ach')]) +
      sec('Herramientas', [u('browser'),
        A && A.remoteFind && !(MV.device && MV.device.tv) ? t('nav', 'phoneRemote', IC.phone, 'Control de la TV', 'Usa este celular como control', 'phremote') : '',
        t('go', 'settings', IC.phone, 'Celular como control', 'Control remoto y mando de juegos', 'remote', ' onclick="MV.remoteTab&&MV.remoteTab()"'),
        diag, t('adultOpen', '', IC.lock, '+18', MV.adultOk() ? 'Desbloqueado' : 'Protegido con PIN', 'adult')]);
  };

  // ---------- Twitch y Kick dentro de MiVibra (reproductores oficiales incrustados) ----------
  var STREAM = { tab: 'twitch' };
  var STREAM_SUGGEST = {
    twitch: [['ibai', 'Ibai'], ['auronplay', 'AuronPlay'], ['elmariana', 'El Mariana'], ['rubius', 'Rubius'], ['juansguarnizo', 'JuanSGuarnizo'], ['illojuan', 'IlloJuan'], ['thegrefg', 'TheGrefg'], ['spreen', 'Spreen'], ['elxokas', 'ElXokas'], ['quackity', 'Quackity'], ['rivers_gg', 'Rivers'], ['moistcr1tikal', 'MoistCr1TiKaL']],
    kick: [['westcol', 'Westcol'], ['elzeein', 'ElZeein'], ['coscu', 'Coscu'], ['roshtein', 'Roshtein'], ['adinross', 'Adin Ross'], ['xqc', 'xQc'], ['amouranth', 'Amouranth'], ['trainwreckstv', 'Trainwreck']]
  };
  function streamFavs() { return MV.load('streamFavs', { twitch: [], kick: [] }); }
  function streamUrl(tab, ch) {
    ch = encodeURIComponent(String(ch).trim().toLowerCase().replace(/^@/, '').replace(/^https?:\/\/(www\.)?(twitch\.tv|kick\.com)\//, '').split(/[/?#]/)[0]);
    return tab === 'kick' ? 'https://player.kick.com/' + ch + '?autoplay=true&muted=false'
      : 'https://player.twitch.tv/?channel=' + ch + '&parent=' + location.hostname + '&autoplay=true&muted=false';
  }
  var streamBox = null;
  MV.streamOpen = function () { return !!(streamBox && streamBox.isConnected); };
  var barT = null;
  function streamBarShow() {
    if (!streamBox) return;
    streamBox.classList.remove('hidebar');
    clearTimeout(barT);
    barT = setTimeout(function () { if (streamBox) streamBox.classList.add('hidebar'); }, 3500);
  }
  MV.streamKey = function () { if (!MV.streamOpen()) return false; var hidden = streamBox.classList.contains('hidebar'); streamBarShow(); return hidden; };
  MV.streamClose = function () { clearTimeout(barT); if (streamBox) { streamBox.remove(); streamBox = null; } pipSet(); if (view.name === 'home') MV.rerender(); MV.focusFirst(); };
  function streamPlay(tab, ch) {
    if (!ch) return;
    if (MV.ytPlayer && MV.ytPlayer.isOpen()) MV.ytPlayer.close();   // Twitch o Kick reemplaza a YouTube en el recuadro del Inicio
    MV.save('streamLast', { tab: tab, ch: String(ch).trim().toLowerCase().replace(/^@/, ''), ts: Date.now() });
    stopHeroPreview();
    if (AU.current()) AU.stop();
    if (streamBox) streamBox.remove();
    streamBox = document.createElement('div');
    streamBox.className = 'streambox';
    streamBox.innerHTML = '<iframe src="' + esc(streamUrl(tab, ch)) + '" allow="autoplay; fullscreen; encrypted-media" allowfullscreen></iframe>' +
      '<div class="streambar"><b>' + esc(ch) + ' · ' + (tab === 'kick' ? 'Kick' : 'Twitch') + '</b><button class="btn ghost sm f" data-act="streamFav" data-arg="' + esc(tab + ':' + ch) + '">' + IC.star + 'Guardar canal</button><button class="btn sm f" data-act="streamClose" data-autofocus>' + IC.close + 'Cerrar</button></div>';
    document.body.appendChild(streamBox);
    var b = streamBox.querySelector('[data-autofocus]'); if (b) b.focus();
    ['mousemove', 'touchstart', 'pointerdown'].forEach(function (ev) { streamBox.addEventListener(ev, streamBarShow, { passive: true }); });
    streamBarShow(); pipSet();
  }
  // Canales en vivo ahora (APIs oficiales con las claves del administrador)
  var LIVE = { tok: {}, data: {}, at: {}, loading: {}, err: {}, lang: 'es' };
  MV.streamReset = function () { LIVE.tok = {}; LIVE.data = {}; LIVE.at = {}; LIVE.err = {}; };
  function postForm(url, body) {
    if (MV.native) return MV.call('httpPost', [url, body, 'application/x-www-form-urlencoded']).then(function (d) { return JSON.parse(d.text || '{}'); });
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body }).then(function (r) { return r.json(); });
  }
  function liveToken(tab) {
    var k = P.streamKeys || {}, id = tab === 'kick' ? k.kickId : k.twitchId, sec = tab === 'kick' ? k.kickSecret : k.twitchSecret;
    if (!id || !sec) return Promise.reject(new Error('nokey'));
    var t = LIVE.tok[tab]; if (t && t.exp > Date.now()) return Promise.resolve(t.v);
    var url = tab === 'kick' ? 'https://id.kick.com/oauth/token' : 'https://id.twitch.tv/oauth2/token';
    return postForm(url, 'grant_type=client_credentials&client_id=' + encodeURIComponent(id) + '&client_secret=' + encodeURIComponent(sec)).then(function (j) {
      if (!j.access_token) throw new Error(j.message || j.error_description || j.error || 'Clave rechazada');
      LIVE.tok[tab] = { v: j.access_token, exp: Date.now() + Math.max(60, (j.expires_in || 3600) - 120) * 1000 };
      return j.access_token;
    });
  }
  function liveHasKey(tab) { var k = P.streamKeys || {}; return tab === 'kick' ? !!(k.kickId && k.kickSecret) : !!(k.twitchId && k.twitchSecret); }
  function loadLive(tab) {
    var key = tab + '|' + LIVE.lang;
    if (LIVE.loading[key] || (LIVE.data[key] && Date.now() - LIVE.at[key] < 120000) || !liveHasKey(tab)) return;
    LIVE.loading[key] = true; delete LIVE.err[key];
    var k = P.streamKeys || {}, es = LIVE.lang === 'es';
    liveToken(tab).then(function (tok) {
      if (tab === 'kick') {
        return MV.getText('https://api.kick.com/public/v1/livestreams?limit=60&sort=viewer_count' + (es ? '&language=es' : ''), { Authorization: 'Bearer ' + tok, Accept: 'application/json' }).then(function (t) {
          return (JSON.parse(t).data || []).map(function (s) {
            var ch = s.slug || (s.channel && s.channel.slug) || '';
            return ch ? { ch: ch, name: s.username || s.slug, title: s.stream_title || s.title || '', viewers: s.viewer_count || 0, thumb: typeof s.thumbnail === 'string' ? s.thumbnail : (s.thumbnail && s.thumbnail.url) || s.profile_picture || '', game: (s.category && s.category.name) || '' } : null;
          }).filter(Boolean);
        });
      }
      return MV.getText('https://api.twitch.tv/helix/streams?first=60' + (es ? '&language=es' : ''), { 'Client-Id': k.twitchId, Authorization: 'Bearer ' + tok }).then(function (t) {
        return (JSON.parse(t).data || []).map(function (s) {
          return { ch: s.user_login, name: s.user_name || s.user_login, title: s.title || '', viewers: s.viewer_count || 0, thumb: (s.thumbnail_url || '').replace('{width}', '440').replace('{height}', '248'), game: s.game_name || '' };
        });
      });
    }).then(function (list) {
      list.sort(function (a, b) { return b.viewers - a.viewers; });
      LIVE.data[key] = list; LIVE.at[key] = Date.now();
    }).catch(function (e) { LIVE.err[key] = e.message === 'nokey' ? '' : (e.message || 'Error'); LIVE.data[key] = LIVE.data[key] || []; LIVE.at[key] = Date.now(); })
      .then(function () { LIVE.loading[key] = false; if (view.name === 'streams' && !MV.streamOpen()) MV.rerender(); });
  }
  function fmtViewers(n) { return n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1).replace('.0', '') + ' mil' : String(n); }
  function liveHtml(tab) {
    var name = tab === 'kick' ? 'Kick' : 'Twitch';
    var head = '<div style="display:flex;align-items:center;gap:12px;margin:14px 0 8px;flex-wrap:wrap"><h3 style="margin:0">En vivo ahora en ' + name + '</h3><div class="chips" style="margin:0">' +
      [['es', 'Español'], ['all', 'Todos']].map(function (l) { return '<button class="chip f' + (LIVE.lang === l[0] ? ' on' : '') + '" data-act="liveLang" data-arg="' + l[0] + '">' + l[1] + '</button>'; }).join('') + '</div></div>';
    if (!liveHasKey(tab)) {
      return '<h3 style="margin:14px 0 8px">En vivo ahora</h3><div class="panel glass"><p class="muted" style="margin:0">Para ver aquí los canales que están transmitiendo ahora, el administrador debe poner las claves gratuitas de ' + name + ' en Ajustes › Sinopsis y carátulas.</p>' +
        (MV.acct.canEdit() ? '<div class="btns"><button class="btn ghost sm f" data-act="ytKeySetup">Configurar claves</button></div>' : '') + '</div>';
    }
    var key = tab + '|' + LIVE.lang, list = LIVE.data[key];
    loadLive(tab);
    if (!list) return head + '<div class="panel glass" style="display:flex;gap:14px;align-items:center"><div class="spinner"></div><b>Buscando canales en vivo…</b></div>';
    if (LIVE.err[key]) return head + '<div class="panel glass"><p>' + name + ' respondió: ' + esc(LIVE.err[key]) + '</p><p class="muted" style="font-size:13px">Revisa el Client ID y el Client Secret en Ajustes.</p></div>';
    if (!list.length) return head + '<div class="empty glass"><p class="muted">No hay canales en vivo con este filtro.</p></div>';
    return head + '<div class="vgrid">' + list.map(function (v, i) {
      return '<button class="vcard f" data-act="streamGo" data-arg="' + esc(tab + ':' + v.ch) + '" data-fid="lv-' + esc(v.ch) + '" style="animation-delay:' + Math.min(i, 12) * 0.03 + 's"><div class="th">' + (v.thumb ? '<img loading="lazy" src="' + esc(v.thumb) + '" alt="" onerror="this.remove()">' : '') +
        '<span class="tag">EN VIVO · ' + fmtViewers(v.viewers) + '</span></div><b>' + esc(v.title || v.name) + '</b><span>' + esc(v.name) + (v.game ? ' · ' + esc(v.game) : '') + '</span></button>';
    }).join('') + '</div>';
  }
  VIEWS.streams = function () {
    var tab = STREAM.tab, favs = streamFavs()[tab] || [];
    var chip = function (ch, label) { return '<button class="chip f" data-act="streamGo" data-arg="' + esc(tab + ':' + ch) + '">' + esc(label || ch) + '</button>'; };
    return top('Twitch y Kick') + '<div class="chips">' + [['twitch', 'Twitch'], ['kick', 'Kick']].map(function (t) { return '<button class="chip f' + (tab === t[0] ? ' on' : '') + '" data-act="streamTab" data-arg="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div>' +
      '<div style="display:flex;gap:10px;margin:6px 0 10px;flex-wrap:wrap"><input class="in f" id="streamIn" placeholder="Nombre del canal (ej: ' + (tab === 'kick' ? 'westcol' : 'ibai') + ')" style="flex:1;min-width:220px" autocomplete="off" enterkeyhint="go"' + (MV.device.tv ? ' inputmode="none"' : '') + '><button class="btn f" data-act="streamOpenIn">' + IC.play + 'Ver en vivo</button></div>' +
      (MV.device.tv ? tvKbd('streamIn', false) : '') +
      (favs.length ? '<h3 style="margin:8px 0">Tus canales</h3><div class="chips">' + favs.map(function (c) { return chip(c) + '<button class="chip f" data-act="streamUnfav" data-arg="' + esc(tab + ':' + c) + '" aria-label="Quitar">' + IC.close + '</button>'; }).join('') + '</div>' : '') +
      liveHtml(tab) +
      '<h3 style="margin:14px 0 8px">Canales populares</h3><div class="chips">' + STREAM_SUGGEST[tab].map(function (c) { return chip(c[0], c[1]); }).join('') + '</div>' +
      '<p class="muted" style="font-size:13px;margin-top:16px">Se ve con el reproductor oficial de ' + (tab === 'kick' ? 'Kick' : 'Twitch') + ' dentro de MiVibra. Si el canal no está en vivo, aparece su pantalla de "desconectado". Atrás o Cerrar vuelve aquí.</p>' +
      '<div class="btns"><button class="btn ghost f" data-act="streamBrowse">Explorar ' + (tab === 'kick' ? 'Kick' : 'Twitch') + ' en el navegador de la app</button></div>';
  };
  VIEWS.streams.after = function () { var i = document.getElementById('streamIn'); if (i) i.addEventListener('keydown', function (e) { if (e.key === 'Enter') { MV._typedAt = Date.now(); ACT.streamOpenIn(); } }); };

  // ---------- Mis páginas: videos encontrados en páginas web propias ----------
  var webCat = '';
  VIEWS.webvids = function () {
    var vids = MV.visible(S.items.filter(function (i) { return i.type === 'video'; }));
    var head = top('Mis páginas', MV.acct.canEdit() ? '<button class="pill f" data-act="webAdd">' + IC.plus + 'Agregar página</button>' : '');
    if (!vids.length) return head + '<div class="empty glass"><h2>Tus videos aquí</h2><p class="muted">Agrega la dirección de tu página web y MiVibra busca sus videos (MP4, YouTube, Vimeo…) y los ordena por las secciones de tu página.</p>' + (MV.acct.canEdit() ? '<div class="btns" style="justify-content:center"><button class="btn f" data-act="webAdd" data-autofocus>' + IC.plus + 'Agregar página</button></div>' : '') + '</div>';
    var groups = {}, order = [];
    vids.forEach(function (v) { var g = v.group || 'Videos'; if (!groups[g]) { groups[g] = []; order.push(g); } groups[g].push(v); });
    // "En emisión" (series que actualizas) primero; dentro de cada categoría, las series con más videos y lo más nuevo arriba
    order.sort(function (a, b) { var ea = /emisi[oó]n|en vivo|nuevo|reciente/i.test(a) ? 0 : 1, eb = /emisi[oó]n|en vivo|nuevo|reciente/i.test(b) ? 0 : 1; return ea - eb; });
    if (webCat && !groups[webCat]) webCat = '';
    var chipsH = order.length > 1 ? '<div class="chips"><button class="chip f' + (!webCat ? ' on' : '') + '" data-act="webCat" data-arg="">Todo <small>' + vids.length + '</small></button>' + order.map(function (g) { return '<button class="chip f' + (webCat === g ? ' on' : '') + '" data-act="webCat" data-arg="' + esc(g) + '">' + esc(g.replace(/^[^·]+·\s*/, '') || g) + ' <small>' + groups[g].length + '</small></button>'; }).join('') + '</div>' : '';
    var vc = function (v, i) { reg(v); var n = (v.eps || []).length; return '<button class="vcard f" data-act="' + (n ? 'webSeries' : 'webPlay') + '" data-key="' + esc(v.key) + '" data-fid="w-' + MV.hash(v.key) + '" style="animation-delay:' + Math.min(i, 12) * 0.03 + 's"><div class="th">' + (v.poster ? '<img loading="lazy" src="' + esc(v.poster) + '" alt="" onerror="this.remove()">' : '') + (n ? '<span class="tag" style="background:var(--accent)">SERIE · ' + n + ' VIDEOS</span>' : '') + '</div><b>' + esc(v.name) + '</b><span>' + esc((v.group || '').replace(/^[^·]+·\s*/, '')) + '</span></button>'; };
    if (webCat) return head + chipsH + '<div class="vgrid">' + groups[webCat].map(vc).join('') + '</div>';
    return head + chipsH + order.map(function (g) { return '<section class="row"><h3>' + esc(g.replace(/^[^·]+·\s*/, '') || g) + ' <small>' + groups[g].length + '</small></h3><div class="vgrid">' + groups[g].slice(0, 40).map(vc).join('') + '</div>' + (groups[g].length > 40 ? '<button class="btn ghost sm f" data-act="webCat" data-arg="' + esc(g) + '">Ver los ' + groups[g].length + '</button>' : '') + '</section>'; }).join('');
  };
  /** Serie de videos de tu página: sus capítulos en orden (se actualiza cada hora con los nuevos). */
  VIEWS.webseries = function (key) {
    var s = S.byKey[key] || MV.reg[key];
    if (!s) return top('Serie') + '<div class="empty glass"><p class="muted">Esta serie ya no está en tu página.</p></div>';
    var eps = s.eps || [];
    return top(s.name) + (s.plot ? '<p class="muted" style="margin:0 0 12px;max-width:760px">' + esc(s.plot) + '</p>' : '') +
      '<div class="btns" style="margin:0 0 14px"><button class="btn f" data-act="webEp" data-key="' + esc(key) + '" data-arg="0" data-autofocus>' + IC.play + 'Ver desde el primero</button>' + (eps.length > 1 ? '<button class="btn ghost f" data-act="webEp" data-key="' + esc(key) + '" data-arg="' + (eps.length - 1) + '">Ver el último</button>' : '') + '</div>' +
      '<div class="vgrid">' + eps.map(function (e, i) { return '<button class="vcard f" data-act="webEp" data-key="' + esc(key) + '" data-arg="' + i + '" data-fid="we-' + i + '"><div class="th">' + (e.img || s.poster ? '<img loading="lazy" src="' + esc(e.img || s.poster) + '" alt="" onerror="this.remove()">' : '') + '<span class="tag" style="background:rgba(0,0,0,.7)">' + (i + 1) + '</span></div><b>' + esc(e.title) + '</b>' + (e.desc ? '<span>' + esc(e.desc.slice(0, 80)) + '</span>' : '') + '</button>'; }).join('') + '</div>';
  };
  /** Reproduce un video de página: YouTube en su reproductor, Vimeo y similares en su reproductor incrustado, y archivos en el reproductor de la app. */
  MV.playWebVideo = function (v) {
    if (!v) return;
    if (v.yt || v.embed) try { MV.recordPlay(v, { position: 0, duration: 0 }); } catch (e) {}
    if (v.yt) { YTP.play([{ id: v.yt, title: v.name, channel: (v.group || '').replace(/^[^·]+·\s*/, ''), thumb: v.poster }], 0); return; }
    if (v.embed) { embedPlay(v.embed, v.name); return; }
    launch({ queue: [q(v)], index: 0, live: false, startMs: 0 }, { item: v });
  };
  function embedPlay(url, title) {
    if (streamBox) streamBox.remove();
    streamBox = document.createElement('div'); streamBox.className = 'streambox';
    streamBox.innerHTML = '<iframe src="' + esc(url) + '" allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowfullscreen></iframe><div class="streambar"><b>' + esc(title || '') + '</b><button class="btn sm f" data-act="streamClose" data-autofocus>' + IC.close + 'Cerrar</button></div>';
    document.body.appendChild(streamBox);
    var b = streamBox.querySelector('[data-autofocus]'); if (b) b.focus();
    ['mousemove', 'touchstart', 'pointerdown'].forEach(function (ev) { streamBox.addEventListener(ev, streamBarShow, { passive: true }); });
    streamBarShow(); pipSet();
  }

  // ---------- Navegador ----------
  var BROWSER_SITES = [['Google', 'https://www.google.com'], ['YouTube', 'https://m.youtube.com'], ['Wikipedia', 'https://es.wikipedia.org'], ['Noticias', 'https://news.google.com/?hl=es-419&gl=CO&ceid=CO:es-419'], ['El Tiempo', 'https://www.eltiempo.com'], ['Clima', 'https://www.google.com/search?q=clima'], ['Mapas', 'https://www.google.com/maps'], ['Fútbol', 'https://www.google.com/search?q=resultados+futbol']];
  function openBrowser(url) {
    if (AU.current()) AU.stop();
    if (A && A.openBrowser) A.openBrowser(url || ''); else window.open(url || 'https://www.google.com', '_blank');
  }
  VIEWS.browser = function () {
    var brave = !A || hasApp('brave');
    return top('Navegador') +
      '<div class="searchbar glass">' + IC.search + '<input class="in f" id="webIn" placeholder="Buscar en Google o escribir una dirección" autocomplete="off" enterkeyhint="go" inputmode="url" data-autofocus><button class="btn f" data-act="webGo">Ir</button></div>' +
      '<div class="apps" style="margin-bottom:18px"><button class="apptile glass f" data-act="webOpen" data-arg=""><b>Navegador MiVibra</b><span>Pantalla completa · bloqueador de anuncios · cursor con el control</span></button>' +
      '<button class="apptile glass f" data-act="openApp" data-arg="brave"><b>Brave</b><span>' + (brave ? 'Abrir Brave' : 'Instalar Brave desde la tienda') + '</span></button></div>' +
      '<h3 style="margin:6px 0 10px">Accesos rápidos</h3><div class="apps">' + BROWSER_SITES.map(function (x) { return '<button class="apptile glass f" data-act="webOpen" data-arg="' + esc(x[1]) + '"><b>' + esc(x[0]) + '</b><span>' + esc(x[1].replace(/^https?:\/\/(www\.|m\.)?/, '').split('/')[0]) + '</span></button>'; }).join('') + '</div>' +
      '<p class="muted" style="margin-top:16px;font-size:13px">' + (MV.device.tv ? 'En la TV: las flechas mueven el cursor y OK hace clic. MENÚ muestra la barra (dirección, favoritos, bloqueador de anuncios, modo escritorio y cursor). Atrás vuelve a la página anterior.' : 'Toca para ver cuántos anuncios se bloquearon o desactivar el bloqueador en una página que no cargue bien.') + '</p>';
  };
  VIEWS.browser.after = function () { var i = document.getElementById('webIn'); if (i) i.addEventListener('keydown', function (e) { if (e.key === 'Enter') ACT.webGo(); }); };

  // ---------- Radio (directorio abierto Radio Browser) ----------
  var RB_HOSTS = ['https://de1.api.radio-browser.info', 'https://de2.api.radio-browser.info', 'https://fi1.api.radio-browser.info', 'https://nl1.api.radio-browser.info'], rbI = 0;
  function RB() { return RB_HOSTS[rbI % RB_HOSTS.length] + '/json'; }
  function rbGet(path) {
    var tries = 0;
    function go() {
      return MV.getText(RB() + path).then(function (t) { return JSON.parse(t); }).catch(function (e) { if (++tries < RB_HOSTS.length) { rbI++; return go(); } throw e; });
    }
    return go();
  }
  var RADIO = { scope: 'CO', tag: '', q: '', list: null, loading: false, key: '', error: '' };
  var RADIO_SCOPES = [['CO', 'Colombia'], ['MX', 'México'], ['AR', 'Argentina'], ['ES', 'España'], ['US', 'Estados Unidos'], ['VE', 'Venezuela'], ['PE', 'Perú'], ['CL', 'Chile'], ['EC', 'Ecuador'], ['', 'Todo el mundo'], ['fav', '★ Favoritas']];
  var RADIO_TAGS = [['', 'Todas'], ['news', 'Noticias'], ['salsa', 'Salsa'], ['vallenato', 'Vallenato'], ['reggaeton', 'Reggaetón'], ['tropical', 'Tropical'], ['pop', 'Pop'], ['rock', 'Rock'], ['romantic', 'Románticas'], ['christian', 'Cristianas'], ['classical', 'Clásica'], ['jazz', 'Jazz'], ['electronic', 'Electrónica'], ['sports', 'Deportes'], ['talk', 'Hablada']];
  function radioFavs() { return MV.load('radioFavs', []); }
  function stToItem(s) {
    return { kind: 'radio', uuid: s.stationuuid, title: (s.name || '').trim(), url: s.url_resolved || s.url, art: s.favicon || '', sub: [s.country, (s.tags || '').split(',').slice(0, 2).join(', ')].filter(Boolean).join(' · '), hls: !!s.hls };
  }
  function loadRadio() {
    var key = RADIO.scope + '|' + RADIO.tag + '|' + RADIO.q;
    if (RADIO.scope === 'fav') { RADIO.list = radioFavs(); RADIO.key = key; return; }
    if (RADIO.key === key || RADIO.loading) return;
    RADIO.loading = true; RADIO.error = '';
    var qs = '/stations/search?hidebroken=true&order=clickcount&reverse=true&limit=120' + (RADIO.scope ? '&countrycode=' + RADIO.scope : '') + (RADIO.tag ? '&tag=' + encodeURIComponent(RADIO.tag) : '') + (RADIO.q ? '&name=' + encodeURIComponent(RADIO.q) : '');
    rbGet(qs).then(function (arr) {
      var seen = {};
      RADIO.list = arr.filter(function (s) { var k = (s.name || '').trim().toLowerCase(); if (!k || seen[k] || !(s.url_resolved || s.url)) return false; seen[k] = 1; return true; }).map(stToItem);
    }).catch(function (e) { RADIO.list = []; RADIO.error = e.message; }).then(function () {
      RADIO.loading = false; RADIO.key = key;
      if (view.name === 'radio') MV.rerender();
    });
  }
  VIEWS.radio = function () {
    loadRadio();
    var favSet = {}; radioFavs().forEach(function (f) { favSet[f.url] = 1; });
    var cur = AU.current();
    var html = top('Radio') + '<div class="chips">' + RADIO_SCOPES.map(function (c) { return '<button class="chip f' + (RADIO.scope === c[0] ? ' on' : '') + '" data-act="radioScope" data-arg="' + c[0] + '">' + esc(c[1]) + '</button>'; }).join('') + '</div>' +
      (RADIO.scope !== 'fav' ? '<div class="chips">' + RADIO_TAGS.map(function (c) { return '<button class="chip f' + (RADIO.tag === c[0] ? ' on' : '') + '" data-act="radioTag" data-arg="' + c[0] + '">' + esc(c[1]) + '</button>'; }).join('') + '</div>' +
        '<div style="display:flex;gap:10px;margin:4px 0 16px;flex-wrap:wrap"><input class="in f" id="radioIn" value="' + esc(RADIO.q) + '" placeholder="Buscar emisora (ej. Caracol, Tropicana, La Mega)" style="flex:1;min-width:220px" autocomplete="off" enterkeyhint="search"><button class="btn f" data-act="radioSearch">' + IC.search + 'Buscar</button></div>' : '');
    if (RADIO.loading && !RADIO.list) return html + '<div class="panel glass" style="display:flex;gap:14px;align-items:center"><div class="spinner"></div><b>Buscando emisoras…</b></div>';
    var list = RADIO.list || [];
    if (!list.length) return html + '<div class="empty glass"><p class="muted">' + (RADIO.error ? 'No se pudo conectar con el directorio de radios.' : RADIO.scope === 'fav' ? 'Aún no tienes emisoras favoritas. Mantén presionada una emisora o usa la estrella.' : 'No encontré emisoras con ese filtro.') + '</p></div>';
    MV._radioList = list;
    return html + '<div class="stations">' + list.slice(0, limits.radio || 60).map(function (s, i) {
      var on = cur && cur.url === s.url;
      return '<div class="station glass' + (on ? ' on' : '') + '"><button class="f play" data-act="radioPlay" data-arg="' + i + '" data-fid="r-' + MV.hash(s.url) + '"><div class="logo" style="--h:' + MV.hue(s.title) + '">' + (s.art ? '<img loading="lazy" src="' + esc(s.art) + '" alt="" onerror="this.remove()">' : '') + '<i>' + esc(MV.mono(s.title)) + '</i></div><div class="t"><b>' + esc(s.title) + '</b><span>' + esc(s.sub) + '</span></div></button>' +
        '<button class="iconbtn f' + (favSet[s.url] ? ' on' : '') + '" data-act="radioFav" data-arg="' + i + '" aria-label="Favorita">' + IC.star + '</button></div>';
    }).join('') + '</div>' + (list.length > (limits.radio || 60) ? '<button class="btn ghost more f" data-act="more" data-arg="radio">Ver más (' + (list.length - (limits.radio || 60)) + ')</button>' : '') +
      '<p class="muted" style="font-size:12px;margin-top:16px">Emisoras del directorio abierto radio-browser.info. Las transmiten las propias emisoras.</p>';
  };
  VIEWS.radio.after = function () { var i = document.getElementById('radioIn'); if (i) i.addEventListener('keydown', function (e) { if (e.key === 'Enter') ACT.radioSearch(); }); };

  // ---------- Música ----------
  var MUSIC = { tab: 'mivibra', local: null, scanning: false, genre: '', q: '', aud: null, audKey: '', audLoading: false, host: '' };

  // ---------- Ecualizador (Mi música y Música libre: YouTube Music no deja modificar su sonido) ----------
  var EQ_BANDS = [60, 230, 910, 3600, 14000];
  var EQ_NAMES = ['Graves', 'Bajos', 'Medios', 'Altos', 'Agudos'];
  var EQ_PRESETS = [['normal', 'Normal', [0, 0, 0, 0, 0]], ['bajos', 'Más bajos', [6, 4, 0, -1, -1]], ['voces', 'Voces', [-2, 0, 4, 3, 0]], ['rock', 'Rock', [4, 2, -1, 2, 4]], ['pop', 'Pop', [-1, 2, 4, 2, -1]], ['electro', 'Electrónica', [5, 3, 0, 2, 4]], ['clasica', 'Clásica', [3, 1, 0, 1, 3]], ['agudos', 'Más agudos', [-1, -1, 0, 3, 6]], ['noche', 'Volumen bajo', [5, 2, 0, 2, 4]]];
  function eqState() { if (!P.eq) P.eq = { on: false, preset: 'normal', g: [0, 0, 0, 0, 0] }; return P.eq; }
  function eqHtml() {
    var e = eqState(), flat = (e.g || []).every(function (v) { return !+v; });
    return '<h2 style="margin-bottom:2px">Ecualizador</h2><p class="muted" style="margin:0 0 12px;font-size:13px">Mi música y Música libre (YouTube Music no lo permite).</p>' +
      '<div class="eqtop"><button class="toggle f' + (e.on ? ' on' : '') + '" data-act="eqToggle" aria-label="Encender ecualizador" data-autofocus></button><b>' + (e.on ? 'Encendido' : 'Apagado') + '</b>' +
      '<button class="btn ghost sm f" data-act="eqReset"' + (flat ? ' disabled' : '') + '>Restablecer</button></div>' +
      '<div class="chips eqpre">' + EQ_PRESETS.map(function (p) { return '<button class="chip f' + (e.preset === p[0] ? ' on' : '') + '" data-act="eqPreset" data-arg="' + p[0] + '">' + p[1] + '</button>'; }).join('') + '</div>' +
      '<div class="eqbands' + (e.on ? '' : ' off') + '">' + EQ_BANDS.map(function (f, i) {
        var v = +e.g[i] || 0, h = Math.abs(v) / 12 * 50;
        return '<div class="eqb"><button class="eqbtn f" data-act="eqBand" data-arg="' + i + ':1" aria-label="Subir ' + EQ_NAMES[i] + '">+</button>' +
          '<div class="eqbar"><i style="height:' + h + '%;' + (v >= 0 ? 'bottom:50%' : 'top:50%') + '"></i><u></u></div>' +
          '<button class="eqbtn f" data-act="eqBand" data-arg="' + i + ':-1" aria-label="Bajar ' + EQ_NAMES[i] + '">−</button>' +
          '<span>' + (v > 0 ? '+' : '') + v + '</span><b>' + EQ_NAMES[i] + '</b><small>' + (f >= 1000 ? (f / 1000) + 'k' : f) + ' Hz</small></div>';
      }).join('') + '</div><div class="btns" style="margin-top:6px"><button class="btn f" data-act="closeModal">Listo</button></div>';
  }
  function eqRefresh(focusArg) {
    MV.savePrefs(); AU.eqChanged();
    var d = document.querySelector('#modal .dialog'); if (!d) return;
    var fa = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.act + '|' + (document.activeElement.dataset.arg || '') : '';
    d.innerHTML = eqHtml();
    var back = fa && d.querySelector('[data-act="' + fa.split('|')[0] + '"][data-arg="' + fa.split('|')[1] + '"]') || d.querySelector('[data-act="' + fa.split('|')[0] + '"]');
    if (back) back.focus();
  }
  Object.assign(ACT_EXTRA, {
    eqOpen: function () { eqState(); MV.modal(eqHtml()); },
    eqReset: function () { var e = eqState(); e.g = [0, 0, 0, 0, 0]; e.preset = 'normal'; eqRefresh(); MV.toast('Ecualizador restablecido'); var t = document.querySelector('#modal [data-act="eqToggle"]'); if (t) t.focus(); },
    eqToggle: function () { var e = eqState(); e.on = !e.on; eqRefresh(); MV.toast(e.on ? 'Ecualizador encendido' : 'Ecualizador apagado'); },
    eqPreset: function (id) { var e = eqState(), p = EQ_PRESETS.filter(function (x) { return x[0] === id; })[0]; if (!p) return; e.preset = id; e.g = p[2].slice(); e.on = true; eqRefresh(); },
    eqBand: function (a) { var e = eqState(), i = +a.split(':')[0], d = +a.split(':')[1] * 2; e.g = (e.g || [0, 0, 0, 0, 0]).slice(); e.g[i] = Math.max(-12, Math.min(12, (+e.g[i] || 0) + d)); e.preset = ''; e.on = true; eqRefresh(); },
    auShuffle: function () { var v = !AU.shuffle(); AU.shuffle(v); MV.toast(v ? 'Aleatorio activado' : 'Aleatorio desactivado'); },

    // ---------- Listas de reproducción ----------
    npFav: function () { var fv = MV.musicaFav && MV.musicaFav(AU.current()); if (!fv) return; var on = fv.toggle(); MV.toast(on ? '♥ Añadida a favoritas' : 'Quitada de favoritas', 2200); if (MV.npDraw) MV.npDraw(); },
    plAddCur: function () { var c = AU.current(); if (c) MV.plAddDialog({ kind: 'music', title: c.title, sub: c.sub || '', art: c.art || '', url: c.url }); },
    plAddTo: function (id) {
      var t = MV._plTrack, l = plLists().filter(function (x) { return x.id === id; })[0]; if (!t || !l) return;
      if (l.items.some(function (x) { return x.url === t.url; })) { MV.toast('Ya está en “' + l.name + '”'); MV.closeModal(true); return; }
      l.items.push(t); plSave(); MV.closeModal(true); MV.toast('Añadida a “' + l.name + '”');
    },
    plNew: function () {
      MV.closeModal(true);
      MV.prompt('Nueva lista', 'Nombre de la lista', '').then(function (n) {
        n = (n || '').trim(); if (!n) return;
        var l = { id: 'pl' + Date.now().toString(36), name: n.slice(0, 40), items: MV._plTrack ? [MV._plTrack] : [] };
        plLists().push(l); plSave(); MV.toast(MV._plTrack ? 'Lista creada con la canción' : 'Lista creada'); if (view.name === 'music') MV.rerender();
      });
    },
    plCreate: function () { MV._plTrack = null; ACT_EXTRA.plNew(); },
    plOpen: function (id) { MUSIC.pl = id; MV.rerender(); },
    plBack: function () { MUSIC.pl = ''; MV.rerender(); },
    plPlay: function (i) { var l = plCur(); if (l) plStart(l.items, +i || 0, false); },
    plShuffle: function () { var l = plCur(); if (l && l.items.length) plStart(l.items, Math.floor(Math.random() * l.items.length), true); },
    plDel: function (i) { var l = plCur(); if (!l) return; l.items.splice(+i, 1); plSave(); MV.rerender(); },
    plRemove: function () {
      var l = plCur(); if (!l) return;
      MV.confirm('Borrar lista', '¿Borrar “' + l.name + '”? Las canciones no se borran del equipo.', 'Borrar').then(function (y) { if (!y) return; MV.save('playlists', plLists().filter(function (x) { return x !== l; })); PLS = null; MUSIC.pl = ''; MV.rerender(); });
    },
    audShuffle: function () { var l = (MUSIC.aud || []).slice(); if (!l.length) return; AU.shuffle(true); AU.play(l, Math.floor(Math.random() * l.length)); setTimeout(MV.rerender, 50); },
    ytmShuffle: function () { var l = (MV._ytmList || []).slice(); for (var i = l.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = l[i]; l[i] = l[j]; l[j] = t; } if (l.length) { if (AU.current()) AU.stop(); YTP.play(l, 0); } },
    lyrics: function () { MV.lyricsOpen(); }
  });
  Object.assign(ACT, ACT_EXTRA);
  var PLS = null;
  function plLists() { if (!PLS) PLS = MV.load('playlists', []) || []; return PLS; }
  function plSave() { MV.save('playlists', plLists()); }
  MV.plReload = function () { PLS = null; };
  function plCur() { return plLists().filter(function (x) { return x.id === MUSIC.pl; })[0] || null; }
  /** Reproduce una lista: las de YouTube con el reproductor de YouTube y el resto (Mi música, Música libre) con el de audio. */
  function plStart(items, i, shuf) {
    var t = items[i] || items[0];
    if (t.kind === 'yt') {
      var yts = items.filter(function (x) { return x.kind === 'yt'; }).map(function (x) { return { id: x.id, title: x.title, channel: x.sub, thumb: x.art }; });
      if (shuf) for (var k = yts.length - 1; k > 0; k--) { var j = Math.floor(Math.random() * (k + 1)); var tmp = yts[k]; yts[k] = yts[j]; yts[j] = tmp; }
      var at = shuf ? 0 : Math.max(0, yts.map(function (x) { return x.id; }).indexOf(t.id));
      if (AU.current()) AU.stop(); YTP.play(yts, at); return;
    }
    var au = items.filter(function (x) { return x.kind !== 'yt'; });
    AU.shuffle(!!shuf); AU.play(au, Math.max(0, au.indexOf(t))); setTimeout(MV.rerender, 50);
  }
  MV.plAddDialog = function (track) {
    if (!track || !track.url) return;
    MV._plTrack = track;
    var ls = plLists();
    MV.modal('<h2>Añadir a una lista</h2><p class="muted" style="margin-top:-4px">' + esc(track.title) + '</p><div class="menulist">' +
      ls.map(function (l, i) { return '<button class="line f" data-act="plAddTo" data-arg="' + l.id + '"' + (i ? '' : ' data-autofocus') + '>' + IC.music + '<div class="t"><b>' + esc(l.name) + '</b><span>' + l.items.length + ' canciones</span></div></button>'; }).join('') +
      '<button class="line f" data-act="plNew"' + (ls.length ? '' : ' data-autofocus') + '>' + IC.plAdd + '<div class="t"><b>Nueva lista</b><span>Crear una lista con esta canción</span></div></button>' +
      '</div><div class="btns"><button class="btn ghost f" data-act="closeModal">Cancelar</button></div>');
  };
  MV.playlistsView = function () { return playlistsView(); };
  MV.playlistOpen = function () { return !!MUSIC.pl; };
  function playlistsView() {
    var l = plCur(), ls = plLists();
    if (l) {
      var rows = l.items.map(function (t, i) {
        return '<div class="plrow">' + trackRows([t], 'plPlay').replace('<div class="tracks">', '').replace(/<\/div>$/, '').replace('data-arg="0"', 'data-arg="' + i + '"') + '<button class="iconbtn f" data-act="plDel" data-arg="' + i + '" aria-label="Quitar de la lista">' + IC.close + '</button></div>';
      }).join('');
      return '<div class="btns" style="margin:0 0 14px"><button class="btn ghost f" data-act="plBack">← Tu biblioteca</button>' + (l.items.length ? '<button class="btn f" data-act="plPlay" data-arg="0">' + IC.play + 'Reproducir</button><button class="btn ghost f" data-act="plShuffle">' + IC.shuffle + 'Aleatorio</button>' : '') + '<button class="btn ghost f" data-act="plRemove">Borrar lista</button></div>' +
        '<h2 style="margin:0 0 10px">' + esc(l.name) + ' <small class="muted" style="font-size:14px">' + l.items.length + ' canciones</small></h2>' +
        (l.items.length ? '<div class="tracks">' + rows + '</div>' : '<div class="empty glass"><p class="muted">Lista vacía. Mientras suena una canción, toca el botón de añadir a una lista en el reproductor.</p></div>');
    }
    return '<div class="btns" style="margin:0 0 14px"><button class="btn f" data-act="plCreate">' + IC.plAdd + 'Nueva lista</button></div>' +
      (ls.length ? '<div class="pllist">' + ls.map(function (x) {
        var art = (x.items.filter(function (t) { return t.art; })[0] || {}).art;
        return '<button class="pltile f" data-act="plOpen" data-arg="' + x.id + '"><span class="art" style="--h:' + MV.hue(x.name) + '">' + (art ? '<img loading="lazy" src="' + esc(art) + '" alt="">' : IC.music) + '</span><b>' + esc(x.name) + '</b><small>' + x.items.length + ' canciones</small></button>';
      }).join('') + '</div>' : '<div class="empty glass"><h2>Tus listas</h2><p class="muted">Crea listas con canciones de Mi música, Música libre o YouTube Music. Mientras suena una canción, toca el botón de añadir a una lista.</p></div>');
  }

  // ---------- Letra de la canción (LRCLIB: letras con tiempos, gratis) ----------
  function cleanSong(t) { return String(t || '').replace(/\((official|oficial|video|lyric|letra|audio|visualizer|en vivo|live)[^)]*\)|\[[^\]]*\]|official (music )?video|video oficial|\|.*$/gi, '').replace(/\s+(ft\.?|feat\.?)\s.*$/i, '').replace(/\s+/g, ' ').trim(); }
  function songInfo(i) {
    var c = i || AU.current() || (YTP.current() ? { title: YTP.current().title, artist: YTP.current().channel, src: 'yt' } : null); if (!c) return null;
    var title = cleanSong(c.title), artist = c.artist || (c.kind === 'music' && c.url && /audius|\/v1\/tracks\//.test(c.url) ? c.sub : '') || '';
    artist = String(artist).replace(/\s*-\s*topic$/i, '').replace(/vevo$/i, '').trim();
    // número de pista leído como artista («0176»): no sirve para buscar
    if (/^\s*\d{1,4}\s*$/.test(artist)) artist = '';
    title = String(title).replace(/^\s*\d{1,4}\s*[-._)]\s*/, '');
    var m = title.match(/^(.+?)\s+[-–—]\s+(.+)$/);
    if (m) { if (!artist || c.src === 'yt' || c.kind === 'music') { artist = artist && c.src !== 'yt' ? artist : m[1]; title = m[2]; } }
    return { title: cleanSong(title), artist: cleanSong(artist), src: c.src || (c.kind ? 'au' : 'yt') };
  }
  var LYR_T = null;
  // Letras: se guardan las que ya viste o descargaste, para verlas sin internet
  function lyrKey(s) { return MV.norm((s.artist || '') + '|' + s.title); }
  function lyrFetch(s) {
    var C = MV.load('lyrCache', {}) || {}, k = lyrKey(s);
    if (C[k]) return Promise.resolve([C[k]]);
    // varias búsquedas (título + artista, todo junto, solo el título) y cada una con tiempo máximo: nunca se queda cargando
    var to = function (p) { return Promise.race([p, new Promise(function (_, rej) { setTimeout(function () { rej(new Error('tiempo')); }, 12000); })]); };
    var get = function (u) { return to(MV.getJSON(u)).catch(function () { return []; }); };
    var base = 'https://lrclib.net/api/search?';
    var tries = [base + 'track_name=' + encodeURIComponent(s.title) + (s.artist ? '&artist_name=' + encodeURIComponent(s.artist) : ''), base + 'q=' + encodeURIComponent((s.artist + ' ' + s.title).trim()), base + 'q=' + encodeURIComponent(s.title)];
    var i = 0;
    function nextTry() { var u = tries[i++]; if (!u) return Promise.resolve([]); return get(u).then(function (r) { r = (r || []).filter(function (x) { return !x.instrumental && (x.syncedLyrics || x.plainLyrics); });
      // con solo el título, que el artista coincida si lo sabemos
      if (i === 3 && s.artist) r = r.filter(function (x) { return MV.norm(x.artistName || '').indexOf(MV.norm(s.artist).split(' ')[0]) >= 0; });
      return r.length ? r : nextTry(); }); }
    return nextTry().then(function (r) {
      r = (r || []).filter(function (x) { return !x.instrumental; });
      var best = r.filter(function (x) { return x.syncedLyrics; })[0] || r.filter(function (x) { return x.plainLyrics; })[0];
      if (best) { var C2 = MV.load('lyrCache', {}) || {}, ks = Object.keys(C2); if (ks.length > 400) delete C2[ks[0]]; C2[k] = { syncedLyrics: best.syncedLyrics || '', plainLyrics: best.plainLyrics || '' }; MV.save('lyrCache', C2); }
      return best ? [best] : [];
    });
  }
  MV.lyricsPrefetch = function (t) { var s = songInfo(Object.assign({ kind: 'music' }, t)); if (s && s.title) lyrFetch(s).catch(function () {}); };
  MV.lyricsOpen = function (i) {
    var s = songInfo(i); if (!s || !s.title) { MV.toast('No hay una canción sonando'); return; }
    MV.modal('<h2>' + esc(s.title) + '</h2><p class="muted" style="margin-top:-4px">' + esc(s.artist || '') + '</p><div class="lyr" id="lyr"><div class="spinner"></div></div><div class="btns"><button class="btn ghost f" data-act="closeModal" data-autofocus>Cerrar</button></div>', { onClose: function () { clearInterval(LYR_T); } });
    lyrFetch(s).then(function (r) {
      var box = document.getElementById('lyr'); if (!box) return;
      r = (r || []).filter(function (x) { return !x.instrumental; });
      var best = r.filter(function (x) { return x.syncedLyrics; })[0] || r.filter(function (x) { return x.plainLyrics; })[0];
      if (!best) { box.innerHTML = '<p class="muted">No encontré la letra de esta canción.</p>'; return; }
      if (best.syncedLyrics) {
        var lines = best.syncedLyrics.split('\n').map(function (l) { var m = l.match(/^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/); return m ? { t: +m[1] * 60 + +m[2], x: m[3] } : null; }).filter(Boolean);
        box.innerHTML = lines.map(function (l, k) { return '<p data-i="' + k + '">' + (esc(l.x) || '♪') + '</p>'; }).join('');
        var last = -1;
        clearInterval(LYR_T);
        LYR_T = setInterval(function () {
          var b = document.getElementById('lyr'); if (!b) { clearInterval(LYR_T); return; }
          var t = (s.src === 'yt' ? YTP.time() : AU.time()) + 0.3, k = -1;
          for (var n = 0; n < lines.length; n++) { if (lines[n].t <= t) k = n; else break; }
          if (k === last) return; last = k;
          var on = b.querySelector('p.on'); if (on) on.classList.remove('on');
          var p = b.querySelector('p[data-i="' + k + '"]'); if (p) { p.classList.add('on'); b.scrollTop = p.offsetTop - b.clientHeight / 2 + p.clientHeight / 2; }
        }, 250);
      } else {
        box.innerHTML = best.plainLyrics.split('\n').map(function (l) { return '<p>' + (esc(l) || '&nbsp;') + '</p>'; }).join('');
      }
    }).catch(function () { var box = document.getElementById('lyr'); if (box) box.innerHTML = '<p class="muted">No se pudo buscar la letra (sin conexión).</p>'; });
  };
  var AUD_GENRES = [['', 'Tendencias'], ['Latin', 'Latina'], ['Electronic', 'Electrónica'], ['Hip-Hop/Rap', 'Hip-Hop'], ['Pop', 'Pop'], ['Rock', 'Rock'], ['Lo-Fi', 'Lo-Fi'], ['R&B/Soul', 'R&B'], ['Reggae', 'Reggae'], ['Acoustic', 'Acústica'], ['Jazz', 'Jazz'], ['Classical', 'Clásica'], ['Ambient', 'Relajante']];
  var MUSIC_EXT = ['mp3', 'm4a', 'aac', 'flac', 'ogg', 'opus', 'wav'];
  function mediaUrl(path, ext) {
    var b = btoa(unescape(encodeURIComponent(path))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return 'https://appassets.androidplatform.net/media/' + b + '.' + ext;
  }
  MV.mediaUrl = mediaUrl;
  function scanMusic() {
    if (!A) { MV.toast('Disponible en la app instalada'); return; }
    if (!A.hasStorageAccess()) { MV.toast('Dale permiso a MiVibra TV para ver tus archivos y vuelve'); A.requestStorageAccess(); return; }
    var roots = JSON.parse(A.storageRoots()).filter(function (r) { return r.readable; }).map(function (r) { return r.path; }).concat((P.romRoots || []).filter(function (p) { return p.indexOf('content://') === 0; }));
    MUSIC.scanning = true; MV.rerender();
    MV.call('scanRoms', [JSON.stringify(roots), JSON.stringify(MUSIC_EXT)]).then(function (arr) {
      MUSIC.local = arr.map(function (f) {
        var parts = f.path.split('/'), folder = decodeURIComponent(parts[parts.length - 2] || 'Música');
        return { kind: 'music', title: f.name.replace(/\.[^.]+$/, '').replace(/_/g, ' '), sub: folder, folder: folder, url: mediaUrl(f.path, f.ext) };
      }).sort(function (a, b) { return a.folder.localeCompare(b.folder) || a.title.localeCompare(b.title); });
      MV.save('musicCache', MUSIC.local.slice(0, 3000));
    }).catch(function (e) { MV.toast(e.message); }).then(function () { MUSIC.scanning = false; if (view.name === 'music') MV.rerender(); });
  }
  function audHost() {
    if (MUSIC.host) return Promise.resolve(MUSIC.host);
    return MV.getText('https://api.audius.co').then(function (t) { var d = []; try { d = JSON.parse(t).data || []; } catch (e) {} MUSIC.host = (Array.isArray(d) && d[0]) || 'https://api.audius.co'; return MUSIC.host; })
      .catch(function () { MUSIC.host = 'https://api.audius.co'; return MUSIC.host; });
  }
  function loadAudius() {
    var key = MUSIC.genre + '|' + MUSIC.q;
    if (MUSIC.audKey === key || MUSIC.audLoading) return;
    MUSIC.audLoading = true;
    audHost().then(function (h) {
      var path = MUSIC.q ? '/v1/tracks/search?query=' + encodeURIComponent(MUSIC.q) : '/v1/tracks/trending?time=week' + (MUSIC.genre ? '&genre=' + encodeURIComponent(MUSIC.genre) : '');
      return MV.getText(h + path + (path.indexOf('?') > 0 ? '&' : '?') + 'app_name=MiVibraTV').then(function (t) {
        MUSIC.aud = (JSON.parse(t).data || []).filter(function (x) { return x.is_streamable !== false; }).slice(0, 60).map(function (x) {
          return { kind: 'music', title: x.title, sub: (x.user && x.user.name) || '', art: (x.artwork && (x.artwork['480x480'] || x.artwork['150x150'])) || '', url: h + '/v1/tracks/' + x.id + '/stream?app_name=MiVibraTV', dur: x.duration };
        });
      });
    }).catch(function () { MUSIC.aud = []; MUSIC.host = ''; }).then(function () { MUSIC.audLoading = false; MUSIC.audKey = key; if (view.name === 'music') MV.rerender(); });
  }
  function trackRows(list, act) {
    var cur = AU.current();
    return '<div class="tracks">' + list.map(function (t, i) {
      var on = cur && cur.url === t.url;
      return '<button class="track f' + (on ? ' on' : '') + '" data-act="' + act + '" data-arg="' + i + '" data-fid="t-' + MV.hash(t.url) + '"><div class="art" style="--h:' + MV.hue(t.title) + '">' + (t.art ? '<img loading="lazy" src="' + esc(t.art) + '" alt="" onerror="this.remove()">' : '') + IC.music + '</div><div class="t"><b>' + esc(t.title) + '</b><span>' + esc(t.sub) + (t.dur ? ' · ' + Math.floor(t.dur / 60) + ':' + ('0' + t.dur % 60).slice(-2) : '') + '</span></div>' + (on ? '<i class="eq"></i>' : '') + '</button>';
    }).join('') + '</div>';
  }
  function musicFind(q) {
    var w = MV.norm(q).split(' ').filter(Boolean), ok = function (t) { var n = MV.norm(t); return w.every(function (x) { return n.indexOf(x) >= 0; }); };
    var sec = [], all = [];
    var add = function (name, list) { list = list.filter(function (t) { return t && t.url; }); if (!list.length) return; sec.push([name, all.length, list.length]); all = all.concat(list); };
    add('MiVibra Music Store', MV.musicaFind ? MV.musicaFind(w) : []);
    if (!MUSIC.local) MUSIC.local = MV.load('musicCache', null);
    add('Mi música', (MUSIC.local || []).filter(function (t) { return ok((t.title || '') + ' ' + (t.sub || '')); }));
    var srv = MV.musicSrvFind ? MV.musicSrvFind(w) : { tracks: [], albums: [] };
    add('Mis servidores', srv.tracks);
    var seen = {};
    add('Mis listas', [].concat.apply([], plLists().map(function (l) { return (l.items || []).filter(function (t) { return !/youtu/.test(t.url || '') && t.kind !== 'yt' && ok((t.title || '') + ' ' + (t.sub || '') + ' ' + l.name) && !seen[t.url] && (seen[t.url] = 1); }); })));
    MUSIC.lres = all;
    var h = '';
    if (srv.albums.length) h += '<h4 class="hwh">Álbumes y audiolibros en tus servidores</h4><div class="mu-grid" style="margin-bottom:16px">' + srv.albums.slice(0, 60).map(function (x) { return '<button class="mu-card f" data-act="msFindAlb" data-arg="' + esc(x.sv.id + '|' + x.i) + '"><span class="mu-cov" style="--h:' + MV.hue(x.a.name) + '">' + (x.a.art ? '<img loading="lazy" src="' + esc(x.a.art) + '" alt="" onerror="this.remove()">' : '<i>♪</i>') + '</span><b>' + esc(x.a.name) + '</b><small>' + esc(x.a.artist) + '</small></button>'; }).join('') + '</div>';
    sec.forEach(function (s) {
      var part = trackRows(all.slice(s[1], s[1] + Math.min(s[2], 150)), 'mqPlay').replace(/data-arg="(\d+)"/g, function (m, i) { return 'data-arg="' + (s[1] + +i) + '"'; });
      h += '<h4 class="hwh">' + s[0] + ' · ' + s[2] + '</h4>' + part;
    });
    return h || '<div class="empty glass"><p class="muted">No encontré “' + esc(q) + '” en tu música. Para buscar en todo internet usa la pestaña YouTube Music.</p></div>';
  }
  VIEWS.music = function () {
    var tabs = [['mivibra', 'MiVibra Music Store'], ['ytm', 'YouTube Music']].concat(MV.musicSrvHas && MV.musicSrvHas() ? [['srv', 'Mis servidores']] : []).concat([['mine', 'Mi música']]);
    // «Música libre» se retiró y «Mis listas» vive ahora en MiVibra Music Store › Tu biblioteca
    if (MUSIC.tab === 'free') MUSIC.tab = 'mivibra';
    if (MUSIC.tab === 'lists') { MUSIC.tab = 'mivibra'; if (MV.musicaPage) MV.musicaPage('lib'); }
    var html = top('Música') + '<div class="chips">' + tabs.map(function (t) { return '<button class="chip f' + (MUSIC.tab === t[0] ? ' on' : '') + '" data-act="musicTab" data-arg="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div>';
    if (MUSIC.tab === 'apps') MUSIC.tab = 'mine';
    if (MUSIC.tab === 'ytm') return html + ytMusic();
    if (MUSIC.tab !== 'free') {
      // Buscar solo en tus bibliotecas de música (no en YouTube)
      html += '<div class="booksearch" style="margin:0 0 14px"><input class="in f" id="musicLQ" value="' + esc(MUSIC.lq || '') + '" placeholder="Buscar canción, artista o álbum" autocomplete="off" enterkeyhint="search"></div>';
      if (MUSIC.lq) return html + musicFind(MUSIC.lq);
    }
    if (MUSIC.tab === 'lists') return html + playlistsView();
    if (MUSIC.tab === 'mivibra' && MV.musicaView) return html + MV.musicaView();
    if (MUSIC.tab === 'srv' && MV.musicSrvView) return html + MV.musicSrvView();
    html += '<div class="btns" style="margin:-4px 0 12px"><button class="btn ghost sm f" data-act="eqOpen">' + IC.eq + 'Ecualizador' + (P.eq && P.eq.on ? ' · encendido' : '') + '</button></div>';
    if (MUSIC.tab === 'free') {
      loadAudius();
      html += '<div class="chips">' + AUD_GENRES.map(function (g) { return '<button class="chip f' + (!MUSIC.q && MUSIC.genre === g[0] ? ' on' : '') + '" data-act="musicGenre" data-arg="' + esc(g[0]) + '">' + esc(g[1]) + '</button>'; }).join('') + '</div>' +
        '<div style="display:flex;gap:10px;margin:4px 0 16px;flex-wrap:wrap"><input class="in f" id="musicIn" value="' + esc(MUSIC.q) + '" placeholder="Buscar canción o artista" style="flex:1;min-width:220px" autocomplete="off" enterkeyhint="search"><button class="btn f" data-act="musicSearch">' + IC.search + 'Buscar</button></div>';
      if (MUSIC.audLoading && !MUSIC.aud) return html + '<div class="panel glass" style="display:flex;gap:14px;align-items:center"><div class="spinner"></div><b>Cargando canciones…</b></div>';
      if (!MUSIC.aud || !MUSIC.aud.length) return html + '<div class="empty glass"><p class="muted">No encontré canciones. Prueba otro género o búsqueda.</p></div>';
      return html + '<div class="btns" style="margin:0 0 12px"><button class="btn ghost sm f" data-act="audShuffle">' + IC.shuffle + 'Aleatorio</button></div>' + trackRows(MUSIC.aud, 'audPlay') + '<p class="muted" style="font-size:12px;margin-top:16px">Música publicada gratis por sus propios artistas en Audius.</p>';
    }
    if (!MUSIC.local) MUSIC.local = MV.load('musicCache', null);
    html += '<div class="btns" style="margin-bottom:14px"><button class="btn f" data-act="musicScan">' + IC.refresh + (MUSIC.local ? 'Volver a buscar' : 'Buscar mi música') + '</button><button class="btn ghost f" data-act="romRoots">' + IC.usb + 'Carpetas y unidades</button>' + (MUSIC.local && MUSIC.local.length ? '<button class="btn ghost f" data-act="musicShuffle">Aleatorio</button>' : '') + '</div>';
    if (MUSIC.scanning) return html + '<div class="panel glass" style="display:flex;gap:14px;align-items:center"><div class="spinner"></div><b>Buscando canciones en el equipo y las USB…</b></div>';
    if (!MUSIC.local) return html + '<div class="empty glass"><h2>Tu música, aquí</h2><p class="muted">Busca canciones (MP3, M4A, FLAC, OGG, WAV) en la memoria del equipo y en memorias USB o discos conectados.</p></div>';
    if (!MUSIC.local.length) return html + '<div class="empty glass"><p class="muted">No encontré canciones. Conecta una USB o elige una carpeta en "Carpetas y unidades".</p></div>';
    return html + '<p class="muted" style="margin:0 0 10px">' + MUSIC.local.length + ' canciones</p>' + trackRows(MUSIC.local.slice(0, limits.music || 200), 'localPlay') +
      (MUSIC.local.length > (limits.music || 200) ? '<button class="btn ghost more f" data-act="more" data-arg="music">Ver más</button>' : '');
  };
  VIEWS.music.after = function () {
    var lq = document.getElementById('musicLQ');
    if (lq) lq.addEventListener('input', function () { clearTimeout(lq.t); lq.t = setTimeout(function () { MUSIC.lq = lq.value.trim(); MV.rerender(); var n = document.getElementById('musicLQ'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, 450); });
    var i = document.getElementById('musicIn'); if (i) i.addEventListener('keydown', function (e) { if (e.key === 'Enter') ACT.musicSearch(); });
    var y = document.getElementById('ytmIn'); if (y) y.addEventListener('keydown', function (e) { if (e.key === 'Enter') { MV._typedAt = Date.now(); ACT.ytmSearch(); } });
  };
  /** YouTube Music dentro de MiVibra: canciones y videos musicales de YouTube con el reproductor de la app (en cola, una tras otra). */
  var YTM = { cat: 'top', q: '', list: null, loading: false, key: '', error: '' };
  var YTM_CATS = [['top', 'Lo más escuchado'], ['reggaeton', 'Reggaetón'], ['vallenato', 'Vallenato'], ['salsa', 'Salsa'], ['bachata', 'Bachata'], ['pop latino', 'Pop latino'], ['rock en español', 'Rock en español'], ['regional mexicano', 'Regional mexicano'], ['electronica', 'Electrónica'], ['baladas', 'Baladas'], ['cristiana', 'Cristiana'], ['lofi para estudiar', 'Lo-fi'], ['infantil canciones', 'Infantil']];
  function loadYTM() {
    var key = YTM.cat + '|' + YTM.q;
    if (YTM.key === key || YTM.loading || !P.ytKey) return;
    YTM.loading = true; YTM.error = '';
    if (!YTM.q && /^(me:|pli:)/.test(YTM.cat)) {
      ytMine(YTM.cat).then(function (l) { YTM.list = l; }).catch(function (e) { YTM.list = []; YTM.error = e.message; })
        .then(function () { YTM.loading = false; YTM.key = key; if (view.name === 'music') MV.rerender(); });
      return;
    }
    var job = (!YTM.q && YTM.cat === 'top')
      ? ytApi('videos?part=snippet,status&chart=mostPopular&maxResults=50&regionCode=CO&hl=es&videoCategoryId=10').then(function (j) { j.items = (j.items || []).filter(function (x) { return !x.status || x.status.embeddable !== false; }); return j; })
      : ytApi('search?part=snippet&type=video&videoEmbeddable=true&videoCategoryId=10&maxResults=40&regionCode=CO&relevanceLanguage=es&safeSearch=' + (MV.isKids() ? 'strict' : 'moderate') + '&q=' + encodeURIComponent((YTM.q || YTM.cat) + (YTM.q ? '' : ' 2026')));
    if (YTM.q || YTM.cat !== 'top') job = Promise.all([job, ytPlSearch(YTM.q || YTM.cat, true)]).then(function (r) { return { list: r[1].slice(0, YTM.q ? 6 : 4).concat((r[0].items || []).map(ytItem).filter(Boolean)) }; });
    job.then(function (j) { YTM.list = j.list || (j.items || []).map(ytItem).filter(Boolean); })
      .catch(function (e) { YTM.list = []; YTM.error = e.message; })
      .then(function () { YTM.loading = false; YTM.key = key; if (view.name === 'music') MV.rerender(); });
  }
  function ytMusic() {
    if (!P.ytKey) return '<div class="empty glass"><h2>YouTube Music aquí mismo</h2><p class="muted">Hace falta la clave gratuita de la API de YouTube (la misma de YouTube). ' + (MV.acct.canEdit() ? 'Ponla en Ajustes › Sinopsis y carátulas.' : 'El administrador aún no la ha configurado.') + '</p></div>';
    loadYTM();
    var html = '<div class="chips">' + (ytHasAcct() ? [['me:mlikes', 'Mis Me gusta'], ['me:pl', 'Mis listas'], ['me:subs', 'Suscripciones']].map(function (c) { return '<button class="chip f' + (!YTM.q && (YTM.cat === c[0] || (c[0] === 'me:pl' && YTM.cat.indexOf('pli:') === 0)) ? ' on' : '') + '" data-act="ytmCat" data-arg="' + c[0] + '">' + c[1] + '</button>'; }).join('') : '<button class="chip f" data-act="ytmLogin" style="border-color:#ff4e45">Iniciar sesión con mi cuenta</button>') +
      YTM_CATS.map(function (c) { return '<button class="chip f' + (!YTM.q && YTM.cat === c[0] ? ' on' : '') + '" data-act="ytmCat" data-arg="' + esc(c[0]) + '">' + esc(c[1]) + '</button>'; }).join('') + '</div>' +
      '<div style="display:flex;gap:10px;margin:4px 0 16px;flex-wrap:wrap"><input class="in f" id="ytmIn" value="' + esc(YTM.q) + '" placeholder="Buscar canción, artista o álbum" style="flex:1;min-width:220px" autocomplete="off" enterkeyhint="search"' + (MV.device.tv ? ' inputmode="none"' : '') + '><button class="btn f" data-act="ytmSearch">' + IC.search + 'Buscar</button></div>' + ytRecentRow('m', YTM.q);
    if (YTM.loading && !YTM.list) return html + '<div class="panel glass" style="display:flex;gap:14px;align-items:center"><div class="spinner"></div><b>Cargando música…</b></div>';
    if (YTM.error) return html + '<div class="panel glass"><p>YouTube respondió: ' + esc(YTM.error) + '</p></div>';
    var list = YTM.list || [];
    if (!list.length) return html + '<div class="empty glass"><p class="muted">No encontré canciones.</p></div>';
    MV._ytmList = list;
    return html + '<div class="btns" style="margin:0 0 12px"><button class="btn f" data-act="ytmPlay" data-arg="0">' + IC.play + 'Reproducir todo</button><button class="btn ghost f" data-act="ytmShuffle">' + IC.shuffle + 'Aleatorio</button></div>' +
      '<div class="vgrid">' + list.map(function (v, i) {
        return '<button class="vcard f" data-act="ytmPlay" data-arg="' + i + '" data-fid="ym-' + v.id + '"><div class="th"><img loading="lazy" src="' + esc(v.thumb) + '" alt="" onerror="this.remove()">' + (v.pl ? '<span class="tag">LISTA</span>' : '<span class="vmore" data-act="ytMenu" data-arg="ytm:' + i + '" role="button" aria-label="Más opciones">⋮</span>') + '</div><b>' + esc(v.title) + '</b><span>' + esc(v.channel) + '</span></button>';
      }).join('') + '</div>' +
      '<p class="muted" style="font-size:12px;margin-top:14px">Se reproduce en el reproductor de YouTube dentro de MiVibra, una canción tras otra.</p>';
  }

  // ---------- Eventos de la app ----------
  /** Fila "MiVibra · Recomendado" en el inicio de Android TV: seguir viendo + sugeridos del perfil (con carátula). */
  var homeSig = '';
  var publishHome = MV.debounce(function () {
    if (!A || !A.publishHome || !MV.device.tv || !MV.profile() || S.loading) return;
    var kids = MV.isKids(), seen = {}, out = [];
    var cont = (MV.continueList ? MV.continueList() : []).filter(function (i) { return i.type !== 'live' && (!kids || MV.kidsOk(i)); });
    var pool = cont.concat(kids ? MV.visible(S.items).filter(function (i) { return i.type !== 'live'; }) : suggested());
    pool.forEach(function (i) {
      if (out.length >= 20) return;
      var key = i.parent || i.key, base = S.byKey[key] || i, poster = MV.poster(base);
      if (seen[key] || !/^https?:/.test(poster || '')) return;
      seen[key] = 1;
      var o = { key: key, title: base.name, desc: base.plot || base.group || '', poster: poster, type: base.type };
      // Inicio MiVibra (launcher): lo que vas viendo sigue donde iba, con su barra de avance
      if (cont.indexOf(i) >= 0 && i.dur) { o.play = i.key; o.pct = Math.min(99, Math.round(i.pos * 100 / i.dur)); }
      out.push(o);
    });
    // La clave de YouTube también le sirve al Inicio MiVibra (fila de YouTube)
    try { if (A.setInicio) A.setInicio(JSON.stringify({ ytKey: P.ytKey || '' })); } catch (e) {}
    var sig = JSON.stringify(out.map(function (x) { return x.key + (x.pct || ''); }));
    if (!out.length || sig === homeSig) return;
    homeSig = sig;
    try { A.publishHome(JSON.stringify(out)); } catch (e) {}
  }, 4000);
  MV.on('catalog', publishHome);
  MV.on('profile', publishHome);
  MV.on('catalog', function () { if (!S.loading && MV.purgeAdult) MV.purgeAdult(); });
  // El índice del buscador se arma en segundo plano apenas cargan las listas (la primera búsqueda ya no espera)
  var idxT = null;
  function buildIdx() { if (Date.now() - (MV._lastKey || 0) < 1500) { idxT = setTimeout(buildIdx, 2000); return; } searchIndexBg(); }
  MV.on('catalog', function () { if (S.loading) return; clearTimeout(idxT); idxT = setTimeout(buildIdx, 2500); });
  // Lo que llega en segundo plano (listas, guía) se redibuja cuando no estás tocando ni moviéndote por la pantalla,
  // y nunca en la ficha (ahí cambiaba de temporada sola) ni en pantallas que no muestran el catálogo
  MV.on('catalog', function () {
    if (['boot', 'profiles', 'profileEdit', 'settings', 'games', 'detail', 'player', 'utils', 'music', 'books', 'mangas', 'libreria', 'tienda', 'podcast', 'radio', 'browser', 'cursos', 'telegram', 'party', 'youtube'].indexOf(view.name) >= 0) return;
    if (S.loading && S.items && S.items.length) return MV.rerenderQuiet();
    MV.rerenderQuiet();
  });
  MV.on('epg', function () { if (view.name === 'guide' || view.name === 'live' || view.name === 'home') MV.rerenderQuiet(); });
  MV.on('synced', function () { if (view.name === 'home' || view.name === 'history' || view.name === 'favs') MV.rerender(); });
  MV.on('sync', function () { if (view.name === 'settings') MV.rerender(); });
  MV.on('dupes', function () {
    var el = document.getElementById('dupesTxt');
    if (el && view.name === 'settings') { var d = S.dupes; el.textContent = d.running ? 'Probando señales… ' + d.done + ' de ' + d.total : d.total + ' canales repetidos revisados · se dejó la señal que funciona' + (d.fixed ? ' (' + d.fixed + ' cambiadas)' : ''); }
  });
  MV.on('acct', function () {
    if (view.name === 'login' && MV.acct.status === 'denied') MV.rerender();
    if (view.name !== 'login' && MV.acct.status === 'denied') MV.go('login', null, { replace: true });
    // Solo las pestañas que muestran el estado de la cuenta o del envío a la nube se redibujan (y una sola vez)
    if (view.name === 'settings' && ['lists', 'users', 'account', 'menu', 'sync'].indexOf(setTab) >= 0 && !acctRedraw) {
      acctRedraw = setTimeout(function () { acctRedraw = null; if (view.name === 'settings' && !MV.modalOpen()) MV.rerender(); }, 250);
    }
  });
  var acctRedraw = null;
  MV.onStorageChanged = function () { if (view.name === 'games') { MV.toast('Unidad conectada: buscando juegos…'); ACT.scanRoms(); } };
  MV.onResume = function () {
    // Juego abierto desde la versión de TV: al salir del juego se vuelve allá (no a esta versión)
    if (MV._natBack && Date.now() - MV._natBack > 2500 && A && A.backToNative) { MV._natBack = 0; A.backToNative(); return; }
    if (view.name === 'games') MV.rerender(); if (view.name === 'home') setTimeout(heroPreview, 500); };
  MV.onOpenFile = function (d) {
    fetch(d.path).then(function (r) { return r.text(); }).then(function (txt) {
      if (!/#EXTINF/i.test(txt.slice(0, 20000)) && (MV.parseMacList(txt).length || (MV.parseUrlList(txt) || []).length)) { MV.go('settings'); setTimeout(function () { multiWith(txt); }, 300); return 'multi'; }
      var l = { id: 'l' + Date.now().toString(36), type: 'file', name: 'Lista abierta', enabled: true, added: Date.now(), updatedAt: Date.now() };
      return MV.idbSet('raw:' + l.id, txt).then(function () { S.lists.push(l); MV.saveLists(); return MV.reloadCatalog(true); });
    }).then(function (r) { if (r === 'multi') return; MV.toast('Lista agregada'); MV.rerender(); });
  };

  // Tiempo de pantalla de perfiles infantiles (también cuenta en los menús)
  // Cuenta el tiempo real en los menús (cada 15 s); lo que se ve en el reproductor se suma al cerrarlo
  var kidsLast = Date.now();
  setInterval(function () {
    var now = Date.now(), dt = now - kidsLast; kidsLast = now;
    if (!MV.isKids() || +P.kidsLimit <= 0) return;
    if (!document.hidden && !MV.kidsInSession() && dt > 0 && dt < 60000) MV.addKidsSeconds(dt / 1000);
    if (MV.kidsLeft() <= 0 && !MV.modalOpen() && !MV.kidsInSession()) kidsTimeUp();
  }, 15000);

  // ---------- Arranque ----------
  function boot() {
    MV.applyLook();
    render();
    setTimeout(function () { if (MV.perfProbe) MV.perfProbe(); }, 9000);
    if (MV.acct.managed()) {
      MV.acct.start().then(function (u) {
        if (!u) { MV.go('login', null, { replace: true }); return; }
        continueBoot();
      });
      return;
    }
    if (MV.sync.configured()) MV.sync.load().catch(function () {});
    continueBoot();
  }
  /** Si Android cerró la página por memoria hace un momento (pasa con YouTube en TV y celulares con poca RAM),
   *  se vuelve al mismo perfil y pantalla, sin pedir perfil otra vez, y el video sigue donde iba. */
  function backAfterCrash() {
    var g = 0; try { g = A && A.rendererGoneAt ? +A.rendererGoneAt() : 0; } catch (e) {}
    var ls = MV.load('lastSpot', null), now = Date.now();
    if (!g || now - g > 120000 || !ls || !ls.pid || now - ls.at > 15 * 60000 || MV.load('crashBackAt', 0) === g) return false;
    var p = S.profiles.filter(function (x) { return x.id === ls.pid; })[0]; if (!p) return false;
    MV.save('crashBackAt', g);   // una sola vez por cada cierre
    S.pid = p.id; MV.save('pid', p.id); stack = []; MV.applyLook(); MV.emit('profile');
    var v = ls.v && VIEWS[ls.v] && ['detail', 'player', 'login', 'profileEdit', 'adult'].indexOf(ls.v) < 0 ? ls.v : (p.kids ? 'kids' : 'home');
    if (p.kids && v !== 'kids' && ['search', 'detail'].indexOf(v) < 0) v = 'kids';
    MV.go(v, ls.a || null, { replace: true });
    var why = ''; try { why = A && A.rendererGoneWhy ? A.rendererGoneWhy() : ''; } catch (e) {}
    if (ls.yt && MV.ytPlayer && MV.ytPlayer.resume) setTimeout(function () { if (MV.ytPlayer.resume(false)) MV.toast('El equipo cerró la pantalla de la app un momento: seguimos donde ibas' + (why ? ' (' + why + ')' : ''), 6000); }, 1200);
    return true;
  }
  function continueBoot() {
    if (!S.profiles.length) { editSel = null; MV.go('profileEdit', null, { replace: true }); }
    else if (backAfterCrash()) {}
    // Siempre se empieza eligiendo perfil (la cuenta de Google se pide antes, si no hay sesión)
    else MV.go('profiles', null, { replace: true });
    // Lo último guardado aparece de una vez; las listas viejas se actualizan en segundo plano
    if (S.lists.length) MV.startCatalog();
  }

  // ---------- Tutorial guiado (una sola vez por sección y por perfil) ----------
  // Cada paso resalta un botón real de la pantalla y explica para qué sirve. Si el botón no existe, el paso se salta.
  var TV = MV.device.tv, PRESS = TV ? 'Presiona' : 'Toca';
  var TOUR = {
    shell: [
      ['.side', 'Menú principal', TV ? 'Con la flecha izquierda abres el menú: Inicio, En vivo, Películas, Series, Plataformas, Anime, K-Drama, Infantil y Documentales.' : 'Aquí cambias de sección: Inicio, En vivo, Películas, Series, Plataformas, Anime, K-Drama, Infantil y Documentales.'],
      ['[data-fid="q-utils"]', 'Utilidades', 'YouTube, música, radio, navegador, juegos, Twitch y Kick, el diagnóstico de la app y el contenido +18 protegido con PIN.'],
      ['[data-fid="q-discover"]', 'Descubrir', 'Estrenos y tendencias del momento. Te marca cuáles ya están en tus listas para verlos al instante.'],
      ['[data-fid="q-search"]', 'Buscar', 'Busca en canales, películas, series y anime a la vez. No importan las tildes y entiende pequeños errores.'],
      ['[data-fid="q-favs"]', 'Favoritos', 'Todo lo que marques con la estrella queda guardado aquí.'],
      ['[data-fid="q-history"]', 'Historial', 'Lo último que viste, para retomarlo donde lo dejaste.'],
      ['[data-fid="q-prof"]', 'Tu perfil', 'Ajustes, cambiar de perfil y cerrar sesión. Desde Ajustes puedes volver a ver este tutorial.'],
      ['[data-fid="q-upd"]', 'Actualizaciones', PRESS + ' la campana para buscar una versión nueva. Cuando hay una, la campana se pone naranja con un punto rojo y desde ahí la instalas.', 2]
    ],
    home: [
      ['.hero', 'Recuadro principal', 'Muestra el último canal que viste (o uno recomendado) con vista previa. ' + PRESS + ' para abrirlo de una.'],
      ['.view-in .row', 'Filas de contenido', 'Continuar viendo, tus favoritos y recomendaciones. Muévete a los lados para ver más.']
    ],
    live: [
      ['.sortseg', 'Canales y Guía', 'Cambia entre la lista de canales y la guía de programación (qué están dando ahora y después).'],
      ['.view-in .chips', 'Secciones y países', 'Filtra por tipo de canal (noticias, deportes, infantiles…) y por país.'],
      ['.cats', 'Categorías', 'Las categorías de tu lista. Elige una para ver solo esos canales.'],
      ['.chlist', 'Canales', PRESS + ' un canal para verlo. Dentro del reproductor ' + (TV ? 'la flecha izquierda o OK abre la lista de canales; arriba y abajo cambian de canal.' : 'el botón de lista abre todos los canales, con filtros de países y deportes.')]
    ],
    catalog: [
      ['.fbar', 'Filtros', 'Filtra por categoría, plataforma o género, y cambia el orden. "Western" muestra solo películas del oeste.'],
      ['[data-act="viewMode"]', 'Filas o cuadrícula', 'Cambia entre ver el contenido por filas (Estrenos, por año, Oscar, géneros…) o todo en cuadrícula.'],
      ['.view-in .row', 'Estrenos primero', 'Lo más nuevo aparece arriba y se actualiza solo. Más abajo: por año, ganadoras del Oscar y por género.'],
      ['.view-in .row, .view-in .grid', 'Sin repetidos', 'Si un título está en varias de tus listas (aunque se llame distinto), aparece una sola vez con la versión de mejor calidad. Las otras quedan de respaldo por si la principal falla.', 2]
    ],
    detail: [
      ['.detail [data-act="resume"], .detail [data-act="play"]', 'Reproducir', 'Empieza a ver o continúa donde quedaste. En series, al terminar un capítulo el siguiente arranca solo.'],
      ['.detail [data-act="fav"]', 'Favorito', 'Guárdalo en tus favoritos para encontrarlo rápido.'],
      ['.detail [data-act="langMenu"]', 'Audio y subtítulos', 'Elige el idioma del audio y los subtítulos antes de empezar.'],
      ['#eps', 'Temporadas y capítulos', 'Elige la temporada y el capítulo que quieras ver.'],
      ['#related', 'Relacionadas', 'Más títulos parecidos a este.']
    ],
    search: [
      ['#searchIn', 'Escribe lo que buscas', TV ? 'Usa el teclado de la pantalla. Al bajar a los resultados el teclado se esconde; vuelve a la caja para que aparezca.' : 'Los resultados aparecen mientras escribes.'],
      ['#stypes', 'Tipo de contenido', 'Filtra los resultados: todo, canales, películas, series…']
    ],
    utils: [
      ['.utilgrid', 'Herramientas', 'Cada recuadro abre una herramienta. El contenido +18 pide el PIN de control parental y no aparece en Inicio ni en el historial.']
    ],
    streams: [
      ['[data-act="streamTab"]', 'Twitch o Kick', 'Elige la plataforma.'],
      ['#streamIn', 'Buscar un canal', 'Escribe el nombre del canal y presiona "Ver en vivo" o "Listo".'],
      ['.view-in .vgrid', 'En vivo ahora', 'Canales transmitiendo en este momento, ordenados por espectadores. ' + PRESS + ' uno para verlo.'],
      ['[data-act="streamFav"], .view-in h3', 'Tus canales', 'Al ver un canal puedes guardarlo para tenerlo siempre a mano.'],
      ['[data-act="streamTab"]', 'Mientras ves un directo', 'Los botones se esconden solos; cualquier tecla los vuelve a mostrar. En celular, al salir con Inicio sigue en una ventana flotante.', 2]
    ],
    youtube: [
      ['#ytIn', 'Buscar en YouTube', 'Busca videos y míralos sin salir de MiVibra.'],
      ['.view-in .chips', 'Categorías', 'Tendencias, música, noticias, deportes y más.'],
      ['.view-in .vgrid, .view-in .chips', 'Ventana flotante', 'Con un video abierto, al salir con Inicio sigue en una ventanita sobre otras apps. Al apagar la pantalla se pausa.', 2]
    ],
    music: [
      ['.view-in .chips', 'Fuentes de música', 'YouTube Music, tu música guardada en el equipo y música libre.'],
      ['#musicIn', 'Buscar', 'Busca canciones o artistas.'],
      ['.view-in .chips', 'Ventana flotante', 'En YouTube Music, al salir con Inicio la canción sigue en una ventanita sobre otras apps. Al apagar la pantalla se pausa (regla de YouTube).', 2]
    ],
    radio: [
      ['#radioIn', 'Buscar emisoras', 'Busca por nombre o ciudad.'],
      ['.view-in .chips', 'Filtros', 'Colombia o el mundo, y por género musical. La estrella guarda tus emisoras.']
    ],
    games: [
      ['[data-act="remoteQR"]', 'Celular como mando', 'Escanea el código con tu celular y úsalo como control para jugar.'],
      ['.view-in .pgrid, .view-in .row', 'Tus juegos', 'Los juegos encontrados en el equipo, por consola.']
    ],
    discover: [
      ['[data-act="discOnly"]', 'Solo lo que tienes', 'Muestra únicamente títulos que están en tus listas.'],
      ['.view-in .row', 'Tendencias y estrenos', 'Lo más visto de la semana. ' + PRESS + ' un título para ver su ficha.']
    ],
    favs: [['.view-in .row, .view-in .grid', 'Tus favoritos', 'Todo lo que marcaste con la estrella, separado por tipo.']],
    history: [['.view-in .row, .view-in .line', 'Tu historial', 'Lo último que viste. El botón de la papelera, arriba, lo borra.']],
    settings: [
      ['.view-in .chips', 'Secciones de ajustes', 'Listas, apariencia, reproducción, control parental, perfiles, cuenta y más.']
    ],
    settings_lists: [
      ['.view-in .panel h2', 'Incluidas y Mis listas', 'Arriba están las listas incluidas en tu servicio (se actualizan solas). Abajo, en "Mis listas", agregas las tuyas: se suman a las incluidas y solo las ves tú.', 4],
      ['[data-act="addList"]', 'Agregar lista', 'Enlace M3U, cuenta Xtream Codes, Portal y MAC, Jellyfin/Emby o Plex, un archivo, o varias a la vez: sube un .txt, pega el texto copiado o usa "Desde imagen" con una foto o captura de la lista.', 4],
      ['[data-act="listsWelcome"]', 'Desde el celular o la web', 'Escanea el código con el celular para pegar tu lista o enviar una foto de ella, o entra al panel web desde cualquier lugar y escribe el código de esta TV. La lista llega sola.', 4],
      ['[data-act="lselStart"]', 'Seleccionar varias', 'Marca varias listas (todas, las que fallan, las desactivadas, las de 0 elementos, las de Portal MAC…) y bórralas juntas.', 2],
      ['[data-act="listToggle"]', 'Activar o desactivar', 'Apaga una lista sin borrarla: su contenido deja de aparecer hasta que la vuelvas a encender.', 2],
      ['[data-act="latToggle"]', 'Solo español latino', 'Deja únicamente contenido en español latino. En K-Drama y Anime también el subtitulado con idioma original.', 3],
      ['[data-act="dedupeToggle"]', 'Ocultar repetidos', 'Muestra cada título una sola vez con la mejor calidad (4K solo en pantallas 4K). Apágalo si quieres ver todas las versiones.', 2],
      ['[data-act="checkDupes"]', 'Canales repetidos', 'Prueba las señales de los canales que están en varias listas y deja la que funciona mejor.', 2]
    ],
    settings_look: [
      ['[data-act="introMode"]', 'Intro de bienvenida', 'Elige si la intro con música sale siempre, una vez al día o nunca. El botón "Ver la intro ahora" la muestra de nuevo.', 4],
      ['[data-act="tourAgain"]', 'Tutorial', 'Desde aquí puedes volver a ver estas explicaciones en cada sección.', 2]
    ],
    profiles: [
      ['.profiles', '¿Quién está viendo?', 'Cada perfil tiene sus favoritos, historial y avatar. Los perfiles infantiles solo muestran contenido para niños.'],
      ['[data-act="manageProfiles"]', 'Administrar perfiles', 'Crea perfiles, cambia nombres y diseña tu avatar 3D.']
    ],
    kids: [
      ['.view-in .row', 'Para niños', 'Solo contenido infantil animado y seguro.']
    ]
  };
  // Juegos estilo consola (pantalla propia sobre la sección Juegos)
  TOUR.console = [
    ['#console .gx-cards', 'Tus consolas', 'Cada tarjeta es una consola con cuántos juegos tienes. OK abre sus juegos; “Todos” y “Favoritos” también están aquí.', 6],
    ['#console .ctabs', 'Consolas, Juegos y Opciones', 'Cambia de pestaña con los botones L y R del mando, o sube hasta aquí con ▲. En Juegos ves las carátulas con el fondo de cada juego.', 6],
    ['#console .ctab[data-arg="opts"]', 'Opciones', 'Buscar juegos, enviarlos desde el celular, carátulas, BIOS, emuladores, Google Drive, editar y borrar. El botón ☰ también la abre.', 6],
    ['#console .chint', 'Controles', 'OK abre la ficha del juego (y ahí Jugar). Mantén OK sobre un juego para renombrarlo, cambiar su carátula o su consola. Atrás regresa.', 6]
  ];
  /** Tutorial de una pantalla que no es una sección (por ejemplo, los juegos estilo consola). */
  MV.tourRun = function (key) {
    if (tour || !TOUR[key]) return;
    var seen = tourSeen(); if (seen._off) return;
    var prev = +seen[key] || 0, steps = [];
    TOUR[key].forEach(function (st) { if ((st[3] || 1) > prev && document.querySelector(st[0])) steps.push({ s: st, nw: prev > 0 }); });
    seen[key] = tourVer(TOUR[key]); MV.save('tour:' + (S.pid || 'default'), seen);
    if (!steps.length) return;
    tour = { view: view.name, steps: steps, i: 0, back: document.activeElement };
    tourShow();
  };
  ['movies', 'series', 'anime', 'kdrama', 'novelas', 'infantil', 'docs', 'platforms'].forEach(function (k) { TOUR[k] = TOUR.catalog; });
  var TOUR_KEY = { movies: 'catalog', series: 'catalog', anime: 'catalog', kdrama: 'catalog', novelas: 'catalog', infantil: 'catalog', docs: 'catalog', platforms: 'catalog' };
  function tourSeen() { return MV.load('tour:' + (S.pid || 'default'), {}); }
  function tourMark(k) { var t = tourSeen(); t[k] = 1; MV.save('tour:' + (S.pid || 'default'), t); }
  MV.tourReset = function () { MV.save('tour:' + (S.pid || 'default'), {}); };
  var tour = null, tourT = null;
  MV.tourOpen = function () { return !!tour; };
  /** Versión de cada sección del tutorial: los pasos nuevos (versión mayor) se muestran como "Novedad" a quien ya vio la sección. */
  function tourVer(list) { return (list || []).reduce(function (m, st) { return Math.max(m, st[3] || 1); }, 0); }
  function tourCheck() {
    clearTimeout(tourT);
    if (tour) { if (tour.view !== view.name) tourEnd(false); else { setTimeout(tourShow, 60); return; } }
    var name = view.name, seen = tourSeen();
    if (seen._off || !TOUR[name] || !S.pid && name !== 'profiles') return;
    var keys = [];
    if (name !== 'profiles' && !MV.isKids()) keys.push('shell');
    keys.push(TOUR_KEY[name] || name);
    if (name === 'settings' && TOUR['settings_' + setTab]) keys.push('settings_' + setTab);
    keys = keys.filter(function (k) { return (+seen[k] || 0) < tourVer(TOUR[k]); });
    if (!keys.length) return;
    tourT = setTimeout(function () {
      if (view.name !== name || MV.modalOpen() || document.getElementById('console') || (MV.streamOpen && MV.streamOpen()) || (MV.ytPlayer && MV.ytPlayer.isOpen())) return;
      var steps = [], s2 = tourSeen(), veteran = Object.keys(s2).some(function (x) { return x !== '_off' && x !== 'player'; }) || !!s2.player;
      keys.forEach(function (kk) {
        var prev = +s2[kk] || 0;
        TOUR[kk].forEach(function (st) { if ((st[3] || 1) > prev && document.querySelector(st[0])) steps.push({ s: st, nw: veteran && (st[3] || 1) > 1 }); });
        s2[kk] = tourVer(TOUR[kk]);
      });
      MV.save('tour:' + (S.pid || 'default'), s2);
      if (!steps.length) return;
      tour = { view: name, steps: steps, i: 0, back: document.activeElement };
      tourShow();
    }, 900);
  }
  function tourShow() {
    if (!tour) return;
    var cur = tour.steps[tour.i], st = cur.s, el = document.querySelector(st[0]);
    if (!el) { if (tour.i < tour.steps.length - 1) { tour.i++; return tourShow(); } return tourEnd(true); }
    try { el.scrollIntoView({ block: 'nearest', behavior: 'instant' }); } catch (e) {}
    var box = document.getElementById('tour');
    if (!box) { box = document.createElement('div'); box.id = 'tour'; document.body.appendChild(box); }
    var last = tour.i === tour.steps.length - 1;
    box.innerHTML = '<div class="tour-hole"></div><div class="tour-tip glass" role="dialog" aria-live="polite"><small>' + (cur.nw ? 'Novedad · ' : '') + (tour.i + 1) + ' de ' + tour.steps.length + '</small><h3>' + esc(st[1]) + '</h3><p>' + esc(st[2]) + '</p>' +
      '<div class="btns"><button class="btn f tour-b" data-t="next">' + (last ? 'Entendido' : 'Siguiente') + '</button>' + (tour.i ? '<button class="btn ghost f tour-b" data-t="prev">Atrás</button>' : '') +
      (!last ? '<button class="btn ghost f tour-b" data-t="skip">Saltar</button>' : '') + '</div>' +
      (tour.i === 0 ? '<button class="tour-off tour-b f" data-t="off">No volver a mostrar tutoriales</button>' : '') + '</div>';
    Array.prototype.forEach.call(box.querySelectorAll('.tour-b'), function (b) { b.addEventListener('click', function (e) { e.stopPropagation(); tourBtn(b.dataset.t); }); });
    requestAnimationFrame(function () { tourPlace(el, box); box.querySelector('.tour-b').focus({ preventScroll: true }); });
  }
  function tourPlace(el, box) {
    var r = el.getBoundingClientRect(), W = innerWidth, H = innerHeight, pad = 6;
    var x = Math.max(4, r.left - pad), y = Math.max(4, r.top - pad), w = Math.min(W - 8, r.width + pad * 2), h = Math.min(H - 8, r.height + pad * 2);
    if (y + h > H - 4) h = H - 4 - y;
    var hole = box.querySelector('.tour-hole'), tip = box.querySelector('.tour-tip');
    hole.style.cssText = 'left:' + x + 'px;top:' + y + 'px;width:' + w + 'px;height:' + h + 'px';
    var tw = Math.min(360, W - 24), th = tip.offsetHeight || 170, tx, ty;
    if (r.right + 16 + tw < W && h > H * 0.45) { tx = r.right + 16; ty = Math.min(Math.max(12, r.top), H - th - 12); }   // elemento alto (menú lateral, listas): al lado
    else {
      tx = Math.min(Math.max(12, r.left), W - tw - 12);
      ty = y + h + 12 + th < H ? y + h + 12 : y - th - 12 >= 8 ? y - th - 12 : Math.max(12, H - th - 12);
    }
    tip.style.cssText = 'left:' + tx + 'px;top:' + ty + 'px;width:' + tw + 'px';
  }
  function tourBtn(t) {
    if (!tour) return;
    if (t === 'next') { if (tour.i < tour.steps.length - 1) { tour.i++; tourShow(); } else tourEnd(true); }
    else if (t === 'prev') { tour.i = Math.max(0, tour.i - 1); tourShow(); }
    else if (t === 'skip') tourEnd(true);
    else if (t === 'off') { var s2 = tourSeen(); s2._off = 1; MV.save('tour:' + (S.pid || 'default'), s2); tourEnd(true); MV.toast('Puedes volver a verlo en Ajustes › Temas'); }
  }
  function tourEnd(refocus) {
    var box = document.getElementById('tour'); if (box) box.remove();
    var back = tour && tour.back; tour = null;
    if (refocus) { if (back && document.body.contains(back)) back.focus({ preventScroll: true }); else MV.focusFirst(); }
  }
  MV.tourClose = function () { if (tour) tourEnd(true); };
  // Mientras está abierto, el control solo maneja los botones del tutorial
  window.addEventListener('keydown', function (e) {
    if (!tour) return;
    var bs = Array.prototype.slice.call(document.querySelectorAll('#tour .tour-b')), i = bs.indexOf(document.activeElement), k = e.key;
    if (k === 'ArrowLeft' || k === 'ArrowRight' || k === 'ArrowUp' || k === 'ArrowDown') {
      var d = k === 'ArrowRight' || k === 'ArrowDown' ? 1 : -1;
      (bs[(Math.max(i, 0) + d + bs.length) % bs.length] || bs[0]).focus({ preventScroll: true });
    } else if (k === 'Enter' || k === ' ' || k === 'NumpadEnter') { (bs[i] || bs[0]).click(); }
    else if (k === 'Escape' || k === 'GoBack' || k === 'BrowserBack') tourEnd(true);
    else return;
    e.preventDefault(); e.stopImmediatePropagation();
  }, true);
  window.addEventListener('resize', function () { if (tour) tourShow(); });
  // Primera vez que se abre el reproductor: cómo se maneja (el reproductor es nativo y no se puede señalar)
  function playerHint(isLive, go) {
    var seen = tourSeen();
    if (seen._off || seen.player) return go();
    tourMark('player');
    var li = TV ? [
      'OK muestra u oculta los controles; se esconden solos.',
      isLive ? 'Flecha izquierda u OK abre la lista de canales, con buscador, favoritos, países y deportes.' : 'Izquierda y derecha retroceden o adelantan; el botón +1:30 salta la intro.',
      isLive ? 'Arriba y abajo cambian de canal.' : 'En series, el siguiente capítulo empieza solo al terminar.',
      'Inicio te deja seguir viendo en ventana flotante. Atrás cierra el reproductor.'
    ] : [
      'Toca la pantalla para ver los controles; se esconden solos.',
      isLive ? 'El botón de lista abre todos los canales, con buscador, favoritos, países y deportes. En vertical, la lista queda debajo del video.' : 'Los botones de los lados retroceden o adelantan; +1:30 salta la intro.',
      'La estrella guarda el canal o título en favoritos y el altavoz silencia.',
      'Gira el celular para pantalla completa. Al salir de la app sigue en ventana flotante.'
    ];
    MV._hintGo = go;
    MV.modal('<h2>Cómo usar el reproductor</h2><ul class="hintlist">' + li.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul><div class="btns"><button class="btn f" data-act="hintGo" data-autofocus>' + IC.play + 'Entendido, reproducir</button></div>',
      { onClose: function () { var g = MV._hintGo; MV._hintGo = null; if (g) setTimeout(g, 50); } });
  }
  document.addEventListener('DOMContentLoaded', boot);
})();

;(function () { var V = window.MV && window.MV.VIEWS; if (V && V.books && V.books.after && V.mangas) V.mangas.after = V.books.after; })();
