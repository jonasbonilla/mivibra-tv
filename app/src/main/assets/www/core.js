/* MiVibra TV — núcleo: puente nativo, almacenamiento, navegación con control remoto, modales. */
(function () {
  'use strict';
  var MV = window.MV = window.MV || {};
  var D = window.MVD;

  // ---------- Utilidades ----------
  // Sin emojis en la interfaz (los de las listas como "⭐Acción" también); solo el tema de celebración los usa
  var EMOJI = /[\uD83C-\uDBFF][\uDC00-\uDFFF]|[\u2600-\u2604\u2606-\u2612\u2614-\u262F\u2631-\u2712\u2714\u2716-\u27BF\u2B50\u2B55\uFE0F\u200D\u20E3]/g;
  MV.noEmoji = function (s) { return String(s == null ? '' : s).replace(EMOJI, '').replace(/\s{2,}/g, ' ').trim(); };
  MV.esc = function (s) {
    return MV.noEmoji(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  // Se llama miles de veces con los mismos textos: se recuerda el resultado (en TV box lentos era lo que más tardaba)
  var NORM = new Map();
  MV.norm = function (s) {
    s = String(s || '');
    var r = NORM.get(s); if (r !== undefined) return r;
    r = s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/\b(hd|fhd|uhd|4k|sd|hevc|h265|1080p?|720p?|backup|alt)\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
    if (NORM.size > 150000) NORM.clear();
    NORM.set(s, r);
    return r;
  };
  MV.hash = function (s) { var h = 0; s = String(s); for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
  MV.hue = function (s) { return D.HUES[parseInt(MV.hash(s), 36) % D.HUES.length]; };
  MV.mono = function (name) {
    var w = String(name || '?').replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/).filter(Boolean);
    if (!w.length) return '?';
    if (w.length === 1) return w[0].slice(0, 3).toUpperCase();
    return (w[0][0] + w[1][0] + (w[2] ? w[2][0] : '')).toUpperCase();
  };
  MV.fmtTime = function (ms) { var d = new Date(ms); return d.toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' }); };
  MV.fmtDur = function (ms) { var m = Math.round(ms / 60000); return m >= 60 ? Math.floor(m / 60) + ' h ' + (m % 60) + ' min' : m + ' min'; };
  MV.ago = function (ts) {
    var m = Math.round((Date.now() - ts) / 60000);
    if (m < 1) return 'ahora'; if (m < 60) return 'hace ' + m + ' min';
    var h = Math.round(m / 60); if (h < 24) return 'hace ' + h + ' h';
    return 'hace ' + Math.round(h / 24) + ' d';
  };
  MV.debounce = function (fn, ms) { var t; return function () { var a = arguments; clearTimeout(t); t = setTimeout(function () { fn.apply(null, a); }, ms); }; };
  MV.sha256 = function (txt) {
    if (!window.crypto || !crypto.subtle) return Promise.resolve(MV.hash('mv:' + txt));
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode('mivibra:' + txt)).then(function (b) {
      return Array.prototype.map.call(new Uint8Array(b), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    });
  };

  // ---------- Almacenamiento ----------
  // Las tiendas (miles de libros, canciones y juegos) ya no van en localStorage: lo llenaban (máx. ~5 MB) y entonces
  // NADA más se guardaba (ni la cola para retomar publicaciones, ni ocultar la barra de cargas, ni ajustes).
  // Van en memoria + IndexedDB; lo demás sigue igual.
  var BIG = { librosExtra: 1, tiendaExtra: 1, musicaExtra: 1, cursosExtra: 1, tiendaCat: 1 }, MEM = {}, BIGT = {};
  function bigPut(k) { clearTimeout(BIGT[k]); BIGT[k] = setTimeout(function () { if (MV.idbSet) MV.idbSet('ls:' + k, MEM[k]); }, 800); }
  MV.load = function (k, def) {
    if (BIG[k]) {
      if (k in MEM) return MEM[k] == null ? def : MEM[k];
      try { var o = localStorage.getItem('mv:' + k); if (o != null) { MEM[k] = JSON.parse(o); localStorage.removeItem('mv:' + k); bigPut(k); return MEM[k]; } } catch (e) {}
      return def;
    }
    try { var v = localStorage.getItem('mv:' + k); return v == null ? def : JSON.parse(v); } catch (e) { return def; }
  };
  // Al abrir: lo que estaba en localStorage se pasa a IndexedDB (libera espacio); si no, se trae de IndexedDB
  setTimeout(function () {
    Object.keys(BIG).forEach(function (k) {
      MV.load(k, null);
      if (!(k in MEM) && MV.idbGet) MV.idbGet('ls:' + k).then(function (v) { if (v != null && !(k in MEM)) { MEM[k] = v; if (MV.emit) MV.emit('bigLoaded', k); } }).catch(function () {});
    });
  }, 0);
  // Samsung / LG: si los estilos no llegaron (internet lento o cortado al bajar la versión nueva), se cargan los que trae el TV
  (function cssGuard() {
    var tries = 0;
    function ok() { var p = document.createElement('div'); p.className = 'hidden'; document.body.appendChild(p); var r = getComputedStyle(p).display === 'none'; p.remove(); return r; }
    function check() {
      if (!document.body) return setTimeout(check, 500);
      if (ok()) return;
      tries++;
      ['app.css', 'console.css', 'intro.css', 'reader.css', 'libros.css'].forEach(function (f) {
        var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = (tries > 1 && window.MVTV_REMOTE ? 'https://simank19.github.io/mivibra-tv/tv/' : '') + f + '?r=' + Date.now(); document.head.appendChild(l);
      });
      if (tries < 3) setTimeout(check, 4000);
    }
    setTimeout(check, 2500);
  })();
  MV.save = function (k, v) {
    if (BIG[k]) { MEM[k] = v; try { localStorage.removeItem('mv:' + k); } catch (e) {} bigPut(k); return; }
    var j = JSON.stringify(v);
    try { localStorage.setItem('mv:' + k, j); }
    catch (e) {
      // Lleno: se pasan a IndexedDB las tiendas que hubiera y se intenta otra vez
      Object.keys(BIG).forEach(function (b) { MV.load(b, null); });
      try { localStorage.setItem('mv:' + k, j); } catch (e2) { console.warn('save', k, e2); }
    }
  };

  // IndexedDB para catálogos grandes (miles de canales)
  var dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise(function (res, rej) {
      var r = indexedDB.open('mivibra', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('kv'); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
    return dbp;
  }
  /** Lo que trae un comprimido (.zip/.rar/.7z) queda anotado en el equipo: si la app se cierra,
      al retomar no se vuelve a abrir el que ya se abrió */
  MV.packEntries = function (kind, url, open) {
    var k = 'pk:' + kind + ':' + url;
    return MV.idbGet(k).catch(function () { return null; }).then(function (c) {
      if (c && c.entries) return { entries: c.entries, cached: true };
      return open().then(function (d) {
        var en = (d && d.entries || []).map(function (e) { return { name: e.name }; });
        return MV.idbSet(k, { entries: en, at: Date.now() }).catch(function () {}).then(function () { return { entries: en }; });
      });
    });
  };
  MV.idbGet = function (k) {
    return db().then(function (d) { return new Promise(function (res) { var r = d.transaction('kv').objectStore('kv').get(k); r.onsuccess = function () { res(r.result); }; r.onerror = function () { res(undefined); }; }); }).catch(function () { return undefined; });
  };
  MV.idbSet = function (k, v) {
    return db().then(function (d) { return new Promise(function (res) { var t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = res; t.onerror = res; }); }).catch(function () {});
  };
  MV.idbKeys = function () {
    return db().then(function (d) { return new Promise(function (res) { try { var r = d.transaction('kv').objectStore('kv').getAllKeys(); r.onsuccess = function () { res(r.result || []); }; r.onerror = function () { res([]); }; } catch (e) { res([]); } }); }).catch(function () { return []; });
  };
  MV.idbDel = function (k) {
    return db().then(function (d) { return new Promise(function (res) { var t = d.transaction('kv', 'readwrite'); t.objectStore('kv').delete(k); t.oncomplete = res; t.onerror = res; }); }).catch(function () {});
  };

  // ---------- Puente nativo (window.Android) ----------
  var A = window.Android;
  MV.native = !!A;
  var seq = 0, waiting = {}, progressCb = {};
  MV._cb = function (id, res) {
    var w = waiting[id]; if (!w) { if (id === 'open-intent' && res.ok) MV.onOpenFile && MV.onOpenFile(res.data); return; }
    delete waiting[id]; delete progressCb[id];
    if (res.ok) w.res(res.data); else w.rej(new Error(typeof res.data === 'string' ? res.data : (res.data && res.data.status ? 'HTTP ' + res.data.status : 'Error')));
  };
  MV._progress = function (id, pct) { var f = progressCb[id]; if (f) f(pct); };
  function call(method, args, onProgress) {
    return new Promise(function (res, rej) {
      var id = 'c' + (++seq);
      waiting[id] = { res: res, rej: rej };
      if (onProgress) progressCb[id] = onProgress;
      try { A[method].apply(A, [id].concat(args)); } catch (e) { delete waiting[id]; rej(e); }
    });
  }
  MV.call = call;
  /** Mantiene viva la app mientras termina un trabajo (descargas, carga de listas), aunque salgas de ella:
      Android muestra una notificación. Solo si tarda más de 1,5 s (o si la app ya está en segundo plano). */
  var HOLDN = 0;
  MV.hold = function (key, title, p) {
    var H = window.Android; if (!H || !H.bgHold || !p || !p.then) return p;
    var k = String(key) + ':' + (++HOLDN), on = false;
    var go = function () { if (on || !t) return; on = true; try { H.bgHold(k, title); } catch (e) {} };
    var t = setTimeout(go, document.hidden ? 0 : 1500);
    var off = function () { clearTimeout(t); t = 0; if (on) try { H.bgRelease(k); } catch (e) {} };
    document.addEventListener('visibilitychange', function vc() { if (!t) return document.removeEventListener('visibilitychange', vc); if (document.hidden) go(); });
    p.then(off, off);
    return p;
  };
  // Descargas de libros y canciones: siguen aunque salgas de la app
  var HOLD_CALLS = { openBook: 'Descargando libro', bookPack: 'Descargando colección', audioFetch: 'Descargando canción', storeGet: 'Descargando juego' };
  MV.call = function (method, args, onProgress) { var p = call(method, args, onProgress); return HOLD_CALLS[method] ? MV.hold(method, HOLD_CALLS[method], p) : p; };

  // Navegador de escritorio (para probar la interfaz): fetch directo
  function webFetch(url, headers) {
    return fetch(url, { headers: headers || {} }).then(function (r) {
      return r.text().then(function (t) { if (!r.ok) throw new Error('HTTP ' + r.status); return t; });
    });
  }

  /** Texto corto (APIs JSON). */
  MV.getText = function (url, headers, small) {
    if (!A) return webFetch(url, headers);
    return call('httpGet', [url, JSON.stringify(headers || {}), small ? 'small' : 'text']).then(function (d) { return d.text; });
  };
  /** Pedido chico (enlaces de addons, fichas): va por la vía rápida, sin esperar a que bajen las listas grandes. */
  MV.getSmallJSON = function (url, headers) { return MV.getText(url, headers, true).then(function (t) { return JSON.parse(t); }); };
  /** Logo de canal sin su fondo (blanco, negro o de un color): la app lo limpia y lo guarda (solo en la app instalada). */
  MV.logoUrl = function (u) {
    if (!A || !/^https?:\/\//i.test(u || '') || /appassets\.androidplatform\.net/.test(u)) return u;
    try { return 'https://appassets.androidplatform.net/logo/' + btoa(unescape(encodeURIComponent(u))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') + '.png'; } catch (e) { return u; }
  };
  /** Archivos grandes (listas M3U, JSON de Xtream): se guardan en disco y se leen con fetch. */
  MV.getBig = function (url, headers) {
    if (!A) return webFetch(url, headers);
    return MV.heavy(function () {
      return call('httpGet', [url, JSON.stringify(headers || {}), 'file']).then(function (d) { return MV.readPath(d.path); });
    });
  };
  /** Lee un archivo que dejó el puente y, si es un blob (TV Samsung/LG), lo libera de la memoria. */
  MV.readPath = function (path, json) {
    return fetch(path).then(function (r) { return json ? r.json() : r.text(); }).then(function (v) {
      if (/^blob:/.test(path || '')) { try { URL.revokeObjectURL(path); } catch (e) {} }
      return v;
    }, function (e) { if (/^blob:/.test(path || '')) { try { URL.revokeObjectURL(path); } catch (x) {} } throw e; });
  };
  /** Descargas pesadas (listas grandes, guías): en TV Samsung/LG van de una en una, porque el navegador
      del TV tiene poca memoria y varias listas grandes a la vez lo cerraban (LG) o lo dejaban sin cargar (Samsung). */
  var HV = { n: 0, q: [] };
  MV.heavy = function (job) {
    var max = MV.device && MV.device.webtv ? 1 : 64;
    return new Promise(function (res, rej) {
      function run() {
        HV.n++;
        var p; try { p = Promise.resolve(job()); } catch (e) { p = Promise.reject(e); }
        p.then(res, rej).then(function () { HV.n--; var nx = HV.q.shift(); if (nx) setTimeout(nx, MV.device && MV.device.webtv ? 150 : 0); });
      }
      if (HV.n < max) run(); else HV.q.push(run);
    });
  };
  MV.getJSON = function (url, headers, big) {
    return (big ? MV.getBig : MV.getText)(url, headers).then(function (t) { return JSON.parse(t); });
  };
  // ---------- Traducción al español (sinopsis que llegan en inglés) ----------
  var TRC = null;
  function trCache() { if (!TRC) { try { TRC = JSON.parse(localStorage.getItem('mv:trEs') || '{}'); } catch (e) { TRC = {}; } } return TRC; }
  var trSave = null;
  /** ¿Parece inglés? (para no traducir lo que ya está en español). short: títulos de capítulos. */
  MV.looksEnglish = function (t, short) {
    t = String(t || ''); if (t.length < (short ? 6 : 25)) return false;
    var en = (t.match(/\b(the|and|of|to|in|is|are|with|his|her|their|from|for|on|as|who|when|after|but|they|this|that|a)\b/gi) || []).length;
    var es = (t.match(/\b(el|la|los|las|de|del|que|y|en|con|su|sus|por|para|una?|se|es|al|lo)\b/gi) || []).length;
    return short ? en >= 1 && es === 0 : en >= 3 && en > es * 1.5;
  };
  MV.trEs = function (text) {
    text = String(text || '').slice(0, 4500);
    var k = text.length + ':' + text.slice(0, 60), c = trCache();
    if (c[k]) return Promise.resolve(c[k]);
    return MV.getJSON('https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=es&dt=t&q=' + encodeURIComponent(text)).then(function (r) {
      var out = ((r && r[0]) || []).map(function (x) { return x && x[0] || ''; }).join('').trim();
      if (!out) return '';
      c[k] = out;
      var keys = Object.keys(c); if (keys.length > 3000) keys.slice(0, keys.length - 3000).forEach(function (x) { delete c[x]; });
      clearTimeout(trSave); trSave = setTimeout(function () { try { localStorage.setItem('mv:trEs', JSON.stringify(c)); } catch (e) {} }, 1500);
      return out;
    }).catch(function () { return ''; });
  };
  MV.device = (function () { try { return A ? JSON.parse(A.deviceInfo()) : { tv: false, touch: true, model: 'Navegador', version: 'web' }; } catch (e) { return { tv: false }; } })();
  MV.A = A;
  // En TV la interfaz se compacta (html.tv)
  try { if (MV.device.tv) document.documentElement.classList.add('tv'); } catch (e) {}
  // ---------- Rendimiento automático según el equipo ----------
  // Nivel 'low' (liviano: sin fondos, sombras ni transiciones), 'mid' (sin vidrio ni fondo animado) o 'high'.
  // Se calcula con RAM, núcleos, frecuencia y resolución; luego una medición de cuadros por segundo lo baja si el equipo se arrastra.
  // El usuario puede fijarlo en Ajustes › Apariencia › Rendimiento (auto / max = máximo rendimiento / quality = calidad).
  MV.perfScore = function (d) {
    d = d || MV.device || {};
    var ram = +d.ramMb || (navigator.deviceMemory ? navigator.deviceMemory * 1024 : 0);
    var cores = +d.cores || navigator.hardwareConcurrency || 0;
    var mhz = +d.maxMhz || 0, px = (+d.screenW || 0) * (+d.screenH || 0);
    if (d.lowRam || (ram && ram < 3000)) return 'low';
    if (cores && cores <= 2) return 'low';
    if (mhz && mhz < 1500) return 'low';
    if (!d.tv) return (ram && ram < 2500) ? 'mid' : 'high';
    if (d.webtv) return 'low';                          // Samsung/LG: el navegador del TV es modesto
    // Android TV / TV box: modo liviano por defecto (se cerraba por memoria y los botones respondían tarde)
    if (!d.desktop) return 'low';
    if ((ram && ram < 4600) || (cores && cores <= 4) || (mhz && mhz < 1900)) return 'mid';
    if (px && px > 3840 * 2160 * 0.9 && ram < 6000) return 'mid'; // 4K nativo con poca memoria
    return 'high';
  };
  (function () {
    var mode = MV.load('perfMode', 'auto');            // se guarda aparte de las preferencias: es de este equipo, no se sincroniza
    var auto = MV.perfScore(MV.device), measured = MV.load('perfMeasured', null);
    var rank = { low: 0, mid: 1, high: 2 };
    if (measured && rank[measured] < rank[auto]) auto = measured;
    MV.perfAuto = auto; MV.perfMode = mode;
    // App de TV: siempre en modo liviano (más fluida y menos memoria), salvo que en Ajustes elijas «calidad»
    if (MV.device && MV.device.flavor === 'tv') auto = 'low';
    MV.perf = mode === 'max' ? 'low' : mode === 'quality' ? 'high' : auto;
    MV.lite = MV.perf === 'low';
    try {
      var h = document.documentElement;
      h.classList.toggle('lite', MV.lite);
      h.classList.toggle('perf-mid', MV.perf === 'mid');
      h.dataset.perf = MV.perf;
    } catch (e) {}
  })();
  /** Cambia el modo de rendimiento (auto / max / quality). Necesita recargar la interfaz para aplicarse completo. */
  MV.setPerfMode = function (m) { MV.save('perfMode', m); if (m === 'auto') MV.save('perfMeasured', null); };
  // Medición real: en los primeros segundos (y al moverse por la app) se cuentan cuadros por segundo.
  // Si el equipo no llega a ~24 fps en modo automático, baja un nivel y lo recuerda para la próxima vez.
  // Registro de congelamientos: si la app deja de responder más de 1,5 s se anota qué pantalla era y qué se tocó
  // antes (Utilidades › Trabas registradas). Sirve para encontrar la causa exacta en cada equipo.
  (function () {
    var last = Date.now();
    setInterval(function () {
      var now = Date.now(), gap = now - last - 500; last = now;
      if (gap < 1500 || document.hidden) return;
      try {
        var l = JSON.parse(localStorage.getItem('mv:freezes') || '[]');
        l.unshift({ at: now, ms: gap, v: MV.viewName ? MV.viewName() : '', a: MV._lastAct || '', play: !!MV.playing });
        localStorage.setItem('mv:freezes', JSON.stringify(l.slice(0, 40)));
      } catch (e) {}
    }, 500);
  })();
  MV.perfProbe = function () {
    if (MV.perfMode !== 'auto' || MV.perf === 'low' || !window.requestAnimationFrame) return;
    var frames = 0, slow = 0, start = 0, last = 0;
    function tick(t) {
      if (!start) { start = last = t; }
      var dt = t - last; last = t; frames++;
      if (dt > 70) slow++;                              // cuadros de más de 70 ms = tirones visibles
      if (t - start < 4000) return requestAnimationFrame(tick);
      var fps = frames * 1000 / (t - start);
      MV.perfFps = Math.round(fps);
      if (document.hidden) return;
      if (fps < 24 || slow > 12) {
        var next = MV.perf === 'high' ? 'mid' : 'low';
        MV.save('perfMeasured', next);
        MV.perf = next; MV.lite = next === 'low';
        var h = document.documentElement;
        h.classList.toggle('lite', MV.lite); h.classList.toggle('perf-mid', next === 'mid'); h.dataset.perf = next;
        try { if (MV.toast) MV.toast('Ajustamos la app para que vaya más rápida en este equipo'); } catch (e) {}
      }
    }
    requestAnimationFrame(tick);
  };

  // Celular: mientras se escribe se esconde la barra inferior (quedaba encima del teclado y tapaba los resultados)
  document.addEventListener('focusin', function (e) { var t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') && t.getAttribute('inputmode') !== 'none') document.documentElement.classList.add('typing'); });
  document.addEventListener('focusout', function () { setTimeout(function () { var a = document.activeElement; if (!a || (a.tagName !== 'INPUT' && a.tagName !== 'TEXTAREA')) document.documentElement.classList.remove('typing'); }, 80); });
  // ---------- Avisos ----------
  MV.toast = function (msg, ms) {
    // Con la versión de TV al frente, el aviso sale allá (esta pantalla está escondida)
    try { var W = window.Android; if (W && W.natToast && W.nativeMode && W.nativeMode() && !W.webLite()) W.natToast(String(msg)); } catch (e) {}
    var box = document.getElementById('toast'), el = document.createElement('div');
    el.textContent = msg; box.appendChild(el);
    setTimeout(function () { el.style.transition = 'opacity .4s'; el.style.opacity = '0'; setTimeout(function () { el.remove(); }, 450); }, ms || 2600);
  };

  // ---------- Modales ----------
  var modalStack = [];
  MV.modal = function (html, opts) {
    opts = opts || {};
    var m = document.getElementById('modal');
    modalStack.push({ html: html, opts: opts, focus: document.activeElement });
    m.innerHTML = '<div class="dialog glass" role="dialog" aria-modal="true">' + (MV.imgHtml ? MV.imgHtml(html) : html) + '</div>';
    m.classList.add('on');
    if (opts.onOpen) opts.onOpen(m.firstChild);
    MV.focusFirst(m);
    return m.firstChild;
  };
  MV.closeModal = function (silent) {
    var m = document.getElementById('modal');
    var top = modalStack.pop();
    if (!top) return false;
    if (top.opts.onClose && !silent) top.opts.onClose();
    if (modalStack.length) {
      var prev = modalStack[modalStack.length - 1];
      m.innerHTML = '<div class="dialog glass" role="dialog" aria-modal="true">' + prev.html + '</div>';
      if (prev.opts.onOpen) prev.opts.onOpen(m.firstChild);
      MV.focusFirst(m);
    } else {
      m.classList.remove('on'); m.innerHTML = '';
      if (top.focus && document.body.contains(top.focus)) top.focus.focus(); else MV.focusFirst();
    }
    return true;
  };
  MV.modalOpen = function () { return modalStack.length > 0; };
  /** La app se cerró sola la vez pasada: se muestra qué pasó (para mandar foto y arreglarlo). */
  MV.showCrash = function (txt) {
    setTimeout(function () {
      MV.modal('<h2>La app se cerró sola la vez pasada</h2><p>Si vuelve a pasar, toma una foto de esto y envíala para arreglarlo.</p><pre style="max-height:40vh;overflow:auto;white-space:pre-wrap;font-size:12px;line-height:1.35;background:rgba(0,0,0,.35);padding:10px;border-radius:10px">' + MV.esc(String(txt || '')) + '</pre><div class="btns"><button class="btn f" data-act="closeModal" data-autofocus>Entendido</button></div>');
    }, 2500);
  };
  MV.confirm = function (title, text, okLabel) {
    return new Promise(function (res) {
      MV._confirmRes = res;
      MV.modal('<h2>' + MV.esc(title) + '</h2><p>' + MV.esc(text || '') + '</p><div class="btns"><button class="btn f" data-act="confirmOk" data-autofocus>' + MV.esc(okLabel || 'Aceptar') + '</button><button class="btn ghost f" data-act="confirmNo">Cancelar</button></div>',
        { onClose: function () { if (MV._confirmRes) { MV._confirmRes(false); MV._confirmRes = null; } } });
    });
  };
  MV.prompt = function (title, label, value, type) {
    return new Promise(function (res) {
      MV._promptRes = res;
      MV.modal('<h2>' + MV.esc(title) + '</h2><label class="field">' + MV.esc(label || '') + '<input class="in f" id="promptIn" type="' + (type || 'text') + '" value="' + MV.esc(value || '') + '" data-autofocus></label><div class="btns"><button class="btn f" data-act="promptOk">Aceptar</button><button class="btn ghost f" data-act="confirmNo">Cancelar</button></div>',
        { onClose: function () { if (MV._promptRes) { MV._promptRes(null); MV._promptRes = null; } } });
    });
  };

  // ---------- Navegación espacial (control remoto, mando, teclado) ----------
  function visible(el) {
    if (!el.offsetParent && getComputedStyle(el).position !== 'fixed') return false;
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }
  MV.scope = function () { var m = document.getElementById('modal'); return m.classList.contains('on') ? m : document.getElementById('app'); };
  MV.focusFirst = function (root) {
    root = root || MV.scope();
    // Primero el contenido (no el menú lateral): así el menú se cierra al elegir una sección
    var el = root.querySelector('[data-autofocus].f') || root.querySelector('.view-in .f.on') || root.querySelector('.view-in .f') || root.querySelector('.main .f') || root.querySelector('.f');
    // En celular y tablet nunca se pone el cursor solo en una caja de texto: abría el teclado y escondía la barra de abajo
    var touch = !(MV.device && MV.device.tv) && (('ontouchstart' in window) || navigator.maxTouchPoints > 0);
    if (el && touch && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && !el.hasAttribute('data-autofocus')) {
      var all = root.querySelectorAll('.view-in .f, .main .f'); el = null;
      for (var i = 0; i < all.length; i++) if (!/^(INPUT|TEXTAREA|SELECT)$/.test(all[i].tagName)) { el = all[i]; break; }
      if (!el) return;
    }
    if (el) { el.focus({ preventScroll: true }); reveal(el); }
  };
  var fastMove = false;
  function reveal(el) {
    // Al mantener presionada la flecha el desplazamiento es instantáneo (con animación se trababa)
    var b = fastMove || document.documentElement.classList.contains('no-anim') || document.documentElement.classList.contains('tv') ? 'instant' : 'smooth';
    try { el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: b }); } catch (e) { el.scrollIntoView(false); }
  }
  /** Contenedor que agrupa tarjetas (fila horizontal, cuadrícula, chips): se mide una vez en vez de medir cada tarjeta. */
  var GROUP = '.strip, .grid, .vgrid, .pgrid, .chips, .apps, .qbar, .side, .mini';
  function score(dir, c, cx, cy, r) {
    var x = r.left + r.width / 2, y = r.top + r.height / 2, dx = x - cx, dy = y - cy, primary, secondary, overlap;
    if (dir === 'left') { if (r.right > c.left + 2 && dx >= -2) return -1; primary = c.left - r.right; secondary = Math.abs(dy); overlap = r.bottom > c.top && r.top < c.bottom; }
    else if (dir === 'right') { if (r.left < c.right - 2 && dx <= 2) return -1; primary = r.left - c.right; secondary = Math.abs(dy); overlap = r.bottom > c.top && r.top < c.bottom; }
    else if (dir === 'up') { if (r.bottom > c.top + 2 && dy >= -2) return -1; primary = c.top - r.bottom; secondary = Math.abs(dx); overlap = r.right > c.left && r.left < c.right; }
    else { if (r.top < c.bottom - 2 && dy <= 2) return -1; primary = r.top - c.bottom; secondary = Math.abs(dx); overlap = r.right > c.left && r.left < c.right; }
    if (primary < -4) return -1;
    return Math.max(primary, 0) + secondary * (overlap ? 0.3 : 2.2);
  }
  var FC = null;
  try {
    new MutationObserver(function (ms) {
      if (!FC) return;
      for (var i = 0; i < ms.length; i++) if (ms[i].addedNodes.length || ms[i].removedNodes.length) { FC.dirty = true; return; }
    }).observe(document.documentElement, { childList: true, subtree: true });
  } catch (e) {}
  // Los destacados que no se ven (están uno encima de otro) no reciben el foco: antes al subir el foco caía en un
  // botón invisible de otro destacado y parecía perdido
  function usable(el, r) { return !el.disabled && r.width > 0 && r.height > 0 && !(el.closest && el.closest('.spot-s:not(.on)')); }
  MV.move = function (dir) {
    var root = MV.scope(), cur = document.activeElement;
    // El mini reproductor de música está fuera de la pantalla principal: también se alcanza con el control
    var mini = root.id === 'app' ? document.querySelector('#mini:not([hidden])') : null;
    // El video de YouTube en pequeño (o dentro del recuadro del Inicio) también: sus botones se alcanzan con el control
    var ytm = root.id === 'app' ? document.querySelector('#ytp.ytmini:not([hidden]):not(.ytaway)') : null;
    if (!cur || !(root.contains(cur) || (mini && mini.contains(cur)) || (ytm && ytm.contains(cur))) || !cur.classList || !cur.classList.contains('f')) {
      var first = Array.prototype.find.call(root.querySelectorAll('.f'), function (el) { return usable(el, el.getBoundingClientRect()); });
      if (first) { first.focus({ preventScroll: true }); reveal(first); }
      return;
    }
    var c = cur.getBoundingClientRect(), cx = c.left + c.width / 2, cy = c.top + c.height / 2;
    var vh = window.innerHeight, inSide = !!cur.closest('.side'), best = null, bestScore = Infinity;
    var myGroup = cur.closest(GROUP) || (ytm && ytm.contains(cur) ? ytm : null);
    function consider(el, clip) {
      if (el === cur) return;
      var r = el.getBoundingClientRect();
      if (!usable(el, r)) return;
      // En otras filas solo cuenta lo que se ve (no tarjetas escondidas por el desplazamiento de esa fila)
      if (clip && (r.right <= clip.left + 4 || r.left >= clip.right - 4)) return;
      var sc = score(dir, c, cx, cy, r);
      if (sc >= 0 && sc < bestScore) { bestScore = sc; best = el; }
    }
    // 0) Teclado en pantalla: se mueve entre sus teclas sin medir el resto de la página (antes cada tecla medía
    //    todos los resultados y el paso de una letra a otra se sentía lento)
    var kbd = cur.closest('.kbd2');
    if (kbd) {
      var keys = kbd.querySelectorAll('.f');
      for (var ki = 0; ki < keys.length; ki++) consider(keys[ki]);
      if (best) { best.focus({ preventScroll: true }); return; }
      if (dir === 'left' || dir === 'right') return;
    }
    // 1) ◀ ▶ dentro de la misma fila: solo se miran las tarjetas de esa fila
    if (myGroup && (dir === 'left' || dir === 'right')) {
      Array.prototype.forEach.call(myGroup.querySelectorAll('.f'), function (el) { consider(el); });
      if (best) { best.focus({ preventScroll: true }); reveal(best); return; }
    }
    // 2) El resto: se mide cada grupo una sola vez y solo se entra a los que están en esa dirección y cerca
    // Los grupos y los botones sueltos se calculan una vez por pantalla (antes, con miles de tarjetas, cada flecha
    // recorría todas para saber a qué fila pertenecían y bajar de una categoría a otra se sentía pesado)
    if (!FC || FC.root !== root || FC.dirty) {
      var gs = [], loose = [], seen = new Set();
      Array.prototype.forEach.call(root.querySelectorAll('.f'), function (el) {
        var g = el.closest(GROUP);
        if (!g || !root.contains(g)) { loose.push(el); return; }
        if (seen.has(g)) return; seen.add(g); gs.push(g);
      });
      FC = { root: root, groups: gs, loose: loose, dirty: false };
    }
    var groups = FC.groups.filter(function (g) { return g.isConnected; });
    FC.loose.forEach(function (el) { if (el.isConnected) consider2(el); });
    if (mini) groups.push(mini);
    if (ytm) groups.push(ytm);
    function consider2(el) {
      if (!inSide && dir !== 'left' && el.closest('.side')) return;
      var r = el.getBoundingClientRect();
      if (Math.abs(r.top + r.height / 2 - cy) > vh * 1.6) return;
      consider(el);
    }
    groups.forEach(function (g) {
      if (g === myGroup && (dir === 'left' || dir === 'right')) return;
      // Desde el contenido, el menú lateral solo se alcanza con ◀
      if (!inSide && dir !== 'left' && g.classList.contains('side')) return;
      var r = g.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      if (r.top - cy > vh * 1.6 || cy - r.bottom > vh * 1.6) return;
      if (dir === 'down' && r.bottom <= c.bottom - 2 && g !== myGroup) return;
      if (dir === 'up' && r.top >= c.top + 2 && g !== myGroup) return;
      if (dir === 'left' && r.left >= c.left && g !== myGroup) return;
      if (dir === 'right' && r.right <= c.right && g !== myGroup) return;
      if (bestScore < Infinity) {
        // Si el grupo entero está más lejos que lo mejor encontrado, no vale la pena medir sus tarjetas
        var gap = dir === 'down' ? r.top - c.bottom : dir === 'up' ? c.top - r.bottom : dir === 'left' ? c.left - r.right : r.left - c.right;
        if (gap > bestScore) return;
      }
      var clip = g === myGroup ? null : { left: Math.max(r.left, 0), right: Math.min(r.right, window.innerWidth) };
      Array.prototype.forEach.call(g.querySelectorAll('.f'), function (el) { consider(el, clip); });
    });
    if (best) { best.focus({ preventScroll: true }); reveal(best); }
    else if (dir === 'down' || dir === 'up') {
      var main = document.querySelector('.main');
      if (main && !MV.modalOpen()) main.scrollBy({ top: dir === 'down' ? 240 : -240, behavior: fastMove ? 'instant' : 'smooth' });
    }
  };

  document.addEventListener('keydown', function (e) {
    var k = e.key, t = e.target;
    var typing = t && ((t.tagName === 'INPUT' && t.type !== 'checkbox') || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');
    var dirs = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
    MV._lastKey = Date.now();
    // Reproductor de Twitch/Kick: la primera tecla solo vuelve a mostrar la barra (Atrás sigue cerrando)
    if (MV.streamKey && k !== 'Escape' && k !== 'GoBack' && k !== 'BrowserBack' && MV.streamKey()) { e.preventDefault(); return; }
    if (dirs[k]) {
      if (typing && (k === 'ArrowLeft' || k === 'ArrowRight') && t.value && t.selectionStart != null) {
        var atStart = t.selectionStart === 0, atEnd = t.selectionEnd === t.value.length;
        if ((k === 'ArrowLeft' && !atStart) || (k === 'ArrowRight' && !atEnd)) return;
      }
      e.preventDefault();
      // Tecla sostenida: un paso por cuadro como máximo; si la TV va atrasada se descartan las repeticiones
      // (antes se acumulaban y el foco "seguía andando" o se quedaba pegado)
      if (e.repeat) {
        var now = Date.now();
        if (MV._movePending || now - (MV._lastMove || 0) < 85) return;
        MV._lastMove = now;
      }
      fastMove = !!e.repeat; MV.move(dirs[k]); fastMove = false;
      MV._movePending = true;
      requestAnimationFrame(function () { requestAnimationFrame(function () { MV._movePending = false; }); });
      return;
    }
    if (k === 'Enter' && !typing && t && t.classList && t.classList.contains('f') && t.tagName !== 'BUTTON' && t.tagName !== 'A') {
      e.preventDefault(); t.click(); return;
    }
    if (k === 'Enter' && typing) MV._typedAt = Date.now();
    if (k === 'Enter' && typing && t.id === 'searchIn') { e.preventDefault(); t.blur(); MV.move('down'); return; }
    if (k === 'Escape' && !MV.native) { e.preventDefault(); MV.onBack(); }
  });

  // Marca el foco para que se vea también cuando la WebView no aplica :focus-visible
  document.addEventListener('focusin', function (e) {
    var p = document.querySelector('.kf'); if (p) p.classList.remove('kf');
    if (e.target.classList && e.target.classList.contains('f')) e.target.classList.add('kf');
  });
  document.addEventListener('pointerdown', function () { var p = document.querySelector('.kf'); if (p) p.classList.remove('kf'); }, true);
})();

/* ---------- Limpieza de espacio: una vez al día borra lo que ya no se usa (copias de listas quitadas, respaldos y
   datos viejos) y en Android los instaladores ya usados. Así la app no crece con el tiempo. ---------- */
(function () {
  var MV = window.MV; if (!MV) return;
  MV.cleanSpace = function (force) {
    var last = MV.load('cleanAt', 0);
    if (!force && Date.now() - last < 24 * 3600e3) return Promise.resolve(0);
    MV.save('cleanAt', Date.now());
    var S = MV.S || {}, ids = {}; (S.lists || []).forEach(function (l) { ids[l.id] = 1; });
    if (!(S.lists || []).length) return Promise.resolve(0);   // sin listas leídas todavía: no se toca nada
    var now = Date.now(), n = 0;
    return MV.idbKeys().then(function (keys) {
      var dels = [];
      keys.forEach(function (k) {
        k = String(k); var m;
        if ((m = k.match(/^(list|raw|stpg|stpage):([^:]+)/)) && !ids[m[2]]) dels.push(k);
        else if ((m = k.match(/^xtsec:([^:]+):/)) && !ids[m[1]]) dels.push(k);
        else if ((m = k.match(/^bk:[^:]+:(\d+)$/)) && now - +m[1] > 30 * 864e5) dels.push(k);
      });
      n = dels.length;
      return Promise.all(dels.map(function (k) { return MV.idbDel(k); }));
    }).then(function () {
      if (window.Android && window.Android.cleanFiles) try { n += +window.Android.cleanFiles() || 0; } catch (e) {}
      return n;
    });
  };
  setTimeout(function () { MV.cleanSpace(false); }, 90000);
})();
