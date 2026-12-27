/* MiVibra TV — catálogo: listas M3U y Xtream combinadas, guía EPG, fichas (TMDB/Jikan),
   cine de dominio público, favoritos, historial, progreso y sincronización entre dispositivos. */
(function () {
  'use strict';
  var MV = window.MV, D = window.MVD, RX = D.RX;
  var S = MV.S = {
    prefs: MV.load('prefs', {}),
    lists: MV.load('lists', []),
    profiles: MV.load('profiles', []),
    pid: MV.load('pid', null),
    items: [], byKey: {}, live: [], movies: [], series: [],
    epg: { progs: {}, names: {} },
    loading: false, loadMsg: '',
    adultUntil: 0
  };
  var P = S.prefs;
  var defaults = {
    theme: 'gris', glass: 'mid', anim: true, bgAnim: true, autoTheme: true, audioLang: 'es', subLang: '', xtFormat: 'm3u8',
    tmdbKey: '', ytKey: '', subKey: '', streamKeys: {}, dedupe: true, pruneEmpty: true, latOnly: false, hideUnreleased: true, navOrder: [], navHidden: [], covers: {}, kidsLimit: 60, parentPin: '', adult: null, romRoots: [], romSystem: {}, shader: 'default',
    firebase: '', syncLists: true, updatedAt: 0, deviceName: ''
  };
  Object.keys(defaults).forEach(function (k) { if (P[k] === undefined) P[k] = defaults[k]; });
  // El nuevo predeterminado es "Vidrio gris": quien tenía el naranja de siempre pasa al nuevo una sola vez (se puede volver en Ajustes › Tema)
  if (!P.lookV2) { if (P.theme === 'mv') P.theme = 'gris'; P.lookV2 = 1; MV.save('prefs', P); }
  if (!P.deviceName) P.deviceName = MV.device.tv ? 'TV' : (MV.device.model || 'Celular');

  MV.setPref = function (k, v) { P[k] = v; MV.savePrefs(); };
  MV.savePrefs = function (silent) { P.updatedAt = Date.now(); MV.save('prefs', P); if (!silent) MV.sync.later(); if (MV.acct) MV.acct.changed(); };
  /** ¿Se carga esta lista? Apagada a mano, o es del servicio y el cliente apagó las listas incluidas. */
  MV.provList = function (l) { return !!(l && l.type !== 'file' && !l.own && MV.acct && MV.acct.managed() && !MV.acct.isAdmin()); };
  /** Superadministrador: sus listas compartidas se pueden apagar solo en este equipo (para probar con las de los usuarios). */
  MV.myOff = function () { try { return localStorage.getItem('mv:myOff') === '1'; } catch (e) { return false; } };
  MV.adminShared = function (l) { return !!(l && l.type !== 'file' && !l.own && MV.acct && MV.acct.isAdmin()); };
  /** Prueba del súper administrador: solo las listas que él activa en ESTE equipo (null = sin prueba). Tus usuarios no notan nada. */
  MV.testOn = function () { try { var v = localStorage.getItem('mv:testOn'); return v ? JSON.parse(v) : null; } catch (e) { return null; } };
  MV.setTestOn = function (arr) { try { if (arr) localStorage.setItem('mv:testOn', JSON.stringify(arr)); else localStorage.removeItem('mv:testOn'); } catch (e) {} };
  MV.listOn = function (l) {
    var T = MV.testOn(); if (T) return T.indexOf(l.id) >= 0;
    return l.enabled !== false && !(S.prefs.provOff && MV.provList(l)) && !(MV.myOff() && MV.adminShared(l));
  };
  MV.saveLists = function () { MV.save('lists', S.lists); MV.sync.later(); if (MV.acct) MV.acct.changed(); };
  /** Listas borradas: se recuerdan (id → fecha) para que se borren también en los otros equipos y no vuelvan a aparecer. */
  MV.listTombs = function () { return MV.load('listsDel', {}) || {}; };
  MV.addTombs = function (ids) {
    var t = MV.listTombs(), now = Date.now();
    ids.forEach(function (id) { if (id) t[id] = now; });
    // Se guardan 90 días
    Object.keys(t).forEach(function (k) { if (now - t[k] > 90 * 864e5) delete t[k]; });
    MV.save('listsDel', t);
  };
  MV.mergeTombs = function (remote) {
    if (!remote || typeof remote !== 'object') return false;
    var t = MV.listTombs(), changed = false;
    Object.keys(remote).forEach(function (k) { if (!t[k] || t[k] < remote[k]) { t[k] = remote[k]; changed = true; } });
    if (changed) MV.save('listsDel', t);
    return changed;
  };
  /** Ajustes que cambian qué contenido se ve: viajan con la cuenta para que todos los equipos muestren lo mismo. */
  MV.CONTENT_PREFS = ['latOnly', 'stOnlyLinked', 'hideUnreleased', 'dedupe', 'pruneEmpty', 'stPref', 'stAutoRefresh', 'xtFormat'];
  MV.saveProfiles = function () { MV.save('profiles', S.profiles); MV.sync.later(); };

  // ---------- Perfiles y datos por perfil ----------
  MV.profile = function () { return S.profiles.find(function (p) { return p.id === S.pid; }) || null; };
  MV.isKids = function () { var p = MV.profile(); return !!(p && p.kids); };
  MV.pdata = function (pid) {
    pid = pid || S.pid || 'default';
    var d = MV.load('pdata:' + pid, null);
    if (!d) d = { favs: {}, history: [], progress: {}, updatedAt: 0 };
    return d;
  };
  MV.savePdata = function (d, pid) { d.updatedAt = Date.now(); MV.save('pdata:' + (pid || S.pid || 'default'), d); MV.sync.later(); };
  MV.adultOk = function () { return !MV.isKids() && S.adultUntil > Date.now(); };

  // Géneros aprendidos de las fichas (TMDB/Jikan), para clasificar mejor la próxima vez
  // Solo los géneros que dice TMDB/MyAnimeList (no los deducidos del nombre de la categoría)
  var GCACHE = MV.load('gcache2', {});
  // Plataforma real de cada título según TMDB (dónde se ve en Colombia por suscripción): manda sobre la categoría de la lista
  var PCACHE = MV.load('pcache1', {}), PCN = Object.keys(PCACHE).length;
  MV.provKnown = function (key) { return !!PCACHE[key]; };
  MV.learnProv = function (item, provs) {
    if (!item || !item.key || item.type === 'live' || !provs) return;
    var id = '';
    for (var i = 0; i < provs.length && !id; i++) id = D.platformOf(provs[i]);
    if (PCACHE[item.key] === (id || '-')) return;
    PCACHE[item.key] = id || '-';
    if (id) item.platform = id;
    if (++PCN > 12000) { var k = Object.keys(PCACHE); k.slice(0, k.length - 10000).forEach(function (x) { delete PCACHE[x]; }); PCN = 10000; }
    // Se guarda cuando no estás moviéndote por la app (guardar miles de títulos de golpe trababa la navegación)
    clearTimeout(MV._pcT); MV._pcT = setTimeout(function sv() {
      if (Date.now() - (MV._lastKey || 0) < 4000 || Date.now() - (MV._lastTouch || 0) < 4000 || MV.playing) { MV._pcT = setTimeout(sv, 3000); return; }
      MV.save('pcache1', PCACHE);
    }, 8000);
  };
  // Edad recomendada aprendida de TMDB (certificación) o MyAnimeList (rating): 0 = todo público, 7 = niños
  var AGES = MV.load('ages', {});
  var NOT_FOR_KIDS = ['terror', 'suspenso', 'crimen', 'belico'];
  /** ¿Lo puede ver un perfil infantil? Canales: categoría infantil. Películas y series: solo con edad de TMDB de 0 a 7 años
      (y que sean infantiles o familiares). Sin anime. */
  /** Categorías de tus listas que el adulto marcó como infantiles (Ajustes › Control parental). */
  function kidsGroup(i) { var kg = P.kidsGroups || []; return kg.length && i.group && kg.indexOf(MV.noEmoji(i.group)) >= 0; }
  MV.kidsGroupOf = kidsGroup;
  MV.kidsOk = function (i) {
    if (i.adult) return false;
    if (kidsGroup(i)) return !(i.age != null && i.age > 13);   // lo eligió el adulto: solo se excluye lo que la ficha dice que es para mayores
    if (i.type === 'live') return !!(i.kids || (RX.kidsName && RX.kidsName.test(i.name || '')));
    if (i.doc) return false;
    var bad = (i.genres || []).some(function (g) { return NOT_FOR_KIDS.indexOf(g) >= 0; });
    if (bad) return false;
    // Anime: solo el que tu lista pone en una categoría infantil y es apto (Pokémon, Doraemon…)
    if (i.anime) return !!i.kids && (i.age == null || i.age <= 10);
    if (i.age == null) return !!(i.kids || i.learnedKids || i.platform === 'disney' || i.animated);
    // Animación (no anime) hasta 13 años; lo que tu lista marca como infantil, hasta 10; lo demás infantil/familiar, hasta 7
    if (i.animated && i.age <= 13) return true;
    if (i.kids && i.age <= 10) return true;
    return i.age <= 7 && !!(i.platform === 'disney' || i.learnedKids);
  };
  var ANIM = MV.load('animated', {});
  MV.hasLearned = function (key) { return !!GCACHE[key]; };
  // Año según TMDB (manda sobre el de la lista)
  var YEARS = MV.load('tmdbYears', {}), DATES = MV.load('tmdbDates', {});
  // Ficha de TMDB de cada título: dos títulos con la misma ficha son la misma película aunque se llamen distinto ("Animales" = "Animals")
  var TIDS = MV.load('tmdbIds', {});
  MV.learnTid = function (item, tid) {
    if (!tid || !item || !item.key || item.type === 'live' || TIDS[item.key] === tid) return;
    TIDS[item.key] = tid; item.tid = tid;
    var tk = Object.keys(TIDS); if (tk.length > 30000) delete TIDS[tk[0]];
    MV.save('tmdbIds', TIDS);
    // Si ya hay otro título con esa ficha, se vuelven a combinar las listas (con calma, sin trabar la navegación)
    if (S.byTid && S.byTid[tid] && S.byTid[tid] !== item && S.byTid[tid].key !== item.key) MV.redupeLater();
  };
  MV.learnGenres = function (item, names, age, year, date) {
    // Fecha de estreno (para ordenar Estrenos del más reciente al más antiguo)
    if (date && item.key && item.type !== 'live' && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      item.rdate = date;
      if (DATES[item.key] !== date) { DATES[item.key] = date; var dk = Object.keys(DATES); if (dk.length > 20000) delete DATES[dk[0]]; MV.save('tmdbDates', DATES); }
    }
    if (year && item.key && item.type !== 'live' && +year >= 1900) {
      item.year = String(year);
      if (YEARS[item.key] !== item.year) { YEARS[item.key] = item.year; var yk = Object.keys(YEARS); if (yk.length > 20000) delete YEARS[yk[0]]; MV.save('tmdbYears', YEARS); }
    }
    if (age != null && item.key) {
      item.age = age;
      if (AGES[item.key] !== age) { AGES[item.key] = age; var ak = Object.keys(AGES); if (ak.length > 8000) delete AGES[ak[0]]; MV.save('ages', AGES); }
    }
    if (item.key && /animaci[oó]n|animation/i.test((names || []).join(' ')) && !ANIM[item.key]) {
      item.animated = true; ANIM[item.key] = 1;
      var nk = Object.keys(ANIM); if (nk.length > 8000) delete ANIM[nk[0]];
      MV.save('animated', ANIM);
    }
    // Géneros en el orden de TMDB (el primero es el principal y define la categoría)
    var ids = [];
    (names || []).forEach(function (n) { D.classifyGenres(n).forEach(function (x) { if (ids.indexOf(x) < 0) ids.push(x); }); });
    if (ids.some(function (x) { return NOT_FOR_KIDS.indexOf(x) >= 0; })) item.kids = false;
    if (ids.indexOf('infantil') >= 0) item.learnedKids = true;
    if (ids.indexOf('documental') >= 0) item.kids = false;
    if (!ids.length) return;
    // Estricto: con ficha, los géneros son los de TMDB (no los adivinados por el nombre o la categoría de la lista)
    item.genres = ids.slice(0, 6); item.tmdbG = true;
    GCACHE[item.key] = ids.slice(0, 6);
    if (item.type !== 'live' && ids.indexOf('documental') >= 0) item.doc = true;
    var keys = Object.keys(GCACHE); if (keys.length > 20000) delete GCACHE[keys[0]];
    MV.save('gcache2', GCACHE);
  };
  MV.genresOf = function (arr) {
    var m = {};
    arr.forEach(function (i) { (i.genres || []).forEach(function (g) { m[g] = (m[g] || 0) + 1; }); });
    return Object.keys(m).sort(function (a, b) { return m[b] - m[a]; }).map(function (g) { return { id: g, name: D.genreName(g), count: m[g] }; });
  };

  // ---------- Lectura de listas M3U ----------
  function attr(line, name) {
    var m = line.match(new RegExp(name + '="([^"]*)"', 'i'));
    return m ? m[1].trim() : '';
  }
  function splitHeaders(url) {
    // Formato Kodi: url|User-Agent=xxx&Referer=yyy
    var out = { url: url, ua: '', ref: '' };
    var i = url.indexOf('|');
    if (i > 0) {
      out.url = url.slice(0, i);
      url.slice(i + 1).split('&').forEach(function (kv) {
        var p = kv.split('='); var k = (p[0] || '').toLowerCase(); var v = decodeURIComponent(p.slice(1).join('=') || '');
        if (k === 'user-agent') out.ua = v; if (k === 'referer' || k === 'referrer') out.ref = v;
      });
    }
    return out;
  }
  var VIDEO_EXT = /\.(mp4|mkv|avi|m4v|mov|webm|wmv|flv|mpg|mpeg)(\?|$)/i;

  MV.parseM3U = function (text, list) {
    var lines = text.split(/\r?\n/);
    var out = [], cur = null, group = '', ua = '', ref = '', epgUrl = '';
    for (var i = 0; i < lines.length; i++) {
      var l = lines[i].trim();
      if (!l) continue;
      if (l.indexOf('#EXTM3U') === 0) {
        epgUrl = attr(l, 'x-tvg-url') || attr(l, 'url-tvg') || attr(l, 'tvg-url');
        continue;
      }
      if (l.indexOf('#EXTINF') === 0) {
        var comma = l.lastIndexOf('",'), name;
        var c2 = l.indexOf(',', comma > 0 ? comma + 1 : 0);
        name = c2 >= 0 ? l.slice(c2 + 1).trim() : '';
        cur = {
          name: name || attr(l, 'tvg-name') || 'Sin nombre',
          tvg: attr(l, 'tvg-id'), logo: attr(l, 'tvg-logo'), group: attr(l, 'group-title'),
          num: attr(l, 'tvg-chno'), catchup: attr(l, 'catchup'), country: attr(l, 'tvg-country')
        };
        group = ''; ua = ''; ref = '';
        continue;
      }
      if (l.indexOf('#EXTGRP:') === 0) { group = l.slice(8).trim(); continue; }
      if (l.indexOf('#EXTVLCOPT:') === 0) {
        var o = l.slice(11);
        if (/^http-user-agent=/i.test(o)) ua = o.split('=').slice(1).join('=');
        if (/^http-referr?er=/i.test(o)) ref = o.split('=').slice(1).join('=');
        continue;
      }
      if (l[0] === '#') continue;
      if (!cur) cur = { name: l.split('/').pop(), tvg: '', logo: '', group: '' };
      var h = splitHeaders(l);
      cur.url = h.url; cur.ua = h.ua || ua; cur.ref = h.ref || ref;
      if (!cur.group) cur.group = group || 'Sin categoría';
      out.push(cur); cur = null;
    }
    if (list && epgUrl && !list.epg) { list.epg = epgUrl.split(',')[0].trim(); list.epgAuto = true; }
    return out;
  };

  /** Listas W3U (formato JSON de Wiseplay): grupos con "stations" y subgrupos; un grupo puede apuntar a otra lista W3U por "url". */
  function isW3U(text) { var t = String(text || '').replace(/^﻿/, '').trim(); return (t[0] === '{' || t[0] === '[') && /"(stations|groups)"\s*:/.test(t.slice(0, 200000)); }
  MV.isW3U = isW3U;
  function jsonLoose(text) {
    var t = String(text || '').replace(/^﻿/, '').trim();
    try { return JSON.parse(t); } catch (e) {}
    // Algunas listas traen comas sobrantes o comentarios /* */
    t = t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/,\s*([}\]])/g, '$1');
    return JSON.parse(t);
  }
  MV.parseW3U = function (text, list) {
    var out = [], fetched = 0, MAX_SUB = 40;
    function hdr(o, k) { var h = o.headers || {}; return o[k] || h[k] || h[k.toLowerCase()] || ''; }
    function station(st, group) {
      if (!st || typeof st !== 'object') return;
      var url = st.url || st.link || st.stream || '';
      if (!url || typeof url !== 'string' || st.embed === true || st.isHost === true) return;   // páginas web o servidores que no son video directo
      var h = splitHeaders(url.trim());
      out.push({
        name: String(st.name || st.title || 'Sin nombre').trim(), tvg: st.epgId || st.tvg || '', logo: st.image || st.logo || st.icon || '',
        group: group || 'Sin categoría', num: '', catchup: '', country: '',
        url: h.url, ua: h.ua || hdr(st, 'userAgent') || hdr(st, 'User-Agent'), ref: h.ref || hdr(st, 'referer') || hdr(st, 'Referer')
      });
    }
    function walk(node, group, depth) {
      if (!node || depth > 4) return Promise.resolve();
      if (Array.isArray(node)) return node.reduce(function (p, n) { return p.then(function () { return walk(n, group, depth); }); }, Promise.resolve());
      var name = String(node.name || '').trim(), g = group && name ? group + ' · ' + name : (name || group);
      if (depth === 0) g = group || '';
      (node.stations || []).forEach(function (st) { station(st, g || name); });
      if (Array.isArray(node.items)) node.items.forEach(function (st) { if (st && st.url && !st.stations && !st.groups) station(st, g || name); });
      var p = walk(node.groups || [], depth === 0 ? '' : g, depth + 1);
      // Grupo que apunta a otra lista W3U
      if (depth > 0 && node.url && !node.stations && !node.groups && fetched < MAX_SUB && /^https?:/i.test(node.url)) {
        fetched++;
        p = p.then(function () {
          return MV.getBig(node.url).then(function (txt) { if (isW3U(txt)) return walk(jsonLoose(txt), g, depth + 1); if (/#EXTINF/i.test(txt)) MV.parseM3U(txt).forEach(function (e) { e.group = g + (e.group && e.group !== 'Sin categoría' ? ' · ' + e.group : ''); out.push(e); }); }).catch(function () {});
        });
      }
      return p;
    }
    var root;
    try { root = jsonLoose(text); } catch (e) { return Promise.reject(new Error('La lista W3U está dañada (no es un JSON válido)')); }
    if (list && root && root.epg && !list.epg) { list.epg = String(root.epg); list.epgAuto = true; }
    return walk(root, '', 0).then(function () { return out; });
  };
  /** Lee una lista en cualquier formato soportado (M3U o W3U). */
  MV.parseAnyList = function (text, list) {
    if (isW3U(text)) return MV.parseW3U(text, list);
    return Promise.resolve(MV.parseM3U(text || '', list));
  };

  // Pistas de que una entrada es un canal en vivo aunque su enlace termine en .mp4/.flv
  var LIVE_HINT = /\b(live|en vivo|tv|television|televisi[oó]n|channel|canal|news|noticias|radio|web|24\/7|24h|fm)\b|\(\d{3,4}[pi]\)|\[(geo|not 24\/7)/i;
  // Libros, mangas, cómics y revistas que traen algunas listas (PDF, EPUB, CBZ/CBR/CB7)
  var BOOK_EXT = /\.(pdf|epub|cbz|cbr|cb7)(\?|#|$)/i;
  var BOOK_GROUP = /\b(libros?|books?|e-?books?|mangas?|manhwas?|manhuas?|webtoons?|c[oó]mics?|comix|historietas?|novelas? gr[aá]ficas?|revistas?|magazines?|lectura)\b/i;
  function bookKind(e) {
    var g = (e.group || '') + ' ' + (e.name || '');
    if (/manga|manhwa|manhua|webtoon/i.test(g)) return 'manga';
    if (/c[oó]mic|comix|historieta|novela gr[aá]fica/i.test(g) || /\.(cbz|cbr|cb7)(\?|#|$)/i.test(e.url || '')) return 'comic';
    if (/revista|magazine/i.test(g)) return 'revista';
    return 'libro';
  }
  MV.BOOK_EXT = BOOK_EXT;
  function classify(e, liveList) {
    var u = e.url || '', g = (e.group || '') + ' ' + e.name;
    if (BOOK_EXT.test(u) || (BOOK_GROUP.test(e.group || '') && /\.(zip|rar|7z)(\?|#|$)/i.test(u))) return 'book';
    if (/\/movie\//i.test(u)) return 'movie';
    if (/\/series\//i.test(u)) return 'episode';
    var isFile = VIDEO_EXT.test(u);
    if (!isFile) return 'live';
    if (RX.episode.test(e.name)) return 'episode';
    var titled = /\((19|20)\d{2}\)/.test(e.name);
    // Canal: tiene id de guía, país o pistas de TV; o la lista es casi toda de canales (ej. iptv-org: "Movies" = canales de cine)
    if (!titled && (e.tvg || e.country || e.num || LIVE_HINT.test(g) || liveList)) return 'live';
    if (RX.series.test(e.group) && !RX.movie.test(e.group)) return 'episode';
    // Anime, doramas, docuseries, realities…: capítulos numerados al final ("Naruto 045", "Serie - 3")
    if (/\b(animes?|doramas?|k-?dramas?|c-?dramas?|docu-?series|realities|reality|caricaturas|dibujos animados|telenovelas?|novelas?)\b/i.test(e.group || '') && /\D[\s\-–_#.]+\d{1,4}\s*$/.test(e.name) && !/\b(19|20)\d{2}\s*$/.test(e.name)) return 'episode';
    return 'movie';
  }
  // Sin emojis en nombres, categorías y tipos que traen las listas ("⭐Acción ⭐", "🔴 EN VIVO"…)
  var EMOJI = /[\uD83C-\uDBFF][\uDC00-\uDFFF]|[\u2600-\u27BF\u2B50\u2B55\uFE0F\u200D\u20E3]/g;
  MV.noEmoji = function (s) { return String(s == null ? '' : s).replace(EMOJI, ' ').replace(/\s{2,}/g, ' ').replace(/^[\s|·\-–:]+|[\s|·\-–:]+$/g, '').trim(); };
  var ADULT_NAME = /(xxx|porn|hentai|brazzers|onlyfans|nsfw|\bmilf\b|xvideos|xhamster|spankbang|redtube|youporn|eporner|chaturbate|stripchat|bongacams|camsoda|\bx-?rated|playboy tv|venus tv|sextreme|private spice|hustler tv|penthouse tv|dorcel tv|redlight)/i;
  var ADULT_CODE = /^\s*(fc2[- ]?ppv[- ]?\d+|[a-z]{2,6}-\d{3,5}|\d{6,})(\s*(\(\d{4}\))?\s*)$/i;
  var LN = {}, LNat = 0;
  function listaNombre(id) {
    if (Date.now() - LNat > 5000) { LN = {}; (S.lists || []).forEach(function (l) { if (l) LN[l.id] = (l.name || '') + ' ' + (l.url || ''); }); LNat = Date.now(); }
    return LN[id] || '';
  }
  function tags(o) {
    // Addons de Stremio: español (si ya se tradujo) y categoría de la app según el género, también en lo guardado de antes
    if (o.st && MV.stFix) MV.stFix(o);
    if (o.name) o.name = MV.noEmoji(o.name) || o.name;
    if (o.group) o.group = MV.noEmoji(o.group);
    if (o.genre) o.genre = MV.noEmoji(o.genre);
    var g = (o.group || '') + ' ' + (o.name || '');
    // Addons: el nombre del addon y su catálogo también cuentan (K-Drama, anime, Netflix…), aunque la categoría sea el género
    var gs = o.st && o.src ? g + ' ' + o.src : g;
    o.kids = !RX.notKids.test(g) && !RX.adult.test(g) && (RX.kids.test(o.group || '') || RX.kidsName.test(o.name || ''));
    if (AGES[o.key] != null) o.age = AGES[o.key];
    if (ANIM[o.key]) o.animated = true;
    if (TIDS[o.key]) o.tid = TIDS[o.key];
    o.kdrama = RX.kdrama.test(gs);
    // Novela: por la categoría, el addon o el género (no por el título); los canales en vivo no
    // Novela segura: lo dice la categoría de la lista o el addon. Si solo lo dice el género (TMDB), sale en Novelas y también sigue en Series
    var nvCat = RX.novela.test((o.group || '') + ' ' + (o.st ? (o.src || '') : ''));
    o.novela = o.type !== 'live' && !o.adult && (nvCat || RX.novela.test(o.genre || ''));
    o.novelaAuto = o.novela && !nvCat;
    o.anime = RX.anime.test(gs) && !(o.st && o.kdrama && !/^Anime/.test(o.group || ''));
    // Filtro inteligente: telenovelas conocidas (colombianas, mexicanas, turcas…) que llegan como serie se pasan a Novelas
    if (!o.novela && o.type === 'series' && !o.adult && !o.anime && D.isNovelaTitle) {
      var gt = (o.genre || '') + ' ' + (o.group || '');
      if (D.isNovelaTitle(MV.norm(o.name), gt) || (o.orig && D.isNovelaTitle(MV.norm(o.orig), gt))) { o.novela = true; o.novelaAuto = false; o.novelaTitle = true; }
    }
    o.platform = D.platformOf(o.group || '') || (o.st && o.src ? D.platformOf(o.src) : '') || (o.type !== 'live' ? D.platformOf(o.name || '') : '');
    // (Antes todo el anime iba a Crunchyroll; ahora en Crunchyroll solo lo que es de Crunchyroll y el resto queda en Anime)
    if (o.platform === 'viki' && !o.anime) o.kdrama = o.kdrama || /drama|corea|korea/i.test(g);
    // Documental solo si la categoría lo dice claramente (no "Ciencia ficción", "Historia" o "Animales fantásticos")
    o.doc = (RX.doc.test(o.group || '') && !RX.notDoc.test(o.group || '')) || /\bdocumental\b|\bdocumentary\b/i.test(o.name || '');
    // +18: en películas y series solo cuenta la CATEGORÍA (títulos como "xXx", "Vida adulta" o "MaXXXine" no son +18)
    // Addons: el nombre del addon/catálogo también cuenta (su categoría ahora es el género y ya no dice "+18")
    o.adult = o.type === 'live' ? RX.adult.test(g) : RX.adult.test((o.group || '') + (o.st ? ' ' + (o.src || '') : ''));
    // Igual que en la versión nativa de TV: lista o addon con nombre +18 (todo lo suyo), títulos +18 y
    // códigos de videos para adultos (SIRO-5347, FC2-PPV-…) aunque la categoría se llame «Popular» o «Japón»
    if (!o.adult && o.list) { var ln = listaNombre(o.list); if (ln && RX.adult.test(ln)) o.adult = true; }
    if (!o.adult && o.type !== 'live' && (ADULT_NAME.test(o.name || '') || ADULT_CODE.test(o.orig || o.name || ''))) o.adult = true;
    if (o.adult) o.kids = false;
    if (o.type === 'live') o.country = D.countryOf(o);
    o.lang = o.langFixed || D.langOf(o);
    if (o.type !== 'live' || o.doc || o.kids) {
      var gtxt = g + ' ' + (o.genre || '');
      o.genres = D.classifyGenres(gtxt);
      if (o.kids && o.genres.indexOf('infantil') < 0) o.genres.push('infantil');
      if (o.doc && o.genres.indexOf('documental') < 0) o.genres.push('documental');
      if (o.type !== 'live' && PCACHE[o.key] && PCACHE[o.key] !== '-') o.platform = PCACHE[o.key];
      var learned = GCACHE[o.key];
      if (learned && o.type !== 'live') { o.genres = learned.slice(); o.tmdbG = true; }   // TMDB manda
      if (o.type !== 'live' && YEARS[o.key]) o.year = YEARS[o.key];
      if (o.type !== 'live' && DATES[o.key]) o.rdate = DATES[o.key];
      if (learned) {
        // Lo que dice TMDB manda: documental si su género es Documental
        if (o.type !== 'live' && learned.indexOf('documental') >= 0) o.doc = true;
        if (learned.some(function (x) { return NOT_FOR_KIDS.indexOf(x) >= 0; })) o.kids = false;
        if (learned.indexOf('infantil') >= 0) o.learnedKids = true;
      }
    }
    return o;
  }
  function showName(name) {
    var str = String(name), m = str.match(RX.episode);
    // Se corta en la marca del capítulo ("Serie S01E02 - Título del capítulo" → "Serie")
    if (m && m.index > 2) str = str.slice(0, m.index); else str = str.replace(RX.episode, '');
    return str.replace(/\[[^\]]*\]/g, ' ').replace(/[-–|:.,]\s*$/, '').replace(/\s{2,}/g, ' ').trim() || name;
  }

  /** Convierte las entradas de una lista en canales, películas y series. */
  function buildFromM3U(entries, list) {
    var res = [], seriesMap = {};
    var streams = entries.filter(function (e) { return !VIDEO_EXT.test(e.url || '') && !/\/(movie|series)\//i.test(e.url || ''); }).length;
    var liveList = entries.length > 0 && streams / entries.length >= 0.6;
    // En pedazos (cede el control cada ~24 ms): con listas de cientos de miles, hacerlo de un golpe congelaba
    // la app varios segundos en TV (al agregar, quitar o encender una lista)
    return chunked([entries], function (e) {
      var t = classify(e, liveList);
      if (t === 'episode') {
        var m = e.name.match(RX.episode) || [], sn, tn = null;
        // Sin marca de capítulo pero en una categoría de series: "Serie 03" / "Serie - 3" → capítulo 3 de "Serie"
        if (!m.length && !/\b(19|20)\d{2}\s*$/.test(e.name)) tn = String(e.name).match(/^(.*?\D)[\s\-–_#.]+(\d{1,4})\s*$/);
        sn = tn ? tn[1].replace(/[-–|:.,\s]+$/, '').trim() : showName(e.name);
        var sk = 'series:' + MV.norm(sn);
        var s = seriesMap[sk];
        if (!s) { s = seriesMap[sk] = tags({ key: sk, type: 'series', name: sn, poster: e.logo, group: e.group, list: list.id, episodes: [] }); res.push(s); }
        s.episodes.push({ season: +(m[1] || m[3] || m[5] || 1), ep: +(m[2] || m[4] || m[6] || m[7] || (tn && tn[2]) || s.episodes.length + 1), title: MV.noEmoji(e.name), url: e.url, ua: e.ua, ref: e.ref });
      } else if (t === 'book') {
        var fx = (String(e.url).split(/[?#]/)[0].match(/\.(\w{2,4})$/) || ['', ''])[1].toLowerCase();
        res.push({ key: 'book:' + MV.norm(e.name) + ':' + MV.hash(e.url), type: 'book', name: MV.noEmoji(e.name) || e.name, poster: e.logo, group: MV.noEmoji(e.group || ''), url: e.url, ua: e.ua, ref: e.ref, list: list.id, fmt: fx, kind: bookKind(e) });
      } else if (t === 'movie') {
        var y = (e.name.match(/\((19|20)\d{2}\)/) || [''])[0].replace(/[()]/g, '');
        res.push(tags({ key: 'movie:' + MV.norm(e.name), type: 'movie', name: e.name, poster: e.logo, group: e.group, url: e.url, ua: e.ua, ref: e.ref, year: y, list: list.id }));
      } else {
        res.push(tags({ key: 'live:' + (e.tvg ? e.tvg.toLowerCase() : MV.norm(e.name)), type: 'live', name: e.name, logo: e.logo, group: e.group, tvg: e.tvg, tc: e.country, num: e.num, url: e.url, ua: e.ua, ref: e.ref, list: list.id }));
      }
    }).then(function () { return res; });
  }

  // ---------- Xtream Codes ----------
  /** Solo protocolo, servidor y puerto: acepta que peguen http://srv:8080/get.php?… o …/player_api.php */
  function cleanHost(h) {
    h = String(h || '').trim().replace(/\s+/g, '');
    if (!/^https?:\/\//i.test(h)) h = 'http://' + h;
    return h.replace(/[?#].*$/, '').replace(/\/(get|player_api|xmltv|panel_api)\.php.*$/i, '').replace(/\/c\/?$/i, '').replace(/\/+$/, '');
  }
  /** Servidor sin /get.php ni parámetros (conserva la carpeta si la tiene: http://srv.com/iptv) */
  function xtBase(list) { return cleanHost(list.host); }
  /** Enlace de Xtream guardado con un usuario/clave o servidor viejo (por ejemplo, en un TV con el catálogo guardado de antes):
   *  se arma con los datos actuales de la lista. Así no sale "401" cuando la cuenta cambió de clave o de servidor. */
  MV.xtFresh = function (url) {
    var m = /^(https?:\/\/[^\/]+)(\/(?:movie|series|live))\/([^\/]+)\/([^\/]+)\/([^\/]+)$/i.exec(String(url || '')); if (!m) return url;
    var xs = (S.lists || []).filter(function (l) { return l && l.type === 'xtream' && l.user && l.pass && l.host; });
    var host = m[1].toLowerCase(), u = m[3]; try { u = decodeURIComponent(u); } catch (e) {}
    var same = function (l) { return xtBase(l).toLowerCase() === host; };
    // Solo la misma cuenta (mismo usuario): nunca se cambia por otra cuenta del mismo servidor (eso daba 401/403)
    var l = xs.filter(function (l) { return same(l) && l.user === u; })[0] || xs.filter(function (l) { return l.user === u; })[0];
    if (!l) return url;
    var nu = xtBase(l) + m[2] + '/' + encodeURIComponent(l.user) + '/' + encodeURIComponent(l.pass) + '/' + m[5];
    return nu;
  };
  function xtHdr(list) { return list.ua ? { 'User-Agent': list.ua } : null; }
  function xtGet(list, action, extra, big) {
    // Pedidos chicos al reproducir (capítulos de una serie, ficha): vía rápida, sin esperar a que terminen de bajar las listas
    if (!big && /^get_(series|vod)_info$/.test(action || '') && MV.getSmallJSON) return MV.getSmallJSON(xtApi(list, action, extra), xtHdr(list));
    return MV.getJSON(xtApi(list, action, extra), xtHdr(list), big);
  }
  function xtApi(list, action, extra) {
    return xtBase(list) + '/player_api.php?username=' + encodeURIComponent(list.user) + '&password=' + encodeURIComponent(list.pass) + (action ? '&action=' + action : '') + (extra || '');
  }
  /** Inicia sesión probando también como reproductores conocidos (algunos servidores bloquean apps desconocidas). */
  MV.xtLogin = function (list) {
    list.user = String(list.user || '').trim(); list.pass = String(list.pass || '').trim();
    // Direcciones a probar: tal cual (con carpeta), solo servidor:puerto y el otro protocolo (http/https)
    var given = cleanHost(list.host), origin = (given.match(/^(https?:\/\/[^\/]+)/i) || [given])[0];
    var bases = [given, origin, given.replace(/^http:/i, 'https:'), given.replace(/^https:/i, 'http:')].filter(function (b, k, a) { return a.indexOf(b) === k; });
    var agents = ['', 'IPTVSmartersPro', 'VLC/3.0.20 LibVLC/3.0.20'], combos = [];
    bases.forEach(function (b) { agents.forEach(function (a) { combos.push([b, a]); }); });
    var i = 0, lastErr = null, saw404 = false;
    function attempt() {
      if (i >= combos.length) {
        if (saw404) throw new Error('No encontré el servicio Xtream en ese servidor (404). Revisa que sea la dirección y el puerto para apps tipo IPTV Smarters. Si tu proveedor te dio un enlace .m3u, agrégalo en la pestaña Enlace M3U; los portales MAC (Stalker) no son compatibles.');
        throw lastErr || new Error('No se pudo conectar al servidor');
      }
      var ua = combos[i][1]; list.host = combos[i][0]; i++;
      return MV.getText(xtApi(list, ''), ua ? { 'User-Agent': ua } : null).then(function (t) {
        var j; try { j = JSON.parse(t); } catch (e) { lastErr = new Error('El servidor respondió, pero no como Xtream. Revisa la dirección y el puerto.'); return attempt(); }
        if (!j || !j.user_info) { lastErr = new Error('El servidor respondió, pero no como Xtream. Revisa la dirección y el puerto.'); return attempt(); }
        var st = String(j.user_info.status || '').toLowerCase();
        if (+j.user_info.auth !== 1) throw new Error('Usuario o contraseña incorrectos');
        if (st && st !== 'active') throw new Error(st === 'expired' ? 'La cuenta está vencida' : st === 'banned' ? 'La cuenta está bloqueada por el proveedor' : st === 'disabled' ? 'La cuenta está desactivada' : 'Cuenta en estado: ' + j.user_info.status);
        if (ua) list.ua = ua; else delete list.ua;
        return j;
      }, function (e) {
        var m = String(e && e.message || '');
        if (/HTTP 404/.test(m)) saw404 = true;
        lastErr = /40[13]/.test(m) ? new Error('El servidor rechazó la conexión (' + m + '). Puede que tu proveedor solo permita ciertas apps o que la cuenta tenga el máximo de conexiones.')
          : /UnknownHost|resolve|ENOTFOUND/i.test(m) ? new Error('No existe ese servidor. Revisa la dirección.')
          : /timeout|timed out|ConnectException|refused|failed to connect/i.test(m) ? new Error('El servidor no responde. Revisa la dirección, el puerto y tu internet.')
          : new Error('No se pudo conectar: ' + (m || 'error desconocido'));
        if (/Usuario o contraseña|vencida|bloqueada|desactivada|estado/.test(m)) throw e;
        return attempt();
      });
    }
    return Promise.resolve().then(attempt);
  };
  function asList(x) { return Array.isArray(x) ? x : x && typeof x === 'object' ? Object.keys(x).map(function (k) { return x[k]; }).filter(function (v) { return v && typeof v === 'object'; }) : []; }
  function catMap(arr) { var m = {}; asList(arr).forEach(function (c) { m[c.category_id] = c.category_name; }); return m; }

  function buildFromXtream(list) {
    var base = xtBase(list), u = encodeURIComponent(list.user), p = encodeURIComponent(list.pass);
    var fmt = P.xtFormat === 'ts' ? 'ts' : 'm3u8';
    if (!list.epg) list.epg = base + '/xmltv.php?username=' + u + '&password=' + p;
    var failed = [];
    function safe(pr) { return pr.catch(function () { return []; }); }
    // Las listas grandes (canales, películas, series) se piden una por una y se reintentan: antes, si en el TV fallaba
    // la de películas o series (muy pesadas), la lista quedaba solo con canales y así se guardaba 12 horas
    function big(action, type) {
      var n = 0, sk = 'xtsec:' + list.id + ':' + action;
      // Cada sección (canales, películas, series) queda guardada apenas llega: si la app se cierra o se actualiza
      // a mitad de la carga, al retomar no se vuelve a descargar lo que ya estaba (sirve 6 horas)
      function go() { return xtGet(list, action, '', true).then(function (j) { if (!asList(j).length && n < 1) throw new Error('vacía'); if (asList(j).length) MV.idbSet(sk, { ts: Date.now(), j: j }).catch(function () {}); return j; }); }
      return MV.idbGet(sk).catch(function () { return null; }).then(function (c) {
        if (!list._fresh && c && c.j && c.ts > Date.now() - 6 * 3600e3 && asList(c.j).length) return c.j;
        return go().catch(again);
      });
      function again(e) { if (++n > 2) { failed.push(type); return []; } return new Promise(function (r) { setTimeout(r, 1500 * n); }).then(go).catch(again); }
    }
    var tv = MV.device && MV.device.tv;
    var cats = Promise.all([safe(xtGet(list, 'get_live_categories')), safe(xtGet(list, 'get_vod_categories')), safe(xtGet(list, 'get_series_categories'))]);
    // Canales, películas y series se entregan apenas llega cada parte (sin esperar a la más pesada)
    var sofar = [null, null, null], names = null, sent = 0;
    function got(i) { return function (j) { sofar[i] = j; tell(); return j; }; }
    function tell() { var n = sofar.filter(Boolean).length; if (!list._onPart || !names || n === sent || n > 2) return; sent = n; try { list._onPart(make([names[0], sofar[0], names[1], sofar[1], names[2], sofar[2]])); } catch (e) {} }
    cats.then(function (c) { names = c; tell(); });
    var bigs = tv
      ? big('get_live_streams', 'live').then(function (a) { return big('get_vod_streams', 'movie').then(function (b) { return big('get_series', 'series').then(function (c) { return [a, b, c]; }); }); })
      : Promise.all([big('get_live_streams', 'live').then(got(0)), big('get_vod_streams', 'movie').then(got(1)), big('get_series', 'series').then(got(2))]);
    return Promise.all([cats, bigs]).then(function (x) {
      return make([x[0][0], x[1][0], x[0][1], x[1][1], x[0][2], x[1][2]]);
    });
    function make(r) {
      var lc = catMap(r[0]), vc = catMap(r[2]), sc = catMap(r[4]), out = [];
      out._failed = failed;
      (asList(r[1])).forEach(function (c) {
        out.push(tags({ key: 'live:' + (c.epg_channel_id ? String(c.epg_channel_id).toLowerCase() : MV.norm(c.name)), type: 'live', name: c.name, logo: c.stream_icon, group: lc[c.category_id] || 'En vivo', tvg: c.epg_channel_id || '', num: c.num, url: base + '/live/' + u + '/' + p + '/' + c.stream_id + '.' + fmt, ua: list.ua || '', list: list.id }));
      });
      (asList(r[3])).forEach(function (m) {
        out.push(tags({ key: 'movie:' + MV.norm(m.name), type: 'movie', name: m.name, poster: m.stream_icon, group: vc[m.category_id] || 'Películas', url: base + '/movie/' + u + '/' + p + '/' + m.stream_id + '.' + (m.container_extension || 'mp4'), ua: list.ua || '', rating: m.rating, added: +m.added || 0, list: list.id, ltid: /^\d+$/.test(String(m.tmdb || m.tmdb_id || '')) ? +(m.tmdb || m.tmdb_id) : undefined }));
      });
      (asList(r[5])).forEach(function (s) {
        out.push(tags({ key: 'series:' + MV.norm(s.name), type: 'series', name: s.name, poster: s.cover, group: sc[s.category_id] || 'Series', plot: s.plot, genre: s.genre || '', rating: s.rating, year: (s.releaseDate || s.release_date || '').slice(0, 4), xt: { list: list.id, id: s.series_id }, list: list.id, ltid: /^\d+$/.test(String(s.tmdb || s.tmdb_id || '')) ? +(s.tmdb || s.tmdb_id) : undefined }));
      });
      return out;
    }
  }


  // ---------- Portal + MAC (Stalker / Ministra, tipo MAG) ----------
  var STK_UA = 'Mozilla/5.0 (QtEmbedded; U; Linux; C) AppleWebKit/533.3 (KHTML, like Gecko) MAG200 stbapp ver: 2 rev: 250 Safari/533.3';
  var stkTok = {};
  MV.normMac = function (m) {
    var h = String(m || '').toUpperCase().replace(/[^0-9A-F]/g, '');
    return h.length === 12 ? h.match(/../g).join(':') : '';
  };
  function stkHdr(list, tok) {
    var h = { 'User-Agent': STK_UA, 'X-User-Agent': 'Model: MAG250; Link: WiFi', Cookie: 'mac=' + encodeURIComponent(list.mac) + '; stb_lang=es; timezone=America%2FBogota', Referer: (list.api || '').replace(/(server\/load|portal)\.php.*$/, '') };
    if (tok) h.Authorization = 'Bearer ' + tok;
    return h;
  }
  function stkJs(txt) {
    var j; try { j = JSON.parse(txt); } catch (e) { throw new Error(/authoriz/i.test(txt) ? 'El portal rechazó la MAC' : 'El portal no respondió como se esperaba'); }
    return j && j.js !== undefined ? j.js : j;
  }
  function stkCandidates(portal) {
    var u = String(portal || '').trim().replace(/\/+$/, '');
    if (!/^https?:\/\//i.test(u)) u = 'http://' + u;
    var origin = (u.match(/^(https?:\/\/[^\/]+)/i) || [u])[0], out = [];
    if (/\.php$/i.test(u)) out.push(u);
    var base = u.replace(/\/c$/i, '').replace(/\/(server\/load|portal)\.php$/i, '');
    if (/stalker_portal/i.test(base)) out.push(base.replace(/(\/stalker_portal).*$/i, '$1') + '/server/load.php');
    out.push(base + '/portal.php', base + '/server/load.php', origin + '/stalker_portal/server/load.php', origin + '/portal.php', origin + '/c/portal.php');
    return out.filter(function (x, i, a) { return a.indexOf(x) === i; });
  }
  function stkSn(mac) { var h = 0, s2 = mac.replace(/:/g, ''); for (var i = 0; i < s2.length; i++) h = (h * 31 + s2.charCodeAt(i)) >>> 0; return ('MV' + h.toString(16).toUpperCase() + s2).slice(0, 13); }
  function stkToken(list, force) {
    var k = list.api + '|' + list.mac, t = stkTok[k];
    if (t && !force && t.exp > Date.now()) return Promise.resolve(t.v);
    return MV.getText(list.api + '?type=stb&action=handshake&token=&prehash=0&JsHttpRequest=1-xml', stkHdr(list)).then(function (txt) {
      var js = stkJs(txt), tok = js && js.token;
      if (!tok) throw new Error('El portal no aceptó la conexión');
      var sn = stkSn(list.mac);
      return MV.getText(list.api + '?type=stb&action=get_profile&hd=1&ver=ImageDescription%3A%200.2.18-r23-250%3B%20ImageDate%3A%20Wed%20Aug%2029%2010%3A49%3A53%20EEST%202018%3B%20PORTAL%20version%3A%205.6.2%3B%20API%20Version%3A%20JS%20API%20version%3A%20343&num_banks=2&sn=' + sn + '&stb_type=MAG250&client_type=STB&image_version=218&video_out=hdmi&device_id=&device_id2=&signature=&auth_second_step=1&hw_version=1.7-BD-00&not_valid_token=0&timestamp=' + Math.floor(Date.now() / 1000) + '&api_signature=262&prehash=0&JsHttpRequest=1-xml', stkHdr(list, tok)).then(function (p) {
        var prof = {}; try { prof = stkJs(p) || {}; } catch (e) {}
        if (prof.status === 2 || prof.blocked === '1') throw new Error('La MAC está bloqueada o vencida en el portal');
        stkTok[k] = { v: tok, exp: Date.now() + 20 * 60e3 };
        return tok;
      });
    });
  }
  function stkGet(list, q, retry) {
    return stkToken(list, false).then(function (tok) {
      return MV.getText(list.api + '?' + q + '&JsHttpRequest=1-xml', stkHdr(list, tok));
    }).then(function (txt) {
      if (/authoriz/i.test(txt) && !retry) { delete stkTok[list.api + '|' + list.mac]; return stkGet(list, q, true); }
      return stkJs(txt);
    });
  }
  /** Texto o .txt con varias cuentas de portal: "Portal: http://…/c/" y debajo una o varias "MAC: 00:1A:79:…".
      Se agrupan por portal: una lista por portal y las demás MAC quedan de respaldo. */
  MV.parseMacList = function (text, backup) {
    var groups = {}, order = [], portal = '', pending = [];
    String(text || '').replace(/\u0000/g, '').split(/\r?\n/).forEach(function (line) {
      var u = line.match(/https?:\/\/[^\s"'<>|,]+/i);
      // Una URL de lista M3U o Xtream no es un portal
      if (u && !/get\.php|\.m3u8?(\?|$)|player_api/i.test(u[0])) {
        portal = u[0].replace(/[).;]+$/, '');
        if (pending.length) { pending.forEach(function (m) { add(portal, m); }); pending = []; }
      }
      (line.match(/\b[0-9A-Fa-f]{2}(?:[:\-][0-9A-Fa-f]{2}){5}\b/g) || []).forEach(function (m) {
        m = MV.normMac(m); if (!m) return;
        if (portal) add(portal, m); else pending.push(m);
      });
    });
    function add(p, m) {
      var k = p.toLowerCase().replace(/\/+$/, '');
      if (!groups[k]) { groups[k] = { type: 'stalker', portal: p, macs: [] }; order.push(k); }
      if (groups[k].macs.indexOf(m) < 0) groups[k].macs.push(m);
    }
    var out = [];
    order.forEach(function (k, i) {
      var g = groups[k], host = (g.portal.match(/^https?:\/\/([^\/:]+)/i) || [])[1] || 'Portal';
      var pre = 'Portal ' + (order.length > 1 ? (i + 1) + ' · ' : '') + host;
      // Con "respaldo": una lista por portal y las demás MAC de reserva. Si no, cada MAC es una lista (cada una con su propio contenido)
      if (backup || g.macs.length === 1) { g.mac = g.macs[0]; g.name = pre; out.push(g); return; }
      g.macs.forEach(function (m, j) { out.push({ type: 'stalker', portal: g.portal, mac: m, macs: [m], name: pre + ' · MAC ' + (j + 1) + ' (' + m.slice(-5) + ')' }); });
    });
    out.groups = order.length;
    return out;
  };
  /** Prueba la dirección del portal y la MAC: encuentra la ruta correcta (portal.php o server/load.php). */
  MV.stkLogin = function (list) {
    var macs = (list.macs && list.macs.length ? list.macs : [list.mac]).map(MV.normMac).filter(Boolean);
    if (!macs.length) return Promise.reject(new Error('La MAC debe tener 12 caracteres, como 00:1A:79:AB:CD:EF'));
    list.macs = macs; list.mac = macs[0];
    // Se prueba cada ruta posible del portal con cada MAC (la primera que conecte queda como principal)
    // La ruta que ya funcionó con otra MAC del mismo portal se prueba primero
    var pk = String(list.portal || '').toLowerCase().replace(/\/+$/, ''), cl = stkCandidates(list.portal);
    if (STK_API[pk]) cl = [STK_API[pk]].concat(cl.filter(function (x) { return x !== STK_API[pk]; }));
    var combos = []; cl.forEach(function (a) { macs.forEach(function (m) { combos.push([a, m]); }); });
    var i = 0, lastErr = null;
    function next() {
      if (i >= combos.length || i >= 40) return Promise.reject(lastErr || new Error('No encontré el portal en esa dirección'));
      list.api = combos[i][0]; list.mac = combos[i][1]; i++;
      return stkToken(list, true).then(function () {
        STK_API[pk] = list.api;
        return stkGet(list, 'type=account_info&action=get_main_info').catch(function () { return {}; });
      }).catch(function (e) { lastErr = e; return next(); });
    }
    return next();
  };
  function stkImg(list, u) {
    if (!u) return '';
    if (/^https?:\/\//i.test(u)) return u;
    var origin = (list.api.match(/^(https?:\/\/[^\/]+)/i) || [''])[0];
    return origin + (u.charAt(0) === '/' ? '' : '/') + u;
  }
  /** Recorre todas las páginas de un listado del portal (14 por página normalmente), varias a la vez. */
  // Categorías ya descargadas en esta sesión por otra MAC del mismo portal. De cada categoría SIEMPRE se pide la primera página
  // y solo se salta el resto si es idéntica a la de la otra MAC (mismo total de títulos y los mismos títulos en la primera página).
  // Si la categoría se llama igual pero trae otro contenido (otro paquete), se descarga completa.
  var STK_SEEN = {}, STK_API = {};
  function stkPages(list, type, cats, budget) {
    var out = [], jobs = [], portalKey = list.api.toLowerCase();
    cats.forEach(function (c) { jobs.push({ c: c, p: 1 }); });
    var used = 0, skipped = 0, total = cats.length, label = type === 'series' ? 'Series' : 'Películas', lastEmit = 0;
    function worker() {
      var j = jobs.shift(); if (!j || used >= budget) return Promise.resolve();
      used++;
      if (Date.now() - lastEmit > 700) { lastEmit = Date.now(); S.loadMsg = (list.name || 'Portal') + ' · ' + label + ': ' + used + ' de ' + Math.max(total, used) + ' páginas'; MV.emit('catalog'); }
      return stkGet(list, 'type=' + type + '&action=get_ordered_list&category=' + encodeURIComponent(j.c.id) + '&genre=' + encodeURIComponent(j.c.id) + '&p=' + j.p + '&sortby=added&fav=0').then(function (js) {
        var data = (js && js.data) || [];
        data.forEach(function (d) { d._cat = j.c.title; out.push(d); });
        if (j.p === 1) {
          var k = portalKey + '|' + type + '|' + j.c.id + '|' + j.c.title;
          var sig = (+(js && js.total_items) || data.length) + ':' + data.map(function (d) { return d.id; }).join(',');
          var seen = STK_SEEN[k] || (STK_SEEN[k] = {});
          if (seen[sig]) { skipped++; return; }   // idéntica a la de otra MAC: el resto ya está descargado
          seen[sig] = 1;
        }
        if (j.p === 1 && js && +js.total_items > data.length && data.length) {
          var pages = Math.min(Math.ceil(+js.total_items / Math.max(1, +js.max_page_items || data.length)), 80);
          for (var p = 2; p <= pages; p++) jobs.push({ c: j.c, p: p });
          total += Math.max(0, pages - 1);
        }
      }).catch(function () {}).then(worker);
    }
    var w = []; for (var k = 0; k < 8; k++) w.push(worker());
    return Promise.all(w).then(function () { return out; });
  }
  function buildFromStalker(list) {
    function safe(pr, d) { return pr.catch(function () { return d; }); }
    S.loadMsg = 'Cargando el portal…'; MV.emit('catalog');
    var base;
    return (list.api ? stkToken(list, true).catch(function () { return MV.stkLogin(list); }) : MV.stkLogin(list)).then(function () {
      base = { api: list.api, mac: list.mac, macs: list.macs || [list.mac] };
      return Promise.all([
        safe(stkGet(list, 'type=itv&action=get_genres'), []),
        safe(stkGet(list, 'type=itv&action=get_all_channels'), {}),
        safe(stkGet(list, 'type=vod&action=get_categories'), []),
        safe(stkGet(list, 'type=series&action=get_categories'), [])
      ]);
    }).then(function (r) {
      var gm = {}; (Array.isArray(r[0]) ? r[0] : []).forEach(function (g) { gm[g.id] = g.title; });
      var out = [];
      ((r[1] && r[1].data) || []).forEach(function (c) {
        if (!c || !c.cmd) return;
        out.push(tags({ key: 'live:' + (c.xmltv_id ? String(c.xmltv_id).toLowerCase() : MV.norm(c.name)), type: 'live', name: c.name, logo: stkImg(list, c.logo), group: gm[c.tv_genre_id] || 'En vivo', tvg: c.xmltv_id || '', num: c.number, url: 'stalker:itv:' + c.id, ua: STK_UA, stk: Object.assign({ t: 'itv', cmd: c.cmd }, base), list: list.id }));
      });
      var vcats = (Array.isArray(r[2]) ? r[2] : []).filter(function (c) { return c.id !== '*'; });
      var scats = (Array.isArray(r[3]) ? r[3] : []).filter(function (c) { return c.id !== '*'; });
      S.loadMsg = 'Cargando películas y series del portal…'; MV.emit('catalog');
      return Promise.all([stkPages(list, 'vod', vcats, 900), scats.length ? stkPages(list, 'series', scats, 500) : Promise.resolve([])]).then(function (v) {
        function add(d, mod) {
          var series = mod === 'series' || d.is_series === '1' || d.is_series === 1;
          var y = String(d.year || '').match(/(19|20)\d{2}/); y = y ? y[0] : '';
          var common = { name: d.name || d.o_name, poster: stkImg(list, d.screenshot_uri || d.cover_big || d.pic), group: d._cat || (series ? 'Series' : 'Películas'), plot: d.description || '', genre: d.genres_str || '', rating: d.rating_imdb || d.rating_kinopoisk || '', year: y, list: list.id };
          if (!common.name) return;
          if (series) out.push(tags(Object.assign({ key: 'series:' + MV.norm(common.name), type: 'series', stks: Object.assign({ t: mod, id: d.id }, base), episodes: [] }, common)));
          else if (d.cmd) out.push(tags(Object.assign({ key: 'movie:' + MV.norm(common.name), type: 'movie', url: 'stalker:vod:' + d.id, ua: STK_UA, stk: Object.assign({ t: 'vod', cmd: d.cmd }, base), added: d.added ? Date.parse(String(d.added).replace(' ', 'T')) / 1000 || 0 : 0 }, common)));
        }
        v[0].forEach(function (d) { add(d, 'vod'); });
        v[1].forEach(function (d) { add(d, 'series'); });
        return out;
      });
    });
  }
  /** Temporadas y capítulos de una serie del portal: cada temporada trae la lista de capítulos y un "cmd" para pedir el enlace. */
  function stkEpisodes(item) {
    var x = item.stks, list = { api: x.api, mac: x.mac };   // (la MAC principal; el reproductor usa las de respaldo si hace falta)
    return stkGet(list, 'type=' + x.t + '&action=get_ordered_list&movie_id=' + encodeURIComponent(x.id) + '&season_id=0&episode_id=0&p=1').then(function (js) {
      var eps = [];
      ((js && js.data) || []).forEach(function (s, si) {
        var sn = +((String(s.name || '').match(/(\d+)/) || [])[1]) || si + 1;
        var list2 = Array.isArray(s.series) ? s.series : [];
        list2.forEach(function (n) {
          eps.push({ season: sn, ep: +n, title: 'Episodio ' + n, url: 'stalker:ep:' + s.id + ':' + n, ua: STK_UA, stk: { api: x.api, mac: x.mac, macs: x.macs || [x.mac], t: 'vod', cmd: s.cmd, series: +n } });
        });
      });
      eps.sort(function (a, b) { return a.season - b.season || a.ep - b.ep; });
      item.episodes = eps;
      return eps;
    });
  }


  // ---------- Servidor propio: Jellyfin / Emby y Plex ----------
  // Tus archivos (MKV con varios audios y subtítulos) se reproducen tal cual: el reproductor elige audio latino y subtítulos.
  function srvBase(u) { u = String(u || '').trim().replace(/\/+$/, '').replace(/\/web(\/index\.html)?(#.*)?$/i, ''); if (!/^https?:\/\//i.test(u)) u = 'http://' + u; return u; }
  function devId() { var d = MV.load('devId', ''); if (!d) { d = 'mv' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); MV.save('devId', d); } return d; }
  function jfAuth(tok) { return 'MediaBrowser Client="MiVibra TV", Device="' + String(MV.device.model || 'Android').replace(/"/g, '') + '", DeviceId="' + devId() + '", Version="1.0"' + (tok ? ', Token="' + tok + '"' : ''); }
  function jfGet(list, path) {
    var sep = path.indexOf('?') >= 0 ? '&' : '?';
    return MV.getText(list.server + path + sep + 'api_key=' + encodeURIComponent(list.token), { 'X-Emby-Authorization': jfAuth(list.token), Accept: 'application/json' }).then(function (t) { return JSON.parse(t); });
  }
  MV.postJson = function (u, o, h) { return postJson(u, o, h); };
  function postJson(url, obj, headers) {
    if (MV.native) return MV.call('httpPost2', [url, JSON.stringify(obj), 'application/json', JSON.stringify(headers || {})]).then(function (d) {
      if (d.status === 401 || d.status === 403) throw new Error('Usuario o contraseña incorrectos');
      if (d.status >= 400) throw new Error('El servidor respondió ' + d.status);
      return JSON.parse(d.text || '{}');
    });
    return fetch(url, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, headers || {}), body: JSON.stringify(obj) }).then(function (r) { if (!r.ok) throw new Error(r.status === 401 ? 'Usuario o contraseña incorrectos' : 'El servidor respondió ' + r.status); return r.json(); });
  }
  /** Inicia sesión: Jellyfin/Emby con usuario y contraseña (también prueba la ruta /emby); Plex con su token. */
  MV.mediaLogin = function (list) {
    list.server = srvBase(list.server);
    if (list.type === 'plex') {
      return MV.getText(list.server + '/library/sections?X-Plex-Token=' + encodeURIComponent(list.token), { Accept: 'application/json' }).then(function (t) {
        var j = JSON.parse(t), dirs = (j.MediaContainer && j.MediaContainer.Directory) || [];
        if (!dirs.length) throw new Error('El servidor Plex no tiene bibliotecas de películas o series');
        return { name: (j.MediaContainer && j.MediaContainer.title1) || 'Plex' };
      }).catch(function (e) { throw new Error(/401|unauthor/i.test(e.message) ? 'El token de Plex no es válido' : 'No pude conectar con Plex: ' + e.message); });
    }
    var bases = [list.server]; if (!/\/emby$/i.test(list.server)) bases.push(list.server + '/emby');
    var i = 0, lastErr = null;
    function next() {
      if (i >= bases.length) return Promise.reject(lastErr || new Error('No encontré el servidor'));
      var b = bases[i++];
      return postJson(b + '/Users/AuthenticateByName', { Username: list.user || '', Pw: list.pass || '' }, { 'X-Emby-Authorization': jfAuth(''), Authorization: jfAuth('') }).then(function (j) {
        if (!j.AccessToken) throw new Error('El servidor no aceptó el inicio de sesión');
        list.server = b; list.token = j.AccessToken; list.uid = (j.User && j.User.Id) || '';
        return { name: (j.User && j.User.Name) || list.user };
      }).catch(function (e) { lastErr = /incorrectos/.test(e.message) ? e : (lastErr || e); if (/incorrectos/.test(e.message)) return Promise.reject(e); return next(); });
    }
    return next();
  };
  /** Idioma real según las pistas del archivo: audio en español (latino si la pista lo dice), o solo subtítulos en español. */
  function streamsLang(ms) {
    ms = ms || []; if (!ms.length) return '';
    var spa = function (x) { return /^(spa|es|esl|es-419|es-mx)/i.test(x.Language || '') || /espa[nñ]ol|spanish|latino|castellano/i.test((x.DisplayTitle || '') + ' ' + (x.Title || '')); };
    var aud = ms.filter(function (x) { return x.Type === 'Audio'; }), subs = ms.filter(function (x) { return x.Type === 'Subtitle'; });
    var sa = aud.filter(spa);
    if (sa.length) {
      if (sa.some(function (x) { return /lat|419|mex|am[eé]rica/i.test((x.DisplayTitle || '') + ' ' + (x.Title || '') + ' ' + (x.Language || '')); })) return 'lat';
      if (sa.every(function (x) { return /castellano|espa[nñ]a|spain|es-es|castilian/i.test((x.DisplayTitle || '') + ' ' + (x.Title || '')); })) return 'cast';
      return 'es';
    }
    if (subs.some(spa)) return 'sub';
    return aud.length ? 'otro' : '';
  }
  /** Pistas del archivo para el menú "Audio y subtítulos" (idioma|título). */
  function streamsTracks(ms) {
    var t = { a: [], s: [] };
    (ms || []).forEach(function (x) {
      var v = (x.Language || 'und') + '|' + (x.Title || '');
      if (x.Type === 'Audio' && t.a.indexOf(v) < 0) t.a.push(v);
      if (x.Type === 'Subtitle' && t.s.indexOf(v) < 0) t.s.push(v);
    });
    return t.a.length || t.s.length ? t : undefined;
  }
  function jfItems(list, types) {
    var out = [], start = 0, page = 1500;
    function more() {
      return jfGet(list, '/Users/' + list.uid + '/Items?IncludeItemTypes=' + types + '&Recursive=true&Fields=ProductionYear,Genres,Overview,ProviderIds,DateCreated,MediaStreams,CommunityRating&StartIndex=' + start + '&Limit=' + page + '&SortBy=DateCreated&SortOrder=Descending').then(function (j) {
        var it = j.Items || []; out = out.concat(it); start += it.length;
        S.loadMsg = (list.name || 'Servidor') + ': ' + out.length + ' títulos'; MV.emit('catalog');
        return it.length === page && start < (j.TotalRecordCount || 0) ? more() : out;
      });
    }
    return more();
  }
  function buildFromJellyfin(list) {
    var s = list.server, k = encodeURIComponent(list.token);
    var img = function (id) { return s + '/Items/' + id + '/Images/Primary?maxHeight=450&quality=90&api_key=' + k; };
    var y4 = function (d) { return d.ProductionYear ? String(d.ProductionYear) : ''; };
    var grp = function (kind, d) { return (list.name || 'Mi servidor') + ' · ' + kind + ((d.Genres || [])[0] ? ' · ' + d.Genres[0] : ''); };
    return Promise.all([jfItems(list, 'Movie'), jfItems(list, 'Series'), list.liveTv === false ? [] : jfLive(list)]).then(function (r) {
      var out = r[2] || [];
      r[0].forEach(function (d) {
        var tm = d.ProviderIds && (d.ProviderIds.Tmdb || d.ProviderIds.tmdb);
        out.push(tags({ key: 'movie:' + MV.norm(d.Name + ' ' + y4(d)), type: 'movie', name: d.Name + (y4(d) ? ' (' + y4(d) + ')' : ''), year: y4(d), poster: img(d.Id), plot: d.Overview || '', genre: (d.Genres || []).join(', '), rating: d.CommunityRating ? String(d.CommunityRating) : '', group: grp('Películas', d), url: s + '/Videos/' + d.Id + '/stream?static=true&api_key=' + k, jfId: d.Id, tid: tm ? 'movie:' + tm : undefined, langFixed: streamsLang(d.MediaStreams), tracks: streamsTracks(d.MediaStreams), added: d.DateCreated ? Date.parse(d.DateCreated) / 1000 : 0, list: list.id }));
      });
      r[1].forEach(function (d) {
        var tm = d.ProviderIds && (d.ProviderIds.Tmdb || d.ProviderIds.tmdb);
        out.push(tags({ key: 'series:' + MV.norm(d.Name), type: 'series', name: d.Name, year: y4(d), poster: img(d.Id), plot: d.Overview || '', genre: (d.Genres || []).join(', '), group: grp('Series', d), jf: { list: list.id, id: d.Id }, tid: tm ? 'tv:' + tm : undefined, added: d.DateCreated ? Date.parse(d.DateCreated) / 1000 : 0, episodes: [], list: list.id }));
      });
      return out;
    });
  }
  /** TV en vivo de Jellyfin/Emby (sintonizador M3U o HDHomeRun). Si el canal viene de una M3U se abre directo; si no, a través del servidor. */
  function jfLive(list) {
    var s = list.server, k = encodeURIComponent(list.token);
    return jfGet(list, '/LiveTv/Channels?UserId=' + list.uid + '&EnableImages=true&EnableUserData=false&Fields=MediaSources,ChannelInfo&Limit=5000').then(function (j) {
      return (j.Items || []).map(function (c) {
        var ms = (c.MediaSources || [])[0] || {}, direct = /^https?:\/\//i.test(ms.Path || '') && ms.Protocol !== 'File' ? ms.Path : '';
        var via = s + '/Videos/' + c.Id + '/stream?static=true' + (ms.Id ? '&MediaSourceId=' + encodeURIComponent(ms.Id) : '') + '&api_key=' + k;
        var logo = c.ImageTags && c.ImageTags.Primary ? s + '/Items/' + c.Id + '/Images/Primary?maxHeight=120&api_key=' + k : '';
        return tags({ key: 'live:jf:' + list.id + ':' + c.Id, type: 'live', name: c.Name, logo: logo, group: (list.name || 'Mi servidor') + ' · TV en vivo', num: c.ChannelNumber || c.Number || '', url: direct || via, alts: direct ? [via] : [], list: list.id });
      });
    }).catch(function () { return []; });   // el servidor no tiene TV en vivo o el usuario no tiene permiso
  }
  /** Segmentos para "Saltar intro": Jellyfin 10.10+ (MediaSegments, lo llena Intro Skipper) o el Intro Skipper antiguo. */
  var SEGS = {};
  MV.jfSegments = function (listId, id) {
    if (!listId || !id) return Promise.resolve([]);
    if (SEGS[id]) return Promise.resolve(SEGS[id]);
    var list = S.lists.find(function (l) { return l.id === listId; }); if (!list || !list.token) return Promise.resolve([]);
    var T = { Intro: 'intro', Recap: 'recap', Outro: 'outro', Preview: 'preview', Commercial: 'commercial' };
    var done = function (arr) { arr = arr.filter(function (g) { return g.e > g.s + 2; }); SEGS[id] = arr; return arr; };
    return jfGet(list, '/MediaSegments/' + id).then(function (j) {
      return done((j.Items || []).map(function (x) { return { t: T[x.Type] || 'intro', s: (x.StartTicks || 0) / 1e7, e: (x.EndTicks || 0) / 1e7 }; }));
    }).catch(function () {
      return jfGet(list, '/Episode/' + id + '/IntroSkipperSegments').then(function (j) {
        var out = []; Object.keys(j || {}).forEach(function (k2) { var x = j[k2]; if (x && x.Valid !== false && x.IntroEnd > 0) out.push({ t: /credit|outro/i.test(k2) ? 'outro' : 'intro', s: x.IntroStart || x.Start || 0, e: x.IntroEnd || x.End }); });
        return done(out);
      });
    }).catch(function () {
      return jfGet(list, '/Episode/' + id + '/IntroTimestamps/v1').then(function (x) { return done(x && x.Valid !== false && x.IntroEnd > 0 ? [{ t: 'intro', s: x.IntroStart || 0, e: x.IntroEnd }] : []); });
    }).catch(function () { SEGS[id] = []; return []; });
  };
  function pxGet(list, path) {
    var sep = path.indexOf('?') >= 0 ? '&' : '?';
    return MV.getText(list.server + path + sep + 'X-Plex-Token=' + encodeURIComponent(list.token), { Accept: 'application/json', 'X-Plex-Client-Identifier': devId(), 'X-Plex-Product': 'MiVibra TV' }).then(function (t) { return JSON.parse(t).MediaContainer || {}; });
  }
  function pxTid(m, kind) { var g = (m.Guid || []).map(function (x) { return x.id; }).join(' '); var t = g.match(/tmdb:\/\/(\d+)/); return t ? kind + ':' + t[1] : undefined; }
  function buildFromPlex(list) {
    var s = list.server, k = encodeURIComponent(list.token);
    var img = function (p) { return p ? s + '/photo/:/transcode?width=320&height=480&minSize=1&url=' + encodeURIComponent(p) + '&X-Plex-Token=' + k : ''; };
    return pxGet(list, '/library/sections').then(function (mc) {
      var dirs = (mc.Directory || []).filter(function (d) { return d.type === 'movie' || d.type === 'show'; });
      return Promise.all(dirs.map(function (d) { return pxGet(list, '/library/sections/' + d.key + '/all?includeGuids=1').then(function (x) { return { d: d, items: x.Metadata || [] }; }).catch(function () { return { d: d, items: [] }; }); }));
    }).then(function (secs) {
      var out = [];
      secs.forEach(function (sec) {
        sec.items.forEach(function (m) {
          var y = m.year ? String(m.year) : '', genre = (m.Genre || []).map(function (g) { return g.tag; }).join(', ');
          var group = (list.name || 'Plex') + ' · ' + sec.d.title;
          if (sec.d.type === 'movie') {
            var part = m.Media && m.Media[0] && m.Media[0].Part && m.Media[0].Part[0];
            if (!part) return;
            out.push(tags({ key: 'movie:' + MV.norm(m.title + ' ' + y), type: 'movie', name: m.title + (y ? ' (' + y + ')' : ''), year: y, poster: img(m.thumb), plot: m.summary || '', genre: genre, rating: m.audienceRating ? String(m.audienceRating) : '', group: group, url: s + part.key + '?X-Plex-Token=' + k, tid: pxTid(m, 'movie'), added: m.addedAt || 0, list: list.id }));
          } else {
            out.push(tags({ key: 'series:' + MV.norm(m.title), type: 'series', name: m.title, year: y, poster: img(m.thumb), plot: m.summary || '', genre: genre, group: group, px: { list: list.id, id: m.ratingKey }, tid: pxTid(m, 'tv'), added: m.addedAt || 0, episodes: [], list: list.id }));
          }
        });
      });
      return out;
    });
  }
  function mediaEpisodes(item) {
    var ref = item.jf || item.px, list = S.lists.find(function (l) { return l.id === ref.list; });
    if (!list) return Promise.resolve([]);
    var s = list.server, k = encodeURIComponent(list.token);
    var job = item.jf
      ? jfGet(list, '/Shows/' + ref.id + '/Episodes?UserId=' + list.uid + '&Fields=Overview,MediaStreams').then(function (j) {
          return (j.Items || []).map(function (e) { return { season: e.ParentIndexNumber || 1, ep: e.IndexNumber || 0, title: e.Name || ('Episodio ' + e.IndexNumber), plot: e.Overview || '', url: s + '/Videos/' + e.Id + '/stream?static=true&api_key=' + k, jfId: e.Id, jfList: list.id, img: s + '/Items/' + e.Id + '/Images/Primary?maxHeight=240&api_key=' + k }; });
        })
      : pxGet(list, '/library/metadata/' + ref.id + '/allLeaves').then(function (mc) {
          return (mc.Metadata || []).map(function (e) { var p = e.Media && e.Media[0] && e.Media[0].Part && e.Media[0].Part[0]; return p ? { season: e.parentIndex || 1, ep: e.index || 0, title: e.title || ('Episodio ' + e.index), plot: e.summary || '', url: s + p.key + '?X-Plex-Token=' + k } : null; }).filter(Boolean);
        });
    return job.then(function (eps) { eps.sort(function (a, b) { return a.season - b.season || a.ep - b.ep; }); item.episodes = eps; return eps; });
  }


  // ---------- Página web: busca los videos de una página y de las páginas enlazadas del mismo sitio ----------
  var VID_EXT = /\.(mp4|m3u8|webm|mkv|mov|m4v)(\?|#|$)/i;
  // Reproductores incrustados que NO son videos: anuncios, mapas, comentarios, redes, formularios, chats
  var EMBED_SKIP = /doubleclick|googlesyndication|googletagmanager|google-analytics|adservice|\/ads?\/|facebook\.com\/plugins|platform\.twitter|instagram\.com\/embed|disqus|recaptcha|hcaptcha|google\.com\/maps|maps\.google|openstreetmap|calendly|typeform|forms\.gle|docs\.google\.com\/forms|tawk\.to|crisp\.chat|intercom|livechat|whatsapp|spotify\.com|soundcloud|paypal|stripe|mercadopago|wompi/i;
  /** Google Drive: el enlace "ver archivo" se convierte en su reproductor ("preview"). */
  function driveEmbed(u) { var m = String(u).match(/drive\.google\.com\/file\/d\/([\w-]+)/); return m ? 'https://drive.google.com/file/d/' + m[1] + '/preview' : u; }
  function absUrl(u, base) { try { return new URL(u, base).href; } catch (e) { return ''; } }
  function ytId(u) { var m = String(u || '').match(/(?:youtube(?:-nocookie)?\.com\/(?:embed\/|watch\?v=|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/); return m ? m[1] : ''; }
  function txt(el) { return el ? String(el.textContent || '').replace(/\s+/g, ' ').trim() : ''; }
  function meta(doc, n) { var m = doc.querySelector('meta[property="' + n + '"], meta[name="' + n + '"]'); return m ? (m.getAttribute('content') || '').trim() : ''; }
  /** Videos de un documento HTML: datos estructurados (VideoObject), etiquetas <video>, enlaces a archivos de video y videos de YouTube/Vimeo incrustados. */
  function pageVideos(doc, url) {
    var out = [], seen = {};
    var pTitle = meta(doc, 'og:title') || txt(doc.querySelector('h1')) || txt(doc.querySelector('title'));
    var pImg = absUrl(meta(doc, 'og:image'), url), pDesc = meta(doc, 'og:description') || meta(doc, 'description');
    function add(v) {
      if (!v.src) return;
      var k = v.yt ? 'yt:' + v.yt : v.src; if (seen[k]) return; seen[k] = 1;
      out.push({ src: v.src, yt: v.yt || '', embed: v.embed || '', title: (v.title || pTitle || 'Video').slice(0, 140), img: v.img || (v.yt ? 'https://i.ytimg.com/vi/' + v.yt + '/hqdefault.jpg' : pImg), desc: v.desc || pDesc || '', page: url });
    }
    // 1) Datos estructurados (lo más fiable)
    Array.prototype.forEach.call(doc.querySelectorAll('script[type="application/ld+json"]'), function (sc) {
      var j; try { j = JSON.parse(sc.textContent); } catch (e) { return; }
      var all = [].concat(j['@graph'] || j);
      all.forEach(function walk(o) {
        if (!o || typeof o !== 'object') return;
        if (Array.isArray(o)) return o.forEach(walk);
        if (/VideoObject/i.test([].concat(o['@type'] || []).join(' '))) {
          var c = absUrl(o.contentUrl || '', url), e = absUrl(o.embedUrl || '', url), th = [].concat(o.thumbnailUrl || [])[0];
          var y = ytId(c) || ytId(e);
          add({ src: c || e, yt: y, embed: !c && e && !y ? e : '', title: o.name, img: th ? absUrl(typeof th === 'string' ? th : th.url, url) : '', desc: o.description });
        }
        ['video', 'hasPart', 'itemListElement', 'mainEntity'].forEach(function (k) { if (o[k]) walk(o[k]); });
      });
    });
    // 2) Etiquetas <video>
    Array.prototype.forEach.call(doc.querySelectorAll('video'), function (v) {
      var src = v.getAttribute('src') || ((v.querySelector('source') || {}).getAttribute ? v.querySelector('source').getAttribute('src') : '');
      if (!src) return;
      var box = v.closest('article, section, figure, li, div');
      add({ src: absUrl(src, url), title: v.getAttribute('title') || v.getAttribute('aria-label') || txt(box && box.querySelector('h1, h2, h3, h4, figcaption')), img: absUrl(v.getAttribute('poster') || '', url) });
    });
    // 3) Reproductores incrustados de cualquier sitio (tu video alojado en otro servicio y la página solo lo reproduce).
    //    Se abre con el mismo reproductor que usa tu página. Se ignoran anuncios, mapas, comentarios y botones sociales.
    Array.prototype.forEach.call(doc.querySelectorAll('iframe[src], iframe[data-src], iframe[data-lazy-src], embed[src], object[data]'), function (f) {
      var raw = f.getAttribute('src') || f.getAttribute('data-src') || f.getAttribute('data-lazy-src') || f.getAttribute('data') || '';
      if (!raw || /^(about:|javascript:|data:)/i.test(raw)) return;
      var src = absUrl(raw, url), y = ytId(src);
      if (!y && EMBED_SKIP.test(src)) return;
      var box = f.closest('article, section, figure, li, div');
      var t = f.getAttribute('title') || txt(box && box.querySelector('h1, h2, h3, h4, figcaption'));
      if (y) add({ src: src, yt: y, title: t });
      else if (VID_EXT.test(src)) add({ src: src, title: t });
      else add({ src: src, embed: driveEmbed(src), title: t });
    });
    // 4) Enlaces directos a archivos de video, a YouTube o a Google Drive
    Array.prototype.forEach.call(doc.querySelectorAll('a[href]'), function (a) {
      var h = absUrl(a.getAttribute('href'), url), y = ytId(h);
      if (y) add({ src: h, yt: y, title: txt(a) || a.getAttribute('title') });
      else if (/drive\.google\.com\/file\/d\//i.test(h)) add({ src: h, embed: driveEmbed(h), title: txt(a) || a.getAttribute('title') });
      else if (VID_EXT.test(h)) add({ src: h, title: txt(a) || a.getAttribute('title') || decodeURIComponent(h.split('/').pop().split('?')[0]).replace(/\.\w+$/, '').replace(/[_-]+/g, ' ') });
    });
    // 5) Direcciones de video escritas dentro de los scripts de la página (reproductores tipo JW Player, Video.js, Plyr…)
    var html = doc.documentElement ? doc.documentElement.innerHTML : '';
    (html.match(/https?:(?:\\?\/){2}[^"'\s<>()]+?\.(?:m3u8|mp4|webm)(?:\?[^"'\s<>()]*)?/gi) || []).slice(0, 60).forEach(function (u) {
      u = u.replace(/\\\//g, '/');
      if (!/thumb|preview\.mp4|sprite|banner|ads?[\/_.-]/i.test(u)) add({ src: u, title: pTitle });
    });
    // 6) og:video
    var ov = meta(doc, 'og:video:secure_url') || meta(doc, 'og:video:url') || meta(doc, 'og:video');
    if (ov) { var oy = ytId(ov); add({ src: absUrl(ov, url), yt: oy, title: pTitle }); }
    return out;
  }
  /** Libros de un documento HTML: enlaces a EPUB/PDF/CBZ…, botones de descarga de libro y datos estructurados (Book). */
  var BOOK_LINK = /\.(epub|pdf|cbz|cbr|cb7)(\?|#|$)/i;
  var GENERIC_LINK = /^(descargar|download|bajar|leer|read|epub|pdf|ver|abrir|aqu[ií]|click|clic|haz clic aqu[ií]|obtener|gratis|free|libro|book|\W*)$/i;
  function cardOf(a) {
    var c = a.closest('article, li, .card, .book, .libro, .item, .product, .post, .entry, figure, tr, [class*="card"], [class*="book"], [class*="libro"], [class*="item"]');
    return c && c !== a && c.tagName !== 'BODY' && c.querySelectorAll('a[href]').length <= 12 ? c : null;
  }
  function pageBooks(doc, url, single) {
    var out = [], seen = {};
    var pTitle = meta(doc, 'og:title') || txt(doc.querySelector('h1')) || txt(doc.querySelector('title'));
    var pImg = absUrl(meta(doc, 'og:image'), url), pDesc = meta(doc, 'og:description') || meta(doc, 'description');
    function add(b) {
      if (!b.url || seen[b.url]) return; seen[b.url] = 1;
      var fm = (b.url.match(BOOK_LINK) || [])[1] || b.fmt || 'epub';
      b.fmt = fm.toLowerCase(); b.title = (b.title || '').replace(/\.(epub|pdf|cbz|cbr|cb7)$/i, '').replace(/\s*[-|·]\s*(descargar|download)\s*(epub|pdf)?$/i, '').trim().slice(0, 140);
      out.push(b);
    }
    // 1) Datos estructurados (schema.org Book con su archivo)
    Array.prototype.forEach.call(doc.querySelectorAll('script[type="application/ld+json"]'), function (sc) {
      var j; try { j = JSON.parse(sc.textContent); } catch (e) { return; }
      [].concat(j['@graph'] || j).forEach(function walk(o) {
        if (!o || typeof o !== 'object') return;
        if (/Book/i.test([].concat(o['@type'] || '').join(' '))) {
          var f = [].concat(o.workExample || [], o.encoding || [], o.associatedMedia || []).map(function (x) { return x && (x.contentUrl || x.url); }).filter(function (u) { return u && BOOK_LINK.test(u); })[0] || (BOOK_LINK.test(o.url || '') ? o.url : '');
          if (f) add({ url: absUrl(f, url), title: o.name || pTitle, img: absUrl([].concat(o.image || '')[0] && ([].concat(o.image)[0].url || [].concat(o.image)[0]), url) || pImg, desc: o.description || pDesc, author: o.author && ([].concat(o.author)[0].name || [].concat(o.author)[0]) || '' });
        }
        ['hasPart', 'itemListElement', 'mainEntity', 'item'].forEach(function (k) { if (o[k]) [].concat(o[k]).forEach(walk); });
      });
    });
    // 2) Enlaces al archivo (y botones "Descargar EPUB" que llevan a una descarga)
    Array.prototype.forEach.call(doc.querySelectorAll('a[href], [data-epub], [data-download], [data-file]'), function (a) {
      var raw = a.getAttribute('href') || a.getAttribute('data-epub') || a.getAttribute('data-download') || a.getAttribute('data-file') || '';
      var h = absUrl(raw, url); if (!h || /^javascript:/i.test(raw)) return;
      var label = txt(a), isBook = BOOK_LINK.test(h) || (/epub/i.test(h) && /descarg|download|epub/i.test(label + ' ' + h)) || /\bepub\b/i.test(a.getAttribute('type') || '');
      if (!isBook) return;
      var card = single ? null : cardOf(a);
      var t = (a.getAttribute('download') || '').trim();
      if (!t || /^\d+$/.test(t)) t = !GENERIC_LINK.test(label) && label.length > 2 && !/^(descargar|download)\b/i.test(label) ? label : '';
      if (!t && card) t = txt(card.querySelector('h1, h2, h3, h4, .title, .titulo, [class*="title"], [itemprop="name"]'));
      if (!t && (single || (single !== false && !card))) t = pTitle;
      if (!t) { try { t = decodeURIComponent(h.split(/[?#]/)[0].split('/').pop()).replace(/[_-]+/g, ' '); } catch (e) { t = pTitle; } }
      var im = card && card.querySelector('img'), img = im ? absUrl(im.getAttribute('data-src') || im.getAttribute('data-lazy-src') || im.getAttribute('src'), url) : '';
      var inner = a.querySelector('img'); if (inner) img = absUrl(inner.getAttribute('data-src') || inner.getAttribute('src'), url) || img;
      add({ url: h, title: t, img: img || (single || out.length === 0 ? pImg : ''), desc: card ? txt(card.querySelector('p, .desc, .excerpt, [class*="desc"]')).slice(0, 300) : pDesc });
    });
    // 3) Direcciones de libros escritas dentro de los scripts de la página
    var html = doc.documentElement ? doc.documentElement.innerHTML : '';
    (html.match(/https?:(?:\\?\/){2}[^"'\s<>()]+?\.epub(?:\?[^"'\s<>()]*)?/gi) || []).slice(0, 40).forEach(function (u) { add({ url: u.replace(/\\\//g, '/'), title: pTitle, img: pImg, desc: pDesc }); });
    // Si la página es la ficha de un solo libro, se usa el título y la portada de la página
    if (out.length === 1 && single !== false) { var b = out[0]; if (GENERIC_LINK.test(b.title) || !b.title) b.title = pTitle; if (!b.img) b.img = pImg; if (!b.desc) b.desc = pDesc; }
    return out;
  }
  function bookItem(b, list, group, page) {
    var e = { name: b.title || 'Libro', group: group, url: b.url };
    return { key: 'book:' + MV.norm(e.name) + ':' + MV.hash(b.url), type: 'book', name: MV.noEmoji(e.name) || e.name, poster: b.img || '', group: group, url: b.url, ref: page || '', list: list.id, fmt: b.fmt, kind: bookKind(e), plot: b.desc || '', author: b.author || '', web: 1 };
  }
  var UA_WEB = { 'User-Agent': 'Mozilla/5.0 (Linux; Android 12) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Mobile Safari/537.36', Accept: 'text/html,application/xhtml+xml' };
  var searchUrls = {};
  /** Dirección de búsqueda de la página: la que configuraste, la del buscador que tiene la página (formulario) o la de WordPress. */
  function siteSearchUrl(list) {
    var start = list.url.trim(); if (!/^https?:\/\//i.test(start)) start = 'https://' + start;
    if (list.search) return Promise.resolve(/\{q\}/.test(list.search) ? list.search : list.search + (list.search.indexOf('?') >= 0 ? '&' : '?') + 'q={q}');
    if (searchUrls[list.id]) return Promise.resolve(searchUrls[list.id]);
    return MV.getText(start, UA_WEB).then(function (t) {
      var doc = parseHtml(t), inp = doc.querySelector('form input[type="search"], form input[name="s"], form input[name="q"], form input[name="search"], form input[name="buscar"], form input[name="query"], form input[name="busqueda"]');
      if (!inp) throw 0;
      var f = inp.closest('form'); if ((f.getAttribute('method') || 'get').toLowerCase() !== 'get') throw 0;
      var u = new URL(absUrl(f.getAttribute('action') || start, start)), params = [];
      Array.prototype.forEach.call(f.querySelectorAll('input[type="hidden"][name]'), function (h) { params.push(encodeURIComponent(h.name) + '=' + encodeURIComponent(h.value || '')); });
      params.push(encodeURIComponent(inp.name) + '={q}');
      return u.origin + u.pathname + '?' + params.join('&');
    }).catch(function () { return (start.match(/^(https?:\/\/[^\/]+)/i) || [start])[0] + '/?s={q}'; }).then(function (u) { searchUrls[list.id] = u; return u; });
  }
  /** Busca un libro directamente en tu página (lo nuevo aparece aunque todavía no se haya vuelto a revisar la página). */
  MV.webBookSearch = function (q) {
    var lists = S.lists.filter(function (l) { return l.type === 'web' && MV.listOn(l); });
    if (!lists.length || !q) return Promise.resolve([]);
    var words = MV.norm(q).split(/\s+/).filter(function (w) { return w.length > 2; });
    var hit = function (s) { var n = MV.norm(s || ''); return !words.length || words.some(function (w) { return n.indexOf(w) >= 0; }); };
    return Promise.all(lists.map(function (list) {
      var origin;
      return siteSearchUrl(list).then(function (tpl) {
        var su = tpl.replace('{q}', encodeURIComponent(q)); origin = (su.match(/^(https?:\/\/[^\/]+)/i) || [su])[0];
        return MV.getText(su, UA_WEB).then(function (t) { return { doc: parseHtml(t), url: su }; });
      }).then(function (r) {
        var found = pageBooks(r.doc, r.url, false).map(function (b) { return bookItem(b, list, list.name || 'Mi página', r.url); });
        // Resultados que llevan a la ficha de cada libro: se abren (hasta 8) para encontrar su archivo
        var links = siteLinks(r.doc, r.url, origin).filter(function (l) { return !/[?&](s|q|search|page|paged)=|\/page\/\d+|\/(tag|category|categoria|author)\//i.test(l.url) && l.label.length > 2 && hit(l.label + ' ' + decodeURIComponent(l.url)); }).slice(0, 8);
        return Promise.all(links.map(function (l) {
          return MV.getText(l.url, UA_WEB).then(function (t) { return pageBooks(parseHtml(t), l.url, true).map(function (b) { return bookItem(b, list, list.name || 'Mi página', l.url); }); }).catch(function () { return []; });
        })).then(function (more) { return found.concat.apply(found, more); });
      }).catch(function () { return []; });
    })).then(function (arrs) {
      var seen = {}, out = [];
      [].concat.apply([], arrs).forEach(function (b) { if (!seen[b.url]) { seen[b.url] = 1; out.push(b); } });
      return out;
    });
  };
  // ---------- Tu página hecha con Firebase: el catálogo de libros se lee directo de tu base de datos ----------
  /** Lee el firebaseConfig pegado (el objeto, el <script> completo o solo apiKey/projectId). */
  MV.parseFbConfig = function (t) {
    t = String(t || ''); var o = {};
    ['apiKey', 'projectId', 'storageBucket', 'databaseURL', 'authDomain'].forEach(function (k) { var m = t.match(new RegExp('["\']?' + k + '["\']?\\s*[:=]\\s*["\'`]([^"\'`]+)["\'`]')); if (m) o[k] = m[1].trim(); });
    if (!o.projectId && o.authDomain) o.projectId = o.authDomain.split('.')[0];
    if (!o.storageBucket && o.projectId) o.storageBucket = o.projectId + '.appspot.com';
    return o;
  };
  function fsVal(v) {
    if (!v || typeof v !== 'object') return null;
    if ('stringValue' in v) return v.stringValue;
    if ('integerValue' in v) return +v.integerValue;
    if ('doubleValue' in v) return v.doubleValue;
    if ('booleanValue' in v) return v.booleanValue;
    if ('timestampValue' in v) return v.timestampValue;
    if ('referenceValue' in v) return v.referenceValue;
    if ('mapValue' in v) { var o = {}, f = v.mapValue.fields || {}; Object.keys(f).forEach(function (k) { o[k] = fsVal(f[k]); }); return o; }
    if ('arrayValue' in v) return (v.arrayValue.values || []).map(fsVal);
    return null;
  }
  function flat(o, pre, out) {
    out = out || {};
    Object.keys(o || {}).forEach(function (k) {
      var v = o[k], key = pre ? pre + '.' + k : k;
      if (v && typeof v === 'object' && !Array.isArray(v) && (pre || '').split('.').length < 2) flat(v, key, out);
      else out[key] = v;
    });
    return out;
  }
  var FB_COLLS = ['libros', 'books', 'ebooks', 'epubs', 'catalogo', 'catalog', 'biblioteca', 'library', 'items', 'contenido', 'contenidos', 'publicaciones', 'recursos', 'materiales', 'productos'];
  function fbFirestore(cfg, coll) {
    var base = 'https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(cfg.projectId) + '/databases/(default)/documents/' + coll.split('/').map(encodeURIComponent).join('/');
    var docs = [];
    function page(tok, n) {
      return MV.getText(base + '?pageSize=300&key=' + encodeURIComponent(cfg.apiKey) + (tok ? '&pageToken=' + encodeURIComponent(tok) : '')).then(function (t) {
        var j = JSON.parse(t || '{}'); if (j.error) { var e = new Error(j.error.message || j.error.status); e.code = j.error.code; throw e; }
        (j.documents || []).forEach(function (d) { var o = {}, f = d.fields || {}; Object.keys(f).forEach(function (k) { o[k] = fsVal(f[k]); }); o.__id = d.name.split('/').pop(); docs.push(o); });
        return j.nextPageToken && n < 40 ? page(j.nextPageToken, n + 1) : docs;
      });
    }
    return page('', 0);
  }
  function fbRtdb(cfg, path) {
    return MV.getText(cfg.databaseURL.replace(/\/$/, '') + '/' + path + '.json').then(function (t) {
      var j = JSON.parse(t || 'null'); if (j && j.error) throw new Error(j.error);
      if (!j || typeof j !== 'object') return [];
      return (Array.isArray(j) ? j : Object.keys(j).map(function (k) { var o = j[k]; if (o && typeof o === 'object') o.__id = k; return o; })).filter(function (o) { return o && typeof o === 'object'; });
    });
  }
  var IMG_EXT = /\.(jpe?g|png|webp|gif|avif|svg)(\?|#|$)/i;
  function fbFileUrl(v, cfg) {
    if (typeof v !== 'string' || !v || v.length > 2000) return '';
    v = v.trim();
    if (/^data:/i.test(v)) return '';
    if (/^https?:\/\//i.test(v)) return v;
    var m = v.match(/^gs:\/\/([^\/]+)\/(.+)$/), bucket = m ? m[1] : cfg.storageBucket, path = m ? m[2] : v.replace(/^\//, '');
    if (!bucket || !/[\w-]\/?[\w.-]/.test(path) || /\s{2,}/.test(path)) return '';
    return 'https://firebasestorage.googleapis.com/v0/b/' + bucket + '/o/' + encodeURIComponent(path) + '?alt=media';
  }
  /** Reconoce en cada documento el título, el archivo del libro, la portada, la categoría, el autor y la descripción. */
  function fbBook(doc, cfg) {
    var f = flat(doc), keys = Object.keys(f);
    var pick = function (re, ok) { var k = keys.filter(function (k) { return re.test(k.split('.').pop()) && f[k] != null && f[k] !== '' && (!ok || ok(f[k])); }); return k.length ? f[k[0]] : undefined; };
    var str = function (v) { return typeof v === 'string' ? v : Array.isArray(v) ? v.filter(function (x) { return typeof x === 'string'; }).join(', ') : v != null && typeof v !== 'object' ? String(v) : ''; };
    var file = '';
    // 1) Cualquier valor que sea un EPUB/PDF/CBZ (por su extensión)
    keys.forEach(function (k) { var v = f[k]; if (!file && typeof v === 'string' && /\.(epub|pdf|cbz|cbr|cb7)(\?|#|$|%3F)/i.test(v.split('?')[0] + (v.indexOf('alt=media') > 0 ? '?' : ''))) file = fbFileUrl(v, cfg); });
    // 2) Campos que por su nombre son el archivo
    if (!file) { var fv = pick(/^(epub|archivo|archivoepub|file|fileurl|fileURL|epuburl|epubUrl|url|downloadurl|downloadURL|link|enlace|libro|book|ruta|path|storagepath|storagePath|pdf|documento)$/i, function (v) { return typeof v === 'string' && !IMG_EXT.test(v) && !/^data:image/i.test(v); }); file = fbFileUrl(fv, cfg); }
    if (!file) { keys.forEach(function (k) { var v = f[k]; if (!file && /epub|archivo|file|download/i.test(k) && typeof v === 'string' && !IMG_EXT.test(v)) file = fbFileUrl(v, cfg); }); }
    var img = pick(/^(portada|cover|coverurl|coverUrl|imagen|image|imageurl|imageUrl|img|thumb|thumbnail|caratula|carátula|foto|miniatura|poster)$/i) || pick(/portada|cover|imag|thumb|car[aá]tula|foto|poster/i, function (v) { return typeof v === 'string'; }) || '';
    if (typeof img === 'string' && img.length > 200 && /^[A-Za-z0-9+\/=\s]+$/.test(img.slice(0, 200))) img = 'data:image/' + (img.charAt(0) === 'i' ? 'png' : 'jpeg') + ';base64,' + img.replace(/\s+/g, '');
    else if (img && !/^(https?:|data:image)/i.test(img)) img = fbFileUrl(img, cfg);
    var title = str(pick(/^(titulo|título|title|nombre|name)$/i) || pick(/titul|title|nombre/i, function (v) { return typeof v === 'string'; })) || doc.__id || '';
    return {
      url: file, title: title, img: typeof img === 'string' ? img : '',
      cat: str(pick(/^(categoria|categoría|category|categorias|categories|materia|asignatura|area|área|genero|género|genre|tema|grado|nivel|coleccion|colección|serie|subject)$/i) || pick(/categor|materia|asignatura|g[eé]nero|grado|nivel/i)).split(',')[0].trim().slice(0, 40),
      author: str(pick(/^(autor|autora|author|autores|authors)$/i) || pick(/autor|author/i)),
      desc: str(pick(/^(descripcion|descripción|description|sinopsis|resumen|summary|detalle)$/i) || pick(/descrip|sinopsis|resumen|summary/i)).slice(0, 400),
      fmt: ((file.split('?')[0].match(/\.(epub|pdf|cbz|cbr|cb7)$/i) || decodeURIComponent(file.split('?')[0]).match(/\.(epub|pdf|cbz|cbr|cb7)$/i) || [])[1] || 'epub').toLowerCase(),
      fields: keys
    };
  }
  function buildFromFirebase(list) {
    var cfg = list.fb || {};
    if (!cfg.apiKey || !cfg.projectId) return Promise.reject(new Error('Falta la configuración de Firebase (apiKey y projectId)'));
    var colls = list.coll ? [list.coll.trim().replace(/^\/|\/$/g, '')] : FB_COLLS, denied = [], found = null;
    S.loadMsg = (list.name || 'Firebase') + ': buscando tus libros…'; MV.emit('catalog');
    function tryNext(i) {
      if (i >= colls.length) return Promise.resolve(null);
      return fbFirestore(cfg, colls[i]).then(function (docs) { return docs.length ? { coll: colls[i], docs: docs } : tryNext(i + 1); }, function (e) {
        if (e.code === 403 || /permission|PERMISSION/.test(e.message)) denied.push(colls[i]);
        return tryNext(i + 1);
      });
    }
    function tryRtdb(i) {
      if (!cfg.databaseURL || i >= colls.length) return Promise.resolve(null);
      return fbRtdb(cfg, colls[i]).then(function (docs) { return docs.length ? { coll: colls[i], docs: docs, rtdb: 1 } : tryRtdb(i + 1); }, function () { return tryRtdb(i + 1); });
    }
    return tryNext(0).then(function (r) { return r || tryRtdb(0); }).then(function (r) {
      if (!r) {
        if (denied.length) throw new Error('Firebase no deja leer "' + denied[0] + '": en las reglas de Firestore permite leer esa colección sin iniciar sesión (allow read: if true)');
        throw new Error(list.coll ? 'La colección "' + list.coll + '" está vacía o no existe' : 'No encontré tus libros. Escribe el nombre de la colección donde los guardas');
      }
      found = r;
      var out = [], seen = {}, noFile = 0, sample = null;
      r.docs.forEach(function (d) {
        var b = fbBook(d, cfg);
        if (!b.url) { noFile++; sample = sample || b.fields; return; }
        if (seen[b.url]) return; seen[b.url] = 1;
        out.push(bookItem(b, list, (list.name || 'Mi biblioteca') + (b.cat ? ' · ' + b.cat : ''), ''));
      });
      list.coll = list.coll || r.coll;
      if (!out.length) throw new Error('Encontré ' + r.docs.length + ' documentos en "' + r.coll + '" pero ninguno trae el archivo del libro (campos: ' + (sample || []).slice(0, 12).join(', ') + ')');
      S.loadMsg = (list.name || 'Firebase') + ': ' + out.length + ' libros'; MV.emit('catalog');
      return out;
    });
  }
  /** Enlaces del mismo sitio que valen la pena revisar (no imágenes, archivos ni cuentas). */
  function siteLinks(doc, url, origin) {
    var out = [];
    Array.prototype.forEach.call(doc.querySelectorAll('a[href]'), function (a) {
      var h = absUrl(a.getAttribute('href'), url).split('#')[0];
      if (!h || h.indexOf(origin) !== 0 || h === url || VID_EXT.test(h)) return;
      if (/\.(jpg|jpeg|png|gif|webp|svg|pdf|epub|mobi|azw3?|cbz|cbr|cb7|zip|rar|7z|css|js|xml|json|txt|docx?|xlsx?|pptx?)(\?|$)/i.test(h)) return;
      if (/\/(login|logout|signin|signup|registro|register|cart|carrito|checkout|wp-admin|wp-login|account|cuenta|feed|author\/)/i.test(h)) return;
      if (out.indexOf(h) < 0) out.push({ url: h, label: txt(a) });
    });
    return out;
  }
  function parseHtml(t) { return new DOMParser().parseFromString(t, 'text/html'); }
  // Enlaces que en la página funcionan como filtro o categoría (/categoria/…, ?tipo=…, etiquetas, listas de reproducción…)
  var CAT_URL = /[\/?&](categor[iy]a?s?|category|categories|genero|g[eé]nero|genre|tipo|type|tag|etiqueta|seccion|secci[oó]n|section|coleccion|colecci[oó]n|collection|materia|tema|temas|filtro|filter)[\/=_-]/i;   // (las páginas de una serie, curso o playlist no son categorías: son series)
  // ---------- Enlaces de libros: catálogos OPDS (Calibre, Kavita, Komga…), listas de enlaces, archivos sueltos o páginas ----------
  var BOOK_TYPES = /epub|pdf|cbz|cbr|comic|x-cbr|x-cbz|x-cb7|x-mobipocket/i;
  function fileTitle(u) {
    var n = String(u).split(/[?#]/)[0].split('/').pop() || 'Libro';
    try { n = decodeURIComponent(n); } catch (e) {}
    return n.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_+]+/g, ' ').trim() || 'Libro';
  }
  function fmtOf(u, type) {
    var m = String(u).split(/[?#]/)[0].match(/\.(pdf|epub|cbz|cbr|cb7)$/i);
    if (m) return m[1].toLowerCase();
    type = String(type || '');
    return /epub/i.test(type) ? 'epub' : /pdf/i.test(type) ? 'pdf' : /cbr/i.test(type) ? 'cbr' : /cbz|comic|zip/i.test(type) ? 'cbz' : /cb7/i.test(type) ? 'cb7' : '';
  }
  function linkBook(list, b, group) {
    if (!b.fmt && PACKX.test(String(b.title || b.url).split(/[?#]/)[0]) || b.pack) b.pack = 1;
    var it = bookItem({ url: b.url, title: b.title || fileTitle(b.url), img: b.img || '', desc: b.desc || '', author: b.author || '', fmt: b.fmt || fmtOf(b.url) }, list, group || list.name || 'Enlaces', '');
    if (list.user) it.auth = 'Basic ' + btoa(unescape(encodeURIComponent(list.user + ':' + (list.pass || ''))));
    it.links = 1;
    if (b.pack) { it.kind = 'pack'; it.fmt = 'zip'; }
    if (b.genres && b.genres.length) it.genres = b.genres;
    return it;
  }
  /** OPDS 1 (Atom): sigue las secciones y las páginas siguientes; cada libro trae portada, sinopsis y autor. */
  function parseOpds(xml, base) {
    var d = new DOMParser().parseFromString(xml, 'application/xml');
    var feedTitle = ((d.getElementsByTagName('title')[0] || {}).textContent || '').trim();
    var abs = function (h) { try { return new URL(h, base).href; } catch (e) { return h; } };
    var out = { title: feedTitle, books: [], feeds: [] };
    Array.prototype.forEach.call(d.getElementsByTagName('link'), function (l) {
      if (l.parentNode && l.parentNode.nodeName === 'feed' && /next/.test(l.getAttribute('rel') || '')) out.feeds.push({ url: abs(l.getAttribute('href')), title: feedTitle, next: 1 });
    });
    Array.prototype.forEach.call(d.getElementsByTagName('entry'), function (e) {
      var title = ((e.getElementsByTagName('title')[0] || {}).textContent || '').trim();
      var au = e.getElementsByTagName('author')[0], author = au ? ((au.getElementsByTagName('name')[0] || au).textContent || '').trim() : '';
      var sm = e.getElementsByTagName('summary')[0] || e.getElementsByTagName('content')[0], dv = document.createElement('div');
      dv.innerHTML = sm ? sm.textContent : ''; var desc = (dv.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 1500);
      var acq = null, img = '', thumb = '', nav = null, genres = Array.prototype.map.call(e.getElementsByTagName('category'), function (c) { return (c.getAttribute('label') || c.getAttribute('term') || '').trim(); }).filter(Boolean).slice(0, 4);
      Array.prototype.forEach.call(e.getElementsByTagName('link'), function (l) {
        var rel = l.getAttribute('rel') || '', type = l.getAttribute('type') || '', href = l.getAttribute('href');
        if (!href) return;
        if (/opds-spec\.org\/image\/thumbnail|thumbnail/.test(rel)) thumb = abs(href);
        else if (/opds-spec\.org\/image|cover/.test(rel)) img = abs(href);
        else if (/acquisition/.test(rel) || BOOK_TYPES.test(type)) { if (BOOK_TYPES.test(type) || !acq) { if (!acq || (/epub/i.test(type) && !/epub/i.test(acq.type))) acq = { url: abs(href), type: type }; } }
        else if (/atom\+xml|opds/.test(type) || /subsection|collection|start/.test(rel)) { if (!nav) nav = abs(href); }
      });
      if (acq) out.books.push({ url: acq.url, title: title, img: img || thumb, desc: desc, author: author, fmt: fmtOf(acq.url, acq.type), genres: genres });
      else if (nav) out.feeds.push({ url: nav, title: title });
    });
    return out;
  }
  /** OPDS 2 (JSON): publicaciones y navegación. */
  function parseOpds2(j, base) {
    var abs = function (h) { try { return new URL(h, base).href; } catch (e) { return h; } };
    var out = { title: (j.metadata && j.metadata.title) || '', books: [], feeds: [] };
    var pubs = (j.publications || []).concat.apply([], (j.groups || []).map(function (g) { return g.publications || []; }));
    pubs.forEach(function (p) {
      var m = p.metadata || {}, acq = (p.links || []).filter(function (l) { return /acquisition/.test(l.rel || '') || BOOK_TYPES.test(l.type || ''); })[0];
      if (!acq) return;
      var im = (p.images || [])[0], au = m.author; if (Array.isArray(au)) au = au[0]; if (au && au.name) au = au.name;
      out.books.push({ url: abs(acq.href), title: m.title || '', img: im ? abs(im.href) : '', desc: String(m.description || '').replace(/<[^>]+>/g, ' ').trim().slice(0, 1500), author: au || '', fmt: fmtOf(acq.href, acq.type) });
    });
    (j.navigation || []).concat.apply([], (j.groups || []).map(function (g) { return g.navigation || []; })).forEach(function (n) { if (n.href) out.feeds.push({ url: abs(n.href), title: n.title || '' }); });
    (j.links || []).forEach(function (l) { if (/next/.test(l.rel || '') && l.href) out.feeds.push({ url: abs(l.href), title: out.title, next: 1 }); });
    return out;
  }
  // ---------- MEGA, MediaFire y Google Drive (carpetas y archivos públicos) ----------
  var BOOKISH = /\.(pdf|epub|cbz|cbr|cb7|zip|rar|7z)$/i, PACKX = /\.(zip|rar|7z)$/i, WANT = BOOKISH;
  function isCloud(u) { return /mega(\.co)?\.nz\/|mediafire\.com\/|drive\.google\.com\/|docs\.google\.com\/|archive\.org\/(details|download|embed)\//i.test(u); }
  MV.cloudBook = isCloud;
  function megaBooks(u) {
    if (!MV.native) return Promise.reject(new Error('MEGA funciona en la app instalada'));
    return MV.call('megaList', [u]).then(function (arr) {
      (arr || []).forEach(function (f) { SEEN.push(f.name || ''); });
      return (arr || []).filter(function (f) { return WANT.test(f.name || ''); }).map(function (f) { return { url: f.url, file: f.name, title: fileTitle(f.name), fmt: fmtOf(f.name), pack: PACKX.test(f.name), path: f.path || '' }; });
    });
  }
  function driveId(u) { var m = String(u).match(/\/(?:file\/d|folders)\/([\w-]{10,})/) || String(u).match(/[?&]id=([\w-]{10,})/); return m ? m[1] : ''; }
  function driveFile(id) { return 'https://drive.usercontent.google.com/download?id=' + id + '&export=download&confirm=t'; }
  function driveBooks(u, path, depth, out) {
    out = out || []; path = path || ''; depth = depth || 0;
    var id = driveId(u); if (!id) return Promise.resolve(out);
    if (!/\/folders\//.test(u) && !/embeddedfolderview/.test(u)) {
      // Un archivo: el nombre sale del título de su página
      return MV.getText('https://drive.google.com/file/d/' + id + '/view', UA_WEB).then(function (h) {
        var t = (String(h).match(/<title>([^<]+?)(?: - Google Drive)?<\/title>/i) || [])[1] || 'Libro';
        out.push({ url: driveFile(id), title: fileTitle(t.replace(/&amp;/g, '&')), fmt: fmtOf(t), path: path }); return out;
      }).catch(function () { out.push({ url: driveFile(id), title: 'Libro', path: path }); return out; });
    }
    return MV.getText('https://drive.google.com/embeddedfolderview?id=' + id, UA_WEB).then(function (h) {
      if (!depth) SEEN.pages = (SEEN.pages || 0) + 1;
      if (/accounts\.google\.com\/(ServiceLogin|v3\/signin)/i.test(h) && !/flip-entry/.test(h)) SEEN.private = true;
      var re = /<a href="([^"]+)"[^>]*>[\s\S]*?<div class="flip-entry-title">([^<]+)<\/div>/g, m, subs = [];
      while ((m = re.exec(h))) {
        var href = m[1].replace(/&amp;/g, '&'), name = m[2].replace(/&amp;/g, '&').trim(); SEEN.push(name);
        if (/\/folders\//.test(href)) { if (depth < 3) subs.push({ u: href, p: (path ? path + ' / ' : '') + name }); }
        else if (WANT.test(name)) { var fid = driveId(href); if (fid) out.push({ url: driveFile(fid), file: name, title: fileTitle(name), fmt: fmtOf(name), pack: PACKX.test(name), path: path }); }
      }
      return subs.reduce(function (pr, sb) { return pr.then(function () { return driveBooks(sb.u, sb.p, depth + 1, out); }); }, Promise.resolve()).then(function () { return out; });
    });
  }
  function mfBooks(u, path, depth, out) {
    out = out || []; path = path || ''; depth = depth || 0;
    var fm = String(u).match(/mediafire\.com\/(?:file|view|download)\/([a-z0-9]+)(?:\/([^\/?#]+))?/i);
    if (fm) { var nm = fm[2] ? decodeURIComponent(fm[2]) : ''; out.push({ url: 'https://www.mediafire.com/file/' + fm[1] + (fm[2] ? '/' + fm[2] : '') + '/file', title: fileTitle(nm || 'Libro'), fmt: fmtOf(nm), pack: PACKX.test(nm), path: path }); return Promise.resolve(out); }
    var km = String(u).match(/mediafire\.com\/folder\/([a-z0-9]+)/i) || String(u).match(/mediafire\.com\/\?([a-z0-9]+)/i);
    if (!km) return Promise.resolve(out);
    var api = function (type, chunk) { return MV.getJSON('https://www.mediafire.com/api/1.5/folder/get_content.php?folder_key=' + km[1] + '&content_type=' + type + '&chunk=' + chunk + '&chunk_size=1000&response_format=json'); };
    var files = function (chunk) {
      return api('files', chunk).then(function (j) {
        var c = (j.response || {}).folder_content || {};
        (c.files || []).forEach(function (f) { SEEN.push(f.filename || ''); if (WANT.test(f.filename || '')) out.push({ url: 'https://www.mediafire.com/file/' + f.quickkey + '/' + encodeURIComponent(f.filename) + '/file', file: f.filename, title: fileTitle(f.filename), fmt: fmtOf(f.filename), pack: PACKX.test(f.filename), path: path }); });
        if (c.more_chunks === 'yes' && chunk < 20) return files(chunk + 1);
      });
    };
    return files(1).then(function () {
      if (depth >= 3) return out;
      return api('folders', 1).then(function (j) {
        var fs2 = (((j.response || {}).folder_content || {}).folders || []);
        return fs2.reduce(function (pr, f) { return pr.then(function () { return mfBooks('https://www.mediafire.com/folder/' + f.folderkey, (path ? path + ' / ' : '') + f.name, depth + 1, out); }); }, Promise.resolve());
      }).then(function () { return out; });
    });
  }
  /** Internet Archive: un ítem (archive.org/details/ID), una carpeta suya (archive.org/download/ID/carpeta) o una colección entera.
      Se usan los archivos originales (no las copias que archive.org genera solo); el enlace es la descarga directa. */
  function iaBooks(u) {
    var m = /archive\.org\/(?:details|download|embed|metadata)\/([^\/?#&]+)(?:\/([^?#]*))?/i.exec(String(u));
    if (!m) return Promise.reject(new Error('No reconozco ese enlace de Internet Archive'));
    // En las direcciones de «details» los espacios vienen como «+»
    var dec = function (x) { try { return decodeURIComponent(String(x).replace(/\+/g, ' ')); } catch (e) { return String(x); } };
    var id = dec(m[1]), sub = m[2] ? dec(m[2]).replace(/\/+$/, '') : '', out = [];
    // archive.org/details/ITEM/cancion.mp3 es lo que muestra el navegador mientras suena una playlist: se publica el ítem entero
    if (/\/details\//i.test(u) && sub && !/\.(zip|7z|rar)$/i.test(sub)) sub = '';
    var AUDIOW = WANT.test('a.mp3') && !WANT.test('a.pdf');
    var zipIn = /^(.*?\.(?:zip|7z|rar))(?:\/(.*))?$/i.exec(sub);
    // Contenido de un .zip/.7z/.rar del ítem (archive.org/download/ID/Juegos.zip/): cada archivo de adentro se puede bajar suelto
    if (zipIn && (zipIn[2] || /\/$/.test(m[2] || ''))) return iaZip(id, zipIn[1], '', zipIn[2] || '').then(function () { return out; });
    if (sub && WANT.test(sub)) { var nm0 = sub.split('/').pop(); out.push({ url: 'https://archive.org/download/' + encodeURIComponent(id) + '/' + sub.split('/').map(encodeURIComponent).join('/'), file: nm0, title: fileTitle(nm0), fmt: fmtOf(nm0), pack: PACKX.test(nm0), path: '' }); return Promise.resolve(out); }
    function item(iid, group, only) {
      return MV.getJSON('https://archive.org/metadata/' + encodeURIComponent(iid)).then(function (j) {
        if (!j || !j.files) { if (!group) throw new Error('Ese ítem de Internet Archive no existe o es privado'); return null; }
        if (!group && j.metadata && j.metadata.mediatype === 'collection') return 'collection';
        if (j.is_dark || (j.metadata && /^(true|1)$/i.test(String(j.metadata['access-restricted-item'] || '')))) { if (!group) throw new Error('Ese ítem de Internet Archive es de préstamo o restringido: solo se pueden usar los de descarga libre'); return null; }
        var files = j.files.filter(function (f) { SEEN.push(f.name || ''); return WANT.test(f.name || '') && (!only || String(f.name).indexOf(only + '/') === 0) && !/_(thumb|itemimage)\b|__ia_thumb/i.test(f.name); });
        var orig = files.filter(function (f) { return f.source === 'original'; });
        if (AUDIOW) {
          // Música: un solo archivo por canción; si el original es FLAC o WAV y hay MP3, el MP3 (más liviano para escuchar por internet)
          var by = {}; files.forEach(function (f) { var k = String(f.name).replace(/\.[^.\/]+$/, '').replace(/_vbr$|_64kb$|_128kb$/i, ''); (by[k] = by[k] || []).push(f); });
          files = Object.keys(by).map(function (k) { var l = by[k], l0 = l.filter(function (f) { return /\.mp3$/i.test(f.name) && f.source === 'original'; })[0] || l.filter(function (f) { return /\.mp3$/i.test(f.name) && !/_64kb/i.test(f.name); })[0] || l.filter(function (f) { return f.source === 'original'; })[0] || l[0];
            // el nombre, artista y número de la canción suelen venir en el original
            var tg = l.filter(function (f) { return f.title; })[0] || {}, pick = Object.assign({}, l0);
            ['title', 'artist', 'creator', 'album', 'track'].forEach(function (x) { if (!pick[x] && tg[x]) pick[x] = tg[x]; }); return pick; });
          files.sort(function (a, b) { return (parseInt(a.track, 10) || 0) - (parseInt(b.track, 10) || 0) || (a.name < b.name ? -1 : 1); });
        } else if (orig.length) files = orig;
        // Un ítem que es un solo .zip enorme con toda la colección adentro (típico de ROMs): se publica lo de adentro
        var big = files.filter(function (f) { return /\.(zip|7z|rar)$/i.test(f.name) && +f.size > 250e6; });
        if (WANT !== BOOKISH && files.length <= 3 && big.length) return big.reduce(function (pr, f) { return pr.then(function () { return iaZip(iid, f.name, group, ''); }); }, Promise.resolve()).then(function () { return out; });
        var base = 'https://archive.org/download/' + encodeURIComponent(iid) + '/';
        // Portada real del ítem (cover.jpg, folder.jpg, front.png…), nunca la imagen genérica de Internet Archive
        var imgs = j.files.filter(function (f) { return /\.(jpe?g|png|webp)$/i.test(f.name || '') && f.source === 'original' && !/thumb|__ia|_itemimage|spectrogram|\/.+\//i.test(f.name); });
        var cv = imgs.filter(function (f) { return /cover|front|folder|portada|caratula|album|art/i.test(f.name); })[0] || imgs[0];
        var iaCover = cv ? base + String(cv.name).split('/').map(encodeURIComponent).join('/') : '';
        files.forEach(function (f) {
          var nm = String(f.name).split('/').pop(), dir = String(f.name).split('/').slice(0, -1).filter(function (x) { return x !== only; }).join(' / ');
          out.push({ url: base + String(f.name).split('/').map(encodeURIComponent).join('/'), file: nm, title: fileTitle(nm), fmt: fmtOf(nm), pack: PACKX.test(nm), size: +f.size || 0,
            path: [group, dir].filter(Boolean).join(' / '), ia: iid, iaCover: iaCover, iaTitle: j.metadata && (Array.isArray(j.metadata.title) ? j.metadata.title[0] : j.metadata.title) || '',
            // datos de la canción que trae Internet Archive
            tagT: f.title || '', tagA: f.artist || f.creator || (j.metadata && (Array.isArray(j.metadata.creator) ? j.metadata.creator[0] : j.metadata.creator)) || '', tagAl: f.album || '', tagN: parseInt(f.track, 10) || 0 });
        });
        return out;
      });
    }
    function iaZip(iid, zip, group, inner) {
      var zu = 'https://archive.org/download/' + encodeURIComponent(iid) + '/' + zip.split('/').map(encodeURIComponent).join('/') + '/';
      return MV.getText(zu).then(function (html) {
        var names = [], seen = {}, mm, re1 = /[?&](?:amp;)?file=([^"'&<>]+)/g, re2 = /<a[^>]+href="[^"]*"[^>]*>([^<]+)<\/a>/g;
        while ((mm = re1.exec(html))) { var n = decodeURIComponent(mm[1].replace(/\+/g, ' ')); if (!seen[n]) { seen[n] = 1; names.push(n); } }
        if (!names.length) while ((mm = re2.exec(html))) { var n2 = mm[1].trim().replace(/&amp;/g, '&'); if (WANT.test(n2) && !seen[n2]) { seen[n2] = 1; names.push(n2); } }
        names.forEach(function (n) {
          SEEN.push(n);
          if (!WANT.test(n) || (inner && n.indexOf(inner.replace(/\/$/, '') + '/') !== 0)) return;
          var nm = n.split('/').pop(), dir = n.split('/').slice(0, -1).join(' / ');
          out.push({ url: zu + n.split('/').map(encodeURIComponent).join('/'), file: nm, title: fileTitle(nm), fmt: fmtOf(nm), pack: PACKX.test(nm), path: [group, dir].filter(Boolean).join(' / '), ia: iid });
        });
      });
    }
    return item(id, '', sub).then(function (r) {
      if (r !== 'collection') return out;
      // Colección: sus ítems más descargados (hasta 80)
      return MV.getJSON('https://archive.org/advancedsearch.php?q=' + encodeURIComponent('collection:(' + id + ')') + '&fl[]=identifier&fl[]=title&sort[]=downloads+desc&rows=80&page=1&output=json').then(function (sj) {
        var docs = (sj.response && sj.response.docs) || [];
        return docs.reduce(function (pr, d) { return pr.then(function () { return item(d.identifier, String(Array.isArray(d.title) ? d.title[0] : d.title || d.identifier).slice(0, 60)).catch(function () {}); }); }, Promise.resolve());
      }).then(function () { return out; });
    });
  }
  var SEEN = [];
  /** Lo que se vio en la última carpeta leída (para explicar por qué no salió nada). */
  MV.cloudSeen = function () { return SEEN; };
  function cloudBooks(u) {
    SEEN = [];
    return /mega(\.co)?\.nz\//i.test(u) ? megaBooks(u) : /mediafire\.com\//i.test(u) ? mfBooks(u) : /archive\.org\//i.test(u) ? iaBooks(u) : driveBooks(u);
  }
  MV.cloudBooks = cloudBooks;   // la Librería la usa para publicar una carpeta entera
  /** Archivos de una carpeta de Drive, MEGA o MediaFire que cumplan re (la Tienda la usa para carpetas de ROMs). */
  MV.cloudFiles = function (u, re) { var prev = WANT; WANT = re; var done = function () { WANT = prev; }; return cloudBooks(u).then(function (r) { done(); return r; }, function (e) { done(); throw e; }); };
  function buildFromBookLinks(list) {
    var hdr = list.user ? { Authorization: 'Basic ' + btoa(unescape(encodeURIComponent(list.user + ':' + (list.pass || '')))), Accept: 'application/atom+xml,application/opds+json,application/json,text/html,*/*' } : { Accept: 'application/atom+xml,application/opds+json,application/json,text/html,*/*' };
    var out = [], seen = {};
    var push = function (b, group) { if (!b.url || seen[b.url]) return; seen[b.url] = 1; out.push(linkBook(list, b, group)); };
    // Enlaces pegados (uno por línea)
    var clouds = [];
    (list.links || []).forEach(function (u) { if (isCloud(u)) clouds.push(u); else if (/^https?:\/\//i.test(u)) push({ url: u, pack: PACKX.test(u.split(/[?#]/)[0]) }); });
    var start = String(list.url || '').trim();
    if (start && isCloud(start)) { clouds.unshift(start); start = ''; }
    var cloudJob = clouds.reduce(function (pr, u) {
      return pr.then(function () {
        S.loadMsg = (list.name || 'Enlaces') + ': leyendo ' + (/mega/i.test(u) ? 'MEGA' : /mediafire/i.test(u) ? 'MediaFire' : /archive\.org/i.test(u) ? 'Internet Archive' : 'Google Drive') + '…'; MV.emit('catalog');
        return cloudBooks(u).then(function (arr) { arr.forEach(function (b) { push(b, b.path ? b.path.split(' / ').pop() : ''); }); });
      }).catch(function (e) { if (clouds.length === 1 && !start) throw e; });
    }, Promise.resolve());
    if (!start) return cloudJob.then(function () { if (!out.length) throw new Error('No encontré libros (PDF, EPUB, CBZ, CBR o CB7) en ese enlace'); return out; });
    if (!/^https?:\/\//i.test(start)) start = 'https://' + start;
    // Un archivo suelto
    if (BOOK_EXT.test(start)) { push({ url: start }); return cloudJob.then(function () { return out; }); }
    S.loadMsg = (list.name || 'Enlaces') + ': buscando libros…'; MV.emit('catalog');
    var visited = {}, queue = [{ url: start, title: '', depth: 0 }], pages = 0;
    function step() {
      var job = queue.shift();
      if (!job || pages >= 80 || out.length >= 5000) return Promise.resolve();
      if (visited[job.url]) return step();
      visited[job.url] = 1; pages++;
      return MV.getText(job.url, hdr).then(function (t) {
        var txt = String(t || '').trim(), res = null;
        if (/^</.test(txt) && /<feed[\s>]/i.test(txt.slice(0, 2000))) res = parseOpds(txt, job.url);
        else if (/^[\[{]/.test(txt)) {
          var j = JSON.parse(txt);
          if (j.publications || j.navigation || j.groups) res = parseOpds2(j, job.url);
          else if (Array.isArray(j) || Array.isArray(j.books)) {
            (Array.isArray(j) ? j : j.books).forEach(function (b) { if (typeof b === 'string') push({ url: b }); else if (b && (b.url || b.link || b.file)) push({ url: b.url || b.link || b.file, title: b.title || b.name, img: b.cover || b.img || b.image, desc: b.description || b.desc || b.sinopsis, author: b.author || b.autor }, b.category || b.group || b.categoria); });
            return;
          }
        } else if (/^<|<html/i.test(txt.slice(0, 500))) {
          // Una página web normal: se revisa como "Página web" (con sus categorías)
          if (job.depth === 0) return buildFromWeb(Object.assign({}, list, { url: job.url })).then(function (arr) { arr.forEach(function (it) { if (!seen[it.url]) { seen[it.url] = 1; if (list.user) it.auth = hdr.Authorization; out.push(it); } }); });
          return;
        } else {
          // Texto o M3U con enlaces
          (txt.match(/https?:\/\/[^\s"'<>]+/g) || []).forEach(function (u) { if (BOOK_EXT.test(u)) push({ url: u }); });
          return;
        }
        if (!res) return;
        var group = job.depth === 0 ? (list.name || res.title) : (job.title || res.title);
        res.books.forEach(function (b) { push(b, group); });
        res.feeds.forEach(function (f) { if (job.depth < 4) queue.push({ url: f.url, title: f.next ? job.title : f.title, depth: f.next ? job.depth : job.depth + 1 }); });
        S.loadMsg = (list.name || 'Enlaces') + ': ' + out.length + ' libros…'; MV.emit('catalog');
      }).catch(function (e) { if (job.depth === 0) throw new Error(/401|403/.test(e.message) ? 'Pide usuario y contraseña' : e.message); }).then(step);
    }
    return cloudJob.then(step).then(function () {
      if (!out.length) throw new Error('No encontré libros en ese enlace');
      return out;
    });
  }
  function buildFromWeb(list) {
    var start = list.url.trim(); if (!/^https?:\/\//i.test(start)) start = 'https://' + start;
    var origin = (start.match(/^(https?:\/\/[^\/]+)/i) || [start])[0];
    var rendered = 0, maxPages = list.deep === false ? 1 : 300, pages = {}, queue = [{ url: start, depth: 0, cat: '' }], pageList = [], done = 0, total = 0, nbooks = 0;
    S.loadMsg = (list.name || 'Página') + ': revisando…'; MV.emit('catalog');
    function worker() {
      var job = queue.shift(); if (!job || done >= maxPages) return Promise.resolve();
      if (pages[job.url]) return worker();
      pages[job.url] = 1; done++;
      return MV.getText(job.url, { 'User-Agent': 'Mozilla/5.0 (Linux; Android 12) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Mobile Safari/537.36', Accept: 'text/html,application/xhtml+xml' }).then(function (t) {
        var doc = parseHtml(t);
        // Página armada con JavaScript (sin videos en el HTML inicial): se abre en un navegador invisible y se lee ya armada
        if (!pageVideos(doc, job.url).length && !pageBooks(doc, job.url).length && MV.native && rendered < 40) {
          rendered++;
          S.loadMsg = (list.name || 'Página') + ': abriendo ' + (job.url.replace(/^https?:\/\//, '').slice(0, 50)) + '…'; MV.emit('catalog');
          return MV.call('renderHtml', [job.url, 5000]).then(function (d) { return d && d.html ? parseHtml(d.html) : doc; }).catch(function () { return doc; });
        }
        return doc;
      }).then(function (doc) {
        // Categoría de la página: la que ella misma declara (WordPress, Blogger…) o la del filtro/menú por el que se llegó
        var own = meta(doc, 'article:section') || txt(doc.querySelector('a[rel~="category"], .cat-links a, .post-categories a, .breadcrumb li:nth-last-child(2) a, nav[aria-label*="breadcrumb" i] li:nth-last-child(2) a'));
        var cat = (own || job.cat || '').slice(0, 40);
        var vs = pageVideos(doc, job.url), bs = pageBooks(doc, job.url, CAT_URL.test(job.url) || job.depth === 0 ? false : undefined);
        total += vs.length; nbooks += bs.length;
        pageList.push({ url: job.url, depth: job.depth, cat: cat, title: meta(doc, 'og:title') || txt(doc.querySelector('h1')) || txt(doc.querySelector('title')), img: absUrl(meta(doc, 'og:image'), job.url), desc: meta(doc, 'og:description') || meta(doc, 'description'), isCat: CAT_URL.test(job.url) || job.depth === 0, vids: vs, books: bs });
        if (job.depth < 3) siteLinks(doc, job.url, origin).forEach(function (l) {
          if (pages[l.url] || queue.length >= 3000) return;
          // El filtro o categoría de tu página (por su dirección, o por estar en el menú principal) pasa a ser la categoría en MiVibra
          var c = CAT_URL.test(l.url) && l.label ? l.label : job.depth === 0 ? (l.label || '') : job.cat;
          queue.push({ url: l.url, depth: job.depth + 1, cat: (c || '').slice(0, 40) });
        });
        S.loadMsg = (list.name || 'Página') + ': ' + done + ' páginas revisadas · ' + total + ' videos' + (nbooks ? ' · ' + nbooks + ' libros' : ''); MV.emit('catalog');
      }).catch(function (e) { if (job.depth === 0) throw e; }).then(worker);
    }
    // La primera página va sola (si falla, la lista falla); luego varias a la vez
    return worker().then(function () { var w = []; for (var i = 0; i < 5; i++) w.push(worker()); return Promise.all(w); }).then(function () {
      var claimed = {}, out = [], g = function (c) { return (list.name || 'Mi página') + (c ? ' · ' + c : ''); };
      var vkey = function (v) { return v.yt ? 'yt:' + v.yt : v.src; };
      // 1) Páginas de una serie (una página con varios videos que no es un listado ni una categoría): una "serie" con sus capítulos en orden
      pageList.filter(function (p) { return !p.isCat && p.vids.length >= 2; }).forEach(function (p) {
        var eps = p.vids.filter(function (v) { return !claimed[vkey(v)]; });
        if (eps.length < 2) return;
        eps.forEach(function (v) { claimed[vkey(v)] = 1; });
        out.push(tags({ key: 'video:' + MV.hash('page:' + p.url), type: 'video', name: p.title || eps[0].title, poster: p.img || eps[0].img, plot: p.desc || '', group: g(p.cat), page: p.url, list: list.id,
          eps: eps.map(function (v, n) { return { title: v.title && v.title !== p.title ? v.title : 'Video ' + (n + 1), url: v.yt ? 'yt:' + v.yt : v.src, yt: v.yt || '', embed: v.embed || '', img: v.img || '', desc: v.desc || '' }; }),
          added: Date.now() / 1000 }));
      });
      // 2) Videos sueltos
      pageList.forEach(function (p) {
        p.vids.forEach(function (v) {
          var k = vkey(v); if (claimed[k]) return; claimed[k] = 1;
          out.push(tags({ key: 'video:' + MV.hash(k), type: 'video', name: v.title, poster: v.img, plot: v.desc, group: g(p.cat), url: v.yt ? 'yt:' + v.yt : v.src, yt: v.yt || '', embed: v.embed || '', page: v.page, list: list.id }));
        });
      });
      // 3) Libros (EPUB, PDF, CBZ…): van a Lectura, con la categoría de tu página
      var seenB = {};
      pageList.forEach(function (p) {
        (p.books || []).forEach(function (b) { if (seenB[b.url]) return; seenB[b.url] = 1; out.push(bookItem(b, list, g(p.cat), p.url)); });
      });
      if (!out.length) throw new Error('No encontré videos ni libros en esa página');
      return out;
    });
  }

  /**
   * Capítulos al instante: se guardan en el equipo; al abrir la ficha aparecen de una (sin esperar al servidor)
   * y, si tienen más de 6 horas, se actualizan en segundo plano (onFresh avisa si llegaron capítulos nuevos).
   */
  MV.loadEpisodes = function (item, onFresh) {
    if (item._epsAt && Date.now() - item._epsAt < 30 * 60e3 && (item.episodes || []).length) return Promise.resolve(item.episodes);
    var k = 'eps:' + item.key + (item.xtMore && item.xtMore.length ? ':' + (item.xtMore.length + 1) : '');
    function fresh() {
      return fetchEpisodes(item).then(function (e) { item._epsAt = Date.now(); if (e && e.length) { MV.idbSet(k, { ts: Date.now(), eps: e }); MV.markAliveKey(item.key); } else if (item.type === 'series') MV.markDeadKey(item.key); return e || []; });
    }
    return MV.idbGet(k).catch(function () { return null; }).then(function (c) {
      if (c && c.eps && c.eps.length) {
        item.episodes = c.eps; item._epsAt = Date.now();
        if (Date.now() - c.ts > 6 * 3600e3) setTimeout(function () {
          var before = c.eps.length; item.episodes = item.xt ? item.episodes : [];
          fresh().then(function (e) { if (!e.length) item.episodes = c.eps; else if (onFresh && e.length !== before) onFresh(e); }, function () { item.episodes = c.eps; });
        }, 1500);
        return c.eps;
      }
      return fresh();
    });
  };
  /** Pide los capítulos al servidor (Xtream, addons, Jellyfin/Plex, Stalker). */
  function fetchEpisodes(item) {
    if (item.stks && !(item.episodes || []).length) return stkEpisodes(item);
    if ((item.jf || item.px) && !(item.episodes || []).length) return mediaEpisodes(item);
    if (item.st && !item.xt && !(item.episodes || []).length && MV.stremioEpisodes) return MV.stremioEpisodes(item).then(function (eps) { item.episodes = eps; return eps; });
    // Serie sin lista de capítulos propia (catálogos web, plataformas…): se buscan por nombre en tus addons
    var byAddons = function (eps) {
      if ((eps || []).length || item.type !== 'series' || !MV.stremioEpisodes || !(MV.stHasStreamers && MV.stHasStreamers())) return Promise.resolve(eps || []);
      return MV.stremioEpisodes(item).then(function (e2) { if (e2.length) item.episodes = e2; return e2; }).catch(function () { return eps || []; });
    };
    if (!item.xt) return byAddons(item.episodes || []);
    // Proveedores que ponen cada capítulo como una "serie" aparte: se piden todas y se juntan
    if (item.xtMore && item.xtMore.length) {
      var all = [item.xt].concat(item.xtMore);
      return Promise.all(all.map(function (x) { return xtSeriesEps(x, item).catch(function () { return []; }); })).then(function (arr) {
        var have = {}, eps = [];
        arr.forEach(function (a) { a.forEach(function (e) { var k2 = e.season + 'x' + e.ep; if (!have[k2]) { have[k2] = 1; eps.push(e); } }); });
        eps.sort(function (a, b) { return a.season - b.season || a.ep - b.ep; });
        item.episodes = eps; return eps;
      }).then(byAddons);
    }
    return xtSeriesEps(item.xt, item).then(function (eps) { item.episodes = eps; return eps; }).then(byAddons);
  }
  /** Título del capítulo sin el nombre de la serie ni la marca de temporada ("Serie (2026) S01 Serie - - Título" → "Título"). */
  function epTitle(t, series) {
    var x = MV.noEmoji(t || ''), nm = String(series || '').trim();
    if (nm) x = x.split(nm).join(' ');
    x = x.replace(/\((19|20)\d{2}\)/g, ' ').replace(RX.episode, ' ').replace(/\b[sS]\d{1,2}\b/g, ' ').replace(/^[\s\-–|:.,]+|[\s\-–|:.,]+$/g, '').replace(/\s*[-–]\s*[-–]\s*/g, ' - ').replace(/\s{2,}/g, ' ').trim();
    return x;
  }
  function xtSeriesEps(xt, item) {
    var list = S.lists.find(function (l) { return l.id === xt.list; });
    if (!list) return Promise.resolve([]);
    var base = xtBase(list), u = encodeURIComponent(list.user), p = encodeURIComponent(list.pass);
    return xtGet(list, 'get_series_info', '&series_id=' + xt.id).then(function (j) {
      var eps = [];
      var src = j.episodes || {};
      Object.keys(src).forEach(function (season) {
        (src[season] || []).forEach(function (e) {
          eps.push({ season: +season, ep: +e.episode_num, title: epTitle(e.title, item.name) || ('Episodio ' + e.episode_num), url: base + '/series/' + u + '/' + p + '/' + e.id + '.' + (e.container_extension || 'mp4'), ua: list.ua || '', plot: e.info && e.info.plot, img: e.info && e.info.movie_image });
        });
      });
      if (j.info) { item.plot = item.plot || j.info.plot; item.backdrop = item.backdrop || (j.info.backdrop_path && j.info.backdrop_path[0]); }
      return eps;
    });
  }

  // ---------- Carga y combinación de todas las listas ----------
  function retag(o) { if (o.type === 'book') return o; try { return tags(o); } catch (e) { return o; } }
  var ST_V = 7, ST_SESSION = {}; // sube cuando cambia la forma de leer los addons (fuerza recargarlos)
  /** Versión de TV: las listas que solo la app sabe leer (plugins, Jellyfin, Plex, páginas web, MAC…) se leen aquí y se le pasan */
  MV.natLoadOthers = function (each) {
    var NT = { m3u: 1, url: 1, file: 1, xtream: 1, stremio: 1, '': 1 };
    var ls = (S.lists || []).filter(function (l) { return MV.listOn(l) && !NT[l.type || ''] && l.type !== 'books'; });
    return ls.reduce(function (p, l) { return p.then(function () { return loadList(l, false, false).then(function (items) { each(l, items || []); }).catch(function () {}); }); }, Promise.resolve());
  };
  function loadList(list, force, bg, stale) { return MV.hold('list-' + list.id, 'Cargando lista · ' + String(list.name || '').slice(0, 50), loadList0(list, force, bg, stale)); }
  function loadList0(list, force, bg, stale) {
    // En segundo plano los addons se leen completos (todas las páginas de cada catálogo); al abrir, rápido
    var deep = !!bg && list.type === 'stremio' && P.stDeep !== false;
    var ck = 'list:' + list.id;
    return MV.idbGet(ck).then(function (cached) {
      // Las páginas web se actualizan cada hora (tus series nuevas aparecen solas); lo demás cada 12 horas
      var fresh = cached && cached.ts > Date.now() - (list.type === 'web' || list.type === 'fb' || list.type === 'books' ? 3600e3 : 12 * 3600e3) && cached.v === 8;
      // Listas M3U guardadas antes de juntar los capítulos en una sola serie: se vuelven a leer una vez
      var m3u = !list.type || list.type === 'm3u' || list.type === 'file';
      if (m3u && cached && cached.gv !== 3) { fresh = false; stale = false; }
      // Addons: si quedaron vacíos o se guardaron con una versión anterior de la app, se vuelven a pedir
      if (fresh && (list.type === 'stremio' || list.type === 'mvplugin') && (!cached.items.length || cached.sv !== ST_V)) fresh = false;
      // "Actualizar addons al abrir la app": la primera carga de cada sesión se pide de nuevo
      if (fresh && (list.type === 'stremio' || list.type === 'mvplugin') && P.stAutoRefresh && !ST_SESSION[list.id]) fresh = false;
      if (list.type === 'stremio' || list.type === 'mvplugin') ST_SESSION[list.id] = 1;
      // Addon guardado solo con la carga rápida: en segundo plano se completa con todo su catálogo
      if (fresh && deep && !cached.deep) fresh = false;
      // Al revés: una carga rápida no reemplaza un addon que ya está completo (en el TV se perdían miles de títulos
      // y por eso mostraba menos que el celular). El completo se renueva en segundo plano.
      if (cached && !force && !deep && cached.deep && list.type === 'stremio' && cached.v === 8 && cached.sv === ST_V && cached.items && cached.items.length && cached.ts > Date.now() - 48 * 3600e3) {
        if (!fresh) list._stale = true;
        return cached.items.map(retag);
      }
      // Lo guardado se vuelve a clasificar con las reglas actuales (+18, infantil, géneros, sin emojis)
      if (cached && !force && fresh) return cached.items.map(retag);
      // Mostrar ya lo guardado aunque tenga más de 12 horas; la lista se actualiza después en segundo plano, una por una
      if (cached && !force && stale && cached.v === 8 && cached.items && cached.items.length) { list._stale = true; return cached.items.map(retag); }
      list._stale = false;
      // «Actualizar» a mano: se descarga todo de nuevo (no se usan las partes guardadas)
      Object.defineProperty(list, '_fresh', { value: !!force, writable: true, configurable: true, enumerable: false });
      var job;
      if (list.type === 'xtream') job = buildFromXtream(list);
      else if (list.type === 'stalker') job = buildFromStalker(list);
      else if (list.type === 'jellyfin') job = buildFromJellyfin(list);
      else if (list.type === 'plex') job = buildFromPlex(list);
      else if (list.type === 'web') job = buildFromWeb(list);
      else if (list.type === 'books') job = buildFromBookLinks(list);
      else if (list.type === 'fb') job = buildFromFirebase(list);
      else if (list.type === 'mvplugin') job = MV.buildFromMvPlugin(list).then(function (arr) { return arr.map(retag); });
      // Fuentes de fuentes.js (TDT, Enigma2, nube, Internet Archive, servidores de música…)
      else if (MV.SRC && MV.SRC[list.type]) job = MV.SRC[list.type].build(list).then(function (arr) { return (arr || []).map(retag); });
      else if (list.type === 'stremio') job = MV.buildFromStremio(list, deep).then(function (arr) {
        // Si algún catálogo del addon no respondió esta vez, se conserva lo que traía antes (así no desaparece y vuelve a aparecer)
        var failed = list._stFailed || [];
        var old = (cached && cached.items) || [];
        if (old.length && (failed.length || !arr.length)) {
          var have = {}; arr.forEach(function (o) { have[o.key] = 1; });
          var keepAll = !arr.length || arr.length < old.length * 0.6;   // el addon casi no respondió: se deja todo lo de antes
          old.forEach(function (o) { if (!have[o.key] && (keepAll || failed.indexOf(o.src) >= 0)) { have[o.key] = 1; arr.push(o); } });
        }
        return arr.map(retag);
      });
      else if (list.type === 'file') job = MV.idbGet('raw:' + list.id).then(function (txt) { return MV.parseAnyList(txt || '', list); }).then(function (e) { return buildFromM3U(e, list); });
      else job = MV.getBig(list.url).then(function (txt) {
        if (isW3U(txt)) return MV.parseW3U(txt, list).then(function (e) { return buildFromM3U(e, list); });
        if (!/#EXTINF|#EXTM3U/i.test(txt.slice(0, 5000))) throw new Error('No parece una lista M3U ni W3U');
        return buildFromM3U(MV.parseM3U(txt, list), list);
      });
      return job.then(function (items) {
        var failedSecs = items._failed || [], partial = failedSecs.length > 0;
        if (partial && cached && cached.items) {
          // Lo que no cargó esta vez (por ejemplo las series) se toma de lo guardado, así no desaparece
          var miss = {}; failedSecs.forEach(function (t) { miss[t] = 1; });
          items = items.concat(cached.items.filter(function (o) { return miss[o.type]; }).map(retag));
        }
        // Nunca empeorar: si la lista llegó con muchos menos títulos que la copia buena guardada (el proveedor cortó,
        // tardó o bloqueó a este equipo), se conserva la copia anterior y se vuelve a intentar más tarde. Si llega corta
        // 3 veces seguidas, se acepta (el proveedor de verdad la achicó).
        var oldN = cached && cached.v === 8 && cached.items ? cached.items.length : 0;
        if (oldN >= 50 && items.length < oldN * 0.6 && list.type !== 'stremio' && (list.lowLoads || 0) < 2) {
          list.lowLoads = (list.lowLoads || 0) + 1;
          list.error = 'Llegó incompleta (' + items.length + ' de ' + oldN + '); se conserva la copia anterior y se reintentará';
          list.updated = Date.now();
          MV.idbSet(ck, Object.assign({}, cached, { ts: Date.now() - 11 * 3600e3 }));   // se vuelve a pedir en ~1 hora
          return cached.items.map(retag);
        }
        list.lowLoads = 0;
        // Cuántos canales, películas y series trajo (en Ajustes › Listas: así se ve si en este equipo faltó algo)
        var cn = {}; items.forEach(function (o) { cn[o.type] = (cn[o.type] || 0) + 1; }); list.counts = cn;
        list.count = items.length; list.updated = Date.now(); list.error = partial ? 'Algunas secciones no cargaron (' + failedSecs.join(', ') + '); se reintentará pronto' : '';
        // Para borrar listas vacías sin equivocarse: se recuerda si alguna vez trajo contenido y cuántas veces seguidas llegó vacía
        if (items.length) { list.hadItems = true; list.zeroLoads = 0; } else list.zeroLoads = (list.zeroLoads || 0) + 1;
        // Incompleta: se guarda como "vieja" para que se vuelva a pedir en la próxima actualización (no en 12 horas)
        MV.idbSet(ck, { ts: partial ? Date.now() - 12 * 3600e3 : Date.now(), v: 8, gv: 3, sv: ST_V, items: items, deep: deep }); listStamp(list.id);
        // La lista ya quedó guardada completa: las partes sueltas de Xtream ya no hacen falta
        // Igual con las páginas de un addon leído completo: la próxima actualización vuelve a pedirlas frescas
        if (list.type === 'stremio' && deep && !partial && list._pgKeys) list._pgKeys.forEach(function (k) { MV.idbDel(k); });
        if (list.type === 'xtream' && !partial) ['get_live_streams', 'get_vod_streams', 'get_series'].forEach(function (a) { MV.idbDel('xtsec:' + list.id + ':' + a); });
        if (list.type === 'stremio') { var dm = MV.load('listDeep', {}) || {}; dm[list.id] = deep ? 1 : 0; MV.save('listDeep', dm); }
        return items;
      }).catch(function (e) {
        list.error = e.message || 'Error';
        if (cached) return cached.items.map(retag); // sin internet: usa lo último que funcionó
        throw e;
      });
    });
  }

  /** Hace fn con cada elemento, de a n al tiempo (cargar todas las listas juntas llenaba la memoria del TV). */
  function pool(arr, n, fn) {
    var out = new Array(arr.length), k = 0;
    function next() { if (k >= arr.length) return Promise.resolve(); var i = k++; return Promise.resolve(fn(arr[i], i)).then(function (r) { out[i] = r; return next(); }); }
    var ws = []; for (var j = 0; j < Math.min(n, arr.length); j++) ws.push(next());
    return Promise.all(ws).then(function () { return out; });
  }
  MV.reloadCatalog = function (force) {
    // Si ya hay contenido en pantalla, se sigue mostrando mientras se actualiza (nada de "Cargando tus listas" otra vez)
    var had = S.items && S.items.length;
    if (!had) { S.loading = true; S.loadMsg = 'Cargando tus listas…'; MV.emit('catalog'); }
    var lists = S.lists.filter(function (l) { return MV.listOn(l); });
    var failed = [];
    // Primera vez en el equipo: antes no se mostraba NADA hasta terminar la última lista (con muchas listas o una lenta,
    // los usuarios esperaban más de media hora). Ahora: las listas rápidas primero, se muestra lo que va llegando
    // y una lista que tarda demasiado no frena a las demás (se reintenta después, en segundo plano).
    var RANK = { m3u: 0, web: 0, fb: 0, xtream: 1, mvplugin: 2, stremio: 3, mac: 4, stalker: 4 };
    var order = lists.map(function (l, i) { return i; }).sort(function (a, b) { return (RANK[lists[a].type] == null ? 2 : RANK[lists[a].type]) - (RANK[lists[b].type] == null ? 2 : RANK[lists[b].type]) || a - b; });
    var part = new Array(lists.length), doneN = 0, lastShow = 0, showing = false, TV = MV.lowMem || (MV.device && MV.device.tv);
    function showPartial() {
      if (had || showing) return;
      var gap = S.items && S.items.length ? (TV ? 25000 : 10000) : 0;
      if (Date.now() - lastShow < gap) return;
      showing = true; lastShow = Date.now();
      combine(lists.map(function (l, j) { return part[j] || []; }), true).then(function (ok) {
        showing = false;
        if (ok !== false && S.items && S.items.length && S.loading) { S.loading = false; MV.emit('catalog'); }
        else if (ok !== false) MV.emit('catalog');
      }, function () { showing = false; });
    }
    // Un addon entrega sus portadas apenas tiene la primera página de cada catálogo
    function onPart(l, i) { onPartOf(l, had ? null : function (items) { part[i] = items; lastShow = Math.min(lastShow, Date.now() - (TV ? 17000 : 7500)); showPartial(); }); }
    var LIMIT = TV ? 150000 : 120000;
    return pool(order, TV ? 1 : 3, function (i) {
      var l = lists[i], f = typeof force === 'function' ? force(l) : force;
      onPart(l, i);
      var p = loadList(l, f, false, !f);
      p.then(function () { onPartOf(l, null); }, function () { onPartOf(l, null); });
      // Si una lista tarda demasiado la primera vez, se sigue con las demás (queda para actualizarse en segundo plano)
      var slow = had ? p : Promise.race([p, new Promise(function (r) { setTimeout(function () { r('__slow'); }, LIMIT); })]);
      return slow.then(function (items) {
        if (items === '__slow') { l._stale = true; return part[i] || []; }
        return items;
      }).catch(function (e) { failed.push(l.name + ': ' + e.message); if (!l.count) l.zeroLoads = (l.zeroLoads || 0) + 1; return []; }).then(function (items) {
        part[i] = items; doneN++;
        if (!had) { S.loadMsg = 'Cargando tus listas (' + doneN + ' de ' + lists.length + ')…'; if (S.loading) MV.emit('catalog'); }
        if (items && items.length) showPartial();
        return items;
      });
    }).then(function () { return part; }).then(function (all) {
      // Listas con 0 elementos: se eliminan solas (si nunca trajeron nada, de una; si antes funcionaban, tras 2 cargas vacías seguidas)
      if (P.pruneEmpty !== false && MV.acct && MV.acct.canEditList) {
        // Solo las recién agregadas en este equipo: si una lista falla aquí pero funciona en otro equipo, no se borra de todos
        var gone = lists.filter(function (l, i) { return l.type !== 'stremio' && MV.acct.canEditList(l) && !(all[i] || []).length && !l.count && !l.hadItems && l.zeroLoads >= 1 && Date.now() - (l.added || 0) < 15 * 60e3; });
        if (gone.length) {
          var ids = gone.map(function (l) { return l.id; });
          all = all.filter(function (_, i) { return ids.indexOf(lists[i].id) < 0; });
          MV.addTombs(ids);
          S.lists = S.lists.filter(function (l) { return ids.indexOf(l.id) < 0; });
          ids.forEach(function (id) { MV.idbDel('list:' + id); MV.idbDel('raw:' + id); });
          MV.saveLists();
          failed = failed.filter(function (f) { return !gone.some(function (l) { return f.indexOf(l.name + ':') === 0; }); });
          MV.toast(gone.length === 1 ? 'Se eliminó “' + gone[0].name + '” porque quedó con 0 elementos' : 'Se eliminaron ' + gone.length + ' listas que quedaron con 0 elementos', 5000);
        }
      }
      // Un solo aviso aunque fallen muchas (con 27 MAC no se llena la pantalla de mensajes)
      if (failed.length === 1) MV.toast('“' + failed[0].replace(': ', '”: '), 4000);
      else if (failed.length > 1) MV.toast(failed.length + ' listas no cargaron. Revísalas en Ajustes › Listas (puedes borrarlas juntas con "Seleccionar varias" › "Las que fallan").', 6000);
      MV.saveLists();
      lastAll = all; setAll(lists, all);
      return combine(all, true).then(function () {
      S.loading = false; MV.emit('catalog');
      MV.loadEpg(false);
      // Las que se mostraron con lo guardado (más de 12 h) se actualizan ahora, de a una, sin bloquear
      var stale = lists.map(function (l, i) { return l._stale ? i : -1; }).filter(function (i) { return i >= 0; });
      if (stale.length) setTimeout(function () { refreshInBackground(lists, stale); }, 8000);
      setTimeout(function () { MV.checkDupes(false); }, 4000);
      // Después de la carga rápida, los addons se completan en segundo plano con todo su catálogo
      if (P.stDeep !== false) setTimeout(function () {
        var idx = lists.map(function (l, i) { return l.type === 'stremio' ? i : -1; }).filter(function (i) { return i >= 0 && lastAll === all; });
        if (idx.length) refreshInBackground(lists, idx);
      }, 30000);
      });
    });
  };

  // ---------- Cambios de listas sin recargar todo ----------
  // Lo último cargado de cada lista (por id): al activar, agregar o quitar una lista solo se carga ESA y se vuelve a combinar.
  var ALLBY = {}, ALLSIG = {};
  function lsig(l) { return [l.url || '', l.host || '', l.user || '', l.pass || '', l.mac || '', l.xtFormat || ''].join('|'); }
  function onPartOf(l, fn) { Object.defineProperty(l, '_onPart', { value: fn ? function (its) { fn(its.map(function (o) { return retag(o); })); } : null, writable: true, configurable: true, enumerable: false }); }
  function setAll(lists, all) { lists.forEach(function (l, i) { if (all[i]) { ALLBY[l.id] = all[i]; ALLSIG[l.id] = lsig(l); } }); curSig = activeSig(); }
  // Qué listas (y con qué dirección) forman lo que está en pantalla
  var curSig = '';
  function activeSig() { return S.lists.filter(function (l) { return MV.listOn(l); }).map(function (l) { return l.id + '=' + lsig(l); }).join('\n'); }
  function readCaches(lists) {
    return pool(lists, (MV.lowMem || (MV.device && MV.device.tv)) ? 1 : 3, function (l) {
      return MV.idbGet('list:' + l.id).then(function (c) { return c && c.v >= 7 && c.items ? c : null; }).catch(function () { return null; });
    });
  }
  var syncing = null, syncAgain = false;
  MV.syncCatalog = function () {
    if (syncing) { syncAgain = true; return syncing; }
    var lists = S.lists.filter(function (l) { return MV.listOn(l); });
    if (!S.items || !S.items.length) return MV.startCatalog();   // primera vez: Inicio guardado, catálogo guardado o copia de la nube
    if (S.partial && starting) return starting;
    // La sincronización de la cuenta avisa cambios de nombre, orden, etc.: si las listas activas son las mismas, no se toca nada
    if (curSig && activeSig() === curSig) return Promise.resolve();
    if (!lastAll) {
      // Se abrió desde el catálogo guardado: se leen las listas guardadas (sin descargar) y luego se aplica solo el cambio
      syncing = readCaches(lists).then(function (caches) {
        var all = caches.map(function (c) { return c ? c.items : []; });
        return chunked(all, function (it, i, arr) { arr[i] = retag(it); }).then(function () {
          lists.forEach(function (l, i) { if (caches[i]) { ALLBY[l.id] = all[i]; ALLSIG[l.id] = lsig(l); } });
          lastAll = all; syncing = null; return MV.syncCatalog();
        });
      }, function () { syncing = null; return MV.reloadCatalog(false); });
      return syncing;
    }
    // Nuevas, o cuya dirección/usuario cambió
    var need = lists.filter(function (l) { return !ALLBY[l.id] || ALLSIG[l.id] !== lsig(l); });
    if (need.length === 1) MV.toast('Agregando “' + need[0].name + '”…', 2500);
    syncing = pool(need, (MV.lowMem || (MV.device && MV.device.tv)) ? 1 : 2, function (l) {
      var changed = ALLBY[l.id] && ALLSIG[l.id] !== lsig(l);
      // Addon recién agregado: sus portadas se ven en segundos, mientras se lee el resto
      onPartOf(l, function (items) { ALLBY[l.id] = items; combine(lists.map(function (x) { return ALLBY[x.id] || []; }), true).then(function (ok) { if (ok !== false) MV.emit('catalog'); }); });
      return loadList(l, changed, false, !changed).then(function (items) { onPartOf(l, null); return items; }, function (e) { onPartOf(l, null); throw e; }).then(function (items) { ALLBY[l.id] = items; ALLSIG[l.id] = lsig(l); }, function (e) { l.error = e.message || 'Error'; ALLBY[l.id] = []; ALLSIG[l.id] = lsig(l); });
    }).then(function () {
      // Lo de listas apagadas o borradas se suelta de la memoria
      var on = {}; lists.forEach(function (l) { on[l.id] = 1; }); Object.keys(ALLBY).forEach(function (id) { if (!on[id]) delete ALLBY[id]; });
      var all = lists.map(function (l) { return ALLBY[l.id] || []; });
      lastAll = all; curSig = activeSig(); MV.saveLists();
      return combine(all, true);
    }).then(function () {
      MV.emit('catalog'); syncing = null;
      var stale = lists.map(function (l, i) { return l._stale ? i : -1; }).filter(function (i) { return i >= 0; });
      if (stale.length) setTimeout(function () { refreshInBackground(lists, stale); }, 8000);
      if (syncAgain) { syncAgain = false; return MV.syncCatalog(); }
    }, function (e) { syncing = null; console.warn(e); });
    return syncing;
  };

  /**
   * Arranque rápido: muestra de una vez lo último que se cargó (aunque tenga más de 12 horas)
   * y actualiza en segundo plano solo las listas viejas, sin hacer esperar.
   * Si nunca se ha cargado nada (primera vez), hace la carga normal.
   */
  var bgRunning = false;
  var starting = null;
  MV.startCatalog = function () {
    if (starting) return starting;
    var lists = S.lists.filter(function (l) { return MV.listOn(l); });
    if (!lists.length) return Promise.resolve();
    // Android TV con la versión nativa abierta: el catálogo web no se carga (pesa mucho en memoria) hasta que vuelvas a la app normal
    var A0 = window.Android;
    if (A0 && A0.nativeMode && A0.nativeMode()) {
      return (starting = new Promise(function (res) { (function w() { if (A0.nativeMode()) setTimeout(w, 2000); else res(); })(); }).then(function () { starting = null; return MV.startCatalog(); }));
    }
    var homeOk = openHome();
    // Con el Inicio guardado ya pintado, el catálogo grande se lee después de elegir el perfil: leerlo bloqueaba la
    // pantalla de perfiles unos segundos en los TV y el toque para entrar tardaba en responder
    var gate = !homeOk ? Promise.resolve() : new Promise(function (res) {
      // Después de elegir el perfil espera a que dejes de moverte por el Inicio (máx. 10 s): leer el catálogo grande
      // mientras navegas trababa el paso de un ícono a otro
      var done = false, t0, go = function () { if (done) return; done = true; t0 = Date.now(); (function w() { var idle = Date.now() - Math.max(MV._lastKey || 0, MV._lastTouch || 0) > 1500; if ((idle && Date.now() - t0 > 900) || Date.now() - t0 > 10000) res(); else setTimeout(w, 300); })(); };
      if (!MV.viewName || MV.viewName() !== 'profiles') return go();
      MV.on('profile', go); setTimeout(go, 20000);
    });
    var pr = starting = gate.then(openSnap).then(function (fast) {
      if (!fast) return startFull(lists);
      S.loading = false; MV.emit('catalog');
      MV.loadEpg(false);
      if (snapListsChanged) {
        snapListsChanged = false;
        setTimeout(function () { MV.reloadCatalog(false); }, (MV.lowMem || (MV.device && MV.device.tv)) ? 20000 : 3000);
        return;
      }
      // En segundo plano (sin apuro): se leen las listas guardadas para poder actualizarlas y combinarlas después.
      // Solo si hay algo que actualizar: leerlas todas duplica la memoria y en TV modestos cerraba la app.
      var tsm = MV.load('listTs', {}) || {}, dpm = MV.load('listDeep', {}) || {};
      var anyStale = lists.some(function (l) {
        // Addon que en este equipo nunca se completó: hay que completarlo (si no, el TV ve menos que el celular)
        if (l.type === 'stremio' && P.stDeep !== false && !dpm[l.id]) return true;
        var age = l.type === 'web' || l.type === 'fb' ? 3600e3 : 12 * 3600e3;
        return !tsm[l.id] || tsm[l.id] < Date.now() - age || (P.stAutoRefresh && (l.type === 'stremio' || l.type === 'mvplugin'));
      });
      var newer = snapNewer; snapNewer = false;
      if (!anyStale && !newer) return;
      setTimeout(function () {
        if (lastAll) return;   // ya se leyeron (p. ej. por un cambio de listas)
        readCaches(lists).then(function (caches) {
          var all = caches.map(function (c) { return c ? c.items : []; });
          return chunked(all, function (it, i, arr) { arr[i] = retag(it); }).then(function () {
            if (!lastAll) { lastAll = all; setAll(lists, all); }
            setTimeout(function () { MV.checkDupes(false); }, 4000);
            var stale = lists.map(function (l, i) {
              var c = caches[i], age = l.type === 'web' || l.type === 'fb' ? 3600e3 : 12 * 3600e3;
              return !c || c.ts < Date.now() - age || (P.stAutoRefresh && (l.type === 'stremio' || l.type === 'mvplugin')) || (l.type === 'stremio' && P.stDeep !== false && !c.deep) ? i : -1;
            }).filter(function (i) { return i >= 0; });
            if (stale.length) { snapNewerPending = newer; refreshInBackground(lists, stale); }
            else if (newer) applyWhenIdle();
          });
        });
      }, (MV.lowMem || (MV.device && MV.device.tv)) ? 45000 : 12000);
    });
    pr.then(function () { starting = null; }, function () { starting = null; });
    return pr;
  };
  function startFull(lists) {
    return readCaches(lists).then(function (caches) {
      if (!caches.some(function (c) { return c && c.items.length; })) {
        return openImg().then(function (ok) {
          if (!ok) return MV.reloadCatalog(false);
          S.loading = false; MV.emit('catalog'); MV.loadEpg(false);
        });
      }
      var all = caches.map(function (c) { return c ? c.items : []; });
      S.loading = true; S.loadMsg = 'Preparando tu contenido…';
      return chunked(all, function (it, i, arr) { arr[i] = retag(it); }).then(function () {
        lastAll = all; setAll(lists, all); return combine(all, true);
      }).then(function (ok) {
      if (ok === false) return;
      S.loading = false; MV.emit('catalog');
      MV.loadEpg(false);
      setTimeout(function () { MV.checkDupes(false); }, 6000);
      // Solo las listas viejas o sin guardar se vuelven a pedir, una por una y sin bloquear la pantalla
      var stale = lists.map(function (l, i) {
        var c = caches[i], age = l.type === 'web' || l.type === 'fb' ? 3600e3 : 12 * 3600e3;
        return !c || c.ts < Date.now() - age ? i : -1;
      }).filter(function (i) { return i >= 0; });
      if (stale.length) setTimeout(function () { refreshInBackground(lists, stale); }, 5000);
      });
    });
  }
  function refreshInBackground(lists, idxs) {
    if (bgRunning) return;
    bgRunning = true;
    var changed = false, k = 0;
    function next() {
      if (k >= idxs.length) return Promise.resolve();
      var i = idxs[k++], l = lists[i];
      return loadList(l, false, true).then(function (items) {
        if (lastAll && lastAll[i] !== undefined && items && items.length) { lastAll[i] = items; ALLBY[l.id] = items; ALLSIG[l.id] = lsig(l); changed = true; }
      }).catch(function () {}).then(next);
    }
    // En TV de a una (menos memoria al mismo tiempo)
    var lowm = MV.lowMem || (MV.device && MV.device.tv);
    Promise.all(lowm ? [next()] : [next(), next()]).then(function () {
      bgRunning = false;
      MV.saveLists();
      if (!changed && !snapNewerPending) return;
      applyWhenIdle();
    });
  }
  var snapNewerPending = false;

  // ---------- Extraer listas y addons: descarga de nuevo todo lo sincronizado, una por una, mostrando el avance ----------
  // Resultado por lista (canales, películas, series o error) en MV.EXT; queda guardado el último en 'extractLast'.
  MV.EXT = MV.load('extractLast', null);
  MV.extractLists = function (onTick) {
    if (MV.EXT && MV.EXT.running) { if (onTick) MV.EXT.onTick = onTick; return MV.EXT.p; }
    var lists = S.lists.filter(function (l) { return MV.listOn(l); });
    if (!lists.length) { MV.toast('No hay listas activas en este equipo'); return Promise.resolve(); }
    var E = MV.EXT = { running: true, at: Date.now(), n: lists.length, i: 0, cur: '', rows: [], onTick: onTick || null };
    var task = E.task = MV.bg ? MV.bg.start('Extraer listas y addons') : null;
    E.paused = function () { return !!(task && task._paused && task._paused()); };
    var tick = function () {
      var t = E.i + ' de ' + E.n + (E.cur ? ' · ' + E.cur : '') + ' · ' + E.rows.reduce(function (a, r) { return a + (r.count || 0); }, 0).toLocaleString('es') + ' títulos';
      if (task) task.set(t);
      if (E.onTick) try { E.onTick(E); } catch (e) {}
    };
    var k = 0;
    function next() {
      return (task && task.gate ? task.gate() : Promise.resolve()).then(function () {
        if ((task && task.stopped && task.stopped()) || k >= lists.length) return;
        var l = lists[k++], t0 = Date.now();
        E.i = k; E.cur = l.name || 'Lista'; tick();
        // Addons completos (todas las páginas); listas M3U, Xtream y demás desde cero
        return loadList(l, true, true).then(function (items) {
          var cn = {}; (items || []).forEach(function (o) { cn[o.type] = (cn[o.type] || 0) + 1; });
          E.rows.push({ id: l.id, name: l.name || 'Lista', type: l.type || 'm3u', count: (items || []).length, live: cn.live || 0, movie: cn.movie || 0, series: cn.series || 0, err: l.error || '', s: Math.round((Date.now() - t0) / 1000) });
        }, function (e) {
          E.rows.push({ id: l.id, name: l.name || 'Lista', type: l.type || 'm3u', count: 0, err: (e && e.message) || 'No cargó', s: Math.round((Date.now() - t0) / 1000) });
        }).then(next);
      });
    }
    E.p = next().then(function () {
      var stopped = task && task.stopped && task.stopped();
      E.running = false; E.end = Date.now(); E.stopped = !!stopped; E.cur = '';
      E.task = null;
      MV.save('extractLast', { at: E.at, end: E.end, n: E.n, i: E.i, stopped: E.stopped, rows: E.rows });
      MV.saveLists();
      var tot = E.rows.reduce(function (a, r) { return a + (r.count || 0); }, 0), bad = E.rows.filter(function (r) { return !r.count || r.err; }).length;
      if (task) task.done((stopped ? 'Extracción detenida: ' : 'Listas extraídas: ') + E.rows.length + ' de ' + E.n + ' · ' + tot.toLocaleString('es') + ' títulos' + (bad ? ' · ' + bad + ' con problemas' : ''));
      if (E.onTick) try { E.onTick(E); } catch (e) {}
      // Se arma el catálogo con lo extraído (sin volver a descargar)
      return MV.reloadCatalog(false);
    });
    return E.p;
  };
  // Se combina cuando no se esté usando el control (para que nada se mueva mientras navegas)
  function applyWhenIdle() {
    snapNewerPending = false;
    (function apply() {
      if (S.loading || !lastAll) return;
      if (S.fromImg && lastAll.some(function (a) { return !a || !a.length; })) return;   // faltan listas: se queda la copia completa
      if (Date.now() - (MV._lastKey || 0) < 4000 || (MV.modalOpen && MV.modalOpen())) { setTimeout(apply, 3000); return; }
      combine(lastAll, true).then(function (ok) { if (ok !== false) MV.emit('catalog'); });
    })();
  }

  // ---------- Canales repetidos: probar todas las señales y quedarse con la que funciona ----------
  var PROBE_TTL = 6 * 3600e3;
  var PROBE = MV.load('probe', {});
  S.dupes = { total: 0, done: 0, fixed: 0, running: false };
  function applyProbe(it) {
    var c = it.cands || [it.url], now = Date.now();
    var r = c.map(function (u) { var p = PROBE[u]; return p && now - p.ts < PROBE_TTL ? p : null; });
    if (r.some(function (x) { return !x; })) return false;
    var good = c.map(function (u, i) { return { u: u, p: r[i] }; }).filter(function (x) { return x.p.ok; })
      .sort(function (a, b) {
        // Primero la mejor calidad (4K, FHD, HD…); entre iguales, la que responde más rápido. Una señal muy lenta (>4 s) pierde.
        var qa = (it.qs && it.qs[a.u]) || 15, qb = (it.qs && it.qs[b.u]) || 15;
        if (a.p.ms > 4000 !== b.p.ms > 4000) return a.p.ms > 4000 ? 1 : -1;
        return qb - qa || a.p.ms - b.p.ms;
      });
    if (good.length) { it.url = good[0].u; it.alts = good.slice(1).map(function (x) { return x.u; }); it.dead = false; }
    else { it.dead = true; }
    return true;
  }
  function saveProbe() {
    var keys = Object.keys(PROBE);
    if (keys.length > 6000) keys.sort(function (a, b) { return PROBE[a].ts - PROBE[b].ts; }).slice(0, keys.length - 5000).forEach(function (k) { delete PROBE[k]; });
    MV.save('probe', PROBE);
  }
  // ---------- «Solo canales que funcionan»: cada canal se prueba (unos pocos a la vez) y el resultado se guarda 12 h ----------
  var LIVE_TTL = 12 * 3600e3;
  MV.probeOf = function (it) {
    var p = it && PROBE[it.url];
    if (p && Date.now() - p.ts < LIVE_TTL) return p.ok;
    return it && it.dead ? false : undefined;
  };
  var LCHK = { run: 0, done: 0, total: 0, bad: 0 };
  MV.liveCheckState = function () { return LCHK; };
  /** Prueba los canales que faltan (en orden) hasta 'max'; onStep se llama cada tanto para refrescar */
  MV.liveCheck = function (items, max, onStep) {
    if (!MV.native || !(window.Android && window.Android.probe)) return;
    var todo = items.filter(function (i) { return i.url && MV.probeOf(i) === undefined; }).slice(0, max || 600);
    var token = ++LCHK.run; LCHK.done = 0; LCHK.total = todo.length; LCHK.bad = 0;
    if (!todo.length) { LCHK.total = 0; return; }
    var idx = 0;
    function batch() {
      if (token !== LCHK.run || MV.playing) { if (token === LCHK.run && MV.playing) setTimeout(batch, 5000); return; }
      var part = todo.slice(idx, idx + 8); idx += part.length;
      if (!part.length) { LCHK.total = 0; saveProbe(); if (onStep) onStep(true); return; }
      MV.call('probe', [JSON.stringify(part.map(function (it) { return { url: MV.xtFresh ? MV.xtFresh(it.url) : it.url, ua: it.ua || '', ref: it.ref || '' }; }))]).then(function (res) {
        var ts = Date.now();
        part.forEach(function (it, i) { var x = (res || [])[i] || {}; PROBE[it.url] = { ok: !!x.ok, ms: x.ms || 99999, ts: ts }; if (!x.ok) LCHK.bad++; });
      }).catch(function () {}).then(function () {
        LCHK.done += part.length;
        if (LCHK.done % 40 === 0) saveProbe();
        if (onStep) onStep(false);
        setTimeout(batch, 120);
      });
    }
    batch();
  };
  MV.liveCheckStop = function () { LCHK.run++; LCHK.total = 0; };
  MV.checkDupes = function (force) {
    if (!MV.native || S.dupes.running) return Promise.resolve();
    if (force) PROBE = {};
    var todo = S.live.filter(function (i) { return i.cands && i.cands.length > 1 && !applyProbe(i); });
    var all = S.live.filter(function (i) { return i.cands && i.cands.length > 1; });
    S.dupes = { total: all.length, done: all.length - todo.length, fixed: 0, running: todo.length > 0 };
    if (!todo.length) { MV.emit('dupes'); return Promise.resolve(); }
    var idx = 0;
    function worker() {
      if (idx >= todo.length) return Promise.resolve();
      var it = todo[idx++], c = it.cands.slice(0, 7);
      return MV.call('probe', [JSON.stringify(c.map(function (u) { return { url: u, ua: it.ua || '', ref: it.ref || '' }; }))]).then(function (res) {
        var ts = Date.now();
        c.forEach(function (u, i) { var x = res[i] || {}; PROBE[u] = { ok: !!x.ok, ms: x.ms || 99999, ts: ts }; });
        it.cands = c;
        var before = it.url; applyProbe(it);
        if (it.url !== before) S.dupes.fixed++;
      }).catch(function () {}).then(function () { S.dupes.done++; if (S.dupes.done % 10 === 0) { saveProbe(); MV.emit('dupes'); } return worker(); });
    }
    return Promise.all([worker(), worker(), worker()]).then(function () {
      S.dupes.running = false; saveProbe(); MV.emit('dupes');
    });
  };

  /** Nombre de canal comparable entre listas: sin país, calidad ni notas ("CO: Caracol TV HD (720p)" = "Caracol TV"). */
  function liveName(n) {
    return MV.norm(String(n || '').replace(/^\s*[\[|(]?\s*[a-z]{2,5}\s*[\]|):]\s*/i, '').replace(/\([^)]*\)|\[[^\]]*\]/g, ''));
  }
  // 4K solo gana en pantallas 4K: en TV 1080p y celulares se ve igual que Full HD pero tarda mucho más en arrancar
  var UHD_OK = (function () { try { return !MV.lite && Math.max(screen.width, screen.height) * (window.devicePixelRatio || 1) >= 3000; } catch (e) { return false; } })();
  /** Calidad según el nombre, la categoría y el enlace: 4K > FHD/1080 > HD/720 > SD. Latino/español suma; CAM/TS resta. */
  function qScore(it) {
    var t = (it.name || '') + ' ' + (it.group || '') + ' ' + (it.url || '').split('?')[0];
    var q = /\b(4k|uhd|2160p?)\b/i.test(t) ? (UHD_OK ? 40 : 25) : /\b(fhd|full ?hd|1080p?)\b/i.test(t) ? 30 : /\b(hd|720p?)\b/i.test(t) ? 20 : /\b(sd|480p?|360p?)\b/i.test(t) ? 10 : 15;
    if (/\b(cam|camrip|hdcam|telesync)\b/i.test(t) || /\bTS\b/.test(it.name || '')) q -= 20;
    // Idioma: con "Solo español latino" la versión latina gana siempre; si no, suma un poco
    if (it.lang === 'lat') q += P.latOnly ? 30 : 6; else if (it.lang === 'es' || /\bdual\b/i.test(t)) q += 3; else if (it.lang === 'cast') q += 1;
    if (/\b(sub|subs|subtitulad[ao]|vose|vos)\b/i.test(t)) q -= 3;
    if (/\b(hevc|x265|h265)\b/i.test(t)) q += 1;
    // Servidores que suelen fallar (aprendido al reproducir) pierden prioridad frente a las otras listas
    if (MV.hostPenalty) q += MV.hostPenalty(it.url);
    return q;
  }
  var lastAll = null, redupeT = null;
  /** Vuelve a combinar cuando TMDB descubre que dos títulos son la misma película (espera a que no se esté usando el control). */
  var redupeBusy = false, redupeAt = 0;
  MV.redupeLater = function () {
    clearTimeout(redupeT);
    // Volver a combinar todo el catálogo es pesado: en un TV box, hacerlo de un tirón cada pocos minutos lo dejaba congelado.
    // Ahora va en pedazos (el control sigue respondiendo), nunca mientras ves algo, y como mucho cada 3 min (10 en equipos lentos).
    var gap = (MV.lite || (MV.device && MV.device.tv)) ? 10 * 60e3 : 3 * 60e3;
    redupeT = setTimeout(function again() {
      if (!lastAll || S.loading) return;
      if (redupeBusy || MV.playing || Date.now() - (MV._lastKey || 0) < 4000 || (MV.modalOpen && MV.modalOpen())) { redupeT = setTimeout(again, 5000); return; }
      var wait = redupeAt + gap - Date.now(); if (wait > 0) { redupeT = setTimeout(again, wait); return; }
      redupeBusy = true; redupeAt = Date.now();
      // Lo aprendido de TMDB en esta sesión (géneros, año, ficha) se aplica también a las copias originales
      chunked(lastAll, function (o) { if (o.type !== 'live') retag(o); })
        .then(function () { return combine(lastAll, true); })
        .then(function (r) { redupeBusy = false; if (r !== false) MV.emit('catalog'); }, function () { redupeBusy = false; });
    }, 8000);
  };
  /** Recorre listas grandes en pedazos de ~24 ms y cede el control entre uno y otro: la app sigue respondiendo al control
      mientras arma el catálogo (antes, con listas de cientos de miles de títulos, el TV box se congelaba casi un minuto). */
  function chunked(arrs, fn) {
    return new Promise(function (res) {
      var a = 0, i = 0;
      (function run() {
        var t = Date.now();
        while (a < arrs.length) {
          var arr = arrs[a];
          while (i < arr.length) {
            fn(arr[i], i, arr); i++;
            if ((i & 127) === 0 && Date.now() - t > 24) { setTimeout(run, 0); return; }
          }
          a++; i = 0;
        }
        res();
      })();
    });
  }
  MV.chunked = chunked;
  function derive(items, partial) {
    if (!partial) S.partial = null;
    // Catálogos guardados de antes: el anime que no es de Crunchyroll deja de figurar como Crunchyroll
    for (var di = 0; di < items.length; di++) { var x = items[di]; if (x.platform === 'crunchyroll' && x.anime && !/crunchy/i.test((x.group || '') + ' ' + (x.src || '') + ' ' + (x.name || ''))) x.platform = ''; }
    S.live = items.filter(function (i) { return i.type === 'live'; });
    S.live.forEach(function (i) { if (i.cands) applyProbe(i); });
    // Las novelas van en su propia sección (no se mezclan con Películas ni Series)
    S.movies = items.filter(function (i) { return i.type === 'movie' && (!i.novela || i.novelaAuto); }).sort(function (a, b) { return (b.added || 0) - (a.added || 0); });
    S.series = items.filter(function (i) { return i.type === 'series' && (!i.novela || i.novelaAuto); });
    S.novelas = items.filter(function (i) { return i.novela && (i.type === 'series' || i.type === 'movie'); });
  }
  // ---------- Catálogo listo guardado (abre al instante) ----------
  // Armar el catálogo (clasificar y juntar duplicados de cientos de miles de títulos) tarda mucho en un TV box.
  // El resultado se guarda y, si nada cambió (mismas listas, mismas versiones guardadas, mismos ajustes), se abre directo.
  var SNAP_V = 2;   // sube cuando cambia cómo se combinan las listas (fuerza volver a combinar)
  function listStamp(id) { var m = MV.load('listTs', {}) || {}; m[id] = Date.now(); MV.save('listTs', m); }
  function snapSig() {
    var ts = MV.load('listTs', {}) || {};
    // Solo lo que cambia el contenido: qué listas están activas, su dirección y cuándo se descargaron.
    // (Antes también la versión de la app y cualquier cambio de nombre: cada actualización volvía a "Cargando tus listas")
    // Las fechas de descarga ya NO entran: si una lista se actualizó y la app se cerró antes de guardar, se abre lo guardado
    // y se vuelve a combinar en segundo plano (antes eso hacía buscar todo otra vez al abrir).
    var ls = S.lists.filter(function (l) { return MV.listOn(l); }).map(function (l) { return [l.id, l.url || '', l.host || '', l.user || '']; });
    return JSON.stringify([SNAP_V, ls, MV.CONTENT_PREFS.map(function (k) { return P[k]; }), P.dedupe !== false, P.adultOn || false]);
  }
  var snapT = null, snapAt = 0;
  function snapLater() {
    clearTimeout(snapT);
    snapT = setTimeout(function again() {
      // Se guarda cuando no se está usando el control ni viendo algo (guardar mucho de una vez frena un momento)
      if (Date.now() - (MV._lastKey || 0) < 5000 || S.loading || MV.playing) { snapT = setTimeout(again, 5000); return; }
      // Guardar el catálogo entero frena unos segundos el TV box: allí se guarda como mucho cada 30 min (la primera vez, siempre)
      var slow = MV.lite || (MV.device && MV.device.tv), w = snapAt && slow ? snapAt + 30 * 60e3 - Date.now() : 0;
      if (w > 0) { snapT = setTimeout(again, w); return; }
      snapAt = Date.now();
      try {
        var items = S.items, idx = new Map(), alias = {};
        items.forEach(function (it, i) { idx.set(it, i); });
        Object.keys(S.byKey).forEach(function (k) { var o = S.byKey[k], i = idx.get(o); if (i !== undefined && items[i].key !== k) alias[k] = i; });
        MV.idbSet('catalogSnap', { sig: snapSig(), lts: MV.load('listTs', {}) || {}, at: Date.now(), items: items, alias: alias, books: S.books || [], hidden: S.hiddenDupes || {}, fromImg: !!S.fromImg });
        saveHome();
        if (MV.acct && MV.acct.isAdmin && MV.acct.isAdmin() && !S.fromImg) setTimeout(function () { MV.pushCatalogImage(false); }, 20000);
      } catch (e) {}
    }, 15000);
  }
  /** Abre el catálogo guardado si sigue al día. true = abierto. */
  function openSnap() {
    return MV.idbGet('catalogSnap').then(function (sn) {
      if (!sn || !sn.items || !sn.items.length) return false;
      var cur = snapSig();
      if (sn.sig !== cur) {
        // Cambiaron las listas (p. ej. publicaste una nueva): se muestra de una vez lo que ya había y se actualiza
        // en segundo plano. Si cambiaron ajustes de contenido (adultos, solo latino…) sí se vuelve a armar.
        if (!sameButLists(sn.sig, cur)) return false;
        snapListsChanged = true;
      }
      S.fromImg = !!sn.fromImg;
      var items = sn.items, byKey = {}, byTid = {};
      items.forEach(function (it) { byKey[it.key] = it; if (it.tid) byTid[it.tid] = it; });
      Object.keys(sn.alias || {}).forEach(function (k) { var o = items[sn.alias[k]]; if (o) byKey[k] = o; });
      S.books = sn.books || []; S.bookByKey = {}; S.books.forEach(function (b) { S.bookByKey[b.key] = b; });
      S.items = items; S.byKey = byKey; S.byTid = byTid; S.hiddenDupes = sn.hidden || {};
      derive(items);
      curSig = activeSig();
      // ¿Alguna lista se descargó después de guardar este catálogo? Entonces hay que volver a combinar (sin pantalla de carga)
      var lts = MV.load('listTs', {}) || {}, old = sn.lts || {};
      snapNewer = S.lists.some(function (l) { return MV.listOn(l) && (lts[l.id] || 0) > (old[l.id] || 0) + 1000; });
      return true;
    }).catch(function () { return false; });
  }
  var snapNewer = false, snapListsChanged = false;
  function sameButLists(a, b) {
    try { var x = JSON.parse(a), y = JSON.parse(b); return x[0] === y[0] && JSON.stringify(x.slice(2)) === JSON.stringify(y.slice(2)); } catch (e) { return false; }
  }

  // ---------- Inicio al instante: copia pequeña de lo que se ve al abrir (se pinta antes de leer el catálogo entero) ----------
  var HK = 'mv:homeSnap';
  function slim(it) {
    // Lo pesado (temporadas, episodios) no hace falta para pintar el Inicio; llega con el catálogo completo
    var o = {}; for (var k in it) { var v = it[k]; if (Array.isArray(v) && v.length > 40 && k !== 'cands') continue; o[k] = v; }
    return o;
  }
  function saveHome() {
    try {
      if (S.partial || !S.items || !S.items.length) return;
      var pick = [], seen = new Set();
      var add = function (arr, n) { (arr || []).slice(0, n).forEach(function (it) { if (it && it.key && !seen.has(it)) { seen.add(it); pick.push(it); } }); };
      var cats = { anime: [], kd: [], docs: [] };
      for (var i = 0; i < S.items.length && (cats.anime.length < 40 || cats.kd.length < 40 || cats.docs.length < 40); i++) {
        var it = S.items[i]; if (it.type === 'live') continue;
        if (it.anime && cats.anime.length < 40) cats.anime.push(it);
        if (it.kdrama && cats.kd.length < 40) cats.kd.push(it);
        if (it.doc && cats.docs.length < 40) cats.docs.push(it);
      }
      add(S.live, 40); add(S.movies, 60); add(S.series, 60); add(S.novelas, 40); add(cats.anime, 40); add(cats.kd, 40); add(cats.docs, 40);
      try { add(MV.continueList().map(MV.resolve), 30); add(MV.favs().map(MV.resolve), 30); } catch (e) {}
      var counts = { live: S.live.length, movies: S.movies.length, series: S.series.length, novelas: (S.novelas || []).length,
        anime: S.items.filter(function (x) { return x.anime && x.type !== 'live'; }).length, kd: S.items.filter(function (x) { return x.kdrama && x.type !== 'live'; }).length, books: (S.books || []).length };
      var txt = JSON.stringify({ sig: snapSig(), at: Date.now(), counts: counts, items: pick.map(slim) });
      if (txt.length < 1800000) localStorage.setItem(HK, txt);
    } catch (e) {}
  }
  function openHome() {
    try {
      if (S.items && S.items.length) return false;
      var hs = JSON.parse(localStorage.getItem(HK) || 'null');
      if (!hs || !hs.items || !hs.items.length) return false;
      var cur = snapSig(); if (hs.sig !== cur && !sameButLists(hs.sig, cur)) return false;
      var byKey = {}, byTid = {};
      hs.items.forEach(function (it) { byKey[it.key] = it; if (it.tid) byTid[it.tid] = it; });
      S.items = hs.items; S.byKey = byKey; S.byTid = byTid;
      derive(hs.items, true); S.partial = hs.counts || {};
      S.loading = false; MV.emit('catalog');
      return true;
    } catch (e) { return false; }
  }

  // ---------- Usuarios nuevos: el catálogo ya armado se descarga de la nube en un solo paso ----------
  // El equipo del superadministrador (con las mismas listas publicadas y ajustes normales) sube su catálogo armado,
  // comprimido y en trozos, a app/catimg (+ catimg-0, catimg-1…). Quien abre la app por primera vez con esas mismas
  // listas lo baja y ve todo en segundos, sin descargar ni procesar cada lista. Después todo sigue igual que siempre.
  var IMG_CH = 699996;   // caracteres por trozo (múltiplo de 4; cada documento de Firestore admite ~1 MB)
  MV.imgStatus = MV.load('imgStatus', '');
  function b64of(u8) { var s = '', B = 32768; for (var i = 0; i < u8.length; i += B) s += String.fromCharCode.apply(null, u8.subarray(i, i + B)); return btoa(s); }
  function u8of(b) { var s = atob(b), u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
  function gz(txt, dec) {
    var cs = dec ? new DecompressionStream('gzip') : new CompressionStream('gzip');
    var data = dec ? txt : new TextEncoder().encode(txt);
    var stream = new Blob([data]).stream().pipeThrough(cs);
    return new Response(stream)[dec ? 'text' : 'arrayBuffer']();
  }
  function imgStatus(t) { MV.imgStatus = t; MV.save('imgStatus', t); }
  function sharedIds() {
    var c = MV.acct && MV.acct.config; if (!c || !c.lists) return null;
    var t = MV.listTombs ? MV.listTombs() : {};
    return c.lists.filter(function (l) { return l.enabled !== false && !(t[l.id] && (l.added || 0) <= t[l.id]); }).map(function (l) { return l.id; }).sort().join(',');
  }
  var imgBusy = false;
  MV.pushCatalogImage = function (force) {
    if (imgBusy || !MV.acct || !MV.acct.isAdmin || !MV.acct.isAdmin() || !window.CompressionStream) return Promise.resolve(false);
    if (S.loading || S.partial || !S.items || !S.items.length) return Promise.resolve(false);
    var mine = S.lists.filter(function (l) { return MV.listOn(l); }).map(function (l) { return l.id; }).sort().join(','), pub = sharedIds();
    if (pub == null) return Promise.resolve(false);
    if (mine !== pub) { imgStatus('No se subió la copia para usuarios nuevos: en este equipo tienes activas listas distintas a las publicadas'); return Promise.resolve(false); }
    if (P.adultOn) { imgStatus('No se subió la copia para usuarios nuevos: este equipo tiene activado el contenido para adultos'); return Promise.resolve(false); }
    var sig = snapSig(), ver = (MV.acct.config && MV.acct.config.listsVer) || 0, last = MV.load('imgUp', {}) || {};
    if (!force && last.sig === sig && last.ver === ver && Date.now() - (last.at || 0) < 12 * 3600e3) return Promise.resolve(false);
    imgBusy = true;
    var items = S.items, idx = new Map(), alias = {};
    items.forEach(function (it, i) { idx.set(it, i); });
    Object.keys(S.byKey).forEach(function (k) { var o = S.byKey[k], i = idx.get(o); if (i !== undefined && items[i].key !== k) alias[k] = i; });
    var txt = JSON.stringify({ sig: sig, at: Date.now(), items: items, alias: alias, books: S.books || [], hidden: S.hiddenDupes || {} });
    var at = Date.now();
    return gz(txt).then(function (buf) {
      var b = b64of(new Uint8Array(buf)), n = Math.ceil(b.length / IMG_CH);
      if (n > 40) throw new Error('el catálogo es demasiado grande (' + Math.round(buf.byteLength / 1048576) + ' MB comprimido)');
      return MV.sync.load().then(function (f) {
        var db = f.firestore(), i = 0;
        function next() {
          if (i >= n) return db.doc('app/catimg').set({ sig: sig, at: at, n: n, ver: ver, size: buf.byteLength, items: items.length, by: P.deviceName || '' });
          var k = i++;
          return db.doc('app/catimg-' + k).set({ d: b.slice(k * IMG_CH, (k + 1) * IMG_CH), at: at }).then(next);
        }
        return next().then(function () {
          MV.save('imgUp', { sig: sig, ver: ver, at: at });
          imgStatus('Copia para usuarios nuevos subida (' + items.length.toLocaleString('es') + ' títulos, ' + (Math.round(buf.byteLength / 104857.6) / 10) + ' MB) · versión ' + ver);
          return true;
        });
      });
    }).catch(function (e) { imgStatus('No se pudo subir la copia para usuarios nuevos: ' + ((e && (e.message || e.code)) || 'error')); return false; })
      .then(function (r) { imgBusy = false; MV.emit('acct'); return r; });
  };
  function openImg() {
    if (!window.DecompressionStream || !MV.sync || !MV.sync.user) return Promise.resolve(false);
    var sig = snapSig();
    return MV.sync.load().then(function (f) {
      var db = f.firestore();
      return db.doc('app/catimg').get().then(function (m) {
        var meta = m.exists ? m.data() : null;
        if (!meta || meta.sig !== sig || !meta.n) return false;
        S.loading = true; S.loadMsg = 'Descargando tu contenido listo…'; MV.emit('catalog');
        var parts = new Array(meta.n);
        return Promise.all(parts.map(function (_, k) { return db.doc('app/catimg-' + k).get().then(function (d) { var x = d.data() || {}; if (x.at !== meta.at) throw new Error('copia a medio subir'); parts[k] = u8of(x.d); }); })).then(function () {
          var tot = 0; parts.forEach(function (p) { tot += p.length; });
          var all = new Uint8Array(tot), o = 0; parts.forEach(function (p) { all.set(p, o); o += p.length; }); parts = null;
          S.loadMsg = 'Preparando tu contenido…'; MV.emit('catalog');
          return gz(all, true);
        }).then(function (txt) {
          var sn = JSON.parse(txt); txt = null;
          var lts = MV.load('listTs', {}) || {};
          S.lists.forEach(function (l) { if (MV.listOn(l)) lts[l.id] = meta.at; });
          MV.save('listTs', lts);
          sn.lts = lts; sn.fromImg = true; sn.sig = snapSig();
          return MV.idbSet('catalogSnap', sn).catch(function () {}).then(function () { return openSnap(); });
        });
      });
    }).catch(function (e) { console.warn('catimg', e); return false; });
  }
  var combineSeq = 0;
  function combine(all, async) {
    var mySeq = ++combineSeq;
    // Libros y mangas van aparte (sección Lectura); no se mezclan con películas ni canales
    var books = [], seenBook = {};
    all = all.map(function (arr) { return arr.filter(function (it) { if (it.type !== 'book') return true; if (!seenBook[it.url]) { seenBook[it.url] = 1; books.push(it); } return false; }); });
    S.books = books; S.bookByKey = {}; books.forEach(function (b) { S.bookByKey[b.key] = b; });
    var byKey = {}, byName = {}, byId = {}, byTid = {}, items = [], dedupe = P.dedupe !== false, hidden = {}, pairs = [];
    // Carátulas que se repiten mucho (genéricas del proveedor) no sirven para reconocer duplicados
    var posterUse = {};
    function countPoster(it) { if (it.type !== 'live' && it.poster) posterUse[it.poster] = (posterUse[it.poster] || 0) + 1; }
    function yearOf(it) { return String(it.year || (String(it.name || '').match(/\((19|20)\d{2}\)/) || [''])[0].replace(/[()]/g, '') || ''); }
    // "Serie Temporada 2", "Serie S2", "Serie 2nd Season", "Serie (Latino)": la misma serie
    var SEASON_RX = /\b(?:temporada|season|temp\.?)\s*(\d{1,2})\b|\bS(\d{1,2})\b(?!\s*[eE]\d)|\b(\d{1,2})(?:st|nd|rd|th|ª|a)?\s+(?:temporada|season)\b/i;
    function seasonOf(name) { var m = String(name || '').match(SEASON_RX); return m ? +(m[1] || m[2] || m[3]) : 0; }
    function idents(it) {
      if (!dedupe || it.type === 'live' || it.type === 'video') return [];
      var nm = it.type === 'series' ? String(it.name || '').replace(SEASON_RX, ' ') : it.name || '';
      var y = it.type === 'series' ? '' : yearOf(it), t = MV.norm(MV.cleanTitle(nm).replace(/\((19|20)\d{2}\)/, '')), out = [];
      if (it.tid) out.push('t:' + it.tid);
      // Listas Xtream que traen el número de TMDB: misma ficha = mismo título aunque el nombre esté en otro idioma
      if (it.ltid && (!it.tid || it.tid.split(':')[1] !== String(it.ltid))) out.push('t:' + (it.type === 'series' ? 'tv' : 'movie') + ':' + it.ltid);
      if (t) out.push('n:' + it.type + ':' + t + ':' + y);
      if (it.poster && posterUse[it.poster] <= 4) out.push('p:' + it.type + ':' + it.poster.replace(/^https?:\/\//, '') + ':' + y);
      return out;
    }
    function swapIn(ex, it) {
      // El nuevo es de mejor calidad: pasa a ser el principal y el anterior queda de respaldo
      if (ex.url && ex.url !== it.url && !/^stalker:/.test(ex.url)) { ex.alts = [ex.url].concat((ex.alts || []).filter(function (u) { return u !== it.url; })).slice(0, 6); }
      ['url', 'ua', 'ref', 'list', 'lang', 'tracks'].forEach(function (k) { if (it[k] !== undefined) ex[k] = it[k]; });
      ex.stk = it.stk; if (it.stks || ex.stks) { ex.stks = it.stks; if (it.stks) ex.episodes = []; }
      if (it.jf || it.px || ex.jf || ex.px) { ex.jf = it.jf; ex.px = it.px; if (it.jf || it.px) ex.episodes = []; }
      if (it.xt) ex.xt = it.xt;
      if (it.st && !ex.st) ex.st = it.st;
      if (it.episodes && it.episodes.length) ex.episodes = it.episodes.slice();
      ex.q = qScore(it);
    }
    function each(it) {
        // Una entrada por temporada: sus capítulos pasan a esa temporada para juntarse con las demás
        if (dedupe && it.type === 'series') {
          var sn = seasonOf(it.name), nm0 = String(it.name || ''), mk = nm0.match(SEASON_RX) || nm0.match(RX.episode);
          // "El cuerpo (2026) S01 El cuerpo (2026) - - Jesús, literalmente" → serie "El cuerpo (2026)"
          if (mk && mk.index > 2) { var base0 = nm0.slice(0, mk.index).replace(/[-–|:.,\s]+$/, '').trim(); if (base0.length > 1) { it.fullName = it.fullName || nm0; it.name = base0; } }
          if (sn > 1 && it.episodes && it.episodes.length && it.episodes.every(function (e) { return (e.season || 1) <= 1; })) it.episodes.forEach(function (e) { e.season = sn; });
        }
        var ln = it.type === 'live' ? liveName(it.name) : '', nk = ln ? 'n:' + (it.country || '') + ':' + ln : '';
        var ids = idents(it), q = qScore(it);
        var ex = byKey[it.key] || (nk ? byName[nk] : null);
        for (var k = 0; !ex && k < ids.length; k++) {
          var c = byId[ids[k]];
          // Mismo título y año, misma ficha o misma carátula; si los dos tienen año distinto no se juntan (remakes)
          // (series: cada temporada puede traer otro año; por nombre se juntan igual)
          if (c && c.type === it.type && ((it.type === 'series' && ids[k][0] === 'n') || !yearOf(c) || !yearOf(it) || Math.abs(+yearOf(c) - +yearOf(it)) <= 1)) ex = c;
        }
        if (ex) {
          pairs.push([it, ex]);
          // De qué lista viene cada enlace (para cambiar de lista en el reproductor)
          if (!ex.stk && !it.stk) { var sm = ex.srcs || (ex.srcs = {}); if (ex.url && !sm[ex.url] && ex.list) sm[ex.url] = ex.list; if (it.url && !sm[it.url] && it.list) sm[it.url] = it.list; }
          if (it.type === 'live') {
            if (it.stk || ex.stk) { /* señales del portal: el enlace se pide al reproducir, no se mezclan */ }
            else if (it.url && it.url !== ex.url) { ex.alts = ex.alts || []; if (ex.alts.length < 6 && ex.alts.indexOf(it.url) < 0) ex.alts.push(it.url); }
            if (!it.stk && !ex.stk) { ex.qs = ex.qs || {}; ex.qs[ex.url] = ex.qs[ex.url] || ex.q || 15; if (it.url) ex.qs[it.url] = q; ex.cands = [ex.url].concat(ex.alts || []); }
          } else if (it.type === 'series') {
            // Cada "serie" del servidor Xtream que en realidad es un capítulo: se guardan todas para pedir sus capítulos
            var xts = [ex.xt].concat(ex.xtMore || [], [it.xt], it.xtMore || []).filter(Boolean), seenX = {};
            xts = xts.filter(function (x) { var kx = x.list + ':' + x.id; if (seenX[kx]) return false; seenX[kx] = 1; return true; });
            var better = q > (ex.q || 15) || (q === (ex.q || 15) && (it.episodes || []).length > (ex.episodes || []).length + 2);
            var other = better ? (ex.episodes || []) : (it.episodes || []);
            if (better) swapIn(ex, it);
            // Capítulos que solo trae la otra lista se agregan (sin repetir temporada y capítulo)
            if (ex.episodes && other.length) {
              var have = {}; ex.episodes.forEach(function (e) { have[e.season + 'x' + e.ep] = 1; });
              other.forEach(function (e) { if (!have[e.season + 'x' + e.ep]) { ex.episodes.push(e); have[e.season + 'x' + e.ep] = 1; } });
            }
            if (xts.length > 1) { ex.xt = ex.xt || xts[0]; ex.xtMore = xts.filter(function (x) { return !(x.list === ex.xt.list && x.id === ex.xt.id); }).slice(0, 400); }
          } else {
            if (q > (ex.q || 15)) swapIn(ex, it);
            else if (it.url && it.url !== ex.url && !it.stk) { ex.alts = ex.alts || []; if (ex.alts.length < 6 && ex.alts.indexOf(it.url) < 0) ex.alts.push(it.url); }
          }
          // Lo que es de tus listas (Xtream, M3U…) siempre se reproduce primero: un título que solo venía de un addon
          // de catálogo (sin enlace) toma el enlace o los capítulos de tu lista aunque su ficha se vea "mejor"
          if (it.type === 'movie' && !ex.url && it.url && !ex.ia) {
            ['url', 'ua', 'ref', 'list', 'lang', 'tracks'].forEach(function (k) { if (it[k] !== undefined) ex[k] = it[k]; });
            if (it.stk) ex.stk = it.stk;
            if (ex.alts) ex.alts = ex.alts.filter(function (u) { return u !== it.url; });
          }
          if (it.type === 'series') {
            if (!ex.xt && it.xt) { ex.xt = it.xt; ex.list = it.list; }
            if (!ex.stks && it.stks) ex.stks = it.stks;
            if (!ex.jf && !ex.px && (it.jf || it.px)) { ex.jf = it.jf; ex.px = it.px; }
            var exHasUrl = (ex.episodes || []).some(function (e) { return e.url; }), itHasUrl = (it.episodes || []).some(function (e) { return e.url; });
            if (!exHasUrl && itHasUrl) ex.episodes = it.episodes.slice();
          }
          if (!ex.logo && it.logo) ex.logo = it.logo;
          if (!ex.poster && it.poster) ex.poster = it.poster;
          if (!ex.tvg && it.tvg) ex.tvg = it.tvg;
          if (!ex.plot && it.plot) ex.plot = it.plot;
          if (!ex.year && it.year) ex.year = it.year;
          if (!ex.tid && it.tid) ex.tid = it.tid;
          if ((it.added || 0) > (ex.added || 0)) ex.added = it.added;
          byKey[it.key] = ex;   // favoritos e historial guardados con la otra versión siguen funcionando
          ids.forEach(function (x) { if (!byId[x]) byId[x] = ex; });
          if (it.tid && !byTid[it.tid]) byTid[it.tid] = ex;
          return;
        }
        var copy = Object.assign({}, it);
        copy.q = q; pairs.push([it, copy]);
        if (copy.type === 'live') { copy.qs = {}; copy.qs[copy.url] = q; }
        if (copy.episodes) copy.episodes = copy.episodes.slice();
        byKey[it.key] = copy; items.push(copy);
        if (nk && !byName[nk]) byName[nk] = copy;
        ids.forEach(function (x) { if (!byId[x]) byId[x] = copy; });
        if (it.tid) byTid[it.tid] = copy;
    }
    if (async) {
      return (dedupe ? chunked(all, countPoster) : Promise.resolve()).then(function () { return chunked(all, each); }).then(finish);
    }
    if (dedupe) all.forEach(function (arr) { arr.forEach(countPoster); });
    all.forEach(function (arr) { arr.forEach(each); });
    finish();
    function finish() {
    if (mySeq !== combineSeq) return false;   // llegó una combinación más nueva mientras esta iba en pedazos
    // Cuántos títulos de cada lista quedaron ocultos porque otra lista tiene una versión mejor
    pairs.forEach(function (pr) { if (pr[0].type !== 'live' && (pr[1].url !== pr[0].url || pr[1].list !== pr[0].list) && !(pr[0].type === 'series' && pr[1].list === pr[0].list)) hidden[pr[0].list] = (hidden[pr[0].list] || 0) + 1; });
    S.items = items; S.byKey = byKey; S.byTid = byTid; S.hiddenDupes = hidden;
    S.fromImg = false;
    derive(items);
    snapLater();
    }
  }

  /** Lo que el perfil actual puede ver. El +18 nunca sale en las secciones normales:
      solo en Utilidades › +18, desbloqueado con el PIN (MV.adultOnly lo pide esa pantalla). */
  /** Cuántos títulos están ocultos solo por "Solo español latino" o "Solo títulos con enlaces". */
  /** Película o serie que todavía no se estrena (fecha de TMDB o del addon en el futuro, o año que aún no llega).
      Lo que tus listas ya traen con enlace se deja: si está en la lista es porque se puede ver. */
  MV.unreleased = function (i) {
    if (!i || i.type === 'live' || i.url || i.xt) return false;
    var now = new Date(), today = now.toISOString().slice(0, 10);
    if (i.rdate && /^\d{4}-\d{2}-\d{2}/.test(i.rdate)) return i.rdate.slice(0, 10) > today;
    var y = +String(i.year || '').slice(0, 4);
    return y > now.getFullYear();
  };
  // ---------- "Solo con enlaces": un título vale si se puede ver desde CUALQUIER fuente ----------
  // 1) Lo de tus listas (M3U, Xtream, Portal MAC, Jellyfin…) cuenta como con enlace, salvo que ya se comprobó que no abre.
  // 2) Un título de catálogo de addon también vale si la misma película o serie está en tus listas (aunque el addon no dé enlaces).
  var DK = null;
  function dk() { if (!DK) { DK = MV.load('deadKeys', {}) || {}; var now = Date.now(); Object.keys(DK).forEach(function (k) { if (now - DK[k].t > 3 * 86400e3) delete DK[k]; }); } return DK; }
  /** El título no abrió por ningún lado (tu lista falló y los addons no lo tienen, o la serie no trae capítulos). */
  MV.markDeadKey = function (key, strong) {
    if (!key) return; var c = dk()[key] || { m: 0 };
    c.m = strong ? 2 : c.m + 1; c.t = Date.now(); dk()[key] = c;
    MV.save('deadKeys', dk()); MV._stLinkV = (MV._stLinkV || 0) + 1;
  };
  MV.markAliveKey = function (key) { if (key && dk()[key]) { delete dk()[key]; MV.save('deadKeys', dk()); MV._stLinkV = (MV._stLinkV || 0) + 1; } };
  function isDead(i) { var c = dk()[i.key]; return !!(c && c.m >= 2); }
  var LIX = null, LIXV = -1;
  function lkName(n) { var t = String((MV.cleanTitle && MV.cleanTitle(n)) || n || '').replace(/[(\[]\s*(19|20)\d\d\s*[)\]]/g, ' ').replace(/[\s:-]+(19|20)\d\d\s*$/, ''); return MV.norm(t); }
  function listIndex() {
    if (LIX && LIXV === MV._catVer) return LIX;
    LIX = {}; LIXV = MV._catVer;
    (S.items || []).forEach(function (i) {
      if (i.st || !(i.url || i.xt || i.stks || i.jf || i.px || (i.episodes || []).length) || (i.type !== 'movie' && i.type !== 'series')) return;
      var k = i.type + '|' + lkName(i.name), y = String(i.year || '').slice(0, 4);
      (LIX[k] = LIX[k] || []).push(y || '*');
      if (i.orig) { var k2 = i.type + '|' + lkName(i.orig); (LIX[k2] = LIX[k2] || []).push(y || '*'); }
    });
    return LIX;
  }
  function inMyLists(i) {
    var ix = listIndex();
    if (i._inLv === LIXV) return i._inL;   // ya calculado para esta versión del catálogo (rápido en TV)
    i._inLv = LIXV; return (i._inL = inMyLists0(i, ix));
  }
  function inMyLists0(i, ix) {
    var y = String(i.year || '').slice(0, 4);
    return [i.name, i.orig].some(function (n) {
      var ys = n && ix[i.type + '|' + lkName(n)]; if (!ys) return false;
      return !y || ys.some(function (x) { return x === '*' || Math.abs(+x - +y) <= 1; });
    });
  }
  /** true = se esconde con "Solo títulos con enlaces" */
  function linkHidden(i) {
    if (isDead(i)) return true;
    if (!(i.st && !i.url && !i.xt)) return false;
    if (MV.stLinked && MV.stLinked(i) === true) return false;
    return !inMyLists(i);
  }
  MV.linkHidden = linkHidden;
  function hideUnrel(i) { return P.hideUnreleased !== false && MV.unreleased(i); }
  MV.hiddenByFilters = function (arr) {
    if (MV._showHidden || (!P.latOnly && !P.stOnlyLinked && P.hideUnreleased === false)) return 0;
    var kids = MV.isKids(), n = 0;
    arr.forEach(function (i) {
      if (i.adult || (kids && !MV.kidsOk(i))) return;
      if (hideUnrel(i) || (P.latOnly && !D.latOk(i)) || (P.stOnlyLinked && linkHidden(i))) n++;
    });
    return n;
  };
  // Con cientos de miles de títulos, recorrerlos en cada pantalla (y en cada tecla que redibuja) frenaba el TV
  var VIS = typeof WeakMap === 'function' ? new WeakMap() : null, MEMO = {};
  MV._catVer = 0;
  MV.visSig = function () { var pr = MV.profile && MV.profile(); return [MV._catVer, MV.isKids(), pr ? pr.id : '', MV._showHidden ? 1 : 0, P.latOnly ? 1 : 0, P.stOnlyLinked ? 'L' + (MV._stLinkV || 0) : 0, P.hideUnreleased, P.kidsLimit, Math.floor(Date.now() / 300e3)].join('|'); };
  /** Lista derivada del catálogo (anime, doramas…) calculada una sola vez por versión del catálogo. */
  MV.memoCat = function (k, fn) {
    var m = MEMO[k]; if (m && m.v === MV._catVer) return m.r;
    // Claves con variantes (plat:…, sug:…): solo se guarda la última de cada tipo
    var pre = k.split(':')[0] + ':'; if (k.indexOf(':') > 0) Object.keys(MEMO).forEach(function (x) { if (x.indexOf(pre) === 0 && x !== k && pre !== 'chip:') delete MEMO[x]; });
    var r = fn(); MEMO[k] = { v: MV._catVer, r: r }; return r;
  };
  MV.visible = function (arr) {
    if (VIS && arr && arr.length > 200) {
      var sg = MV.visSig(), c = VIS.get(arr);
      if (c && c.s === sg && c.n === arr.length) return c.r;
      var r = visible0(arr); VIS.set(arr, { s: sg, n: arr.length, r: r }); return r;
    }
    return visible0(arr);
  };
  function visible0(arr) {
    var kids = MV.isKids();
    // Lo que ya viste, sigues viendo, marcaste o guardaste no se esconde por "Solo con enlaces"
    var mine = {};
    if (P.stOnlyLinked) try {
      var pd = MV.pdata() || {};
      (pd.history || []).forEach(function (h) { mine[h.key] = 1; });
      Object.keys(pd.progress || {}).forEach(function (k) { mine[k.split('#')[0]] = 1; });
      (MV.favs ? MV.favs() : []).forEach(function (k) { mine[typeof k === 'string' ? k : k.key] = 1; });
    } catch (e) {}
    return arr.filter(function (i) {
      if (i.adult) return false;
      if (kids && !MV.kidsOk(i)) return false;
      // "Ver también los ocultos" (por esta sesión) quita los dos filtros automáticos
      if (MV._showHidden) return true;
      if (hideUnrel(i)) return false;
      if (P.latOnly && !D.latOk(i)) return false;
      // Títulos de catálogos de addons: con "Solo con enlaces" se muestran únicamente los que ya se comprobó que tienen enlaces
      if (P.stOnlyLinked && !mine[i.key] && linkHidden(i)) return false;
      return true;
    });
  }
  MV.groups = function (arr) {
    var m = {}, order = [];
    arr.forEach(function (i) { var g = i.group || 'Sin categoría'; if (!m[g]) { m[g] = 0; order.push(g); } m[g]++; });
    return order.map(function (g) { return { name: g, count: m[g] }; });
  };

  MV.addList = function (list) {
    list.id = 'l' + Date.now().toString(36);
    list.enabled = true; list.added = Date.now(); list.updatedAt = Date.now();
    // Lista del cliente: se queda junto a las del superadministrador y viaja con su cuenta
    if (MV.acct && MV.acct.managed() && !MV.acct.isAdmin()) list.own = true;
    S.lists.push(list); MV.saveLists();
    return loadList(list, true).then(function () { MV.saveLists(); return MV.syncCatalog(); }).then(function () {
      // Resumen de lo que aportó la lista (y por qué parte no se ve: repetidos o idioma)
      var mine = S.items.filter(function (i) { return i.list === list.id; });
      var vis = MV.visible(mine), c = { live: 0, movie: 0, series: 0, video: 0 };
      vis.forEach(function (i) { c[i.type] = (c[i.type] || 0) + 1; });
      var parts = [];
      if (c.live) parts.push(c.live + ' canales'); if (c.movie) parts.push(c.movie + ' películas'); if (c.series) parts.push(c.series + ' series'); if (c.video) parts.push(c.video + ' videos');
      var dup = (S.hiddenDupes || {})[list.id] || 0, lang = P.latOnly ? mine.filter(function (i) { return !D.latOk(i); }).length : 0;
      var extra = [];
      if (dup) extra.push(dup + ' ya estaban en otras listas');
      if (lang) extra.push(lang + ' ocultos por "Solo español latino"');
      if (list.count != null && list.type !== 'fb' && list.type !== 'books') MV.toast('“' + list.name + '”: ' + (list.count || 0) + ' elementos' + (parts.length ? ' · nuevos visibles: ' + parts.join(', ') : ' · nada nuevo visible') + (extra.length ? ' (' + extra.join('; ') + ')' : ''), 7000);
    });
  };
  /** Lee un .txt (o texto pegado) con varias direcciones: una por línea.
      Acepta "url", "Nombre,url", "Nombre | url" o "Nombre url". Los enlaces de Xtream (get.php?username=…&password=…) se agregan como cuenta Xtream. */
  MV.parseUrlList = function (text) {
    text = String(text || '');
    if (/#EXTINF/i.test(text) || isW3U(text)) return null; // es una lista M3U o W3U normal
    var out = [], seen = {};
    text.split(/\r?\n/).forEach(function (line, n) {
      line = line.trim();
      if (!line || line[0] === '#' || line.indexOf('//') === 0) return;
      var m = line.match(/(https?:\/\/\S+)/i);
      if (!m) return;
      var url = m[1].replace(/[",;]+$/, '');
      var name = line.slice(0, m.index).replace(/[,|;:\-–=\t]+\s*$/, '').trim().replace(/^["']|["']$/g, '');
      if (seen[url]) return; seen[url] = 1;
      var x = url.match(/^(https?:\/\/[^\/]+)\/(?:get|player_api)\.php\?(.*)$/i);
      if (x) {
        var q = {}; x[2].split('&').forEach(function (kv) { var a = kv.split('='); q[decodeURIComponent(a[0] || '')] = decodeURIComponent(a[1] || ''); });
        if (q.username && q.password) { out.push({ type: 'xtream', name: name || x[1].replace(/^https?:\/\//, ''), host: x[1], user: q.username, pass: q.password }); return; }
      }
      var auto = url.split('?')[0].split('/').pop().replace(/\.(m3u8?|txt)$/i, '').replace(/[_-]+/g, ' ').trim();
      out.push({ type: 'url', name: name || auto || ('Lista ' + (out.length + 1)), url: url });
    });
    return out;
  };
  /** Agrega varias listas de una vez (sin repetir las que ya tienes) y recarga el catálogo una sola vez. */
  MV.addLists = function (arr, onProgress) {
    var fresh = arr.filter(function (l) {
      return !S.lists.some(function (x) { return (l.url && x.url === l.url) || (l.type === 'stalker' && x.type === 'stalker' && (x.portal || '').toLowerCase().replace(/\/+$/, '') === (l.portal || '').toLowerCase().replace(/\/+$/, '') && (x.macs || [x.mac]).indexOf(l.mac) >= 0) || (l.type === 'xtream' && x.type === 'xtream' && x.host === l.host && x.user === l.user); });
    });
    var base = Date.now();
    fresh.forEach(function (l, i) { l.id = 'l' + (base + i).toString(36); l.enabled = true; l.added = base; l.updatedAt = base; if (MV.acct && MV.acct.managed() && !MV.acct.isAdmin()) l.own = true; S.lists.push(l); });
    MV.saveLists();
    var done = 0, failed = [];
    return fresh.reduce(function (p, l) {
      return p.then(function () {
        return loadList(l, true).catch(function (e) { l.error = e.message; failed.push(l.name); }).then(function () { done++; if (onProgress) onProgress(done, fresh.length, l.name); });
      });
    }, Promise.resolve()).then(function () {
      MV.saveLists();
      return MV.syncCatalog().then(function () { return { added: fresh.length, skipped: arr.length - fresh.length, failed: failed }; });
    });
  };
  /** Borra varias listas de una vez (una sola recarga del contenido). */
  MV.removeLists = function (ids) {
    MV.addTombs(ids);
    S.lists = S.lists.filter(function (l) { return ids.indexOf(l.id) < 0; });
    ids.forEach(function (id) { MV.idbDel('list:' + id); MV.idbDel('raw:' + id); });
    MV.saveLists(); return MV.syncCatalog();
  };
  // Revisión cada hora de las páginas web (sin interrumpir lo que estés viendo)
  setInterval(function () {
    if (S.loading || (MV.playing && MV.device && MV.device.webtv) || !S.lists.some(function (l) { return (l.type === 'web' || l.type === 'fb') && MV.listOn(l); })) return;
    // Solo las páginas web se piden de nuevo; lo demás sigue como está
    MV.reloadCatalog(function (l) { return l.type === 'web' || l.type === 'fb'; });
  }, 3600e3 + 30e3);
  MV.removeList = function (id) {
    MV.addTombs([id]);
    S.lists = S.lists.filter(function (l) { return l.id !== id; });
    MV.idbDel('list:' + id); MV.idbDel('raw:' + id);
    MV.saveLists(); return MV.syncCatalog();
  };

  // ---------- Guía EPG ----------
  MV.loadEpg = function (force) {
    var lists = S.lists.filter(function (l) { return MV.listOn(l) && l.epg; });
    if (!lists.length || !MV.native) return Promise.resolve();
    return MV.idbGet('epg').then(function (c) {
      if (c && !force && c.ts > Date.now() - 6 * 3600e3) { S.epg = c.data; MV.emit('epg'); return; }
      var data = { progs: {}, names: {} };
      return Promise.all(lists.map(function (l) {
        var ids = S.live.filter(function (i) { return i.list === l.id && i.tvg; }).map(function (i) { return i.tvg; });
        return MV.heavy(function () { return MV.call('epg', [l.epg, JSON.stringify(ids.length > 3000 ? [] : ids), 36]); }).then(function (r) {
          return MV.readPath(r.path, true).then(function (j) {
            Object.keys(j.progs || {}).forEach(function (k) { data.progs[k.toLowerCase()] = (data.progs[k.toLowerCase()] || []).concat(j.progs[k]); });
            Object.keys(j.channels || {}).forEach(function (k) { data.names[MV.norm(j.channels[k].n)] = k.toLowerCase(); });
          });
        }).catch(function () {});
      })).then(function () {
        Object.keys(data.progs).forEach(function (k) { data.progs[k].sort(function (a, b) { return a.s - b.s; }); });
        S.epg = data; MV.idbSet('epg', { ts: Date.now(), data: data }); MV.emit('epg');
      });
    });
  };
  MV.progsFor = function (item) {
    if (!item) return [];
    var id = item.tvg ? item.tvg.toLowerCase() : S.epg.names[MV.norm(item.name)];
    return (id && S.epg.progs[id]) || [];
  };
  MV.nowNext = function (item) {
    var ps = MV.progsFor(item), now = Date.now();
    for (var i = 0; i < ps.length; i++) if (ps[i].s <= now && ps[i].e > now) return { now: ps[i], next: ps[i + 1] };
    return { now: null, next: ps.find(function (p) { return p.s > now; }) || null };
  };

  // ---------- Fichas: sinopsis y carátulas ----------
  var CLEAN = new Map();
  MV.cleanTitle = function (name) {
    name = String(name || '');
    var c = CLEAN.get(name); if (c !== undefined) return c;
    c = cleanTitle0(name);
    if (CLEAN.size > 100000) CLEAN.clear();
    CLEAN.set(name, c);
    return c;
  };
  function cleanTitle0(name) {
    return String(name || '')
      .replace(/^[A-Z]{2,3}\s*[|:\-–]\s*/, '')
      .replace(/\[[^\]]*\]/g, ' ')
      .replace(/\((?!(19|20)\d{2}\))[^)]*\)/g, ' ')
      .replace(/\b(4k|uhd|fhd|hd|sd|hevc|x26[45]|h26[45]|1080p|720p|480p|latino|lat|castellano|esp|sub|subtitulado|dual|multi|cam|ts)\b/gi, ' ')
      .replace(RX.episode, ' ')
      // etiquetas de idioma al final del nombre: "John Wick 4 (2023) CAST", "… VOSE", "… [ESP]"
      .replace(/(\s+[\-–|]?\s*(cast|vose|vos|vo|spa|eng|ingl[eé]s|espa[nñ]ol|castellano|latino|lat|audio latino|dual|sub|subs)\.?)+\s*$/i, ' ')
      .replace(/\s{2,}/g, ' ').replace(/[\s\-–|:.]+$/, '').trim();
  }
  function tmdb(path, params) {
    var key = (P.tmdbKey || '').trim();
    var bearer = key.indexOf('eyJ') === 0;
    // TMDB responde 400 con parámetros repetidos o mal formados: un solo idioma, año de 4 cifras y nada vacío
    params = String(params || '').replace(/&(year|first_air_date_year|primary_release_year)=([^&]*)/g, function (_, k, v) { var y = /(19|20)\d{2}/.exec(v); return y ? '&' + k + '=' + y[0] : ''; }).replace(/&query=(?=&|$)/g, '');
    var url = 'https://api.themoviedb.org/3' + path + '?' + (/(^|&)language=/.test(params) ? '' : 'language=es-ES') + params + (bearer ? '' : '&api_key=' + encodeURIComponent(key));
    url = url.replace('?&', '?');
    // vía rápida (no espera a que bajen las listas ni a otros pedidos grandes): así la ficha no se queda en "sin ficha"
    return (MV.getSmallJSON || MV.getJSON)(url, bearer ? { Authorization: 'Bearer ' + key, Accept: 'application/json' } : null);
  }
  var IMG = 'https://image.tmdb.org/t/p/';
  MV.tmdb = tmdb; MV.TMDB_IMG = IMG;
  MV.meta = function (item) {
    var ck = 'meta2:' + item.key;
    return MV.idbGet(ck).then(function (c) {
      // Fichas guardadas antes de saber la edad se vuelven a pedir en perfiles infantiles
      // Fichas guardadas sin fecha de estreno (versiones anteriores) se vuelven a pedir una vez
      var fresh = c && c.ts > Date.now() - 14 * 86400e3 && !(MV.isKids() && c.data && c.data.age === undefined) && !(c.data && c.data.source === 'TMDB' && (c.data.date === undefined || c.data.people === undefined || c.data.logo === undefined || c.data.prov === undefined || !c.data.tr));
      if (fresh && item.ltid && c.data && c.data.tmdbId && c.data.tmdbId !== item.ltid) fresh = false;
      if (fresh) { if (c.data) { MV.learnGenres(item, c.data.genres, c.data.age, c.data.year, c.data.date); if (c.data.tmdbId) MV.learnTid(item, c.data.kind + ':' + c.data.tmdbId); if (c.data.prov) MV.learnProv(item, c.data.prov); } return c.data; }
      var title = MV.cleanTitle(item.name);
      var year = (item.year || (item.name.match(/\((19|20)\d{2}\)/) || [''])[0].replace(/[()]/g, ''));
      var job;
      if (item.anime && item.type !== 'live') job = jikan(title);
      else if (P.tmdbKey && item.type !== 'live') job = tmdbMeta(title, year, item.type === 'series' ? 'tv' : 'movie', item.ltid || null);
      else job = Promise.resolve(null);
      return job.then(function (data) {
        if (!data && item.anime && P.tmdbKey) return tmdbMeta(title, year, item.type === 'series' ? 'tv' : 'movie');
        return data;
      }).then(function (data) {
        if (data) { MV.idbSet(ck, { ts: Date.now(), data: data }); MV.learnGenres(item, data.genres, data.age, data.year, data.date); if (data.tmdbId) MV.learnTid(item, data.kind + ':' + data.tmdbId); if (data.prov) MV.learnProv(item, data.prov); }
        return data;
      }).catch(function () { return null; });
    });
  };
  function tmdbMeta(title, year, kind, knownId) {
    // Elige el mejor resultado: título igual, año cercano y la más conocida (evita confundir "2012" con otra película parecida)
    function best(results) {
      var want = MV.norm(title);
      // Solo resultados cuyo título se parezca de verdad (evita poner la ficha de otra película)
      var cand = (results || []).slice(0, 10).filter(function (r) {
        var t = MV.norm(r.title || r.name), o = MV.norm(r.original_title || r.original_name);
        return t.indexOf(want) >= 0 || o.indexOf(want) >= 0 || (t.length > 3 && want.indexOf(t) >= 0) || (o.length > 3 && want.indexOf(o) >= 0);
      });
      var scored = cand.map(function (r, i) {
        var t = MV.norm(r.title || r.name), o = MV.norm(r.original_title || r.original_name);
        var y = +((r.release_date || r.first_air_date || '').slice(0, 4)) || 0, sc = 0;
        if (t === want || o === want) sc += 100; else if (t.indexOf(want) === 0 || o.indexOf(want) === 0) sc += 20;
        if (year && y) sc += Math.max(0, 30 - Math.abs(y - +year) * 15);
        sc += Math.log(1 + (r.vote_count || 0)) * 5 - i * 2;
        // Sin año en la lista: un estreno muy reciente o aún sin estrenar es menos probable que la versión conocida
        if (!year) { var rd = Date.parse(r.release_date || r.first_air_date || '') || 0; if (!rd || rd > Date.now() - 150 * 86400e3) sc -= 25; }
        return { r: r, sc: sc };
      }).sort(function (a, b) { return b.sc - a.sc; });
      return scored.length ? scored[0].r : null;
    }
    // El año va como filtro, no dentro del título: "Alchemist (2016)" → "Alchemist" + 2016
    var t0 = String(title || '').replace(/[(\[]\s*(19|20)\d{2}\s*[)\]]/g, ' ').replace(/\s{2,}/g, ' ').trim();
    if (t0 && MV.norm(t0) !== String(year)) title = t0.replace(/\s+(19|20)\d{2}$/, '') || t0;
    // Si el "año" es el propio título (película "2012"), no se usa como filtro
    if (year && MV.norm(title) === String(year)) year = '';
    var other = kind === 'tv' ? 'movie' : 'tv';
    function q(t, k, y, lang) {
      return tmdb('/search/' + k, '&query=' + encodeURIComponent(t) + (y ? (k === 'tv' ? '&first_air_date_year=' : '&year=') + y : '') + (lang ? '&language=' + lang : '')).then(function (s) { var r = best(s.results); if (r) r._kind = k; return r; }).catch(function () { return null; });
    }
    // Intentos en orden: con año, sin año, solo la parte antes de ":" o " - ", en inglés y como el otro tipo (serie/película)
    var short = title.split(/\s[-–:|]\s|:\s/)[0].trim();
    var tries = [[title, kind, year], [title, kind, ''], short !== title ? [short, kind, year] : null, [title, kind, '', 'en-US'], [title, other, year], [title, other, '']].filter(Boolean);
    // Si la lista trae el id de TMDB, se usa directo (sin adivinar por el título)
    var chain = Promise.resolve(knownId ? { id: knownId, _kind: kind } : null);
    tries.forEach(function (tr) { chain = chain.then(function (r) { return r || q(tr[0], tr[1], tr[2], tr[3]); }); });
    return chain.then(function (r) {
      if (!r) return null;
      kind = r._kind || kind;
      return tmdb('/' + kind + '/' + r.id, '&append_to_response=credits,images,external_ids,keywords,translations,watch/providers,' + (kind === 'tv' ? 'content_ratings' : 'release_dates') + '&include_image_language=es,en,null').then(function (d) {
        // Si no hay sinopsis en español de España, se usa la de México u otro país hispano antes que el inglés
        var trs = ((d.translations && d.translations.translations) || []).filter(function (t) { return t.iso_639_1 === 'es' && t.data; }).sort(function (a, b) { return (b.iso_3166_1 === 'MX') - (a.iso_3166_1 === 'MX'); });
        var esData = function (k) { var t = trs.filter(function (x) { return x.data[k]; })[0]; return t ? t.data[k] : ''; };
        if (!d.overview) d.overview = esData('overview');
        var certs = kind === 'tv'
          ? ((d.content_ratings && d.content_ratings.results) || []).map(function (x) { return { c: x.iso_3166_1, cert: x.rating }; })
          : ((d.release_dates && d.release_dates.results) || []).map(function (x) { var rd = (x.release_dates || []).filter(function (y) { return y.certification; })[0]; return { c: x.iso_3166_1, cert: rd ? rd.certification : '' }; });
        return {
          age: certAge(certs),
          source: 'TMDB', tr: 1, tmdbId: d.id, kind: kind, imdb: (d.external_ids && d.external_ids.imdb_id) || d.imdb_id || '', title: d.title || d.name, overview: d.overview || r.overview || '',
          year: (d.release_date || d.first_air_date || '').slice(0, 4),
          date: d.release_date || d.first_air_date || '',
          runtime: d.runtime ? d.runtime + ' min' : (d.number_of_seasons ? d.number_of_seasons + ' temporadas' : ''),
          rating: d.vote_average ? d.vote_average.toFixed(1) : '',
          genres: (d.genres || []).map(function (g) { return g.name; }).slice(0, 3)
            // Palabras clave de TMDB que definen una categoría propia (TMDB no tiene género "religioso")
            .concat((((d.keywords && (d.keywords.keywords || d.keywords.results)) || []).map(function (k) { return k.name; })
              .filter(function (n) { return /\b(religion|christian|christianity|bible|biblical|jesus christ|faith|gospel|church|catholic|god|saint|apostle|resurrection|moses)\b/i.test(n); }).slice(0, 1).map(function () { return 'religion'; }))),
          cast: ((d.credits && d.credits.cast) || []).slice(0, 5).map(function (c) { return c.name; }),
          // Reparto con foto y personaje, y quién la creó o dirigió
          people: ((d.credits && d.credits.cast) || []).slice(0, 14).map(function (c) { return { n: c.name, ch: c.character || '', img: c.profile_path ? IMG + 'w185' + c.profile_path : '' }; }),
          creator: kind === 'tv' ? (d.created_by || []).map(function (c) { return c.name; }).slice(0, 2).join(', ') : ((d.credits && d.credits.crew) || []).filter(function (c) { return c.job === 'Director'; }).map(function (c) { return c.name; }).slice(0, 2).join(', '),
          seasons: kind === 'tv' ? (d.seasons || []).filter(function (x) { return x.season_number > 0; }).map(function (x) { return { n: x.season_number, eps: x.episode_count || 0, name: x.name || '' }; }) : [],
          poster: d.poster_path ? IMG + 'w500' + d.poster_path : (d.images && d.images.posters && d.images.posters[0] ? IMG + 'w500' + d.images.posters[0].file_path : (r.poster_path ? IMG + 'w500' + r.poster_path : '')),
          backdrop: d.backdrop_path ? IMG + (MV.lowMem || (MV.device && MV.device.tv) || innerWidth < 900 ? 'w780' : 'w1280') + d.backdrop_path : '',
          // Plataformas donde se ve por suscripción (Colombia; si no hay datos, México o EE. UU.)
          prov: (function () { var w = (d['watch/providers'] && d['watch/providers'].results) || {}, r = w.CO || w.MX || w.US || {}; return (r.flatrate || []).concat(r.ads || [], r.free || []).map(function (p) { return p.provider_name; }).slice(0, 8); })(),
          // Logo del título (como en las plataformas): primero en español, luego en inglés
          logo: (function () { var ls = ((d.images && d.images.logos) || []).filter(function (l) { return !/\.svg$/i.test(l.file_path); }); var l = ls.filter(function (x) { return x.iso_639_1 === 'es'; })[0] || ls.filter(function (x) { return x.iso_639_1 === 'en'; })[0] || ls[0]; return l ? IMG + 'w500' + l.file_path : ''; })(),
          posters: ((d.images && d.images.posters) || []).slice(0, 12).map(function (p) { return IMG + 'w342' + p.file_path; })
        };
      });
    });
  }
  function jikanAge(r) {
    r = String(r || '');
    if (!r) return null;
    if (/^G\b/.test(r)) return 0;
    if (/^PG-13/.test(r)) return 13;
    if (/^PG\b/.test(r)) return 7;
    if (/^R\b.*17/.test(r)) return 17;
    return 18;
  }
  /** Certificación (CO, MX, US, ES…) → edad mínima. */
  var CERT = { G: 0, T: 0, TP: 0, AA: 0, A: 0, APT: 0, ATP: 0, L: 0, U: 0, 'TV-Y': 0, 'TV-G': 0, PG: 7, 'TV-Y7': 7, 'TV-Y7-FV': 7, 'TV-PG': 10, 'PG-13': 13, 'TV-14': 14, B: 12, B15: 15, R: 17, 'TV-MA': 17, 'NC-17': 18, C: 18, D: 18 };
  function certAge(list) {
    var by = {};
    (list || []).forEach(function (x) { if (x.cert) by[x.c] = by[x.c] || x.cert; });
    var order = ['CO', 'MX', 'US', 'ES', 'AR', 'CL', 'BR', 'GB', 'DE', 'FR'];
    for (var k = 0; k < order.length; k++) {
      var c = String(by[order[k]] || '').toUpperCase().trim();
      if (!c) continue;
      if (CERT[c] != null) return CERT[c];
      var m = c.match(/\d+/); if (m) return +m[0];
    }
    return null;
  }
  function jikan(title) {
    return MV.getJSON('https://api.jikan.moe/v4/anime?limit=1&sfw=true&q=' + encodeURIComponent(title)).then(function (j) {
      var a = j.data && j.data[0]; if (!a) return null;
      var img = (a.images && (a.images.webp || a.images.jpg)) || {};
      return {
        source: 'MyAnimeList (Jikan)', title: a.title_english || a.title, overview: a.synopsis || '',
        year: a.year || (a.aired && a.aired.from ? String(a.aired.from).slice(0, 4) : ''),
        runtime: a.episodes ? a.episodes + ' episodios' : '', rating: a.score ? String(a.score) : '',
        genres: (a.genres || []).map(function (g) { return g.name; }).slice(0, 3), cast: [], age: jikanAge(a.rating),
        poster: img.large_image_url || img.image_url || '', backdrop: '', posters: [img.large_image_url].filter(Boolean)
      };
    });
  }
  // Carátulas sacadas del propio video (+18): se guardan solo en este equipo
  var thumbMap = null;
  MV.thumbs = function () { if (!thumbMap) thumbMap = MV.load('vthumbs', {}) || {}; return thumbMap; };
  MV.saveThumbs = MV.debounce ? MV.debounce(function () { MV.save('vthumbs', thumbMap || {}); }, 800) : function () { MV.save('vthumbs', thumbMap || {}); };
  MV.poster = function (item) { var t = item.adult && MV.thumbs()[item.key]; return (P.covers && P.covers[item.key]) || (t && t.u && (t.m || !item.poster || item._posterBad) ? t.u : '') || item.poster || item.logo || ''; };

  // ---------- Cine de dominio público (Internet Archive) ----------
  MV.archive = function () {
    return MV.idbGet('archive').then(function (c) {
      if (c && c.ts > Date.now() - 3 * 86400e3) return c.items;
      var url = 'https://archive.org/advancedsearch.php?q=collection%3A%28feature_films%29+AND+mediatype%3A%28movies%29&fl%5B%5D=identifier&fl%5B%5D=title&fl%5B%5D=year&fl%5B%5D=description&sort%5B%5D=downloads+desc&rows=60&output=json';
      return MV.getJSON(url).then(function (j) {
        var items = ((j.response && j.response.docs) || []).map(function (d) {
          var desc = Array.isArray(d.description) ? d.description[0] : (d.description || '');
          return { key: 'ia:' + d.identifier, type: 'movie', ia: d.identifier, name: d.title, year: d.year || '', group: 'Cine clásico', poster: 'https://archive.org/services/img/' + d.identifier, plot: String(desc).replace(/<[^>]+>/g, '').slice(0, 600) };
        });
        MV.idbSet('archive', { ts: Date.now(), items: items });
        return items;
      });
    }).catch(function () { return []; });
  };
  /** Dónde ver una película o serie de forma legal (Streaming Availability API de Movie of the Night, por RapidAPI). Se guarda 3 días. */
  MV.whereToWatch = function (kind, tmdbId) {
    var cc = (P.saCountry || 'co').toLowerCase(), ck = 'sa1:' + cc + ':' + kind + ':' + tmdbId;
    return MV.idbGet(ck).then(function (c) {
      if (c && c.ts > Date.now() - 3 * 86400e3) return c.data;
      if (!P.saKey) return [];
      return MV.getJSON('https://streaming-availability.p.rapidapi.com/shows/' + kind + '/' + tmdbId + '?country=' + cc + '&output_language=es', { 'X-RapidAPI-Key': P.saKey, 'X-RapidAPI-Host': 'streaming-availability.p.rapidapi.com' }).then(function (j) {
        var seen = {}, out = [];
        ((j && j.streamingOptions && j.streamingOptions[cc]) || []).forEach(function (o) {
          var sv = o.service || {}, k = (sv.id || sv.name) + '|' + o.type;
          if (seen[k]) return; seen[k] = 1;
          out.push({ name: sv.name || sv.id || '', type: o.type || '', link: o.link || o.videoLink || sv.homePage || '', quality: o.quality || '', price: o.price && o.price.formatted || '', logo: sv.imageSet && (sv.imageSet.darkThemeImage || sv.imageSet.whiteImage || sv.imageSet.lightThemeImage) || '' });
        });
        var rank = { free: 0, subscription: 1, addon: 2, rent: 3, buy: 4 };
        out.sort(function (a, b) { return (rank[a.type] || 9) - (rank[b.type] || 9); });
        MV.idbSet(ck, { ts: Date.now(), data: out });
        return out;
      }).catch(function () { return []; });
    });
  };
  MV.buildFromM3U = function (txt, list) { return buildFromM3U(MV.parseM3U(txt || '', list), list); };
  MV.retag = retag;
  MV.archiveUrl = function (item) {
    return MV.getJSON('https://archive.org/metadata/' + encodeURIComponent(item.ia)).then(function (j) {
      var files = (j.files || []).filter(function (f) { return /\.mp4$/i.test(f.name); });
      files.sort(function (a, b) { return (+b.size || 0) - (+a.size || 0); });
      var pick = files.find(function (f) { return /h\.?264|512kb|mpeg4/i.test(f.format || '') && +f.size < 2.5e9; }) || files[0];
      if (!pick) throw new Error('Esta película no tiene un video compatible');
      return 'https://archive.org/download/' + encodeURIComponent(item.ia) + '/' + pick.name.split('/').map(encodeURIComponent).join('/');
    });
  };

  // ---------- Favoritos, historial y progreso ----------
  function mini(it) {
    return { key: it.key, type: it.type, name: it.name, logo: it.logo || '', poster: MV.poster(it), url: it.url || '', group: it.group || '', tvg: it.tvg || '', ia: it.ia || '', ep: it.epTitle || '', parent: it.parent || '' };
  }
  /** Episodios de una temporada en TMDB (título, sinopsis, imagen y duración), guardados una semana. */
  MV.tmdbSeason = function (tvId, n) {
    var ck = 'season1:' + tvId + ':' + n;
    return MV.idbGet(ck).then(function (c) {
      if (c && c.ts > Date.now() - 7 * 86400e3) return c.data;
      if (!P.tmdbKey) return null;
      return tmdb('/tv/' + tvId + '/season/' + n).then(function (d) {
        var data = ((d && d.episodes) || []).map(function (e) { return { ep: e.episode_number, name: e.name || '', overview: e.overview || '', still: e.still_path ? IMG + 'w300' + e.still_path : '', runtime: e.runtime || 0, date: e.air_date || '' }; });
        MV.idbSet(ck, { ts: Date.now(), data: data });
        return data;
      }).catch(function () { return null; });
    });
  };
  /** Id de la serie en TMDB (para animes cuya ficha sale de otra fuente). */
  MV.tmdbTvId = function (item) {
    if (!P.tmdbKey) return Promise.resolve(null);
    var ck = 'tvid1:' + item.key;
    return MV.idbGet(ck).then(function (c) {
      if (c && c.id) return c.id;
      var t = MV.cleanTitle(item.name).replace(/[(\[]\s*(19|20)\d{2}\s*[)\]]/g, ' ').trim();
      return tmdb('/search/tv', '&query=' + encodeURIComponent(t)).then(function (d) {
        var r = (d && d.results || [])[0]; if (!r) return null;
        MV.idbSet(ck, { ts: Date.now(), id: r.id }); return r.id;
      }).catch(function () { return null; });
    });
  };
  /** Ficha de una serie en TMDB con su id de IMDb (para pedir los videos a los addons por temporada y capítulo) */
  MV.tmdbTvInfo = function (tvId) { return P.tmdbKey ? tmdb('/tv/' + tvId, '&append_to_response=external_ids').catch(function () { return null; }) : Promise.resolve(null); };
  /** Todos los episodios de TMDB en orden (para listas que numeran seguido: anime con 131 capítulos en "Temporada 1"). */
  MV.tmdbAllEps = function (tvId) {
    return tmdb('/tv/' + tvId).then(function (d) {
      var ss = ((d && d.seasons) || []).filter(function (x) { return x.season_number > 0; }).map(function (x) { return x.season_number; });
      return Promise.all(ss.map(function (n) { return MV.tmdbSeason(tvId, n); })).then(function (all) { return all.reduce(function (a, b) { return a.concat(b || []); }, []); });
    }).catch(function () { return []; });
  };
  // "Guardar para después" (Mi lista): igual que favoritos, pero aparte
  MV.isSaved = function (key) { var d = MV.pdata(); var f = (d.saved || {})[key]; return !!(f && !f.del); };
  MV.toggleSaved = function (it) {
    var d = MV.pdata(); d.saved = d.saved || {};
    var f = d.saved[it.key];
    if (f && !f.del) d.saved[it.key] = { key: it.key, del: true, ts: Date.now() };
    else d.saved[it.key] = Object.assign(mini(it), { ts: Date.now() });
    MV.savePdata(d);
    return MV.isSaved(it.key);
  };
  MV.savedList = function () {
    var f = MV.pdata().saved || {};
    return Object.keys(f).map(function (k) { return f[k]; }).filter(function (x) { return !x.del; }).sort(function (a, b) { return b.ts - a.ts; });
  };
  MV.myRate = function (key) { var r = (MV.pdata().rates || {})[key]; return r && r.v ? r.v : 0; };
  MV.setRate = function (it, v) { var d = MV.pdata(); d.rates = d.rates || {}; d.rates[it.key] = { v: v, ts: Date.now(), name: it.name }; MV.savePdata(d); };
  MV.isFav = function (key) { var f = MV.pdata().favs[key]; return !!(f && !f.del); };
  MV.toggleFav = function (it) {
    var d = MV.pdata(), f = d.favs[it.key];
    if (f && !f.del) d.favs[it.key] = { key: it.key, del: true, ts: Date.now() };
    else d.favs[it.key] = Object.assign(mini(it), { ts: Date.now() });
    MV.savePdata(d);
    return MV.isFav(it.key);
  };
  /** Deja el favorito en el estado indicado (no lo invierte): así aplicarlo dos veces no lo quita. */
  MV.setFav = function (it, on, ts) {
    var d = MV.pdata(), f = d.favs[it.key], now = ts || Date.now();
    if (f && (f.ts || 0) > now) return;   // hay un cambio más nuevo (de otro equipo)
    if (on) d.favs[it.key] = Object.assign(mini(it), { ts: now });
    else if (f) d.favs[it.key] = { key: it.key, del: true, ts: now };
    else return;
    MV.savePdata(d);
  };
  /** Favoritos marcados en el reproductor que quedaron guardados en el equipo (aunque Android haya cerrado la app). */
  MV.applyPendingFavs = function () {
    var A = window.Android; if (!A || !A.takeFavs || !S.pid) return false;
    var m = {}; try { m = JSON.parse(A.takeFavs() || '{}'); } catch (e) { return true; }
    var n = 0;
    Object.keys(m).forEach(function (id) {
      var x = m[id], it = S.byKey[id] || (MV.reg && MV.reg[id]);
      if (!it) it = { key: id, type: /^live:/.test(id) ? 'live' : /#/.test(id) ? 'episode' : (id.split(':')[0] || 'movie'), name: x.title || id, logo: x.logo || '', url: x.url || '' };
      MV.setFav(it, !!x.on, x.t); n++;
    });
    if (n && MV.rerender) MV.rerender();
    return true;
  };
  // Al abrir la app: los que quedaron pendientes (la app se cerró mientras veías)
  var favBoot = false;
  MV.favs = function () {
    var f = MV.pdata().favs;
    return Object.keys(f).map(function (k) { return f[k]; }).filter(function (x) { return !x.del; }).sort(function (a, b) { return b.ts - a.ts; });
  };
  MV.resolve = function (m) { return S.byKey[m.key] || m; };
  /** ¿Es contenido +18? (también episodios de una serie +18) */
  function isAdultKey(it) { var b = S.byKey[it.key] || {}, pa = it.parent ? (S.byKey[it.parent] || {}) : {}; return !!(it.adult || b.adult || pa.adult); }
  /** Quita del historial y de "Continuar viendo" lo que sea +18 (de antes de este cambio o de otro equipo). */
  MV.purgeAdult = function () {
    var d = MV.pdata(), changed = false;
    var h = d.history.filter(function (x) { return !isAdultKey(x); }); if (h.length !== d.history.length) { d.history = h; changed = true; }
    Object.keys(d.progress).forEach(function (k) { if (isAdultKey(d.progress[k])) { delete d.progress[k]; changed = true; } });
    if (changed) MV.savePdata(d);
  };
  MV.recordPlay = function (it, res) {
    // Lo que se ve en +18 no queda en el historial, ni en "Continuar viendo", ni en Inicio
    if (isAdultKey(it)) return;
    var d = MV.pdata(), now = Date.now();
    var entry = Object.assign(mini(it), { ts: now, device: P.deviceName });
    d.history = [entry].concat(d.history.filter(function (h) { return h.key !== it.key; })).slice(0, 150);
    if (res && !res.live && res.duration > 0) {
      var pct = res.position / res.duration;
      d.progDel = d.progDel || {};
      if (pct > 0.95 || res.position < 20000) { delete d.progress[it.key]; if (pct > 0.95) d.progDel[it.key] = now; }
      else { d.progress[it.key] = Object.assign(entry, { pos: res.position, dur: res.duration }); delete d.progDel[it.key]; }
    }
    MV.savePdata(d);
  };
  MV.progressOf = function (key) { var p = MV.pdata().progress[key]; return p && p.dur ? p : null; };
  MV.continueList = function () {
    var p = MV.pdata().progress;
    return Object.keys(p).map(function (k) { return p[k]; }).sort(function (a, b) { return b.ts - a.ts; }).slice(0, 30);
  };

  // ---------- Tiempo de pantalla para perfiles infantiles ----------
  // Se guarda en segundos por perfil y por día. Solo un contador a la vez: en los menús avanza el reloj de la app;
  // mientras se ve algo (reproductor o YouTube), al cerrar se suma el tiempo real de esa sesión.
  MV.kidsUsed = function () {
    var u = MV.load('kidsUsage', {}), day = new Date().toDateString();
    if (u.day !== day) u = { day: day, m: {}, s: {} };
    if (!u.s) u.s = {};
    if (u.m) Object.keys(u.m).forEach(function (k) { u.s[k] = (u.s[k] || 0) + u.m[k] * 60; }); u.m = {};   // formato anterior en minutos
    return u;
  };
  MV.addKidsSeconds = function (sec) {
    if (!MV.isKids() || !(sec > 0)) return;
    var u = MV.kidsUsed(); u.s[S.pid] = (u.s[S.pid] || 0) + sec; MV.save('kidsUsage', u);
  };
  MV.addKidsMinutes = function (n) { MV.addKidsSeconds(n * 60); };
  var kidsSess = 0;
  MV.kidsSessionStart = function () { if (MV.isKids() && !kidsSess) kidsSess = Date.now(); };
  MV.kidsSessionEnd = function () { if (!kidsSess) return; var sec = (Date.now() - kidsSess) / 1000; kidsSess = 0; if (sec > 0 && sec < 8 * 3600) MV.addKidsSeconds(sec); };
  MV.kidsInSession = function () { return !!kidsSess; };
  MV.kidsLeft = function () {
    var u = MV.kidsUsed(), used = (u.s[S.pid] || 0) + (kidsSess ? (Date.now() - kidsSess) / 1000 : 0);
    return Math.max(0, Math.ceil(((+P.kidsLimit || 60) * 60 - used) / 60));
  };
  /** El adulto regala minutos: se descuentan de lo usado hoy */
  MV.kidsGive = function (min) { var u = MV.kidsUsed(); u.s[S.pid] = Math.max(0, (u.s[S.pid] || 0) - min * 60); MV.save('kidsUsage', u); };

  // ---------- Eventos internos ----------
  /** Borra del equipo lo personal de una cuenta (perfiles, historial, favoritos, "continuar viendo", PIN y usuario +18).
      Las listas y claves compartidas se quedan. Cada cuenta recupera lo suyo desde la nube al entrar. */
  MV.resetUserData = function () {
    try {
      Object.keys(localStorage).forEach(function (k) {
        if (/^mv:(pdata:|profiles$|pid$|kidsUsage|recentSearch$|radioFavs$|recentGames$)/.test(k)) localStorage.removeItem(k);
      });
    } catch (e) {}
    if (MV.driveForget) MV.driveForget();
    S.profiles = []; S.pid = null; S.adultUntil = 0;
    P.parentPin = ''; P.adult = null; P.covers = {}; P.updatedAt = 0;
    MV.save('prefs', P);
  };

  var listeners = {};
  MV.on = function (ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); };
  MV.on('catalog', function () { MV._catVer++; });
  MV.on('catalog', function () { if (!favBoot && S.pid) { favBoot = true; setTimeout(function () { try { MV.applyPendingFavs(); } catch (e) {} }, 500); } });
  MV.emit = function (ev, data) { (listeners[ev] || []).forEach(function (fn) { try { fn(data); } catch (e) { console.error(e); } }); };

  // ---------- Sincronización entre dispositivos (Firebase, opcional) ----------
  var fb = null, unsub = null, pushing = false, applying = false;
  MV.sync = {
    user: null,
    configured: function () { return !!(P.firebase && P.firebase.trim()); },
    load: function () {
      if (fb) return Promise.resolve(fb);
      if (!MV.sync.configured()) return Promise.reject(new Error('Falta la configuración de Firebase'));
      // Acepta el objeto tal como lo copia la consola de Firebase (const firebaseConfig = {...})
      var cfg; try {
        var objText = P.firebase.slice(P.firebase.indexOf('{'), P.firebase.lastIndexOf('}') + 1);
        cfg = (new Function('return (' + objText + ');'))();
        if (!cfg || !cfg.apiKey || !cfg.projectId) throw new Error('incompleta');
      } catch (e) { return Promise.reject(new Error('La configuración de Firebase no es válida')); }
      var v = '10.12.2', base = 'https://www.gstatic.com/firebasejs/' + v + '/';
      function load(src) { return new Promise(function (res, rej) { var s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = function () { rej(new Error('Sin conexión con Firebase')); }; document.head.appendChild(s); }); }
      return load(base + 'firebase-app-compat.js').then(function () { return Promise.all([load(base + 'firebase-auth-compat.js'), load(base + 'firebase-firestore-compat.js')]); }).then(function () {
        if (!window.firebase.apps.length) window.firebase.initializeApp(cfg);
        fb = window.firebase;
        fb.auth().onAuthStateChanged(function (u) { MV.sync.user = u; if (u) { var last = MV.load('lastUid', null); if (last && last !== u.uid) MV.resetUserData(); MV.save('lastUid', u.uid); MV.sync.listen(); } else if (unsub) { unsub(); unsub = null; } MV.emit('sync'); MV.emit('auth', u); });
        return fb;
      });
    },
    signIn: function (email, pass) {
      return MV.sync.load().then(function (f) {
        return f.auth().signInWithEmailAndPassword(email, pass).catch(function (e) {
          if (/user-not-found|invalid-credential|invalid-login/.test(e.code || '')) return f.auth().createUserWithEmailAndPassword(email, pass);
          throw e;
        });
      }).then(function () { return MV.sync.push(); });
    },
    relisten: function () { if (unsub) { unsub(); unsub = null; } if (MV.sync.user) MV.sync.listen(); },
    signOut: function () { if (unsub) unsub(); unsub = null; if (MV.driveForget && MV.load('driveShared', null)) MV.driveForget(); return fb ? fb.auth().signOut() : Promise.resolve(); },
    doc: function () { return fb.firestore().collection('mivibra').doc(MV.sync.user.uid); },
    snapshot: function () {
      var pdata = {};
      S.profiles.forEach(function (p) { pdata[p.id] = MV.pdata(p.id); });
      var managed = MV.acct && MV.acct.managed();
      var prefs = { theme: P.theme, autoTheme: P.autoTheme, glass: P.glass, anim: P.anim, bgAnim: P.bgAnim, tmdbKey: managed ? '' : P.tmdbKey, ytKey: managed ? '' : P.ytKey, sgdbKey: managed ? '' : P.sgdbKey, subKey: managed ? '' : P.subKey, streamKeys: managed ? {} : P.streamKeys, covers: P.covers, kidsLimit: P.kidsLimit, parentPin: P.parentPin, adult: P.adult, audioLang: P.audioLang, subLang: P.subLang, updatedAt: P.updatedAt };
      MV.CONTENT_PREFS.forEach(function (k) { if (P[k] !== undefined) prefs[k] = P[k]; });
      // Deportes: equipos favoritos y avisos (el aviso puesto en la TV suena en el celular)
      ['sportFavs', 'sportRem', 'sportFavRemind', 'sportRegion'].forEach(function (k) { if (P[k] !== undefined) prefs[k] = P[k]; });
      if (!managed && P.pandaKey) prefs.pandaKey = P.pandaKey;
      return { v: 1, updatedAt: Date.now(), device: P.deviceName, drive: MV.load('driveShared', null), profiles: S.profiles, pdata: pdata, prefs: prefs, listsDel: MV.listTombs(), lists: managed ? S.lists.filter(function (l) { return l.own; }).map(function (l) { var c = Object.assign({}, l); delete c.error; return c; }) : P.syncLists ? S.lists.map(function (l) { var c = Object.assign({}, l); delete c.error; return c; }) : null };
    },
    push: function () {
      if (!fb || !MV.sync.user || applying) return Promise.resolve();
      pushing = true;
      var snap = JSON.parse(JSON.stringify(MV.sync.snapshot()));
      if (snap.drive == null) delete snap.drive;     // sin datos de Drive en este equipo: no se toca lo que tenga la cuenta
      // Cada campo se reemplaza completo (como antes), pero los que no van aquí se conservan
      return MV.sync.doc().set(snap, { mergeFields: Object.keys(snap) }).then(function () { pushing = false; }).catch(function (e) { pushing = false; console.warn(e); });
    },
    later: MV.debounce(function () { MV.sync.push(); }, 3000),
    listen: function () {
      if (unsub) return;
      var first = true;
      unsub = MV.sync.doc().onSnapshot(function (snap) {
        if (snap.exists && !pushing && !snap.metadata.hasPendingWrites) merge(snap.data());
        if (first) { first = false; MV.emit('userdoc'); }
      }, function (e) { console.warn(e); MV.emit('userdoc'); });
    }
  };
  function merge(r) {
    if (!r) return;
    applying = true;
    try {
      (r.profiles || []).forEach(function (rp) {
        var lp = S.profiles.find(function (p) { return p.id === rp.id; });
        if (!lp) S.profiles.push(rp); else if ((rp.updatedAt || 0) > (lp.updatedAt || 0)) Object.assign(lp, rp);
      });
      MV.save('profiles', S.profiles);
      Object.keys(r.pdata || {}).forEach(function (pid) {
        var rd = r.pdata[pid], ld = MV.pdata(pid);
        Object.keys(rd.favs || {}).forEach(function (k) { if (!ld.favs[k] || (rd.favs[k].ts || 0) > (ld.favs[k].ts || 0)) ld.favs[k] = rd.favs[k]; });
        ld.rates = ld.rates || {};
        Object.keys(rd.rates || {}).forEach(function (k) { if (!ld.rates[k] || (rd.rates[k].ts || 0) > (ld.rates[k].ts || 0)) ld.rates[k] = rd.rates[k]; });
        ld.saved = ld.saved || {};
        Object.keys(rd.saved || {}).forEach(function (k) { if (!ld.saved[k] || (rd.saved[k].ts || 0) > (ld.saved[k].ts || 0)) ld.saved[k] = rd.saved[k]; });
        var hist = {}; (ld.history || []).concat(rd.history || []).forEach(function (h) { if (!hist[h.key] || hist[h.key].ts < h.ts) hist[h.key] = h; });
        ld.history = Object.keys(hist).map(function (k) { return hist[k]; }).sort(function (a, b) { return b.ts - a.ts; }).slice(0, 150);
        // Lo que terminaste o quitaste de "Seguir viendo" en un equipo no vuelve a aparecer desde otro
        ld.progDel = ld.progDel || {};
        Object.keys(rd.progDel || {}).forEach(function (k) { if (!ld.progDel[k] || rd.progDel[k] > ld.progDel[k]) ld.progDel[k] = rd.progDel[k]; });
        Object.keys(rd.progress || {}).forEach(function (k) { if ((ld.progDel[k] || 0) >= (rd.progress[k].ts || 0)) return; if (!ld.progress[k] || (rd.progress[k].ts || 0) > (ld.progress[k].ts || 0)) ld.progress[k] = rd.progress[k]; });
        Object.keys(ld.progress).forEach(function (k) { if ((ld.progDel[k] || 0) >= (ld.progress[k].ts || 0)) delete ld.progress[k]; });
        var dk = Object.keys(ld.progDel); if (dk.length > 400) dk.sort(function (a, b) { return ld.progDel[a] - ld.progDel[b]; }).slice(0, dk.length - 300).forEach(function (k) { delete ld.progDel[k]; });
        MV.save('pdata:' + pid, ld);
      });
      var managed = MV.acct && MV.acct.managed();
      if (managed) { if (r.prefs) { delete r.prefs.tmdbKey; delete r.prefs.ytKey; delete r.prefs.sgdbKey; delete r.prefs.subKey; delete r.prefs.streamKeys; } r.lists = MV.acct.isAdmin() ? null : (r.lists || []).filter(function (l) { return l.own; }); }
      var contentSig = function () { return JSON.stringify(MV.CONTENT_PREFS.map(function (k) { return P[k]; })); }, before = contentSig();
      if (r.prefs && (r.prefs.updatedAt || 0) > (P.updatedAt || 0)) { Object.assign(P, r.prefs); MV.save('prefs', P); MV.applyLook && MV.applyLook(); }
      var listsChanged = contentSig() !== before;
      // Listas borradas en otro equipo: se quitan aquí también
      MV.mergeTombs(r.listsDel);
      var tombs = MV.listTombs();
      var kept = S.lists.filter(function (l) { return !tombs[l.id] || (l.added || 0) > tombs[l.id]; });
      if (kept.length !== S.lists.length) { S.lists = kept; listsChanged = true; }
      (r.lists || []).forEach(function (rl) {
        if (tombs[rl.id] && (rl.added || 0) <= tombs[rl.id]) return;
        var ll = S.lists.find(function (l) { return l.id === rl.id; });
        if (!ll) { S.lists.push(rl); listsChanged = true; }
        else if ((rl.updatedAt || 0) > (ll.updatedAt || 0)) { Object.assign(ll, rl); listsChanged = true; }
      });
      if (listsChanged) { MV.save('lists', S.lists); MV.syncCatalog(); }
      // Google Drive de la cuenta (permiso y carpeta de juegos): lo más reciente gana
      var ld = MV.load('driveShared', null);
      if (r.drive && (!ld || (r.drive.at || 0) > (ld.at || 0))) { MV.save('driveShared', r.drive); if (MV.driveApply) setTimeout(function () { MV.driveApply(r.drive); }, 0); }
    } finally { applying = false; }
    MV.emit('synced');
  }
})();
