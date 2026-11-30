/* Cuenta MiVibra: inicio de sesión con Google, superadministrador y configuración compartida.
   - El superadministrador (correo de MV_CONFIG.admin) agrega listas M3U, cuentas Xtream y claves de API.
   - Los demás usuarios entran con Google y reciben todo ya cargado; no pueden cambiar listas ni claves.
   - Perfiles, favoritos, historial y "continuar viendo" se sincronizan por usuario (MV.sync). */
(function () {
  'use strict';
  var C = window.MV_CONFIG || {}, S = MV.S, P = S.prefs;
  var cfgUnsub = null, applying = false, lastPushed = '';

  function lower(x) { return String(x || '').trim().toLowerCase(); }
  function cfgText() { return typeof C.firebase === 'string' ? C.firebase : JSON.stringify(C.firebase); }

  var acct = MV.acct = {
    status: 'off',        // off | checking | out | pending | ok | denied
    config: null,         // documento compartido: { lists, tmdbKey, allowed, open, updatedAt }
    error: '',
    managed: function () { return !!(C.firebase && C.admin); },
    user: function () { return MV.sync.user; },
    isAdmin: function () { var u = MV.sync.user; return !!(u && acct.managed() && lower(u.email) === lower(C.admin)); },
    /** ¿Puede este dispositivo cambiar listas y claves? (sin cuenta administrada: sí) */
    canEdit: function () { return !acct.managed() || acct.isAdmin(); },
    /** Todos pueden agregar listas propias; las tuyas (del superadministrador) solo las cambias tú. */
    canAdd: function () { return true; },
    canEditList: function (l) { return acct.canEdit() || !!(l && (l.own || l.type === 'file')); },
    /** ¿Esta lista es del cliente (no viene del superadministrador)? */
    isOwn: function (l) { return !!(l && (l.own || l.type === 'file')) && acct.managed() && !acct.isAdmin(); },
    // En el PC se entra con el código (Google no deja iniciar sesión dentro de apps de escritorio)
    hasGoogleButton: function () { return !!(C.webClientId && MV.native && !(MV.device && MV.device.desktop)); },
    hasCode: function () { return !!(C.tvClientId && C.tvClientSecret); }
  };
  // Sin cuenta configurada: la app funciona sola, como antes
  acct.changed = function () {};
  acct.start = function () { return Promise.resolve(null); };
  if (!acct.managed()) return;

  // La configuración de Firebase viene incluida en la app
  P.firebase = cfgText();
  acct.status = 'checking';

  function doc() { return firebase.firestore().collection('app').doc('config'); }
  // Librería, Tienda y Cursos van en documentos aparte (app/libros, app/tienda, app/cursos): así el de las listas
  // nunca pasa el límite de 1 MB de Firebase (antes iba todo junto y, lleno de libros, las listas dejaban de llegar).
  var PARTS = { librosExtra: 'libros', tiendaExtra: 'tienda', cursosExtra: 'cursos', musicaExtra: 'musica' };
  var partData = {}, partState = {}, partUnsub = {}, migrated = {};
  function partDoc(n) { return firebase.firestore().collection('app').doc(n); }
  // Portadas sacadas de los EPUB de la Librería: cada una en su documento (app/pt-…), reducida a 360 px.
  // El superadministrador las sube al publicar; cada equipo las pide solo cuando se ven y las guarda.
  var IMGM = {}, IMGW = {};
  acct.putImg = function (name, b64) {
    if (!acct.isAdmin() || !window.firebase) return Promise.reject(new Error('Solo el administrador'));
    var url = 'data:image/jpeg;base64,' + b64; IMGM[name] = url; MV.idbSet('pt:' + name, url);
    return partDoc(name).set({ c: url, at: Date.now() });
  };
  acct.imgNow = function (name) { return IMGM[name] || ''; };
  /** Para mostrar una portada «mvdoc:…»: devuelve la imagen si ya está; si no, la pide y redibuja al llegar */
  var PTQ = {}, PTT = null;
  MV.ptSrc = function (p) {
    var n = String(p || '').replace(/^mvdoc:/, ''); if (!n) return '';
    if (IMGM[n]) return IMGM[n];
    if (!PTQ[n]) { PTQ[n] = 1; acct.img(n).then(function (u) { if (u) { clearTimeout(PTT); PTT = setTimeout(function () { if (MV.rerenderQuiet) MV.rerenderQuiet(); }, 900); } }); }
    return '';
  };
  acct.img = function (name) {
    if (IMGM[name]) return Promise.resolve(IMGM[name]);
    if (IMGW[name]) return IMGW[name];
    return IMGW[name] = MV.idbGet('pt:' + name).catch(function () { return null; }).then(function (v) {
      if (v) return v;
      if (!window.firebase || acct.status !== 'ok') { delete IMGW[name]; return ''; }
      return partDoc(name).get().then(function (d) { var u = d.exists && d.data().c || ''; if (u) MV.idbSet('pt:' + name, u); return u; });
    }).then(function (u) { if (u) { IMGM[name] = u; var k = Object.keys(IMGM); if (k.length > 400) delete IMGM[k[0]]; } delete IMGW[name]; return u; },
      function () { delete IMGW[name]; return ''; });
  };
  function mergeParts() {
    if (!acct.config) return;
    Object.keys(PARTS).forEach(function (f) { var n = PARTS[f]; if (partState[n] === 'ok') acct.config[f] = partData[n]; });
    // Superadministrador: lo que aún está dentro del documento de listas se pasa una vez a su documento propio
    if (acct.isAdmin()) Object.keys(PARTS).forEach(function (f) {
      var n = PARTS[f], v = acct.config[f];
      if (partState[n] === 'none' && v && v.length && !migrated[n]) { migrated[n] = 1; setTimeout(function () { var o = {}; o[f] = v; acct.push(o); }, 1500); }
    });
  }
  // Cada tienda puede tener miles de elementos: se reparte en varios documentos de menos de 1 MB
  // (app/tienda con los primeros y la cuenta de pedazos; app/tienda-1, app/tienda-2… con el resto).
  var chunkData = {}, chunkUnsub = {};
  function listenParts() {
    Object.keys(PARTS).forEach(function (f) {
      var n = PARTS[f]; if (partUnsub[n]) return;
      partState[n] = 'loading';
      partUnsub[n] = partDoc(n).onSnapshot(function (snap) {
        var d = snap.exists ? snap.data() || {} : null;
        if (!d || !Array.isArray(d.items)) { partState[n] = 'none'; mergeParts(); MV.emit('acct'); return; }
        var k = Math.max(1, +d.chunks || 1), parts = chunkData[n] = chunkData[n] || [];
        parts.length = k; parts[0] = d.items;
        (chunkUnsub[n] || []).slice(k).forEach(function (u) { if (u) u(); });
        chunkUnsub[n] = (chunkUnsub[n] || []).slice(0, k);
        var done = function () {
          for (var i = 0; i < k; i++) if (!parts[i]) return;
          partState[n] = 'ok'; partData[n] = [].concat.apply([], parts.slice(0, k)); mergeParts(); MV.emit('acct');
        };
        for (var i = 1; i < k; i++) (function (i) {
          if (chunkUnsub[n][i]) return;
          chunkUnsub[n][i] = partDoc(n + '-' + i).onSnapshot(function (cs) { parts[i] = cs.exists && Array.isArray((cs.data() || {}).items) ? cs.data().items : []; done(); }, function () { parts[i] = []; done(); });
        })(i);
        done();
      }, function (e) {
        // Si la conexión falla NO se da por vacía (antes quedaba como «no hay nada» y se podía guardar encima); se reintenta
        partUnsub[n] = null; partState[n] = /permission/i.test(e.code || e.message) ? 'denied' : 'error'; mergeParts();
        if (partState[n] === 'error') setTimeout(function () { if (!partUnsub[n]) listenParts(); }, 15000);
      });
    });
  }
  /** Guarda una lista grande en pedazos de ~700 KB */
  function writeChunked(n, items, by) {
    items = JSON.parse(JSON.stringify(items));
    var chunks = [[]], size = 0;
    items.forEach(function (it) { var l = JSON.stringify(it).length + 1; if (size + l > 700000 && chunks[chunks.length - 1].length) { chunks.push([]); size = 0; } chunks[chunks.length - 1].push(it); size += l; });
    var old = (chunkData[n] || []).length || 1, rest = [];
    for (var i = 1; i < chunks.length; i++) rest.push(partDoc(n + '-' + i).set({ items: chunks[i], updatedAt: Date.now(), by: by }));
    return Promise.all(rest).then(function () {
      return partDoc(n).set({ items: chunks[0], chunks: chunks.length, updatedAt: Date.now(), by: by });
    }).then(function () {
      for (var j = chunks.length; j < old; j++) partDoc(n + '-' + j).delete().catch(function () {});
    });
  }
  /** La tienda ya se leyó de la nube (para retomar publicaciones sin repetir) */
  acct.partItems = function (n) { return partState[n] === 'ok' ? partData[n] : null; };
  acct.partReady = function (n) { return partState[n] === 'ok' || partState[n] === 'none'; };
  acct.partsDenied = function () { return Object.keys(partState).some(function (n) { return partState[n] === 'denied'; }); };
  acct.configSize = function () { try { var c = Object.assign({}, acct.config || {}); Object.keys(PARTS).forEach(function (f) { if (partState[PARTS[f]] === 'ok') delete c[f]; }); return JSON.stringify(c).length; } catch (e) { return 0; } };
  function sharedLists() {
    return S.lists.filter(function (l) { return l.type !== 'file' && !l.own; }).map(function (l) {
      var c = Object.assign({}, l); delete c.error; delete c.count; delete c.epgAuto; delete c.lowLoads; return c;
    });
  }
  // Las listas solo cambian para todos cuando el superadministrador toca «Publicar listas» (cada publicación lleva
  // un número de versión). Lo demás (claves, menú…) se sigue enviando solo; en esos envíos van las listas ya publicadas.
  var publishing = false;
  function lsig(arr) { return JSON.stringify((arr || []).map(function (l) { return [l.id, l.url || '', l.host || '', l.user || '', l.pass || '', l.enabled !== false, l.epg || '', l.name || '']; }).sort()); }
  function cloudShared() {
    var c = acct.config;
    if (!c || !c.lists) return sharedLists();
    var t = MV.listTombs ? MV.listTombs() : {};
    return c.lists.filter(function (l) { return !t[l.id] || (l.added || 0) > t[l.id]; });
  }
  /** Superadministrador: ¿hay cambios en las listas de este equipo que aún no se publican? */
  acct.listsPending = function () {
    if (!acct.isAdmin() || !acct.config) return null;
    var here = sharedLists(), cloud = cloudShared();
    if (lsig(here) === lsig(cloud)) return null;
    var ci = {}, hi = {}; cloud.forEach(function (l) { ci[l.id] = 1; }); here.forEach(function (l) { hi[l.id] = 1; });
    return { add: here.filter(function (l) { return !ci[l.id]; }).length, del: cloud.filter(function (l) { return !hi[l.id]; }).length, total: here.length };
  };
  acct.listsVer = function () { var c = acct.config || {}; return { ver: c.listsVer || 0, at: c.listsAt || 0, by: c.listsBy || '', n: (c.lists || []).length }; };
  acct.publishLists = function () {
    if (!acct.isAdmin()) return Promise.resolve();
    var c = acct.config || {};
    publishing = true;
    var pr;
    try { pr = acct.push({ forced: Date.now(), listsVer: (c.listsVer || 0) + 1, listsAt: Date.now(), listsBy: P.deviceName || '' }, true); }
    finally { publishing = false; }
    return pr;
  };
  /** Superadministrador: deja este equipo igual a lo publicado (quita lo que agregaste aquí sin publicar) */
  acct.discardLocalLists = function () {
    if (!acct.config) return;
    var c = acct.config, ids = {}; (c.lists || []).forEach(function (l) { ids[l.id] = 1; });
    var t = MV.listTombs ? MV.listTombs() : {}, del = c.listsDel || {}, ch = 0;
    (c.lists || []).forEach(function (l) { if (t[l.id] && !del[l.id]) { delete t[l.id]; ch++; } });
    if (ch) MV.save('listsDel', t);
    S.lists = S.lists.filter(function (l) { return l.type === 'file' || l.own || ids[l.id]; });
    MV.save('lists', S.lists);
    apply(c);
  };
  function payload() {
    // "allowed" y "open" no van aquí: solo se escriben al cambiarlos (así un envío automático nunca los revierte)
    var cc = acct.config || {};
    return { lists: publishing || !cc.lists ? sharedLists() : cc.lists, listsDel: publishing || !cc.lists ? (MV.listTombs ? MV.listTombs() : {}) : (cc.listsDel || {}), tmdbKey: P.tmdbKey || '', ytKey: P.ytKey || '', sgdbKey: P.sgdbKey || '', saKey: P.saKey || '', saCountry: P.saCountry || '', subKey: P.subKey || '', streamKeys: P.streamKeys || {}, navOrder: P.navOrder || [], navHidden: P.navHidden || [], kidsGroups: P.kidsGroups || [] };
  }

  /** Guarda en la nube los cambios del superadministrador. */
  acct.push = function (extra, inConfig) {
    if (!acct.isAdmin() || applying) return Promise.resolve();
    extra = extra || null;
    var partFields = extra && !inConfig ? Object.keys(extra).filter(function (f) { return PARTS[f]; }) : [];
    if (partFields.length) {
      var rest = {}; Object.keys(extra).forEach(function (f) { if (!PARTS[f]) rest[f] = extra[f]; });
      return Promise.all(partFields.map(function (f) {
        var n = PARTS[f];
        // Candado: nunca se guarda una tienda sin haberla leído antes de la nube, ni se reemplaza por una con
        // muchos menos elementos (eso solo pasa si algo salió mal; borrar de a uno sigue funcionando)
        if (partState[n] !== 'ok' && partState[n] !== 'none' && partState[n] !== 'denied') return Promise.reject(new Error('aún no se ha leído la ' + n + ' de la nube; inténtalo en un momento'));
        var had = partState[n] === 'ok' && partData[n] ? partData[n].length : 0, now = (extra[f] || []).length;
        if (had > 30 && now < had * 0.6 && !acct.allowShrink) {
          try { MV.idbSet('bk:' + n + ':' + Date.now(), partData[n]); } catch (e) {}
          return Promise.reject(new Error('se iba a reemplazar la ' + n + ' (' + had + ') por solo ' + now + ' elementos; no se guardó para no perder nada'));
        }
        return writeChunked(n, extra[f], MV.sync.user.email).then(function () {
          partState[n] = 'ok'; partData[n] = extra[f];
          // Ya está en su documento: se saca del de las listas
          var del = {}; del[f] = firebase.firestore.FieldValue.delete();
          return doc().set(del, { merge: true }).catch(function () {});
        }, function (e) {
          if (!/permission/i.test(e.code || e.message)) throw e;
          // Reglas viejas (solo dejan escribir app/config): se guarda como antes y se avisa
          partState[n] = 'denied'; rest[f] = extra[f];
        });
      })).then(function () {
        acct.pushError = '';
        if (acct.partsDenied()) MV.toast('Actualiza las reglas de Firestore (Ajustes › Cuentas) para que la Librería y la Tienda no llenen el espacio de las listas', 7000);
        return acct.push(Object.keys(rest).length ? rest : { forced: Date.now() }, true);
      }).catch(function (e) { acct.pushError = e.message || e.code || 'Error al guardar'; MV.toast('No se pudo guardar: ' + acct.pushError, 6000); MV.emit('acct'); });
    }
    var data = Object.assign(payload(), extra || {});
    var text = JSON.stringify(data);
    if (text === lastPushed && !extra) return Promise.resolve();
    data.updatedAt = Date.now(); data.by = MV.sync.user.email;
    acct.pushing = true; MV.emit('acct');
    return doc().set(JSON.parse(JSON.stringify(data)), { merge: true }).then(function () {
      // Solo se da por enviado cuando la nube lo confirma (si falla, se reintenta en el próximo cambio o al abrir)
      lastPushed = text; acct.pushError = ''; acct.pushedAt = Date.now(); acct.pushing = false; MV.emit('acct');
    }).catch(function (e) {
      lastPushed = ''; acct.pushing = false;
      acct.pushError = /permission/i.test(e.code || e.message) ? 'Firebase no dejó guardar: revisa que en las reglas de Firestore esté tu correo de superadministrador.'
        : /maximum allowed size|too large|exceeds/i.test(e.message || '') ? 'Lo compartido pasó el límite de 1 MB de Firebase. Actualiza las reglas de Firestore (Ajustes › Cuentas) para guardar la Librería y la Tienda aparte.'
        : (e.message || e.code || 'Error al guardar');
      MV.toast('No se pudo enviar a tus usuarios: ' + acct.pushError, 6000); MV.emit('acct');
    });
  };
  var pushAdmin = MV.debounce(function () { acct.push(); }, 1500);
  var pendTip = MV.debounce(function () {
    var pd = acct.listsPending && acct.listsPending();
    if (pd) MV.toast('Cambios en tus listas sin publicar: toca «Publicar listas» en Ajustes › Listas para que les lleguen a todos', 6000);
  }, 2500);
  acct.changed = function () { if (acct.isAdmin()) { pushAdmin(); pendTip(); } else acct.pushOwn(); };

  // ---------- Listas propias de cada usuario: se guardan en su cuenta y el superadministrador las ve ----------
  function ulDoc(uid) { return firebase.firestore().collection('userLists').doc(uid); }
  function cleanList(l) {
    var c = JSON.parse(JSON.stringify(l));
    ['error', 'count', 'epgAuto', 'zeroLoads', 'own'].forEach(function (k) { delete c[k]; });
    return c;
  }
  var lastOwn = null;
  acct.pushOwn = MV.debounce(function () {
    var u = MV.sync.user;
    if (!u || acct.isAdmin() || acct.status !== 'ok') return;
    var own = S.lists.filter(function (l) { return l.own && l.type !== 'file'; }).slice(0, 50).map(cleanList);
    var text = JSON.stringify(own);
    if (text === lastOwn) return;
    ulDoc(u.uid).set({ uid: u.uid, email: lower(u.email), name: String(u.displayName || '').slice(0, 100), lists: own, at: Date.now() }, { merge: true })
      .then(function () { lastOwn = text; }).catch(function () { lastOwn = null; });
  }, 2500);

  // ---------- Sincronía: cada equipo avisa qué versión de las listas tiene y cuánto contenido le cargó ----------
  acct.catCounts = function () {
    var c = { live: 0, movie: 0, series: 0 };
    (S.items || []).forEach(function (o) { if (c[o.type] != null) c[o.type]++; });
    return c;
  };
  function devKey() { var d = MV.load('devId', ''); if (!d) { d = 'mv' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); MV.save('devId', d); } return d; }
  var lastRep = '';
  acct.report = MV.debounce(function () {
    var u = MV.sync.user;
    if (!u || acct.status !== 'ok' || S.loading || !(S.items && S.items.length)) return;
    var cn = acct.catCounts(), on = S.lists.filter(function (l) { return MV.listOn ? MV.listOn(l) : l.enabled !== false; });
    var r = { uid: u.uid, email: lower(u.email).slice(0, 200), dev: String(P.deviceName || '').slice(0, 60), tv: !!(MV.device && MV.device.tv), app: +((MV.device && MV.device.versionCode) || 0),
      ver: (acct.config && acct.config.listsVer) || 0, lists: on.length, live: cn.live, movie: cn.movie, series: cn.series,
      bad: on.filter(function (l) { return l.error; }).slice(0, 8).map(function (l) { return String(l.name || '').slice(0, 60); }) };
    var text = JSON.stringify(r);
    if (text === lastRep) return;
    r.at = Date.now();
    MV.sync.load().then(function (f) { return f.firestore().collection('deviceSync').doc(u.uid + '_' + devKey()).set(r); }).then(function () { lastRep = text; }, function () {});
  }, 20000);
  MV.on('catalog', function () { if (!S.loading) acct.report(); });
  acct.loadDevices = function () {
    if (!acct.isAdmin()) return Promise.resolve([]);
    return MV.sync.load().then(function (f) { return f.firestore().collection('deviceSync').orderBy('at', 'desc').limit(400).get(); }).then(function (q) {
      acct.devices = q.docs.map(function (d) { return d.data(); }); acct.devicesErr = '';
    }, function (e) {
      acct.devices = [];
      acct.devicesErr = /permission/i.test(e.code || e.message) ? 'Publica las reglas nuevas de Firestore (incluyen deviceSync) para ver la sincronía de cada equipo.' : (e.message || e.code);
    }).then(function () { MV.emit('acct'); return acct.devices; });
  };

  /** Superadministrador: listas que agregaron tus usuarios. */
  acct.userLists = null;
  acct.loadUserLists = function () {
    if (!acct.isAdmin()) return Promise.resolve([]);
    acct.userListsLoading = true;
    return firebase.firestore().collection('userLists').orderBy('at', 'desc').limit(300).get().then(function (q) {
      acct.userLists = q.docs.map(function (d) { return d.data(); }).filter(function (d) { return (d.lists || []).length; });
      acct.userListsErr = '';
    }).catch(function (e) {
      acct.userLists = [];
      acct.userListsErr = /permission/i.test(e.code || e.message) ? 'Firebase no dejó leerlas: publica las reglas nuevas (incluyen userLists).' : (e.message || e.code);
    }).then(function () { acct.userListsLoading = false; MV.emit('acct'); return acct.userLists; });
  };

  function apply(cfg) {
    acct.config = cfg;
    mergeParts();
    applying = true;
    try {
      var keyChanged = (cfg.tmdbKey || '') !== (P.tmdbKey || '');
      if (keyChanged) { P.tmdbKey = cfg.tmdbKey || ''; MV.save('prefs', P); }
      if ((cfg.ytKey || '') !== (P.ytKey || '')) { P.ytKey = cfg.ytKey || ''; MV.save('prefs', P); }
      if ((cfg.sgdbKey || '') !== (P.sgdbKey || '')) { P.sgdbKey = cfg.sgdbKey || ''; MV.save('prefs', P); }
      if ((cfg.saKey || '') !== (P.saKey || '') || (cfg.saCountry || '') !== (P.saCountry || '')) { P.saKey = cfg.saKey || ''; P.saCountry = cfg.saCountry || ''; MV.save('prefs', P); }
      if ((cfg.subKey || '') !== (P.subKey || '')) { P.subKey = cfg.subKey || ''; MV.save('prefs', P); }
      if (JSON.stringify(cfg.streamKeys || {}) !== JSON.stringify(P.streamKeys || {})) { P.streamKeys = cfg.streamKeys || {}; MV.save('prefs', P); MV.streamReset && MV.streamReset(); }
      // Orden del menú elegido por el superadministrador
      // Categorías infantiles que eligió el administrador: les llegan a todos
      if (cfg.kidsGroups && cfg.kidsGroups.length && JSON.stringify(cfg.kidsGroups) !== JSON.stringify(P.kidsGroups || [])) { P.kidsGroups = cfg.kidsGroups; MV.save('prefs', P); MV._catVer = (MV._catVer || 0) + 1; }
      var navSig = JSON.stringify([cfg.navOrder || [], cfg.navHidden || []]);
      if (navSig !== JSON.stringify([P.navOrder || [], P.navHidden || []])) { P.navOrder = cfg.navOrder || []; P.navHidden = cfg.navHidden || []; MV.save('prefs', P); if (MV.rerender) setTimeout(MV.rerender, 0); }
      var admin = acct.isAdmin();
      // Listas que se borraron en algún equipo: no vuelven a aparecer
      if (MV.mergeTombs) MV.mergeTombs(cfg.listsDel);
      var tombs = MV.listTombs ? MV.listTombs() : {};
      var alive = function (l) { return !tombs[l.id] || (l.added || 0) > tombs[l.id]; };
      // Se conservan siempre las listas propias del cliente (y los archivos de este equipo) junto a las tuyas
      // (al superadministrador también se le quedan las listas de usuarios que activó solo para él)
      var mine = S.lists.filter(function (l) { return (l.type === 'file' || (l.own && (!admin || l.fromUser))) && alive(l); });
      var remote = (cfg.lists || []).filter(alive).map(function (rl) {
        var ll = S.lists.find(function (l) { return l.id === rl.id; });
        return ll ? Object.assign({}, ll, rl) : rl;
      });
      // Superadministrador: las listas de este equipo que aún no están en la nube se conservan y se suben
      var missing = admin ? S.lists.filter(function (l) {
        return l.type !== 'file' && !l.own && alive(l) && !remote.some(function (r) { return r.id === l.id || (l.url && r.url === l.url) || (l.type === 'xtream' && r.type === 'xtream' && r.host === l.host && r.user === l.user); });
      }) : [];
      var next = remote.concat(missing, mine);
      var sig = function (arr) { return JSON.stringify(arr.map(function (l) { return [l.id, l.url, l.host, l.user, l.pass, l.enabled, l.epg]; })); };
      var listsChanged = sig(next) !== sig(S.lists);
      if (listsChanged) { S.lists = next; MV.save('lists', S.lists); }
      lastPushed = JSON.stringify(payload());
      acct.appliedVer = cfg.listsVer || 0;
      if (listsChanged) MV.syncCatalog();
    } finally { applying = false; }
    if (!acct.isAdmin()) setTimeout(function () { acct.pushOwn(); }, 3000);
    // (antes las listas de este equipo que no estaban en la nube se subían solas: ahora quedan como «sin publicar»)
    MV.emit('acct');
  }

  function listenConfig() {
    if (cfgUnsub) return;
    acct.status = 'pending';
    listenParts();
    cfgUnsub = doc().onSnapshot(function (snap) {
      if (!snap.exists) {
        acct.status = 'ok';
        // Primera vez del superadministrador: sube lo que ya tiene en este equipo
        if (acct.isAdmin()) acct.push({ allowed: [], open: false });
        else acct.config = { lists: [] };
        MV.emit('acct');
        return;
      }
      acct.status = 'ok'; acct.lastSync = Date.now(); acct.fromCache = !!(snap.metadata && snap.metadata.fromCache); CFGERR = 0;
      apply(snap.data());
    }, function (e) {
      cfgUnsub = null;
      var denied = /permission/i.test(e.code || e.message);
      acct.status = denied ? 'denied' : 'out';
      acct.error = e.message || e.code || '';
      MV.emit('acct');
      // Un corte de red al abrir dejaba al equipo sin listas hasta reiniciar la app: se vuelve a intentar solo
      if (!denied && MV.sync.user) { CFGERR++; setTimeout(function () { if (!cfgUnsub && MV.sync.user) listenConfig(); }, Math.min(60000, 5000 * CFGERR)); }
    });
  }

  var CFGERR = 0;
  /** Estado de las listas en este equipo frente a la nube (Ajustes › Cuenta) */
  acct.diag = function () {
    var c = acct.config || {}, cl = c.lists || [], tombs = MV.listTombs ? MV.listTombs() : {}, del = c.listsDel || {};
    var hidden = cl.filter(function (l) { return tombs[l.id] && (l.added || 0) <= tombs[l.id]; });
    return { status: acct.status, error: acct.error, cloud: cl.length, here: S.lists.filter(function (l) { return l.type !== 'file'; }).length, hidden: hidden.length,
      hiddenHere: hidden.filter(function (l) { return !del[l.id]; }).length, last: acct.lastSync || 0, cache: !!acct.fromCache, ver: c.listsVer || 0 };
  };
  /** Vuelve a traer las listas de la nube: quita lo que este equipo tenía marcado como borrado solo aquí y reabre la conexión */
  acct.resync = function () {
    var c = acct.config || {}, del = c.listsDel || {}, t = MV.listTombs ? MV.listTombs() : {}, ch = 0;
    (c.lists || []).forEach(function (l) { if (t[l.id] && !del[l.id]) { delete t[l.id]; ch++; } });
    if (ch) MV.save('listsDel', t);
    lastPushed = '';
    return acct.retry().then(function (ok) { if (ok && MV.syncCatalog) MV.syncCatalog(); return ok; });
  };

  /** Vuelve a revisar si el administrador ya dio acceso, sin cerrar la sesión. */
  acct.retry = function () {
    if (!MV.sync.user) return Promise.resolve(false);
    if (cfgUnsub) { cfgUnsub(); cfgUnsub = null; }
    acct.status = 'pending';
    // Reabre también la sincronización personal, que pudo fallar por falta de permiso
    if (MV.sync.relisten) MV.sync.relisten();
    listenConfig();
    return new Promise(function (res) {
      var t = setInterval(function () { if (acct.status !== 'pending') { clearInterval(t); res(acct.status === 'ok'); } }, 200);
      setTimeout(function () { clearInterval(t); res(acct.status === 'ok'); }, 8000);
    });
  };

  MV.on('auth', function (u) {
    if (u) listenConfig();
    else {
      if (cfgUnsub) { cfgUnsub(); cfgUnsub = null; }
      acct.status = 'out'; acct.config = null;
    }
    MV.emit('acct');
  });

  /** Arranca Firebase y espera a saber si hay sesión guardada en este equipo. */
  acct.start = function () {
    return MV.sync.load().then(function () {
      return new Promise(function (res) {
        var done = false;
        var off = firebase.auth().onAuthStateChanged(function (u) {
          if (done) return; done = true; off();
          if (u) return res(u);
          // TV (Samsung/LG): si el equipo no guardó la sesión de Firebase (o la app se reinició justo al entrar),
          // se recupera con el permiso de Google que dejó el inicio con código, sin pedir un código nuevo
          restoreTv().then(function (u2) { if (!u2) acct.status = 'out'; res(u2 || null); });
        });
      });
    }).catch(function (e) { acct.status = 'out'; acct.error = e.message; return null; });
  };

  /** Espera los datos del usuario (perfiles, favoritos) después de entrar. */
  acct.waitUserData = function () {
    return new Promise(function (res) {
      var t = setTimeout(res, 5000);
      MV.on('userdoc', function () { clearTimeout(t); res(); });
    });
  };

  // ---------- Sesión del TV guardada en el propio equipo (inicio con código) ----------
  var RK = 'mv:gRefresh';
  function tvTrace(m) { try { localStorage.setItem('mv:loginTrace', JSON.stringify({ m: String(m).slice(0, 300), t: Date.now() })); } catch (e) {} }
  acct.loginTrace = function () { try { var x = JSON.parse(localStorage.getItem('mv:loginTrace') || 'null'); return x && Date.now() - x.t < 3 * 3600e3 ? x.m : ''; } catch (e) { return ''; } };
  function keepRefresh(t) { if (t && t.refresh_token) try { localStorage.setItem(RK, t.refresh_token); } catch (e) {} }
  function restoreTv() {
    var rt = ''; try { rt = localStorage.getItem(RK) || ''; } catch (e) {}
    if (!rt || !C.tvClientId) return Promise.resolve(null);
    return post('https://oauth2.googleapis.com/token', { client_id: C.tvClientId, client_secret: C.tvClientSecret, refresh_token: rt, grant_type: 'refresh_token' }).then(function (t) {
      if (!t.id_token) {
        if (t.error === 'invalid_grant') try { localStorage.removeItem(RK); } catch (e) {}
        tvTrace('No se pudo recuperar la sesión guardada: ' + (t.error_description || t.error || 'sin respuesta'));
        return null;
      }
      return withToken(t.id_token, t.access_token).then(function (r) { tvTrace('Sesión recuperada en este equipo'); return (r && r.user) || firebase.auth().currentUser; });
    }).catch(function (e) { tvTrace('Sesión guardada: ' + ((e && (e.message || e.code)) || 'error')); return null; });
  }
  function withToken(idToken, accessToken) {
    var cred = firebase.auth.GoogleAuthProvider.credential(idToken || null, accessToken || null);
    return firebase.auth().signInWithCredential(cred);
  }

  /** Selector de cuentas de Google del equipo (celular, tablet y Google TV). */
  acct.signInGoogle = function () {
    return MV.sync.load().then(function () {
      if (!MV.native) return firebase.auth().signInWithPopup(new firebase.auth.GoogleAuthProvider());
      return MV.call('googleSignIn', [C.webClientId]).then(function (d) { return withToken(d.idToken); });
    });
  };

  function post(url, form) {
    var body = Object.keys(form).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(form[k]); }).join('&');
    if (MV.native) return MV.call('httpPost', [url, body, 'application/x-www-form-urlencoded']).then(function (d) { return JSON.parse(d.text || '{}'); });
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body }).then(function (r) { return r.json(); });
  }

  /** Inicio con código (para TV): se aprueba desde el celular en google.com/device. */
  var polling = null, pollGen = 0;
  acct.startCode = function (onCode) {
    acct.stopCode();
    var gen = pollGen, netFail = 0;
    return post('https://oauth2.googleapis.com/device/code', { client_id: C.tvClientId, scope: 'openid email profile' }).then(function (d) {
      if (!d.device_code) throw new Error(d.error_description || d.error || 'Google no entregó el código');
      onCode({ code: d.user_code, url: d.verification_url || 'https://www.google.com/device', expires: Date.now() + (d.expires_in || 1800) * 1000 });
      var wait = Math.max(5, d.interval || 5) * 1000;
      return new Promise(function (res, rej) {
        function tick(ms) {
          if (gen !== pollGen) return;   // se canceló o se pidió otro código: este se detiene del todo
          polling = setTimeout(function () {
            if (gen !== pollGen) return;
            post('https://oauth2.googleapis.com/token', {
              client_id: C.tvClientId, client_secret: C.tvClientSecret, device_code: d.device_code,
              grant_type: 'urn:ietf:params:oauth:grant-type:device_code'
            }).then(function (t) {
              if (gen !== pollGen) return;
              netFail = 0;
              if (t.id_token) {
                polling = null; keepRefresh(t); tvTrace('Google aprobó el código; entrando…');
                return withToken(t.id_token, t.access_token).then(function (r) { tvTrace('Entró con el código'); res(r); }, function (e) { tvTrace('Firebase no aceptó la entrada: ' + (e.code || e.message)); rej(e); });
              }
              if (t.error === 'authorization_pending') return tick();
              if (t.error === 'slow_down') { wait += 5000; return tick(); }
              polling = null;
              // Google ya entregó la entrada pero la respuesta se perdió en el camino (pasa en algunos TV):
              // si la sesión quedó abierta, listo; si no, se pide un código nuevo
              if (t.error === 'invalid_grant' || /already exchanged/i.test(t.error_description || '')) {
                var u = window.firebase && firebase.auth && firebase.auth().currentUser;
                if (u) return res(u);
                tvTrace('La respuesta de Google se perdió al aprobar (código ya usado)');
                var ex = new Error('Se cortó la conexión justo cuando aprobaste. Aprueba este código nuevo.'); ex.code = 'exchanged'; return rej(ex);
              }
              rej(new Error(t.error === 'access_denied' ? 'Se canceló el inicio de sesión' : t.error === 'expired_token' ? 'El código venció, pide uno nuevo' : (t.error_description || t.error || 'No se pudo iniciar sesión')));
            }).catch(function () { if (gen !== pollGen) return; netFail++; tick(Math.min(wait, 2000 * netFail)); });
          }, ms || wait);
        }
        tick();
      });
    });
  };
  acct.stopCode = function () { pollGen++; if (polling) { clearTimeout(polling); polling = null; } };

  acct.signOut = function () {
    acct.stopCode();
    // Al salir, el equipo queda limpio para la siguiente cuenta (lo tuyo sigue guardado en la nube)
    try { localStorage.removeItem(RK); } catch (e) {}
    return MV.sync.push().catch(function () {}).then(function () { return MV.sync.signOut(); }).then(function () {
      MV.resetUserData(); MV.save('lastUid', null);
    });
  };

  // ---------- Usuarios permitidos (solo superadministrador) ----------
  acct.allow = function (email) {
    email = lower(email);
    var list = ((acct.config && acct.config.allowed) || []).filter(function (e) { return e !== email; });
    list.push(email);
    if (acct.config) acct.config.allowed = list;
    return acct.push({ allowed: list });
  };
  acct.revoke = function (email) {
    var list = ((acct.config && acct.config.allowed) || []).filter(function (e) { return e !== lower(email); });
    if (acct.config) acct.config.allowed = list;
    return acct.push({ allowed: list });
  };
  /** Acceso abierto: se guarda solo ese campo (sin reescribir todo) y se confirma con la nube. */
  acct.setOpen = function (open) {
    open = !!open;
    if (!acct.isAdmin()) { MV.toast('Solo el superadministrador puede cambiar esto'); return Promise.resolve(); }
    if (acct.config) acct.config.open = open;
    MV.emit('acct');
    return doc().set({ open: open, updatedAt: Date.now(), by: MV.sync.user.email }, { merge: true }).then(function () {
      return doc().get({ source: 'server' }).catch(function () { return null; });
    }).then(function (snap) {
      var real = snap && snap.exists ? !!snap.data().open : open;
      if (acct.config) acct.config.open = real;
      MV.toast(real === open ? (open ? 'Listo: cualquier cuenta de Google puede entrar' : 'Listo: solo entran los correos de la lista') : 'La nube no guardó el cambio, inténtalo otra vez', 4000);
      MV.emit('acct');
    }).catch(function (e) {
      if (acct.config) acct.config.open = !open;
      MV.toast('No se pudo guardar: ' + (/permission/i.test(e.code || e.message) ? 'revisa en Firebase que las reglas tengan tu correo de superadministrador' : (e.message || e.code)), 6000);
      MV.emit('acct');
    });
  };
})();
