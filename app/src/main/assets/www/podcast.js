/* MiVibra TV · MiVibra Podcast.
   Cada usuario crea su pódcast y graba capítulos en un estudio con su avatar de MiVibra Movimiento (movimiento/podcast).
   Para invitar a alguien comparte su código: el invitado entra al mismo estudio desde su equipo, se escuchan en vivo y el
   anfitrión graba la sesión. Al terminar, el audio se sube a Firebase Storage (podcasts/{uid}/…) y el capítulo queda en
   Firestore para todos:
     (el audio va como nota de voz en el grupo público de Telegram que configura el superadministrador)
     podcasts/{uid}        → { uid, name, desc, owner, at, n }        (un pódcast por usuario)
     podcastEps/{id}       → { uid, showName, title, desc, url, path, dur, guests, at }  (capítulos, se publican de una vez) */
(function () {
  'use strict';
  var MV = window.MV;
  if (!MV || !MV.VIEWS) return;
  var esc = MV.esc || function (s) { return String(s); };
  var ST = { shows: null, eps: null, err: '', open: null, loading: false, at: 0 };

  function fs() { return MV.sync && MV.sync.configured() ? MV.sync.load().then(function (f) { return f.firestore(); }) : Promise.reject(new Error('Inicia sesión con tu cuenta de MiVibra')); }
  function me() { return MV.sync && MV.sync.user; }
  function myName() { var u = me(); var p = MV.profile && MV.profile(); return String((p && p.name) || (u && (u.displayName || String(u.email || '').split('@')[0])) || 'Tú').slice(0, 30); }
  // Firebase Storage se carga solo cuando hace falta
  var stP = null;
  function storage() {
    if (stP) return stP;
    stP = MV.sync.load().then(function (f) {
      if (f.storage) return f.storage();
      return new Promise(function (res, rej) {
        var s = document.createElement('script'); s.src = 'https://www.gstatic.com/firebasejs/10.12.2/firebase-storage-compat.js';
        s.onload = function () { try { res(f.storage()); } catch (e) { rej(e); } }; s.onerror = function () { stP = null; rej(new Error('Sin conexión con Firebase')); };
        document.head.appendChild(s);
      });
    });
    return stP;
  }

  // ---------- Datos ----------
  function load(force) {
    if (ST.loading || (!force && ST.eps && Date.now() - ST.at < 60000)) return;
    ST.loading = true; ST.err = '';
    fs().then(function (d) {
      return Promise.all([
        d.collection('podcasts').orderBy('at', 'desc').limit(60).get(),
        d.collection('podcastEps').orderBy('at', 'desc').limit(120).get()
      ]);
    }).then(function (r) {
      ST.shows = r[0].docs.map(function (x) { return x.data(); });
      ST.eps = r[1].docs.map(function (x) { var o = x.data(); o.id = x.id; return o; });
      ST.at = Date.now();
    }).catch(function (e) {
      ST.err = /permission/i.test(String(e && (e.code || e.message))) ? 'Falta publicar las reglas nuevas de Firestore (firestore.rules) para MiVibra Podcast.' : (e && e.message) || 'No se pudo cargar';
      ST.shows = ST.shows || []; ST.eps = ST.eps || [];
    }).then(function () { ST.loading = false; if (MV.viewName && MV.viewName() === 'podcast') MV.rerender(); });
  }
  function myShow() { var u = me(); return u && ST.shows ? ST.shows.filter(function (s) { return s.uid === u.uid; })[0] : null; }
  function fmtDur(s) { s = Math.round(s || 0); var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h ? h + ' h ' + m + ' min' : m ? m + ' min' : s + ' s'; }
  function ago(t) { var d = Math.round((Date.now() - (t || 0)) / 864e5); return d <= 0 ? 'Hoy' : d === 1 ? 'Ayer' : d < 30 ? 'Hace ' + d + ' días' : new Date(t).toLocaleDateString('es'); }
  function cover(name, big) {
    var ini = String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w.charAt(0).toUpperCase(); }).join('');
    return '<span class="pc-cov' + (big ? ' big' : '') + '" style="--h:' + MV.hue(name || '?') + '"><i>' + (window.MVD && MVD.ICON && MVD.ICON.mic ? MVD.ICON.mic : '🎙') + '</i><b>' + esc(ini) + '</b></span>';
  }
  function track(e) { return { kind: 'music', title: e.title, artist: e.showName || '', sub: [e.showName, fmtDur(e.dur)].filter(Boolean).join(' · '), art: '', url: e.url, src: function () { return epSrc(e.url); } }; }

  // ---------- Pantalla ----------
  MV.VIEWS.podcast = function () {
    var top = MV.topHtml ? MV.topHtml('MiVibra Podcast', '') : '<h1>MiVibra Podcast</h1>';
    var tabs = '<div class="chips">' + [['mv', 'Comunidad MiVibra'], ['rss', 'Pódcast'], ['lv', 'Audiolibros gratis']].map(function (t) { return '<button class="chip f' + (TAB === t[0] ? ' on' : '') + '" data-act="pcTab" data-arg="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div>';
    if (TAB === 'rss') return top + tabs + rssView();
    if (TAB === 'lv') return top + tabs + lvView();
    if (!me()) return top + tabs + '<div class="empty glass"><h2>Comunidad MiVibra</h2><p class="muted">Inicia sesión con tu cuenta de MiVibra para escuchar y crear pódcast con tu avatar. Los pódcast y audiolibros gratis funcionan sin sesión.</p></div>';
    load();
    var mine = myShow(), open = ST.open;
    var h = top + tabs + '<div class="pc-actions">' +
      (mine ? '<button class="btn f" data-act="pcRecord">🎙 Grabar un capítulo</button>' : '<button class="btn f" data-act="pcCreate">＋ Crear mi pódcast</button>') +
      '<button class="btn ghost f" data-act="pcJoin">Unirme con código</button>' + (MV.acct && MV.acct.isAdmin && MV.acct.isAdmin() ? '<button class="btn ghost f" data-act="pcTgCfg">⚙ Grupo de Telegram' + (tgGroup() ? ': @' + esc(tgGroup()) : '') + '</button>' : '') + '</div>' +
      (ST.err ? '<p class="muted" style="color:#ff8a80">' + esc(ST.err) + '</p>' : '');
    if (!ST.eps) return h + '<p class="muted">Cargando…</p>';
    if (open) {
      var sh = ST.shows.filter(function (s) { return s.uid === open; })[0] || { name: 'Pódcast', uid: open };
      var eps = ST.eps.filter(function (e) { return e.uid === open; });
      return h + '<button class="btn ghost sm f" data-act="pcOpen" data-arg="">← Todos los pódcast</button>' +
        '<div class="pc-head">' + cover(sh.name, true) + '<div><h2>' + esc(sh.name) + '</h2><p class="muted">' + esc(sh.desc || '') + '</p><p class="muted">De ' + esc(sh.owner || '') + ' · ' + eps.length + (eps.length === 1 ? ' capítulo' : ' capítulos') + '</p>' +
        (eps.length ? '<button class="btn sm f" data-act="pcPlay" data-arg="show:' + esc(open) + '">▶ Escuchar desde el más nuevo</button>' : '') + '</div></div>' +
        (eps.length ? '<div class="tracks">' + eps.map(epRow).join('') + '</div>' : '<p class="muted">Todavía no tiene capítulos.</p>');
    }
    var withEps = ST.shows.filter(function (s) { return ST.eps.some(function (e) { return e.uid === s.uid; }); });
    return h +
      (mine ? '<h3 class="mu-sec">Mi pódcast</h3><button class="pc-mine glass f" data-act="pcOpen" data-arg="' + esc(mine.uid) + '">' + cover(mine.name) + '<div><b>' + esc(mine.name) + '</b><span>' + (mine.n || 0) + ' capítulos · toca para verlos</span></div></button>' : '') +
      (withEps.length ? '<h3 class="mu-sec">Pódcast</h3><div class="mu-grid">' + withEps.map(function (s) {
        return '<button class="mu-card f" data-act="pcOpen" data-arg="' + esc(s.uid) + '">' + cover(s.name) + '<b>' + esc(s.name) + '</b><small>' + esc(s.owner || '') + '</small></button>';
      }).join('') + '</div>' : '') +
      '<h3 class="mu-sec">Capítulos nuevos</h3>' +
      (ST.eps.length ? '<div class="tracks">' + ST.eps.slice(0, 40).map(epRow).join('') + '</div>' : '<div class="empty glass"><p class="muted">Aún no hay capítulos. Crea tu pódcast y graba el primero con tu avatar en el estudio.</p></div>');
  };
  var TAB = 'mv';

  // ---------- Pódcast públicos (RSS) y audiolibros de LibriVox ----------
  var RS = { q: '', res: null, busy: false, feed: null, eps: null, err: '' };
  function follows() { return MV.load('podFollow', []) || []; }
  function txt(el, sel) { var x = el.getElementsByTagName(sel)[0]; return x ? (x.textContent || '').trim() : ''; }
  function attr(el, sel, a) { var x = el.getElementsByTagName(sel)[0]; return x ? x.getAttribute(a) || '' : ''; }
  function durS(d) { if (!d) return 0; if (/^\d+$/.test(d)) return +d; var p = d.split(':').map(Number); return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p.length === 2 ? p[0] * 60 + p[1] : 0; }
  /** Lee un feed RSS (pódcast o audiolibro): capítulos con su audio */
  function readFeed(url) {
    return MV.getText(url).then(function (t) {
      var x = new DOMParser().parseFromString(t, 'text/xml'), ch = x.getElementsByTagName('channel')[0];
      if (!ch) throw new Error('No es un feed de pódcast');
      var art = attr(ch, 'itunes:image', 'href') || txt(ch.getElementsByTagName('image')[0] || ch, 'url');
      var items = [].slice.call(x.getElementsByTagName('item')).map(function (it) {
        return { title: txt(it, 'title'), url: attr(it, 'enclosure', 'url'), dur: durS(txt(it, 'itunes:duration')), at: Date.parse(txt(it, 'pubDate')) || 0, desc: txt(it, 'description').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 400), art: attr(it, 'itunes:image', 'href') || art };
      }).filter(function (e) { return e.url; });
      return { title: txt(ch, 'title'), author: txt(ch, 'itunes:author'), desc: txt(ch, 'description').replace(/<[^>]+>/g, ' ').slice(0, 500), art: art, eps: items };
    });
  }
  function feedTrack(f, e) { return { kind: 'music', title: e.title, artist: f.title || '', sub: [f.title, e.dur ? fmtDur(e.dur) : ''].filter(Boolean).join(' · '), art: e.art || f.art || '', url: e.url }; }
  function feedView(back) {
    var f = RS.feed, fol = follows().some(function (x) { return x.feed === f.url; });
    return '<button class="btn ghost sm f" data-act="' + back + '">← Volver</button>' +
      '<div class="pc-head">' + (f.art ? '<img class="pc-img" src="' + esc(f.art) + '" alt="" onerror="this.remove()">' : cover(f.title, true)) + '<div><h2>' + esc(f.title || '') + '</h2><p class="muted">' + esc(f.author || '') + '</p>' +
      (f.eps ? '<div class="btns" style="margin:6px 0 0">' + (f.eps.length ? '<button class="btn sm f" data-act="rsPlay" data-arg="' + (f.book ? '0' : 'new') + '">▶ ' + (f.book ? 'Escuchar desde el capítulo 1' : 'Escuchar el más nuevo') + '</button>' : '') +
        (f.book ? '' : '<button class="btn ghost sm f" data-act="rsFollow">' + (fol ? '✓ Siguiendo' : '＋ Seguir') + '</button>') + '</div>' : '') + '</div></div>' +
      (f.desc ? '<p class="muted clamp">' + esc(f.desc) + '</p>' : '') +
      (!f.eps ? '<p class="muted">Cargando capítulos…</p>' : f.err ? '<p class="muted">' + esc(f.err) + '</p>' : '<div class="tracks">' + f.eps.slice(0, 300).map(function (e, i) {
        return '<div class="mu-row"><button class="track f" data-act="rsPlay" data-arg="' + i + '"><div class="art" style="--h:' + MV.hue(f.title || '') + '">' + (e.art ? '<img loading="lazy" src="' + esc(e.art) + '" alt="" onerror="this.remove()">' : '') + '</div><div class="t"><b>' + esc(e.title) + '</b><span>' + esc([e.dur ? fmtDur(e.dur) : '', e.at && !f.book ? ago(e.at) : ''].filter(Boolean).join(' · ')) + '</span></div></button></div>';
      }).join('') + '</div>');
  }
  function openFeed(f) {
    RS.feed = { url: f.feed, title: f.title, author: f.author, art: f.art, book: !!f.book, eps: null }; MV.rerender();
    readFeed(f.feed).then(function (d) { if (!RS.feed || RS.feed.url !== f.feed) return; RS.feed.eps = f.book ? d.eps : d.eps.sort(function (a, b) { return b.at - a.at; }); RS.feed.desc = f.desc || d.desc; if (!RS.feed.art) RS.feed.art = d.art; if (!RS.feed.title) RS.feed.title = d.title; MV.rerender(); },
      function (e) { if (RS.feed) { RS.feed.eps = []; RS.feed.err = 'No se pudo abrir: ' + (e.message || ''); MV.rerender(); } });
  }
  function rssView() {
    if (RS.feed && !RS.feed.book) return feedView('rsBack');
    var fl = follows();
    return '<div class="booksearch" style="margin:0 0 14px"><input class="in f" id="rsQ" value="' + esc(RS.q) + '" placeholder="Busca un pódcast o pega su enlace RSS" autocomplete="off" enterkeyhint="search"></div>' +
      (fl.length ? '<h3 class="mu-sec">Siguiendo</h3><div class="mu-grid">' + fl.map(function (f, i) { return card(f, 'rsOpenF', i); }).join('') + '</div>' : '<p class="muted">Busca tus pódcast favoritos (los mismos de Spotify y Apple Podcasts) y síguelos para tenerlos aquí.</p>') +
      (RS.busy ? '<p class="muted">Buscando…</p>' : RS.res ? '<h3 class="mu-sec">Resultados</h3>' + (RS.res.length ? '<div class="mu-grid">' + RS.res.map(function (f, i) { return card(f, 'rsOpenR', i); }).join('') + '</div>' : '<p class="muted">No encontré pódcast con ese nombre.</p>') : '');
  }
  function card(f, act, i) { return '<button class="mu-card f" data-act="' + act + '" data-arg="' + i + '"><span class="mu-cov" style="--h:' + MV.hue(f.title || '') + '">' + (f.art ? '<img loading="lazy" src="' + esc(f.art) + '" alt="" onerror="this.remove()">' : '<i>♪</i>') + '</span><b>' + esc(f.title || '') + '</b><small>' + esc(f.author || '') + '</small></button>'; }
  function rsSearch(q) {
    RS.q = q; if (!q) { RS.res = null; return MV.rerender(); }
    if (/^https?:\/\//.test(q)) return openFeed({ feed: q });
    RS.busy = true; MV.rerender();
    MV.getSmallJSON('https://itunes.apple.com/search?media=podcast&limit=30&country=co&term=' + encodeURIComponent(q)).then(function (j) {
      RS.res = (j.results || []).filter(function (r) { return r.feedUrl; }).map(function (r) { return { feed: r.feedUrl, title: r.collectionName, author: r.artistName, art: r.artworkUrl600 || r.artworkUrl100 || '' }; });
    }, function () { RS.res = []; }).then(function () { RS.busy = false; MV.rerender(); });
  }

  // LibriVox: audiolibros de dominio público, leídos por voluntarios (muchos en español)
  var LV = { q: '', res: null, busy: false, es: null };
  function lvBooks(url) {
    return MV.getSmallJSON(url).then(function (j) {
      return (j.books || []).filter(function (b) { return b.url_rss; }).map(function (b) {
        var ia = String(b.url_iarchive || '').split('/details/')[1] || '';
        return { feed: b.url_rss.replace(/^http:/, 'https:'), title: b.title, author: (b.authors || []).map(function (a) { return [a.first_name, a.last_name].filter(Boolean).join(' '); }).join(', '), art: ia ? 'https://archive.org/services/img/' + ia : '', lang: b.language, desc: String(b.description || '').replace(/<[^>]+>/g, ' ').slice(0, 500), time: b.totaltime || '', book: true };
      });
    });
  }
  function lvView() {
    if (RS.feed && RS.feed.book) return feedView('lvBack');
    if (!LV.es) { LV.es = []; lvBooks('https://librivox.org/api/feed/audiobooks/?format=json&limit=60&language=Spanish').then(function (l) { LV.es = l.filter(function (b) { return /span|espa/i.test(b.lang || ''); }); if (!LV.es.length) LV.es = l; LV.err = ''; MV.rerender(); }, function () { LV.err = 'No se pudo conectar con LibriVox. Revisa internet e intenta otra vez.'; MV.rerender(); }); }
    return '<div class="booksearch" style="margin:0 0 14px"><input class="in f" id="lvQ" value="' + esc(LV.q) + '" placeholder="Busca por título (por ejemplo: Don Quijote)" autocomplete="off" enterkeyhint="search"></div>' +
      '<p class="muted" style="margin:-4px 0 12px">Audiolibros de dominio público de LibriVox, leídos por voluntarios.</p>' +
      (LV.busy ? '<p class="muted">Buscando…</p>' : LV.res ? '<h3 class="mu-sec">Resultados</h3>' + (LV.res.length ? '<div class="mu-grid">' + LV.res.map(function (f, i) { return card(f, 'lvOpenR', i); }).join('') + '</div>' : '<p class="muted">No encontré audiolibros con ese título.</p>') : '') +
      (LV.err && !(LV.es && LV.es.length) ? '<p class="muted">' + esc(LV.err) + ' <button class="btn ghost sm f" data-act="lvRetry">Reintentar</button></p>' : '') +
      (LV.es && LV.es.length ? '<h3 class="mu-sec">En español</h3><div class="mu-grid">' + LV.es.map(function (f, i) { return card(f, 'lvOpenE', i); }).join('') + '</div>' : (LV.err ? '' : '<p class="muted">Cargando audiolibros…</p>'));
  }
  function lvSearch(q) {
    LV.q = q; if (!q) { LV.res = null; return MV.rerender(); }
    LV.busy = true; MV.rerender();
    lvBooks('https://librivox.org/api/feed/audiobooks/?format=json&limit=40&title=' + encodeURIComponent('^' + q)).then(function (l) { LV.res = l; }, function () { LV.res = []; }).then(function () { LV.busy = false; MV.rerender(); });
  }
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter') return; var t = e.target; if (!t) return;
    if (t.id === 'rsQ') { e.preventDefault(); rsSearch(t.value.trim()); } else if (t.id === 'lvQ') { e.preventDefault(); lvSearch(t.value.trim()); }
  }, true);

  function epRow(e) {
    var u = me(), mineEp = u && (e.uid === u.uid || (MV.acct && MV.acct.isAdmin && MV.acct.isAdmin()));
    return '<div class="mu-row"><button class="track f" data-act="pcPlay" data-arg="' + esc(e.id) + '">' + '<div class="art" style="--h:' + MV.hue(e.showName || '') + '"></div><div class="t"><b>' + esc(e.title) + '</b><span>' + esc([e.showName, fmtDur(e.dur), ago(e.at)].concat(e.guests && e.guests.length ? ['con ' + e.guests.join(', ')] : []).join(' · ')) + '</span></div></button>' +
      (mineEp ? '<button class="td-del f" data-act="pcDel" data-arg="' + esc(e.id) + '" aria-label="Borrar capítulo">✕</button>' : '') + '</div>';
  }

  // ---------- Grabar e invitar ----------
  var ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  function newCode() { var s = ''; for (var i = 0; i < 6; i++) s += ALPHA.charAt(Math.floor(Math.random() * ALPHA.length)); return s; }
  function studio(code, seat, show) {
    if (!MV.mvOpen) return MV.toast('Falta MiVibra Movimiento en esta versión');
    MV.mvOpen('podcast/?pod=' + code + '&seat=' + seat + '&me=' + encodeURIComponent(myName()) + '&show=' + encodeURIComponent(show || 'MiVibra Podcast'));
  }

  // El estudio terminó una grabación: se guarda por si acaso y se pide título para publicarla
  var PEND = null;
  MV.podcastIncoming = function (d) {
    PEND = { blob: new Blob([d.audio], { type: d.mime || 'audio/webm' }), mime: d.mime || 'audio/webm', dur: d.dur || 0, guests: d.guests || [], show: d.show || '' };
    try { MV.idbSet('podPend', { audio: d.audio, mime: PEND.mime, dur: PEND.dur, guests: PEND.guests, show: PEND.show, at: Date.now() }); } catch (e) {}
    if (MV.mvFrame && MV.mvFrame.open()) MV.mvFrame.close();
    setTimeout(publishForm, 300);
  };
  function publishForm() {
    if (!PEND) return;
    var n = ((myShow() || {}).n || 0) + 1;
    MV.modal('<h2>Publicar capítulo</h2><p class="muted">Duración: ' + fmtDur(PEND.dur) + (PEND.guests.length ? ' · con ' + esc(PEND.guests.join(', ')) : '') + '</p>' +
      '<label class="lbl">Título</label><input class="in f" id="pcT" value="Capítulo ' + n + '" maxlength="90">' +
      '<label class="lbl">Descripción (opcional)</label><textarea class="in f" id="pcD" rows="3" maxlength="600" placeholder="De qué hablaron"></textarea>' +
      '<div class="btns"><button class="btn f" data-act="pcPublish">Publicar</button><button class="btn ghost f" data-act="pcListen">▶ Escuchar antes</button><button class="btn ghost f" data-act="pcDiscard">Descartar</button></div>');
  }
  // Al abrir: una grabación que no alcanzó a publicarse
  setTimeout(function () {
    MV.idbGet('podPend').then(function (p) { if (!p || !p.audio || PEND) return; PEND = { blob: new Blob([p.audio], { type: p.mime }), mime: p.mime, dur: p.dur, guests: p.guests || [], show: p.show || '' };
      MV.toast('Tienes un capítulo grabado sin publicar: entra a MiVibra Podcast', 6000); }).catch(function () {});
  }, 8000);

  // ---------- Los capítulos se guardan como notas de voz en un grupo público de Telegram ----------
  // Quien publica inicia sesión con su Telegram; quien escucha no necesita Telegram (se reproduce desde t.me).
  function tgGroup() { var c = MV.acct && MV.acct.config; return (c && c.podcastTg) || ''; }
  function blobB64(blob) { return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(String(r.result).split(',')[1] || ''); }; r.onerror = rej; r.readAsDataURL(blob); }); }
  function writeChunks(name, blob, onP) {
    var A = window.Android, CH = 768 * 1024, n = Math.ceil(blob.size / CH), i = 0;
    function next() {
      if (i >= n) return Promise.resolve();
      return blobB64(blob.slice(i * CH, (i + 1) * CH)).then(function (b) { if (!A.podChunk(name, b, i === 0)) throw new Error('No se pudo guardar la grabación'); i++; if (onP) onP(Math.round(i * 100 / n)); return next(); });
    }
    return next();
  }
  function upload(title, desc) {
    var u = me(); if (!u || !PEND) return;
    var A = window.Android, grp = tgGroup();
    if (!(A && A.podPublishTg)) return MV.toast('Para publicar usa la app instalada en el celular (Android)', 5000);
    if (!grp) return MV.toast('Falta el grupo de Telegram de MiVibra Podcast: el superadministrador lo configura en MiVibra Podcast › ⚙', 6000);
    var p = PEND, id = 'ep' + Date.now().toString(36), ext = /mp4/.test(p.mime) ? 'm4a' : /ogg/.test(p.mime) ? 'ogg' : 'webm';
    var show = myShow() || { name: p.show || 'Mi pódcast' };
    MV.closeModal(true);
    (MV.tgReady ? MV.tgReady() : Promise.resolve(false)).then(function (ok) {
      if (!ok) { MV.toast('Para publicar inicia sesión con tu Telegram (la grabación quedó guardada; vuelve a MiVibra Podcast para publicarla)', 7000); return; }
      var task = MV.bg ? MV.bg.start('Podcast: ' + title) : null;
      if (task) task.set('Preparando el capítulo…');
      return writeChunks(id + '.' + ext, p.blob, function (pc) { if (task) task.set('Preparando el capítulo: ' + pc + '%'); }).then(function () {
        if (task) task.set('Subiendo a Telegram…');
        var cap = show.name + ' · ' + title + (p.guests.length ? ' (con ' + p.guests.join(', ') + ')' : '') + (desc ? '\n\n' + desc : '');
        return MV.call('podPublishTg', [JSON.stringify({ name: id + '.' + ext, group: grp, dur: p.dur, caption: cap })], function (pc) { if (task && pc >= 0) task.set('Subiendo a Telegram: ' + pc + '%'); });
      }).then(function (r) {
        var url = r.link || ('https://t.me/' + r.username + '/' + Math.round(r.id / 1048576));
        return fs().then(function (d) {
          var b = d.batch();
          b.set(d.collection('podcastEps').doc(id), { uid: u.uid, showName: show.name, title: title.slice(0, 90), desc: desc.slice(0, 600), url: url, path: '', dur: p.dur, guests: p.guests.slice(0, 4), at: Date.now() });
          b.set(d.collection('podcasts').doc(u.uid), { uid: u.uid, name: show.name, desc: show.desc || '', owner: show.owner || myName(), at: Date.now(), n: (show.n || 0) + 1 }, { merge: true });
          return b.commit();
        });
      }).then(function () {
        PEND = null; MV.idbSet('podPend', null);
        if (task) task.done('Capítulo publicado: ' + title); else MV.toast('Capítulo publicado', 4000);
        load(true);
      }).catch(function (e) {
        if (task) task.done();
        MV.toast('No se pudo publicar: ' + ((e && e.message) || '') + ' (la grabación quedó guardada en este equipo)', 8000);
      });
    });
  }
  /** Audio de un capítulo: si está en Telegram, se saca el enlace del audio de la página pública (sin sesión) */
  function epSrc(url) {
    if (!/^https?:\/\/t\.me\//.test(url || '')) return Promise.resolve(url);
    return MV.getText(url.split('?')[0] + '?embed=1&mode=tme').then(function (h) {
      var m = String(h).match(/<audio[^>]+src="([^"]+)"/) || String(h).match(/data-src="(https:\/\/[^"]+\.(?:ogg|oga|mp3|m4a)[^"]*)"/);
      if (!m) throw new Error('No se pudo abrir el capítulo en Telegram');
      return m[1].replace(/&amp;/g, '&');
    });
  }

  Object.assign(MV.ACT, {
    pcTgCfg: function () {
      MV.prompt('Grupo de Telegram de MiVibra Podcast', 'Nombre público del grupo (por ejemplo: mivibrapodcast). Debe ser un grupo público donde cualquiera pueda escribir.', tgGroup()).then(function (v) {
        if (v == null) return; v = String(v).trim().replace(/^@/, '').replace(/^(https?:\/\/)?t\.me\//, '').split('/')[0];
        if (v && !/^[A-Za-z0-9_]{5,32}$/.test(v)) return MV.toast('Ese nombre no es válido (letras, números y _ ; mínimo 5)');
        MV.acct.push({ podcastTg: v }).then(function () { if (MV.acct.config) MV.acct.config.podcastTg = v; MV.toast(v ? 'Listo: los capítulos se publican en @' + v : 'Grupo quitado', 4000); MV.rerender(); });
      });
    },
    pcTab: function (t) { TAB = t; RS.feed = null; MV.rerender(); },
    rsBack: function () { RS.feed = null; MV.rerender(); },
    lvRetry: function () { LV.es = null; LV.err = ''; MV.rerender(); },
    lvBack: function () { RS.feed = null; MV.rerender(); },
    rsOpenF: function (i) { var f = follows()[+i]; if (f) openFeed(f); },
    rsOpenR: function (i) { var f = RS.res && RS.res[+i]; if (f) openFeed(f); },
    lvOpenR: function (i) { var f = LV.res && LV.res[+i]; if (f) openFeed(f); },
    lvOpenE: function (i) { var f = LV.es && LV.es[+i]; if (f) openFeed(f); },
    rsFollow: function () {
      var f = RS.feed; if (!f) return; var l = follows(), on = l.some(function (x) { return x.feed === f.url; });
      l = l.filter(function (x) { return x.feed !== f.url; }); if (!on) l.unshift({ feed: f.url, title: f.title, author: f.author, art: f.art });
      MV.save('podFollow', l); MV.toast(on ? 'Dejaste de seguirlo' : 'Siguiendo: ' + f.title, 3000); MV.rerender();
    },
    rsPlay: function (arg) {
      var f = RS.feed; if (!f || !f.eps || !f.eps.length || !MV.audio) return;
      var list = f.book ? f.eps : f.eps, i = arg === 'new' ? 0 : Math.max(0, +arg || 0);
      if (MV.audio.shuffle) MV.audio.shuffle(false);
      // en audiolibros sigue en orden de capítulos; en pódcast, desde el que tocaste hacia los más viejos
      MV.audio.play(list.map(function (e) { return feedTrack(f, e); }), i);
    },
    pcOpen: function (uid) { ST.open = uid || null; MV.rerender(); },
    pcCreate: function () {
      MV.modal('<h2>Crear mi pódcast</h2><label class="lbl">Nombre</label><input class="in f" id="pcN" maxlength="60" placeholder="Charlas de la noche">' +
        '<label class="lbl">De qué trata (opcional)</label><textarea class="in f" id="pcS" rows="3" maxlength="300"></textarea>' +
        '<div class="btns"><button class="btn f" data-act="pcCreateGo">Crear</button><button class="btn ghost f" data-act="closeModal">Cancelar</button></div>');
    },
    pcCreateGo: function () {
      var n = (document.getElementById('pcN') || {}).value || '', s = (document.getElementById('pcS') || {}).value || '', u = me();
      n = n.trim(); if (!n) return MV.toast('Ponle un nombre a tu pódcast'); if (!u) return;
      fs().then(function (d) { return d.collection('podcasts').doc(u.uid).set({ uid: u.uid, name: n.slice(0, 60), desc: s.trim().slice(0, 300), owner: myName(), at: Date.now(), n: 0 }); })
        .then(function () { MV.closeModal(true); MV.toast('¡Listo! Ya puedes grabar tu primer capítulo', 4000); load(true); }, function (e) { MV.toast('No se pudo crear: ' + (e.message || ''), 6000); });
    },
    pcRecord: function () {
      var sh = myShow(); if (!sh) return MV.ACT.pcCreate();
      var code = newCode();
      MV.modal('<h2>Grabar en tu estudio</h2><p>Tu código para invitar:</p><p style="font:900 40px var(--ui,sans-serif);letter-spacing:.18em;margin:6px 0 10px">' + code + '</p>' +
        '<p class="muted">Compártelo con tu invitado: en MiVibra Podcast toca «Unirme con código» y lo escribe. Se escuchan en vivo y tú grabas. También puedes grabar solo.</p>' +
        '<div class="btns"><button class="btn f" data-act="pcGo" data-arg="' + code + '">Entrar al estudio</button><button class="btn ghost f" data-act="pcShare" data-arg="' + code + '">Compartir código</button><button class="btn ghost f" data-act="closeModal">Cancelar</button></div>');
    },
    pcGo: function (code) { var sh = myShow(); MV.closeModal(true); studio(code, 0, sh ? sh.name : ''); },
    pcShare: function (code) {
      var txt = 'Te invito a grabar en mi pódcast de MiVibra. Abre MiVibra Podcast, toca «Unirme con código» y escribe: ' + code;
      if (navigator.share) navigator.share({ text: txt }).catch(function () {});
      else if (navigator.clipboard) navigator.clipboard.writeText(txt).then(function () { MV.toast('Invitación copiada: pégala en WhatsApp', 3500); }, function () { MV.toast(txt, 8000); });
      else MV.toast(txt, 8000);
    },
    pcJoin: function () {
      MV.modal('<h2>Unirme a un pódcast</h2><p class="muted">Escribe el código que te compartió el anfitrión.</p><input class="in f" id="pcC" maxlength="6" placeholder="ABC234" style="text-transform:uppercase;letter-spacing:.2em;font-size:24px" autocomplete="off">' +
        '<div class="btns"><button class="btn f" data-act="pcJoinGo">Entrar al estudio</button><button class="btn ghost f" data-act="closeModal">Cancelar</button></div>');
    },
    pcJoinGo: function () {
      var c = String((document.getElementById('pcC') || {}).value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (!/^[A-HJ-NP-Z2-9]{6}$/.test(c)) return MV.toast('El código tiene 6 letras y números');
      MV.closeModal(true); studio(c, 1, '');
    },
    pcPublish: function () {
      var t = String((document.getElementById('pcT') || {}).value || '').trim(), d = String((document.getElementById('pcD') || {}).value || '').trim();
      if (!t) return MV.toast('Ponle un título al capítulo');
      if (!myShow()) { var u = me(); if (u) ST.shows = (ST.shows || []).concat([{ uid: u.uid, name: PEND && PEND.show || 'Mi pódcast', owner: myName(), n: 0 }]); }
      upload(t, d);
    },
    pcListen: function () { if (!PEND || !MV.audio) return; var u = URL.createObjectURL(PEND.blob); MV.audio.play([{ kind: 'music', title: 'Vista previa', artist: '', sub: 'Tu grabación', art: '', url: u }], 0); },
    pcDiscard: function () { MV.confirm('¿Descartar la grabación?', 'Se borra de este equipo y no se publica.', 'Descartar').then(function (ok) { if (!ok) return publishForm(); PEND = null; MV.idbSet('podPend', null); MV.closeModal(true); }); },
    pcPlay: function (arg) {
      if (!ST.eps || !MV.audio) return;
      var list = /^show:/.test(arg) ? ST.eps.filter(function (e) { return e.uid === arg.slice(5); }) : ST.open ? ST.eps.filter(function (e) { return e.uid === ST.open; }) : ST.eps;
      var i = Math.max(0, list.map(function (e) { return e.id; }).indexOf(arg));
      if (!list.length) return; MV.audio.shuffle && MV.audio.shuffle(false); MV.audio.play(list.map(track), i);
    },
    pcDel: function (id) {
      var e = (ST.eps || []).filter(function (x) { return x.id === id; })[0]; if (!e) return;
      MV.confirm('¿Borrar «' + e.title + '»?', 'Deja de estar disponible para todos.', 'Borrar').then(function (ok) {
        if (!ok) return;
        fs().then(function (d) { return d.collection('podcastEps').doc(id).delete(); })
          .then(function () { return e.path ? storage().then(function (st) { return st.ref(e.path).delete(); }).catch(function () {}) : null; })   // (los de Telegram se borran del grupo a mano)
          .then(function () { MV.toast('Capítulo borrado'); load(true); }, function (er) { MV.toast('No se pudo borrar: ' + (er.message || ''), 5000); });
      });
    }
  });
  // Si se vuelve con un capítulo pendiente, se ofrece publicarlo al entrar
  var oldView = MV.VIEWS.podcast;
  MV.VIEWS.podcast = function () { var h = oldView(); if (PEND && !document.querySelector('.modal')) setTimeout(publishForm, 400); return h; };

  var css = document.createElement('style');
  css.textContent = '.pc-actions{display:flex;gap:10px;flex-wrap:wrap;margin:0 0 16px}' +
    '.pc-cov{position:relative;aspect-ratio:1;width:100%;border-radius:14px;overflow:hidden;display:grid;place-items:center;background:linear-gradient(135deg,var(--h),rgba(0,0,0,.55));border:1px solid var(--line)}' +
    '.pc-cov i{position:absolute;left:10px;top:10px;width:26px;height:26px;opacity:.85}.pc-cov i svg{width:26px;height:26px}.pc-cov b{font:900 42px var(--ui,sans-serif);color:#fff;letter-spacing:.04em}' +
    '.pc-cov.big{width:140px;flex:none}.pc-head{display:flex;gap:16px;align-items:center;margin:12px 0 16px}.pc-head h2{margin:0 0 4px}' +
    '.pc-mine{display:flex;align-items:center;gap:14px;width:100%;padding:10px;border-radius:16px;border:1px solid var(--line);color:inherit;font:inherit;text-align:left;margin:0 0 18px;cursor:pointer}.pc-mine .pc-cov{width:72px;flex:none}.pc-mine .pc-cov b{font-size:24px}.pc-mine b{display:block;font-size:17px}.pc-mine span{font-size:13px;opacity:.8}' +
    '.lbl{display:block;font-size:13px;opacity:.8;margin:10px 0 4px}.pc-img{width:140px;height:140px;border-radius:14px;object-fit:cover;flex:none}';
  document.head.appendChild(css);
})();
