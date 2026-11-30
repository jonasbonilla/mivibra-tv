/* MiVibra TV · Música de MiVibra: canciones que publica el superadministrador (sus propias canciones) desde una carpeta
   de Google Drive, MEGA, MediaFire o Dropbox, o una por una. Todos las escuchan en Música › De MiVibra.
   Se guarda solo la ficha (título, artista, álbum, carátula y enlace) en app/musica; el archivo sigue en la nube. */
(function () {
  'use strict';
  var MV = window.MV;
  if (!MV) return;
  var A = window.Android, esc = MV.esc || function (s) { return String(s); };
  var AUDIO = /\.(mp3|m4a|aac|flac|ogg|opus|wav)$/i;
  var sel = { album: '' };
  function isAdmin() { return !!(MV.acct && MV.acct.isAdmin && MV.acct.isAdmin()); }
  var IAIMG = /archive\.org\/services\/img/;
  function noIa(l) { return l.some(function (x) { return IAIMG.test(x.c || ''); }) ? l.map(function (x) { return IAIMG.test(x.c || '') ? Object.assign({}, x, { c: '' }) : x; }) : l; }   // la imagen genérica de Internet Archive no es carátula
  var RAWM = null;
  /** Corrige nombres mal leídos del archivo: número de pista como artista, «Artista - Canción» dentro del título */
  var NUMA = /^\s*(?:\d{1,4}|cd\s*\d+|track\s*\d+|pista\s*\d+)\s*$/i;
  function fixSong(x) {
    if (!x || x._fx) return x;
    try { Object.defineProperty(x, '_fx', { value: 1, enumerable: false }); } catch (e) { return x; }
    var t = String(x.t || ''), a = String(x.a || '');
    t = t.replace(/^\s*\d{1,4}\s*[-._)]\s*/, '').replace(/^\s*\d{1,4}\s+(?=\D)/, '');
    if (!a || NUMA.test(a)) { var m = t.split(/\s+[-–—]\s+/); if (m.length > 1 && !NUMA.test(m[0])) { a = m[0].trim(); t = m.slice(1).join(' - ').trim(); } else if (NUMA.test(a)) a = ''; }
    else if (MV.norm(t).indexOf(MV.norm(a) + ' ') === 0) { var m2 = t.split(/\s+[-–—]\s+/); if (m2.length > 1 && MV.norm(m2[0]) === MV.norm(a)) t = m2.slice(1).join(' - ').trim(); }
    if (t && t !== x.t) x.t = t; if (a !== x.a) x.a = a;
    return x;
  }
  function raw() {
    var p = MV.acct && MV.acct.partItems && MV.acct.partItems('musica'), c = MV.acct && MV.acct.config, l = p || (c && c.musicaExtra);
    if (l) { if (l !== RAWM) { RAWM = l; l.forEach(fixSong); MV.save('musicaExtra', l); } return noIa(l); }
    var c0 = MV.load('musicaExtra', []) || []; c0.forEach(fixSong); return noIa(c0);
  }
  // Canciones dentro de un comprimido (álbum en .zip): mismo enlace u, cada una con su archivo z
  function uOf(s) { return (s.u || '') + (s.z ? '#z=' + encodeURIComponent(s.z) : ''); }
  var PACKS = /\.(zip|rar|7z)$/i, AUDIO_PACK = /\.(mp3|m4a|aac|flac|ogg|opus|wav|zip|rar|7z)$/i;
  function extOf(s) { var m = AUDIO.exec(s.f || s.u || ''); return m ? m[1].toLowerCase() : 'mp3'; }
  // ---------- Sin internet: canciones descargadas (guardadas en la app hasta que las quites) ----------
  var KEPT = null;
  function kept() {
    if (KEPT) return KEPT; KEPT = {};
    try { if (A && A.audioKept) JSON.parse(A.audioKept()).forEach(function (f) { KEPT[f.key] = f.path; }); } catch (e) {}
    return KEPT;
  }
  function keyOf(s) { return String(s.id || '').replace(/[^\w-]/g, '_').slice(0, 80); }
  function isKept(s) { return !!kept()[keyOf(s)]; }
  var DL = {};   // descargando ahora: id → %
  function keep(s, quiet) {
    if (!(A && A.audioKeep)) { MV.toast('Las descargas funcionan en la app instalada'); return Promise.resolve(false); }
    if (isKept(s)) return Promise.resolve(true);
    if (DL[s.id] != null) return Promise.resolve(false);
    DL[s.id] = 0; repaint();
    if (s.z) return packGet(s, keyOf(s), function (p) { if (p >= 0) { DL[s.id] = p; var e = document.getElementById('mudl-' + keyOf(s)); if (e) e.textContent = p + '%'; } }).then(function (path) {
      kept()[keyOf(s)] = path; delete DL[s.id]; saveLyrics(s); repaint(); if (!quiet) MV.toast('Descargada: ' + s.t + ' · la puedes escuchar sin internet', 3500); return true;
    }).catch(function (e) { delete DL[s.id]; repaint(); if (!quiet) MV.toast('No se pudo descargar ' + s.t + ': ' + ((e && e.message) || ''), 5000); return false; });
    var u = s.u || '', d = /(?:drive|docs)\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:[^#]*&)?id=)([\w-]{10,})/.exec(u);
    var real = /mediafire\.com\//i.test(u) && MV.bookSrc ? MV.bookSrc({ url: u }) : Promise.resolve(d ? 'https://drive.usercontent.google.com/download?id=' + d[1] + '&export=download&confirm=t' : /dropbox\.com\//.test(u) ? u.replace(/[?&]dl=0/, '') + (u.indexOf('?') < 0 ? '?' : '&') + 'raw=1' : u);
    return real.then(function (url) {
      return MV.call('audioKeep', [keyOf(s), url, extOf(s)], function (p) { if (p >= 0) { DL[s.id] = p; var e = document.getElementById('mudl-' + keyOf(s)); if (e) e.textContent = p + '%'; } });
    }).then(function (path) {
      kept()[keyOf(s)] = path; delete DL[s.id]; saveLyrics(s); repaint();
      if (!quiet) MV.toast('Descargada: ' + s.t + ' · la puedes escuchar sin internet', 3500);
      return true;
    }).catch(function (e) { delete DL[s.id]; repaint(); if (!quiet) MV.toast('No se pudo descargar ' + s.t + ': ' + ((e && e.message) || ''), 5000); return false; });
  }
  function forget(s) { try { if (A && A.audioForget) A.audioForget(keyOf(s)); } catch (e) {} delete kept()[keyOf(s)]; repaint(); }
  // La letra se guarda junto con la canción, para verla sin internet
  function saveLyrics(s) {
    if (!MV.lyricsPrefetch) return;
    MV.lyricsPrefetch({ title: s.t, artist: s.a || '' });
  }
  function repaint() { if (MV.viewName && MV.viewName() === 'music' && !MV.modalOpen()) MV.rerender(); }

  /** Dirección que el reproductor puede abrir */
  function packGet(s, keepKey, onP) {
    if (!(A && A.audioPack)) return Promise.reject(new Error('Las canciones que vienen en .zip se escuchan en la app instalada (Android)'));
    var o = { url: s.u, entry: s.z }; if (keepKey) o.keep = keepKey;
    return MV.call('audioPackGet', [JSON.stringify(o)], onP);
  }
  function srcOf(s) {
    try { notePlay(s); } catch (e) {}
    var kp = kept()[keyOf(s)]; if (kp && MV.mediaUrl) return Promise.resolve(MV.mediaUrl(kp, extOf(s)));
    if (s.z) return packGet(s, '', function (p) { if (MV.audio && p >= 0) { var x = document.getElementById('miniSub'); if (x) x.textContent = 'Sacando del álbum ' + p + '%'; } }).then(function (path) { return MV.mediaUrl(path, extOf(s)); });
    var u = s.u || '';
    var d = /(?:drive|docs)\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:[^#]*&)?id=)([\w-]{10,})/.exec(u) || /drive\.usercontent\.google\.com\/[^?]*\?(?:[^#]*&)?id=([\w-]{10,})/.exec(u);
    if (d) return Promise.resolve('https://drive.usercontent.google.com/download?id=' + d[1] + '&export=download&confirm=t');
    if (/dropbox\.com\//.test(u)) return Promise.resolve(u.replace(/[?&]dl=0/, '') + (u.indexOf('?') < 0 ? '?' : '&') + 'raw=1');
    if (/mediafire\.com\//i.test(u) && MV.bookSrc) return MV.bookSrc({ url: u });
    if (/^mega:|mega\.(nz|co\.nz)\//.test(u)) {
      if (!(A && A.audioFetch)) return Promise.reject(new Error('Las canciones de MEGA se escuchan en la app instalada'));
      var ext = extOf(s);
      return MV.call('audioFetch', [u, ext], function (p) { if (MV.audio && p >= 0) { var x = document.getElementById('miniSub'); if (x) x.textContent = 'Bajando ' + p + '%'; } }).then(function (path) { return MV.mediaUrl(path, ext); });
    }
    return Promise.resolve(u);
  }
  function track(s) { return { kind: 'music', title: s.t, artist: s.a || '', sub: [s.a, s.al].filter(Boolean).join(' · '), art: s.c || '', url: uOf(s), src: function () { return srcOf(s); }, mv: s.id }; }
  /** Canciones de MiVibra en tus listas o en la cola: se abren con su enlace real (o la descargada, sin internet) */
  MV.trackSrc = function (t) {
    if (!t || t.kind !== 'music' || !t.url) return null;
    var s = raw().filter(function (x) { return uOf(x) === t.url || (t.mv && x.id === t.mv); })[0];
    return s ? function () { return srcOf(s); } : null;
  };
  // ---------- Favoritas ----------
  function favs() { return MV.load('muFavs', []) || []; }
  function isFav(s) { return favs().indexOf(s.id) >= 0; }
  function setFav(s, on) { var f = favs().filter(function (x) { return x !== s.id; }); if (on) f.unshift(s.id); MV.save('muFavs', f); }
  MV.musicaFav = function (t) { var s = t && raw().filter(function (x) { return uOf(x) === t.url || x.id === t.mv; })[0]; return s ? { on: isFav(s), toggle: function () { setFav(s, !isFav(s)); return isFav(s); } } : null; };
  /** Misma canción = mismo título y artista (sin tildes, «feat.», «(Official Video)», «Remastered»…) */
  function songKey(t, a) {
    var c = function (x) { return MV.norm(String(x || '').replace(/\((?:official|video|audio|lyric|letra|remaster|remastered|hd|hq)[^)]*\)|\[[^\]]*\]|\b(feat|ft)\.?\s.*$/gi, ' ')).replace(/\s+/g, ' ').trim(); };
    return c(t) + '|' + c(a).split(/\s*(,|&| y | x )\s*/)[0];
  }
  function songBy(id) { return raw().filter(function (x) { return x.id === id; })[0]; }
  function albums(list) {
    var by = {}; list.forEach(function (s) { var k = s.al || 'Sencillos'; (by[k] = by[k] || []).push(s); });
    return Object.keys(by).sort(function (a, b) { return (by[b][0].at || 0) - (by[a][0].at || 0); }).map(function (k) { return { name: k, songs: by[k], art: (by[k].filter(function (s) { return s.c; })[0] || {}).c || '', artist: by[k][0].a || '' }; });
  }

  /** Buscar en la música de MiVibra */
  MV.musicaFind = function (w) { return raw().filter(function (s) { var t = MV.norm([s.t, s.a, s.al, s.g].join(' ')); return w.every(function (x) { return t.indexOf(x) >= 0; }); }).map(track); };
  MV.musicaPage = function (pg) { sel.page = pg; sel.album = ''; sel.mix = ''; sel.artist = ''; };
  MV.musicaView = function () {
    var full = raw();
    // Filtros: género, artista y álbum; y el orden
    var list = MV.flt ? MV.flt.apply('mus', full, [
      { key: 'gen', label: 'Género', of: function (x) { return x.g; } },
      { key: 'art', label: 'Artista', of: function (x) { return String(x.a || '').split(/\s*(?:,|&| feat\.? | ft\.? | x )\s*/i); } },
      { key: 'alb', label: 'Álbum', of: function (x) { return x.al; } }
    ], [['rec', 'Recientes', function (a, b) { return (b.at || 0) - (a.at || 0); }], ['az', 'Canción A–Z', function (a, b) { return String(a.t).localeCompare(String(b.t), 'es'); }], ['art', 'Artista A–Z', function (a, b) { return String(a.a || 'zz').localeCompare(String(b.a || 'zz'), 'es'); }]]) : full;
    var al = albums(list), cur = sel.album && albums(full).filter(function (x) { return x.name === sel.album; })[0], fbar = MV.flt ? MV.flt.bar('mus') : '';
    // Superadministrador: todas sus herramientas en un solo botón (la pantalla queda limpia)
    var adm = isAdmin() ? '<div class="mu-adm"><button class="btn f sm" data-act="muAdmin">⚙ Administrar</button><span class="muted">' + full.length.toLocaleString('es') + ' canciones · solo tú ves este número</span></div>' : '';
    if (!list.length && !(MV.flt && MV.flt.active('mus'))) return adm + '<div class="empty glass"><h2>MiVibra Music Store</h2><p class="muted">' + (isAdmin() ? 'Publica tus canciones desde una carpeta de Google Drive, MEGA, MediaFire o Dropbox: todos tus usuarios las escuchan aquí.' : 'Pronto habrá música aquí.') + '</p></div>';
    if (cur) {
      return adm + '<div class="btns" style="margin:0 0 12px"><button class="btn ghost sm f" data-act="muAlbum" data-arg="">← Álbumes</button><button class="btn sm f" data-act="muPlayAll" data-arg="' + esc(cur.name) + '">Escuchar todo</button><button class="btn ghost sm f" data-act="muShuffle" data-arg="' + esc(cur.name) + '">Aleatorio</button>' +
        '<button class="btn ghost sm f" data-act="muAlbQ" data-arg="' + esc(cur.name) + '">Añadir a la cola</button><button class="btn ghost sm f" data-act="muAlbPl" data-arg="' + esc(cur.name) + '">Guardar como lista</button>' +
        (cur.songs.every(isKept) ? '<button class="btn ghost sm f" data-act="muAlbDl" data-arg="' + esc(cur.name) + '">⬇ Descargado · quitar</button>' : '<button class="btn ghost sm f" data-act="muAlbDl" data-arg="' + esc(cur.name) + '">⬇ Descargar álbum</button>') + '</div>' +
        '<div class="mu-head">' + (cur.art ? '<img src="' + esc(cur.art) + '" alt="" onerror="this.remove()">' : '') + '<div><h2>' + esc(cur.name) + '</h2><p class="muted">' + esc(cur.artist) + ' · ' + cur.songs.length + (cur.songs.length === 1 ? ' canción' : ' canciones') + '</p></div></div>' +
        '<div class="tracks">' + cur.songs.map(function (s, i) {
          var on = MV.audio && MV.audio.current() && MV.audio.current().url === uOf(s);
          return '<div class="mu-row"><button class="track f' + (on ? ' on' : '') + '" data-act="muPlay" data-arg="' + esc(cur.name) + '|' + i + '"><div class="art" style="--h:' + MV.hue(s.t) + '">' + (s.c ? '<img loading="lazy" src="' + esc(s.c) + '" alt="" onerror="this.remove()">' : '') + '</div><div class="t"><b>' + esc(s.t) + '</b><span>' + (isKept(s) ? '⬇ ' : '') + esc(s.a || '') + '</span></div></button>' +
            (DL[s.id] != null ? '<span class="mu-dl" id="mudl-' + keyOf(s) + '">' + DL[s.id] + '%</span>' : '') +
            '<button class="mu-more f" data-act="muMore" data-arg="' + esc(s.id) + '" aria-label="Más opciones de ' + esc(s.t) + '">⋯</button>' +
            (isAdmin() ? '<button class="td-del f" data-act="muDel" data-arg="' + esc(s.id) + '" aria-label="Quitar canción">✕</button>' : '') + '</div>';
        }).join('') + '</div>';
    }
    var kl = list.filter(isKept);
    var fl = favs().map(songBy).filter(Boolean);
    if (sel.album === '\u266B') {
      var all = (MV.flt && (MV.load('flt', {}).mus || {})._sort) ? list : list.slice().sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
      return adm + '<div class="btns" style="margin:0 0 12px"><button class="btn ghost sm f" data-act="muAlbum" data-arg="">← Álbumes</button><button class="btn sm f" data-act="muAllPlay">Escuchar todo</button><button class="btn ghost sm f" data-act="muShuffle" data-arg="">Aleatorio</button></div>' +
        fbar + '<h2>Todas las canciones · ' + all.length + '</h2><p class="muted">Arma tus propias listas con ⋯ › Añadir a una lista.</p><div class="tracks">' + all.slice(0, ALLN).map(function (s2) {
          return '<div class="mu-row"><button class="track f" data-act="muAllPlay" data-arg="' + esc(s2.id) + '"><div class="art" style="--h:' + MV.hue(s2.t) + '">' + (s2.c ? '<img loading="lazy" src="' + esc(s2.c) + '" alt="" onerror="this.remove()">' : '') + '</div><div class="t"><b>' + esc(s2.t) + '</b><span>' + (isFav(s2) ? '♥ ' : '') + (isKept(s2) ? '⬇ ' : '') + esc([s2.a, s2.al].filter(Boolean).join(' · ')) + '</span></div></button><button class="mu-more f" data-act="muMore" data-arg="' + esc(s2.id) + '" aria-label="Más opciones">⋯</button></div>';
        }).join('') + '</div>' + (all.length > ALLN ? '<button class="btn ghost more f" data-act="muAllMore">Ver más</button>' : '');
    }
    if (sel.album === '\u2665') {
      return adm + '<div class="btns" style="margin:0 0 12px"><button class="btn ghost sm f" data-act="muAlbum" data-arg="">← Álbumes</button>' + (fl.length ? '<button class="btn sm f" data-act="muFavPlay">Escuchar todo</button>' : '') + '</div>' +
        '<h2>♥ Favoritas · ' + fl.length + '</h2>' + (fl.length ? '<div class="tracks">' + fl.map(function (s2) {
          return '<div class="mu-row"><button class="track f" data-act="muFavPlay" data-arg="' + esc(s2.id) + '"><div class="art" style="--h:' + MV.hue(s2.t) + '">' + (s2.c ? '<img loading="lazy" src="' + esc(s2.c) + '" alt="" onerror="this.remove()">' : '') + '</div><div class="t"><b>' + esc(s2.t) + '</b><span>' + (isKept(s2) ? '⬇ ' : '') + esc([s2.a, s2.al].filter(Boolean).join(' · ')) + '</span></div></button><button class="mu-more f" data-act="muMore" data-arg="' + esc(s2.id) + '" aria-label="Más opciones">⋯</button></div>';
        }).join('') + '</div>' : '<p class="muted">Aún no tienes favoritas. Abre una canción con ⋯ › Añadir a favoritas, o toca ♡ en el reproductor.</p>');
    }
    if (sel.album === '\u2B07') {
      return adm + '<div class="btns" style="margin:0 0 12px"><button class="btn ghost sm f" data-act="muAlbum" data-arg="">← Álbumes</button>' + (kl.length ? '<button class="btn sm f" data-act="muKeptPlay">Escuchar todo</button>' : '') + '</div>' +
        '<h2>Descargadas · ' + kl.length + '</h2><p class="muted">Se escuchan sin internet.</p>' + (kl.length ? '<div class="tracks">' + kl.map(function (s2) {
          return '<div class="mu-row"><button class="track f" data-act="muKeptPlay" data-arg="' + esc(s2.id) + '"><div class="art" style="--h:' + MV.hue(s2.t) + '">' + (s2.c ? '<img loading="lazy" src="' + esc(s2.c) + '" alt="" onerror="this.remove()">' : '') + '</div><div class="t"><b>' + esc(s2.t) + '</b><span>⬇ ' + esc([s2.a, s2.al].filter(Boolean).join(' · ')) + '</span></div></button><button class="mu-more f" data-act="muMore" data-arg="' + esc(s2.id) + '" aria-label="Más opciones">⋯</button></div>';
        }).join('') + '</div>' : '<p class="muted">Aún no has descargado canciones. Abre una canción con ⋯ › Descargar, o un álbum › Descargar álbum.</p>');
    }
    // Mixes (semana, diarios, descubrimiento): vista de la lista
    if (sel.mix) {
      var mx = mixBy(sel.mix);
      if (mx) return adm + '<div class="btns" style="margin:0 0 12px"><button class="btn ghost sm f" data-act="muAlbum" data-arg="">← Volver</button><button class="btn sm f" data-act="muMixPlay">▶ Escuchar</button><button class="btn ghost sm f" data-act="muMixSave">Guardar como lista</button></div>' +
        '<div class="mu-mixhead"><div class="mu-mixart" style="--h:' + MV.hue(mx.title) + '">' + mixArt(mx.songs) + '</div><div><small>' + esc(mx.kicker) + '</small><h2>' + esc(mx.title) + '</h2><p class="muted">' + esc(mx.why) + '</p></div></div>' +
        '<div class="tracks">' + mx.songs.map(function (s2) { return row(s2, 'muMixPlay'); }).join('') + '</div>';
    }
    if (sel.artist) return adm + artistView(sel.artist, full);
    var fltOn = MV.flt && MV.flt.active('mus');
    var nav = '<div class="chips mu-nav">' + [['home', 'Inicio'], ['lib', 'Tu biblioteca'], ['albums', 'Álbumes y géneros']].map(function (t) { return '<button class="chip f' + ((sel.page || 'home') === t[0] ? ' on' : '') + '" data-act="muPage" data-arg="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div>';
    if (fltOn) sel.page = 'albums';
    var page = sel.page || 'home';
    if (page === 'lib') return adm + nav + libView(fl, kl, full);
    if (page === 'albums') {
      var gens0 = fltOn ? [] : genres(full);
      return adm + nav +
        (gens0.length ? '<h3 class="mu-sec">Explora por género</h3><div class="mu-gens">' + gens0.slice(0, GENN).map(genTile).join('') + '</div>' + (gens0.length > GENN ? '<button class="btn ghost sm f mu-more-g" data-act="muGenMore">Ver todos los géneros (' + gens0.length + ')</button>' : '') : '') +
        '<h3 class="mu-sec">Álbumes</h3>' + fbar +
        (al.length ? '<div class="mu-grid">' + al.map(albCard).join('') + '</div>' : '<p class="muted">Nada con esos filtros.</p>');
    }
    // ---------- Inicio (como Spotify): accesos, hecho para ti, recientes, artistas, novedades ----------
    var mixes = allMixes(), recA = recentAlbums(full), tops = topArtists(full, 10), disc = discoverArtists(full, 10), likedAl = albums(fl).slice(0, 10), newAl = albums(full).slice(0, 12), pls = (MV.load('playlists', []) || []).filter(function (x) { return x.items && x.items.some(function (t) { return t.mv; }); });
    var qk = [quick('muAlbum', '♥', '♥', 'Me gusta', fl.length ? fl.length + '' : '')].concat(mixes.slice(0, 1).map(function (m) { return quickMix(m); }))
      .concat(recA.slice(0, 4).map(function (x) { return quickAlb(x); })).concat(pls.slice(0, 2).map(function (x) { return '<button class="mu-qk f" data-act="muPl" data-arg="' + esc(x.id) + '"><i>≡</i><b>' + esc(x.name) + '</b></button>'; }));
    if (qk.length < 4) qk.push(quick('muShuffle', '', '🔀', 'Aleatorio', 'Con todo'), quick('muAlbum', '♫', '♫', 'Todas las canciones', ''));
    return adm + nav +
      '<div class="mu-quick">' + qk.slice(0, 8).join('') + '</div>' +
      (mixes.length ? '<h3 class="mu-sec">Hecho para ' + esc(firstName()) + '</h3><div class="mu-hrow">' + mixes.map(mixCard).join('') + '</div>' : '') +
      (recA.length ? '<h3 class="mu-sec">Recientes</h3><div class="mu-hrow">' + recA.slice(0, 12).map(albCard).join('') + '</div>' : '') +
      (tops.length ? '<h3 class="mu-sec">Tus artistas favoritos</h3><div class="mu-hrow">' + tops.map(artCard).join('') + '</div>' : '') +
      (likedAl.length ? '<h3 class="mu-sec">Álbumes con canciones que te gustan</h3><div class="mu-hrow">' + likedAl.map(albCard).join('') + '</div>' : '') +
      (disc.length ? '<h3 class="mu-sec">' + (tops.length ? 'Descubre artistas para ti' : 'Artistas en MiVibra Music Store') + '</h3><div class="mu-hrow">' + disc.map(artCard).join('') + '</div>' : '') +
      '<h3 class="mu-sec">Música nueva</h3><div class="mu-hrow">' + newAl.map(albCard).join('') + '</div>' +
      '<div class="btns" style="margin:4px 0 0"><button class="btn ghost sm f" data-act="muShuffle" data-arg="">🔀 Aleatorio con todo</button><button class="btn ghost sm f" data-act="muAlbum" data-arg="♫">♫ Todas las canciones</button><button class="btn ghost sm f" data-act="muPage" data-arg="albums">Explorar álbumes y géneros</button></div>';
  };
  function artPlay(n, shuf, id) {
    var a = artistsOf(raw())[MV.norm(n)]; if (!a || !MV.audio) return; var p = plays();
    var l = a.songs.slice().sort(function (x, y) { return ((p[y.id] || {}).n || 0) - ((p[x.id] || {}).n || 0) || (y.at || 0) - (x.at || 0); });
    var i = id ? Math.max(0, l.map(function (x) { return x.id; }).indexOf(id)) : shuf ? Math.floor(Math.random() * l.length) : 0;
    if (MV.audio.shuffle) MV.audio.shuffle(!!shuf); MV.audio.play(l.map(track), i); setTimeout(MV.rerender, 50);
  }
  function firstName() { var p = MV.profile && MV.profile(); var n = (p && p.name) || (MV.sync && MV.sync.user && MV.sync.user.displayName) || 'ti'; return String(n).split(' ')[0]; }
  function albCard(x) { return '<button class="mu-card f" data-act="muAlbum" data-arg="' + esc(x.name) + '"><span class="mu-cov" style="--h:' + MV.hue(x.name) + '">' + (x.art ? '<img loading="lazy" src="' + esc(x.art) + '" alt="" onerror="this.remove()">' : '<i>♪</i>') + '</span><b>' + esc(x.name) + '</b><small>' + esc(x.artist) + '</small></button>'; }
  function genTile(g) { return '<button class="mu-gen f" data-act="muGenre" data-arg="' + esc(g.name) + '" style="--h:' + MV.hue(g.name) + '"><b>' + esc(g.name) + '</b>' + (g.art ? '<img loading="lazy" src="' + esc(g.art) + '" alt="" onerror="this.remove()">' : '') + '</button>'; }
  function artCard(a) { wantPics([a]); return '<button class="mu-card mu-art f" data-act="muArtist" data-arg="' + esc(a.name) + '"><span class="mu-cov" style="--h:' + MV.hue(a.name) + '">' + (a.art ? '<img loading="lazy" src="' + esc(a.art) + '" alt="" onerror="this.remove()">' : '<i>' + esc(a.name.charAt(0)) + '</i>') + '</span><b>' + esc(a.name) + '</b><small>Artista</small></button>'; }
  function mixCard(m) { return '<button class="mu-card f" data-act="muMix" data-arg="' + esc(m.key) + '"><span class="mu-cov mu-mixcov" style="--h:' + MV.hue(m.title) + '">' + mixArt(m.songs) + '<em>' + esc(m.title) + '</em></span><b>' + esc(m.title) + '</b><small>' + esc(m.sub) + '</small></button>'; }
  function quickMix(m) { return '<button class="mu-qk f" data-act="muMix" data-arg="' + esc(m.key) + '"><i class="img">' + (m.songs[0] && m.songs[0].c ? '<img src="' + esc(m.songs[0].c) + '" alt="">' : '★') + '</i><b>' + esc(m.title) + '</b></button>'; }
  function quickAlb(x) { return '<button class="mu-qk f" data-act="muAlbum" data-arg="' + esc(x.name) + '"><i class="img">' + (x.art ? '<img src="' + esc(x.art) + '" alt="" onerror="this.remove()">' : '♪') + '</i><b>' + esc(x.name) + '</b></button>'; }
  function artName(x) { return String(x.a || '').split(/\s*(?:,|&| feat\.? | ft\.? | x )\s*/i)[0].trim(); }
  /** Artistas: nombre, canciones y una carátula */
  function artistsOf(list) {
    var by = {}, pics = artPics();
    list.forEach(function (x) { var n = artName(x); if (!n) return; var k = MV.norm(n); var o = by[k] || (by[k] = { name: n, k: k, songs: [], art: '', alb: '' }); o.songs.push(x); if (!o.alb && x.c) o.alb = x.c; });
    Object.keys(by).forEach(function (k) { var o = by[k]; o.art = pics[k] || o.alb; o.photo = !!pics[k]; });
    return by;
  }
  var PICS = null, PICQ = [], PICBUSY = 0, PICT = null;
  function artPics() { if (!PICS) PICS = MV.load('muArtPic', {}) || {}; return PICS; }
  /** Pide la foto de los artistas que se van a mostrar (de a 3, una sola vez cada uno) */
  function wantPics(arr) {
    var p = artPics();
    arr.forEach(function (a) { if (p[a.k] === undefined && PICQ.indexOf(a.k + '\u0001' + a.name) < 0) PICQ.push(a.k + '\u0001' + a.name); });
    pumpPics();
  }
  function pumpPics() {
    while (PICBUSY < 3 && PICQ.length) {
      var it = PICQ.shift().split('\u0001'), k = it[0], n = it[1]; PICBUSY++;
      MV.getSmallJSON('https://api.deezer.com/search/artist?limit=3&q=' + encodeURIComponent(n)).then(function (j) {
        var d = (j && j.data || []).filter(function (x) { return MV.norm(x.name) === MV.norm(n); })[0] || (j && j.data || [])[0];
        artPics()[k] = d && d.picture_xl && !/\/artist\/\/|images\/artist\/\//.test(d.picture_xl) ? d.picture_xl : '';
      }, function () { artPics()[k] = ''; }).then(function () {
        PICBUSY--; clearTimeout(PICT);
        PICT = setTimeout(function () { var p = artPics(), ks = Object.keys(p); if (ks.length > 3000) ks.slice(0, ks.length - 3000).forEach(function (z) { delete p[z]; }); MV.save('muArtPic', p); if (MV.viewName && MV.viewName() === 'music' && MV.rerenderQuiet) MV.rerenderQuiet(); }, 700);
        pumpPics();
      });
    }
  }
  function topArtists(list, n) {
    var t = taste().art, by = artistsOf(list);
    return Object.keys(t).filter(function (k) { return by[k]; }).sort(function (a, b) { return t[b] - t[a]; }).slice(0, n).map(function (k) { return by[k]; });
  }
  /** Artistas que aún no escuchas, de tus géneros (si no hay historial: los que más canciones tienen) */
  function discoverArtists(list, n) {
    var t = taste(), by = artistsOf(list), heard = t.art;
    var g = Object.keys(t.gen);
    return Object.keys(by).filter(function (k) { return !heard[k] && by[k].songs.length >= 2; }).map(function (k) { var o = by[k]; o._s = o.songs.reduce(function (acc, x) { return acc + (t.gen[genKey(x.g)] || 0); }, 0) / o.songs.length + (g.length ? 0 : o.songs.length / 100); return o; })
      .filter(function (o) { return !g.length || o._s > 0; }).sort(function (a, b) { return b._s - a._s || b.songs.length - a.songs.length; }).slice(0, n);
  }
  function recentAlbums(list) {
    var p = plays(), byId = {}; list.forEach(function (x) { byId[x.id] = x; });
    var seen = {}, out = [], all = albums(list), byName = {}; all.forEach(function (a) { byName[a.name] = a; });
    Object.keys(p).sort(function (a, b) { return (p[b].t || 0) - (p[a].t || 0); }).forEach(function (id) { var x = byId[id]; if (!x) return; var k = x.al || 'Sencillos'; if (seen[k] || !byName[k]) return; seen[k] = 1; out.push(byName[k]); });
    return out;
  }
  // ---------- Mixes ----------
  function dayNo() { var d = new Date(); d.setHours(0, 0, 0, 0); return Math.round(d.getTime() / 864e5); }
  var MIXES = null;
  function allMixes() {
    var all = raw(), key = dayNo() + ':' + all.length + ':' + Object.keys(plays()).length + ':' + favs().length;
    if (MIXES && MIXES.key === key) return MIXES.list;
    var out = [], wm = weekMix();
    if (wm.songs.length) out.push({ key: 'week', title: 'Mix de la semana', kicker: 'HECHO PARA TI · SE RENUEVA CADA LUNES', sub: wm.why, why: wm.why, songs: wm.songs });
    var t = taste(), gk = Object.keys(t.gen).sort(function (a, b) { return t.gen[b] - t.gen[a]; });
    if (!gk.length) gk = genres(all).slice(0, 3).map(function (g) { return genKey(g.name); });
    var dn = 0;
    gk.slice(0, 4).forEach(function (g, i) {
      var pool = all.filter(function (x) { return genKey(x.g) === g; }); if (pool.length < 8) return;
      var nm = String(pool[0].g).split(/[,/]/)[0].trim(), R = rnd(dayNo() * 977 + i * 131 + 7);
      var songs = pool.map(function (x) { var pp = plays()[x.id]; return { x: x, k: Math.pow(R(), 1 / (1 + (pp ? Math.min(pp.n, 8) : 0) + (favs().indexOf(x.id) >= 0 ? 4 : 0) + (t.art[MV.norm(artName(x))] || 0) * 0.3)) }; }).sort(function (a, b) { return b.k - a.k; }).slice(0, 30).map(function (o) { return o.x; });
      var arts = []; songs.forEach(function (x) { var a = artName(x); if (a && arts.indexOf(a) < 0) arts.push(a); });
      dn++; out.push({ key: 'day' + i, title: 'Mix diario ' + dn, kicker: 'MIX DIARIO · ' + nm.toUpperCase(), sub: arts.slice(0, 3).join(', ') + (arts.length > 3 ? ' y más' : ''), why: nm + ': ' + arts.slice(0, 4).join(', ') + ' · cambia cada día', songs: songs });
    });
    // Descubrimiento: canciones que nunca has escuchado, de tus géneros pero de otros artistas
    var p = plays(), R2 = rnd(weekNo() * 3301 + 11), topA = topArtists(all, 5).map(function (a) { return a.k; });
    var fresh = all.filter(function (x) { return !p[x.id] && favs().indexOf(x.id) < 0 && topA.indexOf(MV.norm(artName(x))) < 0; })
      .map(function (x) { return { x: x, k: Math.pow(R2(), 1 / (0.2 + (t.gen[genKey(x.g)] || 0))) }; }).sort(function (a, b) { return b.k - a.k; });
    var per = {}, dsongs = []; fresh.forEach(function (o) { var a = MV.norm(artName(o.x)); if (dsongs.length >= 30 || (per[a] || 0) >= 2) return; per[a] = (per[a] || 0) + 1; dsongs.push(o.x); });
    if (dsongs.length >= 8) out.push({ key: 'disc', title: 'Descubrimiento semanal', kicker: 'MÚSICA NUEVA PARA TI', sub: 'Canciones que aún no has escuchado', why: 'Canciones y artistas que aún no escuchas, según tus gustos · se renueva cada lunes', songs: dsongs });
    MIXES = { key: key, list: out };
    return out;
  }
  function mixBy(k) { return allMixes().filter(function (m) { return m.key === k; })[0] || null; }
  // ---------- Artista ----------
  function artistView(name, full) {
    var by = artistsOf(full), a = by[MV.norm(name)]; if (!a) return '<button class="btn ghost sm f" data-act="muArtist" data-arg="">← Volver</button><p class="muted">No encontré a ' + esc(name) + '.</p>';
    wantPics([a]);
    var p = plays(), pop = a.songs.slice().sort(function (x, y) { return ((p[y.id] || {}).n || 0) - ((p[x.id] || {}).n || 0) || (y.at || 0) - (x.at || 0); });
    var als = albums(a.songs), g = genKey((a.songs[0] || {}).g);
    var sim = Object.keys(by).filter(function (k) { return k !== a.k && by[k].songs.some(function (x) { return genKey(x.g) === g; }); }).map(function (k) { return by[k]; }).sort(function (x, y) { return y.songs.length - x.songs.length; }).slice(0, 10);
    return '<button class="btn ghost sm f" data-act="muArtist" data-arg="">← Volver</button>' +
      '<div class="mu-arthead"><span class="mu-cov" style="--h:' + MV.hue(a.name) + '">' + (a.art ? '<img src="' + esc(a.art) + '" alt="">' : '<i>' + esc(a.name.charAt(0)) + '</i>') + '</span><div><small>ARTISTA</small><h2>' + esc(a.name) + '</h2><p class="muted">' + a.songs.length + (a.songs.length === 1 ? ' canción' : ' canciones') + ' · ' + als.length + (als.length === 1 ? ' álbum' : ' álbumes') + '</p>' +
      '<div class="btns"><button class="btn sm f" data-act="muArtPlay" data-arg="' + esc(a.name) + '">▶ Reproducir</button><button class="btn ghost sm f" data-act="muArtShuffle" data-arg="' + esc(a.name) + '">🔀 Aleatorio</button><button class="btn ghost sm f" data-act="muArtRadio" data-arg="' + esc(a.name) + '">📻 Radio del artista</button></div></div></div>' +
      '<h3 class="mu-sec">Populares</h3><div class="tracks">' + pop.slice(0, 10).map(function (s2) { return row(s2, 'muArtSong'); }).join('') + '</div>' +
      (als.length ? '<h3 class="mu-sec">Álbumes</h3><div class="mu-hrow">' + als.map(albCard).join('') + '</div>' : '') +
      (sim.length ? '<h3 class="mu-sec">Similares a ' + esc(a.name) + '</h3><div class="mu-hrow">' + sim.map(artCard).join('') + '</div>' : '');
  }
  // ---------- Tu biblioteca ----------
  function libView(fl, kl, full) {
    if (MV.playlistOpen && MV.playlistOpen() && MV.playlistsView) return MV.playlistsView();
    var pls = MV.load('playlists', []) || [], tops = topArtists(full, 30);
    return '<div class="mu-lib">' +
      '<button class="mu-lrow f" data-act="muAlbum" data-arg="♥"><span class="mu-lic" style="background:linear-gradient(135deg,#4b2bd6,#9ad2d2)">♥</span><div><b>Me gusta</b><small>Lista · ' + fl.length + ' canciones</small></div></button>' +
      '<button class="mu-lrow f" data-act="muAlbum" data-arg="⬇"><span class="mu-lic" style="background:linear-gradient(135deg,#1ED760,#0a6b33)">⬇</span><div><b>Descargadas</b><small>Sin conexión · ' + kl.length + ' canciones</small></div></button>' +
      '<button class="mu-lrow f" data-act="muPlNew"><span class="mu-lic" style="background:var(--glass)">＋</span><div><b>Crear lista de reproducción</b><small>Agrega canciones con ⋯ › Añadir a una lista</small></div></button>' +
      pls.map(function (x) { var art = (x.items.filter(function (t) { return t.art; })[0] || {}).art; return '<button class="mu-lrow f" data-act="muPl" data-arg="' + esc(x.id) + '"><span class="mu-lic" style="--h:' + MV.hue(x.name) + ';background:linear-gradient(135deg,var(--h),rgba(0,0,0,.5))">' + (art ? '<img src="' + esc(art) + '" alt="">' : '≡') + '</span><div><b>' + esc(x.name) + '</b><small>Lista · ' + x.items.length + ' canciones</small></div></button>'; }).join('') +
      tops.map(function (a) { return '<button class="mu-lrow f" data-act="muArtist" data-arg="' + esc(a.name) + '"><span class="mu-lic round" style="--h:' + MV.hue(a.name) + ';background:linear-gradient(135deg,var(--h),rgba(0,0,0,.5))">' + (a.art ? '<img src="' + esc(a.art) + '" alt="">' : esc(a.name.charAt(0))) + '</span><div><b>' + esc(a.name) + '</b><small>Artista</small></div></button>'; }).join('') +
      '</div>';
  }
  var GENN = 8;
  function quick(act, arg, ic, t, n) { return '<button class="mu-qk f" data-act="' + act + '" data-arg="' + esc(arg) + '"><i>' + ic + '</i><b>' + esc(t) + '</b>' + (n ? '<small>' + esc(n) + '</small>' : '') + '</button>'; }
  function row(s2, act) {
    return '<div class="mu-row"><button class="track f" data-act="' + act + '" data-arg="' + esc(s2.id) + '"><div class="art" style="--h:' + MV.hue(s2.t) + '">' + (s2.c ? '<img loading="lazy" src="' + esc(s2.c) + '" alt="" onerror="this.remove()">' : '') + '</div><div class="t"><b>' + esc(s2.t) + '</b><span>' + (isFav(s2) ? '♥ ' : '') + (isKept(s2) ? '⬇ ' : '') + esc([s2.a, s2.al].filter(Boolean).join(' · ')) + '</span></div></button><button class="mu-more f" data-act="muMore" data-arg="' + esc(s2.id) + '" aria-label="Más opciones">⋯</button></div>';
  }
  function mixArt(songs) {
    var arts = []; songs.forEach(function (x) { if (x.c && arts.indexOf(x.c) < 0 && arts.length < 4) arts.push(x.c); });
    while (arts.length && arts.length < 4) arts.push(arts[arts.length - 1]);
    return arts.length ? arts.map(function (u) { return '<img loading="lazy" src="' + esc(u) + '" alt="" onerror="this.style.visibility=\'hidden\'">'; }).join('') : '<i>♪</i>';
  }

  // ---------- Géneros ----------
  function genKey(g) { return MV.norm(String(g || '').split(/[,/]/)[0]).trim(); }
  function genres(list) {
    var by = {};
    list.forEach(function (x) { var k = genKey(x.g); if (!k) return; var o = by[k] || (by[k] = { name: String(x.g).split(/[,/]/)[0].trim(), n: 0, art: '' }); o.n++; if (!o.art && x.c) o.art = x.c; });
    var pref = taste().gen;
    return Object.keys(by).map(function (k) { return by[k]; }).filter(function (g) { return g.n >= 3; })
      .sort(function (a, b) { return (pref[genKey(b.name)] || 0) - (pref[genKey(a.name)] || 0) || b.n - a.n; });
  }

  // ---------- Lo que escucha cada usuario (para su Mix de la semana) ----------
  function plays() { return MV.load('muPlays', {}) || {}; }
  function notePlay(s) {
    var p = plays(), o = p[s.id] || { n: 0 }; o.n++; o.t = Date.now(); p[s.id] = o;
    var ks = Object.keys(p); if (ks.length > 3000) { ks.sort(function (a, b) { return (p[a].t || 0) - (p[b].t || 0); }).slice(0, ks.length - 3000).forEach(function (k) { delete p[k]; }); }
    MV.save('muPlays', p); MIXC = null;
  }
  /** Gustos: géneros y artistas que más escuchas (las favoritas pesan más; lo reciente pesa más que lo viejo) */
  function taste() {
    var p = plays(), gen = {}, art = {}, now = Date.now(), byId = {};
    raw().forEach(function (x) { byId[x.id] = x; });
    function add(x, w) { var g = genKey(x.g), a = MV.norm(String(x.a || '').split(/\s*(?:,|&| feat\.? | ft\.? | x )\s*/i)[0]); if (g) gen[g] = (gen[g] || 0) + w; if (a) art[a] = (art[a] || 0) + w; }
    Object.keys(p).forEach(function (id) { var x = byId[id]; if (!x) return; var age = (now - (p[id].t || 0)) / 864e5; add(x, Math.min(p[id].n, 10) * (age < 30 ? 1 : age < 90 ? 0.5 : 0.2)); });
    favs().forEach(function (id) { var x = byId[id]; if (x) add(x, 4); });
    return { gen: gen, art: art };
  }
  function monday() { var d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; }
  function weekNo() { return Math.round(monday().getTime() / 6048e5); }
  function rnd(seed) { var x = seed % 2147483647; if (x <= 0) x += 2147483646; return function () { x = x * 16807 % 2147483647; return (x - 1) / 2147483646; }; }
  var MIXC = null;
  /** Mix de la semana (30 canciones), distinto para cada usuario y fijo toda la semana:
   *  ~60 % canciones que aún no has escuchado de tus géneros y artistas, ~40 % de las que más te gustan. Sin historial: lo nuevo de varios géneros. */
  function weekMix() {
    var all = raw(), wk = weekNo();
    if (MIXC && MIXC.wk === wk && MIXC.n === all.length) return MIXC;
    var uid = (MV.sync && MV.sync.user && MV.sync.user.uid) || MV.load('devId', '') || 'x';
    var seed = wk * 131; for (var i = 0; i < uid.length; i++) seed = (seed * 31 + uid.charCodeAt(i)) % 2147483647;
    var R = rnd(seed), t = taste(), p = plays(), fv = favs();
    var hasTaste = Object.keys(t.gen).length + Object.keys(t.art).length > 0;
    var seen = {}, out = [];
    function pickFrom(pool, n) {
      // aleatorio pesado por puntaje, sin repetir la misma canción ni más de 3 del mismo artista
      var perArt = {};
      out.forEach(function (x) { var a = MV.norm(x.a || ''); perArt[a] = (perArt[a] || 0) + 1; });
      var arr = pool.map(function (x) { return { x: x, k: Math.pow(R(), 1 / Math.max(0.05, x._w)) }; }).sort(function (a, b) { return b.k - a.k; });
      for (var j = 0; j < arr.length && n > 0; j++) {
        var x = arr[j].x, sk = songKey(x.t, x.a), a = MV.norm(x.a || '');
        if (seen[sk] || (perArt[a] || 0) >= 3) continue;
        seen[sk] = 1; perArt[a] = (perArt[a] || 0) + 1; out.push(x); n--;
      }
    }
    function score(x) { var g = genKey(x.g), a = MV.norm(String(x.a || '').split(/\s*(?:,|&| feat\.? | ft\.? | x )\s*/i)[0]); return (t.gen[g] || 0) + 2 * (t.art[a] || 0); }
    var why;
    if (hasTaste) {
      var fresh = all.filter(function (x) { return !p[x.id] && fv.indexOf(x.id) < 0; }).map(function (x) { x._w = score(x) + 0.05; return x; }).filter(function (x) { return x._w > 0.05; });
      var loved = all.filter(function (x) { return p[x.id] || fv.indexOf(x.id) >= 0; }).map(function (x) { x._w = (p[x.id] ? Math.min(p[x.id].n, 10) : 0) + (fv.indexOf(x.id) >= 0 ? 5 : 0) + 0.1; return x; });
      pickFrom(fresh, 18); pickFrom(loved, 30 - out.length);
      if (out.length < 30) pickFrom(all.map(function (x) { x._w = score(x) + 0.2; return x; }), 30 - out.length);
      var topG = Object.keys(t.gen).sort(function (a, b) { return t.gen[b] - t.gen[a]; }).slice(0, 2);
      var names = topG.map(function (k) { var x = all.filter(function (y) { return genKey(y.g) === k; })[0]; return x ? String(x.g).split(/[,/]/)[0].trim() : ''; }).filter(Boolean);
      why = names.length ? 'Según lo que escuchas: ' + names.join(' y ') : 'Según lo que escuchas';
    } else {
      pickFrom(all.map(function (x) { x._w = 1 + Math.max(0, 1 - (Date.now() - (x.at || 0)) / (30 * 864e5)); return x; }), 30);
      why = 'Escucha y marca favoritas: tu mix se ajusta a tus gustos';
    }
    // orden: mezclado pero sin dos del mismo artista seguidas
    out.sort(function () { return R() - 0.5; });
    for (var k = 1; k < out.length; k++) if (MV.norm(out[k].a || '') === MV.norm(out[k - 1].a || '')) { var sw = (k + 2) % out.length; var tmp = out[k]; out[k] = out[sw]; out[sw] = tmp; }
    var d = monday();
    MIXC = { wk: wk, n: all.length, songs: out, why: why, title: 'Semana del ' + d.getDate() + ' de ' + ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][d.getMonth()] };
    return MIXC;
  }


  // ---------- Información de cada canción (iTunes): carátula, álbum y género ----------
  function lookup(artist, title) {
    var q = (artist ? artist + ' ' : '') + title;
    var url = 'https://itunes.apple.com/search?media=music&entity=song&limit=3&country=co&term=' + encodeURIComponent(q);
    var get = MV.getSmallJSON && A ? MV.getSmallJSON(url) : fetch(url).then(function (r) { return r.json(); });
    return get.then(function (j) {
      var r = (j.results || [])[0]; if (!r) return {};
      return { c: String(r.artworkUrl100 || '').replace('100x100bb', '600x600bb'), al: r.collectionName || '', a: r.artistName || '', g: r.primaryGenreName || '', t: r.trackName || '' };
    }).catch(function () { return {}; });
  }
  function parseName(file) {
    var b = String(file || '').replace(AUDIO, '').replace(/[_]+/g, ' ').replace(/^\s*\d{1,4}\s*[-.)]\s*/, '').replace(/^\s*\d{1,4}\s+(?=\D)/, '').trim();
    var m = b.split(/\s+[-–—]\s+/);
    if (m.length > 1 && NUMA.test(m[0])) m.shift();
    return m.length > 1 ? { a: m[0].trim(), t: m.slice(1).join(' - ').trim() } : { a: '', t: m.join(' - ') };
  }
  function publish(list, msg) {
    if (!MV.acct || !MV.acct.push) return MV.toast('Inicia sesión con la cuenta de superadministrador');
    MV.acct.push({ musicaExtra: list }).then(function () { if (MV.acct.pushError) return; if (MV.acct.config) MV.acct.config.musicaExtra = list; MV.save('musicaExtra', list); MV.toast(msg, 4000); MV.rerender(); });
  }
  var busy = false, bgMode = false, FIXM = false, ALLN = 200;
  function folderForm() {
    MV.modal('<h2>Publicar carpeta de música</h2><p class="muted">Pega el enlace de una carpeta compartida como pública (Google Drive, MEGA, MediaFire, Dropbox o un ítem o colección de Internet Archive). MiVibra trae las canciones (MP3, M4A, FLAC, OGG, WAV), también de las subcarpetas, y busca sola la carátula y el álbum. Si los archivos se llaman «Artista - Canción», mejor.</p>' +
      '<label class="muted lab">Enlaces de las carpetas (uno por línea, se publican uno tras otro)</label><textarea class="in f" id="muf-url" rows="3" style="height:auto;min-height:84px;resize:vertical" placeholder="Drive, MEGA, MediaFire o archive.org/details/…  (varios: uno por línea)"></textarea>' +
      '<label class="muted lab">Artista (si todas son del mismo, opcional)</label><input class="in f" id="muf-art">' +
      '<label class="muted lab">Álbum (opcional: si no, el nombre de la subcarpeta o el que se encuentre)</label><input class="in f" id="muf-al">' +
      '<p id="muf-msg" class="muted" style="min-height:22px;margin:12px 0 0"></p>' +
      '<div class="btns"><button class="btn f" data-act="muFolderGo" id="muf-go">Buscar canciones y publicar</button><button class="btn ghost f" data-act="muBg" id="muf-bg" hidden>Seguir en segundo plano</button><button class="btn ghost f" data-act="closeModal">Cerrar</button></div>');
  }
  /** Varios enlaces (uno por línea): se publican uno tras otro en segundo plano */
  var MUR = false;
  function folderGo(rs) {
    if (busy) return;
    MUR = !!rs;
    var el = document.getElementById('muf-url'), urls = rs ? rs.urls.slice() : (el ? el.value : '').split(/[\s,]+/).filter(function (u) { return /^https?:\/\//.test(u); });
    var v = function (id) { var e = document.getElementById(id); return e ? e.value.trim() : ''; }, opt = rs ? rs.opt || {} : { art: v('muf-art'), al: v('muf-al') };
    // Lo que falta queda guardado: si actualizas la app o se cierra, se retoma solo al abrirla
    var saveQ = function (k) { var rest = urls.slice(k); MV.save('pubQ_musica', rest.length ? { urls: rest, opt: opt } : null); };
    saveQ(0);
    if (urls.length <= 1 && !rs) return folderGo1(urls[0] || '', opt, '', true).then(function () { saveQ(1); });
    var k = 0, res = [];
    var t0 = Date.now();
    (function next() { var u = MV.bgStopAt && MV.bgStopAt['Música'] > t0 ? null : urls[k++]; if (!u) { saveQ(urls.length); MV.toast('Música: ' + res.join(' · '), 8000); return; } folderGo1(u, opt, 'Enlace ' + k + ' de ' + urls.length + ' · ', k === urls.length).then(function (r) { res.push('enlace ' + k + ': ' + r); saveQ(k); next(); }); })();
  }
  function resumeQ() {
    var q = MV.load('pubQ_musica', null);
    var tries = 0;
    (function wait() {
      if (++tries > 60) return;
      if (!(isAdmin() && MV.acct && MV.acct.partReady && MV.acct.partReady('musica'))) return setTimeout(wait, 2000);
      MV.pubFlush('musica', raw, uOf, pushQuiet).then(function (n) {
        if (n) MV.toast('Música: se guardaron ' + n + ' canciones que quedaron pendientes', 5000);
        if (!q || !q.urls || !q.urls.length) return;
        MV.toast('Retomando la publicación de Música (' + q.urls.length + (q.urls.length === 1 ? ' enlace' : ' enlaces') + ')', 5000);
        bgMode = true; folderGo(q);
      });
    })();
  }
  setTimeout(resumeQ, 6000);
  function folderGo1(url, opt, pre, last) {
    var art0 = opt.art, al0 = opt.al, task = null;
    var msg = function (t) { var e = document.getElementById('muf-msg'); if (e && !bgMode) e.textContent = pre + t; if (task) task.set(pre + t); };
    if (!/^https?:\/\//.test(url)) { msg('Pega el enlace de la carpeta (empieza por https://). Puedes poner varios, uno por línea.'); return Promise.resolve('sin enlace'); }
    if (!MV.cloudFiles) { msg('Actualiza la app para usar esta opción.'); return Promise.resolve('actualiza la app'); }
    var base = raw(), saveP = Promise.resolve();
    function mergeNew(items) { var cur = raw(), have = {}; cur.forEach(function (x) { have[uOf(x)] = 1; }); return items.filter(function (x) { return !have[uOf(x)]; }).concat(cur); }
    busy = true; bgMode = MUR; var go = document.getElementById('muf-go'); if (go) go.disabled = true;
    task = MV.bg ? MV.bg.start('Música') : null; var bgb = document.getElementById('muf-bg'); if (bgb) bgb.hidden = false;
    msg('Leyendo la carpeta…');
    return MV.cloudFiles(url, AUDIO_PACK).then(function (files) {
      files = (files || []).filter(function (f) { return f.url; });
      // Los álbumes en .zip/.rar/.7z se abren para ver qué canciones traen; cada canción se publica por separado
      var packs = files.filter(function (f) { return f.pack || PACKS.test(f.file || f.title || ''); }), loose = files.filter(function (f) { return packs.indexOf(f) < 0; }), pi = 0;
      if (packs.length && !(A && A.audioPack)) throw new Error('La carpeta trae la música en comprimidos (.zip): publícala desde la app instalada en tu celular');
      function nextPack() {
        if (task && task.stopped && task.stopped()) return Promise.resolve(loose);
        if (task && task._paused && task._paused()) return task.gate().then(nextPack);
        var pk = packs[pi++]; if (!pk) return Promise.resolve(loose);
        var nm = pk.file || pk.title || 'álbum';
        msg('Abriendo ' + nm + ' (' + pi + ' de ' + packs.length + ')…');
        return MV.packEntries('mus', pk.url, function () { return MV.call('audioPack', [JSON.stringify({ url: pk.url })], function (p) { if (p >= 0) msg('Abriendo ' + nm + ': ' + p + '%'); }); }).then(function (d) {
          var alb = String(nm).replace(PACKS, '').replace(/[_]+/g, ' ').trim();
          (d.entries || []).forEach(function (e) { var fn = String(e.name).split('/').pop(); loose.push({ url: pk.url, entry: e.name, file: fn, title: fn, path: (pk.path ? pk.path + ' / ' : '') + alb, packAlbum: alb }); });
        }).catch(function (e) {
          if (MV.isQuota && MV.isQuota(e)) { pi--; return MV.quotaWait(task); }
          msg('No pude abrir ' + nm + ': ' + (e.message || '')); return MV.sleep(1500);
        }).then(nextPack);
      }
      return nextPack();
    }).then(function (files) {
      if (!files.length) {
        var seen = MV.cloudSeen ? MV.cloudSeen() : [];
        if (seen.private) throw new Error('Google Drive pide iniciar sesión: comparte la carpeta como «Cualquier persona con el enlace».');
        throw new Error(seen.length ? 'La carpeta no tiene canciones (MP3, M4A, FLAC, OGG o WAV). Por ejemplo: ' + seen.slice(0, 4).join(', ') : 'No pude leer nada en esa carpeta. Revisa el enlace y que esté compartida como pública.');
      }
      var have = {}; raw().forEach(function (s) { have[uOf(s)] = 1; });
      files = files.filter(function (f) { return !have[uOf({ u: f.url, z: f.entry })]; });
      if (!files.length) throw new Error('Todas las canciones de esa carpeta ya están publicadas');
      var out = [], i = 0, done = 0, stamp = Date.now(), dup = 0, SEENK = {};
      base.forEach(function (x) { SEENK[songKey(x.t, x.a)] = 1; });
      function one() { return (task && task.gate ? task.gate() : Promise.resolve()).then(function () { if (task && task.stopped && task.stopped()) return; return one0(); }); }
      function one0() {
        var f = files[i++]; if (!f) return Promise.resolve();
        var file = f.file || f.title || '', n = parseName(file), sub = String(f.path || '').split(' / ').pop();
        if (f.tagT) n.t = f.tagT;   // Internet Archive trae el nombre de cada canción
        var artist = art0 || f.tagA || n.a; if (!al0 && f.ia) sub = (sub && sub !== '/' ? sub : '') || f.iaTitle || f.tagAl || sub;   // una playlist de Internet Archive queda como un solo álbum
        return lookup(artist, n.t).then(function (m) {
          // Cada canción queda suelta con su álbum real (el de iTunes o el que trae el archivo); el nombre de la carpeta o playlist solo si tú lo escribiste
          var sk = songKey(n.t, artist || m.a);
          if (SEENK[sk]) { dup++; } else {
            SEENK[sk] = 1;
            out.push({ id: 'm-' + (stamp + out.length).toString(36), t: n.t, a: artist || m.a || '', al: al0 || m.al || f.tagAl || f.packAlbum || '', c: m.c || f.iaCover || '', g: m.g || '', u: f.url, z: f.entry || undefined, f: file, at: Date.now() });
          }
          done++; msg('Buscando carátulas: ' + done + ' de ' + files.length + '…');
          // cada canción queda anotada en el equipo; cada 20 se sube a la nube (unida con lo último de la nube)
          MV.pubJournal('musica', out);
          if (out.length % 20 === 0) { var snap = out.slice(); saveP = saveP.then(function () { return pushQuiet(mergeNew(snap)); }); }
        }).then(function () { return MV.sleep(250); }).then(one);
      }
      return Promise.all([one(), one(), one()]).then(function () { return out; });
    }).then(function (out) {
      return saveP.then(function () {
        var list = mergeNew(out), m = out.length + (out.length === 1 ? ' canción publicada' : ' canciones publicadas') + (dup ? ' · ' + dup + ' repetidas no se agregaron' : '');
        MV.pubJournal('musica', null);
        busy = false; if (go) go.disabled = false; if (!bgMode && last) MV.closeModal(true); if (task) task.done();
        if (!pre) publish(list, m + ' en MiVibra Music Store'); else return pushQuiet(list).then(function () { return m; });
        return m;
      });
    }).catch(function (e) { busy = false; if (go) go.disabled = false; var m = e.message || 'No se pudo leer la carpeta'; if (task) task.done(bgMode ? 'Música: ' + m : ''); msg(m); return m; });
  }
  function pushQuiet(list) {
    if (!MV.acct || !MV.acct.push) return Promise.resolve();
    return MV.acct.push({ musicaExtra: list }).then(function () { if (MV.acct.pushError) return; if (MV.acct.config) MV.acct.config.musicaExtra = list; MV.save('musicaExtra', list); });
  }
  function oneForm() {
    MV.modal('<h2>Publicar una canción</h2>' +
      '<label class="muted lab">Enlace del archivo (Drive, MEGA, MediaFire, Dropbox, Internet Archive o directo)</label><input class="in f" id="mu1-u">' +
      '<label class="muted lab">Título</label><input class="in f" id="mu1-t">' +
      '<label class="muted lab">Artista</label><input class="in f" id="mu1-a">' +
      '<label class="muted lab">Álbum (opcional)</label><input class="in f" id="mu1-al">' +
      '<label class="muted lab">Carátula (enlace a una imagen, opcional: si no, se busca)</label><input class="in f" id="mu1-c">' +
      '<p id="mu1-msg" class="muted" style="min-height:22px"></p><div class="btns"><button class="btn f" data-act="muOneGo">Publicar</button><button class="btn ghost f" data-act="closeModal">Cancelar</button></div>');
  }
  Object.assign(MV.ACT, {
    muAlbum: function (n) { sel.album = n || ''; sel.mix = ''; if (n) sel.artist = ''; ALLN = 200; MV.rerender(); },
    muRelink: function () { MV.relink({ raw: raw, urlOf: function (x) { return x.u; }, entryOf: function (x) { return x.z; }, setUrl: function (x, u) { return Object.assign({}, x, { u: u }); }, push: pushQuiet, list: function (u) { return MV.cloudFiles(u, AUDIO_PACK); } }); },
    muPage: function (pg) { sel.page = pg; sel.album = ''; sel.mix = ''; sel.artist = ''; if (pg !== 'albums' && MV.flt && MV.flt.active('mus')) { var st = MV.load('flt', {}) || {}; if (st.mus) { var so = st.mus._sort; st.mus = { _sort: so }; MV.save('flt', st); } } MV.rerender(); },
    muMix: function (k) { sel.mix = k; sel.album = ''; MV.rerender(); window.scrollTo && window.scrollTo(0, 0); },
    muArtist: function (n) { sel.artist = n || ''; sel.album = ''; sel.mix = ''; MV.rerender(); window.scrollTo && window.scrollTo(0, 0); },
    muArtPlay: function (n) { artPlay(n, false); },
    muArtShuffle: function (n) { artPlay(n, true); },
    muArtSong: function (id) { var s0 = songBy(id); if (!s0) return; artPlay(artName(s0), false, id); },
    muArtRadio: function (n) {
      var by = artistsOf(raw()), a = by[MV.norm(n)]; if (!a) return; var g = genKey((a.songs[0] || {}).g);
      var pool = a.songs.slice(0, 15).concat(raw().filter(function (x) { return genKey(x.g) === g && MV.norm(artName(x)) !== a.k; }).sort(function () { return Math.random() - 0.5; }).slice(0, 35));
      pool.sort(function () { return Math.random() - 0.5; }); if (MV.audio.shuffle) MV.audio.shuffle(false); MV.audio.play(pool.map(track), 0); MV.toast('Radio de ' + a.name, 2500); setTimeout(MV.rerender, 50);
    },
    muPl: function (id) { sel.page = 'lib'; sel.album = ''; sel.mix = ''; sel.artist = ''; if (MV.ACT.plOpen) MV.ACT.plOpen(id); else MV.rerender(); },
    muPlNew: function () { if (MV.ACT.plCreate) MV.ACT.plCreate(); },
    muMixPlay: function (id) { var l = (mixBy(sel.mix || 'week') || { songs: [] }).songs, i = Math.max(0, l.map(function (x) { return x.id; }).indexOf(id)); if (!l.length) return; MV.audio.shuffle(false); MV.audio.play(l.map(track), id ? i : 0); setTimeout(MV.rerender, 50); },
    muMixSave: function () {
      var mx = mixBy(sel.mix || 'week'), l = mx ? mx.songs : []; if (!l.length) return;
      var ls = MV.load('playlists', []) || [], nm = mx.title + ' · ' + new Date().toLocaleDateString('es', { day: 'numeric', month: 'short' });
      ls.unshift({ id: 'pl' + Date.now().toString(36), name: nm, items: l.map(function (x) { return { kind: 'music', title: x.t, sub: [x.a, x.al].filter(Boolean).join(' · '), art: x.c || '', url: uOf(x), mv: x.id }; }) });
      MV.save('playlists', ls); if (MV.plReload) MV.plReload(); MV.toast('Lista «' + nm + '» creada · está en Música › Mis listas', 4000);
    },
    muGenre: function (g) { if (MV.flt) { MV.flt.set('mus', 'gen', g); } sel.album = ''; MV.rerender(); setTimeout(function () { var e = document.querySelector('.mu-sec:last-of-type'); if (e && e.scrollIntoView) e.scrollIntoView({ block: 'start' }); }, 80); },
    muGenMore: function () { GENN = 500; MV.rerender(); },
    muAdmin: function () {
      MV.modal('<h2>Administrar MiVibra Music Store</h2><p class="muted">Solo tú ves estas opciones.</p>' +
        '<button class="line f" data-act="muFolder"><div class="t"><b>Publicar carpeta de música</b><span>Google Drive, MEGA (también .zip), MediaFire, Dropbox o Internet Archive</span></div></button>' +
        '<button class="line f" data-act="muOne"><div class="t"><b>Publicar una canción</b><span>Un enlace a un archivo de audio</span></div></button>' +
        '<button class="line f" data-act="muFixCovers"><div class="t"><b>Completar carátulas y corregir nombres</b><span>Nombre real de la canción y del artista, álbum, carátula y género</span></div></button>' +
        '<button class="line f" data-act="muRelink"><div class="t"><b>Cambiar enlace de una carpeta</b><span>Por ejemplo, pasar las canciones a tu MEGA Pro sin perder nada</span></div></button>' +
        '<button class="line f" data-act="muTidy"><div class="t"><b>Separar playlists y quitar repetidas</b><span>Deja cada canción con su álbum real</span></div></button>' +
        '<div class="btns"><button class="btn ghost f" data-act="closeModal">Cerrar</button></div>');
    },
    muAllMore: function () { ALLN += 300; MV.rerender(); },
    muAllPlay: function (id) { var l = raw().slice().sort(function (a, b) { return (b.at || 0) - (a.at || 0); }), i = Math.max(0, l.map(function (x) { return x.id; }).indexOf(id)); if (!l.length) return; MV.audio.shuffle(false); MV.audio.play(l.map(track), id ? i : 0); setTimeout(MV.rerender, 50); },
    // Superadministrador: las playlists publicadas como «álbum» pasan a canciones sueltas con su álbum real, y se quitan las repetidas
    muTidy: function () {
      if (FIXM) return MV.toast('Ya hay una tarea de Música en curso');
      var list = raw(), seen = {}, keep = [], dups = 0;
      list.forEach(function (x) { var k = songKey(x.t, x.a); if (seen[k] != null) { dups++; var o = keep[seen[k]]; if (!o.c && x.c) o.c = x.c; return; } seen[k] = keep.length; keep.push(Object.assign({}, x)); });
      // Un «álbum» con canciones de varios artistas distintos es una playlist: a cada canción se le busca su álbum real
      var byAl = {}; keep.forEach(function (x) { if (x.al) (byAl[x.al] = byAl[x.al] || {})[MV.norm(x.a || '')] = 1; });
      var todo = keep.filter(function (x) { return x.al && (Object.keys(byAl[x.al]).length > 2 || /\b(list|playlist|mix|lista|top|éxitos|exitos|hits|v\d|vol)\b/i.test(x.al)); });
      FIXM = true; var task = MV.bg ? MV.bg.start('Música: ordenar canciones') : null, i = 0;
      (function next() { (task && task.gate ? task.gate() : Promise.resolve()).then(function () {
        if (task && task.stopped && task.stopped()) i = 1e9;
        var x = todo[i++];
        if (!x) { FIXM = false; if (task) task.done(); publish(keep, todo.length + ' canciones separadas de sus playlists · ' + dups + ' repetidas quitadas'); return; }
        if (task) task.set(i + ' de ' + todo.length + ' · ' + x.t);
        lookup(x.a, x.t).catch(function () { return {}; }).then(function (m) { x.al = m.al || ''; if (!x.c && m.c) x.c = m.c; MV.sleep(250).then(next); });
      }); })();
    },
    // Superadministrador: carátula real (iTunes) para las canciones sin portada o con la imagen de Internet Archive
    muFixCovers: function () {
      if (FIXM) return MV.toast('Ya estoy completando carátulas');
      var IA = /archive\.org\/services\/img/, todo = raw().filter(function (x) { return !x.c || IA.test(x.c) || !x.a || !x.al || !x.g || !x.fx; });
      if (!todo.length) return MV.toast('Todas las canciones ya tienen carátula y datos', 3500);
      MV.closeModal(true);
      FIXM = true; var task = MV.bg ? MV.bg.start('Música: carátulas') : null, i = 0, got = 0, upd = {};
      (function next() { (task && task.gate ? task.gate() : Promise.resolve()).then(function () {
        if (task && task.stopped && task.stopped()) i = 1e9;
        var x = todo[i++];
        if (!x) { FIXM = false; var list = raw().map(function (y) { return upd[y.id] || y; }); if (task) task.done(got + ' de ' + todo.length + ' carátulas encontradas'); if (got) publish(list, got + ' carátulas nuevas en Música'); return; }
        if (task) task.set(i + ' de ' + todo.length + ' · encontradas ' + got);
        lookup(x.a, x.t).catch(function () { return {}; }).then(function (m) {
          var o = Object.assign({}, x, { fx: 1 }); if (IA.test(o.c || '')) o.c = '';
          // nombre real de la canción y del artista (si la búsqueda coincide), álbum, carátula y género
          if (m.t && m.a && (!o.a || MV.norm(m.a).indexOf(MV.norm(o.a).split(' ')[0]) >= 0 || MV.norm(o.a).indexOf(MV.norm(m.a).split(' ')[0]) >= 0)) { o.t = m.t; o.a = m.a; }
          else if (m.a && !o.a) o.a = m.a;
          if (m.c && (!o.c || o.c !== m.c)) { if (!x.c || IA.test(x.c)) got++; o.c = o.c && !IA.test(x.c || '') ? o.c : m.c; }
          if (!o.g && m.g) o.g = m.g; if ((!o.al || /^(sencillos|playlist|lista)/i.test(o.al)) && m.al) o.al = m.al;
          upd[x.id] = o;
          MV.sleep(300).then(next);
        });
      }); })();
    },
    muMore: function (id) {
      var s2 = songBy(id); if (!s2) return; var k = isKept(s2);
      MV.modal('<h2>' + esc(s2.t) + '</h2><p class="muted" style="margin-top:-4px">' + esc([s2.a, s2.al].filter(Boolean).join(' · ')) + '</p>' +
        [isFav(s2) ? ['muFav', '♡  Quitar de favoritas'] : ['muFav', '♥  Añadir a favoritas'], ['muNow', '▶  Reproducir ahora'], ['muNext', '⤵  Reproducir a continuación'], ['muQ', '＋  Añadir a la cola'], ['muPl', '☰  Añadir a una lista'], ['muLyr', '♪  Ver la letra'],
          k ? ['muForget', '🗑  Quitar la descarga'] : ['muKeep', '⬇  Descargar (escuchar sin internet)']].map(function (o) { return '<button class="line f" data-act="' + o[0] + '" data-arg="' + esc(id) + '" style="width:100%"><div class="t"><b>' + o[1] + '</b></div></button>'; }).join('') +
        '<div class="btns"><button class="btn ghost f" data-act="closeModal">Cerrar</button></div>');
    },
    muFav: function (id) { var s2 = songBy(id); MV.closeModal(true); if (!s2) return; var on = !isFav(s2); setFav(s2, on); MV.toast(on ? '♥ Añadida a favoritas' : 'Quitada de favoritas', 2500); repaint(); },
    muFavPlay: function (id) { var l = favs().map(songBy).filter(Boolean), i = Math.max(0, l.map(function (x) { return x.id; }).indexOf(id)); if (!l.length) return; MV.audio.shuffle(false); MV.audio.play(l.map(track), id ? i : 0); setTimeout(MV.rerender, 50); },
    muNow: function (id) { var s2 = songBy(id); MV.closeModal(true); if (s2) { MV.audio.shuffle(false); MV.audio.play([track(s2)], 0); } },
    muNext: function (id) { var s2 = songBy(id); MV.closeModal(true); if (s2) { MV.audio.enqueue(track(s2), true); MV.toast('Sonará a continuación', 2500); } },
    muQ: function (id) { var s2 = songBy(id); MV.closeModal(true); if (s2) { MV.audio.enqueue(track(s2), false); MV.toast('Agregada a la cola', 2500); } },
    muPl: function (id) { var s2 = songBy(id); MV.closeModal(true); if (s2 && MV.plAddDialog) MV.plAddDialog({ kind: 'music', title: s2.t, sub: [s2.a, s2.al].filter(Boolean).join(' · '), art: s2.c || '', url: uOf(s2), mv: s2.id }); },
    muLyr: function (id) { var s2 = songBy(id); MV.closeModal(true); if (s2) MV.lyricsOpen({ kind: 'music', title: s2.t, artist: s2.a || '', url: uOf(s2) }); },
    muKeep: function (id) { var s2 = songBy(id); MV.closeModal(true); if (s2) keep(s2); },
    muForget: function (id) { var s2 = songBy(id); MV.closeModal(true); if (s2) { forget(s2); MV.toast('Descarga quitada', 2500); } },
    muKeptPlay: function (id) { var l = raw().filter(isKept), i = Math.max(0, l.map(function (x) { return x.id; }).indexOf(id)); if (!l.length) return; MV.audio.shuffle(false); MV.audio.play(l.map(track), id ? i : 0); setTimeout(MV.rerender, 50); },
    muAlbQ: function (n) { var al = albums(raw()).filter(function (x) { return x.name === n; })[0]; if (!al) return; al.songs.forEach(function (x) { MV.audio.enqueue(track(x), false); }); MV.toast(al.songs.length + ' canciones agregadas a la cola', 3000); },
    muAlbPl: function (n) {
      var al = albums(raw()).filter(function (x) { return x.name === n; })[0]; if (!al) return;
      var ls = MV.load('playlists', []) || [];
      ls.unshift({ id: 'pl' + Date.now().toString(36), name: al.name, items: al.songs.map(function (x) { return { kind: 'music', title: x.t, sub: [x.a, x.al].filter(Boolean).join(' · '), art: x.c || '', url: uOf(x), mv: x.id }; }) });
      MV.save('playlists', ls); if (MV.plReload) MV.plReload(); MV.toast('Lista «' + al.name + '» creada · está en Música › Mis listas', 4000);
    },
    muAlbDl: function (n) {
      var al = albums(raw()).filter(function (x) { return x.name === n; })[0]; if (!al) return;
      if (al.songs.every(isKept)) { MV.confirm('¿Quitar las descargas de ' + al.name + '?', 'Liberas espacio; las sigues escuchando con internet.', 'Quitar').then(function (ok) { if (ok) al.songs.forEach(forget); }); return; }
      var todo = al.songs.filter(function (x) { return !isKept(x); }), i = 0, ok = 0, task = MV.bg ? MV.bg.start('Descargando ' + al.name) : null;
      (function next() { (task && task.gate ? task.gate() : Promise.resolve()).then(function () {
        if (task && task.stopped && task.stopped()) i = 1e9;
        var x = todo[i++]; if (!x) { if (task) task.done(ok + ' de ' + todo.length + ' canciones descargadas de ' + al.name); return; }
        if (task) task.set(i + ' de ' + todo.length + ' · ' + x.t);
        keep(x, true).then(function (r) { if (r) ok++; next(); });
      }); })();
    },
    muPlay: function (a) { var p = String(a).split('|'), al = albums(raw()).filter(function (x) { return x.name === p[0]; })[0]; if (!al) return; MV.audio.shuffle(false); MV.audio.play(al.songs.map(track), +p[1]); setTimeout(MV.rerender, 50); },
    muPlayAll: function (n) { var al = albums(raw()).filter(function (x) { return x.name === n; })[0]; if (!al) return; MV.audio.shuffle(false); MV.audio.play(al.songs.map(track), 0); setTimeout(MV.rerender, 50); },
    muShuffle: function (n) { var l = n ? (albums(raw()).filter(function (x) { return x.name === n; })[0] || { songs: [] }).songs : raw(); if (!l.length) return; MV.audio.shuffle(true); MV.audio.play(l.map(track), Math.floor(Math.random() * l.length)); setTimeout(MV.rerender, 50); },
    muFolder: function () { folderForm(); },
    muFolderGo: function () { folderGo(); },
    muBg: function () { bgMode = true; MV.closeModal(true); MV.toast('Sigo publicando en segundo plano: puedes seguir usando la app', 3500); },
    muOne: function () { oneForm(); },
    muOneGo: function () {
      var v = function (id) { var e = document.getElementById(id); return e ? e.value.trim() : ''; }, m = function (t) { var e = document.getElementById('mu1-msg'); if (e) e.textContent = t; };
      var u = v('mu1-u'), t = v('mu1-t'), a = v('mu1-a'), al = v('mu1-al'), c = v('mu1-c');
      if (!/^https?:\/\//.test(u)) return m('Pega el enlace del archivo.');
      if (!t) { var n = parseName(decodeURIComponent(u.split('/').pop().split('?')[0])); t = n.t; a = a || n.a; }
      m('Buscando la carátula…');
      (c && al ? Promise.resolve({}) : lookup(a, t)).then(function (x) {
        var s = { id: 'm-' + Date.now().toString(36), t: t, a: a || x.a || '', al: al || x.al || '', c: c || x.c || '', g: x.g || '', u: u, f: u.split('/').pop().split('?')[0], at: Date.now() };
        if (raw().some(function (y) { return songKey(y.t, y.a) === songKey(s.t, s.a); })) return m('Esa canción ya está publicada (' + s.t + ' · ' + s.a + ')');
        MV.closeModal(true); publish([s].concat(raw()), 'Canción publicada: ' + s.t);
      });
    },
    muDel: function (id) {
      var s = raw().filter(function (x) { return x.id === id; })[0]; if (!s) return;
      MV.confirm('¿Quitar «' + s.t + '»?', 'Deja de aparecer para todos. El archivo sigue en tu nube.', 'Quitar').then(function (ok) { if (ok) publish(raw().filter(function (x) { return x.id !== id; }), 'Canción quitada'); });
    }
  });
  if (MV.on) MV.on('acct', function () { if (MV.viewName && MV.viewName() === 'music' && !MV.modalOpen()) MV.rerender(); });
  var css = document.createElement('style');
  css.textContent = '.mu-row{position:relative;display:flex;align-items:center;gap:6px}.mu-row .track{flex:1;min-width:0}.mu-more{width:40px;height:40px;border-radius:50%;border:1px solid var(--line);background:var(--glass);color:var(--text);font-size:18px;flex:none}.mu-more:focus{outline:3px solid var(--accent)}.mu-dl{font:700 12px var(--ui);opacity:.8;min-width:40px;text-align:right}.mu-row .td-del{position:static;flex:none;width:40px;height:40px;border-radius:50%;margin:0}.mu-row .mu-more{line-height:1;padding:0;display:flex;align-items:center;justify-content:center}' + '.mu-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:16px}.mu-card{display:flex;flex-direction:column;gap:6px;padding:0;border:0;background:none;color:inherit;text-align:left;font:inherit;cursor:pointer}' +
    '.mu-cov{position:relative;aspect-ratio:1;border-radius:14px;overflow:hidden;display:grid;place-items:center;background:linear-gradient(135deg,var(--h),rgba(0,0,0,.5));border:1px solid var(--line)}.mu-cov img{position:absolute;top:0;left:0;width:100%;height:100%;object-fit:cover}.mu-cov i{font-style:normal;font-size:48px;opacity:.7}' +
    '.mu-card b{font-size:15px;line-height:1.2}.mu-card small{font-size:12px;opacity:.75}.mu-card:focus .mu-cov{outline:3px solid var(--accent);outline-offset:2px}' +
    '.mu-head{display:flex;gap:16px;align-items:center;margin:0 0 14px}.mu-head img{width:120px;height:120px;border-radius:14px;object-fit:cover}.mu-head h2{margin:0}' +
    '.mu-adm{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin:0 0 14px}.mu-adm .muted{font-size:13px}' +
    '.mu-quick{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin:0 0 18px}@media(min-width:900px){.mu-quick{grid-template-columns:repeat(4,1fr)}}' +
    '.mu-qk{display:flex;align-items:center;gap:10px;min-height:56px;padding:8px 14px 8px 8px;border-radius:12px;border:1px solid var(--line);background:var(--glass);color:inherit;font:inherit;text-align:left;cursor:pointer}' +
    '.mu-qk i{flex:none;width:40px;height:40px;border-radius:9px;display:grid;place-items:center;font-style:normal;font-size:19px;background:rgba(255,255,255,.1)}.mu-qk b{flex:1;font-size:14px;line-height:1.2}.mu-qk small{opacity:.7;font-size:12px}.mu-qk:focus{outline:3px solid var(--accent)}' +
    '.mu-sec{margin:6px 0 10px;font-size:19px}' +
    '.mu-mix{display:flex;align-items:center;gap:10px;padding:10px;border-radius:16px;margin:0 0 20px}.mu-mixbtn{flex:1;display:flex;align-items:center;gap:14px;border:0;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer;min-width:0}' +
    '.mu-mixart{flex:none;width:96px;height:96px;border-radius:10px;overflow:hidden;display:grid;grid-template-columns:1fr 1fr;background:linear-gradient(135deg,#E5333F,#7B2CBF)}.mu-mixart img{width:100%;height:100%;object-fit:cover}.mu-mixart i{grid-column:span 2;display:grid;place-items:center;font-style:normal;font-size:40px}' +
    '.mu-mixtx{display:flex;flex-direction:column;gap:2px;min-width:0}.mu-mixtx small{font:800 11px var(--ui);letter-spacing:.08em;opacity:.75}.mu-mixtx b{font-size:18px}.mu-mixtx span{font-size:13px;opacity:.8}' +
    '.mu-play{flex:none;width:54px;height:54px;border-radius:50%;border:0;background:#1ED760;color:#000;font-size:20px;cursor:pointer}.mu-play:focus,.mu-mixbtn:focus{outline:3px solid var(--accent)}' +
    '.mu-mixhead{display:flex;gap:16px;align-items:center;margin:0 0 14px}.mu-mixhead .mu-mixart{width:130px;height:130px}.mu-mixhead small{font:800 11px var(--ui);letter-spacing:.08em;opacity:.75}.mu-mixhead h2{margin:2px 0}' +
    '.mu-gens{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin:0 0 10px}@media(min-width:900px){.mu-gens{grid-template-columns:repeat(4,1fr)}}' +
    '.mu-gens .mu-gen{position:relative!important;overflow:hidden!important;display:block!important;height:88px!important;width:auto!important;border-radius:12px!important;border:0!important;padding:12px!important;margin:0!important;text-align:left;color:#fff;font:inherit;cursor:pointer;background:linear-gradient(135deg,var(--h),rgba(0,0,0,.45)),var(--h)!important}.mu-gen b{position:relative;z-index:1;font-size:16px;text-shadow:0 1px 3px rgba(0,0,0,.4)}' +
    '.mu-gens .mu-gen img{position:absolute!important;right:-10px;bottom:-6px;width:64px;height:64px;object-fit:cover;border-radius:6px;transform:rotate(22deg);box-shadow:0 4px 12px rgba(0,0,0,.4)}.mu-gen:focus{outline:3px solid #fff;outline-offset:-3px}.mu-more-g{margin:0 0 18px}' +
    '.mu-nav{margin:0 0 14px}.mu-hrow{display:grid;grid-auto-flow:column;grid-auto-columns:150px;gap:14px;overflow-x:auto;padding:2px 2px 10px;margin:0 0 14px;scrollbar-width:none}.mu-hrow::-webkit-scrollbar{display:none}@media(min-width:900px){.mu-hrow{grid-auto-columns:180px}}' +
    '.mu-art .mu-cov{border-radius:50%}.mu-art{text-align:center}.mu-art b,.mu-art small{text-align:center}' +
    '.mu-mixcov{display:grid!important;grid-template-columns:1fr 1fr;place-items:stretch!important}.mu-mixcov img{position:static!important;width:100%;height:100%;object-fit:cover}.mu-mixcov em{position:absolute;left:0;right:0;bottom:0;padding:6px 8px;font:800 13px var(--ui,sans-serif);font-style:normal;background:linear-gradient(transparent,rgba(0,0,0,.8));color:#fff}' +
    '.mu-qk i.img{padding:0;overflow:hidden}.mu-qk i.img img{width:100%;height:100%;object-fit:cover}' +
    '.mu-arthead{display:flex;gap:18px;align-items:center;margin:12px 0 10px}.mu-arthead .mu-cov{width:140px;flex:none;border-radius:50%}.mu-arthead small{font:800 11px var(--ui);letter-spacing:.08em;opacity:.75}.mu-arthead h2{margin:2px 0 4px;font-size:30px}' +
    '.mu-lib{display:flex;flex-direction:column;gap:6px}.mu-lrow{display:flex;align-items:center;gap:12px;padding:6px;border:0;border-radius:12px;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer}.mu-lrow:focus{outline:3px solid var(--accent)}' +
    '.mu-lic{flex:none;width:58px;height:58px;border-radius:8px;display:grid;place-items:center;font-size:24px;color:#fff;overflow:hidden}.mu-lic.round{border-radius:50%}.mu-lic img{width:100%;height:100%;object-fit:cover}.mu-lrow b{display:block;font-size:16px}.mu-lrow small{font-size:13px;opacity:.75}' +
    '.mu-row{display:flex;gap:8px;align-items:center}.mu-row .track{flex:1}.mu-row .td-del{width:36px;height:36px;border-radius:50%;border:1px solid var(--line);background:var(--glass);color:inherit}';
  document.head.appendChild(css);
})();
