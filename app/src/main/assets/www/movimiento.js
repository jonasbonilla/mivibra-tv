/* MiVibra TV · MiVibra Movimiento: editor de avatares 3D y juegos con el cuerpo.
   El editor y los juegos viven en GitHub Pages y se abren aquí en pantalla completa (iframe).
   Tu avatar (.vrm) se guarda en tu cuenta de MiVibra (Firestore, en trozos) para que te siga a todos tus equipos:
     avatars/{uid}               → { uid, name, parts, size, at }
     avatars/{uid}/parts/{n}     → { b: bytes, n }
   El iframe pide y entrega el avatar con postMessage; solo se aceptan mensajes del sitio de MiVibra Movimiento. */
(function () {
  'use strict';
  var MV = window.MV;
  if (!MV || !MV.VIEWS) return;
  var ORIGIN = 'https://simank19.github.io';
  var BASE = ORIGIN + '/mivibra-tv/movimiento/';
  var LOCAL_ORIGIN = 'https://appassets.androidplatform.net';   // juegos descargados de la Tienda
  var PART = 900 * 1024;   // cada trozo queda bajo el límite de 1 MB de un documento de Firestore
  var esc = MV.esc || function (s) { return String(s); };

  // ---------- Caché local (para no bajar el avatar cada vez) ----------
  var dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise(function (res, rej) {
      var r = indexedDB.open('mivibra-movimiento-app', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('avatar'); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { dbp = null; rej(r.error); };
    });
    return dbp;
  }
  function cacheGet(k) { return db().then(function (d) { return new Promise(function (res) { var t = d.transaction('avatar', 'readonly').objectStore('avatar').get(k); t.onsuccess = function () { res(t.result || null); }; t.onerror = function () { res(null); }; }); }).catch(function () { return null; }); }
  function cachePut(k, v) { return db().then(function (d) { return new Promise(function (res) { var t = d.transaction('avatar', 'readwrite'); t.objectStore('avatar').put(v, k); t.oncomplete = res; t.onerror = res; }); }).catch(function () {}); }

  // ---------- Cuenta ----------
  function fs() { return MV.sync && MV.sync.configured() ? MV.sync.load().then(function (f) { return f.firestore(); }) : Promise.reject(new Error('Sin cuenta de MiVibra en este equipo')); }
  function uid() { var u = MV.sync && MV.sync.user; return u ? u.uid : null; }
  var meta = null;   // { name, parts, size, at }
  function loadMeta() {
    if (!uid()) return Promise.resolve(null);
    return fs().then(function (d) { return d.collection('avatars').doc(uid()).get(); }).then(function (s) { meta = s.exists ? s.data() : null; return meta; }).catch(function () { return null; });
  }
  function saveAvatar(buf, name) {
    var id = uid();
    if (!id) return Promise.reject(new Error('Inicia sesión en MiVibra para guardar el avatar en tu cuenta'));
    var u8 = new Uint8Array(buf), n = Math.ceil(u8.length / PART), at = Date.now();
    if (n > 24) return Promise.reject(new Error('El avatar pesa demasiado (' + Math.round(u8.length / 1048576) + ' MB)'));
    return fs().then(function (d) {
      var ref = d.collection('avatars').doc(id), Blob = window.firebase.firestore.Blob, chain = Promise.resolve();
      for (var i = 0; i < n; i++) (function (i) {
        chain = chain.then(function () { return ref.collection('parts').doc(String(i)).set({ n: i, b: Blob.fromUint8Array(u8.subarray(i * PART, Math.min(u8.length, (i + 1) * PART))) }); });
      })(i);
      return chain.then(function () {
        var m = { uid: id, name: String(name || 'Mi avatar').slice(0, 30), parts: n, size: u8.length, at: at };
        var old = meta && meta.parts > n ? meta.parts : 0;
        return ref.set(m).then(function () {
          meta = m;
          for (var k = n; k < old; k++) ref.collection('parts').doc(String(k)).delete().catch(function () {});
          return cachePut(id, { at: at, name: m.name, vrm: buf });
        });
      });
    });
  }
  function getAvatar() {
    var id = uid();
    if (!id) return Promise.resolve(null);
    return loadMeta().then(function (m) {
      if (!m) return null;
      return cacheGet(id).then(function (c) {
        if (c && c.at === m.at && c.vrm) return c;
        return fs().then(function (d) {
          var ref = d.collection('avatars').doc(id), jobs = [];
          for (var i = 0; i < m.parts; i++) jobs.push(ref.collection('parts').doc(String(i)).get());
          return Promise.all(jobs);
        }).then(function (snaps) {
          var parts = snaps.map(function (s) { return s.data().b.toUint8Array(); }), out = new Uint8Array(m.size), o = 0;
          parts.forEach(function (p) { out.set(p, o); o += p.length; });
          var v = { at: m.at, name: m.name, vrm: out.buffer };
          cachePut(id, v);
          return v;
        });
      });
    }).catch(function () { return null; });
  }

  // ---------- Pantalla completa con el editor o un juego ----------
  var box = null;
  MV.mvOpen = function (url) { openFrame(url); };
  MV.mvFrame = {
    open: function () { return !!(box && box.isConnected); },
    close: function () { if (box) { box.remove(); box = null; } document.documentElement.classList.remove('mvplaying'); if (MV.onlineClosed) MV.onlineClosed(); loadMeta().then(function () { if (MV.viewName() === 'movimiento') MV.rerender(); }); MV.focusFirst && MV.focusFirst(); }
  };
  function openFrame(path) {
    if (box) box.remove();
    box = document.createElement('div');
    box.className = 'mvframe';
    var src = /^https?:/.test(path) ? path : BASE + path, tvq = MV.device && MV.device.tv ? 'q=0' : '';
    if (tvq) src += (src.indexOf('?') < 0 ? '?' : '&') + tvq;
    box.innerHTML = '<iframe src="' + src + '" allow="autoplay; fullscreen; gamepad; camera; microphone" allowfullscreen></iframe>' +
      '<button class="mvframe-x f" data-act="mvClose" aria-label="Volver a MiVibra"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M15 6l-6 6 6 6"/></svg></button>';
    document.body.appendChild(box);
    document.documentElement.classList.add('mvplaying');   // la app de atrás deja de dibujarse mientras se juega
    var f = box.querySelector('iframe');
    f.onload = function () { try { f.focus(); f.contentWindow.focus(); } catch (e) {} };
  }
  window.addEventListener('message', function (e) {
    if ((e.origin !== ORIGIN && e.origin !== LOCAL_ORIGIN) || !box) return;
    var f = box.querySelector('iframe'), d = e.data || {};
    if (!f || e.source !== f.contentWindow || typeof d !== 'object') return;
    var reply = function (m, tr) { try { f.contentWindow.postMessage(m, e.origin, tr || []); } catch (x) {} };
    if (d.mv === 'avatar-save' && d.vrm) {
      saveAvatar(d.vrm, d.name).then(function () {
        reply({ mv: 'avatar-saved', ok: true }); if (MV.ach && MV.ach.add) try { MV.ach.add('avatar'); } catch (x) {}
      }, function (err) { reply({ mv: 'avatar-saved', ok: false, msg: err && err.message || 'No se pudo guardar' }); });
    } else if (d.mv === 'avatar-get') {
      getAvatar().then(function (v) { if (v) { var copy = v.vrm.slice(0); reply({ mv: 'avatar', vrm: copy, name: v.name }, [copy]); } else reply({ mv: 'avatar', vrm: null }); });
    } else if (d.mv === 'podcast-ep' && d.audio && MV.podcastIncoming) { MV.podcastIncoming(d);
    } else if (d.mv === 'close') MV.mvFrame.close();
    else if (/^online-/.test(d.mv || '') && MV.onlineFromGame) MV.onlineFromGame(d, reply);
  });

  // ---------- Para los deportes abiertos en la versión de TV: el avatar viaja en base64 ----------
  function b64(buf) { var u8 = new Uint8Array(buf), s = '', CH = 0x8000; for (var i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH)); return btoa(s); }
  function unb64(t) { var s = atob(t), u8 = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i); return u8.buffer; }
  MV.natAvatarGet = function () { var W = window.Android; getAvatar().then(function (v) { if (W && W.natReply) W.natReply('avatar', JSON.stringify(v ? { vrm: b64(v.vrm), name: v.name } : { vrm: null })); }, function () { if (W && W.natReply) W.natReply('avatar', '{"vrm":null}'); }); };
  MV.natAvatarSave = function (j) { var W = window.Android; try { var o = JSON.parse(j); saveAvatar(unb64(o.vrm), o.name).then(function () { W.natReply('avatarSaved', '{"ok":true}'); if (MV.ach && MV.ach.add) try { MV.ach.add('avatar'); } catch (x) {} }, function (e) { W.natReply('avatarSaved', JSON.stringify({ ok: false, msg: e && e.message || 'No se pudo guardar' })); }); } catch (e) {} };

  // ---------- Logos y marcas (solo el superadministrador): salen en las vallas y en la ropa de los avatares ----------
  function admin() { return !!(MV.acct && MV.acct.isAdmin && MV.acct.isAdmin()); }
  var MARCAS = null, NUEVA = null;
  function mkDoc() { return firebase.firestore().collection('app').doc('patrocinadores'); }
  function mkLoad() { return MV.sync.load().then(function () { return mkDoc().get(); }).then(function (d) { MARCAS = d.exists && d.data().json ? JSON.parse(d.data().json) : []; return MARCAS; }); }
  function mkSave(l) { var j = JSON.stringify(l); if (j.length > 900000) return Promise.reject(new Error('Son demasiados logos: quita alguno')); return mkDoc().set({ json: j, at: Date.now() }).then(function () { MARCAS = l; }); }
  /** Reduce el logo a 360×150 como máximo y le quita el borde transparente */
  function mkImg(src) {
    return new Promise(function (ok, no) { var i = new Image(); i.onerror = function () { no(new Error('No se pudo abrir la imagen')); };
      i.onload = function () { try { var k = Math.min(1, 900 / Math.max(i.width, i.height)), w = Math.max(1, Math.round(i.width * k)), h = Math.max(1, Math.round(i.height * k)), c = document.createElement('canvas'); c.width = w; c.height = h; var g = c.getContext('2d'); g.drawImage(i, 0, 0, w, h);
        var d = g.getImageData(0, 0, w, h).data, x0 = w, y0 = h, x1 = 0, y1 = 0; for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        if (x1 < x0) return no(new Error('La imagen está vacía')); var cw = x1 - x0 + 1, ch = y1 - y0 + 1, q = Math.min(1, 360 / cw, 150 / ch), o = document.createElement('canvas'); o.width = Math.max(1, Math.round(cw * q)); o.height = Math.max(1, Math.round(ch * q)); o.getContext('2d').drawImage(c, x0, y0, cw, ch, 0, 0, o.width, o.height);
        var u = o.toDataURL('image/png'); if (u.length > 60000) { var wb = o.toDataURL('image/webp', 0.86); if (wb.length < u.length) u = wb; } ok(u); } catch (e) { no(e); } };
      i.src = src; });
  }
  function mkPick() {
    var A = MV.A;
    if (A && A.pickPhotos && !MV.device.desktop) return MV.call('pickPhotos', []).then(function (a) { var x = (a || [])[0]; if (!x) throw new Error('cancel'); var m = /\.([a-z0-9]{2,5})$/i.exec(x.name || ''), e = m ? m[1].toLowerCase() : (String(x.mime).split('/')[1] || 'png');
      return 'https://appassets.androidplatform.net/media/' + btoa(unescape(encodeURIComponent(x.uri))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') + '.' + (e === 'jpeg' ? 'jpg' : e); });
    return new Promise(function (ok, no) { var f = document.createElement('input'); f.type = 'file'; f.accept = 'image/*'; f.onchange = function () { var x = f.files && f.files[0]; if (!x) return no(new Error('cancel')); var r = new FileReader(); r.onload = function () { ok(r.result); }; r.onerror = no; r.readAsDataURL(x); }; f.click(); });
  }
  MV.VIEWS.mvmarcas = function () {
    if (!admin()) return MV.topHtml('Logos y marcas') + '<div class="empty glass"><p class="muted">Solo el administrador.</p></div>';
    return MV.topHtml('Logos y marcas', '<button class="btn f sm" data-act="mkNew" style="margin:0 8px 0 0" data-autofocus>Agregar marca</button>') +
      '<p class="muted" style="max-width:640px;margin:0 0 16px">Salen en las vallas de los escenarios, y cada jugador puede ponérselas en el pecho, la espalda, la manga o la gorra. Sirve mejor un PNG con fondo transparente.</p>' +
      (!MARCAS ? '<p class="muted">Cargando…</p>' : !MARCAS.length ? '<div class="empty glass"><p class="muted">Todavía no hay marcas.</p></div>' :
        '<div class="mvm-grid">' + MARCAS.map(function (s, i) { return '<div class="mvm-card glass"><span class="mk-logo" style="background:' + esc(s.bg) + ';color:' + esc(s.fg) + '">' + (s.logo ? '<img alt="" src="' + esc(s.logo) + '">' : esc(s.name)) + '</span><b>' + esc(s.name) + '</b><div class="btns" style="margin:4px 0 0"><button class="btn ghost sm f" data-act="mkDel" data-arg="' + i + '">Quitar</button></div></div>'; }).join('') + '</div>');
  };
  MV.VIEWS.mvmarcas.after = function () { if (admin() && !MARCAS) mkLoad().catch(function (e) { MARCAS = []; MV.toast('No se pudieron cargar: ' + e.message, 5000); }).then(function () { if (MV.viewName() === 'mvmarcas') MV.rerender(); }); };
  var FONDOS = ['#ffffff', '#111318', '#ff6900', '#e5344c', '#ffc93c', '#1fa86b', '#2f62e0', '#8e5cf7'];
  function claro(h) { var n = parseInt(h.slice(1), 16); return ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) > 150; }
  var mkAbierto = false;
  function mkForm() {
    if (mkAbierto && document.getElementById('mkName')) MV.closeModal(true); mkAbierto = true;
    MV.modal('<h2>Agregar marca</h2><label class="field">Nombre<input class="in f" id="mkName" maxlength="30" autocomplete="off" data-autofocus value="' + esc(NUEVA.name) + '"></label>' +
      '<div class="field">Logo<div style="display:flex;gap:12px;align-items:center;margin-top:6px"><span class="mk-logo" style="width:170px;background:' + NUEVA.bg + ';color:' + (claro(NUEVA.bg) ? '#111318' : '#fff') + '">' + (NUEVA.logo ? '<img alt="" src="' + esc(NUEVA.logo) + '">' : 'Sin imagen') + '</span><button class="btn ghost f" data-act="mkFile">Elegir imagen</button></div></div>' +
      '<div class="field">Fondo<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:6px">' + FONDOS.map(function (c) { return '<button class="f" data-act="mkBg" data-arg="' + c + '" aria-label="Fondo ' + c + '" style="width:44px;height:44px;border-radius:22px;background:' + c + ';border:3px solid ' + (NUEVA.bg === c ? '#ff6900' : 'rgba(255,255,255,.25)') + '"></button>'; }).join('') + '</div></div>' +
      '<div class="btns"><button class="btn f" data-act="mkOk">Guardar</button><button class="btn ghost f" data-act="confirmNo">Cancelar</button></div>');
  }
  function mkKeep() { var n = document.getElementById('mkName'); if (n && NUEVA) NUEVA.name = n.value.trim(); }
  Object.assign(MV.ACT, {
    mkNew: function () { NUEVA = { name: '', bg: '#ffffff', logo: '' }; mkForm(); },
    mkBg: function (c) { mkKeep(); NUEVA.bg = c; mkForm(); },
    mkFile: function () { mkKeep(); mkPick().then(mkImg).then(function (u) { NUEVA.logo = u; mkForm(); }).catch(function (e) { if (e.message !== 'cancel') MV.toast(e.message, 5000); }); },
    mkOk: function () { mkKeep(); if (!NUEVA.name) return MV.toast('Escribe el nombre de la marca'); var it = { name: NUEVA.name, bg: NUEVA.bg, fg: claro(NUEVA.bg) ? '#111318' : '#ffffff', marca: 1 }; if (NUEVA.logo) it.logo = NUEVA.logo;
      var l = (MARCAS || []).filter(function (x) { return x.name !== it.name; }).concat([it]); mkSave(l).then(function () { MV.closeModal(true); MV.toast('Marca guardada: ya sale en los juegos', 4000); MV.rerender(); }, function (e) { MV.toast('No se pudo guardar: ' + e.message, 6000); }); },
    mkDel: function (i) { var s = MARCAS[+i]; if (!s) return; MV.confirm('Quitar marca', '¿Quitar «' + s.name + '»?', 'Quitar').then(function (y) { if (!y) return; mkSave(MARCAS.filter(function (x) { return x !== s; })).then(function () { MV.rerender(); }, function (e) { MV.toast(e.message, 5000); }); }); },
  });

  // ---------- Sección ----------
  MV.VIEWS.movimiento = function () {
    var m = meta, signed = !!uid();
    var when = m ? new Date(m.at).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' }) : '';
    return MV.topHtml('MiVibra Movimiento') +
      '<div class="mvm-hero glass">' +
        '<div class="mvm-txt"><small>JUEGA CON TU CUERPO</small><h2>Deportes con tu avatar</h2>' +
        '<p class="muted">Crea tu avatar en 3D y compite en estadios llenos. El celular hace de cámara (el video nunca sale del teléfono) o de mando; también puedes jugar con la pantalla táctil o el control.</p>' +
        '<div class="btns"><button class="btn f" data-act="mvPlay" data-arg="baloncesto/" data-autofocus>Baloncesto</button><button class="btn f" data-act="mvPlay" data-arg="baile/">Bailar</button>' +
        '<button class="btn f" data-act="mvPlay" data-arg="carrera/">Carrera loca</button>' +
        '<button class="btn f" data-act="mvPlay" data-arg="bolos/">Jugar bolos</button>' +
        '<button class="btn ghost f" data-act="mvEditor">' + (m ? 'Editar mi avatar' : 'Crear mi avatar') + '</button>' + (admin() ? '<button class="btn ghost f" data-act="nav" data-arg="mvmarcas">Logos y marcas</button>' : '') + '</div>' +
        '<p class="mvm-st">' + (m ? 'Tu avatar <b>' + esc(m.name) + '</b> está guardado en tu cuenta · ' + when : signed ? 'Aún no has creado tu avatar: mientras tanto corres con uno de ejemplo.' : 'Inicia sesión en MiVibra para que tu avatar te siga a todos tus equipos.') + '</p></div>' +
      '</div>' +
      '<div class="mvm-grid">' + (MV.tienda ? MV.tienda.installedGames().map(function (g) { var n = MV.tienda.dlcOf(g.id);
        return '<button class="mvm-card glass f" data-act="tdPlay" data-arg="' + esc(g.id) + '"><b>' + esc(g.nombre) + '</b><span>De la Tienda' + (n ? ' · ' + n + (n === 1 ? ' expansión' : ' expansiones') : '') + '</span></button>'; }).join('') : '') +
        '<button class="mvm-card glass f" data-act="nav" data-arg="tienda"><b>MiVibra Games Store</b><span>Descarga juegos nuevos gratis</span></button>' + [['Baloncesto', 'Nuevo · 4 minijuegos', 1, 'baloncesto/'], ['Baile', 'Nuevo · tus canciones', 1, 'baile/'], ['Carrera loca', 'Nuevo · poderes y trampas', 1, 'carrera/'], ['Tiro con arco', 'Nuevo · con viento', 1, 'arco/'], ['Boxeo', 'Nuevo · 3 asaltos', 1, 'boxeo/'], ['200 m con vallas', 'Hasta 4 corredores', 1, 'vallas/'], ['100 m planos', 'Hasta 4 corredores', 1, 'planos/'], ['Salto largo', '3 intentos', 1, 'salto/'], ['Fútbol', 'Penales en el estadio', 1, 'futbol/'], ['Fútbol americano', 'Nuevo · reto del mariscal', 1, 'americano/'], ['Béisbol', 'Nuevo · derby de batazos', 1, 'beisbol/'], ['Tenis', 'Nuevo · en cancha', 1, 'tenis-cancha/'], ['Tenis de mesa', 'Derecha y revés', 1, 'tenis/'], ['Voleibol de playa', '2 contra 2', 1, 'voley/'], ['Bolos', 'Contra MiVibra o hasta 4', 1, 'bolos/'], ['Golfito', 'Nuevo · 5 mundos, por turnos', 1, 'golf/'], ['Dardos', 'Nuevo · 5 rondas', 1, 'dardos/'], ['Esquí', 'Nuevo · slalom', 1, 'esqui/']].map(function (g) {
        return '<button class="mvm-card glass f' + (g[2] ? '' : ' soon') + '" data-act="' + (g[2] ? 'mvPlay' : 'mvSoon') + '" data-arg="' + (g[3] || 'vallas/') + '"><b>' + g[0] + '</b><span>' + g[1] + '</span></button>';
      }).join('') + '</div>';
  };
  MV.VIEWS.movimiento.after = function () { if (meta === null && uid()) loadMeta().then(function (m) { if (m && MV.viewName() === 'movimiento') MV.rerender(); }); };
  Object.assign(MV.ACT, {
    mvEditor: function () { openFrame('muneco/'); },
    mvPlay: function (p) { p = p || 'vallas/'; if (MV.onlineMenu && MV.onlineHas(p)) MV.onlineMenu(p, function () { openFrame(p); }); else openFrame(p); },
    mvSoon: function () { MV.toast('Este deporte llega pronto', 3000); },
    mvClose: function () { MV.mvFrame.close(); if (MV._mvNat) { MV._mvNat = false; if (MV.A && MV.A.backToNative) MV.A.backToNative(); } },
    // Desde Movimiento de la versión de TV: abre el deporte directo y al cerrarlo vuelve allá
    natMv: function (p) { MV._mvNat = true; MV.ACT.mvPlay(p); },
  });
  MV.on && MV.on('auth', function () { meta = null; if (uid()) loadMeta(); });

  // Estilos
  var css = document.createElement('style');
  css.textContent = 'html.mvplaying #app,html.mvplaying #bg,html.mvplaying #deco{display:none!important}.mvframe{position:fixed;top:0;right:0;bottom:0;left:0;z-index:9998;background:#3E4144}.mvframe iframe{width:100%;height:100%;border:0;display:block}' +
    '.mvframe-x{position:fixed;left:14px;bottom:14px;width:46px;height:46px;border-radius:50%;border:1px solid rgba(255,255,255,.3);background:rgba(40,42,46,.55);color:#fff;display:grid;place-items:center;z-index:9999;cursor:pointer;opacity:.75}.mvframe-x:focus,.mvframe-x:hover{opacity:1;background:#F4F5F6;color:#2A2C2E}' +
    '.mvm-hero{padding:34px 36px;border-radius:28px;margin-bottom:18px}.mvm-hero small{letter-spacing:.2em;font-weight:800;font-size:12px;opacity:.75}.mvm-hero h2{font-size:34px;margin:6px 0 8px}.mvm-hero p{max-width:640px}.mvm-st{font-size:14px;opacity:.85;margin-top:14px}' +
    '.mk-logo{display:flex;align-items:center;justify-content:center;height:84px;border-radius:16px;padding:10px;font-weight:800;overflow:hidden}.mk-logo img{max-width:100%;max-height:100%}' +
    '.mvm-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:14px}.mvm-card{text-align:left;padding:22px;border-radius:22px;display:flex;flex-direction:column;gap:6px;color:inherit;cursor:pointer}.mvm-card b{font-size:20px}.mvm-card span{font-size:13px;opacity:.75}.mvm-card.soon{opacity:.6}';
  document.head.appendChild(css);
})();
