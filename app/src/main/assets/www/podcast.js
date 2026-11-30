/* MiVibra TV · MiVibra Podcast.
   Cada usuario crea su pódcast y graba capítulos en un estudio con su avatar de MiVibra Movimiento (movimiento/podcast).
   Para invitar a alguien comparte su código: el invitado entra al mismo estudio desde su equipo, se escuchan en vivo y el
   anfitrión graba la sesión. Al terminar, el audio se sube a Firebase Storage (podcasts/{uid}/…) y el capítulo queda en
   Firestore para todos:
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
  function track(e) { return { kind: 'music', title: e.title, artist: e.showName || '', sub: [e.showName, fmtDur(e.dur)].filter(Boolean).join(' · '), art: '', url: e.url }; }

  // ---------- Pantalla ----------
  MV.VIEWS.podcast = function () {
    var top = MV.topHtml ? MV.topHtml('MiVibra Podcast', '') : '<h1>MiVibra Podcast</h1>';
    if (!me()) return top + '<div class="empty glass"><h2>MiVibra Podcast</h2><p class="muted">Inicia sesión con tu cuenta de MiVibra para escuchar y crear pódcast.</p></div>';
    load();
    var mine = myShow(), open = ST.open;
    var h = top + '<div class="pc-actions">' +
      (mine ? '<button class="btn f" data-act="pcRecord">🎙 Grabar un capítulo</button>' : '<button class="btn f" data-act="pcCreate">＋ Crear mi pódcast</button>') +
      '<button class="btn ghost f" data-act="pcJoin">Unirme con código</button></div>' +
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

  function upload(title, desc) {
    var u = me(); if (!u || !PEND) return;
    var p = PEND, id = 'ep' + Date.now().toString(36), ext = /mp4/.test(p.mime) ? 'm4a' : /ogg/.test(p.mime) ? 'ogg' : 'webm';
    var path = 'podcasts/' + u.uid + '/' + id + '.' + ext, show = myShow() || { name: p.show || 'Mi pódcast' };
    var task = MV.bg ? MV.bg.start('Podcast: ' + title) : null;
    if (task) task.set('Subiendo capítulo…');
    MV.closeModal(true);
    return storage().then(function (st) {
      var ref = st.ref(path);
      return new Promise(function (res, rej) {
        var up = ref.put(p.blob, { contentType: p.mime.split(';')[0] });
        up.on('state_changed', function (s) { if (task) task.set('Subiendo capítulo: ' + Math.round(s.bytesTransferred * 100 / Math.max(1, s.totalBytes)) + '%'); }, rej, function () { ref.getDownloadURL().then(res, rej); });
      });
    }).then(function (url) {
      return fs().then(function (d) {
        var b = d.batch();
        b.set(d.collection('podcastEps').doc(id), { uid: u.uid, showName: show.name, title: title.slice(0, 90), desc: desc.slice(0, 600), url: url, path: path, dur: p.dur, guests: p.guests.slice(0, 4), at: Date.now() });
        b.set(d.collection('podcasts').doc(u.uid), { uid: u.uid, name: show.name, desc: show.desc || '', owner: show.owner || myName(), at: Date.now(), n: (show.n || 0) + 1 }, { merge: true });
        return b.commit();
      });
    }).then(function () {
      PEND = null; MV.idbSet('podPend', null);
      if (task) task.done('Capítulo publicado: ' + title); else MV.toast('Capítulo publicado', 4000);
      load(true);
    }).catch(function (e) {
      if (task) task.done();
      var m = String(e && (e.code || e.message) || '');
      MV.toast(/unauthorized|permission/i.test(m) ? 'Falta activar Firebase Storage y publicar storage.rules (la grabación quedó guardada en este equipo)' : /bucket|no default/i.test(m) ? 'Activa Firebase Storage en tu proyecto (la grabación quedó guardada en este equipo)' : 'No se pudo publicar: ' + m, 8000);
    });
  }

  Object.assign(MV.ACT, {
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
          .then(function () { return e.path ? storage().then(function (st) { return st.ref(e.path).delete(); }).catch(function () {}) : null; })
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
    '.lbl{display:block;font-size:13px;opacity:.8;margin:10px 0 4px}';
  document.head.appendChild(css);
})();
