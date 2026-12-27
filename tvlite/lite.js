/* MiVibra TV para LG (webOS) y Samsung (Tizen): app liviana hecha solo para el televisor.
   Películas, series, en vivo, novelas, anime, K-drama, infantil, documentales, música, radio, podcast, YouTube, Twitch, Kick y +18.
   Se sincroniza con tu cuenta: las listas que publicas, tus perfiles, Mi lista y Continuar viendo. Sin juegos ni navegador.
   Escrita en JavaScript clásico (ES5) para que funcione también en televisores de años anteriores. */
(function () {
  'use strict';
  var C = window.MV_CONFIG || {};
  var VERSION = window.MVL_VERSION || 'lite';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function norm(s) { return String(s || '').toLowerCase().replace(/[áàä]/g, 'a').replace(/[éèë]/g, 'e').replace(/[íìï]/g, 'i').replace(/[óòö]/g, 'o').replace(/[úùü]/g, 'u').replace(/ñ/g, 'n').replace(/[^a-z0-9]+/g, ' ').trim(); }
  function load(k, d) { try { var v = localStorage.getItem('mvl:' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem('mvl:' + k, JSON.stringify(v)); } catch (e) {} }
  function toast(t, ms) { var b = $('#toast'); b.textContent = t; b.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(function () { b.style.display = 'none'; }, ms || 2600); }
  function fmtN(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }

  // ---------- Red (XHR: funciona en motores viejos y sin restricciones de origen en apps instaladas) ----------
  function req(method, url, body, headers, timeout) {
    return new Promise(function (res, rej) {
      var x = new XMLHttpRequest();
      x.open(method, url, true); x.timeout = timeout || 30000;
      if (headers) for (var k in headers) if (headers.hasOwnProperty(k)) x.setRequestHeader(k, headers[k]);
      x.onload = function () { if (x.status >= 200 && x.status < 400) res(x.responseText); else { var e = new Error('El servidor respondió ' + x.status); e.status = x.status; e.body = x.responseText; rej(e); } };
      x.onerror = function () { rej(new Error('Sin conexión con el servidor')); };
      x.ontimeout = function () { rej(new Error('El servidor tardó demasiado')); };
      x.send(body || null);
    });
  }
  function getText(u, h, t) { return req('GET', u, null, h, t); }
  function getJSON(u, h, t) { return getText(u, h, t).then(function (s) { return JSON.parse(s); }); }
  function postForm(u, data) { var b = Object.keys(data).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(data[k]); }).join('&'); return req('POST', u, b, { 'Content-Type': 'application/x-www-form-urlencoded' }).then(function (s) { return JSON.parse(s); }); }

  // ---------- SHA-256 (para los PIN; igual que la app: "mivibra:" + PIN) ----------
  function sha256(ascii) {
    function rr(v, a) { return (v >>> a) | (v << (32 - a)); }
    var mp = Math.pow, mw = mp(2, 32), i, j, result = '', words = [], bl = ascii.length * 8, hash = [], k = [], pc = 0, ic = {};
    ascii = unescape(encodeURIComponent(ascii)); bl = ascii.length * 8;
    for (var c = 2; pc < 64; c++) { if (!ic[c]) { for (i = 0; i < 313; i += c) ic[i] = c; hash[pc] = (mp(c, .5) * mw) | 0; k[pc++] = (mp(c, 1 / 3) * mw) | 0; } }
    hash = hash.slice(0, 8); ascii += '\x80';
    while (ascii.length % 64 - 56) ascii += '\x00';
    for (i = 0; i < ascii.length; i++) { j = ascii.charCodeAt(i); words[i >> 2] |= j << ((3 - i) % 4) * 8; }
    words[words.length] = ((bl / mw) | 0); words[words.length] = bl;
    for (j = 0; j < words.length;) {
      var w = words.slice(j, j += 16), oh = hash; hash = hash.slice(0, 8);
      for (i = 0; i < 64; i++) {
        var w15 = w[i - 15], w2 = w[i - 2], a = hash[0], e = hash[4];
        var t1 = hash[7] + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) + ((e & hash[5]) ^ ((~e) & hash[6])) + k[i] + (w[i] = (i < 16) ? w[i] : (w[i - 16] + (rr(w15, 7) ^ rr(w15, 18) ^ (w15 >>> 3)) + w[i - 7] + (rr(w2, 17) ^ rr(w2, 19) ^ (w2 >>> 10))) | 0);
        var t2 = (rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash = [(t1 + t2) | 0].concat(hash); hash[4] = (hash[4] + t1) | 0;
      }
      for (i = 0; i < 8; i++) hash[i] = (hash[i] + oh[i]) | 0;
    }
    for (i = 0; i < 8; i++) for (j = 3; j + 1; j--) { var b = (hash[i] >> (j * 8)) & 255; result += ((b < 16) ? 0 : '') + b.toString(16); }
    return result;
  }
  function pinHash(p) { return sha256('mivibra:' + p); }

  // ---------- Almacén del catálogo (IndexedDB: abre al instante con lo de la última vez) ----------
  var idb = null;
  function db() {
    if (idb) return idb;
    idb = new Promise(function (res) {
      try { var r = indexedDB.open('mvlite', 1); r.onupgradeneeded = function () { r.result.createObjectStore('kv'); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { res(null); }; } catch (e) { res(null); }
    });
    return idb;
  }
  function idbGet(k) { return db().then(function (d) { return d ? new Promise(function (res) { var t = d.transaction('kv').objectStore('kv').get(k); t.onsuccess = function () { res(t.result); }; t.onerror = function () { res(null); }; }) : null; }); }
  function idbSet(k, v) { return db().then(function (d) { if (d) try { d.transaction('kv', 'readwrite').objectStore('kv').put(v, k); } catch (e) {} }); }

  // ---------- Reglas: categorías especiales, infantil y +18 (las mismas de la app) ----------
  var T = { ANIME: 1, NOVELA: 2, DORAMA: 4, DOCU: 8, KIDS: 16 };
  var R_ANI = /\b(anime|animes|crunchyroll|shonen|shounen|isekai|manga)\b/i;
  var R_NOV = /(novela|telenovela|culebr|turca|turkish)/i;
  var R_DOR = /(dorama|k-?drama|c-?drama|j-?drama|t-?drama|asi[aá]tic|asian ?drama|corean|korean|china|chinese|japon|japanese|taiw[aá]n|tailand)/i;
  var R_DOC = /(documental|documentar|docu|national geographic|nat geo|discovery|history)/i;
  var R_KIDS = /(\bkids?\b|infantil(es)?|\bniñ[oa]s\b|\bchildren|cartoons?|caricaturas|dibujos|animad[ao]s|animaci[oó]n|\banimation|\bfamily\b|disney ?(junior|jr|channel)|nick ?jr|nickelodeon|cartoon ?network|discovery ?kids|boomerang)/i;
  var R_NOTKIDS = /(terror|horror|miedo|thriller|suspenso|crimen|crime|asesin|narco|mafia|guerra|\bwar\b|er[oó]tic|adult|\+18|18\+|xxx|gore|zombi|violen|noticias|news)/i;
  var R_ADULT = /(xxx|\+ ?18|18 ?\+|\badult|porn|er[oó]tic|hentai|playboy|sexy|sensual|para mayores|solo mayores|brazzers|onlyfans|nsfw|\bsexo?\b|\bmilf|hardcore|bdsm|fetish|venus|sextreme|hustler|penthouse|dorcel|redlight|private ?(tv|spice)|xvideos|xhamster|spankbang|redtube|youporn|eporner|chaturbate|stripchat|bongacams|camsoda|\bjav\b)/i;
  // Igual que en la versión de Android TV: títulos claramente +18 y códigos de videos para adultos (SIRO-5347, FC2-PPV-…)
  var R_ADULT_NAME = /(xxx|porn|hentai|brazzers|onlyfans|nsfw|\bmilf\b|xvideos|xhamster|spankbang|redtube|youporn|eporner|chaturbate|stripchat|bongacams|camsoda|\bx-?rated|playboy tv|venus tv|sextreme|private spice|hustler tv|penthouse tv|dorcel tv|redlight)/i;
  var R_CODE = /^\s*(fc2[- ]?ppv[- ]?\d+|[a-z]{2,6}-\d{3,5}|\d{6,})(\s|\(|$)/i;
  var KIDSG = {};
  function tagsOf(kind, g) {
    var t = 0;
    if (kind !== 0) { if (R_ANI.test(g)) t |= T.ANIME; if (R_NOV.test(g)) t |= T.NOVELA; if (R_DOR.test(g) && !R_ANI.test(g)) t |= T.DORAMA; if (R_DOC.test(g)) t |= T.DOCU; }
    if (KIDSG[g] || (R_KIDS.test(g) && !R_NOTKIDS.test(g))) t |= T.KIDS;
    return t;
  }
  function clean(name) {
    var y = (String(name).match(/\((19|20)\d{2}\)/) || [''])[0].replace(/[()]/g, '');
    var t = String(name).replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').replace(/\b(4k|uhd|fhd|hd|sd|1080p|720p|2160p|latino|castellano|español|subtitulado|sub|dual|vose?|cam|ts)\b/gi, ' ')
      .replace(/^[A-Z]{2,3}\s*[:|-]\s*/, '').replace(/\b(s\d{1,2}(\s?e\d{1,3})?|temporada\s*\d+|season\s*\d+)\b/gi, ' ').replace(/\s{2,}/g, ' ').replace(/^[\s\-|:.]+|[\s\-|:.]+$/g, '');
    if (!y) { var m = String(name).match(/\b(19[5-9]\d|20[0-4]\d)\b/); if (m && t.indexOf(m[1]) < 0) y = m[1]; }
    return { t: t || String(name), y: y };
  }
  function groupName(g) {
    g = String(g || '').replace(/[|•▶►★☆♦◆]+/g, ' ').replace(/\b(dual audio|dual)\b/gi, '').replace(/\s{2,}/g, ' ').trim();
    if (g && g === g.toUpperCase() && /[A-Z]{3}/.test(g)) g = g.toLowerCase().replace(/(^|\s)\S/g, function (c) { return c.toUpperCase(); });
    return g || 'Otros';
  }

  // ---------- Catálogo ----------
  var CAT = { items: [], byKind: [[], [], []], groups: [{}, {}, {}], dk: {}, ready: false };
  function mk(list, kind, name, g, logo, url, x) {
    var c = clean(name), gg = groupName(g);
    return { i: list + ':' + kind + ':' + (x && x.id ? x.id : url || name), k: kind, n: name, g: gg, l: logo || '', u: url || '', s: list, t: tagsOf(kind, gg), a: R_ADULT.test(gg) ? 1 : 0, d: norm(c.t) + '|' + c.y, y: c.y, x: x || null };
  }
  function index(items) {
    var by = [[], [], []], gr = [{}, {}, {}], dk = {};
    items.forEach(function (it) {
      if (it.k === 0) { by[0].push(it); (gr[0][it.g] = gr[0][it.g] || []).push(it); return; }
      var key = it.k + it.d;
      if (dk[key]) { dk[key].alt.push(it); return; }
      it.alt = []; dk[key] = it; by[it.k].push(it); (gr[it.k][it.g] = gr[it.k][it.g] || []).push(it);
    });
    CAT.items = items; CAT.byKind = by; CAT.groups = gr; CAT.dk = dk; CAT.ready = true;
  }
  // Lo que ve el perfil actual: infantil solo lo de niños; +18 nunca fuera de su sección
  function okFor(it) { if (it.a) return false; if (S.prof && S.prof.kids) return !!(it.t & T.KIDS); return true; }
  function vis(list) { return list.filter(okFor); }

  // M3U: canales, películas y series (los capítulos SxxEyy se juntan en una serie)
  function parseM3U(txt, list) {
    var out = [], lines = txt.split(/\r?\n/), inf = null, series = {}, ua = '', ref = '';
    for (var i = 0; i < lines.length; i++) {
      var ln = lines[i].trim(); if (!ln) continue;
      if (ln.indexOf('#EXTINF') === 0) { inf = ln; continue; }
      if (ln.indexOf('#EXTVLCOPT') === 0) { var m1 = ln.match(/http-user-agent=(.+)$/i); if (m1) ua = m1[1]; var m2 = ln.match(/http-referr?er=(.+)$/i); if (m2) ref = m2[1]; continue; }
      if (ln.charAt(0) === '#' || !inf) continue;
      var name = (inf.match(/,(.*)$/) || ['', ''])[1].trim(), g = (inf.match(/group-title="([^"]*)"/) || ['', ''])[1], logo = (inf.match(/tvg-logo="([^"]*)"/) || ['', ''])[1], tvg = (inf.match(/tvg-id="([^"]*)"/) || ['', ''])[1];
      var url = ln + (ua || ref ? '|' + (ua ? 'User-Agent=' + encodeURIComponent(ua) : '') + (ref ? (ua ? '&' : '') + 'Referer=' + encodeURIComponent(ref) : '') : '');
      inf = null; ua = ''; ref = '';
      var low = ln.toLowerCase(), kind = /\/series\//.test(low) ? 2 : /\/movie\//.test(low) || /\.(mp4|mkv|avi)(\?|$)/.test(low) ? 1 : 0;
      var se = name.match(/^(.*?)[\s._-]*[Ss](\d{1,2})\s?[Ee](\d{1,3})/) || name.match(/^(.*?)\s+(\d{1,2})x(\d{1,3})\b/);
      if (kind !== 0 && se) {
        var sn = se[1].trim() || name, key = norm(sn);
        if (!series[key]) { series[key] = mk(list, 2, sn, g, logo, '', { id: 's' + key, eps: [] }); out.push(series[key]); }
        series[key].x.eps.push({ s: +se[2], e: +se[3], n: name, u: url });
        continue;
      }
      var it = mk(list, kind, name, g, logo, url, null); it.tv = tvg; out.push(it);
    }
    return out;
  }
  function xtBase(h) { h = String(h || '').trim(); if (!/^https?:\/\//i.test(h)) h = 'http://' + h; return h.replace(/[?#].*$/, '').replace(/\/(get|player_api|xmltv|panel_api)\.php.*$/i, '').replace(/\/+$/, ''); }
  function xtApi(l, action, extra) { return getJSON(xtBase(l.host) + '/player_api.php?username=' + encodeURIComponent(l.user) + '&password=' + encodeURIComponent(l.pass) + '&action=' + action + (extra || ''), null, 90000); }
  function loadXtream(l) {
    var b = xtBase(l.host), u = encodeURIComponent(l.user), p = encodeURIComponent(l.pass), sfx = l.ua ? '|User-Agent=' + encodeURIComponent(l.ua) : '';
    var cats = function (a) { var m = {}; (a || []).forEach(function (c) { m[c.category_id] = c.category_name; }); return m; };
    var safe = function (pr) { return pr.catch(function () { return []; }); };
    return Promise.all([safe(xtApi(l, 'get_live_categories')), safe(xtApi(l, 'get_vod_categories')), safe(xtApi(l, 'get_series_categories'))]).then(function (cs) {
      var lc = cats(cs[0]), vc = cats(cs[1]), sc = cats(cs[2]), out = [];
      return safe(xtApi(l, 'get_live_streams')).then(function (a) {
        (a || []).forEach(function (c) { var it = mk(l.id, 0, c.name, lc[c.category_id] || 'En vivo', c.stream_icon, b + '/live/' + u + '/' + p + '/' + c.stream_id + '.m3u8' + sfx, { id: 'l' + c.stream_id, xs: c.stream_id }); it.tv = c.epg_channel_id || ''; out.push(it); });
        return safe(xtApi(l, 'get_vod_streams'));
      }).then(function (a) {
        (a || []).forEach(function (c) { out.push(mk(l.id, 1, c.name, vc[c.category_id] || 'Películas', c.stream_icon, b + '/movie/' + u + '/' + p + '/' + c.stream_id + '.' + (c.container_extension || 'mp4') + sfx, { id: 'm' + c.stream_id })); });
        return safe(xtApi(l, 'get_series'));
      }).then(function (a) {
        (a || []).forEach(function (c) { out.push(mk(l.id, 2, c.name, sc[c.category_id] || 'Series', c.cover, '', { id: 's' + c.series_id, xt: c.series_id })); });
        if (!out.length) throw new Error('El servidor no devolvió contenido (revisa usuario y clave)');
        return out;
      });
    });
  }
  function stBase(u) { return String(u || '').trim().replace(/^stremio:\/\//i, 'https://').replace(/\/manifest\.json.*$/, '').replace(/\/+$/, ''); }
  var MAN = {};
  function stManifest(u) { var b = stBase(u); return MAN[b] ? Promise.resolve(MAN[b]) : getJSON(b + '/manifest.json').then(function (m) { MAN[b] = m; return m; }); }
  function loadStremio(l) {
    var b = stBase(l.url);
    return stManifest(l.url).then(function (man) {
      var out = [], jobs = [];
      var addonAdulto = !!(man.behaviorHints && man.behaviorHints.adult) || R_ADULT.test((man.name || '') + ' ' + (man.id || '') + ' ' + (l.name || ''));
      (man.catalogs || []).forEach(function (c) {
        if (!c || !c.id || /^(tv|channel|channels|events?|radio)$/i.test(c.type || '')) return;
        var req2 = (c.extra || []).filter(function (e) { return e.isRequired && e.name !== 'skip'; }).map(function (e) { return e.name; }).concat((c.extraRequired || []).filter(function (n) { return n !== 'skip'; }));
        var genres = []; (c.extra || []).forEach(function (e) { if (e.name === 'genre' && e.options) genres = e.options; });
        if (req2.some(function (n) { return n !== 'genre'; })) return;
        var kind = /^(series|anime|tv)$/i.test(c.type) ? 2 : 1, passes = req2.indexOf('genre') >= 0 ? genres.slice(0, 8) : [null];
        passes.forEach(function (g) {
          jobs.push(function () {
            var got = 0, skip = 0;
            function page() {
              var ex = [g ? 'genre=' + encodeURIComponent(g) : '', skip ? 'skip=' + skip : ''].filter(Boolean).join('&');
              return getJSON(b + '/catalog/' + encodeURIComponent(c.type) + '/' + encodeURIComponent(c.id) + (ex ? '/' + ex : '') + '.json').then(function (j) {
                var ms = j.metas || []; if (!ms.length) return;
                ms.forEach(function (m) { if (!m.id || !m.name) return; var y = (String(m.releaseInfo || m.year || '').match(/(19|20)\d{2}/) || [''])[0];
                  var gr = (c.name || c.id) + (g ? ' · ' + g : '');
                  if (addonAdulto || R_ADULT.test((m.genres || []).join(' ')) || R_ADULT_NAME.test(m.name)) gr = '+18 · ' + gr;
                  out.push(mk(l.id, kind, y && m.name.indexOf(y) < 0 ? m.name + ' (' + y + ')' : m.name, gr, m.poster || m.background || '', kind === 1 ? 'stremio:' + (m.type || c.type) + ':' + m.id : '', { id: 'st' + m.id, st: (m.type || c.type) + ':' + m.id, b: b })); });
                got += ms.length; skip += ms.length;
                if (ms.length >= 20 && got < (g ? 200 : 400)) return page();
              }).catch(function () {});
            }
            return page();
          });
        });
      });
      return enParalelo(jobs, 3).then(function () { if (!out.length) throw new Error('El addon no trae catálogos para listar (solo da enlaces al reproducir)'); return out; });
    });
  }
  /** Enlaces directos de tus addons para un título (no se usan los de torrent) */
  function stStreams(ref) {
    var i = ref.indexOf(':'), type = ref.slice(0, i), id = ref.slice(i + 1);
    var adds = S.lists.filter(function (l) { return l.type === 'stremio' && l.url; });
    return Promise.all(adds.map(function (l) {
      return getJSON(stBase(l.url) + '/stream/' + encodeURIComponent(type) + '/' + encodeURIComponent(id) + '.json', null, 15000).then(function (j) {
        return (j.streams || []).filter(function (s) { return /^https?:/.test(s.url || ''); }).map(function (s) { var h = s.behaviorHints && s.behaviorHints.proxyHeaders && s.behaviorHints.proxyHeaders.request; return { u: s.url, ua: h && h['User-Agent'] || '', ref: h && h.Referer || '' }; });
      }).catch(function () { return []; });
    })).then(function (a) { return [].concat.apply([], a); });
  }
  function stSearch(q) {
    var abierto = S.adult && Date.now() < S.adultUntil && view.side === 'adult';
    var adds = S.lists.filter(function (l) { return l.type === 'stremio' && l.url && (abierto || !R_ADULT.test((l.name || '') + ' ' + l.url)); });
    return Promise.all(adds.map(function (l) {
      return stManifest(l.url).then(function (man) {
        var b = stBase(l.url);
        return Promise.all((man.catalogs || []).filter(function (c) { return (c.extra || []).some(function (e) { return e.name === 'search'; }) || (c.extraSupported || []).indexOf('search') >= 0; }).map(function (c) {
          var kind = /^(series|anime|tv)$/i.test(c.type) ? 2 : 1;
          return getJSON(b + '/catalog/' + encodeURIComponent(c.type) + '/' + encodeURIComponent(c.id) + '/search=' + encodeURIComponent(q) + '.json', null, 15000).then(function (j) {
            return (j.metas || []).slice(0, 30).map(function (m) { var it = mk(l.id, kind, m.name, c.name || 'Addon', m.poster || '', kind === 1 ? 'stremio:' + (m.type || c.type) + ':' + m.id : '', { id: 'st' + m.id, st: (m.type || c.type) + ':' + m.id, b: b }); if (R_ADULT.test((m.genres || []).join(' ')) || R_ADULT_NAME.test(m.name) || R_CODE.test(m.name) || (man.behaviorHints && man.behaviorHints.adult)) it.a = 1; return it; });
          }).catch(function () { return []; });
        }));
      }).then(function (a) { return [].concat.apply([], a); }).catch(function () { return []; });
    })).then(function (a) { var seen = {}; return [].concat.apply([], a).filter(function (it) { var k = it.k + it.d; if (seen[k] || CAT.dk[k]) return false; seen[k] = 1; return true; }); });
  }

  // ---------- Cuenta: inicio con código de Google y sincronización con lo que publicas ----------
  var S = { user: null, cfg: {}, udoc: {}, lists: [], prof: null, adult: false, adultUntil: 0, status: {}, tmdb: '', yt: '', sk: {} };
  // ---------- Cuenta sin el SDK de Firebase ----------
  // En LG y Samsung la app corre desde archivos locales y el SDK de Firebase no deja iniciar sesión ahí
  // (por eso el celular aceptaba y la TV no). Se usa la API REST de Firebase: mismo usuario, mismos datos.
  var AUTH = null;
  function apiKey() { return (C.firebase && C.firebase.apiKey) || ''; }
  function proj() { return (C.firebase && C.firebase.projectId) || ''; }
  function postJSON(u, o, h) { var hh = { 'Content-Type': 'application/json' }; if (h) for (var k in h) hh[k] = h[k]; return req('POST', u, JSON.stringify(o), hh).then(function (s) { return JSON.parse(s); }); }
  function errMsg(e) { try { var b = JSON.parse(e.body || '{}'); return (b.error && (b.error.message || b.error)) || b.error_description || e.message; } catch (x) { return e.message; } }
  function setAuth(a) { AUTH = a; if (a) save('auth', a); else { try { localStorage.removeItem('mvl:auth'); } catch (e) {} } }
  function signInIdp(idt) {
    return postJSON('https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=' + encodeURIComponent(apiKey()),
      { postBody: 'id_token=' + encodeURIComponent(idt) + '&providerId=google.com', requestUri: 'http://localhost', returnSecureToken: true, returnIdpCredential: true })
      .then(function (r) {
        if (!r.idToken) throw new Error('Firebase no aceptó la cuenta');
        setAuth({ uid: r.localId, email: r.email || '', idToken: r.idToken, refresh: r.refreshToken, exp: Date.now() + (+r.expiresIn || 3600) * 1000 });
        return { user: { uid: AUTH.uid, email: AUTH.email } };
      }, function (e) { throw new Error('No se pudo entrar a tu cuenta: ' + errMsg(e)); });
  }
  /** Token vigente (se renueva solo cada hora) */
  function token() {
    if (!AUTH) return Promise.reject(new Error('Sin sesión'));
    if (AUTH.exp - 120000 > Date.now()) return Promise.resolve(AUTH.idToken);
    return req('POST', 'https://securetoken.googleapis.com/v1/token?key=' + encodeURIComponent(apiKey()), 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(AUTH.refresh), { 'Content-Type': 'application/x-www-form-urlencoded' })
      .then(function (s) { var r = JSON.parse(s); AUTH.idToken = r.id_token; AUTH.refresh = r.refresh_token || AUTH.refresh; AUTH.exp = Date.now() + (+r.expires_in || 3600) * 1000; save('auth', AUTH); return AUTH.idToken; },
        function (e) { if (e.status === 400) { setAuth(null); } throw e; });
  }
  function fbInit() { return C.firebase && C.firebase.apiKey ? true : null; }
  function authReady() {
    return new Promise(function (res) {
      var a = load('auth', null); if (!a || !a.refresh || !a.uid) { res(null); return; }
      AUTH = a; token().then(function () { res({ uid: a.uid, email: a.email }); }, function (e) { if (e.status === 400) save('lastErr', 'la sesión guardada ya no sirve: ' + errMsg(e)); res(e.status === 400 ? null : { uid: a.uid, email: a.email }); });
    });
  }
  function signOut() { setAuth(null); return Promise.resolve(); }
  // Firestore REST: valores ⇄ JS
  function fromV(v) {
    if (!v) return null;
    if ('stringValue' in v) return v.stringValue; if ('integerValue' in v) return +v.integerValue; if ('doubleValue' in v) return v.doubleValue;
    if ('booleanValue' in v) return v.booleanValue; if ('nullValue' in v) return null; if ('timestampValue' in v) return v.timestampValue;
    if ('mapValue' in v) return fromF(v.mapValue.fields || {});
    if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromV);
    if ('referenceValue' in v) return v.referenceValue; if ('geoPointValue' in v) return v.geoPointValue; if ('bytesValue' in v) return v.bytesValue;
    return null;
  }
  function fromF(f) { var o = {}; for (var k in f) if (f.hasOwnProperty(k)) o[k] = fromV(f[k]); return o; }
  function toV(x) {
    if (x === null || x === undefined) return { nullValue: null };
    if (typeof x === 'boolean') return { booleanValue: x };
    if (typeof x === 'number') return isFinite(x) && Math.floor(x) === x && Math.abs(x) < 9e15 ? { integerValue: String(x) } : { doubleValue: isFinite(x) ? x : 0 };
    if (typeof x === 'string') return { stringValue: x };
    if (Array.isArray(x)) return { arrayValue: { values: x.map(toV) } };
    if (typeof x === 'object') return { mapValue: { fields: toF(x) } };
    return { stringValue: String(x) };
  }
  function toF(o) { var f = {}; for (var k in o) if (o.hasOwnProperty(k) && o[k] !== undefined) f[k] = toV(o[k]); return f; }
  function docUrl(path) { return 'https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(proj()) + '/databases/(default)/documents/' + path; }
  /** Lee un documento: {} si no existe */
  function getDoc(path) {
    return token().then(function (t) { return getJSON(docUrl(path), { Authorization: 'Bearer ' + t }); })
      .then(function (d) { return d && d.fields ? fromF(d.fields) : {}; }, function (e) { if (e.status === 404) return {}; throw new Error(errMsg(e)); });
  }
  /** Escribe solo los campos indicados (como set con merge) */
  function patchDoc(path, data, paths) {
    var q = paths.map(function (p) { return 'updateMask.fieldPaths=' + encodeURIComponent(p); }).join('&');
    return token().then(function (t) { return req('PATCH', docUrl(path) + '?' + q, JSON.stringify({ fields: toF(data) }), { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }); });
  }
  function deviceLogin(onCode) {
    return postForm('https://oauth2.googleapis.com/device/code', { client_id: C.tvClientId, scope: 'openid email profile' }).then(function (d) {
      if (!d.device_code) throw new Error(d.error_description || 'Google no entregó el código');
      onCode(d.user_code, d.verification_url || 'https://www.google.com/device');
      var wait = Math.max(5, d.interval || 5) * 1000, until = Date.now() + (d.expires_in || 1800) * 1000, netErr = 0;
      return new Promise(function (res, rej) {
        (function tick() {
          if (Date.now() > until) { rej(new Error('El código venció. Pide uno nuevo.')); return; }
          setTimeout(function () {
            req('POST', 'https://oauth2.googleapis.com/token', 'client_id=' + encodeURIComponent(C.tvClientId) + '&client_secret=' + encodeURIComponent(C.tvClientSecret || '') + '&device_code=' + encodeURIComponent(d.device_code) + '&grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:device_code'), { 'Content-Type': 'application/x-www-form-urlencoded' })
              .then(function (s) { var t = {}; try { t = JSON.parse(s); } catch (x) {} if (t.id_token) res(t.id_token); else if (t.access_token) rej(new Error('Google aprobó pero no entregó la identidad (falta el permiso «openid»)')); else tick(); }, function (e) {
                var er = ''; try { er = JSON.parse(e.body || '{}').error || ''; } catch (x) {}
                if (!er) { netErr++; if (netErr >= 4) { rej(new Error('El TV no logra hablar con Google para confirmar el código (' + (e.status ? 'respuesta ' + e.status : 'sin respuesta: puede ser la red o el DNS del TV') + ')')); return; } }
                if (er === 'authorization_pending') tick();
                else if (er === 'slow_down') { wait += 5000; tick(); }
                else if (er === 'access_denied') rej(new Error('Rechazaste el acceso en el celular. Inténtalo otra vez.'));
                else if (er === 'expired_token') rej(new Error('El código venció. Pide uno nuevo.'));
                else if (er) rej(new Error('Google no aceptó el inicio de sesión (' + er + ')'));
                else tick();
              });
          }, wait);
        })();
      });
    }).then(function (idt) { if (LOGIN_STEP) LOGIN_STEP('Google aprobó ✓ Entrando a tu cuenta MiVibra…'); return signInIdp(idt); });
  }
  var LOGIN_STEP = null;
  /** Lee lo publicado (listas y claves) y tus datos (perfiles, Mi lista, Continuar viendo) */
  function syncLoad() {
    var cfgP = getDoc('app/config').catch(function (e) { S.cfgErr = e.message; return load('cfg', {}); });
    var userP = getDoc('mivibra/' + S.user.uid).catch(function () { return load('udoc', {}); });
    return Promise.all([cfgP, userP]).then(function (r) {
      S.cfg = r[0] || {}; S.udoc = r[1] || {};
      var small = {}; ['lists', 'tmdbKey', 'ytKey', 'streamKeys', 'kidsGroups'].forEach(function (k) { if (S.cfg[k] != null) small[k] = S.cfg[k]; }); save('cfg', small);
      save('udoc', { profiles: S.udoc.profiles || [], prefs: S.udoc.prefs || {}, lists: S.udoc.lists || [] });
      applyCfg();
    });
  }
  function applyCfg() {
    var pr = S.udoc.prefs || {};
    S.tmdb = (S.cfg.tmdbKey || pr.tmdbKey || '').trim(); S.yt = (S.cfg.ytKey || pr.ytKey || '').trim(); S.sk = S.cfg.streamKeys || pr.streamKeys || {};
    KIDSG = {}; (S.cfg.kidsGroups || pr.kidsGroups || []).forEach(function (g) { KIDSG[groupName(g)] = 1; KIDSG[g] = 1; });
    var seen = {}, del = S.cfg.listsDel || {};
    S.lists = (S.cfg.lists || []).concat(S.udoc.lists || []).filter(function (l) { if (!l || !l.id || seen[l.id] || l.enabled === false || del[l.id]) return false; seen[l.id] = 1; return true; });
    S.adultPin = (pr.adult && pr.adult.pin) || '';
    S.parentPin = pr.parentPin || '';
  }
  // Mi lista y Continuar viendo del perfil (los mismos de la app: viajan en tu cuenta)
  function pdata() { var p = S.prof && S.udoc.pdata && S.udoc.pdata[S.prof.id]; if (!p) { S.udoc.pdata = S.udoc.pdata || {}; p = S.udoc.pdata[S.prof ? S.prof.id : '_'] = { favs: {}, progress: {}, history: [] }; } p.favs = p.favs || {}; p.progress = p.progress || {}; p.progDel = p.progDel || {}; return p; }
  var pushT = 0;
  function pushPdata() {
    clearTimeout(pushT);
    pushT = setTimeout(function () {
      if (!AUTH || !S.user || !S.prof) return;
      var o = { pdata: {} }; o.pdata[S.prof.id] = pdata(); o.updatedAt = Date.now();
      patchDoc('mivibra/' + S.user.uid, o, ['pdata.`' + String(S.prof.id).replace(/[`\\]/g, '\\$&') + '`', 'updatedAt']).catch(function () {});
    }, 2500);
  }
  function webKey(it) { return (it.k === 2 ? 'series:' : it.k === 1 ? 'movie:' : 'live:') + norm(clean(it.n).t + (it.k === 1 && it.y ? ' ' + it.y : '')); }
  function isFav(it) { var f = pdata().favs[webKey(it)]; return !!(f && !f.del); }
  function toggleFav(it) {
    var k = webKey(it), f = pdata().favs;
    if (f[k] && !f[k].del) f[k] = { key: k, del: true, ts: Date.now() };
    else f[k] = { key: k, name: it.n, type: it.k === 2 ? 'series' : it.k === 1 ? 'movie' : 'live', poster: it.l, logo: it.l, url: it.u, group: it.g, ts: Date.now() };
    pushPdata(); return !f[k].del;
  }
  function favItems() {
    var f = pdata().favs, out = [];
    Object.keys(f).forEach(function (k) { var x = f[k]; if (!x || x.del) return; var it = findByKey(x); if (it) { it._ts = x.ts || 0; out.push(it); } });
    return out.sort(function (a, b) { return b._ts - a._ts; });
  }
  function findByKey(x) {
    var kind = x.type === 'series' ? 2 : x.type === 'live' ? 0 : 1, c = clean(x.name || ''), d = norm(c.t) + '|' + c.y;
    if (kind === 0) { var lv = CAT.byKind[0]; for (var i = 0; i < lv.length; i++) if (norm(lv[i].n) === norm(x.name)) return lv[i]; return null; }
    if (CAT.dk[kind + d]) return CAT.dk[kind + d];
    var pre = kind + norm(c.t) + '|'; for (var k in CAT.dk) if (k.indexOf(pre) === 0) return CAT.dk[k];
    return null;
  }
  function setProgress(it, ep, pos, dur) {
    var k = webKey(it), p = pdata().progress;
    if (dur > 0 && (pos > dur * 0.93 || pos < 60)) { delete p[k]; pdata().progDel[k] = Date.now(); }
    else p[k] = { key: k, name: it.n, type: it.k === 2 ? 'series' : 'movie', poster: it.l, pos: pos, dur: dur, ts: Date.now(), ep: ep ? { s: ep.s, e: ep.e, title: ep.n } : null };
    pushPdata();
  }
  function progressOf(it) { return pdata().progress[webKey(it)] || null; }
  function continueItems() {
    var p = pdata().progress, out = [];
    Object.keys(p).forEach(function (k) { var x = p[k]; var it = x && findByKey(x); if (it) { it._ts = x.ts || 0; out.push(it); } });
    return out.sort(function (a, b) { return b._ts - a._ts; }).slice(0, 30);
  }

  // ---------- Carga de listas (lo guardado sale al instante; se renueva cada 12 horas) ----------
  var LOADING = '';
  /** Corre tareas de a `n` a la vez (más rápido que una por una, sin ahogar el TV). */
  function enParalelo(tareas, n) {
    var i = 0;
    function sig() { if (i >= tareas.length) return Promise.resolve(); var t = tareas[i++]; return Promise.resolve().then(t).catch(function () {}).then(sig); }
    var hilos = []; for (var k = 0; k < Math.min(n, tareas.length); k++) hilos.push(sig());
    return Promise.all(hilos);
  }
  function loadLists(force, onStep) {
    var all = [], ls = S.lists.slice();
    return enParalelo(ls.map(function (l) {
      return function () {
        var type = l.type || 'm3u', key = 'list:' + l.id;
        if (['m3u', 'url', 'xtream', 'stremio'].indexOf(type) < 0) { S.status[l.id] = { name: l.name, type: type, n: 0, err: 'Este tipo de lista no está en la versión para LG/Samsung' }; return; }
        return idbGet(key).then(function (c) {
          if (c && !force && Date.now() - c.ts < 12 * 3600e3 && c.items && c.items.length) { all = all.concat(c.items); S.status[l.id] = { name: l.name, type: type, n: c.items.length, at: c.ts }; return; }
          LOADING = 'Cargando ' + (l.name || 'lista') + '…'; if (onStep) onStep();
          var job = type === 'xtream' ? loadXtream(l) : type === 'stremio' ? loadStremio(l) : getText(l.url, null, 120000).then(function (t) { return parseM3U(t, l.id); });
          return job.then(function (items) {
            idbSet(key, { ts: Date.now(), items: items }); all = all.concat(items); S.status[l.id] = { name: l.name, type: type, n: items.length, at: Date.now() };
          }, function (e) {
            if (c && c.items) all = all.concat(c.items);   // si falla se sigue usando lo guardado
            S.status[l.id] = { name: l.name, type: type, n: c && c.items ? c.items.length : 0, at: c ? c.ts : 0, err: e.message };
          });
        });
      };
    }), 2).then(function () {
      // Las reglas pueden cambiar (categorías infantiles elegidas): se recalculan sobre lo guardado
      // +18 igual que en Android TV: por la lista o addon (su nombre), por la categoría, por el título
      // y por categorías llenas de códigos de videos para adultos (aunque se llamen «Popular» o «Japón»).
      var adl = {}; S.lists.forEach(function (l) { if (R_ADULT.test((l.name || '') + ' ' + (l.url || ''))) adl[l.id] = 1; });
      var cuenta = {};
      all.forEach(function (it) { if (it.k === 0) return; var k = it.s + '|' + it.g, c = cuenta[k] || (cuenta[k] = [0, 0]); c[0]++; if (R_CODE.test(it.n) || R_ADULT_NAME.test(it.n)) c[1]++; });
      all.forEach(function (it) {
        var c = cuenta[it.s + '|' + it.g];
        it.t = tagsOf(it.k, it.g);
        it.a = adl[it.s] || R_ADULT.test(it.g) || R_ADULT_NAME.test(it.n) || (c && c[1] >= 3 && c[1] * 4 >= c[0]) ? 1 : 0;
        if (it.a) it.t &= ~T.KIDS;
      });
      index(all); LOADING = '';
    });
  }

  // ---------- TMDB: sinopsis, fondos, actores, capítulos y tendencias ----------
  var TM = load('tmdb', {}), tmSave = 0;
  function tmGet(path, q, lang) {
    var k = S.tmdb, bearer = /^eyJ/.test(k);
    return getJSON('https://api.themoviedb.org/3' + path + '?language=' + (lang || 'es-MX') + (q || '') + (bearer ? '' : '&api_key=' + encodeURIComponent(k)), bearer ? { Authorization: 'Bearer ' + k } : null, 15000);
  }
  function tmKeep(k, v) { TM[k] = v; clearTimeout(tmSave); tmSave = setTimeout(function () { var ks = Object.keys(TM); if (ks.length > 1500) ks.slice(0, ks.length - 1200).forEach(function (x) { delete TM[x]; }); save('tmdb', TM); }, 3000); }
  var IMG = 'https://image.tmdb.org/t/p/';
  function info(it) {
    if (!S.tmdb || it.k === 0) return Promise.resolve(null);
    var ck = 'i' + it.k + it.d; if (TM[ck] !== undefined) return Promise.resolve(TM[ck]);
    var c = clean(it.n), tv = it.k === 2, q = '&query=' + encodeURIComponent(c.t), yq = c.y ? (tv ? '&first_air_date_year=' : '&year=') + c.y : '';
    var first = function (j) { return j && j.results && j.results[0]; };
    return tmGet(tv ? '/search/tv' : '/search/movie', q + yq).then(function (j) {
      return first(j) || (yq ? tmGet(tv ? '/search/tv' : '/search/movie', q).then(first) : null);
    }).then(function (h) {
      if (!h) return null;
      var o = { id: h.id, tv: tv, t: h.title || h.name || it.n, o: h.overview || '', p: h.poster_path ? IMG + 'w342' + h.poster_path : '', b: h.backdrop_path ? IMG + 'w780' + h.backdrop_path : '', r: h.vote_average || 0, y: String(h.release_date || h.first_air_date || '').slice(0, 4) };
      if (o.o) return o;
      return tmGet((tv ? '/tv/' : '/movie/') + h.id, '', 'es-ES').then(function (d) { o.o = d.overview || ''; return o.o ? o : tmGet((tv ? '/tv/' : '/movie/') + h.id, '', 'en-US').then(function (e) { o.o = e.overview || ''; return o; }); }).catch(function () { return o; });
    }).then(function (o) { tmKeep(ck, o); return o; }).catch(function () { return null; });
  }
  function cast(o) { var ck = 'c' + (o.tv ? 't' : 'm') + o.id; if (TM[ck]) return Promise.resolve(TM[ck]); return tmGet((o.tv ? '/tv/' : '/movie/') + o.id + '/credits').then(function (j) { var a = (j.cast || []).slice(0, 12).map(function (p) { return { n: p.name, c: p.character, i: p.profile_path ? IMG + 'w185' + p.profile_path : '' }; }); tmKeep(ck, a); return a; }).catch(function () { return []; }); }
  function season(o, n) { var ck = 's' + o.id + ':' + n; if (TM[ck]) return Promise.resolve(TM[ck]); return tmGet('/tv/' + o.id + '/season/' + n).then(function (j) { var m = {}; (j.episodes || []).forEach(function (e) { m[e.episode_number] = { n: e.name, o: e.overview, i: e.still_path ? IMG + 'w300' + e.still_path : '', r: e.runtime || 0 }; }); tmKeep(ck, m); return m; }).catch(function () { return {}; }); }
  function trailer(o) { return tmGet((o.tv ? '/tv/' : '/movie/') + o.id + '/videos', '', 'es-MX').then(function (j) { var v = (j.results || []).filter(function (x) { return x.site === 'YouTube'; })[0]; return v ? v.key : ''; }).catch(function () { return ''; }); }
  var TREND = null;
  function trending() {
    if (TREND) return Promise.resolve(TREND);
    if (!S.tmdb) return Promise.resolve([]);
    return Promise.all([tmGet('/trending/movie/day').catch(function () { return {}; }), tmGet('/trending/tv/day').catch(function () { return {}; })]).then(function (r) {
      var out = [];
      [[r[0], 1], [r[1], 2]].forEach(function (p) { (p[0].results || []).forEach(function (h) {
        var names = [h.title || h.name, h.original_title || h.original_name], y = String(h.release_date || h.first_air_date || '').slice(0, 4);
        for (var i = 0; i < names.length; i++) { if (!names[i]) continue; var d = norm(names[i]); var it = CAT.dk[p[1] + d + '|' + y] || CAT.dk[p[1] + d + '|']; if (it && okFor(it)) { out.push({ it: it, b: h.backdrop_path ? IMG + 'w780' + h.backdrop_path : '' }); break; } }
      }); });
      TREND = out; return out;
    });
  }

  // ---------- Pantallas y navegación con el control ----------
  var H = [], cur = null, stack = [], view = { n: 'boot' }, inSide = false, sideI = 0;
  function h(fn) { H.push(fn); return H.length - 1; }
  /** Botón o tarjeta que se puede elegir con el control */
  function f(cls, inner, fn, fid, extra) { return '<div class="f ' + cls + '" data-h="' + h(fn) + '"' + (fid ? ' data-fid="' + esc(fid) + '"' : '') + (extra || '') + '>' + inner + '</div>'; }
  var NAV = [
    ['home', '⌂', 'Inicio'], ['live', '📺', 'En vivo'], ['k1', '🎬', 'Películas'], ['k2', '🎞', 'Series'], ['t2', '💬', 'Novelas'], ['t1', '✨', 'Anime'], ['t4', '🌸', 'K-drama'],
    ['t16', '🙂', 'Infantil'], ['t8', '🌍', 'Docs'], ['search', '🔍', 'Buscar'], ['favs', '♥', 'Mi lista'], ['music', '♪', 'Música'], ['radio', '📻', 'Radio'], ['podcast', '🎙', 'Podcast'],
    ['yt', '▶', 'YouTube'], ['tw', '🟣', 'Twitch'], ['kick', '🟢', 'Kick'], ['adult', '🔒', '+18'], ['settings', '⚙', 'Ajustes']];
  function sideHtml() {
    var kids = S.prof && S.prof.kids;
    return '<div class="logo">MiVibra</div>' + NAV.filter(function (n) { return !kids || ['home', 'k1', 'k2', 't16', 't1', 'search', 'favs', 'music'].indexOf(n[0]) >= 0; }).map(function (n) {
      return '<div class="nv' + (view.side === n[0] ? ' on' : '') + '" data-nav="' + n[0] + '"><i>' + n[1] + '</i>' + n[2] + '</div>'; }).join('');
  }
  function go(name, args, opts) {
    if (!(opts && opts.replace) && view.n !== 'boot') stack.push({ n: view.n, a: view.a, side: view.side, fid: cur && cur.getAttribute('data-fid'), top: view.top || 0 });
    view = { n: name, a: args || {}, side: (opts && opts.side) || view.side };
    render();
  }
  function back() {
    if ($('#layer').style.display === 'flex') { closeLayer(); return; }
    if (PL.on) { stopPlayer(); return; }
    var p = stack.pop();
    if (!p) { if (view.n !== 'home' && S.prof) { goSide('home'); return; } exitApp(); return; }
    view = { n: p.n, a: p.a, side: p.side, top: p.top }; render(p.fid);
  }
  function goSide(k) { stack = []; view.side = k; inSide = false; go(k === 'home' ? 'home' : k, {}, { replace: true, side: k }); }
  function exitApp() {
    layer('<h2>¿Salir de MiVibra TV?</h2><div style="margin-top:20px">' + f('btn', 'Salir', function () { try { if (window.webOS && webOS.platformBack) webOS.platformBack(); else if (window.tizen) tizen.application.getCurrentApplication().exit(); else window.close(); } catch (e) { window.close(); } }) + f('btn ghost', 'Quedarme', closeLayer) + '</div>');
  }
  var SCREENS = {};
  function render(fid) {
    H = [];
    $('#side').innerHTML = S.prof ? sideHtml() : '';
    $('#side').style.display = S.prof ? '' : 'none';
    var fn = SCREENS[view.n] || SCREENS.home, html = '';
    try { html = fn(view.a || {}); } catch (e) { html = '<div class="page"><h1>Algo falló</h1><p class="mut">' + esc(e.message) + '</p></div>'; }
    $('#main').innerHTML = '<div class="page" id="pg">' + html + '</div>';
    var pg = $('#pg'); pg.style.top = -(view.top || 0) + 'px';
    if (fn.after) try { fn.after(view.a || {}); } catch (e) {}
    var el = fid && $('[data-fid="' + fid + '"]', pg);
    setFocus(el || $('.f', pg) || null, true);
  }
  function rerenderKeep() { var fid = cur && cur.getAttribute('data-fid'); var t = view.top; render(fid); view.top = t; }
  function setFocus(el, noScroll) {
    if (cur) cur.classList.remove('foc');
    $$('#side .nv').forEach(function (n) { n.classList.remove('foc'); });
    cur = el; if (!el) return;
    el.classList.add('foc');
    if (el.tagName === 'INPUT') try { el.focus(); } catch (e) {} else if (document.activeElement && document.activeElement.tagName === 'INPUT') document.activeElement.blur();
    if (!noScroll || true) ensureVisible(el);
  }
  /** Mantiene a la vista lo elegido: la fila se corre a los lados y la página sube o baja */
  function ensureVisible(el) {
    var row = el.parentNode;
    if (row && row.classList && (row.classList.contains('row') || row.classList.contains('cast'))) {
      var l = el.offsetLeft - row.offsetLeft, w = el.offsetWidth;
      if (l - row.scrollLeft < 40) row.scrollLeft = Math.max(0, l - 40); else if (l + w - row.scrollLeft > row.clientWidth - 60) row.scrollLeft = l + w - row.clientWidth + 60;
    }
    var pg = $('#pg'); if (!pg || !pg.contains(el) || $('#layer').contains(el)) return;
    var r = el.getBoundingClientRect(), top = view.top || 0;
    if (r.top < 90) top = Math.max(0, top + r.top - 90); else if (r.bottom > 1040) top = top + r.bottom - 1040;
    if (view.n === 'home' && el.closest && el.closest('.hero')) top = 0;
    view.top = top; pg.style.top = -top + 'px';
  }
  function centerOf(r) { return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
  function move(dir) {
    var scope = $('#layer').style.display === 'flex' ? $('#layer') : $('#pg');
    if (inSide) {
      var nv = $$('#side .nv');
      if (dir === 'up') sideI = Math.max(0, sideI - 1); else if (dir === 'down') sideI = Math.min(nv.length - 1, sideI + 1);
      else if (dir === 'right') { inSide = false; nv.forEach(function (n) { n.classList.remove('foc'); }); setFocus(cur && document.body.contains(cur) ? cur : $('.f', scope)); return; }
      nv.forEach(function (n, i) { n.classList.toggle('foc', i === sideI); });
      var sd = $('#side'), el = nv[sideI]; if (el) { if (el.offsetTop - sd.scrollTop > 980) sd.scrollTop = el.offsetTop - 900; else if (el.offsetTop - sd.scrollTop < 60) sd.scrollTop = Math.max(0, el.offsetTop - 80); }
      return;
    }
    if (!cur || !document.body.contains(cur)) { setFocus($('.f', scope)); return; }
    var a = cur.getBoundingClientRect(), ca = centerOf(a), best = null, bd = 1e9;
    $$('.f', scope).forEach(function (el) {
      if (el === cur) return;
      var b = el.getBoundingClientRect(); if (!b.width) return;
      var cb = centerOf(b), dx = cb.x - ca.x, dy = cb.y - ca.y, ok = false, d = 0;
      if (dir === 'right') { ok = b.left >= a.right - 4 || (dx > 10 && Math.abs(dy) < a.height / 2); d = Math.abs(dx) + Math.abs(dy) * 3; }
      if (dir === 'left') { ok = b.right <= a.left + 4 || (dx < -10 && Math.abs(dy) < a.height / 2); d = Math.abs(dx) + Math.abs(dy) * 3; }
      if (dir === 'down') { ok = b.top >= a.bottom - 4; d = Math.abs(dy) * 1 + Math.abs(dx) * 0.6; }
      if (dir === 'up') { ok = b.bottom <= a.top + 4; d = Math.abs(dy) * 1 + Math.abs(dx) * 0.6; }
      if (ok && d < bd) { bd = d; best = el; }
    });
    if (best) setFocus(best);
    else if (dir === 'left' && scope.id !== 'layer' && S.prof) { inSide = true; var nv = $$('#side .nv'); sideI = Math.max(0, nv.map(function (n) { return n.getAttribute('data-nav'); }).indexOf(view.side)); nv.forEach(function (n, i) { n.classList.toggle('foc', i === sideI); }); cur.classList.remove('foc'); }
  }
  function ok() {
    if (inSide) { var nv = $$('#side .nv')[sideI]; if (nv) { var k = nv.getAttribute('data-nav'); if (k === 'adult') { askAdult(function () { goSide('adult'); }); return; } goSide(k); } return; }
    if (!cur) return;
    if (cur.tagName === 'INPUT') { try { cur.focus(); cur.click(); } catch (e) {} return; }
    var i = +cur.getAttribute('data-h'); if (H[i]) H[i](cur);
  }
  function layer(html) { var L = $('#layer'); L.innerHTML = '<div class="box">' + html + '</div>'; L.style.display = 'flex'; L._prev = cur; setFocus($('.f', L)); }
  function closeLayer() { var L = $('#layer'); L.style.display = 'none'; var p = L._prev; L.innerHTML = ''; if (p && document.body.contains(p)) setFocus(p); }

  // Teclas del control: flechas, OK y Atrás (LG 461, Samsung 10009); en el reproductor tienen su propio uso
  var KEY = { 37: 'left', 38: 'up', 39: 'right', 40: 'down' };
  document.addEventListener('keydown', function (e) {
    var k = e.keyCode;
    if (PL.on) { if (playerKey(k)) { e.preventDefault(); } return; }
    if (k === 461 || k === 10009 || k === 27 || (k === 8 && !(cur && cur.tagName === 'INPUT'))) { e.preventDefault(); back(); return; }
    if (cur && cur.tagName === 'INPUT' && (k === 37 || k === 39)) return;   // dentro del texto las flechas mueven el cursor
    if (KEY[k]) { e.preventDefault(); move(KEY[k]); return; }
    if (k === 13) { e.preventDefault(); ok(); }
  });
  try { if (window.tizen && tizen.tvinputdevice) ['MediaPlayPause', 'MediaPlay', 'MediaPause', 'MediaStop', 'MediaFastForward', 'MediaRewind', 'ChannelUp', 'ChannelDown'].forEach(function (k) { try { tizen.tvinputdevice.registerKey(k); } catch (e) {} }); } catch (e) {}

  // ---------- Tarjetas y filas ----------
  function bgUrl(u) { return u ? ' style="background-image:url(\'' + String(u).replace(/'/g, '%27') + '\')"' : ''; }
  function poster(it) { return it.l || ''; }
  function card(it, fidp) {
    if (it.k === 0) return f('card ch', '<div class="im"' + bgUrl(it.l) + '>' + (it.l ? '' : esc(it.n.slice(0, 22))) + '</div><div class="tx">' + esc(it.n) + '<small>' + esc(it.g) + '</small></div>', function () { playLive(it); }, fidp + it.i);
    var pr = progressOf(it), bar = pr && pr.dur ? '<i class="bar" style="width:' + Math.round(pr.pos / pr.dur * 100) + '%"></i>' : '';
    return f('card', '<div class="im"' + bgUrl(poster(it)) + '>' + (poster(it) ? '' : esc(it.n.slice(0, 40))) + '</div><div class="tx">' + esc(clean(it.n).t) + '<small>' + (it.y ? it.y + ' · ' : '') + (it.k === 2 ? 'Serie' : 'Película') + '</small></div>' + bar, function () { openItem(it); }, fidp + it.i);
  }
  function row(title, items, fidp, more) {
    if (!items || !items.length) return '';
    var lim = 30, shown = items.slice(0, lim);
    return '<h2>' + esc(title) + '</h2><div class="row">' + shown.map(function (it) { return card(it, fidp); }).join('') +
      (items.length > lim ? f('card', '<div class="im" style="font-size:26px">Ver más ›</div><div class="tx">' + fmtN(items.length) + ' títulos</div>', function () { go('more', { title: title, list: items }); }, fidp + 'more') : '') + '</div>';
  }
  function openItem(it) { if (it.k === 2) go('series', { it: it }); else if (it.k === 1) go('detail', { it: it }); else playLive(it); }
  function latest(kind, n) { return vis(CAT.byKind[kind]).slice(-n).reverse(); }
  function estrenos(kind) { var y = new Date().getFullYear(); return vis(CAT.byKind[kind]).filter(function (it) { return it.y == y || it.y == y - 1; }).reverse(); }
  function topGroups(kind, tag, n) {
    var g = CAT.groups[kind], out = [];
    Object.keys(g).forEach(function (k) { var l = vis(g[k]); if (tag) l = l.filter(function (it) { return it.t & tag; }); if (l.length) out.push([k, l]); });
    return out.sort(function (a, b) { return b[1].length - a[1].length; }).slice(0, n || 40);
  }

  // ---------- Inicio de sesión, perfiles y PIN ----------
  SCREENS.boot = function () { return '<div class="center"><h1 style="font-size:64px;color:var(--ac)">MiVibra TV</h1><p class="mut" style="font-size:24px;margin-top:14px">' + esc(LOADING || 'Abriendo…') + '</p></div>'; };
  SCREENS.login = function (a) {
    if (!C.firebase || !C.tvClientId) return '<div class="center"><h1>Falta configurar la cuenta</h1><p class="mut">Esta instalación no trae los datos de la cuenta MiVibra.</p></div>';
    return '<div class="center"><h1>Inicia sesión</h1><p class="mut" style="font-size:24px">Con tu cuenta MiVibra ves las listas que tienes publicadas, tus perfiles, Mi lista y Continuar viendo.</p>' +
      (a.step ? '<p style="font-size:28px;margin-top:40px">' + esc(a.step) + '</p>' :
      a.code ? '<p style="font-size:26px;margin-top:30px">En tu celular abre <b>' + esc(a.url) + '</b> y escribe:</p><div class="code">' + esc(a.code) + '</div><p class="mut">Esperando que confirmes en el celular…</p>' :
        a.err ? '<p style="color:#FF8A80;font-size:22px;margin:20px 0">' + esc(a.err) + '</p>' : '') +
      '<div style="margin-top:30px">' + (a.code || a.step ? '' : f('btn', a.busy ? 'Pidiendo código…' : 'Iniciar sesión con Google', startLogin, 'login')) + '</div>' +
      (!a.code && !a.step && !a.err && load('lastErr', '') ? '<p class="mut" style="font-size:18px;margin-top:26px">Último problema: ' + esc(load('lastErr', '')) + '</p>' : '') + '</div>';
  };
  function startLogin() {
    go('login', { busy: true }, { replace: true });
    LOGIN_STEP = function (t) { go('login', { step: t }, { replace: true }); };
    deviceLogin(function (code, url) { go('login', { code: code, url: url }, { replace: true }); })
      .then(function (r) { LOGIN_STEP = null; save('lastErr', ''); S.user = r.user; try { afterLogin(); } catch (e) { save('lastErr', 'después de entrar: ' + e.message); go('login', { err: 'Entraste, pero algo falló al abrir: ' + e.message }, { replace: true }); } })
      .catch(function (e) { LOGIN_STEP = null; var m = e.message || 'No se pudo iniciar sesión'; save('lastErr', m); go('login', { err: m }, { replace: true }); });
  }
  function avatar(a) { a = String(a || ''); if (!a) return 'avatars/fluent/woman_light.webp'; return /^(https?:|data:)/.test(a) ? a : a.replace(/^\//, ''); }
  SCREENS.profiles = function () {
    var ps = (S.udoc.profiles || []).filter(function (p) { return p && p.id && !p.del; });
    if (!ps.length) ps = [{ id: '_', name: 'Principal' }];
    return '<div class="center"><h1>¿Quién está viendo?</h1><div style="margin-top:30px">' + ps.map(function (p) {
      return f('av', '<i' + bgUrl(avatar(p.avatar)) + '></i>' + esc(p.name) + (p.kids ? ' 🙂' : '') + (p.pin ? ' 🔒' : ''), function () { pickProfile(p); }, 'p' + p.id);
    }).join('') + '</div></div>';
  };
  function pickProfile(p) {
    var done = function () { S.prof = p; save('pid', p.id); S.adult = false; stack = []; view.side = 'home'; go('home', {}, { replace: true, side: 'home' }); };
    if (p.pin) askPin('PIN de ' + p.name, p.pin, done); else done();
  }
  function askPin(title, hash, ok2) {
    var v = '';
    var draw = function () {
      layer('<h2>' + esc(title) + '</h2><div class="code" style="font-size:54px">' + (v.replace(/./g, '●') || '&nbsp;') + '</div><div class="kbd">' +
        '1234567890'.split('').map(function (d) { return f('', d, function () { v += d; if (v.length >= 4 && pinHash(v) === hash) { closeLayer(); ok2(); } else if (v.length >= 8) { v = ''; toast('PIN incorrecto'); draw(); } else draw2(); }, 'k' + d); }).join('') +
        f('wide', 'Borrar', function () { v = v.slice(0, -1); draw2(); }, 'kdel') + '</div>');
    };
    var draw2 = function () { var c = $('#layer .code'); if (c) c.innerHTML = v.replace(/./g, '●') || '&nbsp;'; };
    draw();
  }
  function askAdult(ok2) {
    if (S.adult && Date.now() < S.adultUntil) { ok2(); return; }
    if (!S.adultPin) { toast('Primero crea el usuario +18 en Ajustes de la app (celular o Android TV)', 4500); return; }
    askPin('PIN +18', S.adultPin, function () { S.adult = true; S.adultUntil = Date.now() + 30 * 60000; ok2(); });
  }

  // ---------- Inicio ----------
  var HERO = { list: [], i: 0, t: 0 };
  SCREENS.home = function () {
    if (!CAT.ready) return SCREENS.boot();
    var d = new Date(), hr = d.getHours(), dias = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'], meses = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
    var html = '<div class="top"><div><div class="mut">' + dias[d.getDay()] + ', ' + d.getDate() + ' de ' + meses[d.getMonth()] + '</div><h1>' + (hr < 12 ? 'Buenos días' : hr < 19 ? 'Buenas tardes' : 'Buenas noches') + ', ' + esc(S.prof ? S.prof.name : '') + '</h1>' +
      '<div class="mut">' + fmtN(CAT.byKind[0].length) + ' canales · ' + fmtN(CAT.byKind[1].length) + ' películas · ' + fmtN(CAT.byKind[2].length) + ' series' + (LOADING ? ' · ' + esc(LOADING) : '') + '</div></div><div class="sp"></div>' +
      f('pill', '👤 ' + esc(S.prof ? S.prof.name : 'Perfil'), function () { go('profiles', {}, { replace: true }); }, 'hp') + '</div>';
    html += '<div class="hero" id="hero"></div>';
    var cont = continueItems(); if (cont.length) html += row('Continuar viendo', cont, 'c');
    var fv = favItems(); if (fv.length) html += row('Mi lista', fv, 'v');
    html += '<div id="trows"></div>';
    html += row('Películas de estreno', estrenos(1), 'e1') + row('Series de estreno', estrenos(2), 'e2') + row('Películas recién agregadas', latest(1, 60), 'n1') + row('Series recién agregadas', latest(2, 60), 'n2');
    var lv = topGroups(0, 0, 1)[0]; if (lv) html += row('En vivo · ' + lv[0], lv[1], 'lv');
    var gm = topGroups(1, 0, 8), gs = topGroups(2, 0, 8);
    for (var i = 0; i < 8; i++) { if (gm[i]) html += row(gm[i][0], gm[i][1], 'gm' + i); if (gs[i]) html += row(gs[i][0], gs[i][1], 'gs' + i); }
    if (!CAT.items.length) html += '<div class="panel"><h2>Todavía no hay contenido</h2><p class="mut" style="font-size:20px">' + (S.lists.length ? 'Tus listas no trajeron contenido. Revisa Ajustes › Tus listas.' : 'No tienes listas publicadas. Publícalas desde la app en el celular o en Android TV y vuelve a abrir.') + '</p></div>';
    return html;
  };
  SCREENS.home.after = function () {
    // Destacado: lo que está en tendencia y tienes en tus listas (si no, lo más nuevo)
    var pick = function (l) { HERO.list = l.slice(0, 7); HERO.i = 0; drawHero(); };
    var fallback = latest(1, 4).concat(latest(2, 3)).map(function (it) { return { it: it, b: '' }; });
    pick(fallback);
    trending().then(function (tr) {
      if (view.n !== 'home') return;
      if (tr.length) pick(tr.slice(0, 7).concat(fallback).slice(0, 7));
      var t1 = tr.filter(function (x) { return x.it.k === 1; }).map(function (x) { return x.it; }).slice(0, 10), t2 = tr.filter(function (x) { return x.it.k === 2; }).map(function (x) { return x.it; }).slice(0, 10);
      var box = $('#trows'); if (box) { box.innerHTML = row('Top 10 películas de hoy', t1, 'tp1') + row('Top 10 series de hoy', t2, 'tp2'); }
    });
    clearInterval(HERO.t); HERO.t = setInterval(function () { if (view.n !== 'home') { clearInterval(HERO.t); return; } if (cur && $('#hero') && $('#hero').contains(cur)) return; HERO.i = (HERO.i + 1) % Math.max(1, HERO.list.length); drawHero(); }, 9000);
  };
  function drawHero() {
    var box = $('#hero'); if (!box || !HERO.list.length) { if (box) box.style.display = 'none'; return; }
    var x = HERO.list[HERO.i], it = x.it, hadFoc = cur && box.contains(cur), fid = hadFoc && cur.getAttribute('data-fid');
    var html = '<div class="bg"' + bgUrl(x.b) + '></div><div class="sh"></div><div class="ps"' + bgUrl(it.l) + '></div><div class="in"><h1>' + esc(clean(it.n).t) + '</h1><div class="facts" id="hf">' + (it.y || '') + ' · ' + (it.k === 2 ? 'Serie' : 'Película') + '</div><div class="plot" id="hplot"></div><div class="bt">' +
      f('btn', it.k === 2 ? '▶ Ver episodios' : '▶ Reproducir', function () { if (it.k === 2) openItem(it); else playItem(it); }, 'hplay') + f('btn ghost', isFav(it) ? '✓ Mi lista' : '+ Mi lista', function (el) { var on = toggleFav(it); el.innerHTML = on ? '✓ Mi lista' : '+ Mi lista'; toast(on ? 'Agregado a Mi lista' : 'Quitado de Mi lista'); }, 'hfav') +
      f('btn ghost', 'ⓘ', function () { openItem(it); }, 'hinfo') + f('btn ghost', '‹', function () { HERO.i = (HERO.i - 1 + HERO.list.length) % HERO.list.length; drawHero(); }, 'hprev') + f('btn ghost', '›', function () { HERO.i = (HERO.i + 1) % HERO.list.length; drawHero(); }, 'hnext') +
      '</div></div><div class="dots">' + HERO.list.map(function (_, i) { return '<b' + (i === HERO.i ? ' class="on"' : '') + '></b>'; }).join('') + '</div>';
    box.innerHTML = html;
    if (hadFoc) setFocus($('[data-fid="' + fid + '"]', box) || $('.f', box));
    info(it).then(function (o) {
      if (!o || HERO.list[HERO.i] !== x) return;
      if (!x.b && o.b) $('.bg', box).style.backgroundImage = 'url(' + o.b + ')';
      if (o.p) $('.ps', box).style.backgroundImage = 'url(' + o.p + ')';
      $('#hf').innerHTML = (o.r ? '★ ' + o.r.toFixed(1) + ' · ' : '') + (o.y || it.y || '') + ' · ' + (it.k === 2 ? 'Serie' : 'Película');
      $('#hplot').textContent = o.o || '';
    });
  }

  // ---------- Secciones ----------
  function sectionHtml(title, items, kind, tag) {
    var html = '<div class="top"><h1>' + esc(title) + '</h1><div class="sp"></div>' + f('pill', '🔍 Buscar en ' + esc(title.toLowerCase()), function () { go('search', { kind: kind, tag: tag, title: title }); }, 'ss') + '</div>';
    if (kind) html += row('De estreno', estrenos(kind).filter(function (it) { return !tag || it.t & tag; }), 'se') + row('Recién agregadas', vis(CAT.byKind[kind]).filter(function (it) { return !tag || it.t & tag; }).slice(-60).reverse(), 'sn');
    var gs = kind ? topGroups(kind, tag, 40) : topGroups(1, tag, 20).concat(topGroups(2, tag, 20)).sort(function (a, b) { return b[1].length - a[1].length; });
    gs.forEach(function (g, i) { html += row(g[0] + ' · ' + fmtN(g[1].length), g[1], 'sg' + i); });
    if (!gs.length) html += '<p class="mut" style="font-size:22px;margin-top:30px">Tus listas no traen contenido de esta sección.</p>';
    return html;
  }
  SCREENS.k1 = function () { return sectionHtml('Películas', null, 1, 0); };
  SCREENS.k2 = function () { return sectionHtml('Series', null, 2, 0); };
  [[1, 'Anime'], [2, 'Novelas'], [4, 'K-drama'], [8, 'Documentales'], [16, 'Infantil']].forEach(function (p) { SCREENS['t' + p[0]] = function () { return sectionHtml(p[1], null, 0, p[0]); }; });
  SCREENS.more = function (a) {
    var lim = a.lim || 120, l = a.list || [];
    return '<div class="top"><h1>' + esc(a.title) + '</h1></div><div class="grid">' + l.slice(0, lim).map(function (it) { return card(it, 'm'); }).join('') +
      (l.length > lim ? f('card', '<div class="im" style="font-size:24px">Ver más ›</div><div class="tx">' + fmtN(l.length - lim) + ' más</div>', function () { a.lim = lim + 120; rerenderKeep(); }, 'mmore') : '') + '</div>';
  };
  SCREENS.favs = function () { var l = favItems(); return '<div class="top"><h1>Mi lista</h1></div>' + (l.length ? '<div class="grid">' + l.map(function (it) { return card(it, 'fv'); }).join('') + '</div>' : '<p class="mut" style="font-size:22px">Todavía no tienes nada en Mi lista. En la ficha de una película o serie toca «+ Mi lista».</p>'); };

  // ---------- Buscar (en tus listas y en tus addons) ----------
  SCREENS.search = function (a) {
    var q = a.q || '', kind = a.kind || 0, tag = a.tag || 0;
    var html = '<div class="top"><h1>' + (a.title ? 'Buscar en ' + esc(a.title.toLowerCase()) : 'Buscar') + '</h1></div><input class="f inp" id="sq" data-fid="sq" placeholder="Escribe y presiona OK para el teclado…" value="' + esc(q) + '">' + f('btn', 'Buscar', doSearch, 'sgo');
    if (q.length >= 2) {
      var nq = norm(q), words = nq.split(' '), res = [];
      [0, 1, 2].forEach(function (k) { if (kind && k !== kind) return; if (tag && k === 0) return; CAT.byKind[k].forEach(function (it) { if (!okFor(it) || (tag && !(it.t & tag))) return; var n = norm(it.n); for (var i = 0; i < words.length; i++) if (n.indexOf(words[i]) < 0) return; res.push(it); }); });
      res.sort(function (x, y) { return (norm(x.n).indexOf(nq) === 0 ? 0 : 1) - (norm(y.n).indexOf(nq) === 0 ? 0 : 1); });
      html += res.length ? '<h2>' + fmtN(res.length) + ' resultados</h2><div class="grid">' + res.slice(0, 120).map(function (it) { return card(it, 'r'); }).join('') + '</div>' : '<p class="mut" style="font-size:20px;margin-top:20px">Sin resultados en tus listas.</p>';
      html += '<div id="sadd"></div>';
    }
    return html;
  };
  SCREENS.search.after = function (a) {
    var i = $('#sq'); if (i) i.addEventListener('keydown', function (e) { if (e.keyCode === 13) { e.preventDefault(); e.stopPropagation(); doSearch(); } }, true);
    if ((a.q || '').length >= 3 && S.lists.some(function (l) { return l.type === 'stremio'; })) {
      var box = $('#sadd'); box.innerHTML = '';
      stSearch(a.q).then(function (l) { if (view.n !== 'search' || view.a.q !== a.q) return; l = l.filter(function (it) { return okFor(it) && (!a.kind || it.k === a.kind); }); box.innerHTML = l.length ? '<h2>En tus addons</h2><div class="grid">' + l.map(function (it) { return card(it, 'ad'); }).join('') + '</div>' : ''; });
    }
  };
  function doSearch() { var i = $('#sq'); var q = i ? i.value.trim() : ''; view.a.q = q; try { i.blur(); } catch (e) {} rerenderKeep(); }

  // ---------- Ficha de película ----------
  function stars(it) {
    var k = webKey(it), r = (pdata().rates || {})[k], n = r ? r.v || r.stars || 0 : 0;
    return '<div class="stars" style="margin:10px 0"><span class="mut" style="font-size:18px;color:var(--mut)">Tu calificación </span>' + [1, 2, 3, 4, 5].map(function (s) {
      return f('', '<span class="' + (s <= n ? 'on' : '') + '">★</span>', function () { var p = pdata(); p.rates = p.rates || {}; p.rates[k] = { key: k, v: s, ts: Date.now() }; pushPdata(); rerenderKeep(); }, 'st' + s, ' style="display:inline-block;border-radius:10px;padding:0 4px"');
    }).join('') + '</div>';
  }
  SCREENS.detail = function (a) {
    var it = a.it, pr = progressOf(it);
    return '<div class="detail"><div class="bg" id="dbg"></div><div class="sh"></div><div class="in" style="display:flex;gap:40px;padding-top:20px">' +
      '<div style="width:300px;height:450px;border-radius:18px;flex:none;background:#22252B center/cover" id="dps"' + bgUrl(it.l) + '></div><div style="flex:1;max-width:1100px">' +
      '<div class="mut" style="letter-spacing:3px;font-weight:700">PELÍCULA</div><h1 style="font-size:52px" id="dt">' + esc(clean(it.n).t) + '</h1><div class="facts" id="df">' + (it.y || '') + ' · ' + esc(it.g) + '</div><div class="plot" style="max-height:none" id="dpl"></div>' + stars(it) +
      '<div style="margin-top:18px">' + (pr ? f('btn', '▶ Continuar', function () { playItem(it, pr.pos); }, 'dcont') + f('btn ghost', 'Desde el inicio', function () { playItem(it, 0); }, 'dplay') : f('btn', '▶ Reproducir', function () { playItem(it, 0); }, 'dplay')) +
      f('btn ghost', isFav(it) ? '✓ En Mi lista' : '+ Mi lista', function (el) { var on = toggleFav(it); el.innerHTML = on ? '✓ En Mi lista' : '+ Mi lista'; toast(on ? 'Agregado a Mi lista' : 'Quitado de Mi lista'); }, 'dfav') +
      f('btn ghost', '▶ Tráiler', function () { info(it).then(function (o) { return o ? trailer(o) : ''; }).then(function (k) { openYouTube(k, k ? '' : clean(it.n).t + ' tráiler'); }); }, 'dtr') + '</div>' +
      '<div id="dcast"></div>' + (it.alt && it.alt.length ? '<h2>Otras fuentes</h2><div class="row">' + it.alt.slice(0, 10).map(function (x, i) { return f('pill', esc(x.g) + ' · ' + (i + 2), function () { playItem(x, 0); }, 'alt' + i); }).join('') + '</div>' : '') +
      '</div></div></div>';
  };
  SCREENS.detail.after = function (a) { fillInfo(a.it, 'Película'); };
  function fillInfo(it, kindName) {
    info(it).then(function (o) {
      if (!o || !view.a || view.a.it !== it) return;
      if (o.b) $('#dbg').style.backgroundImage = 'url(' + o.b + ')';
      if (o.p) $('#dps').style.backgroundImage = 'url(' + o.p + ')';
      $('#dt').textContent = o.t || clean(it.n).t;
      $('#df').innerHTML = [o.y || it.y, o.r ? '★ ' + o.r.toFixed(1) : '', kindName].filter(Boolean).join(' · ');
      $('#dpl').textContent = o.o || '';
      cast(o).then(function (c) { var b = $('#dcast'); if (b && c.length && view.a.it === it) b.innerHTML = '<h2>Reparto</h2><div class="cast">' + c.map(function (p) { return '<div><i' + bgUrl(p.i) + '></i>' + esc(p.n) + '<small>' + esc(p.c) + '</small></div>'; }).join('') + '</div>'; });
    });
  }

  // ---------- Ficha de serie con temporadas y capítulos ----------
  function episodesOf(it) {
    if (it.x && it.x.eps) return Promise.resolve(it.x.eps.slice().sort(function (a, b) { return a.s - b.s || a.e - b.e; }));
    if (it.x && it.x.xt) {
      var l = S.lists.filter(function (x) { return x.id === it.s; })[0]; if (!l) return Promise.resolve([]);
      var b = xtBase(l.host), u = encodeURIComponent(l.user), p = encodeURIComponent(l.pass);
      return xtApi(l, 'get_series_info', '&series_id=' + it.x.xt).then(function (j) {
        var out = []; Object.keys(j.episodes || {}).forEach(function (s) { (j.episodes[s] || []).forEach(function (e, i) { out.push({ s: +s, e: +e.episode_num || i + 1, n: e.title || '', u: b + '/series/' + u + '/' + p + '/' + e.id + '.' + (e.container_extension || 'mp4'), i: e.info && e.info.movie_image || '' }); }); });
        return out.sort(function (a, b2) { return a.s - b2.s || a.e - b2.e; });
      });
    }
    if (it.x && it.x.st) {
      var i2 = it.x.st.indexOf(':'), type = it.x.st.slice(0, i2), id = it.x.st.slice(i2 + 1);
      return getJSON(it.x.b + '/meta/' + encodeURIComponent(type) + '/' + encodeURIComponent(id) + '.json').then(function (j) {
        return ((j.meta && j.meta.videos) || []).filter(function (v) { return (v.season || 0) > 0; }).map(function (v) { return { s: v.season, e: v.episode || v.number || 1, n: v.name || v.title || '', u: 'stremio:' + type + ':' + v.id, i: v.thumbnail || '' }; }).sort(function (a, b) { return a.s - b.s || a.e - b.e; });
      });
    }
    return Promise.resolve([]);
  }
  SCREENS.series = function (a) {
    var it = a.it, pr = progressOf(it);
    var eps = a.eps, seasons = eps ? eps.map(function (e) { return e.s; }).filter(function (s, i, l) { return l.indexOf(s) === i; }) : [], sn = a.season || seasons[0], shown = eps ? eps.filter(function (e) { return e.s === sn; }) : [];
    var ti = a.ti || {};
    var first = shown[0] || (eps && eps[0]);
    return '<div class="detail"><div class="bg" id="dbg"></div><div class="sh"></div><div class="in" style="padding-top:20px;max-width:1500px">' +
      '<div style="display:flex;gap:36px"><div style="width:230px;height:345px;border-radius:16px;flex:none;background:#22252B center/cover" id="dps"' + bgUrl(it.l) + '></div><div style="flex:1">' +
      '<div class="mut" style="letter-spacing:3px;font-weight:700">SERIE</div><h1 style="font-size:50px" id="dt">' + esc(clean(it.n).t) + '</h1><div class="facts" id="df">' + (it.y || '') + (seasons.length ? ' · ' + seasons.length + (seasons.length === 1 ? ' temporada' : ' temporadas') : '') + '</div><div class="plot" style="max-height:none" id="dpl"></div>' + stars(it) +
      '<div style="margin-top:14px">' + (pr && pr.ep ? f('btn', '▶ Continuar T' + pr.ep.s + ' E' + pr.ep.e, function () { var l = eps.filter(function (e) { return e.s === pr.ep.s; }), i = Math.max(0, l.map(function (e) { return e.e; }).indexOf(pr.ep.e)); playEpisodes(it, l, i, pr.pos); }, 'scont') : '') +
      (first ? f('btn' + (pr && pr.ep ? ' ghost' : ''), '▶ Reproducir T' + first.s + ' E' + first.e, function () { playEpisodes(it, eps.filter(function (e) { return e.s === first.s; }), 0, 0); }, 'splay') : '') +
      f('btn ghost', isFav(it) ? '✓ En Mi lista' : '+ Mi lista', function (el) { var on = toggleFav(it); el.innerHTML = on ? '✓ En Mi lista' : '+ Mi lista'; toast(on ? 'Agregado a Mi lista' : 'Quitado de Mi lista'); }, 'sfav') +
      f('btn ghost', '▶ Tráiler', function () { info(it).then(function (o) { return o ? trailer(o) : ''; }).then(function (k) { openYouTube(k, k ? '' : clean(it.n).t + ' tráiler'); }); }, 'str') + '</div></div></div>' +
      '<div id="dcast"></div>' +
      (!eps ? '<p class="mut" style="font-size:22px;margin-top:20px">' + (a.err ? esc(a.err) : 'Cargando capítulos…') + '</p>' : !eps.length ? '<p class="mut" style="font-size:22px;margin-top:20px">Esta serie no tiene capítulos.</p>' :
        '<h2>Temporada ' + sn + ' <span class="mut" style="font-size:18px">' + shown.length + ' episodios</span></h2>' + (seasons.length > 1 ? '<div class="row">' + seasons.map(function (s) { return f('pill' + (s === sn ? ' on' : ''), 'Temporada ' + s, function () { view.a.season = s; view.a.ti = null; rerenderKeep(); loadSeasonInfo(it, s); }, 'sea' + s); }).join('') + '</div>' : '') +
        shown.map(function (e, i) { var t = ti[e.e] || {}; var name = t.n && !/^(episodio|episode|cap[ií]tulo) ?\d+$/i.test(t.n) ? t.n : e.n || 'Episodio ' + e.e;
          return f('ep', '<div class="n">' + e.e + '</div><div class="im"' + bgUrl(t.i || e.i) + '></div><div><b>' + esc(name) + (t.r ? ' <span class="mut" style="font-size:16px">' + t.r + ' min</span>' : '') + '</b><p>' + esc(t.o || '') + '</p></div>', function () { playEpisodes(it, shown, i, 0); }, 'ep' + e.s + '_' + e.e); }).join('')) +
      '</div></div>';
  };
  SCREENS.series.after = function (a) {
    fillInfo(a.it, 'Serie');
    if (!a.eps && !a.loading) { a.loading = true; episodesOf(a.it).then(function (l) { a.eps = l; a.season = l[0] ? l[0].s : 1; if (view.a === a) { rerenderKeep(); loadSeasonInfo(a.it, a.season); } }, function (e) { a.eps = null; a.err = e.message; if (view.a === a) rerenderKeep(); }); }
  };
  function loadSeasonInfo(it, s) { info(it).then(function (o) { return o && o.tv ? season(o, s) : null; }).then(function (m) { if (m && view.n === 'series' && view.a.it === it && view.a.season === s) { view.a.ti = m; rerenderKeep(); } }); }

  // ---------- En vivo ----------
  SCREENS.live = function (a) {
    var gs = topGroups(0, 0, 400), sel = a.g || (gs[0] && gs[0][0]), list = sel ? vis(CAT.groups[0][sel] || []) : [], lim = a.lim || 120;
    if (!gs.length) return '<h1>En vivo</h1><p class="mut" style="font-size:22px">Tus listas no traen canales en vivo.</p>';
    return '<div class="top"><h1>En vivo</h1><div class="sp"></div>' + f('pill', '🔍 Buscar canal', function () { go('search', { kind: 0, title: 'Canales' }); }, 'lsrch') + '</div>' +
      '<div class="row">' + gs.slice(0, 80).map(function (g, i) { return f('pill' + (g[0] === sel ? ' on' : ''), esc(g[0]) + ' · ' + g[1].length, function () { view.a.g = g[0]; view.a.lim = 0; view.top = 0; render('lg' + i); }, 'lg' + i); }).join('') + '</div>' +
      '<div class="list">' + list.slice(0, lim).map(function (it, i) { return f('li', '<i' + bgUrl(it.l) + '></i><div style="flex:1"><b>' + (i + 1) + '. ' + esc(it.n) + '</b><small id="now' + i + '"></small></div>', function () { playLive(it, list); }, 'lc' + i); }).join('') +
      (list.length > lim ? f('li', '<b>Ver más canales (' + (list.length - lim) + ')</b>', function () { view.a.lim = lim + 120; rerenderKeep(); }, 'lmore') : '') + '</div>';
  };
  SCREENS.search.kind0 = true;

  // ---------- Reproductor (hls.js / mpegts.js / el del televisor) ----------
  var PL = { on: false, q: [], i: 0, live: false, it: null, hls: null, ts: null, saveT: 0, barT: 0, audio: false };
  function splitUrl(u) { var i = u.indexOf('|'); return i < 0 ? u : u.slice(0, i); }
  function attach(url) {
    var v = $('#vid');
    if (PL.hls) { try { PL.hls.destroy(); } catch (e) {} PL.hls = null; }
    if (PL.ts) { try { PL.ts.destroy(); } catch (e) {} PL.ts = null; }
    v.removeAttribute('src'); try { v.load(); } catch (e) {}
    var low = url.toLowerCase().split('?')[0];
    if (/\.ts$/.test(low) && window.mpegts && mpegts.isSupported()) { PL.ts = mpegts.createPlayer({ type: 'mpegts', isLive: PL.live, url: url }, { enableStashBuffer: true, stashInitialSize: 1024 * 1024, liveBufferLatencyChasing: false }); PL.ts.attachMediaElement(v); PL.ts.load(); PL.ts.play(); return; }
    if ((/\.m3u8$/.test(low) || /\/hls\//.test(low) || (PL.live && !/\.(mp4|mkv|mp3|aac|m4a)$/.test(low))) && window.Hls && Hls.isSupported()) {
      PL.hls = new Hls({ maxBufferLength: 60, maxMaxBufferLength: 180, backBufferLength: 30, liveSyncDurationCount: 4 });
      PL.hls.loadSource(url); PL.hls.attachMedia(v);
      PL.hls.on(Hls.Events.MANIFEST_PARSED, function () { v.play().catch(function () {}); });
      PL.hls.on(Hls.Events.ERROR, function (_, d) { if (d.fatal) { if (d.type === Hls.ErrorTypes.MEDIA_ERROR) PL.hls.recoverMediaError(); else failed(); } });
      return;
    }
    v.src = url; v.play().catch(function () {});
  }
  function failed() {
    var c = PL.q[PL.i]; if (!c) return;
    // Otras fuentes del mismo título (otra lista o tus addons) antes de rendirse
    if (c.alts && c.alts.length) { var nx = c.alts.shift(); msg('Probando otra fuente…'); attach(splitUrl(nx)); return; }
    msg(PL.live ? 'Este canal no está transmitiendo ahora. Prueba otro con ▲ ▼.' : 'No se pudo reproducir. Prueba otra fuente o más tarde.');
  }
  function msg(t) { $('#pmsg').textContent = t || ''; }
  function fmtT(s) { s = Math.max(0, Math.floor(s || 0)); var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + (m < 10 ? '0' : '') : '') + m + ':' + (x < 10 ? '0' : '') + x; }
  function showBar() {
    var c = PL.q[PL.i] || {}, v = $('#vid'), b = $('#pbar');
    b.innerHTML = '<b>' + esc(c.title || '') + '</b><small>' + esc(c.sub || '') + '</small>' + (PL.live ? '<div class="tm">En vivo · ▲ ▼ cambia de canal · OK pausa</div>' : '<div class="tl"><i style="width:' + (v.duration ? v.currentTime / v.duration * 100 : 0) + '%"></i></div><div class="tm">' + fmtT(v.currentTime) + ' / ' + fmtT(v.duration) + ' · ◀ ▶ 10 s · OK pausa' + (PL.q.length > 1 ? ' · ▼ siguiente' : '') + '</div>');
    b.style.display = 'block'; clearTimeout(PL.barT); PL.barT = setTimeout(function () { b.style.display = 'none'; }, 4000);
  }
  function startPlayer(q, i, live, it, startPos, audio) {
    PL.q = q; PL.i = i; PL.live = live; PL.it = it; PL.on = true; PL.audio = !!audio;
    var p = $('#player'); p.style.display = 'block'; $$('.art', p).forEach(function (x) { x.remove(); });
    if (audio) { var art = document.createElement('div'); art.className = 'art'; if (q[i].art) art.style.backgroundImage = 'url(' + q[i].art + ')'; p.appendChild(art); }
    playIdx(i, startPos || 0);
  }
  function playIdx(i, startPos) {
    PL.i = i; var c = PL.q[i]; if (!c) return; msg('Cargando…');
    var v = $('#vid'), go2 = function (url) { attach(splitUrl(url)); v.onloadedmetadata = function () { if (startPos > 0) try { v.currentTime = startPos; } catch (e) {} }; };
    v.onplaying = function () { msg(''); }; v.onerror = function () { failed(); };
    v.onended = function () { if (PL.i + 1 < PL.q.length) playIdx(PL.i + 1, 0); else stopPlayer(); };
    showBar();
    if (/^stremio:/.test(c.u)) { msg('Buscando enlaces en tus addons…'); stStreams(c.u.slice(8)).then(function (s) { if (!s.length) { msg('Ningún addon dio un enlace directo para este título.'); return; } c.alts = s.slice(1).map(function (x) { return x.u; }); go2(s[0].u); }); }
    else go2(c.u);
    clearInterval(PL.saveT); PL.saveT = setInterval(saveProg, 30000);
  }
  function saveProg() { if (!PL.it || PL.live || PL.audio) return; var v = $('#vid'), c = PL.q[PL.i]; if (v.currentTime > 5) setProgress(PL.it, c && c.ep, v.currentTime, v.duration || 0); }
  function stopPlayer() {
    saveProg(); clearInterval(PL.saveT);
    var v = $('#vid'); try { v.pause(); } catch (e) {}
    if (PL.hls) { try { PL.hls.destroy(); } catch (e) {} PL.hls = null; } if (PL.ts) { try { PL.ts.destroy(); } catch (e) {} PL.ts = null; }
    v.removeAttribute('src'); try { v.load(); } catch (e) {}
    PL.on = false; $('#player').style.display = 'none'; $('#pbar').style.display = 'none'; msg('');
    if (view.n === 'home' || view.n === 'series' || view.n === 'detail') rerenderKeep();
  }
  function playerKey(k) {
    var v = $('#vid');
    if (k === 461 || k === 10009 || k === 27 || k === 8 || k === 413) { stopPlayer(); return true; }
    if (k === 13 || k === 415 || k === 19 || k === 10252) { if (v.paused) v.play().catch(function () {}); else v.pause(); showBar(); return true; }
    if (k === 37 || k === 412) { if (!PL.live) v.currentTime = Math.max(0, v.currentTime - 10); showBar(); return true; }
    if (k === 39 || k === 417) { if (!PL.live) v.currentTime = Math.min(v.duration || 1e9, v.currentTime + 10); showBar(); return true; }
    if (k === 38 || k === 427) { if (PL.live && PL.i > 0) playIdx(PL.i - 1, 0); else showBar(); return true; }
    if (k === 40 || k === 428) { if (PL.i + 1 < PL.q.length) { saveProg(); playIdx(PL.i + 1, 0); } else showBar(); return true; }
    return false;
  }
  function playItem(it, pos) {
    var alts = (it.alt || []).map(function (x) { return x.u; }).filter(function (u) { return u && !/^stremio:/.test(u); });
    startPlayer([{ u: it.u, title: clean(it.n).t, sub: it.g, alts: alts }], 0, false, it, pos || 0);
  }
  function playEpisodes(it, eps, i, pos) { startPlayer(eps.map(function (e) { return { u: e.u, title: clean(it.n).t, sub: 'T' + e.s + ' · E' + e.e + (e.n ? ' · ' + e.n : ''), ep: e }; }), i, false, it, pos || 0); }
  function playLive(it, list) {
    list = list || vis(CAT.groups[0][it.g] || [it]); var i = Math.max(0, list.indexOf(it));
    startPlayer(list.map(function (x) { return { u: x.u, title: x.n, sub: x.g }; }), i, true, null, 0);
  }

  // ---------- Apps oficiales del televisor (YouTube, Twitch) ----------
  function launchApp(lgId, tzId, params, fallbackUrl) {
    try {
      if (window.webOS && webOS.service) {
        webOS.service.request('luna://com.webos.applicationManager', { method: 'launch', parameters: { id: lgId, params: params || {} }, onFailure: function () { if (fallbackUrl) embed(fallbackUrl); } });
        return;
      }
      if (window.tizen && tizen.application) {
        var ac = new tizen.ApplicationControl('http://tizen.org/appcontrol/operation/view', null, null, null, params && params.contentTarget ? [new tizen.ApplicationControlData('PAYLOAD', [JSON.stringify({ values: params.contentTarget })])] : null);
        tizen.application.launchAppControl(ac, tzId, null, function () { if (fallbackUrl) embed(fallbackUrl); });
        return;
      }
    } catch (e) {}
    if (fallbackUrl) embed(fallbackUrl);
  }
  function openYouTube(id, query) {
    var target = id ? 'https://www.youtube.com/tv?v=' + id : 'https://www.youtube.com/tv#/search?q=' + encodeURIComponent(query || '');
    launchApp('youtube.leanback.v4', '111299001912', { contentTarget: id ? 'v=' + id : 'search=' + (query || '') }, id ? 'https://www.youtube.com/embed/' + id + '?autoplay=1' : null);
  }
  /** Reproductor oficial incrustado (Kick, o YouTube si no está su app) */
  function embed(url) {
    layer('<iframe src="' + esc(url) + '" style="width:1700px;height:880px;border:0;border-radius:14px;background:#000" allow="autoplay; fullscreen"></iframe><div style="margin-top:14px">' + f('btn ghost', 'Cerrar', closeLayer, 'ecl') + '</div>');
  }

  // ---------- Música: MiVibra Music Store (lo que publicas) y música libre ----------
  var SONGS = null;
  function loadSongs() {
    if (SONGS) return Promise.resolve(SONGS);
    return getDoc('app/musica').then(function (x) {
      var k = Math.max(1, +x.chunks || 1), first = x.items || [], jobs = [];
      for (var i = 1; i < k; i++) jobs.push(getDoc('app/musica-' + i).then(function (c) { return c.items || []; }));
      return Promise.all(jobs).then(function (r) { SONGS = [].concat.apply(first, r); return SONGS; });
    }).catch(function () { SONGS = S.cfg.musicaExtra || []; return SONGS; });
  }
  function songUrl(s) {
    var u = s.u || '';
    if (s.z || /^mega:|mega\.(nz|co\.nz)\/|mediafire\.com\//i.test(u)) return '';
    var d = u.match(/(?:drive|docs)\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:[^#]*&)?id=)([\w-]{10,})/) || u.match(/drive\.usercontent\.google\.com\/[^?]*\?(?:[^#]*&)?id=([\w-]{10,})/);
    if (d) return 'https://drive.usercontent.google.com/download?id=' + d[1] + '&export=download&confirm=t';
    if (/dropbox\.com\//.test(u)) return u.replace(/[?&]dl=0/, '') + (u.indexOf('?') < 0 ? '?' : '&') + 'raw=1';
    return /^https?:/.test(u) ? u : '';
  }
  SCREENS.music = function (a) {
    var tab = a.tab || 'store';
    var head = '<div class="top"><h1>Música</h1><div class="sp"></div>' + [['store', 'MiVibra Music Store'], ['free', 'Música libre'], ['ytm', 'YouTube Music']].map(function (t) {
      return f('pill' + (tab === t[0] ? ' on' : ''), t[1], function () { if (t[0] === 'ytm') { launchApp('youtube.leanback.v4', '111299001912', { contentTarget: 'https://music.youtube.com' }, null); return; } view.a.tab = t[0]; view.top = 0; rerenderKeep(); }, 'mt' + t[0]); }).join('') + '</div>';
    if (tab === 'free') return head + '<div id="mlist"><p class="mut">Cargando…</p></div>';
    if (!SONGS) return head + '<p class="mut" style="font-size:22px">Cargando canciones…</p>';
    var al = a.al || '', albums = {}, list = SONGS.filter(function (s) { return songUrl(s); });
    list.forEach(function (s) { if (s.al) albums[s.al] = (albums[s.al] || 0) + 1; });
    var shown = list.filter(function (s) { return !al || s.al === al; }), lim = a.lim || 120;
    return head + (list.length ? '<div class="row">' + f('pill' + (!al ? ' on' : ''), 'Todas · ' + list.length, function () { view.a.al = ''; rerenderKeep(); }, 'al_') + Object.keys(albums).slice(0, 60).map(function (x, i) { return f('pill' + (al === x ? ' on' : ''), esc(x), function () { view.a.al = x; view.a.lim = 0; rerenderKeep(); }, 'al' + i); }).join('') + '</div>' : '') +
      (shown.length ? '<div class="grid">' + shown.slice(0, lim).map(function (s, i) { return f('card sq', '<div class="im"' + bgUrl(s.c) + '>' + (s.c ? '' : '♪') + '</div><div class="tx">' + esc(s.t) + '<small>' + esc(s.a || '') + '</small></div>', function () { playSongs(shown, i); }, 'so' + i); }).join('') +
        (shown.length > lim ? f('card sq', '<div class="im">Ver más ›</div>', function () { view.a.lim = lim + 120; rerenderKeep(); }, 'somore') : '') + '</div>' : '<p class="mut" style="font-size:22px">Todavía no hay canciones publicadas que se puedan escuchar aquí (las de MEGA y MediaFire se escuchan en la app de Android).</p>');
  };
  SCREENS.music.after = function (a) {
    if ((a.tab || 'store') === 'store' && !SONGS) loadSongs().then(function () { if (view.n === 'music') rerenderKeep(); });
    if (a.tab === 'free') getJSON('https://api.audius.co').then(function (j) { return (j.data && j.data[0]) || 'https://api.audius.co'; }, function () { return 'https://api.audius.co'; }).then(function (host) {
      return getJSON(host + '/v1/tracks/trending?app_name=MiVibraTV&limit=60').then(function (j) {
        var l = (j.data || []).map(function (t) { return { t: t.title, a: t.user && t.user.name || '', c: t.artwork && (t.artwork['480x480'] || t.artwork['150x150']) || '', url: host + '/v1/tracks/' + t.id + '/stream?app_name=MiVibraTV' }; });
        var b = $('#mlist'); if (b && view.n === 'music') { b.innerHTML = '<h2>Lo más escuchado hoy</h2><div class="grid">' + l.map(function (s, i) { return f('card sq', '<div class="im"' + bgUrl(s.c) + '></div><div class="tx">' + esc(s.t) + '<small>' + esc(s.a) + '</small></div>', function () { startPlayer(l.map(function (x) { return { u: x.url, title: x.t, sub: x.a, art: x.c }; }), i, false, null, 0, true); }, 'fr' + i); }).join('') + '</div>'; }
      });
    }).catch(function () { var b = $('#mlist'); if (b) b.innerHTML = '<p class="mut">No se pudo cargar la música libre.</p>'; });
  };
  function playSongs(list, i) { startPlayer(list.map(function (s) { return { u: songUrl(s), title: s.t, sub: [s.a, s.al].filter(Boolean).join(' · '), art: s.c || '' }; }), i, false, null, 0, true); }

  // ---------- Radio ----------
  SCREENS.radio = function (a) {
    var sc = a.sc == null ? 'CO' : a.sc, tg = a.tg || '';
    var SC = [['CO', 'Colombia'], ['MX', 'México'], ['AR', 'Argentina'], ['ES', 'España'], ['US', 'Estados Unidos'], ['VE', 'Venezuela'], ['PE', 'Perú'], ['CL', 'Chile'], ['EC', 'Ecuador'], ['', 'Todo el mundo']];
    var TG = [['', 'Todas'], ['news', 'Noticias'], ['salsa', 'Salsa'], ['vallenato', 'Vallenato'], ['reggaeton', 'Reggaetón'], ['tropical', 'Tropical'], ['pop', 'Pop'], ['rock', 'Rock'], ['romantic', 'Románticas'], ['christian', 'Cristianas']];
    return '<div class="top"><h1>Radio</h1></div><div class="row">' + SC.map(function (x) { return f('pill' + (sc === x[0] ? ' on' : ''), x[1], function () { view.a.sc = x[0]; view.a.st = null; rerenderKeep(); }, 'rs' + x[0]); }).join('') + '</div>' +
      '<div class="row">' + TG.map(function (x) { return f('pill' + (tg === x[0] ? ' on' : ''), x[1], function () { view.a.tg = x[0]; view.a.st = null; rerenderKeep(); }, 'rt' + x[0]); }).join('') + '</div>' +
      (a.st ? '<div class="grid">' + a.st.map(function (s, i) { return f('card ch', '<div class="im"' + bgUrl(s.favicon) + '>' + (s.favicon ? '' : esc(s.name.slice(0, 20))) + '</div><div class="tx">' + esc(s.name) + '<small>' + esc(s.state || s.country || '') + '</small></div>', function () { startPlayer(a.st.map(function (x) { return { u: x.url_resolved || x.url, title: x.name, sub: 'Radio · ' + (x.state || x.country || ''), art: x.favicon }; }), i, true, null, 0, true); }, 'ra' + i); }).join('') + '</div>' : '<p class="mut" style="font-size:22px">Buscando emisoras…</p>');
  };
  SCREENS.radio.after = function (a) {
    if (a.st) return;
    var sc = a.sc == null ? 'CO' : a.sc, q = '/json/stations/search?hidebroken=true&order=clickcount&reverse=true&limit=120' + (sc ? '&countrycode=' + sc : '') + (a.tg ? '&tag=' + encodeURIComponent(a.tg) : '');
    var hosts = ['https://de1.api.radio-browser.info', 'https://de2.api.radio-browser.info', 'https://fi1.api.radio-browser.info'];
    (function tryH(i) { if (i >= hosts.length) { a.st = []; if (view.a === a) rerenderKeep(); return; }
      getJSON(hosts[i] + q, null, 15000).then(function (l) { var seen = {}; a.st = l.filter(function (s) { var k = (s.name || '').toLowerCase().trim(); if (!k || seen[k]) return false; seen[k] = 1; return true; }); if (view.a === a) rerenderKeep(); }, function () { tryH(i + 1); }); })(0);
  };

  // ---------- Podcast ----------
  SCREENS.podcast = function (a) {
    if (a.show) return '<div class="top"><h1>' + esc(a.show.t) + '</h1></div>' + (a.eps ? (a.eps.length ? '<div class="list">' + a.eps.map(function (e, i) { return f('li', '<i' + bgUrl(e.i || a.show.c) + '></i><div><b>' + esc(e.t) + '</b><small>' + esc(e.d) + '</small></div>', function () { startPlayer(a.eps.map(function (x) { return { u: x.u, title: x.t, sub: a.show.t, art: x.i || a.show.c }; }), i, false, null, 0, true); }, 'pe' + i); }).join('') + '</div>' : '<p class="mut" style="font-size:22px">Este programa no tiene capítulos.</p>') : '<p class="mut" style="font-size:22px">Cargando capítulos…</p>');
    return '<div class="top"><h1>Podcast</h1><div class="sp"></div><input class="f inp" id="pq" data-fid="pq" placeholder="Buscar programas…" value="' + esc(a.q || '') + '" style="min-width:500px">' + f('btn', 'Buscar', function () { view.a.q = $('#pq').value.trim(); view.a.list = null; rerenderKeep(); }, 'pgo') + '</div>' +
      (a.list ? '<div class="grid">' + a.list.map(function (p, i) { return f('card sq', '<div class="im"' + bgUrl(p.c) + '></div><div class="tx">' + esc(p.t) + '<small>' + esc(p.a) + '</small></div>', function () { go('podcast', { show: p }); }, 'po' + i); }).join('') + '</div>' : '<p class="mut" style="font-size:22px">Cargando…</p>');
  };
  SCREENS.podcast.after = function (a) {
    if (a.show) {
      if (a.eps) return;
      var feedP = a.show.feed ? Promise.resolve(a.show.feed) : getJSON('https://itunes.apple.com/lookup?id=' + a.show.id).then(function (j) { return j.results && j.results[0] && j.results[0].feedUrl; });
      feedP.then(function (feed) { return getText(feed); }).then(function (x) {
        var d = new DOMParser().parseFromString(x, 'text/xml'), out = [];
        $$('item', d).slice(0, 200).forEach(function (it) { var en = $('enclosure', it); if (!en) return; var im = it.getElementsByTagName('itunes:image')[0]; out.push({ t: ($('title', it) || {}).textContent || '', d: (($('pubDate', it) || {}).textContent || '').slice(0, 16), u: en.getAttribute('url'), i: im ? im.getAttribute('href') : '' }); });
        a.eps = out; if (view.a === a) rerenderKeep();
      }).catch(function () { a.eps = []; if (view.a === a) rerenderKeep(); });
      return;
    }
    if (a.list) return;
    var q = a.q || '';
    (q ? getJSON('https://itunes.apple.com/search?media=podcast&limit=40&country=co&term=' + encodeURIComponent(q)).then(function (j) { return (j.results || []).filter(function (r) { return r.feedUrl; }).map(function (r) { return { t: r.collectionName, a: r.artistName, c: r.artworkUrl600 || r.artworkUrl100, feed: r.feedUrl }; }); })
      : getJSON('https://rss.applemarketingtools.com/api/v2/co/podcasts/top/50/podcasts.json').then(function (j) { return ((j.feed && j.feed.results) || []).map(function (r) { return { t: r.name, a: r.artistName, c: String(r.artworkUrl100 || '').replace('100x100', '400x400'), id: r.id }; }); })
    ).then(function (l) { a.list = l; if (view.a === a) rerenderKeep(); }, function () { a.list = []; if (view.a === a) rerenderKeep(); });
  };

  // ---------- YouTube, Twitch y Kick ----------
  SCREENS.yt = function (a) {
    var head = '<div class="top"><h1>YouTube</h1><div class="sp"></div><input class="f inp" id="yq" data-fid="yq" placeholder="Buscar en YouTube…" value="' + esc(a.q || '') + '" style="min-width:520px">' + f('btn', 'Buscar', function () { view.a.q = $('#yq').value.trim(); view.a.list = null; rerenderKeep(); }, 'ygo') + f('btn ghost', 'Abrir la app de YouTube', function () { launchApp('youtube.leanback.v4', '111299001912', {}, null); }, 'yapp') + '</div>';
    if (!S.yt) return head + '<p class="mut" style="font-size:22px">Para ver tendencias y buscar aquí, pon la clave de YouTube en Ajustes de la app (celular o Android TV).</p>';
    return head + '<h2>' + (a.q ? 'Resultados para «' + esc(a.q) + '»' : 'Tendencias en Colombia') + '</h2>' + (a.list ? '<div class="grid">' + a.list.map(function (v, i) { return f('card wide', '<div class="im"' + bgUrl(v.th) + '></div><div class="tx">' + esc(v.t) + '<small>' + esc(v.c) + '</small></div>', function () { openYouTube(v.id); }, 'yv' + i); }).join('') + '</div>' : '<p class="mut">Cargando…</p>');
  };
  SCREENS.yt.after = function (a) {
    if (a.list || !S.yt) return;
    var k = encodeURIComponent(S.yt), u = a.q ? 'https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=40&regionCode=CO&q=' + encodeURIComponent(a.q) + '&key=' + k : 'https://www.googleapis.com/youtube/v3/videos?part=snippet&chart=mostPopular&regionCode=CO&maxResults=40&key=' + k;
    getJSON(u).then(function (j) { a.list = (j.items || []).map(function (v) { var s = v.snippet || {}; return { id: typeof v.id === 'string' ? v.id : v.id && v.id.videoId, t: s.title, c: s.channelTitle, th: s.thumbnails && s.thumbnails.medium && s.thumbnails.medium.url }; }).filter(function (v) { return v.id; }); if (view.a === a) rerenderKeep(); }, function (e) { a.list = []; toast('YouTube respondió: ' + e.message); if (view.a === a) rerenderKeep(); });
  };
  var STOK = {};
  function streamLive(tab, es) {
    var id = tab === 'kick' ? S.sk.kickId : S.sk.twitchId, sec = tab === 'kick' ? S.sk.kickSecret : S.sk.twitchSecret;
    if (!id || !sec) return Promise.resolve(null);
    var tk = STOK[tab] && STOK[tab].exp > Date.now() ? Promise.resolve(STOK[tab].v) : postForm(tab === 'kick' ? 'https://id.kick.com/oauth/token' : 'https://id.twitch.tv/oauth2/token', { grant_type: 'client_credentials', client_id: id, client_secret: sec }).then(function (j) { if (!j.access_token) throw new Error('Clave rechazada'); STOK[tab] = { v: j.access_token, exp: Date.now() + ((j.expires_in || 3600) - 120) * 1000 }; return j.access_token; });
    return tk.then(function (t) {
      if (tab === 'kick') return getJSON('https://api.kick.com/public/v1/livestreams?limit=60&sort=viewer_count' + (es ? '&language=es' : ''), { Authorization: 'Bearer ' + t, Accept: 'application/json' }).then(function (j) { return (j.data || []).map(function (s) { return { ch: s.slug || (s.channel && s.channel.slug), t: s.stream_title || '', n: s.username || s.slug, v: s.viewer_count || 0, th: typeof s.thumbnail === 'string' ? s.thumbnail : (s.thumbnail && s.thumbnail.url) || '' }; }).filter(function (x) { return x.ch; }); });
      return getJSON('https://api.twitch.tv/helix/streams?first=60' + (es ? '&language=es' : ''), { 'Client-Id': id, Authorization: 'Bearer ' + t }).then(function (j) { return (j.data || []).map(function (s) { return { ch: s.user_login, t: s.title, n: s.user_name + (s.game_name ? ' · ' + s.game_name : ''), v: s.viewer_count || 0, th: String(s.thumbnail_url || '').replace('{width}', '440').replace('{height}', '248') }; }); });
    });
  }
  function openStream(tab, ch) {
    ch = String(ch || '').trim().toLowerCase().replace(/^@/, '').replace(/^https?:\/\/(www\.)?(twitch\.tv|kick\.com)\//, '').split(/[/?#]/)[0]; if (!ch) return;
    var fv = load('stFavs', {}); fv[tab] = [ch].concat((fv[tab] || []).filter(function (x) { return x !== ch; })).slice(0, 20); save('stFavs', fv);
    if (tab === 'kick') embed('https://player.kick.com/' + encodeURIComponent(ch) + '?autoplay=true&muted=false');
    else embed('https://player.twitch.tv/?channel=' + encodeURIComponent(ch) + '&parent=' + (location.hostname || 'localhost') + '&autoplay=true&muted=false');
  }
  function streamsScreen(tab, a) {
    var name = tab === 'kick' ? 'Kick' : 'Twitch', fv = (load('stFavs', {})[tab] || []), es = a.es !== false;
    return '<div class="top"><h1>' + name + '</h1><div class="sp"></div><input class="f inp" id="chq" data-fid="chq" placeholder="Nombre del canal…" style="min-width:420px">' + f('btn', 'Abrir', function () { openStream(tab, $('#chq').value); }, 'chgo') + '</div>' +
      (fv.length ? '<div class="row"><span class="mut" style="font-size:18px;padding:12px 10px 0 0">Tus canales:</span>' + fv.map(function (c, i) { return f('pill', esc(c), function () { openStream(tab, c); }, 'fc' + i); }).join('') + '</div>' : '') +
      '<div class="row">' + f('pill' + (es ? ' on' : ''), 'Español', function () { view.a.es = true; view.a.list = null; rerenderKeep(); }, 'les') + f('pill' + (!es ? ' on' : ''), 'Todos', function () { view.a.es = false; view.a.list = null; rerenderKeep(); }, 'lall') + '</div>' +
      (a.list === null || a.list === undefined ? '<p class="mut">Buscando canales en vivo…</p>' : a.list === false ? '<p class="mut" style="font-size:20px">Para ver los canales en vivo ahora, pon las claves de ' + name + ' en Ajustes de la app. Puedes abrir cualquier canal escribiendo su nombre.</p>' :
        '<div class="grid">' + a.list.map(function (s, i) { return f('card wide', '<div class="im"' + bgUrl(s.th) + '></div><div class="tx">' + esc(s.t || s.n) + '<small>' + esc(s.n) + ' · ' + fmtN(s.v) + ' viendo</small></div>', function () { openStream(tab, s.ch); }, 'sl' + i); }).join('') + '</div>');
  }
  function streamsAfter(tab, a) { if (a.list !== null && a.list !== undefined) return; streamLive(tab, a.es !== false).then(function (l) { a.list = l === null ? false : l; if (view.a === a) rerenderKeep(); }, function () { a.list = []; if (view.a === a) rerenderKeep(); }); }
  SCREENS.tw = function (a) { return streamsScreen('twitch', a); }; SCREENS.tw.after = function (a) { streamsAfter('twitch', a); };
  SCREENS.kick = function (a) { return streamsScreen('kick', a); }; SCREENS.kick.after = function (a) { streamsAfter('kick', a); };

  // ---------- +18 ----------
  SCREENS.adult = function () {
    if (!(S.adult && Date.now() < S.adultUntil)) return '<div class="center"><h1>+18</h1><p class="mut">Contenido protegido con PIN.</p><div style="margin-top:20px">' + f('btn', 'Ingresar PIN', function () { askAdult(rerenderKeep); }, 'apin') + '</div></div>';
    var html = '<div class="top"><h1>+18</h1></div>', any = false;
    [[1, 'Películas'], [2, 'Series'], [0, 'En vivo']].forEach(function (p) {
      var g = CAT.groups[p[0]]; Object.keys(g).forEach(function (k, i) { var l = g[k].filter(function (it) { return it.a; }); if (l.length) { any = true; html += row(p[1] + ' · ' + k, l, 'ad' + p[0] + '_' + i); } });
    });
    return html + (any ? '' : '<p class="mut" style="font-size:22px">Tus listas no traen categorías para adultos.</p>');
  };
  // Con +18 abierto la ficha y el reproductor sí muestran esos títulos
  var okFor0 = okFor; okFor = function (it) { if (it.a && S.adult && Date.now() < S.adultUntil && view.side === 'adult') return true; return okFor0(it); };

  // ---------- Ajustes ----------
  SCREENS.settings = function () {
    var st = S.lists.map(function (l) { var s = S.status[l.id] || { name: l.name, type: l.type, n: 0 }; return '<div style="display:flex;gap:20px;font-size:19px;padding:6px 0"><b style="width:380px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(s.name || l.name) + '</b><span class="mut" style="width:110px">' + esc(s.type || l.type || 'm3u') + '</span><span style="width:170px;color:' + (s.n ? '#7BE0A0' : '#FFB13D') + '">' + fmtN(s.n || 0) + ' títulos</span><span style="color:' + (s.err ? '#FF8A80' : '#A9AEB8') + '">' + esc(s.err || (s.at ? 'Leída ' + new Date(s.at).toLocaleString() : 'Sin leer')) + '</span></div>'; }).join('');
    return '<div class="top"><h1>Ajustes</h1></div>' +
      '<div class="panel"><h2 style="margin-top:0">Tus listas</h2><p class="mut" style="font-size:18px;margin-bottom:8px">Son las que publicas desde la app (celular o Android TV). Se renuevan solas cada 12 horas.</p>' + (st || '<p class="mut">No tienes listas publicadas.</p>') +
      '<div style="margin-top:14px">' + f('btn', '⟳ Actualizar listas ahora', function () { LOADING = 'Actualizando listas…'; toast('Actualizando listas…'); syncLoad().then(function () { return loadLists(true); }).then(function () { TREND = null; toast('Listas actualizadas'); rerenderKeep(); }); }, 'srel') + '</div></div>' +
      '<div class="panel"><h2 style="margin-top:0">Cuenta</h2><p style="font-size:20px">' + esc(S.user && S.user.email || '') + '</p><p class="mut" style="font-size:18px">Perfiles, Mi lista, Continuar viendo y calificaciones se comparten con la app.</p><div style="margin-top:12px">' +
      f('btn ghost', 'Cambiar de perfil', function () { go('profiles', {}, { replace: true }); }, 'sprof') + f('btn ghost', 'Cerrar sesión', function () { signOut().then(function () { S.user = null; S.prof = null; stack = []; go('login', {}, { replace: true }); }); }, 'sout') + '</div></div>' +
      '<div class="panel"><h2 style="margin-top:0">Esta versión</h2><p class="mut" style="font-size:18px">MiVibra TV para ' + (window.webOS ? 'LG' : window.tizen ? 'Samsung' : 'televisor') + ' · ' + esc(VERSION) + '. Para Perfiles, claves, control parental y +18 usa los ajustes de la app en el celular o Android TV: aquí se reflejan solos.</p></div>';
  };

  // ---------- Arranque ----------
  function afterLogin() {
    view = { n: 'boot' }; render();
    LOADING = 'Sincronizando con tu cuenta…'; render();
    syncLoad().catch(function () {}).then(function () {
      var ps = (S.udoc.profiles || []).filter(function (p) { return p && p.id; }), pid = load('pid', null), p = ps.filter(function (x) { return x.id === pid; })[0];
      var start = function () { if (p && !p.pin) { S.prof = p; view.side = 'home'; go('home', {}, { replace: true, side: 'home' }); } else go('profiles', {}, { replace: true }); };
      LOADING = 'Cargando tus listas…'; render();
      loadLists(false, function () { if (view.n === 'boot') render(); }).then(start, start);
    });
  }
  function boot() {
    // Modo de prueba (solo para revisar la interfaz en un navegador): ?demo
    if (/[?&]demo/.test(location.search)) {
      S.user = { email: 'demo@mivibra' }; S.udoc = { profiles: [{ id: 'a', name: 'Brandon' }, { id: 'b', name: 'Niños', kids: true }] };
      var it = [], gs = ['Acción', 'Comedia', 'Terror', 'Infantil', 'Anime', 'Novelas turcas', 'K-Drama Coreano'];
      for (var i = 0; i < 400; i++) it.push(mk('demo', i % 3, (i % 3 === 0 ? 'Canal ' : 'Título de prueba ') + i + (i % 3 ? ' (' + (2010 + i % 17) + ')' : ''), gs[i % gs.length], '', 'http://example.com/' + i + '.m3u8', i % 3 === 2 ? { id: 's' + i, eps: [{ s: 1, e: 1, n: 'Piloto', u: 'http://example.com/e1.mp4' }, { s: 1, e: 2, n: 'Dos', u: 'http://example.com/e2.mp4' }] } : null));
      index(it); S.prof = S.udoc.profiles[0]; view.side = 'home'; go('home', {}, { replace: true, side: 'home' }); return;
    }
    render();
    authReady().then(function (u) {
      if (!u) { go('login', {}, { replace: true }); return; }
      S.user = u; afterLogin();
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
