/* MiVibra TV · Tienda de juegos.
   La lista de juegos vive en la web (movimiento/tienda.json, la arma avatarpack.py al publicar): un juego nuevo o una
   expansión aparece aquí sin actualizar la app. Al descargar, los archivos del juego quedan en la memoria de la app
   (https://appassets.androidplatform.net/games/...) y funciona sin internet; luego aparece en GameStore.
   Si cambia algún archivo del juego (su "huella"), sale "Actualizar" solo para ese juego.
   Todos los juegos son gratis. Las expansiones (tipo "dlc") llevan "de" = id del juego y se cargan con ?dlc=a,b */
(function () {
  'use strict';
  /** Tareas en segundo plano (publicar carpetas en la Tienda o la Librería): una píldora abajo muestra el avance
   *  mientras sigues usando la app; al terminar avisa. */
  /** Espera que no se frena con la app en segundo plano (la hace la app nativa) */
  if (!window.MV.sleep) window.MV.sleep = function (ms) { return window.Android && Android.wait ? MV.call('wait', [ms | 0]) : new Promise(function (r) { setTimeout(r, ms); }); };
  if (!window.MV.bg) window.MV.bg = (function () {
    var box = null, tasks = [];
    function paint() {
      if (!box) { box = document.createElement('div'); box.id = 'bgTasks'; box.style.cssText = 'position:fixed;left:16px;bottom:96px;z-index:90;display:flex;flex-direction:column;gap:6px;pointer-events:none;max-width:min(420px,80vw)'; document.body.appendChild(box); }
      var hid = MV._bgHid != null ? MV._bgHid : MV.load('bgHide', false);
      box.style.display = hid ? 'none' : 'flex';
      // Ajustes › Mis cargas abierto: se actualiza ahí también
      var pane = document.getElementById('bgPane');
      if (pane) { if (+pane.getAttribute('data-n') !== tasks.length) { if (MV.rerenderQuiet) MV.rerenderQuiet(); else MV.rerender(); } else tasks.forEach(function (t, i) { var e = document.getElementById('bgt-' + i); if (e) e.textContent = (t.paused ? 'En pausa · ' : '') + (t.text || 'Trabajando…'); var b = document.getElementById('bgb-' + i); if (b) b.textContent = t.paused ? '▶ Seguir' : '⏸ Pausar'; }); }
      box.innerHTML = tasks.map(function (t, i) { return '<div style="padding:9px 14px;border-radius:14px;background:rgba(30,32,36,.9);border:1px solid rgba(255,255,255,.18);color:#fff;font:600 13px Inter,system-ui,sans-serif;box-shadow:0 8px 20px rgba(0,0,0,.3);display:flex;align-items:center;gap:10px"><div style="flex:1;min-width:0"><b style="display:block">' + MV.esc(t.label) + (t.paused ? ' · en pausa' : '') + '</b><span style="opacity:.85">' + MV.esc(t.text || 'Trabajando…') + '</span></div>' +
        (t.canPause ? '<button class="f" data-act="bgPause" data-arg="' + i + '" style="pointer-events:auto;flex:none;border:1px solid rgba(255,255,255,.3);background:' + (t.paused ? '#3ecf8e' : 'rgba(255,255,255,.12)') + ';color:' + (t.paused ? '#06210f' : '#fff') + ';border-radius:999px;padding:7px 12px;font:700 12px Inter,system-ui,sans-serif">' + (t.paused ? '▶ Seguir' : '⏸ Pausar') + '</button>' : '') +
          (t.canPause && !t.stopped ? '<button class="f" data-act="bgStop" data-arg="' + i + '" aria-label="Detener" title="Detener (lo ya hecho queda guardado)" style="pointer-events:auto;flex:none;border:1px solid rgba(255,255,255,.3);background:rgba(229,51,63,.85);color:#fff;border-radius:999px;padding:7px 12px;font:700 12px Inter,system-ui,sans-serif">■ Detener</button>' : '') +
          (i === 0 ? '<button class="f" data-act="bgHide" aria-label="Ocultar la barra de cargas" title="Ocultar (las ves en Ajustes › Mis cargas)" style="pointer-events:auto;flex:none;width:30px;height:30px;border:1px solid rgba(255,255,255,.3);background:rgba(255,255,255,.08);color:#fff;border-radius:50%;font:700 13px Inter,system-ui,sans-serif">✕</button>' : '') + '</div>'; }).join('');
    }
    return {
      start: function (label) {
        var t = { label: label, text: '' }, A = window.Android, last = 0; tasks.push(t); paint();
        // Notificación del sistema: así sigue aunque salgas de la app
        if (A && A.bgStart) try { A.bgStart(/^Descargando/.test(label) ? label : 'Publicando · ' + label); } catch (e) {}
        var waiters = []; t.canPause = true;   // el botón Pausar sale desde el principio
        t.stop = function () {
          t.stopped = true; t.paused = false; t.text = 'Deteniendo… guardando lo que ya se hizo'; paint();
          var w = waiters.splice(0); w.forEach(function (r) { r(); });
          // ya no se retoma sola al abrir la app
          var q = /^Librería/.test(label) ? 'pubQ_libreria' : /^Música/.test(label) ? 'pubQ_musica' : /^Tienda/.test(label) ? 'pubQ_tienda' : '';
          if (q) MV.save(q, null);
          MV.bgStopAt = MV.bgStopAt || {}; MV.bgStopAt[label.split(':')[0]] = Date.now();
        };
        t.toggle = function () { t.paused = !t.paused; paint(); if (A && A.bgUpdate) try { A.bgUpdate(t.paused ? 'En pausa · ' + (t.text || '') : t.text || 'Siguiendo…'); } catch (e) {} if (!t.paused) { var w = waiters; waiters = []; w.forEach(function (f) { f(); }); } };
        return {
          /** Antes de cada elemento: si está en pausa, espera a que toques «Seguir» */
          gate: function g() {
            t.canPause = true;
            // LG/Samsung: mientras ves un video la publicación espera (comparten el mismo hilo y el video se trababa)
            if (MV.playing && MV.device && MV.device.webtv) return new Promise(function (r) { (function w() { if (MV.playing) setTimeout(w, 2000); else r(); })(); }).then(g);
            if (t.stopped || !t.paused) return Promise.resolve(); paint(); return new Promise(function (r) { waiters.push(r); }); },
          /** Se tocó «Detener»: la carga termina de guardar lo que ya hizo y no sigue */
          stopped: function () { return !!t.stopped; },
          pause: function () { if (!t.paused) t.toggle(); },
          toggle: function () { t.toggle(); },
          stop: function () { t.stop(); },
          _paused: function () { return !!t.paused; },
          set: function (x) { t.text = x; paint(); var n = Date.now(); if (A && A.bgUpdate && n - last > 1000) { last = n; try { A.bgUpdate(x); } catch (e) {} } },
          done: function (x) { tasks = tasks.filter(function (y) { return y !== t; }); paint(); if (!tasks.length && A && A.bgStop) try { A.bgStop(); } catch (e) {} if (x) MV.toast(x, 5000); }
        };
      },
      busy: function () { return tasks.length; },
      list: function () { return tasks.slice(); },
      repaint: function () { paint(); },
      toggle: function (i) { var t = tasks[+i]; if (t && t.toggle) t.toggle(); },
      stop: function (i) { var t = tasks[+i]; if (t && t.stop) t.stop(); }
    };
  })();
  /** Cambiar el enlace de una carpeta ya publicada (p. ej. pasar a tu MEGA Pro) sin perder portadas ni datos:
   *  se leen las dos carpetas y cada archivo pasa al enlace nuevo del archivo con el mismo nombre. */
  window.MV.relink = function (o) {
    var MV = window.MV, esc = MV.esc;
    MV.modal('<h2>Cambiar el enlace de una carpeta</h2><p class="muted">Pega el enlace con el que publicaste la carpeta y el enlace nuevo (por ejemplo, la misma carpeta copiada a tu MEGA Pro). Se conservan las portadas, la información y el orden.</p>' +
      '<label class="lbl">Enlace anterior</label><input class="in f" id="rlOld" placeholder="https://mega.nz/folder/…" autocomplete="off">' +
      '<label class="lbl">Enlace nuevo</label><input class="in f" id="rlNew" placeholder="https://mega.nz/folder/…" autocomplete="off">' +
      '<p class="muted" id="rlMsg"></p><div class="btns"><button class="btn f" id="rlGo">Cambiar enlace</button><button class="btn ghost f" data-act="closeModal">Cancelar</button></div>');
    var go = document.getElementById('rlGo');
    go.onclick = function () {
      var a = document.getElementById('rlOld').value.trim(), b = document.getElementById('rlNew').value.trim(), m = document.getElementById('rlMsg');
      if (!/^https?:\/\//.test(a) || !/^https?:\/\//.test(b)) { m.textContent = 'Pega los dos enlaces completos'; return; }
      go.disabled = true; m.textContent = 'Leyendo las dos carpetas…';
      var nm = function (f) { return String(f.file || f.title || '').toLowerCase() + '|' + String(f.entry || '').toLowerCase(); };
      Promise.all([o.list(a), o.list(b)]).then(function (r) {
        var oldBy = {}, newBy = {};
        (r[0] || []).forEach(function (f) { if (f.url) oldBy[f.url + '|' + (f.entry || '')] = nm(f); });
        (r[1] || []).forEach(function (f) { if (f.url) newBy[nm(f)] = f.url; });
        // también por nombre del comprimido (los libros/canciones dentro de un .zip comparten el enlace del .zip)
        var oldPack = {}, newPack = {};
        (r[0] || []).forEach(function (f) { if (f.url) oldPack[f.url] = String(f.file || f.title || '').toLowerCase(); });
        (r[1] || []).forEach(function (f) { if (f.url) newPack[String(f.file || f.title || '').toLowerCase()] = f.url; });
        var ch = 0, miss = 0;
        var list = o.raw().map(function (x) {
          var u = o.urlOf(x), e = o.entryOf ? o.entryOf(x) || '' : '';
          if (u === a) { ch++; return o.setUrl(x, b); }
          var k = oldBy[u + '|' + e], nu = k && newBy[k];
          if (!nu && e && oldPack[u]) nu = newPack[oldPack[u]];
          if (!nu && oldBy[u + '|'] !== undefined) nu = newBy[oldBy[u + '|']];
          if (nu) { ch++; return o.setUrl(x, nu); }
          if (k !== undefined || oldPack[u] !== undefined) miss++;
          return x;
        });
        if (!ch) { go.disabled = false; m.textContent = 'No encontré elementos publicados con ese enlace anterior' + (miss ? ' (' + miss + ' sin su archivo en la carpeta nueva)' : '') + '.'; return; }
        m.textContent = 'Guardando…';
        return o.push(list).then(function () { MV.closeModal(true); MV.toast(ch + ' enlaces cambiados' + (miss ? ' · ' + miss + ' no estaban en la carpeta nueva (siguen con el enlace anterior)' : ''), 7000); MV.rerender(); });
      }).catch(function (e) { go.disabled = false; m.textContent = 'No se pudo: ' + ((e && e.message) || ''); });
    };
  };
  /** Diario de publicaciones: cada elemento listo queda anotado en el equipo (IndexedDB) hasta que llega a la nube.
   *  Si el celular se apaga o se reinicia, al abrir se sube primero lo anotado. */
  var JT = {};
  window.MV.pubJournal = function (key, items) {
    var MV = window.MV; clearTimeout(JT[key]);
    if (!items) { MV.idbSet('pubPend_' + key, null); return; }
    JT[key] = setTimeout(function () { MV.idbSet('pubPend_' + key, items.length ? items.slice() : null); }, 500);
  };
  window.MV.pubFlush = function (key, rawFn, keyFn, pushFn) {
    var MV = window.MV;
    return MV.idbGet('pubPend_' + key).catch(function () { return null; }).then(function (pend) {
      if (!pend || !pend.length) return 0;
      var cur = rawFn(), have = {}; cur.forEach(function (x) { have[keyFn(x)] = 1; });
      var add = pend.filter(function (x) { return x && !have[keyFn(x)]; });
      if (!add.length) { MV.idbSet('pubPend_' + key, null); return 0; }
      return pushFn(add.concat(cur)).then(function () { if (MV.acct && MV.acct.pushError) return 0; MV.idbSet('pubPend_' + key, null); return add.length; });
    });
  };
  /** MEGA error 509 (límite de descarga gratis): la carga espera 30 min y sigue sola donde iba */
  window.MV.isQuota = function (e) { return /error 509|l[ií]mite de descarga/i.test(String((e && e.message) || e || '')); };
  window.MV.quotaWait = function (task) {
    var MV = window.MV, at = new Date(Date.now() + 30 * 60000);
    var t = 'MEGA llegó a su límite de descarga gratis. Sigo solo a las ' + at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    if (task && task.set) task.set(t);
    if (!MV._qToast || Date.now() - MV._qToast > 600000) { MV._qToast = Date.now(); MV.toast(t + ' (no se pierde nada de lo avanzado)', 7000); }
    var end = Date.now() + 30 * 60000;
    // se espera de a poco para que «Detener» funcione al instante
    function w() { if (task && task.stopped && task.stopped()) return Promise.resolve(); if (Date.now() >= end) return task && task.gate ? task.gate() : null; return MV.sleep(5000).then(w); }
    return w();
  };
  if (window.MV && window.MV.ACT) {
    window.MV.ACT.bgPause = function (i) { window.MV.bg.toggle(i); };
    window.MV.ACT.bgStop = function (i) {
      var MV = window.MV, t = MV.bg.list()[+i]; if (!t) return;
      // Doble confirmación tocando otra vez (en TV no hay ventanas de confirmar cómodas)
      if (t._askStop && Date.now() - t._askStop < 5000) { MV.bg.stop(i); MV.toast('Carga detenida. Lo que ya se publicó queda guardado.', 4500); return; }
      t._askStop = Date.now(); MV.toast('Toca «Detener» otra vez para confirmar', 3000);
    };
    window.MV.ACT.bgHide = function () { MV._bgHid = true; MV.save('bgHide', true); MV.bg.repaint(); if (document.getElementById('bgPane')) MV.rerender(); MV.toast('Las cargas siguen trabajando: míralas en Ajustes › Mis cargas', 4500); };
    window.MV.ACT.bgShow = function () { var h = !(MV._bgHid != null ? MV._bgHid : MV.load('bgHide', false)); MV._bgHid = h; MV.save('bgHide', h); MV.bg.repaint(); if (MV.rerenderQuiet) MV.rerenderQuiet(); else MV.rerender(); };
  }
  // Ajustes › Mis cargas: lo que se está publicando o descargando, con Pausar/Seguir, y lo que quedó pendiente
  if (window.MV && window.MV.SETTINGS) window.MV.SETTINGS.tasks = function () {
    var MV = window.MV, ts = MV.bg.list(), hid = MV._bgHid != null ? MV._bgHid : MV.load('bgHide', false), esc = MV.esc;
    var Q = [['pubQ_libreria', 'Librería'], ['pubQ_tienda', 'Tienda'], ['pubQ_musica', 'Música de MiVibra']].map(function (q) { var v = MV.load(q[0], null); return v && v.urls && v.urls.length ? q[1] + ': ' + v.urls.length + (v.urls.length === 1 ? ' enlace por publicar' : ' enlaces por publicar') : ''; }).filter(Boolean);
    return '<div class="panel glass" id="bgPane" data-n="' + ts.length + '"><h2>Mis cargas</h2><p>Publicaciones y descargas que están trabajando en segundo plano. Siguen aunque salgas de la app.</p>' +
      (ts.length ? ts.map(function (t, i) {
        return '<div class="line"><div class="t"><b>' + esc(t.label) + '</b><span id="bgt-' + i + '">' + esc((t.paused ? 'En pausa · ' : '') + (t.text || 'Trabajando…')) + '</span></div>' +
          (t.canPause && !t.stopped ? '<button class="btn ghost sm f" id="bgb-' + i + '" data-act="bgPause" data-arg="' + i + '">' + (t.paused ? '▶ Seguir' : '⏸ Pausar') + '</button><button class="btn ghost sm f" data-act="bgStop" data-arg="' + i + '">■ Detener</button>' : '') + '</div>';
      }).join('') : '<p class="muted">Ahora no hay ninguna carga en curso.</p>') +
      (Q.length ? '<p class="muted" style="margin-top:10px">Pendiente: ' + esc(Q.join(' · ')) + '</p>' : '') +
      '<div class="line"><div class="t"><b>Barra de cargas en pantalla</b><span>' + (hid ? 'Oculta: las cargas solo se ven aquí' : 'Visible abajo a la izquierda mientras hay cargas') + '</span></div><button class="btn ghost sm f" data-act="bgShow">' + (hid ? 'Mostrar' : 'Ocultar') + '</button></div></div>';
  };
  var MV = window.MV;
  if (!MV || !MV.VIEWS) return;
  var BASE = 'https://simank19.github.io/mivibra-tv/movimiento/';
  var LOCAL = 'https://appassets.androidplatform.net/games/';
  var A = window.Android, NATIVE = !!(A && typeof A.gameGet === 'function');
  var esc = MV.esc || function (s) { return String(s); };
  var CTRL = { cel: 'Celular como mando', bt: 'Control Bluetooth', rem: 'Control remoto', tac: 'Táctil', cam: 'Con tu cuerpo (cámara)' };

  // ---------- Estado guardado ----------
  // inst: { id: { huella, version, files: [rutas], at } } · files: { ruta: huella del archivo }
  var ST = MV.load('tienda', null) || { inst: {}, files: {} };
  // Carreras RC ya estaba en Movimiento antes de la Tienda: queda puesto para todos (se juega desde la web);
  // en la app se puede descargar para jugar sin internet.
  if (!ST.v) { ST.v = 1; if (!ST.inst.rc) ST.inst.rc = { remote: true, files: [], at: Date.now(), tipo: 'juego' }; MV.save('tienda', ST); }
  function save() { MV.save('tienda', ST); }
  // ---------- Juegos que el superadministrador carga por enlace (app/config.tiendaExtra, los ven todos) ----------
  // formato: web (.zip con index.html o página .html) · rom (consolas) · apk (Android) · pc (.exe/.zip, MiVibra para PC)
  var HAS = !!(A && typeof A.storeGet === 'function'), DESK = !!(MV.device && MV.device.desktop);
  var FMT = { web: 'Juego web', rom: 'ROM de consola', apk: 'App Android', pc: 'Juego de PC' };
  function isAdmin() { return !!(MV.acct && MV.acct.isAdmin && MV.acct.isAdmin()); }
  function hash(t) { var h = 5381; t = String(t); for (var i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0; return h.toString(36); }
  function zipUrl(u) { return /\.zip([?#]|$)/i.test(u || ''); }
  var RAWT = null;
  function extraRaw() {
    // primero lo último que llegó de la nube (aunque el resto de la configuración aún no haya cargado)
    var p = MV.acct && MV.acct.partItems && MV.acct.partItems('tienda'), c = MV.acct && MV.acct.config, l = p || (c && c.tiendaExtra);
    if (Array.isArray(l)) { if (l !== RAWT) { RAWT = l; MV.save('tiendaExtra', l); } return l.filter(function (x) { return x && typeof x === 'object'; }); }
    var m = MV.load('tiendaExtra', []); return Array.isArray(m) ? m.filter(function (x) { return x && typeof x === 'object'; }) : [];
  }
  function avail(g) {
    var f = g.formato; if (!f) return true;
    if (DESK) return f === 'rom' || f === 'pc' || (f === 'web' && !zipUrl(g.url));
    if (HAS) return f !== 'pc';
    return f === 'web' && !zipUrl(g.url);
  }
  function extra() { return extraRaw().map(function (x) { return Object.assign({ tipo: 'juego' }, x, { ext: 1, huella: 'x' + hash(x.url + '|' + (x.version || '')) }); }).filter(function (g) { return isAdmin() || avail(g); }); }
  function hiddenIds() { var c = MV.acct && MV.acct.config; if (c && c.tiendaOcultos) { MV.save('tiendaOcultos', c.tiendaOcultos); return c.tiendaOcultos; } return MV.load('tiendaOcultos', []) || []; }
  // Juegos propios que se abren sin descargar (deportes con tu cuerpo)
  var PROP = (MV.JUEGOS || []).map(function (j) { return { id: j.id, tipo: 'juego', propio: 1, ruta: j.ruta, nombre: j.t, dep: j.dep, categoria: j.cat, corto: j.c, descripcion: j.d, jugadores: j.j, modos: j.mod, controles: ['cam', 'cel', 'rem'], portada: 'tienda/m/' + j.id + '.jpg', video: 'tienda/m/' + j.id + '.mp4' }; });
  function allCat() { var hid = hiddenIds(); return (CAT || MV.load('tiendaCat', []) || []).concat(PROP).filter(function (g) { g._oculto = hid.indexOf(g.id) >= 0; return !g._oculto || isAdmin(); }).concat(extra()); }
  var CAT = null, catP = null, busy = {}, tab = 'tienda', catSel = 'Todos', Q = '', sysSel = '';

  function load(force) {
    if (catP && !force) return catP;
    catP = MV.getSmallJSON(BASE + 'tienda.json?t=' + Math.floor(Date.now() / 60000)).then(function (j) {
      CAT = (j && j.juegos) || []; MV.save('tiendaCat', CAT); return CAT;
    }).catch(function () { CAT = MV.load('tiendaCat', []) || []; return CAT; });
    return catP;
  }
  function byId(id) { return allCat().filter(function (g) { return g.id === id; })[0]; }
  function installed(g) { return !!(g.propio || ST.inst[g.id]); }
  function needsUpdate(g) { var i = ST.inst[g.id]; return !!(i && !i.remote && g.huella && i.huella !== g.huella); }
  function updates() { return allCat().filter(needsUpdate); }
  function mb(b) { return b ? (b / 1048576 < 10 ? (b / 1048576).toFixed(1) : Math.round(b / 1048576)) + ' MB' : ''; }
  var BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  function media(p) {
    p = p || '';
    if (/^mvdoc:/.test(p)) return (MV.ptSrc && MV.ptSrc(p)) || BLANK;   // imagen sacada del propio juego (guardada en la nube)
    var m = p.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=download&)?id=)([\w-]{10,})/);
    if (m) return /\.(mp4|webm)|video/i.test(p) ? 'https://drive.usercontent.google.com/download?id=' + m[1] + '&export=download&confirm=t' : 'https://drive.google.com/thumbnail?id=' + m[1] + '&sz=w1280';
    if (/dropbox\.com\//.test(p)) return p.replace(/[?&](dl|raw)=\d/, '') + (p.indexOf('?') < 0 ? '?' : '&') + 'raw=1';
    return /^https?:/.test(p) ? p : BASE + p;
  }

  // ---------- Descargar / actualizar / desinstalar ----------
  function install(g) { return busy[g.id] ? Promise.resolve() : MV.hold('td-' + g.id, 'Descargando · ' + g.nombre, install0(g)); }
  function install0(g) {
    if (busy[g.id]) return Promise.resolve();
    if (g.ext) return installExt(g);
    var todo = (g.archivos || []).filter(function (f) { return !NATIVE || ST.files[f.p] !== f.h; });
    var total = todo.reduce(function (a, f) { return a + (f.s || 0); }, 0) || 1, done = 0;
    busy[g.id] = 0; paint(g);
    var q = todo.slice(), fail = null;
    function worker() {
      var f = q.shift(); if (!f || fail) return Promise.resolve();
      if (!NATIVE) return worker();   // sin la app (navegador): se juega desde la web
      return MV.call('gameGet', [BASE + f.p + '?v=' + f.h, f.p]).then(function () {
        ST.files[f.p] = f.h; done += f.s || 0; busy[g.id] = Math.min(99, Math.round(done / total * 100)); paint(g);
      }, function (e) { fail = e; }).then(worker);
    }
    return Promise.all([worker(), worker(), worker()]).then(function () {
      if (fail) throw fail;
      ST.inst[g.id] = { huella: g.huella, version: g.version, files: (g.archivos || []).map(function (f) { return f.p; }), at: Date.now(), tipo: g.tipo, de: g.de || '' };
      save(); delete busy[g.id];
      MV.toast((g.tipo === 'dlc' ? 'Expansión lista: ' : 'Listo: ') + g.nombre + (g.tipo === 'dlc' ? '' : ' ya está en GameStore'), 3500);
      paint(g); refresh();
    }).catch(function (e) {
      save(); delete busy[g.id]; paint(g);
      MV.toast('No se pudo descargar ' + g.nombre + ': ' + ((e && e.message) || 'revisa tu conexión') + '. Lo bajado se guarda y sigue donde quedó.', 5000);
    });
  }
  function uninstall(g) {
    if (g.ext) { var i = ST.inst[g.id] || {}; delete ST.inst[g.id]; save(); try { if (HAS && A.storeDel) A.storeDel(g.id, i.path || ''); } catch (e) {}
      if (i.formato === 'rom' && MV.ACT.scanRoms) setTimeout(function () { MV.ACT.scanRoms(); }, 300);
      MV.toast(g.nombre + (i.formato === 'apk' ? ' se quitó de la Tienda (la app se desinstala desde los ajustes de Android)' : ' se desinstaló'), 3500); refresh(); return Promise.resolve(); }
    var mine = (ST.inst[g.id] || {}).files || [];
    // expansiones de este juego también se quitan
    Object.keys(ST.inst).forEach(function (k) { if (ST.inst[k].de === g.id) { mine = mine.concat(ST.inst[k].files || []); delete ST.inst[k]; } });
    delete ST.inst[g.id];
    var used = {}; Object.keys(ST.inst).forEach(function (k) { (ST.inst[k].files || []).forEach(function (p) { used[p] = 1; }); });
    var del = mine.filter(function (p, i, a) { return !used[p] && a.indexOf(p) === i; });
    save();
    return Promise.all(del.map(function (p) { delete ST.files[p]; return NATIVE ? MV.call('gameDel', [p]).catch(function () {}) : null; })).then(function () {
      save(); MV.toast(g.nombre + ' se desinstaló', 2500); refresh();
    });
  }
  /** Abre un juego de la tienda (desde la memoria si está descargado completo). */
  function play(g) {
    if (g.ext) return playExt(g);
    if (g.propio) { if (MV.mvOpen) MV.mvOpen(BASE + g.ruta); else location.href = BASE + g.ruta; return; }
    var dl = Object.keys(ST.inst).filter(function (k) { return ST.inst[k].de === g.id; });
    var local = NATIVE && (g.archivos || []).every(function (f) { return ST.files[f.p]; });
    var url = (local ? LOCAL : BASE) + g.ruta + (dl.length ? '?dlc=' + dl.join(',') : '');
    if (MV.mvOpen) MV.mvOpen(url); else location.href = url;
  }
  function installExt(g) {
    var f = g.formato;
    // juego web sin la app (o en el PC): se juega directo desde su página
    if (f === 'web' && (!HAS || DESK)) { ST.inst[g.id] = { ext: 1, formato: f, remote: true, huella: g.huella, at: Date.now(), tipo: 'juego' }; save(); MV.toast('Listo: ' + g.nombre + ' ya está en GameStore', 3500); paint(g); refresh(); return Promise.resolve(); }
    if (!HAS) { MV.toast('Este juego se descarga en la app de MiVibra (TV, celular o PC)', 4000); return Promise.resolve(); }
    busy[g.id] = 0; paint(g);
    var src = /mediafire\.com\//i.test(g.url) && MV.bookSrc ? MV.bookSrc({ url: g.url }) : Promise.resolve(g.url);
    return src.then(function (u) { return MV.call('storeGet', [JSON.stringify({ kind: f, url: u, gid: g.id, name: g.archivo || g.nombre })], function (p) { if (p >= 0) { busy[g.id] = Math.min(99, p); paint(g); } }); }).then(function (r) {
      r = r || {}; delete busy[g.id];
      ST.inst[g.id] = { ext: 1, formato: f, huella: g.huella, version: g.version, ruta: r.ruta || '', path: r.path || '', at: Date.now(), tipo: 'juego' }; save();
      if (f === 'rom' && g.sistema && r.path && MV.S && MV.S.prefs) { MV.S.prefs.romSystem = MV.S.prefs.romSystem || {}; MV.S.prefs.romSystem[r.path] = g.sistema; if (MV.savePrefs) MV.savePrefs(); }
      if (f === 'rom' && MV.ACT.scanRoms) setTimeout(function () { MV.ACT.scanRoms(); }, 300);
      MV.toast(f === 'apk' ? 'Sigue los pasos del instalador de Android para ' + g.nombre : 'Listo: ' + g.nombre + (f === 'rom' ? ' ya está en Juegos › ' + ((sysOf(g.sistema) || {}).name || 'tu consola') : f === 'pc' ? ' ya está en tus juegos' : ' ya está en GameStore'), 4500);
      paint(g); refresh();
    }).catch(function (e) {
      delete busy[g.id]; paint(g);
      var ex = extOfGame(g), rs = g.formato === 'web' ? romSystemsFor(ex) : [];
      if (rs.length) return MV.toast(g.nombre + ' es una ROM (.' + ex + ') pero se publicó como Juego web' + (isAdmin() ? ': edítalo y elige formato ROM y la consola (' + rs.map(function (x) { return x.name; }).slice(0, 4).join(', ') + ').' : '. Avísale al administrador.'), 8000);
      MV.toast('No se pudo descargar ' + g.nombre + ': ' + ((e && e.message) || 'revisa tu conexión'), 6000);
    });
  }
  function playExt(g) {
    var i = ST.inst[g.id] || {};
    if (g.formato === 'web') { var url = i.ruta ? LOCAL + i.ruta : media(g.url); if (MV.mvOpen) MV.mvOpen(url); else location.href = url; return; }
    if (g.formato === 'rom') { var n = (g.archivo || i.path || '').split(/[\\/]/).pop(); MV.playRom({ path: i.path, name: n || g.nombre, ext: (n.split('.').pop() || '').toLowerCase() }); return; }
    if (g.formato === 'pc') { if (!(A && A.storeOpen && A.storeOpen(i.path))) MV.toast('No se pudo abrir ' + g.nombre); return; }
    MV.toast(g.nombre + ' está instalada en Android: ábrela desde Juegos › Android', 4000);
  }
  MV.tienda = { updates: function () { return updates().length; }, newCount: function () { return allCat().filter(function (g) { return g.tipo !== 'dlc' && !installed(g); }).length; }, load: load, installedGames: function () { return Object.keys(ST.inst).map(function (k) { var g = byId(k); return g && g.tipo !== 'dlc' && (!g.formato || g.formato === 'web') ? g : null; }).filter(Boolean); }, dlcOf: function (id) { return Object.keys(ST.inst).filter(function (k) { return ST.inst[k].de === id; }).length; }, play: function (id) { var g = byId(id); if (g) play(g); } };

  // ---------- Dibujo ----------
  function state(g) { return busy[g.id] != null ? 'busy' : needsUpdate(g) ? 'upd' : installed(g) ? 'inst' : 'new'; }
  function btnHtml(g, big) {
    var st = state(g), cls = 'btn f' + (big ? '' : ' sm');
    if (st === 'busy') return '<div class="td-prog"><span>Descargando · ' + (busy[g.id] || 0) + ' %</span><i style="width:' + (busy[g.id] || 0) + '%"></i></div>';
    if (st === 'upd') return '<button class="' + cls + '" data-act="tdGet" data-arg="' + esc(g.id) + '">Actualizar</button>';
    if (st === 'inst' && g.formato === 'apk') return '<span class="muted">Instalada en Android</span>';
    if (st === 'inst') return g.tipo === 'dlc' ? '<span class="muted">Instalada</span>' : '<button class="' + cls + '" data-act="tdPlay" data-arg="' + esc(g.id) + '">Jugar</button>';
    return '<button class="' + cls + '" data-act="tdGet" data-arg="' + esc(g.id) + '">Descargar' + (big && g.tamano ? ' · ' + mb(g.tamano) : '') + '</button>';
  }
  function badge(g) {
    var st = state(g);
    if (st === 'upd') return '<em class="td-tag up">Novedades</em>';
    if (st === 'inst') return '<em class="td-tag ok">Instalado</em>';
    if (g.nuevo !== false && (!g.fecha || Date.now() - Date.parse(g.fecha) < 30 * 864e5)) return '<em class="td-tag nw">Nuevo</em>';
    return '';
  }
  function card(g) { try { return card0(g); } catch (e) { console.error('tienda card', g, e); return ''; } }
  function card0(g) {
    if (IARX.test(g.portada || '')) g = Object.assign({}, g, { portada: '' });   // el logo de Internet Archive no es la carátula
    return '<div class="td-card glass' + (g.formato === 'rom' ? ' td-box' : '') + '"><button class="td-img f" data-act="tdOpen" data-arg="' + esc(g.id) + '" aria-label="' + esc(g.nombre) + '">' +
      (g.portada ? '<img src="' + esc(media(g.portada)) + '" alt="" loading="lazy" onerror="this.remove()">' : '') + badge(g) + '</button>' +
      '<div class="td-body">' + (isAdmin() ? '<button class="td-del f" data-act="tdRemove" data-arg="' + esc(g.id) + '" aria-label="Eliminar de la Tienda" title="Eliminar de la Tienda">✕</button>' : '') + '<b>' + esc(g.nombre) + (g._oculto ? ' <small class="muted">(oculto)</small>' : '') + '</b><span class="muted">' + esc((g.formato ? FMT[g.formato] + (g.ext && isAdmin() && !avail(g) ? ' · no disponible aquí' : '') + ' · ' : '') + (g.corto || g.categoria || '')) + '</span><div id="tdB-' + esc(g.id) + '">' + btnHtml(g) + '</div></div></div>';
  }
  /** La tienda de la versión de TV ve qué está instalado y cuánto va cada descarga */
  var natT = 0;
  function natPush() { try { if (A && A.natStore) A.natStore(JSON.stringify({ inst: Object.keys(ST.inst), busy: busy })); } catch (e) {} }
  /** Catálogo completo (la lista pública + las carpetas que publicaste) para la tienda de la versión de TV */
  function natCat() {
    try { if (A && A.natReply) A.natReply('storeCat', JSON.stringify(allCat().filter(function (g) { return g.tipo !== 'dlc' && !g.propio; }).map(function (g) {
      var pt = g.portada || ''; if (IARX.test(pt)) pt = ''; var img = ''; try { img = pt ? media(pt) : ''; } catch (e) {}
      return { id: g.id, nombre: g.nombre || '', portada: /^https?:/.test(img) ? img : '', sistema: (sysOf(g.sistema) || {}).name || g.sistema || '', categoria: g.categoria || '', corto: g.lema || g.corto || g.descripcion || '', desc: g.descripcion || '', jugadores: g.jugadores || '', dep: g.dep || '', destacado: !!g.destacado, controles: g.controles || [], video: /^tienda\/.*\.mp4$/.test(g.video || '') ? g.video.slice(7, -4) : '', formato: g.formato || '' };
    }))); } catch (e) {}
  }
  function paint(g) {
    clearTimeout(natT); natT = setTimeout(natPush, 250);
    var el = document.getElementById('tdB-' + g.id); if (el) el.innerHTML = btnHtml(g);
    var m = document.getElementById('tdM-' + g.id); if (m) m.innerHTML = m.className === 'gs-go' ? gsMain(g) : btnHtml(g, true);
  }
  function refresh() { if (MV.viewName && (MV.viewName() === 'tienda' || MV.viewName() === 'movimiento' || MV.viewName() === 'juego') && !MV.modalOpen()) MV.rerender(); }

  MV.VIEWS.tienda = function () {
    try { return tiendaView(); } catch (e) {
      console.error(e); window.__e=e.stack;
      return MV.topHtml('GameStore', '') + '<div class="banner glass"><div class="t"><b>No se pudo mostrar la tienda</b><br><span class="muted">' + esc(String(e && e.message || e)) + '</span></div><button class="btn f" data-act="nav" data-arg="games">Volver</button></div>';
    }
  };
  // ---------- GameStore: pantalla principal (maqueta aprobada) ----------
  // Los juegos de MiVibra que se abren de una vez (juegosmv.js) van junto con los de la lista pública y los del administrador
  var PLAYI = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 3l15 9-15 9z" fill="currentColor" stroke="none"/></svg>';
  var ORDEN = ['Con tu cuerpo', 'Carreras', 'Puntería', 'Estadio', 'Fiesta'];
  function gsSub(g) { return g.formato ? FMT[g.formato] : (g.dep ? g.dep + ' · ' : '') + (g.corto || ''); }
  function gsCard(g) {
    try {
      var pt = IARX.test(g.portada || '') ? '' : g.portada;
      return '<button class="gs-card f" data-act="tdOpen" data-arg="' + esc(g.id) + '" data-fid="gs-' + esc(g.id) + '"><span class="gs-im">' + (pt ? '<img src="' + esc(media(pt)) + '" alt="" loading="lazy" decoding="async" onerror="this.remove()">' : '') +
        (busy[g.id] != null ? '<em>' + busy[g.id] + ' %</em>' : state(g) === 'upd' ? '<em>Actualizar</em>' : '') + '</span><b>' + esc(g.nombre) + (g._oculto ? ' (oculto)' : '') + '</b><small>' + esc(gsSub(g)) + '</small></button>';
    } catch (e) { console.error('gs card', g, e); return ''; }
  }
  function gsMain(g, big) {
    var st = state(g);
    if (st === 'busy') return btnHtml(g, true);
    var act = st === 'inst' ? 'tdPlay' : 'tdGet', tx = st === 'inst' ? 'Jugar' : st === 'upd' ? 'Actualizar' : 'Descargar' + (g.tamano ? ' · ' + mb(g.tamano) : '');
    if (st === 'inst' && g.formato === 'apk') return '<span class="muted">Instalada en Android</span>';
    return '<button class="gs-play f" data-act="' + act + '" data-arg="' + esc(g.id) + '" data-fid="gs-go"' + (big ? ' data-autofocus' : '') + '>' + (st === 'inst' ? PLAYI : '') + esc(tx) + '</button>' + (st === 'upd' ? '<button class="gs-b f" data-act="tdPlay" data-arg="' + esc(g.id) + '">Jugar</button>' : '');
  }
  function gsMeta(g) { var j = String(g.jugadores || '').split(' · '); return [j[0] ? j[0] + (j[0] === '1' ? ' jugador' : /jugador/.test(j[0]) ? '' : ' jugadores') + (j[1] ? ' · ' + j[1] : '') : '', [].concat(g.controles || []).map(function (c) { return CTRL[c] || c; }).join(', ')].filter(Boolean).join(' · '); }
  function tiendaView() {
    var all = allCat(), games = all.filter(function (g) { return g.tipo !== 'dlc'; }), adm = isAdmin();
    var ups = updates(), mine = games.filter(function (g) { return !g.propio && installed(g); });
    var hb = function (act, arg, t, on) { return '<button class="gs-b f' + (on ? ' on' : '') + '" data-act="' + act + '"' + (arg ? ' data-arg="' + arg + '"' : '') + ' data-fid="gsh-' + (arg || act) + '">' + t + '</button>'; };
    var admin = adm ? '<div class="gs-adm">' + hb('tdNew', '', 'Cargar juego') + hb('tdRomDir', '', 'Carpeta de ROMs') + hb('tdFixCovers', '', 'Completar carátulas') + hb('tdRelink', '', 'Cambiar enlace') + hb('nav', 'mvmarcas', 'Logos y marcas') + '</div>' : '';
    var back = '<button class="gs-back f" data-act="tdTab" data-arg="tienda" aria-label="Volver a GameStore">' + MV.BACKI + '</button>';
    if (tab === 'mios') return '<div class="gs"><div class="gs-h">' + back + '<h1>Mis juegos</h1></div>' + (mine.length ? '<div class="gs-grid">' + mine.map(gsCard).join('') + '</div><p class="muted" style="margin-top:18px">Para liberar espacio, abre un juego y elige Desinstalar.</p>' : '<p class="muted">Aquí quedan los juegos que descargues. Los de MiVibra que se juegan con tu cuerpo no necesitan descarga.</p>') + '</div>';
    if (tab === 'upd') return '<div class="gs"><div class="gs-h">' + back + '<h1>Novedades</h1></div>' + (ups.length ? '<div class="btns" style="margin-bottom:14px"><button class="gs-play f" data-act="tdUpdAll">Actualizar todo</button></div><div class="gs-grid">' + ups.map(gsCard).join('') + '</div>' : '<p class="muted">Todo está al día.</p>') + '</div>';
    var roms = games.filter(function (g) { return g.formato === 'rom'; }), bySys = {};
    roms.forEach(function (g) { (bySys[g.sistema || '?'] = bySys[g.sistema || '?'] || []).push(g); });
    var sx = sysSel && sysOf(sysSel);
    if (sysSel && !bySys[sysSel]) sysSel = '';
    var box = '<div class="booksearch gs-q"><input class="in f" id="tdQ" placeholder="' + (sysSel ? 'Buscar en ' + esc((sx || {}).name || 'esta consola') : 'Buscar un juego') + '…" value="' + esc(Q) + '" autocomplete="off" enterkeyhint="search"></div>';
    if (Q) {
      var w = MV.norm(Q).split(' ').filter(Boolean), hit = (sysSel ? (bySys[sysSel] || []) : games).filter(function (g) { var t = MV.norm([g.nombre, g.dep, g.categoria, g.corto, g.descripcion, g.genero].join(' ')); return w.every(function (x) { return t.indexOf(x) >= 0; }); });
      return '<div class="gs"><div class="gs-h"><h1>GameStore</h1></div>' + box + '<p class="muted" style="margin:12px 0">' + (hit.length ? hit.length + (hit.length === 1 ? ' juego' : ' juegos') + ' para “' + esc(Q) + '”' : 'No encontré “' + esc(Q) + '” en GameStore') + '</p><div class="gs-grid">' + hit.filter(function (g) { return g.formato !== 'rom'; }).map(gsCard).join('') + '</div><div class="td-grid" style="margin-top:16px">' + hit.filter(function (g) { return g.formato === 'rom'; }).map(card).join('') + '</div></div>';
    }
    if (sysSel) {   // una consola por dentro: con sus filtros y sus cajas
      var shown = bySys[sysSel], yr = function (g) { var m = /\b(19[5-9]\d|20[0-4]\d)\b/.exec([g.corto, g.descripcion].join(' ')); return m ? m[1] : ''; };
      if (MV.flt) shown = MV.flt.apply('td-' + sysSel, shown, [
        { key: 'gen', label: 'Género', of: function (g) { return String(g.categoria || '').split(/\s*[,/]\s*/); } }, { key: 'ano', label: 'Año', of: yr }, { key: 'jug', label: 'Jugadores', of: function (g) { return g.jugadores ? String(g.jugadores) : ''; } }
      ], [['rec', 'Recientes', null], ['az', 'Nombre A–Z', function (a, b) { return String(a.nombre).localeCompare(String(b.nombre), 'es'); }], ['ano', 'Año', function (a, b) { return (+yr(a) || 9999) - (+yr(b) || 9999); }]]);
      return '<div class="gs"><div class="gs-h"><button class="gs-back f" data-act="tdSysOpen" data-arg="" aria-label="Volver a las consolas">' + MV.BACKI + '</button>' + (CLOGO.indexOf(sysSel) >= 0 ? '<img class="gs-slg" src="img/consolelogos/c-' + esc(sysSel) + '.webp" alt="" onerror="this.remove()">' : '') + '<h1>' + esc(sx ? sx.name : 'Otras consolas') + '</h1><span class="muted">' + bySys[sysSel].length + '</span></div>' + box +
        '<div style="margin:0 0 12px">' + (MV.flt ? MV.flt.bar('td-' + sysSel) : '') + '</div><div class="td-grid">' + shown.map(card).join('') + '</div></div>';
    }
    var base = games.filter(function (g) { return g.formato !== 'rom'; }), nc = Object.keys(bySys).length;
    var star = base.filter(function (g) { return g.destacado; })[0] || base[0];
    var otras = base.map(function (g) { return g.categoria; }).filter(function (c, i, a) { return c && ORDEN.indexOf(c) < 0 && a.indexOf(c) === i; });
    var cats = ['Todos'].concat(ORDEN.filter(function (c) { return base.some(function (g) { return g.categoria === c; }); }), nc ? ['Consolas'] : [], otras);
    if (cats.indexOf(catSel) < 0) catSel = 'Todos';
    var body = '';
    if (catSel === 'Consolas') body = '<div class="td-sysgrid">' + Object.keys(bySys).map(function (id) { return { y: sysOf(id) || { id: id, name: 'Otras consolas' }, n: bySys[id].length }; }).sort(function (a, b) { return b.n - a.n; }).map(function (f) {
      var lg = CLOGO.indexOf(f.y.id) >= 0 ? '<img src="img/consolelogos/c-' + f.y.id + '.webp" alt="" onerror="this.remove()">' : '<b>' + esc(f.y.mono || f.y.name) + '</b>';
      return '<button class="td-sys f" data-act="tdSysOpen" data-arg="' + esc(f.y.id) + '" style="--c:' + (f.y.color || '#444') + '"><span class="td-syslg">' + lg + '</span><span class="td-sysn">' + esc(f.y.name) + '</span><i>' + f.n + (f.n === 1 ? ' juego' : ' juegos') + '</i></button>';
    }).join('') + '</div>';
    else body = '<div class="gs-grid">' + base.filter(function (g) { return catSel === 'Todos' ? g !== star || base.length < 3 : g.categoria === catSel; }).map(gsCard).join('') + '</div>';
    return '<div class="gs gs-main">' + (star ? '<section class="gs-hero"><img class="gs-bg" src="' + esc(media(star.portada)) + '" alt="" decoding="async">' +
        '<div class="gs-h"><h1>GameStore</h1>' + (ups.length ? hb('tdTab', 'upd', 'Novedades · ' + ups.length) : '') + (mine.length ? hb('tdTab', 'mios', 'Mis juegos') : '') + hb('mvEditor', '', 'Mi avatar') + '</div>' +
        '<div class="gs-tx"><h2>' + esc(star.nombre) + '</h2><p>' + esc(star.lema || star.corto || '') + '</p><small>' + esc(gsMeta(star)) + '</small><div class="gs-bs"><span id="tdM-' + esc(star.id) + '" class="gs-go">' + gsMain(star, true) + '</span>' + hb('tdOpen', star.id, 'Ver más') + '</div></div></section>' : '<div class="gs-h"><h1>GameStore</h1></div>') +
      '<div class="gs-cats">' + cats.map(function (c) { return '<button class="gs-b f' + (catSel === c ? ' on' : '') + '" data-act="tdCat" data-arg="' + esc(c) + '" data-fid="gsc-' + esc(c) + '">' + esc(c === 'Con tu cuerpo' ? 'Juega con tu cuerpo' : c) + '</button>'; }).join('') + '</div>' + body + box + admin + '</div>';
  }
  /** Ficha de un juego: portada a pantalla completa, tráiler, modos y cómo se juega */
  MV.VIEWS.juego = function (id) {
    var g = byId(id); if (!g) return '<div class="gs"><div class="gs-h"><button class="gs-back f" data-act="back" aria-label="Volver">' + MV.BACKI + '</button><h1>Ese juego ya no está</h1></div></div>';
    var dlcs = allCat().filter(function (d) { return d.tipo === 'dlc' && d.de === g.id; }), key = g.propio ? g.ruta : g.id, on = MV.onlineHas && MV.onlineHas(key);
    return '<div class="gs gs-fic"><section class="gs-hero"><img class="gs-bg" src="' + esc(media(g.portada)) + '" alt="" decoding="async"><div class="gs-h"><button class="gs-back f" data-act="back" aria-label="Volver a GameStore">' + MV.BACKI + '</button></div>' +
        '<div class="gs-tx">' + (g.dep || g.categoria ? '<i>' + esc(g.dep || g.categoria) + '</i>' : '') + '<h2>' + esc(g.nombre) + '</h2><p>' + esc(g.descripcion || g.corto || '') + '</p><small>' + esc(gsMeta(g)) + '</small>' +
        '<div class="gs-bs"><span id="tdM-' + esc(g.id) + '" class="gs-go">' + gsMain(g, true) + '</span>' + (g.video ? '<button class="gs-b f" data-act="gsTrailer" data-arg="' + esc(g.id) + '">Ver tráiler</button>' : '') + (on ? '<button class="gs-b f" data-act="gsOnline" data-arg="' + esc(g.id) + '">Jugar en línea</button>' : '') + '</div></div></section>' +
      ((g.modos || []).length ? '<h3>Modos</h3><div class="gs-mods">' + g.modos.map(function (m) { return '<div><b>' + esc(m[0]) + '</b><span>' + esc(m[1]) + '</span></div>'; }).join('') + '</div>' : '') +
      ((g.fotos || []).length ? '<div class="gs-fotos">' + g.fotos.slice(0, 3).map(function (f) { return '<img src="' + esc(media(f)) + '" alt="" loading="lazy" onerror="this.remove()">'; }).join('') + '</div>' : '') +
      (dlcs.length ? '<h3>Expansiones</h3>' + dlcs.map(function (d) { return '<div class="td-dlc"><div><b>' + esc(d.nombre) + '</b><br><span class="muted">' + esc(d.corto || '') + (d.tamano ? ' · ' + mb(d.tamano) : '') + '</span></div><span id="tdB-' + esc(d.id) + '">' + (installed(g) ? btnHtml(d) : '<span class="muted">Primero descarga el juego</span>') + '</span></div>'; }).join('') : '') +
      (g.novedades ? '<h3>Lo nuevo</h3><p class="gs-nov">' + esc(g.novedades) + '</p>' : '') + (g.creditos ? '<p class="muted" style="font-size:13px">' + esc(g.creditos) + '</p>' : '') +
      '<div class="gs-adm">' + (!g.propio && installed(g) && NATIVE && ST.inst[g.id].remote ? '<button class="gs-b f" data-act="tdGet" data-arg="' + esc(g.id) + '">Guardar para jugar sin internet' + (g.tamano ? ' · ' + mb(g.tamano) : '') + '</button>' : '') +
        (!g.propio && installed(g) ? '<button class="gs-b f" data-act="tdDel" data-arg="' + esc(g.id) + '">Desinstalar</button>' : '') +
        (isAdmin() ? (g.ext ? '<button class="gs-b f" data-act="tdEdit" data-arg="' + esc(g.id) + '">Editar</button>' : '') + '<button class="gs-b f" data-act="tdRemove" data-arg="' + esc(g.id) + '">' + (g.ext ? 'Eliminar de GameStore' : g._oculto ? 'Volver a mostrar' : 'Ocultar para todos') + '</button>' : '') + '</div></div>';
  };
  var CLOGO = ['nes', 'snes', 'gb', 'gbc', 'gba', 'n64', 'nds', 'md', 'sms', 'gg', 'psx', 'a26', 'a78', 'lynx', 'pce', 'ngp', 'ws', 'arcade', 'neogeo', 'psp', 'dc', 'gc', 'sg1000',
    '32x', 'segacd', 'saturn', '3do', 'vb', 'a52', 'jaguar', 'coleco', 'c64', 'amiga', 'cpc', 'zx', 'ps2', 'ps3', 'ps4', 'vita', 'xbox', 'x360', 'wii', 'wiiu', '3ds'];
  MV.VIEWS.tienda.after = function () {
    var q = document.getElementById('tdQ');
    if (q) q.addEventListener('input', function () { clearTimeout(q.t); q.t = setTimeout(function () { Q = q.value.trim(); MV.rerender(); var n = document.getElementById('tdQ'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, 450); }); if (!CAT) load().then(function () { if (MV.viewName() === 'tienda') MV.rerender(); }); };

  function detail(g) {
    var dlcs = allCat().filter(function (d) { return d.tipo === 'dlc' && d.de === g.id; });
    var fotos = g.fotos && g.fotos.length ? g.fotos : g.formato === 'rom' && /\/Named_Boxarts\//.test(g.portada || '') ? [g.portada.replace('/Named_Boxarts/', '/Named_Snaps/'), g.portada.replace('/Named_Boxarts/', '/Named_Titles/')] : [];
    var shots = fotos.slice(0, 3).map(function (f) { return '<img src="' + esc(media(f)) + '" alt="" loading="lazy">'; }).join('');
    MV.modal('<div class="td-det">' +
      '<div class="td-det-media' + (g.formato === 'rom' ? ' td-box' : '') + '">' + (g.video ? '<video src="' + esc(media(g.video)) + '" poster="' + esc(media(g.portada)) + '" autoplay muted loop playsinline controls></video>' : g.portada ? '<img src="' + esc(media(g.portada)) + '" alt="" onerror="this.remove()">' : '') + (shots ? '<div class="td-shots">' + shots + '</div>' : '') + '</div>' +
      '<div class="td-det-txt"><h2>' + esc(g.nombre) + '</h2><p class="muted">' + esc(g.descripcion || '') + '</p>' +
      '<div class="btns"><span id="tdM-' + esc(g.id) + '">' + btnHtml(g, true) + '</span>' +
      (installed(g) && NATIVE && ST.inst[g.id].remote ? '<button class="btn ghost f" data-act="tdGet" data-arg="' + esc(g.id) + '">Guardar para jugar sin internet' + (g.tamano ? ' · ' + mb(g.tamano) : '') + '</button>' : '') +
      (installed(g) ? '<button class="btn ghost f" data-act="tdDel" data-arg="' + esc(g.id) + '">Desinstalar</button>' : '') + '</div>' +
      (([].concat(g.controles || [])).length ? '<h4>Cómo se juega</h4><div class="td-ctrls">' + [].concat(g.controles).map(function (c) { return '<span>' + esc(CTRL[c] || c) + '</span>'; }).join('') + '</div>' : '') +
      (dlcs.length ? '<h4>Expansiones</h4>' + dlcs.map(function (d) { return '<div class="td-dlc"><div><b>' + esc(d.nombre) + '</b><br><span class="muted">' + esc(d.corto || '') + (d.tamano ? ' · ' + mb(d.tamano) : '') + '</span></div><span id="tdB-' + esc(d.id) + '">' + (installed(g) ? btnHtml(d) : '<span class="muted">Primero descarga el juego</span>') + '</span></div>'; }).join('') : '') +
      '<div class="td-facts">' + [['Formato', g.formato ? FMT[g.formato] : ''], ['Jugadores', g.jugadores], ['Tamaño', mb(g.tamano)], ['Versión', g.version], ['Precio', 'Gratis'], ['Novedades', g.novedades]].filter(function (x) { return x[1]; }).map(function (x) { return '<div><span class="muted">' + x[0] + '</span><b>' + esc(x[1]) + '</b></div>'; }).join('') + '</div>' +
      (g.creditos ? '<p class="muted" style="font-size:13px;margin:0">' + esc(g.creditos) + '</p>' : '') +
      (isAdmin() ? '<div class="btns">' + (g.ext ? '<button class="btn ghost f" data-act="tdEdit" data-arg="' + esc(g.id) + '">Editar</button>' + (g.formato === 'rom' ? '<button class="btn ghost f" data-act="tdRescan" data-arg="' + esc(g.id) + '">Buscar carátula e información otra vez</button>' : '') : '') + '<button class="btn ghost f" data-act="tdRemove" data-arg="' + esc(g.id) + '">' + (g.ext ? 'Eliminar de la Tienda' : g._oculto ? 'Volver a mostrar' : 'Ocultar de la Tienda') + '</button></div>' : '') +
      '<div class="btns"><button class="btn ghost f" data-act="closeModal">Cerrar</button></div></div></div>', { wide: true });
  }

  // ---------- Cargar un juego (solo el superadministrador) ----------
  var F = null;
  var FIELDS = [['nombre', 'Nombre del juego', 'Ej: Súper Bloques'], ['url', 'Enlace del juego', 'Google Drive, MEGA, Dropbox, GitHub, Internet Archive o enlace directo'], ['archivo', 'Nombre del archivo (con su extensión)', 'Ej: Mario World.sfc · solo para ROM y PC'],
    ['portada', 'Enlace de la portada (imagen)', 'Imagen 16:9 · Drive o enlace directo'], ['video', 'Enlace del video corto (opcional)', '.mp4 de unos segundos'], ['fotos', 'Enlaces de fotos (opcional, separados por coma)', ''],
    ['corto', 'Frase corta', 'Ej: Plataformas clásico para 2 jugadores'], ['descripcion', 'Descripción', ''], ['categoria', 'Categoría', 'Ej: Carreras, Deportes, Aventura'], ['jugadores', 'Jugadores', 'Ej: 1 a 4'],
    ['version', 'Versión', '1.0'], ['tamanoMb', 'Tamaño en MB (opcional)', ''], ['novedades', 'Novedades de esta versión', ''], ['creditos', 'Créditos y licencia', 'Autor y licencia del juego']];
  var ROM_SKIP = ['video', 'fotos', 'corto', 'descripcion', 'categoria', 'jugadores', 'tamanoMb', 'novedades', 'creditos'];
  function sysList() { return ((window.MVD && MVD.SYSTEMS) || []).filter(function (x) { return x.thumbs && !x.port; }); }
  /** Extensión del archivo del juego (del nombre o del enlace) y las consolas que la usan */
  function extOfGame(g) { var n = (g.archivo || decodeURIComponent(String(g.url || '').split(/[?#]/)[0].split('/').pop() || '')).toLowerCase(), m = /\.([a-z0-9]{2,4})$/.exec(n); return m ? m[1] : ''; }
  function romSystemsFor(ext) { return ext && ['zip', '7z', 'rar', 'html', 'htm', 'apk', 'exe'].indexOf(ext) < 0 ? sysList().filter(function (x) { return (x.exts || []).indexOf(ext) >= 0; }) : []; }
  function sysOf(id) { return sysList().filter(function (x) { return x.id === id; })[0]; }
  function boxart(x, n) { return 'https://thumbnails.libretro.com/' + encodeURIComponent(x.thumbs) + '/' + 'Named_Boxarts/' + encodeURIComponent(n.replace(/[&*\/:`<>?\\|"]/g, '_')) + '.png'; }
  /** Carátula, fotos y ficha (Wikipedia/Wikidata) de una ROM, como en Juegos. */
  function romInfo(g) {
    var x = sysOf(g.sistema); if (!x) return Promise.resolve(g);
    var r = { path: 'tienda:' + (g.id || g.nombre), name: g.archivo || g.nombre };
    var fileName = MV.cleanRomName ? MV.cleanRomName(g.archivo || '') : '';
    // Carátula: por el archivo exacto, el nombre que escribiste o el del archivo
    var tries = [g.nombre, fileName].filter(function (t, i, arr) { return t && arr.indexOf(t) === i; });
    function cover(i) { if (!MV.findCover || i >= tries.length) return Promise.resolve(null); return MV.findCover(r, x, tries[i]).catch(function () { return null; }).then(function (c) { return c || cover(i + 1); }); }
    return cover(0).then(function (c) {
      // La ficha se busca con el nombre exacto del juego que dio la carátula («Resident Evil 3 - Nemesis»), no con el que escribiste
      var exact = c && c.n ? String(c.n).replace(/\s*[\[(].*$/, '').replace(/, The$/i, '').trim() : '';
      var meta = MV.scrapeGame ? MV.scrapeGame(Object.assign({}, r, { name: exact || g.nombre }), x, true).catch(function () { return null; }) : Promise.resolve(null);
      return meta.then(function (m) { return [c, m]; });
    }).then(function (res) {
      var c = res[0], m = res[1] || {};
      if (c && c.n) { if (!g.portada) g.portada = boxart(x, c.n); }
      // Si la ficha es de la saga entera y no de este juego, no se usa su descripción
      var saga = m.unsure || /\b(es una (serie|saga|franquicia) de|is a (video game )?(series|franchise)|franquicia de medios)\b/i.test(m.desc || '');
      if (!m.none) {
        if (!g.descripcion && m.desc && !saga) g.descripcion = m.desc;
        if (!saga) {
          if (!g.corto) g.corto = [x.name, m.year, m.genre].filter(Boolean).join(' · ');
          if (!g.categoria && m.genre) g.categoria = cap1(String(m.genre).split(',')[0]);
          if (!g.creditos && (m.dev || m.pub)) g.creditos = [m.dev ? 'Desarrollo: ' + m.dev : '', m.pub ? 'Editor: ' + m.pub : ''].filter(Boolean).join(' · ');
          if (!g.jugadores && m.modes) g.jugadores = m.modes;
        }
      }
      if (!g.corto) g.corto = x.name;
      if (g.portada) return g;
      // Sin carátula en la base pública: la imagen que trae el propio juego (PSP, Nintendo DS)
      return gameArt(g).then(function (ok) {
        // Si tampoco: la imagen de la ficha de Wikipedia o la del ítem de Internet Archive
        if (!ok && !g.portada && m.img && !saga) g.portada = m.img;
        return g;
      });
    });
  }
  function gameArt(g) {
    var A = window.Android;
    if (!(A && A.gameArt && MV.acct && MV.acct.putImg && MV.acct.isAdmin && MV.acct.isAdmin()) || !g.url) return Promise.resolve(false);
    if (!/\.(iso|pbp|nds|dsi)$/i.test(g.archivo || g.url || '')) return Promise.resolve(false);
    return MV.call('gameArt', [JSON.stringify({ url: g.url, file: g.archivo || '' })]).then(function (d) {
      if (!d || !d.c) return false;
      var pn = 'pg-' + String(g.id || Date.now().toString(36)).replace(/[^\w-]/g, '_');
      return MV.acct.putImg(pn, d.c).then(function () { g.portada = 'mvdoc:' + pn; return true; });
    }).catch(function () { return false; });
  }
  function cap1(t) { t = String(t || '').trim(); return t.charAt(0).toUpperCase() + t.slice(1); }
  function readForm() { FIELDS.forEach(function (f) { var el = document.getElementById('tdf-' + f[0]); if (el) F[f[0]] = el.value.trim(); }); var d = document.getElementById('tdf-dest'); if (d) F.destacado = d.checked; }
  function form(g) {
    if (g !== undefined) F = g ? JSON.parse(JSON.stringify(g)) : { formato: 'web', controles: ['rem', 'tac'], jugadores: '1', version: '1.0' };
    if (F.tamano && !F.tamanoMb) F.tamanoMb = String(Math.round(F.tamano / 1048576)); if (Array.isArray(F.fotos)) F.fotos = F.fotos.join(', ');
    var ch = function (act, k, lbl, on) { return '<button class="chip f' + (on ? ' on' : '') + '" data-act="' + act + '" data-arg="' + k + '">' + lbl + '</button>'; };
    MV.modal('<h2>' + (F.id ? 'Editar juego' : 'Cargar juego a la Tienda') + '</h2><p class="muted">Lo verán todos los usuarios. Comparte el archivo como público (cualquiera con el enlace).</p>' +
      '<h4 style="margin:6px 0">Formato</h4><div class="chips">' + Object.keys(FMT).map(function (k) { return ch('tdFmt', k, FMT[k], F.formato === k); }).join('') + '</div>' +
      '<p class="muted" style="font-size:13px">' + ({ web: 'Un .zip con index.html adentro (o el enlace a la página del juego). Se juega dentro de MiVibra y pasa a GameStore.', rom: 'La ROM (.sfc, .gba, .zip, .7z…): se baja a tus juegos de consolas y se abre con los emuladores.', apk: 'La APK: se baja y Android pide instalarla. Solo en TV y celulares Android.', pc: 'Un .exe o un .zip/.7z con el juego: solo en MiVibra para PC.' })[F.formato] + '</p>' +
      (F.formato === 'rom' ? '<h4 style="margin:10px 0 6px">Consola</h4><div class="chips" style="flex-wrap:wrap;overflow:visible"><button class="chip f' + (RD.sys === 'auto' ? ' on' : '') + '" data-act="tdRdSys" data-arg="auto">✨ Detectar sola (varias consolas)</button>' + sysList().map(function (x) { return ch('tdSys', x.id, x.name, F.sistema === x.id); }).join('') + '</div>' +
        '<p class="muted" style="font-size:13px">Solo escribe el nombre del juego: la carátula, las fotos, la descripción, el año y el género se buscan solos al publicar.</p>' : '') +
      FIELDS.map(function (f) { if (f[0] === 'archivo' && F.formato !== 'rom' && F.formato !== 'pc') return ''; if (F.formato === 'rom' && ROM_SKIP.indexOf(f[0]) >= 0) return ''; var v = esc(F[f[0]] || '');
        return '<label class="muted" style="display:block;margin:10px 0 4px;font-size:13px">' + f[1] + '</label>' + (f[0] === 'descripcion' ? '<textarea class="in f" id="tdf-' + f[0] + '" rows="3" placeholder="' + esc(f[2]) + '">' + v + '</textarea>' : '<input class="in f" id="tdf-' + f[0] + '" value="' + v + '" placeholder="' + esc(f[2]) + '">'); }).join('') +
      '<h4 style="margin:12px 0 6px">Cómo se juega</h4><div class="chips">' + Object.keys(CTRL).map(function (k) { return ch('tdCtl', k, CTRL[k], (F.controles || []).indexOf(k) >= 0); }).join('') + '</div>' +
      '<label style="display:flex;gap:10px;align-items:center;margin:14px 0"><input type="checkbox" id="tdf-dest"' + (F.destacado ? ' checked' : '') + '> Destacarlo al abrir la Tienda</label>' +
      '<div class="btns"><button class="btn f" data-act="tdSave">' + (F.id ? 'Guardar cambios' : 'Publicar en la Tienda') + '</button><button class="btn ghost f" data-act="closeModal">Cancelar</button></div>');
  }
  function publish(list, msg) {
    if (!MV.acct || !MV.acct.push) { MV.toast('Inicia sesión con la cuenta de superadministrador'); return Promise.resolve(); }
    return MV.acct.push({ tiendaExtra: list }).then(function () {
      if (MV.acct.pushError) return;
      if (MV.acct.config) MV.acct.config.tiendaExtra = list; MV.save('tiendaExtra', list); MV.toast(msg, 3500); MV.rerender();
    });
  }
  function saveForm() {
    readForm(); var g = F;
    if (!g.nombre || !/^https?:\/\//.test(g.url || '')) return MV.toast('Escribe el nombre y un enlace que empiece por https://', 4000);
    if ((g.formato === 'rom' || g.formato === 'pc') && !/\.[a-z0-9]{2,4}$/i.test(g.archivo || '')) {
      var tail = decodeURIComponent((g.url.split('?')[0].split('/').pop()) || ''); if (/\.[a-z0-9]{2,4}$/i.test(tail)) g.archivo = tail; else return MV.toast('Escribe el nombre del archivo con su extensión (ej: Juego.sfc)', 4500);
    }
    // Un archivo de consola (.chd, .iso, .sfc…) publicado como juego web o de PC: se pasa a ROM y se elige la consola
    if (g.formato !== 'rom' && g.formato !== 'apk') {
      var ex = extOfGame(g), rs = romSystemsFor(ex);
      if (rs.length) {
        F.formato = 'rom'; if (!F.archivo) F.archivo = decodeURIComponent(String(g.url).split(/[?#]/)[0].split('/').pop() || '');
        if (rs.length === 1) F.sistema = rs[0].id;
        MV.closeModal(true); form();
        return MV.toast('Ese archivo es una ROM (.' + ex + '): lo cambié a formato ROM. ' + (rs.length === 1 ? 'Consola: ' + rs[0].name + '. Toca Publicar.' : 'Elige la consola (' + rs.map(function (x) { return x.name; }).slice(0, 5).join(', ') + ') y toca Publicar.'), 8000);
      }
    }
    var slug = String(g.nombre).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').slice(0, 30);
    var out = { id: g.id || ('u-' + slug + '-' + Date.now().toString(36)), formato: g.formato, nombre: g.nombre, url: g.url,
      archivo: g.archivo || '', portada: g.portada || '', video: g.video || '', fotos: String(g.fotos || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 6),
      corto: g.corto || '', descripcion: g.descripcion || '', categoria: g.categoria || '', jugadores: g.jugadores || '', controles: g.controles || [], version: g.version || '1.0',
      tamano: g.tamanoMb ? Math.round(parseFloat(g.tamanoMb) * 1048576) || 0 : 0, novedades: g.novedades || '', creditos: g.creditos || '', destacado: !!g.destacado, fecha: g.fecha || new Date().toISOString().slice(0, 10), at: Date.now() };
    var list = extraRaw().filter(function (x) { return x.id !== out.id; }); list.unshift(out);
    if (out.formato === 'rom') {
      out.sistema = g.sistema || '';
      if (!out.sistema) return MV.toast('Elige la consola del juego', 3500);
      var btn = document.querySelector('[data-act="tdSave"]'); if (btn) { btn.disabled = true; btn.textContent = 'Buscando carátula e información…'; }
      return romInfo(out).then(function (o) { MV.closeModal(true); list[0] = o; publish(list, (g.id ? 'Cambios publicados: ' : 'Publicado en la Tienda: ') + o.nombre + (o.portada ? '' : ' (no encontré la carátula; puedes poner una a mano)')); });
    }
    MV.closeModal(true); publish(list, (g.id ? 'Cambios publicados: ' : 'Publicado en la Tienda: ') + out.nombre);
  }

  // ---------- Publicar una carpeta de ROMs (Drive, MEGA o MediaFire): cada juego con su carátula e información ----------
  var RD = { sys: 'auto', busy: false }, FIX = { busy: false }, IARX = /archive\.org\/services\/img/;
  /** Consola de una ROM: por la carpeta o el nombre de la colección (ej. «Sony - PlayStation», /psx/), si no por la extensión */
  function guessSys(f) {
    var n = function (t) { return ' ' + String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim() + ' '; };
    var path = String(f.path || '').split(' / ').join('/'), hay = n([f.path, f.iaTitle, f.ia].join(' ')), best = null, bl = 0;
    var ex = (/\.([a-z0-9]{2,4})$/i.exec(f.file || f.title || '') || [])[1]; ex = ex ? ex.toLowerCase() : '';
    var cands = romSystemsFor(ex), pool = cands.length ? cands : sysList();
    pool.forEach(function (x) {
      var hit = 0;
      if (x.path && x.path.test('/' + path + '/')) hit = 100;
      // carpetas con nombre corto: /gba/, /snes/, /psx/, /ps1/
      var segs = path.toLowerCase().split('/').map(function (z) { return z.trim(); });
      if (segs.indexOf(x.id) >= 0 || (x.mono && x.mono.length >= 2 && segs.indexOf(String(x.mono).toLowerCase()) >= 0) || (x.id === 'psx' && segs.indexOf('ps1') >= 0)) hit = Math.max(hit, 90);
      [x.thumbs, x.name].forEach(function (nm) { var k = n(nm); if (k.trim() && hay.indexOf(k) >= 0) hit = Math.max(hit, k.length); });
      if (hit > bl) { bl = hit; best = x; }
    });
    if (best) return best;
    if (cands.length === 1) return cands[0];
    if (/^(chd|cue|pbp|m3u)$/.test(ex)) return cands.filter(function (x) { return x.id === 'psx'; })[0] || null;   // lo más común
    return null;
  }
  MV._guessSys = function (f) { var x = guessSys(f); return x && x.id; };
  function romDirForm() {
    MV.modal('<h2>Carpeta de ROMs</h2><p class="muted">Pega el enlace de una carpeta compartida como pública (Drive, MEGA, MediaFire) o de un ítem o colección de Internet Archive (archive.org/details/…). MiVibra trae todas las ROMs de adentro (también las comprimidas en .zip, .7z o .rar y las de las subcarpetas) y busca sola la carátula y la información de cada juego.</p>' +
      '<h4 style="margin:10px 0 6px">Consola</h4><div class="chips" style="flex-wrap:wrap;overflow:visible">' + sysList().map(function (x) { return '<button class="chip f' + (RD.sys === x.id ? ' on' : '') + '" data-act="tdRdSys" data-arg="' + x.id + '">' + x.name + '</button>'; }).join('') + '</div>' +
      '<label class="muted" style="display:block;margin:10px 0 4px;font-size:13px">Enlaces de las carpetas (uno por línea, se publican uno tras otro)</label><textarea class="in f" id="tdrd-url" rows="3" style="height:auto;min-height:84px;resize:vertical" placeholder="Drive, MEGA, MediaFire o archive.org/details/…  (varios: uno por línea)"></textarea>' +
      '<label class="muted" style="display:block;margin:10px 0 4px;font-size:13px">Créditos y licencia</label><input class="in f" id="tdrd-cred" placeholder="Ej: Homebrew con permiso del autor">' +
      '<p id="tdrd-msg" class="muted" style="min-height:22px;margin:12px 0 0"></p>' +
      '<div class="btns"><button class="btn f" data-act="tdRdGo" id="tdrd-go">Buscar juegos y publicar</button><button class="btn ghost f" data-act="tdRdBg" id="tdrd-bg" hidden>Seguir en segundo plano</button><button class="btn ghost f" data-act="closeModal">Cerrar</button></div>');
  }
  // Publicar ROMs: uno o varios enlaces (uno por línea), sin límite de cantidad. Va guardando cada 50 juegos,
  // así lo avanzado no se pierde, y sigue en segundo plano aunque salgas de la app.
  function romDirGo(rs) {
    if (RD.busy) return;
    var task = null, msg = function (t) { var e = document.getElementById('tdrd-msg'); if (e && !RD.bg) e.textContent = t; if (task) task.set(t); }, v = function (id) { var e = document.getElementById(id); return e ? e.value.trim() : ''; };
    if (rs) RD.sys = rs.sys || 'auto';
    var urls = rs ? rs.urls.slice() : v('tdrd-url').split(/[\s,]+/).filter(function (u) { return /^https?:\/\//.test(u); }), cred = rs ? rs.cred || '' : v('tdrd-cred'), x = sysOf(RD.sys);
    var auto = RD.sys === 'auto' || !x; x = auto ? null : x;
    if (!urls.length) return msg('Pega el enlace de la carpeta (empieza por https://). Puedes poner varios, uno por línea.');
    if (!MV.cloudFiles) return msg('Actualiza la app para usar esta opción.');
    var exts = (auto ? [].concat.apply([], sysList().map(function (y) { return y.exts || []; })) : (x.exts || [])).concat(['zip', '7z', 'rar']).filter(function (e, i, a) { return a.indexOf(e) === i; });
    var re = new RegExp('\\.(' + exts.join('|') + ')$', 'i');
    RD.busy = true; RD.bg = !!rs; var go = document.getElementById("tdrd-go"); if (go) go.disabled = true;
    task = MV.bg.start('Tienda: ' + (x ? x.name : 'ROMs')); var bgb = document.getElementById('tdrd-bg'); if (bgb) bgb.hidden = false;
    var total = 0, errs = [], pend = [], saving = Promise.resolve(), stamp = Date.now(), seq = 0, JRN = [];
    function flush() {
      saving = saving.then(function () {
        if (!pend.length) return;
        var batch = pend.splice(0), have = {}; extraRaw().forEach(function (g) { have[g.url] = 1; });
        batch = batch.filter(function (g) { return !have[g.url]; }); if (!batch.length) return;
        return pushQuiet(batch.concat(extraRaw()));
      }); return saving;
    }
    function oneLink(url, n) {
      var pre = urls.length > 1 ? 'Enlace ' + n + ' de ' + urls.length + ' · ' : '';
      msg(pre + 'Leyendo la carpeta…');
      return MV.cloudFiles(url, re).then(function (files) {
        files = (files || []).filter(function (f) { return f.url; });
        // .bin con su .cue: se publica solo el .cue (los .bin sueltos de PlayStation no abren solos)
        var cues = {}; files.forEach(function (f) { if (/\.cue$/i.test(f.file || '')) cues[String(f.file).replace(/\.cue$/i, '').toLowerCase()] = 1; });
        files = files.filter(function (f) { return !(/\.bin$/i.test(f.file || '') && cues[String(f.file).replace(/\.bin$/i, '').replace(/ \(track \d+\)$/i, '').toLowerCase()]); });
        var skipped = 0;
        files = files.filter(function (f) { f.sys = x || guessSys(f); if (!f.sys) skipped++; return !!f.sys; });
        if (!files.length) {
          if (skipped) throw new Error('Encontré ' + skipped + ' archivos pero no supe de qué consola son: elige la consola y vuelve a publicar.');
          var seen = MV.cloudSeen ? MV.cloudSeen() : [];
          if (seen.private) throw new Error('Google Drive pide iniciar sesión: comparte la carpeta como «Cualquier persona con el enlace».');
          if (seen.length) throw new Error('La carpeta tiene ' + seen.length + ' elementos pero ninguno es un juego' + (x ? ' de ' + x.name : ' de consola') + '. Por ejemplo: ' + seen.slice(0, 3).join(', '));
          throw new Error(/archive\.org/i.test(url) ? 'No pude leer ese ítem de Internet Archive' : 'No pude leer nada en esa carpeta (¿está compartida como pública?)');
        }
        var have = {}; extraRaw().forEach(function (g) { have[g.url] = 1; });
        files = files.filter(function (f) { return !have[f.url]; });
        if (!files.length) return;
        var i = 0, done = 0;
        function one() { return (task && task.gate ? task.gate() : Promise.resolve()).then(function () { if (task && task.stopped && task.stopped()) return; return one0(); }); }
      function one0() {
          var f = files[i++]; if (!f) return Promise.resolve();
          var file = f.file || f.title, name = (MV.cleanRomName ? MV.cleanRomName(file) : file.replace(/\.[^.]+$/, '')) || file;
          var g = { id: 'u-' + (stamp + (seq++) * 7).toString(36), formato: 'rom', sistema: f.sys.id, nombre: name, url: f.url, archivo: file, portada: '', fotos: [], corto: '', descripcion: '', categoria: '', jugadores: '', controles: ['rem', 'bt', 'cel'], version: '1.0', tamano: 0, novedades: '', creditos: cred, destacado: false, fecha: new Date().toISOString().slice(0, 10), at: Date.now() };
          return romInfo(g).catch(function () { return g; }).then(function (r) {
            r.descripcion = String(r.descripcion || '').slice(0, 300);
            pend.push(r); done++; total++; JRN.push(r); MV.pubJournal('tienda', JRN);
            msg(pre + 'Buscando carátulas e información: ' + done + ' de ' + files.length + (skipped ? ' · ' + skipped + ' sin consola clara' : '') + '…');
            if (pend.length >= 25) return flush();
          }).then(one);
        }
        return Promise.all([one(), one()]);
      }).catch(function (e) { errs.push((urls.length > 1 ? 'Enlace ' + n + ': ' : '') + (e.message || 'no se pudo leer')); });
    }
    // Lo que falta queda guardado: si actualizas la app o se cierra, se retoma solo al abrirla
    var saveQ = function (k) { var rest = urls.slice(k); MV.save('pubQ_tienda', rest.length ? { urls: rest, sys: RD.sys, cred: cred } : null); };
    saveQ(0);
    var t0 = Date.now();
    urls.reduce(function (p, u, k) { return p.then(function () { if (MV.bgStopAt && MV.bgStopAt.Tienda > t0) return; return oneLink(u, k + 1); }).then(function () { return flush(); }).then(function () { saveQ(k + 1); }); }, Promise.resolve()).then(flush).then(function () {
      RD.busy = false; if (go) go.disabled = false;
      var m = total ? total + (total === 1 ? ' juego publicado' : ' juegos publicados') + ' en la Tienda' : 'No había juegos nuevos para publicar';
      if (errs.length) m += ' · ' + errs.join(' · ');
      if (!RD.bg && total) MV.closeModal(true); else msg(m);
      MV.pubJournal('tienda', null); task.done(m); task = null; MV.rerender();
    });
  }
  // Al abrir la app: retoma la publicación que quedó a medias (por una actualización o un cierre)
  function resumeQ() {
    var q = MV.load('pubQ_tienda', null);
    var tries = 0;
    (function wait() {
      if (++tries > 60) return;
      if (!(isAdmin() && MV.acct && MV.acct.partReady && MV.acct.partReady('tienda'))) return setTimeout(wait, 2000);
      // primero se sube lo que quedó anotado y no alcanzó a llegar a la nube
      MV.pubFlush('tienda', extraRaw, function (g) { return g.url; }, pushQuiet).then(function (n) {
        if (n) MV.toast('Tienda: se guardaron ' + n + ' juegos que quedaron pendientes', 5000);
        if (!q || !q.urls || !q.urls.length) return;
        MV.toast('Retomando la publicación de la Tienda (' + q.urls.length + (q.urls.length === 1 ? ' enlace' : ' enlaces') + ')', 5000);
        RD.bg = true; romDirGo(q);
      });
    })();
  }
  setTimeout(resumeQ, 4000);
  /** Guarda sin avisar (para ir guardando mientras se publica) */
  function pushQuiet(list) {
    if (!MV.acct || !MV.acct.push) return Promise.resolve();
    return MV.acct.push({ tiendaExtra: list }).then(function () { if (MV.acct.pushError) return; if (MV.acct.config) MV.acct.config.tiendaExtra = list; MV.save('tiendaExtra', list); });
  }

  Object.assign(MV.ACT, {
    tdTab: function (t) { tab = t; MV.rerender(); },
    // Superadministrador: busca otra vez la carátula real e información de las ROMs sin portada (o con la imagen de Internet Archive)
    tdFixCovers: function () {
      if (FIX.busy) return MV.toast('Ya estoy completando carátulas: mira el aviso de abajo');
      var todo = extraRaw().filter(function (g) { return g.formato === 'rom' && (!g.portada || IARX.test(g.portada)); });
      if (!todo.length) return MV.toast('Todas las ROMs ya tienen carátula', 3500);
      FIX.busy = true; var task = MV.bg.start('Tienda: carátulas'), i = 0, got = 0, upd = {}, n = 0, saving = Promise.resolve();
      var save = function () { var u = upd; upd = {}; if (!Object.keys(u).length) return Promise.resolve(); return pushQuiet(extraRaw().map(function (g) { return u[g.id] || g; })); };
      (function next() { (task && task.gate ? task.gate() : Promise.resolve()).then(function () {
        if (task && task.stopped && task.stopped()) i = 1e9;
        var g = todo[i++];
        if (!g) { saving.then(save).then(function () { FIX.busy = false; task.done(got + ' de ' + todo.length + ' carátulas encontradas'); MV.rerender(); }); return; }
        task.set(i + ' de ' + todo.length + ' · encontradas ' + got);
        var o = Object.assign({}, g, { portada: IARX.test(g.portada || '') ? '' : g.portada });
        romInfo(o).catch(function () { return o; }).then(function (r) { if (r.portada) got++; if (r.portada !== g.portada || r.descripcion !== g.descripcion) upd[g.id] = r; if (++n % 50 === 0) saving = saving.then(save); MV.sleep(300).then(next); });
      }); })();
    },
    tdNew: function () { form(null); },
    tdRelink: function () { MV.relink({ raw: extraRaw, urlOf: function (g) { return g.url; }, setUrl: function (g, u) { return Object.assign({}, g, { url: u }); }, push: pushQuiet,
      list: function (u) { var ex = [].concat.apply(['zip', '7z', 'rar'], sysList().map(function (y) { return y.exts || []; })); return MV.cloudFiles(u, new RegExp('\\.(' + ex.join('|') + ')$', 'i')); } }); },
    tdRomDir: function () { romDirForm(); },
    tdRdSys: function (k, el) { RD.sys = k; var p = el && el.parentNode; if (p) [].forEach.call(p.children, function (c) { c.classList.toggle('on', c === el); }); },
    tdRdGo: function () { romDirGo(); },
    tdRdBg: function () { RD.bg = true; MV.closeModal(true); MV.toast('Sigo publicando en segundo plano: puedes seguir usando la app', 3500); },
    tdRescan: function (id) {
      var list = extraRaw(), g = list.filter(function (x) { return x.id === id; })[0]; if (!g) return;
      MV.closeModal(true); MV.toast('Buscando carátula e información de ' + g.nombre + '…', 3000);
      var o = Object.assign({}, g, { portada: '', descripcion: '', corto: '', categoria: '', creditos: '', fotos: [] });
      romInfo(o).then(function (r) { publish(list.map(function (x) { return x.id === id ? r : x; }), r.nombre + (r.portada ? ': carátula e información actualizadas' : ': no encontré la carátula (revisa el nombre del juego)')); });
    },
    tdEdit: function (id) { var g = extraRaw().filter(function (x) { return x.id === id; })[0]; if (g) { MV.closeModal(true); form(g); } },
    tdRemove: function (id) {
      var g = byId(id); if (!g) return;
      if (!g.ext) {   // juegos de MiVibra: se ocultan para todos (se pueden volver a mostrar)
        var hid = hiddenIds().slice(), on = hid.indexOf(id) >= 0;
        return MV.confirm((on ? '¿Volver a mostrar ' : '¿Ocultar ') + g.nombre + ' en la Tienda?', on ? 'Aparece otra vez para todos.' : 'Deja de aparecer para todos. A quien ya lo descargó le sigue funcionando.', on ? 'Mostrar' : 'Ocultar').then(function (ok) {
          if (!ok) return; MV.closeModal(true); if (on) hid.splice(hid.indexOf(id), 1); else hid.push(id);
          MV.acct.push({ tiendaOcultos: hid }).then(function () { if (MV.acct.pushError) return; if (MV.acct.config) MV.acct.config.tiendaOcultos = hid; MV.save('tiendaOcultos', hid); MV.toast(g.nombre + (on ? ' vuelve a aparecer en la Tienda' : ' quedó oculto para todos'), 3500); MV.rerender(); });
        });
      }
      MV.confirm('¿Eliminar ' + g.nombre + ' de la Tienda?', 'Deja de aparecer para todos. A quien ya lo descargó le sigue funcionando.', 'Eliminar').then(function (ok) { if (ok) { MV.closeModal(true); publish(extraRaw().filter(function (x) { return x.id !== id; }), g.nombre + ' se eliminó de la Tienda'); } });
    },
    tdFmt: function (k) { readForm(); F.formato = k; MV.closeModal(true); form(); },
    tdSys: function (k) { readForm(); F.sistema = k; MV.closeModal(true); form(); },
    tdCtl: function (k, el) { var c = F.controles || (F.controles = []), i = c.indexOf(k); if (i >= 0) c.splice(i, 1); else c.push(k); if (el) el.classList.toggle('on', i < 0); },
    tdSave: function () { saveForm(); },
    tdCat: function (c) { catSel = c; MV.rerender(); },
    tdSysOpen: function (id) { sysSel = id || ''; catSel = id ? 'Todos' : 'Consolas'; MV.rerender(); window.scrollTo(0, 0); },
    tdOpen: function (id) { var g = byId(id); if (!g) return; if (g.formato === 'rom') detail(g); else MV.go('juego', id); },
    gsTrailer: function (id) {
      var g = byId(id); if (!g) return; var v = document.createElement('div'); v.className = 'gs-tr';
      v.innerHTML = '<video src="' + esc(media(g.video)) + '" poster="' + esc(media(g.portada)) + '" autoplay playsinline controls></video><button class="gs-back f" aria-label="Cerrar el tráiler">✕</button>';
      var fin = function () { v.remove(); MV._gsTr = null; MV.focusFirst && MV.focusFirst(); }; MV._gsTr = fin;
      v.querySelector('button').onclick = fin; v.querySelector('video').onended = fin; v.querySelector('video').onerror = function () { fin(); MV.toast('El tráiler no abrió. Revisa tu conexión.', 3500); };
      document.body.appendChild(v); v.querySelector('button').focus();
    },
    gsOnline: function (id) { var g = byId(id); if (g && MV.onlineMenu) MV.onlineMenu(g.propio ? g.ruta : g.id, function () { play(g); }); },
    // Desde la versión de TV: descargar sin abrir esta versión, y jugar volviendo allá al cerrar
    natTdGet: function (id) { load().then(function () { var g = byId(id); if (!g) { MV.toast('No se encontró ese juego en la Tienda. Actualiza y vuelve a intentar.'); natPush(); return; } Promise.resolve(install(g)).then(function () { natPush(); setTimeout(function () { if (MV.natSyncNow) MV.natSyncNow(); }, 4000); }); }); },
    natTdState: function () { load().then(function () { natPush(); natCat(); }); },
    natTdDel: function (id) { load().then(function () { var g = byId(id); if (g) Promise.resolve(uninstall(g)).then(function () { natPush(); setTimeout(function () { if (MV.natSyncNow) MV.natSyncNow(); }, 3000); }); }); },
    natTdPlay: function (id) { load().then(function () { var g = byId(id); if (!g) return;
      // Juego web: lo abre la versión de TV en su propia pantalla; los demás (ROM, app, PC) se preparan aquí por detrás
      if (!g.ext && A && A.natPlayUrl) { var dl = Object.keys(ST.inst).filter(function (k) { return ST.inst[k].de === g.id; }); var local = NATIVE && (g.archivos || []).every(function (f) { return ST.files[f.p]; });
        A.natPlayUrl((local ? LOCAL : BASE) + g.ruta + (dl.length ? '?dlc=' + dl.join(',') : '')); return; }
      MV._mvNat = true; play(g); }); },
    // Desde la tienda de la versión de TV: abre la tienda con ese juego (carga la lista si hace falta)
    natTd: function (id) { load().then(function () { MV.go('tienda'); setTimeout(function () { var g = byId(id); if (g) MV.ACT.tdOpen(id); }, 300); }); },
    tdGet: function (id) { var g = byId(id); if (g) install(g); },
    tdUpdAll: function () { updates().reduce(function (p, g) { return p.then(function () { return install(g); }); }, Promise.resolve()); },
    tdPlay: function (id) { var g = byId(id); if (g) { if (MV.modalOpen()) MV.closeModal(true); if (MV.viewName() === 'juego') return play(g); if (g.propio) return MV.ACT.mvPlay(g.ruta); if ((!g.formato || g.formato === 'web') && MV.onlineMenu && MV.onlineHas(g.id)) MV.onlineMenu(g.id, function () { play(g); }); else play(g); } },
    tdDel: function (id) { var g = byId(id); if (!g) return; MV.confirm('¿Desinstalar ' + g.nombre + '?', 'Se borra de este equipo para liberar espacio. Lo puedes volver a descargar gratis cuando quieras.', 'Desinstalar').then(function (ok) { if (ok) { MV.closeModal(true); uninstall(g); } }); }
  });

  if (MV.on) MV.on('bigLoaded', function (k) { if (k === 'tiendaExtra' && MV.viewName && MV.viewName() === 'tienda' && !MV.modalOpen()) MV.rerender(); });
  if (MV.on) MV.on('acct', function () { if (MV.viewName && (MV.viewName() === 'tienda' || MV.viewName() === 'movimiento') && !MV.modalOpen()) MV.rerender(); });
  // Al abrir la app se revisa la tienda en segundo plano (para avisar de novedades y mostrar los juegos en Movimiento)
  load().then(function () { if (MV.viewName && MV.viewName() === 'movimiento' && !MV.modalOpen()) MV.rerender(); });
  setTimeout(function () { load().then(function () { var n = updates().length; if (n) MV.toast(n === 1 ? 'Hay novedades para ' + updates()[0].nombre + ' en la Tienda' : 'Hay ' + n + ' juegos con novedades en la Tienda', 4000); }); }, 8000);

  var css = document.createElement('style');
  css.textContent =
    '.td-sysgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px}' +
    '.td-sys{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:16px 10px 12px;border-radius:18px;border:1px solid var(--line);color:inherit;font:inherit;cursor:pointer;background:linear-gradient(160deg,color-mix(in srgb,var(--c) 30%,transparent),rgba(255,255,255,.03));min-height:118px}' +
    '.td-syslg{height:46px;display:flex;align-items:center;justify-content:center}.td-syslg img{max-height:46px;max-width:120px;object-fit:contain}.td-syslg b{font-size:20px}' +
    '.td-sysn{font-weight:700;font-size:14px;text-align:center}.td-sys i{font-style:normal;font-size:12px;opacity:.7}.td-sys:focus{outline:3px solid var(--accent);outline-offset:2px}' +
    '.td-syshead{display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin:6px 0 14px}.td-syshead img{max-height:42px;max-width:140px;object-fit:contain}.td-syshead h2{margin:0}' +
    '.td-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(165px,1fr));gap:12px}.td-grid .td-card{border-radius:16px}.td-grid .td-body{padding:8px 10px 10px;gap:4px}.td-grid .td-body b{font-size:14px;line-height:1.2}.td-grid .td-body .muted,.td-grid .td-body small,.td-grid .td-body p{font-size:12px}.td-grid .btn.sm{height:32px;padding:0 12px;font-size:13px}.td-grid .td-del{width:28px;height:28px;font-size:12px;right:8px;top:6px}' +
    '.td-card{border-radius:22px;overflow:hidden;display:flex;flex-direction:column}' +
    '.td-img{position:relative;display:block;width:100%;aspect-ratio:16/10;padding:0;border:0;background:rgba(255,255,255,.05);cursor:pointer;border-radius:0}' +
    '.td-img img{width:100%;height:100%;object-fit:cover;display:block}.td-box .td-img img,.td-box.td-det-media>img{object-fit:contain;background:rgba(0,0,0,.25)}' +
    '.td-img:focus{outline:3px solid var(--accent);outline-offset:-3px}' +
    '.td-tag{position:absolute;left:10px;top:10px;padding:3px 10px;border-radius:999px;font:800 11px var(--ui);font-style:normal;letter-spacing:.04em}' +
    '.td-tag.nw{background:var(--accent);color:var(--on-accent)}.td-tag.ok{background:rgba(52,211,153,.22);color:#7CFF9D}.td-tag.up{background:rgba(47,125,246,.25);color:#9CC2FF}' +
    '.td-body{position:relative;padding:12px 16px 16px;display:flex;flex-direction:column;gap:6px}.td-del{position:absolute;right:12px;top:10px;width:36px;height:36px;border-radius:50%;border:1px solid var(--line);background:var(--glass);color:var(--text);font-size:14px}.td-del:focus{outline:3px solid var(--accent)}.td-body b{padding-right:40px}.td-body b{font-size:17px}.td-body span{font-size:13px}' +
    '.btn.sm{height:38px;padding:0 16px;font-size:14px;margin-top:4px}' +
    '.td-prog{display:flex;flex-direction:column;gap:6px;margin-top:6px;min-width:150px}.td-prog span{font:700 13px var(--ui);opacity:.85}.td-prog i{display:block;height:8px;border-radius:9px;background:var(--accent);box-shadow:0 0 0 999px rgba(255,255,255,.08) inset}' +
    '.td-ctrls{display:flex;flex-wrap:wrap;gap:8px}.td-ctrls span{padding:5px 12px;border-radius:999px;background:var(--glass);border:1px solid var(--line);font:600 12px var(--ui)}' +
    '.td-det{display:grid;grid-template-columns:1.1fr 1fr;gap:24px;max-width:1100px}.td-det-media video,.td-det-media>img{width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:18px;background:#000;display:block}' +
    '.td-shots{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:8px}.td-shots img{width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:10px}' +
    '.td-det-txt{display:flex;flex-direction:column;gap:12px}.td-det-txt h2{margin:0;font-size:32px}.td-det-txt h4{margin:6px 0 0;font-size:13px;letter-spacing:.12em;text-transform:uppercase;color:var(--accent-text,var(--accent))}' +
    '.td-facts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.td-facts div{display:flex;flex-direction:column;gap:2px;padding:10px 12px;border-radius:14px;background:var(--glass);border:1px solid var(--line)}.td-facts span{font-size:12px}' +
    '.td-dlc{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 12px;border-radius:14px;background:var(--glass);border:1px solid var(--line)}' +
    '.dialog:has(.td-det){max-width:1160px!important;width:min(1160px,94vw)!important}' +
    '@media (max-width:820px){.td-det{grid-template-columns:1fr}}';
  // GameStore
  css.textContent += '.gs{--gx:36px;color:#F3EFEA}.gs h1{margin:0;flex:1;font:800 26px var(--ui);letter-spacing:-.02em}.gs h3{margin:26px 0 12px;font:700 20px var(--ui)}' +
    '.gs-h{display:flex;align-items:center;gap:12px;margin-bottom:14px}.gs-slg{max-height:40px;max-width:130px;object-fit:contain}' +
    'html .gs-b,html .gs-play,html .gs-back{border:0;font:700 16px var(--ui);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:10px;white-space:nowrap;flex:none}' +
    '.gs-b{height:46px;border-radius:23px;padding:0 21px;background:#26231F;color:#F3EFEA}.gs-b.on{background:#F3EFEA;color:#14100C}' +
    '.gs-play{height:54px;border-radius:27px;padding:0 30px;background:#F3EFEA;color:#14100C;font-weight:800!important;font-size:18px!important}' +
    '.gs-back{width:46px;height:46px;border-radius:23px;background:rgba(13,12,11,.82);color:#F3EFEA;padding:0}' +
    'html .gs .f:focus-visible,html .gs .f.kf,html .gs-ban.f:focus-visible,html .gs-ban.f.kf,html .mas .f:focus-visible,html .mas .f.kf,html .gs-tr .f:focus{box-shadow:0 0 0 4px var(--accent)!important;outline:none!important}' +
    '.gs-hero{position:relative;overflow:hidden;border-radius:30px;min-height:430px;display:flex;flex-direction:column;justify-content:space-between;padding:26px var(--gx) 30px;background:#0D0C0B;margin-bottom:20px}' +
    '.gs-bg{position:absolute;right:0;top:0;width:72%;height:100%;object-fit:cover}.gs-hero::after{content:"";position:absolute;top:0;right:0;bottom:0;left:0;background:linear-gradient(90deg,#0D0C0B 30%,rgba(13,12,11,.72) 48%,rgba(13,12,11,0) 76%),linear-gradient(0deg,rgba(13,12,11,.9),rgba(13,12,11,0) 30%)}' +
    '.gs-hero>.gs-h,.gs-tx{position:relative;z-index:1}.gs-tx{max-width:min(560px,60%);display:flex;flex-direction:column;align-items:flex-start;gap:12px}.gs-tx h2{margin:0;font:800 56px/.94 var(--ui);font:800 clamp(40px,5.6vw,74px)/.94 var(--ui);letter-spacing:-.04em;text-wrap:balance}' +
    '.gs-tx p{margin:0;font:400 18px/1.45 var(--ui);color:#DAD3CB}.gs-tx small{font:600 15px/1.4 var(--ui);color:#B8B0A8}.gs-tx i{font:700 16px var(--ui);color:#FFB37A}' +
    '.gs-bs{display:flex;flex-wrap:wrap;align-items:center;gap:12px;margin-top:6px}.gs-go{display:flex;gap:12px;align-items:center}.gs-bs .gs-b{height:54px;border-radius:27px;padding:0 24px}' +
    '.gs-cats{display:flex;gap:10px;overflow-x:auto;scrollbar-width:none;padding:5px;margin:0 -5px 14px}.gs-cats::-webkit-scrollbar{display:none}.gs-cats .gs-b{height:44px;border-radius:22px}' +
    '.gs-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:22px 18px;align-items:start}.gs-card{border:0;background:none;color:#F3EFEA;padding:0;text-align:left;cursor:pointer;display:block;min-width:0;border-radius:20px}' +
    '.gs-im{position:relative;display:block;aspect-ratio:16/9;border-radius:20px;overflow:hidden;background:#1C1916;margin-bottom:10px}.gs-im img{width:100%;height:100%;object-fit:cover;display:block}.gs-im em{position:absolute;right:10px;top:10px;padding:5px 12px;border-radius:14px;background:var(--accent);color:var(--on-accent,#14100C);font:800 12px var(--ui)}' +
    'html .gs-card.f:focus-visible,html .gs-card.f.kf{box-shadow:none!important}html .gs-card.f:focus-visible .gs-im,html .gs-card.f.kf .gs-im{box-shadow:0 0 0 4px var(--accent)}' +
    '.gs-card b{display:block;font:800 18px/1.2 var(--ui);letter-spacing:-.01em}.gs-card small{display:block;margin-top:3px;font:400 14px/1.35 var(--ui);color:#B8B0A8}' +
    '.gs-q{margin:26px 0 0}.gs-adm{display:flex;flex-wrap:wrap;gap:10px;margin-top:18px}.gs .td-sys{background:#1C1916;border:0}' +
    '.gs-mods{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px}.gs-mods div{border-radius:22px;background:#1C1916;padding:18px 22px;display:flex;flex-direction:column;gap:6px}.gs-mods b{font:800 19px var(--ui)}.gs-mods span,.gs-nov{font:400 15px/1.45 var(--ui);color:#C9C2BA}.gs-nov{margin:0;max-width:680px}' +
    '.gs-fotos{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:14px;margin-top:18px}.gs-fotos img{width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:22px;display:block}' +
    '.gs-tr{position:fixed;top:0;right:0;bottom:0;left:0;z-index:9998;background:#050507;display:flex;align-items:center;justify-content:center}.gs-tr video{width:100%;height:100%;object-fit:contain}.gs-tr .gs-back{position:absolute;left:18px;top:max(18px,env(safe-area-inset-top));background:rgba(38,35,31,.9);font-size:18px}' +
    '.gs-ban{position:relative;display:block;width:100%;height:168px;border:0;padding:0;border-radius:24px;overflow:hidden;background:#26231F;color:#F3EFEA;text-align:left;cursor:pointer;margin:0 0 14px}.gs-ban img{position:absolute;top:0;right:0;bottom:0;left:0;width:100%;height:100%;object-fit:cover;object-position:50% 65%}.gs-ban::after{content:"";position:absolute;top:0;right:0;bottom:0;left:0;background:linear-gradient(0deg,rgba(13,12,11,.88),rgba(13,12,11,0) 70%)}' +
    '.gs-ban>span{position:absolute;z-index:1;left:18px;right:18px;bottom:16px;display:flex;flex-direction:column;gap:3px}.gs-ban b{font:800 24px var(--ui);letter-spacing:-.02em}.gs-ban small{font:600 14px var(--ui);color:#DAD3CB}' +
    '@supports not (aspect-ratio:1){.gs-im{height:135px}.gs-fotos img{height:170px}}@supports not (gap:1px){.gs-b,.gs-play{margin-right:10px}}' +
    '@media (max-width:760px){.gs-hero{margin:0 -14px 18px;border-radius:0;min-height:432px;padding:max(16px,env(safe-area-inset-top)) 20px 8px}.gs-bg{width:100%;height:100%}.gs-hero::after{background:linear-gradient(0deg,#0D0C0B 3%,rgba(13,12,11,.72) 36%,rgba(13,12,11,0) 66%),linear-gradient(180deg,rgba(13,12,11,.7),rgba(13,12,11,0) 26%)}' +
      '.gs-hero>.gs-h{padding-right:0}.gs h1{font-size:20px}.gs-hero .gs-h .gs-b{background:rgba(13,12,11,.82);height:44px;padding:0 16px;font-size:14px}.gs-tx{max-width:none;gap:9px}.gs-tx h2{font-size:42px}.gs-tx p{font-size:15px}.gs-tx small{font-size:13.5px}.gs-play,.gs-bs .gs-b{height:50px;border-radius:25px}.gs-b{font-size:15px!important}' +
      '.gs-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:18px 14px}.gs-im{aspect-ratio:3/2}.gs-card b{font-size:16px}.gs-card small{font-size:13px}.gs-cats{margin:0 -14px 14px;padding:5px 20px}.gs-fic .gs-hero{min-height:0;padding-bottom:4px}.gs-fic .gs-bg{height:320px}.gs-fic .gs-hero::after{bottom:auto;height:321px;background:linear-gradient(0deg,#0D0C0B 3%,rgba(13,12,11,.55) 26%,rgba(13,12,11,0) 56%)}.gs-fic .gs-tx{margin-top:158px}.gs-fic .gs-tx h2{font-size:40px}}';
  document.head.appendChild(css);
})();
