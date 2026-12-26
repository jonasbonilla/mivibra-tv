/* MiVibra TV · Jugar en línea: partida rápida, salas con código, retos a amigos, ranking y reportes.
   Firebase solo empareja y guarda el ranking; la partida va directo entre los dos equipos (net.js en el juego). */
(function () {
  'use strict';
  var MV = window.MV;
  if (!MV || !MV.VIEWS) return;
  var esc = MV.esc || function (s) { return String(s); }, C = window.MV_CONFIG || {};
  // Juegos que ya se pueden jugar en línea (los demás van llegando)
  // sync: el juego sincroniza su estado (cada uno ve su propia imagen). stream: el anfitrión juega y le transmite al invitado,
  // cuyo celular o control llegan al juego como un segundo celular. rank: si el juego dice quién ganó (para el ranking).
  var GAMES = [
    { id: 'minigolf', name: 'Hoyo maestro', ruta: 'minigolf/', how: 'Por turnos', mode: 'sync', rank: 1 },
    { id: 'bolos', name: 'Chuza total', ruta: 'bolos/', how: 'Por turnos', mode: 'stream' },
    { id: 'dardos', name: 'Triple veinte', ruta: 'dardos/', how: '5 rondas', mode: 'stream', rank: 1 },
    { id: 'golf', name: 'Golfito de los cinco mundos', ruta: 'golf/', how: 'Por turnos', mode: 'stream', rank: 1 },
    { id: 'arco', name: 'Ojo de águila', ruta: 'arco/', how: 'Con viento', mode: 'stream', rank: 1 },
    { id: 'rc', name: 'Turbo RC', ruta: 'rc/', how: 'En tiempo real', mode: 'stream' },
    { id: 'carrera', name: 'Pista loca', ruta: 'carrera/', how: 'Poderes y trampas', mode: 'stream', rank: 1 },
    { id: 'tenis-cancha', name: 'Punto de quiebre', ruta: 'tenis-cancha/', how: 'En cancha', mode: 'stream', rank: 1 },
    { id: 'tenis', name: 'Furia de mesa', ruta: 'tenis/', how: 'Derecha y revés', mode: 'stream' },
    { id: 'boxeo', name: 'Último asalto', ruta: 'boxeo/', how: '3 asaltos', mode: 'stream', rank: 1 },
    { id: 'futbol', name: 'Noche de penales', ruta: 'futbol/', how: 'Penales', mode: 'stream' },
    { id: 'americano', name: 'Mariscal de campo', ruta: 'americano/', how: 'Reto del mariscal', mode: 'stream', rank: 1 },
    { id: 'beisbol', name: 'Fuera del parque', ruta: 'beisbol/', how: 'Derby de batazos', mode: 'stream', rank: 1 },
    { id: 'voley', name: 'Remate en la playa', ruta: 'voley/', how: '2 contra 2', mode: 'stream' },
    { id: 'vallas', name: 'Rompevallas', ruta: 'vallas/', how: 'Carrera', mode: 'stream', rank: 1 },
    { id: 'planos', name: 'Relámpago', ruta: 'planos/', how: 'Carrera', mode: 'stream', rank: 1 },
    { id: 'salto', name: 'Salto al infinito', ruta: 'salto/', how: '3 intentos', mode: 'stream', rank: 1 },
    { id: 'esqui', name: 'Descenso extremo', ruta: 'esqui/', how: 'Slalom', mode: 'stream', rank: 1 },
    { id: 'baile', name: 'Noche de neón', ruta: 'baile/', how: 'Tus canciones', mode: 'stream', rank: 1 }
  ];
  var SOON = [];
  var BASE = 'https://simank19.github.io/mivibra-tv/movimiento/';
  var ST = { game: 'minigolf', rank: null, rankAt: 0, mine: null, online: 0, friends: [], blocked: [], search: null, room: null };
  var PTS = { win: 25, tie: 5, loss: -10 };

  function user() { return MV.sync && MV.sync.user; }
  function ready() { return !!(user() && MV.acct && MV.acct.status === 'ok'); }
  function fs() { return MV.sync.load().then(function (fb) { return fb.firestore(); }); }
  function myName() { var p = MV.profile && MV.profile(); return String((p && p.name) || (user() && user().displayName) || 'Jugador').slice(0, 30); }
  function myAv() { var p = MV.profile && MV.profile(), a = p && p.avatar; return typeof a === 'string' && a.length < 300 && !/^data:/.test(a) ? a : ''; }
  function gameOf(id) { return GAMES.filter(function (g) { return g.id === id; })[0] || GAMES[0]; }
  function code6() { var A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', s = ''; for (var i = 0; i < 6; i++) s += A[Math.floor(Math.random() * A.length)]; return s; }
  function initial(n) { return String(n || '?').trim().charAt(0).toUpperCase(); }
  function hue(n) { return MV.hue ? MV.hue(n || '') : 200; }
  function avatar(n, size) { return '<span class="on-av" style="width:' + size + 'px;height:' + size + 'px;background:hsl(' + hue(n) + ',55%,45%)">' + esc(initial(n)) + '</span>'; }

  // ---------- Presencia, amigos y bloqueados ----------
  var presT = null;
  function presence(state) {
    if (!ready()) return;
    var u = user();
    fs().then(function (db) { return db.collection('presence').doc(u.uid).set({ uid: u.uid, name: myName(), av: myAv(), game: state === 'idle' ? '' : ST.game, state: state || 'lobby', at: Date.now() }); }).catch(function () {});
  }
  function loadSocial() {
    if (!ready()) return Promise.resolve();
    return fs().then(function (db) { return db.collection('social').doc(user().uid).get(); }).then(function (d) {
      var x = d.exists ? d.data() : {}; ST.friends = x.friends || []; ST.blocked = x.blocked || [];
    }).catch(function () {});
  }
  function saveSocial() { return fs().then(function (db) { return db.collection('social').doc(user().uid).set({ friends: ST.friends.slice(0, 200), blocked: ST.blocked.slice(0, 500) }); }); }
  function refreshLobby() {
    if (!ready()) return;
    fs().then(function (db) {
      var since = Date.now() - 120000;
      return db.collection('presence').where('at', '>', since).limit(300).get().then(function (q) {
        var on = {}; q.docs.forEach(function (d) { var x = d.data(); if (x.uid !== user().uid) on[x.uid] = x; });
        ST.online = Object.keys(on).length;
        ST.friendsOn = ST.friends.map(function (f) { return Object.assign({}, f, { on: on[f.uid] || null }); }).sort(function (a, b) { return (b.on ? 1 : 0) - (a.on ? 1 : 0); });
      });
    }).then(function () { if (MV.viewName && MV.viewName() === 'online' && !MV.modalOpen()) MV.rerender(); }).catch(function () {});
  }
  function loadRank(force) {
    if (!gameOf(ST.game).rank) { ST.rank = []; return; }
    if (!ready() || (!force && ST.rank && ST.rankGame === ST.game && Date.now() - ST.rankAt < 60000)) return;
    var g = ST.game; ST.rankGame = g; ST.rankAt = Date.now();
    fs().then(function (db) {
      var col = db.collection('ranking').doc(g).collection('p');
      return Promise.all([col.orderBy('pts', 'desc').limit(10).get(), col.doc(user().uid).get()]).then(function (r) {
        ST.rank = r[0].docs.map(function (d) { return d.data(); }); ST.mine = r[1].exists ? r[1].data() : null;
        if (!ST.mine) return;
        return col.where('pts', '>', ST.mine.pts).limit(500).get().then(function (q) { ST.mine.pos = q.size + 1; });
      });
    }).then(function () { if (MV.viewName && MV.viewName() === 'online' && !MV.modalOpen()) MV.rerender(); }).catch(function (e) { ST.rankErr = /permission/i.test(e.code || e.message) ? 'rules' : 'err'; MV.rerender(); });
  }

  // ---------- Vista ----------
  MV.VIEWS.online = function () {
    if (!ready()) return MV.topHtml('Jugar en línea', '') + '<div class="panel glass" style="max-width:640px"><h2>Inicia sesión para jugar en línea</h2><p class="muted">Jugar contra otras personas necesita tu cuenta de MiVibra (la misma con la que ves tus listas).</p></div>';
    loadRank(); if (!ST.lobbyT) { ST.lobbyT = 1; loadSocial().then(refreshLobby); presence('lobby'); }
    var g = gameOf(ST.game), rk = ST.rank || [];
    var friends = (ST.friendsOn || ST.friends).slice(0, 4);
    return MV.topHtml('Jugar en línea', '<span class="on-live"><i></i>' + (ST.online ? ST.online + ' en línea ahora' : 'Buscando jugadores…') + '</span>') +
      '<div class="chips" style="margin-bottom:16px">' + GAMES.map(function (x) { return '<button class="chip f' + (x.id === ST.game ? ' on' : '') + '" data-act="onGame" data-arg="' + x.id + '">' + esc(x.name) + '</button>'; }).join('') +
        '</div>' +
      '<div class="on-grid"><div class="on-main">' +
        '<button class="on-quick f" data-act="onQuick" data-autofocus><small>PARTIDA RÁPIDA</small><b>Buscar rival de ' + esc(g.name) + '</b><span>Te emparejamos con otra persona que esté buscando. ' + esc(g.how) + '.</span></button>' +
        '<div class="on-two"><button class="on-card glass f" data-act="onHost"><b>Invitar a un amigo</b><span>Crea una sala y comparte su código</span></button>' +
        '<button class="on-card glass f" data-act="onJoin"><b>Unirme con código</b><span>Escribe el código que te mandaron</span></button></div>' +
        '<div class="on-friends glass"><b>Amigos</b>' + (friends.length ? friends.map(function (f) {
          return '<span class="on-fr">' + avatar(f.name, 28) + esc(f.name) + (f.on ? ' · <em>en línea</em>' : '') + '</span>' + (f.on ? '<button class="btn sm f" data-act="onChallenge" data-arg="' + esc(f.uid) + '">Retar</button>' : '');
        }).join('') : '<span class="muted">Al terminar una partida puedes agregar a tu rival.</span>') + '</div>' +
      '</div><aside class="on-rank glass"><h2>Ranking · ' + esc(g.name) + '</h2>' +
        (!g.rank ? '<p class="muted">Este juego todavía no lleva ranking: se juega por diversión.</p>' : ST.rankErr === 'rules' ? '<p class="muted">Falta publicar las reglas nuevas de Firestore para el ranking.</p>' : !ST.rank ? '<p class="muted">Cargando…</p>' : !rk.length ? '<p class="muted">Aún nadie ha jugado. ¡Sé el primero!</p>' :
          '<ol>' + rk.map(function (r, i) { return '<li class="' + (r.uid === user().uid ? 'me' : '') + '"><b>' + (i + 1) + '</b>' + avatar(r.name, 28) + '<span>' + esc(r.name) + '</span><b>' + r.pts + '</b></li>'; }).join('') + '</ol>') +
        (ST.mine && !rk.some(function (r) { return r.uid === user().uid; }) ? '<ol><li class="me"><b>' + (ST.mine.pos || '–') + '</b>' + avatar(myName(), 28) + '<span>Tú</span><b>' + ST.mine.pts + '</b></li></ol>' : '') +
        '<p class="muted" style="font-size:13px;margin-top:auto">Ganar suma ' + PTS.win + ', empatar ' + PTS.tie + ' y perder resta ' + (-PTS.loss) + '. Abandonar cuenta como derrota. Solo se ve tu nombre de usuario.</p></aside></div>';
  };

  // ---------- Partida rápida ----------
  function stopSearch() {
    var s = ST.search; ST.search = null; if (!s) return;
    clearInterval(s.iv); clearInterval(s.clock); if (s.unsub) s.unsub();
    if (!s.done) fs().then(function (db) { return db.collection('mm').doc(s.game).collection('t').doc(user().uid).delete(); }).catch(function () {});
  }
  function searchModal() {
    var s = ST.search; if (!s) return;
    MV.modal('<div style="text-align:center"><small class="muted" style="letter-spacing:.14em;font-weight:800">' + esc(gameOf(s.game).name.toUpperCase()) + ' · PARTIDA RÁPIDA</small>' +
      '<div class="on-radar">' + avatar(myName(), 76) + '</div><h2>Buscando rival…</h2><p class="muted" id="onClock">Buscando hace 0:00</p>' +
      '<div class="btns" style="justify-content:center"><button class="btn ghost f" data-act="onCancel" data-autofocus>Cancelar</button></div></div>');
  }
  function tryMatch(db, s) {
    var me = user().uid, col = db.collection('mm').doc(s.game).collection('t');
    return col.where('at', '>', Date.now() - 45000).orderBy('at').limit(20).get().then(function (q) {
      var cand = q.docs.map(function (d) { return d.data(); }).filter(function (x) { return x.uid !== me && !x.match && ST.blocked.indexOf(x.uid) < 0; })[0];
      if (!cand || !ST.search || ST.search.done) return;
      var code = code6(), theirs = col.doc(cand.uid), mine = col.doc(me);
      return db.runTransaction(function (tx) {
        return tx.get(theirs).then(function (d) {
          if (!d.exists || d.data().match) throw new Error('taken');
          // Quien llevaba más tiempo esperando es el anfitrión (puesto 0)
          tx.update(theirs, { match: code, seat: 0, rival: myName(), by: me });
          tx.update(mine, { match: code, seat: 1, rival: cand.name, by: me, at: Date.now() });
          tx.set(db.collection('rooms').doc(code), { host: me, game: s.game, players: [me, cand.uid], names: [myName(), cand.name], state: 'match', at: Date.now() });
        });
      }).catch(function () {});
    });
  }
  function quick() {
    if (ST.search) return searchModal();
    var u = user(), s = ST.search = { game: ST.game, t0: Date.now() };
    searchModal(); presence('buscando');
    s.clock = setInterval(function () { var e = document.getElementById('onClock'), t = Math.floor((Date.now() - s.t0) / 1000); if (e) e.textContent = 'Buscando hace ' + Math.floor(t / 60) + ':' + ('0' + t % 60).slice(-2); if (t > 300) { stopSearch(); MV.closeModal(true); MV.toast('Nadie más está buscando ahora. Prueba invitar a un amigo con un código.', 6000); } }, 1000);
    fs().then(function (db) {
      var mine = db.collection('mm').doc(s.game).collection('t').doc(u.uid);
      return mine.set({ uid: u.uid, name: myName(), av: myAv(), at: Date.now(), match: null, seat: 0, rival: '', by: '' }).then(function () {
        if (ST.search !== s) return;
        s.unsub = mine.onSnapshot(function (d) {
          var x = d.exists ? d.data() : null; if (!x || !x.match || s.done) return;
          s.done = true; stopSearch(); mine.delete().catch(function () {});
          found(x.match, x.seat, x.rival, s.game);
        });
        tryMatch(db, s);
        s.iv = setInterval(function () { if (ST.search === s && !s.done) { mine.update({ at: Date.now() }).catch(function () {}); tryMatch(db, s); } }, 5000);
      });
    }).catch(function (e) { stopSearch(); MV.closeModal(true); MV.toast(/permission/i.test(e.code || e.message) ? 'Falta publicar las reglas nuevas de Firestore para jugar en línea' : 'No se pudo buscar: ' + (e.message || ''), 6000); });
  }
  /** Rival encontrado: tarjeta frente a frente y cuenta regresiva */
  function found(code, seat, rival, game) {
    MV.closeModal(true);
    var n = 5;
    MV.modal('<div style="text-align:center"><small style="letter-spacing:.14em;font-weight:800;color:#4ade80">¡RIVAL ENCONTRADO!</small>' +
      '<div class="on-vs"><div>' + avatar(myName(), 84) + '<b>' + esc(myName()) + '</b></div><span>VS</span><div>' + avatar(rival, 84) + '<b>' + esc(rival) + '</b></div></div>' +
      '<p class="muted">' + esc(gameOf(game).name) + ' · sala ' + esc(code) + '</p><div class="btns" style="justify-content:center"><button class="btn f" data-act="onGo" id="onGoBtn" data-autofocus>¡Listo! · 5</button></div></div>');
    ST.pending = { code: code, seat: seat, rival: rival, game: game };
    var iv = setInterval(function () { n--; var b = document.getElementById('onGoBtn'); if (b) b.textContent = '¡Listo! · ' + n; if (n <= 0 || !ST.pending) { clearInterval(iv); if (ST.pending) launch(); } }, 1000);
  }
  function launch() {
    var p = ST.pending; ST.pending = null; if (!p) return;
    MV.closeModal(true); presence('jugando');
    ST.playing = p;
    var g = gameOf(p.game);
    // Transmisión: el anfitrión abre el juego; el invitado, la pantalla que recibe la imagen
    var path = g.mode === 'stream' && p.seat === 1 ? 'online/' : g.ruta;
    MV.mvOpen(BASE + path + '?online=' + p.code + '&seat=' + p.seat + '&rival=' + encodeURIComponent(p.rival) + '&me=' + encodeURIComponent(myName()) + (g.mode === 'stream' ? '&mode=stream' : ''));
    fs().then(function (db) { return db.collection('rooms').doc(p.code).update({ state: 'playing', at: Date.now() }); }).catch(function () {});
  }

  // ---------- Salas con código (amigos) ----------
  function hostRoom(game, inviteUid) {
    var u = user(), code = code6(), g = game || ST.game;
    fs().then(function (db) {
      var ref = db.collection('rooms').doc(code);
      return ref.set({ host: u.uid, game: g, players: [u.uid], names: [myName()], state: 'open', at: Date.now() }).then(function () {
        ST.room = { code: code, ref: ref };
        var share = 'Juega ' + gameOf(g).name + ' conmigo en MiVibra TV: abre ' + gameOf(g).name + ' › Unirme con código y escribe ' + code;
        MV.modal('<div style="text-align:center"><small class="muted" style="letter-spacing:.14em;font-weight:800">SALA PARA AMIGOS · ' + esc(gameOf(g).name.toUpperCase()) + '</small><h2 style="font-size:44px;letter-spacing:.2em;margin:16px 0">' + code + '</h2>' +
          '<p class="muted">' + (inviteUid ? 'Le enviamos el reto. Cuando acepte, empieza la partida.' : 'Dile a tu amigo que abra ' + esc(gameOf(g).name) + ' › Unirme con código y escriba este código.') + '</p>' +
          '<div class="btns" style="justify-content:center"><button class="btn f" data-act="onShare" data-arg="' + esc(share) + '">Compartir por WhatsApp</button><button class="btn ghost f" data-act="onCloseRoom" data-autofocus>Cancelar</button></div></div>');
        ST.room.unsub = ref.onSnapshot(function (d) {
          var x = d.exists ? d.data() : null; if (!x || !ST.room || ST.room.code !== code) return;
          if (x.players.length === 2) { var r = ST.room; ST.room = null; r.unsub(); found(code, 0, x.names[1], x.game); }
        });
        if (inviteUid) return db.collection('invites').doc(inviteUid).collection('i').doc(u.uid).set({ from: u.uid, name: myName(), room: code, game: g, at: Date.now() });
      });
    }).catch(function (e) { MV.toast(/permission/i.test(e.code || e.message) ? 'Falta publicar las reglas nuevas de Firestore para jugar en línea' : 'No se pudo crear la sala', 6000); });
  }
  function joinRoom(code) {
    code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code)) return MV.toast('El código tiene 6 letras y números');
    var u = user();
    fs().then(function (db) {
      var ref = db.collection('rooms').doc(code);
      return db.runTransaction(function (tx) {
        return tx.get(ref).then(function (d) {
          if (!d.exists) throw new Error('No existe una sala con ese código');
          var x = d.data();
          if (x.players.indexOf(u.uid) >= 0) throw new Error('Esa sala es tuya: compártela con tu amigo');
          if (x.state !== 'open' || x.players.length !== 1) throw new Error('Esa sala ya empezó o está llena');
          if (Date.now() - x.at > 30 * 60000) throw new Error('Esa sala ya venció: pide un código nuevo');
          tx.update(ref, { players: [x.players[0], u.uid], names: [x.names[0], myName()], state: 'match', at: Date.now() });
          return x;
        });
      }).then(function (x) { found(code, 1, x.names[0], x.game); });
    }).catch(function (e) { MV.toast(e.message || 'No se pudo entrar a la sala', 5000); });
  }

  // ---------- Retos que llegan ----------
  var invUnsub = null;
  function listenInvites() {
    if (invUnsub || !ready()) return;
    fs().then(function (db) {
      invUnsub = db.collection('invites').doc(user().uid).collection('i').onSnapshot(function (q) {
        q.docChanges().forEach(function (ch) {
          if (ch.type !== 'added') return; var x = ch.doc.data();
          if (Date.now() - x.at > 120000 || ST.blocked.indexOf(x.from) >= 0) { ch.doc.ref.delete().catch(function () {}); return; }
          ch.doc.ref.delete().catch(function () {});
          if (MV.modalOpen() || ST.playing) return;
          MV.modal('<div style="text-align:center">' + avatar(x.name, 70) + '<h2>' + esc(x.name) + ' te reta</h2><p class="muted">' + esc(gameOf(x.game).name) + ' en línea</p><div class="btns" style="justify-content:center"><button class="btn f" data-act="onAccept" data-arg="' + esc(x.room) + '" data-autofocus>Aceptar</button><button class="btn ghost f" data-act="closeModal">Ahora no</button></div></div>');
        });
      }, function () { invUnsub = null; });
    }).catch(function () {});
  }

  // ---------- Resultado (lo manda el juego) y ranking ----------
  function result(d) {
    var p = ST.playing; if (!p || d.code !== p.code || p.reported) return;
    p.reported = true;
    var kind = d.won ? 'win' : d.tie ? 'tie' : 'loss', u = user(), g = p.game;
    if (!gameOf(g).rank) { p.res = { kind: kind, quit: d.quit }; return; }
    fs().then(function (db) {
      var ref = db.collection('ranking').doc(g).collection('p').doc(u.uid);
      return db.runTransaction(function (tx) {
        return tx.get(ref).then(function (s) {
          var o = s.exists ? s.data() : { pts: 0, wins: 0, losses: 0, ties: 0, games: 0 };
          if (o.room === p.code) return o;
          var n = { uid: u.uid, name: myName(), av: myAv(), pts: Math.max(0, (o.pts || 0) + PTS[kind]), wins: (o.wins || 0) + (kind === 'win' ? 1 : 0), losses: (o.losses || 0) + (kind === 'loss' ? 1 : 0), ties: (o.ties || 0) + (kind === 'tie' ? 1 : 0), games: (o.games || 0) + 1, room: p.code, at: Date.now() };
          tx.set(ref, n); return Object.assign({ delta: n.pts - (o.pts || 0) }, n);
        });
      });
    }).then(function (n) { p.res = { kind: kind, delta: n && n.delta, pts: n && n.pts, quit: d.quit, rivalLeft: d.rivalLeft }; ST.rankAt = 0; }).catch(function () { p.res = { kind: kind, quit: d.quit }; });
  }
  function afterGame() {
    var p = ST.playing; ST.playing = null; presence('lobby'); if (!p) return;
    fs().then(function (db) { return db.collection('rooms').doc(p.code).update({ state: 'done', at: Date.now() }); }).catch(function () {});
    var r = p.res || {}, isFriend = ST.friends.some(function (f) { return f.name === p.rival && f.uid; });
    if (MV.viewName && MV.viewName() !== 'movimiento' && MV.viewName() !== 'tienda') MV.go('movimiento');
    setTimeout(function () {
      MV.modal('<div style="text-align:center"><h2>' + (r.kind === 'win' ? '¡Ganaste!' : r.kind === 'tie' ? 'Empate' : r.quit ? 'Abandonaste la partida' : 'Perdiste esta vez') + '</h2>' +
        '<p class="muted">Contra ' + esc(p.rival) + (r.delta != null ? ' · ' + (r.delta >= 0 ? '+' : '') + r.delta + ' puntos (' + r.pts + ')' : '') + '</p>' +
        '<div class="btns" style="justify-content:center;flex-wrap:wrap">' + (isFriend ? '' : '<button class="btn f" data-act="onAddFriend" data-arg="' + esc(p.code) + '">Agregar a amigos</button>') +
        '<button class="btn ghost f" data-act="onQuick">Otra partida</button><button class="btn ghost f" data-act="closeModal" data-autofocus>Cerrar</button></div>' +
        '<p style="margin-top:14px;font-size:13px"><button class="linkbtn f" data-act="onReport" data-arg="' + esc(p.code) + '">Bloquear o reportar a ' + esc(p.rival) + '</button></p></div>');
      ST.last = p;
    }, 300);
  }
  function rivalOf(code) {
    return fs().then(function (db) { return db.collection('rooms').doc(code).get(); }).then(function (d) {
      var x = d.exists ? d.data() : null; if (!x) return null; var i = x.players.indexOf(user().uid) === 0 ? 1 : 0;
      return { uid: x.players[i], name: x.names[i], game: x.game };
    });
  }

  // Mensajes del juego (dentro del marco): relé y resultado
  MV.onlineFromGame = function (d, reply) {
    if (d.mv === 'online-ice') {
      var servers = [];
      if (C.turnUrls && C.turnUser) servers.push({ urls: String(C.turnUrls).split(/[\s,]+/).filter(Boolean), username: C.turnUser, credential: C.turnPass || '' });
      reply({ mv: 'online-ice', servers: servers });
    } else if (d.mv === 'online-end') result(d);
  };
  MV.onlineClosed = function () { if (ST.playing) setTimeout(afterGame, 1200); };

  // ---------- En línea dentro de cada juego: al abrirlo eliges jugar aquí o buscar partida ----------
  function byRuta(k) { k = String(k || ''); return GAMES.filter(function (g) { return g.ruta === k || g.id === k || g.ruta === k + '/'; })[0]; }
  MV.onlineHas = function (k) { return !!byRuta(k); };
  MV.onlineMenu = function (k, playLocal) {
    var g = byRuta(k); if (!g) return playLocal();
    ST.game = g.id; ST.local = playLocal;
    if (ready() && !ST.lobbyT) { ST.lobbyT = 1; loadSocial().then(refreshLobby); presence('lobby'); }
    var friends = (ST.friendsOn || ST.friends || []).filter(function (f) { return f.on; }).slice(0, 3);
    MV.modal('<h2>' + esc(g.name) + '</h2>' +
      '<div class="on-menu">' +
      '<button class="on-quick f" data-act="onLocal" data-autofocus><small>JUGAR AQUÍ</small><b>Jugar en este equipo</b><span>Solo, contra MiVibra o con quien esté contigo</span></button>' +
      '<button class="on-quick f" data-act="onQuick" style="--c:#E5333F"><small>EN LÍNEA · PARTIDA RÁPIDA</small><b>Buscar rival de ' + esc(g.name) + '</b><span>Te emparejamos con otra persona que esté buscando. ' + esc(g.how) + '.</span></button>' +
      '<div class="on-two"><button class="on-card glass f" data-act="onHost"><b>Invitar a un amigo</b><span>Crea una sala y comparte su código</span></button>' +
      '<button class="on-card glass f" data-act="onJoin"><b>Unirme con código</b><span>El código que te mandaron</span></button></div>' +
      (friends.length ? '<div class="on-friends glass"><b>Amigos en línea</b>' + friends.map(function (f) { return '<span class="on-fr">' + avatar(f.name, 26) + esc(f.name) + '</span><button class="btn sm f" data-act="onChallenge" data-arg="' + esc(f.uid) + '">Retar</button>'; }).join('') + '</div>' : '') +
      (g.rank ? '<button class="btn ghost f" data-act="onRankShow" style="margin-top:8px">🏆 Ranking de ' + esc(g.name) + '</button>' : '') +
      '</div><div class="btns"><button class="btn ghost f" data-act="closeModal">Cerrar</button></div>');
  };
  function needLogin() { if (ready()) return false; MV.closeModal(true); MV.toast('Para jugar en línea inicia sesión con tu cuenta de MiVibra (Ajustes › Cuentas)', 5000); return true; }
  Object.assign(MV.ACT, {
    onLocal: function () { MV.closeModal(true); var f = ST.local; if (f) f(); },
    onRankShow: function () {
      var g = gameOf(ST.game); MV.closeModal(true);
      if (needLogin()) return;
      MV.modal('<h2>Ranking · ' + esc(g.name) + '</h2><p class="muted">Cargando…</p>');
      ST.rank = null; ST.rankErr = ''; loadRank(true);
      var paint = function () {
        var rk = ST.rank || [];
        if (!MV.modalOpen()) return;
        MV.modal('<h2>🏆 Ranking · ' + esc(g.name) + '</h2>' + (ST.rankErr === 'rules' ? '<p class="muted">Falta publicar las reglas nuevas de Firestore para el ranking.</p>' : !ST.rank ? '<p class="muted">Cargando…</p>' : !rk.length ? '<p class="muted">Todavía nadie ha jugado en línea. ¡Sé el primero!</p>' :
          '<ol class="on-rank" style="padding:0">' + rk.map(function (r, i) { return '<li class="' + (r.uid === user().uid ? 'me' : '') + '"><b>' + (i + 1) + '</b>' + avatar(r.name, 28) + '<span>' + esc(r.name) + '</span><b>' + r.pts + '</b></li>'; }).join('') + '</ol>') +
          (ST.mine && !rk.some(function (r) { return r.uid === user().uid; }) ? '<p>Tú: ' + ST.mine.pts + ' puntos' + (ST.mine.pos ? ' · puesto ' + ST.mine.pos : '') + '</p>' : '') +
          '<p class="muted" style="font-size:13px">Ganar suma ' + PTS.win + ', empatar ' + PTS.tie + ' y perder resta ' + (-PTS.loss) + '. Abandonar cuenta como derrota.</p><div class="btns"><button class="btn ghost f" data-act="closeModal">Cerrar</button></div>');
        if (!ST.rank && !ST.rankErr) setTimeout(paint, 700);
      };
      setTimeout(paint, 600);
    },
    onGame: function (id) { ST.game = id; ST.rank = null; ST.rankErr = ''; loadRank(true); MV.rerender(); },
    onQuick: function () { if (needLogin()) return; MV.closeModal(true); quick(); },
    onCancel: function () { stopSearch(); MV.closeModal(true); presence('lobby'); },
    onGo: function () { launch(); },
    onHost: function () { if (needLogin()) return; MV.closeModal(true); hostRoom(); },
    onShare: function (t) { var u = 'https://wa.me/?text=' + encodeURIComponent(t); if (window.Android && Android.openExternal) Android.openExternal(u); else window.open(u, '_blank'); },
    onCloseRoom: function () { var r = ST.room; ST.room = null; if (r) { r.unsub && r.unsub(); r.ref.delete().catch(function () {}); } MV.closeModal(true); },
    onJoin: function () {
      if (needLogin()) return;
      MV.modal('<h2>Unirme con código</h2><p class="muted">Escribe el código de 6 letras y números que te mandó tu amigo.</p><input class="in f" id="onCode" maxlength="7" autocomplete="off" style="font-size:28px;letter-spacing:.3em;text-align:center;text-transform:uppercase" placeholder="K7Q4MZ">' +
        '<div class="btns"><button class="btn f" data-act="onJoinGo">Entrar</button><button class="btn ghost f" data-act="closeModal">Cancelar</button></div>');
      setTimeout(function () { var i = document.getElementById('onCode'); if (i) { i.focus(); i.addEventListener('keydown', function (e) { if (e.key === 'Enter') MV.ACT.onJoinGo(); }); } }, 60);
    },
    onJoinGo: function () { var i = document.getElementById('onCode'); var v = i ? i.value : ''; MV.closeModal(true); joinRoom(v); },
    onAccept: function (code) { MV.closeModal(true); joinRoom(code); },
    onChallenge: function (uid) { hostRoom(ST.game, uid); },
    onAddFriend: function (code) {
      rivalOf(code).then(function (r) {
        if (!r || !r.uid) return;
        ST.friends = ST.friends.filter(function (f) { return f.uid !== r.uid; }).concat([{ uid: r.uid, name: r.name }]);
        return saveSocial().then(function () { MV.closeModal(true); MV.toast(r.name + ' ahora está en tus amigos', 3000); refreshLobby(); });
      }).catch(function () { MV.toast('No se pudo agregar'); });
    },
    onReport: function (code) {
      MV.modal('<h2>Bloquear o reportar</h2><p class="muted">Al bloquear no te volverá a tocar en partida rápida ni podrá retarte. El reporte le llega al administrador.</p>' +
        '<div class="btns" style="flex-direction:column;align-items:stretch"><button class="btn f" data-act="onBlock" data-arg="' + esc(code) + '|">Solo bloquear</button>' +
        '<button class="btn ghost f" data-act="onBlock" data-arg="' + esc(code) + '|Nombre ofensivo">Bloquear y reportar: nombre ofensivo</button>' +
        '<button class="btn ghost f" data-act="onBlock" data-arg="' + esc(code) + '|Hace trampa o abandona">Bloquear y reportar: trampa o abandono</button>' +
        '<button class="btn ghost f" data-act="closeModal">Cancelar</button></div>');
    },
    onBlock: function (a) {
      var i = String(a).indexOf('|'), code = a.slice(0, i), why = a.slice(i + 1);
      rivalOf(code).then(function (r) {
        if (!r || !r.uid) return;
        if (ST.blocked.indexOf(r.uid) < 0) ST.blocked.push(r.uid);
        ST.friends = ST.friends.filter(function (f) { return f.uid !== r.uid; });
        var jobs = [saveSocial()];
        if (why) jobs.push(fs().then(function (db) { return db.collection('reports').add({ by: user().uid, byName: myName(), who: r.uid, whoName: r.name, game: r.game, room: code, why: why, at: Date.now() }); }));
        return Promise.all(jobs).then(function () { MV.closeModal(true); MV.toast(why ? 'Bloqueado y reportado' : 'Bloqueado', 3000); });
      }).catch(function () { MV.toast('No se pudo completar'); });
    }
  });
  if (MV.on) MV.on('acct', function () { if (ready()) { listenInvites(); presence('idle'); } });
  setInterval(function () { if (!ready()) return; if (MV.viewName && MV.viewName() === 'online') { presence(ST.search ? 'buscando' : 'lobby'); refreshLobby(); } }, 45000);

  var css = document.createElement('style');
  css.textContent =
    '.on-live{display:inline-flex;align-items:center;gap:8px;padding:8px 14px;border-radius:999px;border:1px solid var(--line);background:var(--glass);font-weight:600;font-size:14px}.on-live i{width:9px;height:9px;border-radius:50%;background:#4ade80}' +
    '.on-grid{display:grid;grid-template-columns:minmax(0,1.45fr) minmax(0,1fr);gap:18px}.on-main{display:flex;flex-direction:column;gap:14px;min-width:0}' +
    '.on-quick{border:0;text-align:left;color:#fff;border-radius:24px;padding:24px 26px;background:linear-gradient(135deg,#e5333f,#8f1720);display:flex;flex-direction:column;gap:8px;min-height:170px;justify-content:flex-end;font:inherit;cursor:pointer}' +
    '.on-quick small{font-size:12px;letter-spacing:.16em;font-weight:800;opacity:.9}.on-quick b{font-size:30px;line-height:1.05}.on-quick span{font-size:15px;opacity:.92}.on-quick:focus{outline:3px solid #fff;outline-offset:3px}' +
    '.on-two{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}.on-card{text-align:left;border-radius:20px;padding:18px 20px;color:inherit;font:inherit;display:flex;flex-direction:column;gap:6px;border:1px solid var(--line)}.on-card b{font-size:19px}.on-card span{font-size:14px;opacity:.8}' +
    '.on-friends{display:flex;align-items:center;gap:12px;flex-wrap:wrap;border-radius:18px;padding:12px 16px;font-size:14px}.on-fr{display:inline-flex;align-items:center;gap:8px}.on-fr em{color:#4ade80;font-style:normal}' +
    '.on-av{display:inline-grid;place-items:center;border-radius:50%;color:#fff;font-weight:800;flex:none}' +
    '.on-rank{border-radius:24px;padding:18px 20px;display:flex;flex-direction:column;gap:10px;min-width:0}.on-rank h2{margin:0;font-size:20px}.on-rank ol{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}' +
    '.on-rank li{display:grid;grid-template-columns:30px 30px minmax(0,1fr) auto;gap:10px;align-items:center;padding:7px 8px;border-radius:12px;font-size:15px}.on-rank li span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.on-rank li.me{background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.3)}' +
    '.on-radar{width:200px;height:200px;margin:18px auto;border-radius:50%;display:grid;place-items:center;border:2px solid rgba(255,255,255,.18);box-shadow:inset 0 0 0 30px rgba(255,255,255,.03),inset 0 0 0 31px rgba(255,255,255,.15);animation:onpulse 1.6s ease-in-out infinite}' +
    '@keyframes onpulse{50%{box-shadow:inset 0 0 0 30px rgba(229,51,63,.12),inset 0 0 0 31px rgba(229,51,63,.5)}}' +
    '.on-vs{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:16px;margin:20px 0}.on-vs div{display:flex;flex-direction:column;align-items:center;gap:10px}.on-vs b{font-size:19px}.on-vs>span{font-size:38px;font-weight:800;color:#e5333f}' +
    '.linkbtn{background:none;border:0;color:inherit;text-decoration:underline;font:inherit;cursor:pointer}' +
    '@media (max-width:760px){.on-grid,.on-two{grid-template-columns:1fr}.on-quick b{font-size:24px}}';
  document.head.appendChild(css);
})();
