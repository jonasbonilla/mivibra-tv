/* MiVibra TV · Más fuentes de contenido (Ajustes › Listas › Agregar › Más fuentes):
   TDT con antena (HDHomeRun, Tvheadend), receptores Enigma2, carpetas de video en la nube, Internet Archive,
   listas públicas por país/idioma/categoría, Silo, servidores de libros y cómics (OPDS), Navidrome/Subsonic y Audiobookshelf.
   Las de video y TV entran al catálogo como cualquier lista (MV.SRC[type].build); las de música van en Música › Mis servidores. */
(function () {
  'use strict';
  var MV = window.MV;
  if (!MV) return;
  var esc = MV.esc || function (s) { return String(s); };
  function base(u) { u = String(u || '').trim(); if (u && !/^https?:\/\//i.test(u)) u = 'http://' + u; return u.replace(/\/+$/, ''); }
  function basic(l) { return l.user ? { Authorization: 'Basic ' + btoa(unescape(encodeURIComponent(l.user + ':' + (l.pass || '')))) } : {}; }
  function m3uLine(name, url, o) {
    o = o || {}; var a = '#EXTINF:-1';
    if (o.logo) a += ' tvg-logo="' + o.logo + '"'; if (o.chno) a += ' tvg-chno="' + o.chno + '"'; if (o.id) a += ' tvg-id="' + o.id + '"';
    a += ' group-title="' + String(o.group || '').replace(/"/g, "'") + '",' + String(name).replace(/[\r\n]+/g, ' ');
    return a + '\n' + url + '\n';
  }
  function xmlDoc(t) { return new DOMParser().parseFromString(t, 'application/xml'); }
  function txt(n, tag) { var e = n.getElementsByTagName(tag)[0]; return e ? (e.textContent || '').trim() : ''; }
  var VIDEO = /\.(mp4|mkv|webm|mov|m4v|avi|ts|m2ts|mpg|mpeg|wmv|flv)$/i;

  // ---------- Enlaces que se resuelven al abrir ----------
  MV.srcNeedsResolve = function (u) { return /^ia:|^net:/.test(u) || /mediafire\.com\/(file|view|download)\//i.test(u) || /^mega:|mega\.(nz|co\.nz)\//.test(u); };
  MV.srcResolve = function (u) {
    if (/^ia:/.test(u)) {
      var id = u.slice(3);
      return MV.getSmallJSON('https://archive.org/metadata/' + encodeURIComponent(id)).then(function (j) {
        var files = (j.files || []).filter(function (f) { return /\.(mp4|m4v|webm|ogv)$/i.test(f.name || ''); });
        if (!files.length) throw new Error('Este título de Internet Archive no tiene un video que se pueda reproducir');
        // El MP4 original si no es enorme; si no, la versión liviana
        files.sort(function (a, b) { var sa = +a.size || 0, sb = +b.size || 0, ba = sa > 3e9 ? 1 : 0, bb = sb > 3e9 ? 1 : 0; return ba - bb || sb - sa; });
        return 'https://archive.org/download/' + encodeURIComponent(id) + '/' + files[0].name.split('/').map(encodeURIComponent).join('/');
      });
    }
    if (/mediafire\.com/i.test(u) && MV.bookSrc) return MV.bookSrc({ url: u });
    if (!window.Android || !Android.netStream) return Promise.reject(new Error('Actualiza la app para abrir este video'));
    var m = /^net:([^:]+):(\d+):(.*)$/.exec(u);
    if (m) {
      var l = (MV.S.lists || []).filter(function (x) { return x.id === m[1]; })[0] || srvs().filter(function (x) { return x.id === m[1]; })[0];
      if (!l) return Promise.reject(new Error('Ya no existe la carpeta de red de este video'));
      return MV.call('netStream', [JSON.stringify(netSpec(l)), m[3], m[2]]);
    }
    return MV.call('netStream', ['{"kind":"mega"}', u, '0']);
  };
  function cloudDirect(u) {
    var d = /(?:drive|docs)\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:[^#]*&)?id=)([\w-]{10,})/.exec(u) || /drive\.usercontent\.google\.com\/[^?]*\?(?:[^#]*&)?id=([\w-]{10,})/.exec(u);
    if (d) return 'https://drive.usercontent.google.com/download?id=' + d[1] + '&export=download&confirm=t';
    if (/dropbox\.com\//.test(u)) return u.replace(/[?&]dl=0/, '') + (u.indexOf('?') < 0 ? '?' : '&') + 'raw=1';
    if (/1drv\.ms\/|onedrive\.live\.com\//.test(u) && !/download=1/.test(u)) return u + (u.indexOf('?') < 0 ? '?' : '&') + 'download=1';
    return u;
  }

  // ---------- Fuentes que entran al catálogo ----------
  var SRC = MV.SRC = {
    hdhr: {
      label: 'HDHomeRun (TDT con antena)',
      build: function (l) {
        var s = base(l.server || 'hdhomerun.local');
        return MV.getSmallJSON(s + '/discover.json').catch(function () { return {}; }).then(function (d) {
          return MV.getSmallJSON(d.LineupURL || s + '/lineup.json');
        }).then(function (arr) {
          if (!Array.isArray(arr) || !arr.length) throw new Error('El sintonizador no tiene canales: búscalos primero en su app (escaneo de canales)');
          var t = '#EXTM3U\n'; arr.forEach(function (c) { if (c.URL && !c.DRM) t += m3uLine(c.GuideName || c.GuideNumber, c.URL, { chno: c.GuideNumber, group: 'TDT (antena)' }); });
          return MV.buildFromM3U(t, l);
        }).catch(function (e) { throw new Error('No encontré el HDHomeRun en ' + s + ' (' + e.message + ')'); });
      }
    },
    tvh: {
      label: 'Tvheadend',
      build: function (l) {
        var s = base(l.server);
        // Con usuario, la lista trae enlaces con "ticket" para que el reproductor no tenga que iniciar sesión
        return MV.getText(s + (l.user ? '/playlist/auth/channels' : '/playlist/channels'), basic(l)).then(function (t) {
          if (!/#EXTINF/i.test(t)) throw new Error('Tvheadend no devolvió canales (revisa usuario, contraseña y que tenga permiso de streaming)');
          if (!l.epg && !l.user) l.epg = s + '/xmltv/channels';
          return MV.buildFromM3U(t, l);
        });
      }
    },
    e2: {
      label: 'Receptor Enigma2',
      build: function (l) {
        var s = base(l.server), h = basic(l), host = s.replace(/^https?:\/\//, '').replace(/:\d+$/, '').replace(/^.*@/, '');
        return MV.getText(s + '/web/getservices', h).then(function (x) {
          var bq = [].slice.call(xmlDoc(x).getElementsByTagName('e2service')).map(function (n) { return { ref: txt(n, 'e2servicereference'), name: txt(n, 'e2servicename') }; }).filter(function (b) { return b.ref; });
          if (!bq.length) throw new Error('El receptor no tiene listas de canales (bouquets)');
          return Promise.all(bq.slice(0, 40).map(function (b) {
            return MV.getText(s + '/web/getservices?sRef=' + encodeURIComponent(b.ref), h).then(function (y) {
              return [].slice.call(xmlDoc(y).getElementsByTagName('e2service')).map(function (n) { return { ref: txt(n, 'e2servicereference'), name: txt(n, 'e2servicename'), group: b.name }; });
            }).catch(function () { return []; });
          }));
        }).then(function (groups) {
          var t = '#EXTM3U\n', seen = {};
          groups.forEach(function (g) { g.forEach(function (c) {
            if (!c.ref || /^1:64:/.test(c.ref) || seen[c.ref]) return; seen[c.ref] = 1;   // 1:64 = separadores
            var picon = s + '/picon/' + c.ref.replace(/:$/, '').replace(/:/g, '_') + '.png';
            t += m3uLine(c.name, 'http://' + host + ':8001/' + c.ref, { logo: picon, group: c.group });
          }); });
          return MV.buildFromM3U(t, l);
        });
      }
    },
    cloudvid: {
      label: 'Videos en la nube',
      build: function (l) {
        if (!MV.cloudFiles) return Promise.reject(new Error('Actualiza la app para leer carpetas'));
        return MV.cloudFiles(l.url, VIDEO).then(function (files) {
          files = (files || []).filter(function (f) { return f.url; });
          if (!files.length) throw new Error('No encontré videos en esa carpeta (¿está compartida como pública?)');
          return videoItems(files, l.name || 'Mis videos', function (u) { return /mediafire|^mega:|mega\.nz/i.test(u) ? u : cloudDirect(u); });
        });
      }
    },
    smb: { label: 'Carpeta de red (SMB / NAS)', build: netBuild },
    ftp: { label: 'FTP', build: netBuild },
    dav: { label: 'WebDAV', build: netBuild },
    dlna: {
      label: 'Servidor DLNA',
      build: function (l) {
        if (!window.Android || !Android.dlnaScan) return Promise.reject(new Error('Actualiza la app para usar DLNA'));
        return MV.call('dlnaScan', [l.control, l.root || '0', false]).then(function (files) {
          if (!files.length) throw new Error('No encontré videos en esa carpeta del servidor DLNA');
          return videoItems(files, l.name || 'DLNA', function (u) { return u; });
        });
      }
    },
    ia: {
      label: 'Internet Archive (dominio público)',
      build: function (l) {
        var C = IA[l.col] || IA.feature_films;
        var q = C.q + ' AND mediatype:(movies) AND -collection:(stream_only)';
        var u = 'https://archive.org/advancedsearch.php?q=' + encodeURIComponent(q) + '&fl[]=identifier&fl[]=title&fl[]=year&fl[]=description&fl[]=downloads&sort[]=downloads+desc&rows=400&page=1&output=json';
        return MV.getJSON(u).then(function (j) {
          var docs = (j.response && j.response.docs) || [];
          if (!docs.length) throw new Error('Internet Archive no devolvió títulos');
          return docs.map(function (d) {
            var t = Array.isArray(d.title) ? d.title[0] : d.title, y = String(d.year || '').slice(0, 4), desc = Array.isArray(d.description) ? d.description[0] : d.description;
            return { key: 'movie:' + MV.norm(t + ' ' + y), type: C.type || 'movie', name: t + (y ? ' (' + y + ')' : ''), year: y, url: 'ia:' + d.identifier, group: (l.name || 'Internet Archive') + ' · ' + C.name,
              poster: 'https://archive.org/services/img/' + encodeURIComponent(d.identifier), plot: String(desc || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 400) };
          });
        });
      }
    }
  };
  function netSpec(l) { return { kind: l.type === 'nfiles' ? l.kind : l.type, host: l.server, port: l.port || 0, user: l.user || '', pass: l.pass || '', url: l.server, secure: !!l.secure }; }
  function netBuild(l) {
    if (!window.Android || !Android.netScan) return Promise.reject(new Error('Actualiza la app para leer carpetas de red'));
    return MV.call('netScan', [JSON.stringify(netSpec(l)), l.path || '/', false]).then(function (files) {
      if (!files.length) throw new Error('No encontré videos en esa carpeta');
      return videoItems(files, l.name || 'Red', function (u) { return u.replace(/^net:/, 'net:' + l.id + ':'); });
    });
  }
  /** Archivos de video → películas y series (por nombre «Coco (2017)», «Serie S01E02» o carpetas «Temporada 1») */
  function videoItems(files, group, urlOf) {
    var movies = [], shows = {};
    files.forEach(function (f) {
      var file = String(f.file || f.title || '').replace(VIDEO, ''), path = String(f.path || ''), clean = file.replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim();
      var url = urlOf(f.url);
      var m = /^(.*?)[\s-]*\bs(\d{1,2})\s*e(\d{1,3})\b/i.exec(clean) || /^(.*?)[\s-]*\b(\d{1,2})x(\d{1,3})\b/i.exec(clean);
      var sf = /(?:temporada|season|t)\s*(\d{1,2})/i.exec(path.split(' / ').pop() || ''), ef = /(?:cap[ií]tulo|episodio|ep|e)\s*(\d{1,3})/i.exec(clean) || /^(\d{1,3})\b/.exec(clean);
      if (m || (sf && ef)) {
        var show = (m ? m[1] : path.split(' / ').slice(-2, -1)[0] || group).replace(/[\s-]+$/, '').trim() || group;
        var se = +(m ? m[2] : sf[1]), ep = +(m ? m[3] : ef[1]);
        (shows[show] = shows[show] || []).push({ season: se, ep: ep, title: 'Episodio ' + ep, url: url });
      } else {
        var y = /\(?\b(19[2-9]\d|20[0-4]\d)\b\)?/.exec(clean) || (f.year && /^\d{4}$/.test(f.year) ? [0, f.year] : null), name = clean.replace(/\(?\b(19[2-9]\d|20[0-4]\d)\b\)?.*$/, '').trim() || clean;
        movies.push({ key: 'movie:' + MV.norm(name + ' ' + (y ? y[1] : '')), type: 'movie', name: name + (y ? ' (' + y[1] + ')' : ''), year: y ? y[1] : '', url: url, group: group, poster: f.art || '', plot: f.plot || '' });
      }
    });
    var out = movies;
    Object.keys(shows).forEach(function (n) {
      var eps = shows[n].sort(function (a, b) { return a.season - b.season || a.ep - b.ep; });
      out.push({ key: 'series:' + MV.norm(n), type: 'series', name: n, group: group, poster: '', episodes: eps });
    });
    return out;
  }
  var IA = {
    feature_films: { name: 'Películas clásicas', q: 'collection:(feature_films)' },
    spanish: { name: 'Películas en español', q: 'collection:(feature_films OR moviesandfilms) AND language:(spa OR Spanish OR español)' },
    animation: { name: 'Dibujos animados clásicos', q: 'collection:(animationandcartoons)' },
    classic_tv: { name: 'TV clásica', q: 'collection:(classic_tv)' },
    silent: { name: 'Cine mudo', q: 'collection:(silent_films)' },
    noir: { name: 'Cine negro', q: 'collection:(film_noir)' },
    scifi: { name: 'Ciencia ficción y terror', q: 'collection:(SciFi_Horror)' },
    comedy: { name: 'Comedias', q: 'collection:(Comedy_Films)' }
  };

  // ---------- Música: Navidrome/Subsonic y Audiobookshelf (Música › Mis servidores) ----------
  function srvs() { return MV.load('musicSrv', []) || []; }
  function saveSrvs(a) { MV.save('musicSrv', a); }
  MV.musicSrvHas = function () { return srvs().length > 0; };
  function hex(s) { return Array.prototype.map.call(unescape(encodeURIComponent(s)), function (c) { return ('0' + c.charCodeAt(0).toString(16)).slice(-2); }).join(''); }
  function sub(sv, method, params) { return sv.server + '/rest/' + method + '?u=' + encodeURIComponent(sv.user) + '&p=enc:' + hex(sv.pass || '') + '&v=1.16.1&c=MiVibra&f=json' + (params || ''); }
  function subGet(sv, method, params) {
    return MV.getSmallJSON(sub(sv, method, params)).then(function (j) {
      var r = j['subsonic-response'] || {}; if (r.status !== 'ok') throw new Error((r.error && r.error.message) || 'El servidor no aceptó el inicio de sesión'); return r;
    });
  }
  var MS = { sel: null, data: {} };
  function absH(sv) { return { Authorization: 'Bearer ' + sv.token }; }
  function loadSrv(sv) {
    var k = sv.id; if (MS.data[k] && MS.data[k].at > Date.now() - 600000) return Promise.resolve(MS.data[k]);
    var job = (sv.kind === 'net' || sv.kind === 'dlna')
      ? (sv.kind === 'dlna' ? MV.call('dlnaScan', [sv.control, sv.root || '0', true]) : MV.call('netScan', [JSON.stringify(netSpec(sv)), sv.path || '/', true])).then(function (files) {
          var al = {}, order = [];
          files.forEach(function (f) {
            var k = f.path || sv.name; if (!al[k]) { var bits = k.split(' / '); al[k] = { id: k, name: bits[bits.length - 1], artist: bits.length > 1 ? bits[bits.length - 2] : '', art: f.art || '', tracks: [] }; order.push(k); }
            var u = sv.kind === 'dlna' ? f.url : f.url.replace(/^net:/, 'net:' + sv.id + ':');
            al[k].tracks.push({ kind: 'music', title: String(f.title || f.file).replace(/\.[a-z0-9]{2,4}$/i, '').replace(/^\d{1,3}[\s.-]+/, ''), sub: al[k].artist ? al[k].artist + ' · ' + al[k].name : al[k].name, art: f.art || al[k].art, url: u,
              src: /^net:/.test(u) ? (function (uu) { return function () { return MV.srcResolve(uu); }; })(u) : null });
          });
          return { albums: order.map(function (k) { return al[k]; }), at: Date.now() };
        })
      : sv.kind === 'abs'
      ? MV.getSmallJSON(sv.server + '/api/libraries', absH(sv)).then(function (j) {
          var libs = (j.libraries || []).filter(function (x) { return x.mediaType === 'book' || x.mediaType === 'podcast'; });
          return Promise.all(libs.map(function (lb) { return MV.getJSON(sv.server + '/api/libraries/' + lb.id + '/items?limit=500&sort=media.metadata.title', absH(sv)).then(function (r) { return (r.results || []).map(function (it) {
            var md = (it.media && it.media.metadata) || {}; return { id: it.id, name: md.title || 'Sin título', artist: md.authorName || md.author || '', art: sv.server + '/api/items/' + it.id + '/cover?token=' + encodeURIComponent(sv.token), lib: lb.name };
          }); }).catch(function () { return []; }); })).then(function (a) { return { albums: [].concat.apply([], a), at: Date.now() }; });
        })
      : subGet(sv, 'getAlbumList2', '&type=newest&size=500').then(function (r) {
          return { albums: ((r.albumList2 && r.albumList2.album) || []).map(function (a) { return { id: a.id, name: a.name, artist: a.artist || '', art: a.coverArt ? sub(sv, 'getCoverArt', '&size=300&id=' + encodeURIComponent(a.coverArt)) : '' }; }), at: Date.now() };
        });
    return job.then(function (d) { MS.data[k] = d; return d; });
  }
  function tracksOf(sv, al) {
    if (al.tracks) return Promise.resolve(al.tracks.map(function (t) { var c = Object.assign({}, t); if (!c.src) delete c.src; return c; }));
    if (sv.kind === 'abs') return MV.getSmallJSON(sv.server + '/api/items/' + al.id + '?expanded=1', absH(sv)).then(function (it) {
      var m = it.media || {}, files = (m.tracks && m.tracks.length ? m.tracks : (m.audioFiles || []).map(function (f) { return { contentUrl: '/api/items/' + al.id + '/file/' + f.ino, title: (f.metadata && f.metadata.filename) || '' }; }));
      if (!files.length && m.episodes) files = m.episodes.filter(function (e) { return e.audioTrack; }).map(function (e) { return { contentUrl: e.audioTrack.contentUrl, title: e.title }; });
      return files.map(function (f, i) { return { kind: 'music', title: f.title || (al.name + ' · parte ' + (i + 1)), sub: al.artist, art: al.art, url: sv.server + f.contentUrl + (f.contentUrl.indexOf('?') < 0 ? '?' : '&') + 'token=' + encodeURIComponent(sv.token) }; });
    });
    return subGet(sv, 'getAlbum', '&id=' + encodeURIComponent(al.id)).then(function (r) {
      return ((r.album && r.album.song) || []).map(function (s) { return { kind: 'music', title: s.title, sub: [s.artist, s.album].filter(Boolean).join(' · '), art: al.art, url: sub(sv, 'stream', '&id=' + encodeURIComponent(s.id)) }; });
    });
  }
  /** Buscar en Mis servidores: canciones ya leídas y álbumes / audiolibros por nombre o artista */
  MV.musicSrvFind = function (w) {
    var tracks = [], albums = [];
    srvs().forEach(function (sv) {
      var d = MS.data[sv.id]; if (!d) { loadSrv(sv).then(function () { if (MV.viewName() === 'music') MV.rerender(); }, function () {}); return; }
      (d.albums || []).forEach(function (a, i) {
        var at = MV.norm(a.name + ' ' + a.artist);
        if (a.tracks) a.tracks.forEach(function (t) { var tt = MV.norm(t.title + ' ' + at); if (w.every(function (x) { return tt.indexOf(x) >= 0; })) tracks.push(t); });
        else if (w.every(function (x) { return at.indexOf(x) >= 0; })) albums.push({ sv: sv, i: i, a: a });
      });
    });
    return { tracks: tracks, albums: albums };
  };
  MV.musicSrvView = function () {
    var list = srvs(); if (!list.length) return '<p class="muted">Agrega tu servidor en Ajustes › Listas › Agregar › Más fuentes.</p>';
    var sv = list.filter(function (x) { return x.id === MS.sel; })[0] || list[0]; MS.sel = sv.id;
    var d = MS.data[sv.id];
    if (!d) { loadSrv(sv).then(function () { if (MV.viewName() === 'music') MV.rerender(); }, function (e) { MS.data[sv.id] = { albums: [], err: e.message, at: Date.now() }; MV.rerender(); }); }
    return '<div class="chips" style="margin-bottom:12px">' + list.map(function (x) { return '<button class="chip f' + (x.id === sv.id ? ' on' : '') + '" data-act="msSel" data-arg="' + esc(x.id) + '">' + esc(x.name) + '</button>'; }).join('') + '<button class="chip f" data-act="msDel" data-arg="' + esc(sv.id) + '">Quitar ' + esc(sv.name) + '</button></div>' +
      (!d ? '<p class="muted">Cargando ' + esc(sv.name) + '…</p>' : d.err ? '<p class="muted">' + esc(d.err) + '</p>' : !d.albums.length ? '<p class="muted">Ese servidor no tiene ' + (sv.kind === 'abs' ? 'audiolibros' : sv.kind === 'net' || sv.kind === 'dlna' ? 'canciones' : 'álbumes') + '.</p>' :
        '<div class="mu-grid">' + d.albums.map(function (a, i) { return '<button class="mu-card f" data-act="msPlay" data-arg="' + i + '"><span class="mu-cov" style="--h:' + MV.hue(a.name) + '">' + (a.art ? '<img loading="lazy" src="' + esc(a.art) + '" alt="" onerror="this.remove()">' : '<i>♪</i>') + '</span><b>' + esc(a.name) + '</b><small>' + esc(a.artist) + '</small></button>'; }).join('') + '</div>');
  };

  // ---------- Formulario: elegir fuente ----------
  var KINDS = [
    { id: 'silo', h: 'Servidores propios', name: 'Silo', note: 'Tu servidor Silo (películas y series), con el conector de Jellyfin' },
    { id: 'hdhr', h: 'Televisión abierta', name: 'HDHomeRun', note: 'Canales TDT gratis con antena (Caracol, RCN, Canal 1, Señal Colombia…)' },
    { id: 'tvh', h: 'Televisión abierta', name: 'Tvheadend', note: 'Tu servidor de TV con antena o satélite, con guía' },
    { id: 'e2', h: 'Televisión abierta', name: 'Receptor Enigma2', note: 'Vu+, Dreambox, Zgemma…: sus canales por la red (OpenWebif)' },
    { id: 'pub', h: 'Televisión abierta', name: 'Listas públicas', note: 'Canales gratis y legales por país, idioma o categoría' },
    { id: 'cloudvid', h: 'Tus videos', name: 'Carpeta de videos en la nube', note: 'Películas y series de una carpeta de Drive, Dropbox, MediaFire o MEGA' },
    { id: 'ia', h: 'Tus videos', name: 'Internet Archive', note: 'Películas, dibujos y TV clásica de dominio público' },
    { id: 'opds', h: 'Libros, cómics y música', name: 'Calibre, Komga o Kavita', note: 'Tu biblioteca de libros, cómics y manga en Lectura (OPDS)' },
    { id: 'subsonic', h: 'Libros, cómics y música', name: 'Navidrome / Subsonic', note: 'Tu música en Música › Mis servidores' },
    { id: 'abs', h: 'Libros, cómics y música', name: 'Audiobookshelf', note: 'Tus audiolibros y pódcast en Música › Mis servidores' },
    { id: 'dlna', h: 'En la red de tu casa', name: 'Servidor DLNA / UPnP', note: 'Lo busco solo: Plex, Jellyfin, Emby, Kodi, tu disco de red, el router…' },
    { id: 'smb', h: 'En la red de tu casa', name: 'Carpeta compartida (SMB / NAS)', note: 'Una carpeta compartida de tu computador o tu disco de red' },
    { id: 'ftp', h: 'En la red de tu casa', name: 'FTP', note: 'Servidor FTP o FTPS (de la casa o en internet)' },
    { id: 'dav', h: 'En la red de tu casa', name: 'WebDAV', note: 'Nextcloud, ownCloud, Synology, Koofr…'}
  ];
  MV.sourcesDialog = function () {
    var h = '', last = '';
    KINDS.forEach(function (k) {
      if (k.h !== last) { h += '<h4 class="hwh">' + esc(k.h) + '</h4>'; last = k.h; }
      h += '<div class="line"><div class="t"><b>' + esc(k.name) + '</b><span>' + esc(k.note) + '</span></div>' + (k.off ? '<span class="muted" style="font-size:13px">Pronto</span>' : '<button class="btn sm f" data-act="srcPick" data-arg="' + k.id + '">Agregar</button>') + '</div>';
    });
    MV.modal('<h2>Más fuentes</h2><p class="muted">Contenido legal: tu antena, tus servidores, tus carpetas y colecciones públicas.</p>' + h + '<div class="btns"><button class="btn ghost f" data-act="closeModal">Cerrar</button></div>');
  };
  function field(id, label, ph, type) { return '<label class="field">' + label + '<input class="in f" id="' + id + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + (type ? ' type="' + type + '"' : '') + ' autocomplete="off"></label>'; }
  var PUB = [
    ['Colombia', 'countries/co'], ['México', 'countries/mx'], ['España', 'countries/es'], ['Argentina', 'countries/ar'], ['Chile', 'countries/cl'], ['Perú', 'countries/pe'], ['Venezuela', 'countries/ve'], ['Ecuador', 'countries/ec'], ['Estados Unidos', 'countries/us'],
    ['En español', 'languages/spa'], ['En inglés', 'languages/eng'], ['En portugués', 'languages/por'],
    ['Noticias', 'categories/news'], ['Deportes', 'categories/sports'], ['Infantil', 'categories/kids'], ['Música', 'categories/music'], ['Películas', 'categories/movies'], ['Series', 'categories/series'], ['Documentales', 'categories/documentary'], ['Cocina', 'categories/cooking'], ['Religiosos', 'categories/religious'], ['Educativos', 'categories/education'], ['Comedia', 'categories/comedy'], ['Animación', 'categories/animation']
  ];
  function form(id) {
    var b = '', btn = 'Agregar';
    if (id === 'silo') b = '<p class="muted">Usa la dirección para apps compatibles con Jellyfin que te dé quien maneja el servidor. Usuario: <b>tuusuario#Perfil</b>. Contraseña: tu contraseña de Silo (si el perfil tiene PIN: <b>contraseña#PIN</b>).</p>' + field('sfName', 'Nombre', 'Mi Silo') + field('sfSrv', 'Dirección', 'https://silo.ejemplo.com') + field('sfUser', 'Usuario', 'sam#Alex') + field('sfPass', 'Contraseña', '', 'password');
    else if (id === 'hdhr') b = '<p class="muted">El HDHomeRun debe estar en la misma red y con los canales ya buscados. Si no sabes su dirección, déjala vacía y lo busco.</p>' + field('sfName', 'Nombre', 'TDT') + field('sfSrv', 'Dirección del HDHomeRun (opcional)', '192.168.1.50');
    else if (id === 'tvh') b = field('sfName', 'Nombre', 'Tvheadend') + field('sfSrv', 'Dirección', 'http://192.168.1.20:9981') + field('sfUser', 'Usuario (si pide)', '') + field('sfPass', 'Contraseña', '', 'password');
    else if (id === 'e2') b = '<p class="muted">Necesita OpenWebif activado en el receptor.</p>' + field('sfName', 'Nombre', 'Mi receptor') + field('sfSrv', 'Dirección', 'http://192.168.1.30') + field('sfUser', 'Usuario (si pide)', 'root') + field('sfPass', 'Contraseña', '', 'password');
    else if (id === 'pub') { b = '<p class="muted">Colecciones de iptv-org (canales que se emiten gratis) y Free-TV (solo canales abiertos y legales).</p><div class="chips" style="max-height:46vh;overflow:auto">' + PUB.map(function (p, i) { return '<button class="chip f" data-act="srcPub" data-arg="' + i + '">' + esc(p[0]) + '</button>'; }).join('') + '<button class="chip f" data-act="srcPub" data-arg="free">Free-TV (mundo)</button></div>'; btn = ''; }
    else if (id === 'cloudvid') b = '<p class="muted">Carpeta compartida como pública. Las películas se reconocen por su nombre (ej. «Coco (2017).mp4») y las series por «Serie S01E02» o por carpetas «Temporada 1». En MEGA cuenta tu cuota gratis de transferencia.</p>' + field('sfName', 'Nombre', 'Mis películas') + field('sfUrl', 'Enlace de la carpeta', 'https://drive.google.com/drive/folders/…');
    else if (id === 'ia') { b = '<p class="muted">Colecciones de dominio público de archive.org: se pueden ver gratis y legalmente.</p><div class="chips">' + Object.keys(IA).map(function (k) { return '<button class="chip f" data-act="srcIa" data-arg="' + k + '">' + esc(IA[k].name) + '</button>'; }).join('') + '</div>'; btn = ''; }
    else if (id === 'opds') b = '<div class="chips" id="sfKind">' + [['calibre', 'Calibre / Calibre-Web'], ['komga', 'Komga'], ['kavita', 'Kavita']].map(function (k, i) { return '<button class="chip f' + (i ? '' : ' on') + '" data-act="srcOpdsKind" data-arg="' + k[0] + '">' + k[1] + '</button>'; }).join('') + '</div>' +
      '<p class="muted" id="sfOpdsHelp">Dirección de Calibre-Web o del servidor de Calibre (ej. http://192.168.1.20:8083).</p>' + field('sfName', 'Nombre', 'Mi biblioteca') + field('sfSrv', 'Dirección (en Kavita: el enlace OPDS de tu perfil)', '') + field('sfUser', 'Usuario', '') + field('sfPass', 'Contraseña', '', 'password');
    else if (id === 'smb') b = '<p class="muted">En el computador: clic derecho en la carpeta › Propiedades › Compartir. Usa la dirección IP del equipo.</p>' + field('sfName', 'Nombre', 'Mi computador') + field('sfSrv', 'Dirección del equipo', '192.168.1.20') + field('sfUser', 'Usuario (vacío = invitado)', '') + field('sfPass', 'Contraseña', '', 'password');
    else if (id === 'ftp') b = '<p class="muted">Para FTPS escribe la dirección empezando por ftps://</p>' + field('sfName', 'Nombre', 'Mi FTP') + field('sfSrv', 'Dirección (y puerto si no es 21)', '192.168.1.20:21') + field('sfUser', 'Usuario (vacío = anónimo)', '') + field('sfPass', 'Contraseña', '', 'password');
    else if (id === 'dav') b = '<p class="muted">Nextcloud: https://tu-nube.com/remote.php/dav/files/USUARIO</p>' + field('sfName', 'Nombre', 'Mi nube') + field('sfSrv', 'Dirección WebDAV', 'https://…') + field('sfUser', 'Usuario', '') + field('sfPass', 'Contraseña', '', 'password');
    else if (id === 'dlna') { dlnaFind(); return; }
    else if (id === 'subsonic') b = field('sfName', 'Nombre', 'Mi música') + field('sfSrv', 'Dirección', 'http://192.168.1.20:4533') + field('sfUser', 'Usuario', '') + field('sfPass', 'Contraseña', '', 'password');
    else if (id === 'abs') b = field('sfName', 'Nombre', 'Audiolibros') + field('sfSrv', 'Dirección', 'http://192.168.1.20:13378') + field('sfUser', 'Usuario', '') + field('sfPass', 'Contraseña', '', 'password');
    var k = KINDS.filter(function (x) { return x.id === id; })[0];
    MV.modal('<h2>' + esc(k.name) + '</h2>' + b + '<p class="muted" id="sfErr" style="min-height:20px;color:#FF8A80"></p><div class="btns">' + (btn ? '<button class="btn f" data-act="srcSave" data-arg="' + id + '">' + btn + '</button>' : '') + '<button class="btn ghost f" data-act="srcBack">Volver</button></div>');
    OK = 'calibre';
  }
  var OK = 'calibre';
  // ---------- Elegir carpeta (red de la casa y DLNA) ----------
  var PK = null;
  function dlnaFind() {
    if (!window.Android || !Android.dlnaFind) return MV.toast('Actualiza la app para usar DLNA');
    MV.modal('<h2>Servidores DLNA</h2><p class="muted">Buscando en tu red… (unos segundos)</p><div class="btns"><button class="btn ghost f" data-act="srcBack">Volver</button></div>');
    MV.call('dlnaFind', []).then(function (arr) {
      PK = { servers: arr };
      MV.modal('<h2>Servidores DLNA</h2>' + (arr.length ? arr.map(function (x, i) { return '<div class="line"><div class="t"><b>' + esc(x.name) + '</b><span>' + esc(x.control.replace(/^https?:\/\//, '').split('/')[0]) + '</span></div><button class="btn sm f" data-act="pkSrv" data-arg="' + i + '">Abrir</button></div>'; }).join('')
        : '<p class="muted">No encontré servidores. Revisa que el servidor tenga DLNA/UPnP activado y que el equipo esté en el mismo wifi.</p>') +
        '<div class="btns"><button class="btn f" data-act="srcPick" data-arg="dlna">Buscar otra vez</button><button class="btn ghost f" data-act="srcBack">Volver</button></div>');
    }, function (e) { MV.toast(e.message || 'No se pudo buscar', 5000); });
  }
  function pickOpen(st) { PK = st; pickLoad(); }
  function pickLoad() {
    var cur = PK.stack[PK.stack.length - 1];
    MV.modal('<h2>' + esc(PK.stack.map(function (x) { return x.name; }).join(' › ')) + '</h2><p class="muted">Abriendo…</p><p class="muted" id="sfErr" style="color:#FF8A80"></p><div class="btns"><button class="btn ghost f" data-act="pkUp">Atrás</button></div>');
    var job = PK.kind === 'dlna' ? MV.call('dlnaBrowse', [PK.l.control, cur.id]) : MV.call('netList', [JSON.stringify(netSpec(PK.l)), cur.id]);
    job.then(function (arr) {
      PK.items = arr;
      var dirs = arr.filter(function (x) { return x.dir; }), vids = arr.filter(function (x) { return !x.dir && (PK.kind === 'dlna' ? x.kind === 'video' : VIDEO.test(x.name)); }).length,
        auds = arr.filter(function (x) { return !x.dir && (PK.kind === 'dlna' ? x.kind === 'audio' : /\.(mp3|m4a|aac|flac|ogg|opus|wav|wma)$/i.test(x.name)); }).length;
      var root = PK.stack.length === 1 && PK.kind === 'smb';
      MV.modal('<h2>' + esc(PK.stack.map(function (x) { return x.name; }).join(' › ')) + '</h2>' +
        '<p class="muted">' + (root ? 'Elige la carpeta compartida.' : 'Entra a la carpeta con tus videos o tu música y elige «Usar esta carpeta». También se leen las subcarpetas.') + (vids || auds ? ' Aquí: ' + [vids ? vids + ' videos' : '', auds ? auds + ' canciones' : ''].filter(Boolean).join(' y ') + '.' : '') + '</p>' +
        '<div style="max-height:44vh;overflow:auto">' + (dirs.length ? dirs.map(function (d, i) { return '<button class="line f" style="width:100%;text-align:left" data-act="pkIn" data-arg="' + arr.indexOf(d) + '"><div class="t"><b>📁 ' + esc(d.name) + '</b></div></button>'; }).join('') : '<p class="muted">No hay subcarpetas.</p>') + '</div>' +
        '<p class="muted" id="sfErr" style="min-height:20px;color:#FF8A80"></p><div class="btns">' + (root ? '' : '<button class="btn f" data-act="pkUse" data-arg="video">Usar para películas y series</button><button class="btn f" data-act="pkUse" data-arg="music">Usar para música</button>') +
        '<button class="btn ghost f" data-act="pkUp">Atrás</button></div>');
    }, function (e) { err(e.message || 'No se pudo abrir'); });
  }
  function v(id) { var e = document.getElementById(id); return e ? e.value.trim() : ''; }
  function err(t) { var e = document.getElementById('sfErr'); if (e) e.textContent = t; }
  function addCatalogList(l, okMsg) {
    err('Conectando…');
    return MV.addList(l).then(function () {
      var cur = (MV.S.lists || []).filter(function (x) { return x.id === l.id; })[0] || l;
      if (cur.error || !cur.count) { var m = cur.error || 'No encontré contenido'; MV.removeList(l.id); err(m); return; }
      MV.closeModal(true); MV.toast((cur.count || 0) + ' ' + okMsg, 5000); MV.rerender();
    }).catch(function (e) { err(e.message || 'No se pudo conectar'); });
  }
  Object.assign(MV.ACT, {
    srcPick: function (id) { form(id); },
    srcBack: function () { MV.sourcesDialog(); },
    srcOpdsKind: function (k) { OK = k; [].forEach.call(document.querySelectorAll('#sfKind .chip'), function (c) { c.classList.toggle('on', c.getAttribute('data-arg') === k); });
      var h = document.getElementById('sfOpdsHelp'); if (h) h.textContent = k === 'komga' ? 'Dirección de Komga (ej. http://192.168.1.20:25600) con tu correo y contraseña de Komga.' : k === 'kavita' ? 'En Kavita: tu perfil › OPDS, copia el enlace completo (lleva tu clave). Usuario y contraseña no hacen falta.' : 'Dirección de Calibre-Web o del servidor de Calibre (ej. http://192.168.1.20:8083).'; },
    srcPub: function (i) {
      var p = i === 'free' ? ['Free-TV', null] : PUB[+i], url = i === 'free' ? 'https://raw.githubusercontent.com/Free-TV/IPTV/master/playlist.m3u8' : 'https://iptv-org.github.io/iptv/' + p[1] + '.m3u';
      if ((MV.S.lists || []).some(function (l) { return l.url === url; })) return MV.toast('Esa lista ya está agregada');
      MV.closeModal(true); MV.toast('Agregando ' + p[0] + '…');
      MV.addList({ type: 'url', name: (i === 'free' ? 'Free-TV' : 'Canales · ' + p[0]), url: url, preset: true }).then(function () { MV.rerender(); MV.toast('Lista agregada: ' + p[0]); }).catch(function (e) { MV.toast(e.message, 5000); });
    },
    srcIa: function (k) {
      if ((MV.S.lists || []).some(function (l) { return l.type === 'ia' && l.col === k; })) return MV.toast('Esa colección ya está agregada');
      addCatalogList({ type: 'ia', col: k, name: 'Internet Archive · ' + IA[k].name }, 'títulos de dominio público agregados');
    },
    srcSave: function (id) {
      var name = v('sfName'), srv = base(v('sfSrv')), user = v('sfUser'), pass = (document.getElementById('sfPass') || {}).value || '';
      if (id === 'silo') {
        if (!srv || !user) return err('Completa la dirección y el usuario');
        var ml = { type: 'jellyfin', name: name || 'Silo', server: srv, user: user, pass: pass, silo: 1 };
        err('Conectando con Silo…');
        return MV.mediaLogin(ml).then(function () { delete ml.pass; MV.closeModal(true); MV.toast('Conectado. Cargando tus películas y series…', 4000); return MV.addList(ml); }).then(function () { MV.rerender(); }).catch(function (e) { err(e.message); });
      }
      if (id === 'hdhr') return addCatalogList({ type: 'hdhr', name: name || 'TDT (antena)', server: srv }, 'canales de TDT agregados');
      if (id === 'tvh' || id === 'e2') { if (!srv) return err('Escribe la dirección'); return addCatalogList({ type: id, name: name || (id === 'tvh' ? 'Tvheadend' : 'Mi receptor'), server: srv, user: user, pass: pass }, 'canales agregados'); }
      if (id === 'cloudvid') { var u = v('sfUrl'); if (!/^https?:\/\//.test(u)) return err('Pega el enlace de la carpeta'); return addCatalogList({ type: 'cloudvid', name: name || 'Mis videos', url: u }, 'videos agregados'); }
      if (id === 'opds') {
        if (!srv) return err('Escribe la dirección');
        var feed = OK === 'kavita' ? srv : OK === 'komga' ? (/\/opds/.test(srv) ? srv : srv + '/opds/v1.2/catalog') : (/\/opds/.test(srv) ? srv : srv + '/opds');
        var bl = { type: 'books', name: name || (OK === 'komga' ? 'Komga' : OK === 'kavita' ? 'Kavita' : 'Calibre'), links: [feed] }; if (user) { bl.user = user; bl.pass = pass; }
        err('Leyendo tu biblioteca…');
        return MV.addList(bl).then(function () {
          var cur = (MV.S.lists || []).filter(function (x) { return x.id === bl.id; })[0] || bl;
          if (cur.error || !cur.count) { MV.removeList(bl.id); return err(cur.error || 'No encontré libros (revisa la dirección, el usuario y que OPDS esté activado)'); }
          MV.closeModal(true); MV.toast(cur.count + ' libros y cómics · están en Utilidades › Lectura', 6000);
        }).catch(function (e) { err(e.message); });
      }
      if (id === 'smb' || id === 'ftp' || id === 'dav') {
        var raw = v('sfSrv'); if (!raw) return err('Escribe la dirección');
        if (!window.Android || !Android.netList) return err('Actualiza la app para usar carpetas de red');
        var nl = { type: id, name: name || ({ smb: 'Mi computador', ftp: 'Mi FTP', dav: 'Mi nube' })[id], user: user, pass: pass };
        if (id === 'dav') nl.server = base(raw);
        else { nl.secure = /^ftps:/i.test(raw); nl.server = raw.replace(/^[a-z]+:\/\//i, '').replace(/\/+$/, ''); var hp = /^(.*):(\d+)$/.exec(nl.server); if (hp && id === 'ftp') { nl.server = hp[1]; nl.port = +hp[2]; } }
        return pickOpen({ kind: id, l: nl, stack: [{ id: '/', name: nl.name }] });
      }
      if (id === 'subsonic' || id === 'abs') {
        if (!srv || !user) return err('Completa la dirección y el usuario');
        var sv = { id: 'ms' + Date.now().toString(36), kind: id, name: name || (id === 'abs' ? 'Audiobookshelf' : 'Mi música'), server: srv, user: user };
        err('Conectando…');
        var job = id === 'abs'
          ? MV.postJson(srv + '/login', { username: user, password: pass }).then(function (j) { if (!j.user || !j.user.token) throw new Error('Audiobookshelf no aceptó el inicio de sesión'); sv.token = j.user.token; })
          : (sv.pass = pass, subGet(sv, 'ping'));
        return job.then(function () {
          saveSrvs(srvs().concat([sv])); MS.sel = sv.id; MV.closeModal(true); MV.toast('Conectado: está en Música › Mis servidores', 5000);
        }).catch(function (e) { err(e.message || 'No se pudo conectar'); });
      }
    },
    pkSrv: function (i) { var x = PK.servers[+i]; pickOpen({ kind: 'dlna', l: { type: 'dlna', name: x.name, control: x.control }, stack: [{ id: '0', name: x.name }] }); },
    pkIn: function (i) { var d = PK.items[+i]; PK.stack.push({ id: PK.kind === 'dlna' ? d.id : d.path, name: d.name }); pickLoad(); },
    pkUp: function () { if (PK && PK.stack && PK.stack.length > 1) { PK.stack.pop(); pickLoad(); } else MV.sourcesDialog(); },
    pkUse: function (what) {
      var cur = PK.stack[PK.stack.length - 1], l = Object.assign({}, PK.l), nm = PK.stack.length > 1 ? cur.name : l.name;
      if (PK.kind === 'dlna') l.root = cur.id; else l.path = cur.id;
      if (what === 'music') {
        var sv = Object.assign(l, { id: 'ms' + Date.now().toString(36), kind: PK.kind === 'dlna' ? 'dlna' : 'net', netKind: PK.kind, name: nm });
        if (sv.kind === 'net') sv.type = PK.kind;
        saveSrvs(srvs().concat([sv])); MS.sel = sv.id; MV.closeModal(true); MV.toast('Listo: tu música está en Música › Mis servidores', 5000); return;
      }
      l.name = nm; err('Buscando videos (puede tardar si son muchas carpetas)…');
      addCatalogList(l, 'películas y series agregadas');
    },
    msSel: function (id) { MS.sel = id; MV.rerender(); },
    msFindAlb: function (arg) { var p = String(arg).split('|'); MS.sel = p[0]; MV.ACT.msPlay(p[1]); },
    msDel: function (id) { var sv = srvs().filter(function (x) { return x.id === id; })[0]; if (!sv) return;
      MV.confirm('¿Quitar ' + sv.name + '?', 'Deja de aparecer en Música. Tu servidor no cambia.', 'Quitar').then(function (ok) { if (!ok) return; saveSrvs(srvs().filter(function (x) { return x.id !== id; })); MS.sel = null; MV.rerender(); }); },
    msPlay: function (i) {
      var sv = srvs().filter(function (x) { return x.id === MS.sel; })[0], d = sv && MS.data[sv.id], al = d && d.albums[+i]; if (!al) return;
      MV.toast('Abriendo ' + al.name + '…', 1500);
      tracksOf(sv, al).then(function (t) { if (!t.length) return MV.toast('No encontré pistas'); MV.audio.shuffle(false); MV.audio.play(t, 0); }, function (e) { MV.toast(e.message || 'No se pudo abrir', 5000); });
    }
  });
})();
