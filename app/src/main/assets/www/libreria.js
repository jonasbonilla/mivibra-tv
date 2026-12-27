/* MiVibra TV · Librería: libros, mangas, cómics y revistas que publica el superadministrador para todos.
   Se guardan en la configuración de la cuenta (app/config.librosExtra), cada uno con su enlace (Google Drive, MEGA,
   MediaFire, Dropbox o directo), portada y descripción. Cada usuario los lee al momento o los guarda en su Lectura. */
(function () {
  'use strict';
  var MV = window.MV;
  if (!MV || !MV.VIEWS) return;
  var esc = MV.esc || function (s) { return String(s); };
  var KIND = { libro: 'Libro', manga: 'Manga', manhwa: 'Manhwa', comic: 'Cómic', revista: 'Revista' };
  var cat = 'Todas', F = null, Q = '', SEL = null, LIM = 150, LASTLIST = [];

  function isAdmin() { return !!(MV.acct && MV.acct.isAdmin && MV.acct.isAdmin()); }
  var RAWS = null;
  function keep(l) { if (l !== RAWS) { RAWS = l; MV.save('librosExtra', l); } return l; }
  // Libros que acabas de eliminar: no se muestran aunque la nube todavía no haya confirmado el borrado
  var GONE = MV.load('lbGone', {}) || {}, GONEF = { src: null, out: null };
  function noGone(l) {
    var ks = Object.keys(GONE); if (!ks.length) return l;
    if (GONEF.src === l && GONEF.n === ks.length) return GONEF.out;
    var out = l.filter(function (b) { return !GONE[b.id]; });
    GONEF = { src: l, n: ks.length, out: out }; return out;
  }
  function raw() {
    // primero lo último que llegó de la nube (aunque el resto de la configuración aún no haya cargado)
    var p = MV.acct && MV.acct.partItems && MV.acct.partItems('libros'); if (p) return keep(noGone(p));
    var c = MV.acct && MV.acct.config; if (c && c.librosExtra) return keep(noGone(c.librosExtra)); return noGone(MV.load('librosExtra', []) || []); }
  /** Texto para buscar, ya sin tildes (se prepara una vez por libro: con miles de libros cada letra trababa el buscador) */
  var TX = {};
  function txtOf(b) { var c = TX[b.id]; if (c && c.b === b) return c.t; c = { b: b, t: MV.norm([b.nombre, b.autor, b.categoria, b.descripcion].join(' ')) }; TX[b.id] = c; return c.t; }
  function byId(id) { return raw().filter(function (b) { return b.id === id; })[0]; }
  function saved() { return MV.load('libreriaSaved', {}) || {}; }
  var BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  function ptName(p) { return /^mvdoc:/.test(p || '') ? String(p).slice(6) : ''; }
  var PTW = {};
  function img(p) {
    p = p || '';
    var pn = ptName(p);
    if (pn) {
      var now = MV.acct && MV.acct.imgNow ? MV.acct.imgNow(pn) : '';
      // Aún no está en este equipo: se pide y, al llegar, se redibuja (una sola vez por portada)
      if (!now && MV.acct && MV.acct.img && !PTW[pn]) { PTW[pn] = 1; MV.acct.img(pn).then(function (u) { if (u) ptPaint(pn, u); }); }
      return now;
    } var m = p.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=download&)?id=)([\w-]{10,})/);
    if (m) return 'https://drive.google.com/thumbnail?id=' + m[1] + '&sz=w800';
    if (/dropbox\.com\//.test(p)) return p.replace(/[?&](dl|raw)=\d/, '') + (p.indexOf('?') < 0 ? '?' : '&') + 'raw=1';
    return p;
  }
  // ---------- Portada e información que faltan: se buscan solas (Google Books / Open Library) ----------
  /** Pone la portada que llegó en las tarjetas que ya están en pantalla (o redibuja Lectura). */
  var PTR = null;
  function ptPaint(pn, u) {
    var els = document.querySelectorAll('img[data-pt="' + pn + '"]');
    for (var i = 0; i < els.length; i++) els[i].src = u;
    if (!els.length) { clearTimeout(PTR); PTR = setTimeout(function () { if (MV.rerenderQuiet) MV.rerenderQuiet(); }, 1200); }
  }
  // ---------- Datos que trae el propio EPUB (portada, sinopsis, autor, idioma…) ----------
  var LANGS = { es: 'Español', en: 'Inglés', pt: 'Portugués', fr: 'Francés', it: 'Italiano', de: 'Alemán', ca: 'Catalán', la: 'Latín' };
  function canEpub() { return !!(MV.A && MV.A.bookMeta && MV.acct && MV.acct.putImg && isAdmin()); }
  /** ¿Es (o puede ser) un EPUB? sure = se sabe por la extensión; si no se sabe, solo se mira si el servidor deja leer por partes */
  function epubKind(b) {
    var n = (b.entry || '') + ' ' + (b.archivo || '') + ' ' + (b.url || '');
    if (/\.epub\b/i.test(n)) return 'sure';
    if (/\.(pdf|cbz|cbr|cb7|mobi|azw3?|zip|rar|7z|djvu)\b/i.test(n) || (b.tipo && b.tipo !== 'libro' && b.tipo !== 'revista')) return '';
    return 'maybe';
  }
  function junk(t) { return !t || /^(unknown|untitled|desconocido|sin t[ií]tulo|anonymous|an[oó]nimo)$/i.test(String(t).trim()); }
  /** Lee el EPUB y completa el libro: la portada se sube a la nube (app/pt-…) para que todos la vean */
  function epubFill(b, task) {
    var k = epubKind(b);
    if (!canEpub() || !k) return Promise.resolve(b);
    var req = b.entry ? { url: b.url, entry: b.entry } : { url: b.url };
    if (k === 'sure') req.sure = true;
    return MV.call('bookMeta', [JSON.stringify(req)]).then(function (m) {
      var o = Object.assign({}, b, { ep: 1 });
      if (m.t && !junk(m.t)) o.nombre = m.t;
      if (m.a && !junk(m.a)) o.autor = m.a;
      if (m.d) o.descripcion = String(m.d).slice(0, 700);
      if (m.lang && !o.idioma) o.idioma = LANGS[String(m.lang).slice(0, 2).toLowerCase()] || '';
      if (m.g && m.g.length && !o.categoria) o.categoria = m.g[0];
      if (!m.c) return o;
      var pn = 'pt-' + String(b.id).replace(/[^\w-]/g, '_');
      return MV.acct.putImg(pn, m.c).then(function () { o.portada = 'mvdoc:' + pn; return o; }, function () { return o; });
    }, function (e) {
      // MEGA sin cuota: se espera y se vuelve a intentar este mismo libro (no queda marcado como leído)
      if (MV.isQuota && MV.isQuota(e)) { if (!task) { MV.toast(e.message, 6000); return Object.assign({}, b); } return MV.quotaWait(task).then(function () { return task.stopped && task.stopped() ? Object.assign({}, b) : epubFill(b, task); }); }
      return Object.assign({}, b, { ep: 1 });
    });
  }

  function norm(x) { return String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim(); }
  function mkey(b) { return 'libpub:' + b.url + (b.entry || ''); }
  function metaFor(b) { return (MV.bookShelf && MV.bookShelf.metaOf && MV.bookShelf.metaOf({ key: mkey(b) })) || null; }
  /** Une lo publicado con lo encontrado. Si el archivo se llamaba "Autor - Título", se corrige el orden. */
  function merge(b, m) {
    if (!m) return b;
    var o = Object.assign({}, b);
    if (m.t && m.a && (norm(m.a) === norm(o.nombre) || (o.autor && norm(m.t) === norm(o.autor)) || norm(o.nombre).indexOf(norm(m.a)) === 0 && norm(o.autor) === norm(m.t))) { o.nombre = m.t; o.autor = m.a; }
    if (!o.portada && m.c) o.portada = m.c;
    if (!o.descripcion && m.d) o.descripcion = String(m.d).slice(0, 300);
    if (!o.autor && m.a) o.autor = m.a;
    return o;
  }
  function filled(b) { return b.portada && b.descripcion ? b : merge(b, metaFor(b)); }
  var LQ = [], LBUSY = 0, LSEEN = {}, LT = null;
  function want(b) {
    if (!(MV.bookShelf && MV.bookShelf.fetchMeta) || LSEEN[b.id] || (b.portada && b.descripcion) || metaFor(b)) return;
    LSEEN[b.id] = 1; LQ.push(b); lNext();
  }
  function lNext() {
    while (LBUSY < 2 && LQ.length) {
      var b = LQ.shift(); LBUSY++;
      MV.bookShelf.fetchMeta({ key: mkey(b), name: b.nombre + (b.autor ? ' - ' + b.autor : '') }).catch(function () { return {}; }).then(function (m) {
        LBUSY--;
        if (m && (m.c || m.d)) { clearTimeout(LT); LT = setTimeout(function () { if (MV.viewName && MV.viewName() === 'libreria' && !(MV.modalOpen && MV.modalOpen())) MV.rerender(); }, 900); }
        setTimeout(lNext, 350);   // sin afán: Google limita las búsquedas seguidas
      });
    }
  }
  function item(b) { return { key: 'lib:' + b.id, name: b.nombre, url: b.entry ? '' : b.url, entry: b.entry || undefined, packUrl: b.entry ? b.url : undefined, kind: b.tipo || 'libro', type: 'book', group: 'Librería MiVibra', poster: img(b.portada), author: b.autor || '', pages: b.paginas || '', fromStore: 1 }; }
  /** Los que el usuario guardó: aparecen en Lectura como cualquier otro libro. */
  MV.libreriaSaved = function () { var s = saved(); return raw().filter(function (b) { return s[b.id]; }).map(function (b) { return item(filled(b)); }); };

  function cover(b) {
    if (/archive\.org\/services\/img/.test(b.portada || '')) b = Object.assign({}, b, { portada: '' });
    var pn = ptName(b.portada), src = b.portada ? img(b.portada) : '';
    return '<div class="lb-cover">' + (pn ? '<img data-pt="' + esc(pn) + '" src="' + esc(src || BLANK) + '" alt="" loading="lazy">' : b.portada ? '<img src="' + esc(src) + '" alt="" loading="lazy" onerror="this.remove()">' : '') + '<b>' + esc(b.nombre) + '</b>' + (saved()[b.id] ? '<em class="td-tag ok">En tu Lectura</em>' : (b.fecha && Date.now() - Date.parse(b.fecha) < 21 * 864e5 ? '<em class="td-tag nw">Nuevo</em>' : '')) + '</div>';
  }
  MV.VIEWS.libreria = function () {
    MV.VIEWS.libreria.after = MV.VIEWS.libreria.after || function () {
      // Al llegar al final se cargan solos los siguientes (antes había que tocar «Ver más» cada 150)
      var mb = document.querySelector('[data-act="lbMore"]');
      if (mb && window.IntersectionObserver) { var io = new IntersectionObserver(function (es) { if (es.some(function (e) { return e.isIntersecting; })) { io.disconnect(); LIM += 300; MV.rerender(); } }, { rootMargin: '600px' }); io.observe(mb); }
      var q = document.getElementById('lbQ');
      if (q) q.addEventListener('input', function () { clearTimeout(q.t); q.t = setTimeout(function () { Q = q.value.trim(); MV.rerender(); var n = document.getElementById('lbQ'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, 450); });
    };
    var all = raw(), cats = ['Todas'], seenC = {};
    all.forEach(function (b) { var c = b.categoria; if (c && !seenC[c]) { seenC[c] = 1; cats.push(c); } });
    if (cats.indexOf(cat) < 0) cat = 'Todas';
    var w = Q ? MV.norm(Q).split(' ').filter(Boolean) : [];
    var list = all.filter(function (b) { if (w.length) { var t = txtOf(b); if (!w.every(function (x) { return t.indexOf(x) >= 0; })) return false; } return cat === 'Todas' || b.categoria === cat; }).map(filled);
    // Filtros: categoría, autor, tipo (libro, cómic, manga…) e idioma; y el orden
    list = MV.flt ? MV.flt.apply('lib', list, [
      { key: 'cat', label: 'Categoría', of: function (b) { return b.categoria; } },
      { key: 'aut', label: 'Autor', of: function (b) { return String(b.autor || '').split(/\s*(?:;|&)\s*/); } },
      { key: 'tipo', label: 'Tipo', of: function (b) { return KIND[b.tipo] || 'Libro'; } },
      { key: 'idi', label: 'Idioma', of: function (b) { return b.idioma; } }
    ], [['rec', 'Recientes', null], ['az', 'Título A–Z', function (a, b) { return String(a.nombre).localeCompare(String(b.nombre), 'es'); }], ['aut', 'Autor A–Z', function (a, b) { return String(a.autor || 'zz').localeCompare(String(b.autor || 'zz'), 'es'); }]]) : list;
    var missing = all.filter(function (b) { return !b.portada || /archive\.org\/services\/img/.test(b.portada) || !b.descripcion || (canEpub() && !b.ep && epubKind(b)); }).length;
    return MV.topHtml('MiVibra eBook Store', (isAdmin() ? '<button class="btn f sm" data-act="lbFolder" style="margin:0 8px 0 0">Publicar carpeta</button><button class="btn ghost f sm" data-act="lbLocal" style="margin:0 8px 0 0">Subir del celular</button><button class="btn ghost f sm" data-act="lbNew" style="margin:0 8px 0 0">Publicar libro</button><button class="btn ghost f sm" data-act="lbRelink" style="margin:0 8px 0 0">Cambiar enlace</button><button class="btn ghost f sm" data-act="lbFill" style="margin:0 12px 0 0">Completar portadas' + (missing ? ' (' + missing + ')' : '') + '</button>' : '') + '<span class="muted">Libros gratis para leer en MiVibra</span>') +
      (all.length ? '<div class="booksearch" style="margin-bottom:14px"><input class="in f" id="lbQ" placeholder="Buscar en la Librería: título, autor o tema…" value="' + esc(Q) + '" autocomplete="off" enterkeyhint="search"></div>' : '') +
      // Cuántos libros hay: solo lo ve el superadministrador
      (isAdmin() && all.length ? '<p class="muted" style="margin:0 0 12px"><b>' + all.length.toLocaleString('es') + (all.length === 1 ? ' libro' : ' libros') + '</b> en MiVibra eBook Store · solo tú ves este número</p>' : '') +
      (Q && isAdmin() ? '<p class="muted" style="margin:0 0 12px">' + (list.length ? list.length + (list.length === 1 ? ' libro' : ' libros') + ' para “' + esc(Q) + '”' : '') + '</p>' : '') +
      (MV.flt ? MV.flt.bar('lib') : '') + (isAdmin() && MV.flt && MV.flt.active('lib') ? '<p class="muted" style="margin:-6px 0 12px">' + list.length + (list.length === 1 ? ' libro' : ' libros') + '</p>' : '') +
      (isAdmin() && all.length ? (SEL ? '<div class="lb-selbar"><b><span id="lbSelN">' + Object.keys(SEL).length + '</span> seleccionados</b><button class="btn ghost sm f" data-act="lbPickAll">Seleccionar los visibles</button><button class="btn ghost sm f" data-act="lbPickNone">Ninguno</button><button class="btn sm f danger" data-act="lbDelSel">Eliminar</button><button class="btn ghost sm f" data-act="lbSelect">Cancelar</button></div>' : '<div class="lb-selbar off"><button class="btn ghost sm f" data-act="lbSelect">Seleccionar varios</button></div>') : '') +
      (list.length ? '<div class="lb-grid">' + (LASTLIST = list).slice(0, LIM).map(function (b) { if (!b.portada || !b.descripcion) want(b); return '<div class="lb-wrap"><button class="lb-card f' + (SEL && SEL[b.id] ? ' picked' : '') + '" data-act="' + (SEL ? 'lbPick' : 'lbOpen') + '" data-arg="' + esc(b.id) + '">' + cover(b) + '<span>' + esc(b.autor || KIND[b.tipo] || '') + '</span></button>' + (isAdmin() && !SEL ? '<button class="td-del lb-del f" data-act="lbRemove" data-arg="' + esc(b.id) + '" aria-label="Eliminar de la Librería">✕</button>' : '') + '</div>'; }).join('') + '</div>' + (list.length > LIM ? '<div class="btns" style="justify-content:center;margin:16px 0"><button class="btn ghost f" data-act="lbMore">Ver más (' + (list.length - LIM).toLocaleString('es') + ' restantes)</button></div>' : '')
        : Q ? '<p class="muted">No encontré “' + esc(Q) + '” en la Librería.</p>' : MV.flt && MV.flt.active('lib') ? '<p class="muted">Ningún libro con esos filtros.</p>' : '<p class="muted">' + (isAdmin() ? 'Todavía no hay libros. Toca «Publicar libro» para agregar el primero: lo verán todos tus usuarios.' : 'Pronto habrá libros aquí.') + '</p>');
  };

  function detail(b) {
    b = filled(b);
    var s = saved()[b.id];
    MV.modal('<div class="td-det lb-det"><div>' + cover(b) + '</div><div class="td-det-txt"><h2>' + esc(b.nombre) + '</h2>' + (b.autor ? '<p style="margin:0">' + esc(b.autor) + '</p>' : '') +
      '<p class="muted">' + esc(b.descripcion || '') + '</p>' +
      '<div class="btns"><button class="btn f" data-act="lbRead" data-arg="' + esc(b.id) + '">Leer ahora</button><button class="btn ghost f" data-act="lbSave" data-arg="' + esc(b.id) + '">' + (s ? 'Quitar de mi Lectura' : 'Guardar en mi Lectura') + '</button></div>' +
      '<div class="td-facts">' + [['Tipo', KIND[b.tipo] || 'Libro'], ['Categoría', b.categoria], ['Páginas', b.paginas], ['Idioma', b.idioma], ['Precio', 'Gratis']].filter(function (x) { return x[1]; }).map(function (x) { return '<div><span class="muted">' + x[0] + '</span><b>' + esc(x[1]) + '</b></div>'; }).join('') + '</div>' +
      (b.creditos ? '<p class="muted" style="font-size:13px;margin:0">' + esc(b.creditos) + '</p>' : '') +
      (isAdmin() ? '<div class="btns"><button class="btn ghost f" data-act="lbEdit" data-arg="' + esc(b.id) + '">Editar</button><button class="btn ghost f" data-act="lbRemove" data-arg="' + esc(b.id) + '">Quitar de la Librería</button></div>' : '') +
      '<div class="btns"><button class="btn ghost f" data-act="closeModal">Cerrar</button></div></div></div>');
  }

  // ---------- Publicar (superadministrador) ----------
  var FIELDS = [['nombre', 'Título', ''], ['autor', 'Autor', ''], ['url', 'Enlace del archivo (EPUB, PDF, CBZ, CBR…)', 'Google Drive, MEGA, MediaFire, Dropbox, Internet Archive o enlace directo'], ['portada', 'Enlace de la portada (imagen)', 'Opcional: si no, se toma del libro'],
    ['descripcion', 'Descripción', ''], ['categoria', 'Categoría', 'Ej: Novela, Infantil, Educación'], ['paginas', 'Páginas (opcional)', ''], ['idioma', 'Idioma (opcional)', 'Español'], ['creditos', 'Créditos y licencia', 'Ej: Dominio público']];
  function readForm() { FIELDS.forEach(function (f) { var el = document.getElementById('lbf-' + f[0]); if (el) F[f[0]] = el.value.trim(); }); }
  function form(b) {
    if (b !== undefined) F = b ? JSON.parse(JSON.stringify(b)) : { tipo: 'libro', idioma: 'Español' };
    MV.modal('<h2>' + (F.id ? 'Editar libro' : 'Publicar libro en la Librería') + '</h2><p class="muted">Lo verán todos los usuarios. Comparte el archivo como público (cualquiera con el enlace).</p>' +
      '<div class="chips">' + Object.keys(KIND).map(function (k) { return '<button class="chip f' + (F.tipo === k ? ' on' : '') + '" data-act="lbKind" data-arg="' + k + '">' + KIND[k] + '</button>'; }).join('') + '</div>' +
      FIELDS.map(function (f) { var v = esc(F[f[0]] || ''); return '<label class="muted" style="display:block;margin:10px 0 4px;font-size:13px">' + f[1] + '</label>' + (f[0] === 'descripcion' ? '<textarea class="in f" id="lbf-' + f[0] + '" rows="3">' + v + '</textarea>' : '<input class="in f" id="lbf-' + f[0] + '" value="' + v + '" placeholder="' + esc(f[2]) + '">'); }).join('') +
      '<div class="btns" style="margin-top:14px"><button class="btn f" data-act="lbSaveForm">' + (F.id ? 'Guardar cambios' : 'Publicar') + '</button><button class="btn ghost f" data-act="closeModal">Cancelar</button></div>');
  }
  // ---------- Mangas y manhwas desde un canal de Telegram: cada PDF/CBZ/CBR del canal queda como un capítulo ----------
  var TGK = 'manga';
  function tgForm() {
    MV.modal('<h2>Publicar desde Telegram</h2><p class="muted">Pega el enlace de tu canal: si es público, https://t.me/micanal; si es privado, su enlace de invitación (https://t.me/+…). El canal puede seguir privado: quien abra un capítulo entra al canal con ese enlace usando su propio Telegram. Cada PDF, CBZ o CBR del canal queda como un capítulo en Mangas. Para leerlos, cada usuario usa su propia sesión de Telegram.</p>' +
      '<input class="in f" id="lbtg-ch" placeholder="https://t.me/micanal" data-autofocus>' +
      '<label class="muted" style="display:block;margin:10px 0 4px;font-size:13px">Nombre de la obra (opcional; si lo dejas vacío se usa el nombre del canal)</label><input class="in f" id="lbtg-obra">' +
      '<label class="muted" style="display:block;margin:10px 0 4px;font-size:13px">Solo archivos que contengan (opcional, para tomar solo una obra del canal)</label><input class="in f" id="lbtg-q">' +
      '<div class="chips" style="margin-top:10px">' + ['manga', 'manhwa', 'comic'].map(function (k) { return '<button class="chip f' + (k === TGK ? ' on' : '') + '" data-act="lbTgKind" data-arg="' + k + '">' + KIND[k] + '</button>'; }).join('') + '</div>' +
      '<p id="lbtg-msg" class="muted" style="min-height:22px;margin:12px 0 0"></p>' +
      '<div class="btns"><button class="btn f" data-act="lbTgGo" id="lbtg-go">Buscar capítulos y publicar</button><button class="btn ghost f" data-act="lbTgBg" id="lbtg-bg" hidden>Seguir en segundo plano</button><button class="btn ghost f" data-act="closeModal">Cerrar</button></div>');
  }
  var tgBg = false, tgTask = null;
  function tgGo() {
    var v = function (id) { var e = document.getElementById(id); return e ? e.value.trim() : ''; }, msg = function (t) { var e = document.getElementById('lbtg-msg'); if (e) e.textContent = t; if (task) task.set(t); };
    var raw0 = v('lbtg-ch'), task = null, ch = raw0.replace(/^@/, '').replace(/^(https?:\/\/)?(www\.)?(t|telegram)\.(me|dog)\/(s\/)?/i, '').split(/[\/?#]/)[0], obra = v('lbtg-obra'), q = MV.norm(v('lbtg-q'));
    // Canal privado: enlace de invitación (t.me/+xxxx o t.me/joinchat/xxxx)
    var inv = /t(?:elegram)?\.(?:me|dog)\/(?:\+|joinchat\/)([\w-]{8,})/i.exec(raw0) || /^\+([\w-]{8,})$/.exec(raw0);
    if (!inv && /t\.me\/c\//i.test(raw0)) return msg('Ese es el enlace de un mensaje. Para un canal privado pega su enlace de invitación (https://t.me/+…): en Telegram, Información del canal › Enlace de invitación.');
    if (!inv && !/^\w{4,40}$/.test(ch)) return msg('Pega el enlace de tu canal: público (https://t.me/micanal) o el de invitación si es privado (https://t.me/+…).');
    if (!MV.tgReady) return msg('Telegram funciona en la app instalada.');
    var btn = document.getElementById('lbtg-go'); if (btn) btn.disabled = true;
    tgBg = false; task = MV.bg ? MV.bg.start('Mangas: Telegram') : null; tgTask = task;
    var bgb = document.getElementById('lbtg-bg'); if (bgb && task) bgb.hidden = false;
    msg('Conectando con Telegram…');
    MV.tgReady().then(function (ok) {
      if (!ok) throw new Error('Inicia sesión con tu Telegram para leer el canal');
      return inv ? MV.call('tgInvite', [inv[1], '0']).then(function (c) { c.username = '+' + inv[1] + '@' + c.id; return c; }) : MV.call('tgPublic', [ch]);
    }).then(function (c) {
      msg('Leyendo los mensajes de ' + (c.title || ch) + '…');
      return MV.call('tgHistory', [String(c.id), 5000]).then(function (items) { return { c: c, items: items || [] }; });
    }).then(function (r) {
      if (task && task.stopped()) { task.done('Mangas: se detuvo la lectura del canal'); task = null; if (btn) btn.disabled = false; return; }
      return (task ? task.gate() : Promise.resolve()).then(function () { return r; });
    }).then(function (r) {
      if (!r) return;
      var docs = r.items.filter(function (m) { return m.kind === 'doc' && /\.(pdf|cbz|cbr|cb7|epub)$/i.test(m.name || '') && (!q || MV.norm((m.name || '') + ' ' + (m.caption || '')).indexOf(q) >= 0); });
      if (!docs.length) throw new Error('No encontré PDF, CBZ ni CBR en el canal' + (q ? ' con ese texto' : ''));
      var user = r.c.username || ch, cur = raw(), have = {}; cur.forEach(function (b) { have[b.url] = 1; });
      var stamp = Date.now(), add = docs.filter(function (m) { return !have['tg:' + user + '/' + m.msgId]; }).map(function (m, i) {
        var name = String(m.name).replace(/\.(pdf|cbz|cbr|cb7|epub)$/i, '').replace(/[_]+/g, ' ').trim();
        return { id: 'l-tg' + (stamp + i).toString(36), tipo: TGK, nombre: name.slice(0, 160), categoria: (obra || r.c.title || user).slice(0, 80), url: 'tg:' + user + '/' + m.msgId, archivo: String(m.name).slice(-60), descripcion: String(m.caption || '').slice(0, 400), at: stamp };
      });
      if (!add.length) { msg('Todo lo del canal ya estaba publicado.'); if (btn) btn.disabled = false; if (task) task.done(tgBg ? 'Mangas: todo lo del canal ya estaba publicado' : ''); return; }
      if (task) { task.done(); task = null; }
      if (!tgBg) MV.closeModal(true);
      publish(add.concat(cur), add.length + ' capítulos publicados desde Telegram');
    }).catch(function (e) { var m = (e && e.message) || 'No se pudo leer el canal'; if (task) { task.done(tgBg ? 'Mangas: ' + m : ''); task = null; } msg(m); if (btn) btn.disabled = false; });
  }
  Object.assign(MV.ACT, {
    lbTg: function () { TGK = 'manga'; tgForm(); },
    lbFolderManga: function () { fdKind = 'manga'; folderForm(); },
    lbTgKind: function (k, el) { TGK = k; var p = el && el.parentNode; if (p) [].forEach.call(p.children, function (c) { c.classList.toggle('on', c === el); }); },
    lbTgGo: function () { tgGo(); },
    lbTgBg: function () { tgBg = true; MV.closeModal(true); MV.toast('Sigo leyendo el canal en segundo plano: míralo en Ajustes › Mis cargas', 3500); }
  });
  // Se guarda de a una vez: si eliminas varios seguidos, cada guardado espera al anterior (antes se pisaban y la app se trababa)
  var pubQ = Promise.resolve();
  function publish(list, msg, shrink) {
    if (!MV.acct || !MV.acct.push) { MV.toast('Inicia sesión con la cuenta de superadministrador'); return Promise.resolve(); }
    return (pubQ = pubQ.then(function () {
      if (shrink) MV.acct.allowShrink = true;
      return MV.acct.push({ librosExtra: noGone(list) }).then(function () {
        MV.acct.allowShrink = false;
        if (MV.acct.pushError) return;
        var l = noGone(list);
        if (MV.acct.config) MV.acct.config.librosExtra = l; MV.save('librosExtra', l);
        // ya se guardó en la nube: lo borrado deja de necesitar el filtro local
        GONE = {}; MV.save('lbGone', GONE);
        MV.toast(msg, 3500); MV.rerender();
      }, function () { MV.acct.allowShrink = false; });
    }));
  }
  function forget(ids) { ids.forEach(function (id) { GONE[id] = 1; }); MV.save('lbGone', GONE); GONEF = { src: null }; }

  /** Superadministrador: busca portada e información de los libros publicados que no la tienen, despacio, y la guarda para todos */
  var filling = false;
  function fillAll() {
    if (filling) return MV.toast('Ya estoy completando las fichas: mira el avance en Ajustes › Mis cargas', 4000); filling = true;
    var todo = raw().filter(function (b) { return !b.portada || /archive\.org\/services\/img/.test(b.portada) || !b.descripcion || (canEpub() && !b.ep && epubKind(b)); }).map(function (b) { return /archive\.org\/services\/img/.test(b.portada || '') ? Object.assign({}, b, { portada: '' }) : b; }), i = 0, got = 0, upd = {};
    if (!todo.length) { filling = false; return MV.toast('Todos los libros ya tienen portada e información', 3500); }
    var task = MV.bg ? MV.bg.start('Librería: completar fichas') : null;
    MV.modal('<h2>Completar fichas</h2><p class="muted">Saco la portada y la sinopsis de cada EPUB y, si no las trae, las busco en internet (' + todo.length + ' libros). Va despacio para que Google no bloquee las búsquedas; puedes dejarlo trabajando.</p><div class="bar"><i id="lbFillBar"></i></div><p class="muted" id="lbFillMsg">Empezando…</p><div class="btns"><button class="btn f" data-act="closeModal">Seguir en segundo plano</button><button class="btn ghost f" data-act="lbFillStop">Detener y guardar lo encontrado</button></div><p class="muted" style="font-size:13px">En segundo plano sigue aunque salgas de la app; el avance queda en Ajustes › Mis cargas.</p>');
    var nUpd = 0;   // se va guardando cada 20 fichas (si la app se cierra, no se pierde lo encontrado)
    var stop = false; MV.ACT.lbFillStop = function () { stop = true; };
    function save() {
      filling = false; if (document.getElementById('lbFillBar')) MV.closeModal(true); if (task) { task.done(); task = null; }
      if (!got && !Object.keys(upd).length) return MV.toast('No encontré información nueva. Revisa que los archivos tengan el nombre del libro.', 5000);
      publish(raw().map(function (b) { return upd[b.id] || b; }), 'Fichas completadas: ' + got);
    }
    (function next() { (task && task.gate ? task.gate() : Promise.resolve()).then(function () {
      if (task && task.stopped && task.stopped()) i = 1e9;
      var b = todo[i++];
      if (!b || stop) return save();
      var bar = document.getElementById('lbFillBar'), t = document.getElementById('lbFillMsg');
      if (bar) bar.style.width = Math.round(i / todo.length * 100) + '%'; if (t) t.textContent = i + ' de ' + todo.length + ' · encontradas ' + got + ' · ' + b.nombre;
      if (task) task.set(i + ' de ' + todo.length + ' · encontradas ' + got);
      var b0 = b, cached = null;
      epubFill(b, task).then(function (be) {
        b = be;
        if (b.portada && b.descripcion) return {};
        cached = metaFor(b); if (cached && !cached.c && !b.portada) cached = null;   // sin portada: se vuelve a buscar
        return (cached ? Promise.resolve(cached) : MV.bookShelf.fetchMeta({ key: mkey(b), name: b.nombre + (b.autor ? ' - ' + b.autor : '') }, true)).catch(function () { return {}; });
      }).then(function (m) {
        var o = merge(b, m); if (o.portada !== b0.portada || o.descripcion !== b0.descripcion || o.nombre !== b0.nombre || o.ep !== b0.ep) { upd[b.id] = o; if (o.portada !== b0.portada || o.descripcion !== b0.descripcion) got++; if (++nUpd % 20 === 0) pushQuiet(raw().map(function (y) { return upd[y.id] || y; })); }
        MV.sleep(cached || (b.portada && b.descripcion) ? 0 : 700).then(next);
      });
    }); })();
  }

  // ---------- Publicar una carpeta entera (Google Drive, MEGA, MediaFire o Internet Archive): cada libro con su información buscada sola ----------
  function folderForm() {
    MV.modal('<h2>Publicar una carpeta</h2><p class="muted">Pega el enlace de una carpeta compartida como pública (Drive, MEGA, MediaFire) o de un ítem o colección de Internet Archive (archive.org/details/…). MiVibra trae todos los libros de adentro (también de las subcarpetas) y busca solo la portada, el autor y la sinopsis de cada uno.</p>' +
      '<label class="muted" style="display:block;margin:10px 0 4px;font-size:13px">Enlaces de las carpetas (uno por línea, se publican uno tras otro)</label><textarea class="in f" id="lbfd-url" rows="3" style="height:auto;min-height:84px;resize:vertical" placeholder="Drive, MEGA, MediaFire o archive.org/details/…  (varios: uno por línea)"></textarea>' +
      '<label class="muted" style="display:block;margin:10px 0 4px;font-size:13px">Categoría (opcional: si la dejas vacía se usa el nombre de cada subcarpeta)</label><input class="in f" id="lbfd-cat" placeholder="Ej: Clásicos de dominio público">' +
      '<label class="muted" style="display:block;margin:10px 0 4px;font-size:13px">Créditos y licencia</label><input class="in f" id="lbfd-cred" value="Dominio público">' +
      '<div class="chips" style="margin-top:10px">' + Object.keys(KIND).map(function (k) { return '<button class="chip f' + (k === fdKind ? ' on' : '') + '" data-act="lbFdKind" data-arg="' + k + '">' + KIND[k] + '</button>'; }).join('') + '</div>' +
      '<p id="lbfd-msg" class="muted" style="min-height:22px;margin:12px 0 0"></p>' +
      '<div class="btns"><button class="btn f" data-act="lbFdGo" id="lbfd-go">Buscar libros y publicar</button><button class="btn ghost f" data-act="lbFdBg" id="lbfd-bg" hidden>Seguir en segundo plano</button><button class="btn ghost f" data-act="closeModal">Cerrar</button></div>');
  }
  var fdKind = 'libro', fdBusy = false, fdBg = false, fdTask = null;
  /** Varios enlaces (uno por línea): se publican uno tras otro en segundo plano */
  var FDR = false;
  function folderGo(rs) {
    if (fdBusy) return;
    FDR = !!rs;
    var el = document.getElementById('lbfd-url'), gv = function (id) { var e = document.getElementById(id); return e ? e.value.trim() : ''; };
    var urls = rs ? rs.urls.slice() : (el ? el.value : '').split(/[\s,]+/).filter(function (u) { return /^https?:\/\//.test(u); });
    FDC = rs ? (rs.opt || FDC) : { cat: gv('lbfd-cat'), cred: gv('lbfd-cred') };
    // Lo que falta queda guardado: si actualizas la app o se cierra, se retoma solo al abrirla
    var saveQ = function (k) { var rest = urls.slice(k); MV.save('pubQ_libreria', rest.length ? { urls: rest, opt: FDC } : null); };
    saveQ(0);
    if (urls.length <= 1 && !rs) { FDN = ''; return folderGo1(urls[0] || '', true).then(function () { saveQ(1); }); }
    var k = 0, res = [];
    var t0 = Date.now();
    (function next() { var u = MV.bgStopAt && MV.bgStopAt['Librería'] > t0 ? null : urls[k++]; if (!u) { saveQ(urls.length); MV.toast('Librería: ' + res.join(' · '), 8000); return; } FDN = 'Enlace ' + k + ' de ' + urls.length + ' · '; folderGo1(u, k === urls.length).then(function (r) { res.push('enlace ' + k + ': ' + r); saveQ(k); next(); }); })();
  }
  // ---------- Diario de lo publicado que aún no llegó a la nube ----------
  var JT = null, JL = null;
  // (lo anotado que ya esté en la nube se descarta al retomar, comparando enlace y archivo)
  function journal(out) {
    JL = out;
    clearTimeout(JT); JT = setTimeout(function () { MV.idbSet('pubPend_libreria', JL && JL.length ? JL.slice() : null); }, 400);
  }
  function journalClear() { clearTimeout(JT); JL = null; MV.idbSet('pubPend_libreria', null); }
  /** Al abrir: lo que quedó anotado y no alcanzó a subirse se sube primero */
  function flushJournal() {
    return MV.idbGet('pubPend_libreria').catch(function () { return null; }).then(function (pend) {
      if (!pend || !pend.length) return 0;
      var cur = raw(), have = {}; cur.forEach(function (b) { have[b.url + '|' + (b.entry || '')] = 1; });
      var add = pend.filter(function (b) { return b && b.url && !have[b.url + '|' + (b.entry || '')]; });
      if (!add.length) { MV.idbSet('pubPend_libreria', null); return 0; }
      return pushQuiet(add.concat(cur)).then(function () {
        if (MV.acct.pushError) return 0;
        MV.idbSet('pubPend_libreria', null); return add.length;
      });
    });
  }
  function resumeQ() {
    var q = MV.load('pubQ_libreria', null);
    if (!q || !q.urls || !q.urls.length) {
      // sin cola pero con libros anotados: se suben igual
      var t0 = 0; (function w0() { if (++t0 > 60) return; if (!(isAdmin() && MV.acct && MV.acct.partReady && MV.acct.partReady('libros'))) return setTimeout(w0, 2000);
        flushJournal().then(function (n) { if (n) MV.toast('Librería: se guardaron ' + n + ' libros que quedaron pendientes', 5000); }); })();
      return;
    }
    var tries = 0;
    (function wait() {
      if (++tries > 60) return;
      if (!(isAdmin() && MV.acct && MV.acct.partReady && MV.acct.partReady('libros'))) return setTimeout(wait, 2000);
      flushJournal().then(function (n) {
        MV.toast('Retomando la publicación de la Librería' + (n ? ': ya van ' + n + ' libros guardados, sigo con los que faltan' : ' (' + q.urls.length + (q.urls.length === 1 ? ' enlace' : ' enlaces') + ')'), 6000);
        fdBg = true; folderGo(q);
      });
    })();
  }
  setTimeout(resumeQ, 5000);
  var FDN = '';
  function folderGo1(url, last) {
    if (fdBusy) return Promise.resolve('ocupado');
    var v = function (id) { var e = document.getElementById(id); return e ? e.value.trim() : ''; }, msg = function (t) { var e = document.getElementById('lbfd-msg'); if (e && !fdBg) e.textContent = t; if (fdTask) fdTask.set(t); };
    var cat = v('lbfd-cat') || FDC.cat, cred = v('lbfd-cred') || FDC.cred; FDC = { cat: cat, cred: cred };
    if (url !== 'local:' && !/^https?:\/\//.test(url)) { msg('Pega el enlace de la carpeta (empieza por https://). Puedes poner varios, uno por línea.'); return Promise.resolve('sin enlace'); }
    if (!MV.cloudBooks) { msg('Actualiza la app para usar esta opción.'); return Promise.resolve('actualiza la app'); }
    var msg0 = msg; msg = function (t) { msg0(FDN + t); };
    fdBusy = true; fdBg = FDR; var go = document.getElementById('lbfd-go'); if (go) go.disabled = true;
    fdTask = MV.bg ? MV.bg.start('Librería') : null; var bgb = document.getElementById('lbfd-bg'); if (bgb) bgb.hidden = false;
    msg('Leyendo la carpeta…');
    var base = raw(), saveP = Promise.resolve();
    // lo nuevo se une siempre con lo que haya en la nube en ese momento (no con una copia vieja)
    function mergeNew(items) { var cur = raw(), have = {}; cur.forEach(function (b) { have[b.url + '|' + (b.entry || '')] = 1; }); return items.filter(function (b) { return !have[b.url + '|' + (b.entry || '')]; }).concat(cur); }
    return (url === 'local:' ? Promise.resolve(LOCAL_UP || []) : MV.cloudBooks(url)).then(function (files) {
      files = (files || []).filter(function (f) { return f.url; });
      if (!files.length) {
        var seen = MV.cloudSeen ? MV.cloudSeen() : [];
        if (seen.private) throw new Error('Google Drive pide iniciar sesión: comparte la carpeta como «Cualquier persona con el enlace» y vuelve a intentar.');
        if (seen.length) throw new Error('La carpeta tiene ' + seen.length + ' elementos pero ninguno es un libro (PDF, EPUB, CBZ, CBR) ni un comprimido (.zip, .rar, .7z). Por ejemplo: ' + seen.slice(0, 4).join(', '));
        throw new Error('No pude leer nada en esa carpeta. Revisa que el enlace sea de la carpeta (drive.google.com/drive/folders/…) y que esté compartida como «Cualquier persona con el enlace».');
      }
      // Los comprimidos (.zip, .rar, .7z) se abren para ver qué libros traen; cada libro se publica por separado
      var packs = files.filter(function (f) { return f.pack; }), loose = files.filter(function (f) { return !f.pack; }), pi = 0;
      function nextPack() {
        if (fdTask && fdTask.stopped && fdTask.stopped()) return Promise.resolve();
        if (fdTask && fdTask.gate && fdTask._paused && fdTask._paused()) return fdTask.gate().then(nextPack);
        var pk = packs[pi++]; if (!pk) return Promise.resolve();
        if (!(window.Android && window.Android.bookPack)) throw new Error('Para abrir los comprimidos publica la carpeta desde la app instalada (TV, celular o PC)');
        msg('Abriendo ' + (pk.file || pk.title) + ' (' + pi + ' de ' + packs.length + ')…');
        var src = { then: function (f) { return (MV.bookSrc ? MV.bookSrc({ url: pk.url }) : Promise.resolve(pk.url)).then(f); } };
        return MV.packEntries('lib', pk.url, function () { return src.then(function (u) { return MV.call('bookPack', [JSON.stringify({ url: u })], function (p) { if (p >= 0) msg('Abriendo ' + (pk.file || pk.title) + ': ' + p + '%'); }); }); }).then(function (d) {
          (d.entries || []).forEach(function (e) { if (/\.(pdf|epub|cbz|cbr|cb7)$/i.test(e.name)) loose.push({ url: pk.url, entry: e.name, title: String(e.name).split('/').pop(), path: (pk.path ? pk.path + ' / ' : '') + (pk.title || '') }); });
        }).catch(function (e) {
          if (MV.isQuota && MV.isQuota(e)) { pi--; return MV.quotaWait(fdTask); }   // MEGA sin cuota: se espera y se abre el mismo
          msg('No pude abrir ' + (pk.file || pk.title) + ': ' + (e.message || ''));
        }).then(nextPack);
      }
      return nextPack().then(function () { return loose; });
    }).then(function (files) {
      if (!files.length) throw new Error('No encontré libros en esa carpeta ni dentro de sus comprimidos');
      var have = {}; raw().forEach(function (b) { have[b.url + '|' + (b.entry || '')] = 1; });
      files = files.filter(function (f) { return !have[f.url + '|' + (f.entry || '')]; });
      if (!files.length) throw new Error('Todos los libros de esa carpeta ya están en la Librería');
      var out = [], i = 0, done = 0, stamp = Date.now(), seq = 0;
      var fm = MV.bookShelf && MV.bookShelf.fetchMeta;
      function one() { return (fdTask && fdTask.gate ? fdTask.gate() : Promise.resolve()).then(function () { if (fdTask && fdTask.stopped && fdTask.stopped()) return; return one0(); }); }
      function one0() {
        var f = files[i++]; if (!f) return Promise.resolve();
        var title = String(f.title || 'Libro').replace(/\.(pdf|epub|cbz|cbr|cb7|mobi|azw3?)$/i, '').replace(/_+/g, ' ').trim();
        var m0 = title.split(/\s+[-–—]\s+/), name = m0[0], auth = m0.length > 1 ? m0.slice(1).join(' ') : '';
        var grp = String(f.path || '').split(' / ').pop();
        var b0 = { id: 'l-' + (stamp + (seq++)).toString(36), tipo: fdKind, nombre: name, autor: auth, url: f.url, entry: f.entry || undefined, archivo: /\.\w{2,4}$/.test(f.title || '') ? String(f.title).slice(-60) : undefined, portada: '', descripcion: '',
          categoria: cat || grp || '', paginas: '', idioma: '', creditos: cred, fecha: new Date().toISOString().slice(0, 10), at: Date.now() };
        // Primero lo que trae el EPUB (portada y sinopsis reales); lo que falte se busca en internet
        return epubFill(b0, fdTask).then(function (b1) {
          if (b1.portada && b1.descripcion) return [b1, {}];
          var nm = b1.nombre + (b1.autor && b1.autor !== auth ? ' - ' + b1.autor : '');
          return (fm ? fm({ key: 'libpub:' + f.url + (f.entry || ''), name: b1.ep && b1.nombre !== name ? nm : title }).catch(function () { return {}; }) : Promise.resolve({})).then(function (m) { return [b1, m || {}]; });
        }).then(function (r) {
          var m = r[1], b1 = r[0];
          if (!b1.categoria && m.g && m.g[0]) b1.categoria = m.g[0];
          out.push(merge(b1, m));
          var lastB = out[out.length - 1];
          if (!lastB.portada && f.iaCover && files.filter(function (y) { return y.ia === f.ia; }).length <= 2) lastB.portada = f.iaCover;   // la portada que trae el ítem
          done++; msg('Leyendo portadas e información: ' + done + ' de ' + files.length + '…');
          // Cada libro queda anotado en el equipo (si el celular se apaga o se reinicia, no se pierde)
          // y cada 20 se sube a la nube para todos
          journal(out);
          if (out.length % 20 === 0) { var snap = out.slice(); saveP = saveP.then(function () { return pushQuiet(mergeNew(snap)); }); }
        }).then(one);
      }
      return Promise.all([one(), one(), one()]).then(function () { return out; });
    }).then(function (out) {
      return saveP.then(function () {
        var list = mergeNew(out); journalClear();
        fdBusy = false; if (go) go.disabled = false; if (!fdBg && last) MV.closeModal(true); if (fdTask) { fdTask.done(); fdTask = null; }
        var m = out.length + (out.length === 1 ? ' libro publicado' : ' libros publicados');
        if (last && !FDN) publish(list, m + ' en la Librería'); else return pushQuiet(list).then(function () { return m; });
        return m;
      });
    }).catch(function (e) { fdBusy = false; if (go) go.disabled = false; var m = e.message || 'No se pudo leer la carpeta'; if (fdTask) { fdTask.done(fdBg ? 'Librería: ' + m : ''); fdTask = null; } msg(m); return m; });
  }
  var FDC = { cat: '', cred: '' };
  // ---------- Subir libros que tienes en el celular (EPUB, PDF, CBZ): se guardan en tu Firebase Storage y se publican como los de una carpeta ----------
  var LOCAL_UP = null, LOCAL_PICK = [], UPDONE = [];
  var stP = null;
  function storage() {
    if (stP) return stP;
    stP = MV.sync.load().then(function (f) {
      if (f.storage) return f.storage();
      return new Promise(function (res, rej) {
        var sc = document.createElement('script'); sc.src = 'https://www.gstatic.com/firebasejs/10.12.2/firebase-storage-compat.js';
        sc.onload = function () { try { res(f.storage()); } catch (e) { rej(e); } }; sc.onerror = function () { stP = null; rej(new Error('Sin conexión con Firebase')); };
        document.head.appendChild(sc);
      });
    });
    return stP;
  }
  function localForm() {
    LOCAL_PICK = [];
    MV.modal('<h2>Subir libros del celular</h2><p class="muted">Elige los archivos (EPUB, PDF o CBZ). Se suben a tu Firebase Storage (si no lo tienes activo, usa «carpeta en la nube» o «Telegram») y se publican en la Librería con su portada e información buscada sola. Sube solo libros que puedas compartir (por ejemplo, de dominio público).</p>' +
      '<div class="btns" style="justify-content:flex-start"><button class="btn ghost f" data-act="lbLocalPick">Elegir archivos</button></div><p id="lbloc-n" class="muted" style="margin:6px 0 0">Ningún archivo elegido</p>' +
      '<label class="muted" style="display:block;margin:10px 0 4px;font-size:13px">Categoría (opcional)</label><input class="in f" id="lbfd-cat" value="' + esc(FDC.cat || '') + '">' +
      '<label class="muted" style="display:block;margin:10px 0 4px;font-size:13px">Créditos y licencia</label><input class="in f" id="lbfd-cred" value="Dominio público">' +
      '<p id="lbfd-msg" class="muted" style="min-height:22px;margin:12px 0 0"></p>' +
      '<div class="btns"><button class="btn f" data-act="lbLocalGo" id="lbfd-go">Subir y publicar</button><button class="btn ghost f" data-act="closeModal">Cancelar</button></div>');
  }
  function localPick() {
    if (!MV.native) return MV.toast('Disponible en la app instalada');
    MV.call('pickFiles', ['libros']).then(function (items) {
      var ok = (items || []).filter(function (x) { return /\.(epub|pdf|cbz)$/i.test(x.name); });
      LOCAL_PICK = LOCAL_PICK.concat(ok).filter(function (x, i, a) { return a.findIndex(function (y) { return y.path === x.path; }) === i; });
      var el = document.getElementById('lbloc-n'); if (el) el.textContent = LOCAL_PICK.length + (LOCAL_PICK.length === 1 ? ' archivo elegido' : ' archivos elegidos') + (ok.length < (items || []).length ? ' (se omitieron los que no son EPUB, PDF o CBZ)' : '');
    }).catch(function (e) { if (e.message !== 'cancel') MV.toast(e.message, 5000); });
  }
  function localGo() {
    if (fdBusy) return;
    if (!LOCAL_PICK.length && !UPDONE.length) { var m0 = document.getElementById('lbfd-msg'); if (m0) m0.textContent = 'Primero elige los archivos.'; return; }
    var files = LOCAL_PICK.slice(), up = UPDONE, k = 0, go = document.getElementById('lbfd-go'); if (go) go.disabled = true;
    var msg = function (t) { var e = document.getElementById('lbfd-msg'); if (e) e.textContent = t; };
    var uid = MV.acct && MV.acct.user && MV.acct.user() ? MV.acct.user().uid : 'admin';
    storage().then(function (st) {
      return (function next() {
        var f = files[k++]; if (!f) return;
        var ct = /\.pdf$/i.test(f.name) ? 'application/pdf' : /\.cbz$/i.test(f.name) ? 'application/vnd.comicbook+zip' : 'application/epub+zip';
        var path = 'libros/' + Date.now().toString(36) + '-' + String(f.name).replace(/[^\w.\- ]+/g, '_').slice(-90);
        msg('Subiendo ' + k + ' de ' + files.length + ': ' + f.name + '…');
        return fetch(MV.mediaUrl(f.path, String(f.ext || 'epub'))).then(function (r) { if (!r.ok) throw new Error('No se pudo leer ' + f.name); return r.blob(); }).then(function (blob) {
          return new Promise(function (res, rej) {
            var ref = st.ref(path), task = ref.put(blob, { contentType: ct, customMetadata: { by: uid } });
            task.on('state_changed', function (sn) { if (sn.totalBytes) msg('Subiendo ' + k + ' de ' + files.length + ': ' + f.name + ' · ' + Math.round(sn.bytesTransferred * 100 / sn.totalBytes) + '%'); },
              function (e) { rej(new Error(/bucket|project-not-found|retry-limit|unknown|404/i.test(e.code || e.message || '') ? 'Tu Firebase no tiene Storage activo. Publica los libros desde una carpeta en la nube o desde tu canal de Telegram: no lo necesitan.' : /unauthorized|permission/i.test(e.code || e.message || '') ? 'Firebase no dejó subir: publica las reglas de Storage (storage.rules del repositorio, con tu correo)' : (e.message || 'No se pudo subir'))); },
              function () { ref.getDownloadURL().then(function (u) { up.push({ url: u, title: f.name }); res(); }, rej); });
          });
        }).then(next);
      })();
    }).then(function () {
      LOCAL_UP = up.slice(); LOCAL_PICK = []; UPDONE = [];
      if (go) go.disabled = false;
      return folderGo1('local:', true).then(function () { LOCAL_UP = null; });
    }).catch(function (e) {
      if (go) go.disabled = false;
      // Lo que ya subió no se pierde: al volver a tocar el botón sigue con lo que falta
      LOCAL_PICK = files.slice(Math.max(0, k - 1));
      msg(((e && e.message) || 'Se cortó la subida') + (up.length ? ' · ' + up.length + ' ya subidos: toca «Subir y publicar» para seguir.' : ''));
    });
  }
  function pushQuiet(list) {
    if (!MV.acct || !MV.acct.push) return Promise.resolve();
    return MV.acct.push({ librosExtra: list }).then(function () { if (MV.acct.pushError) return; if (MV.acct.config) MV.acct.config.librosExtra = list; MV.save('librosExtra', list); });
  }

  MV.ACT.lbRelink = function () { MV.relink({ raw: raw, urlOf: function (b) { return b.url; }, entryOf: function (b) { return b.entry; }, setUrl: function (b, u) { return Object.assign({}, b, { url: u }); }, push: pushQuiet, list: function (u) { return MV.cloudBooks(u); } }); };
  Object.assign(MV.ACT, {
    lbFolder: function () { fdKind = 'libro'; folderForm(); },
    lbLocal: function () { fdKind = 'libro'; localForm(); },
    lbLocalPick: function () { localPick(); },
    lbLocalGo: function () { localGo(); },
    lbFdKind: function (k, el) { fdKind = k; var p = el && el.parentNode; if (p) [].forEach.call(p.children, function (c) { c.classList.toggle('on', c === el); }); },
    lbFdGo: function () { folderGo(); },
    lbFdBg: function () { fdBg = true; MV.closeModal(true); MV.toast('Sigo publicando en segundo plano: puedes seguir usando la app', 3500); },
    lbFill: function () { fillAll(); },
    lbGo: function () { MV.go('libreria'); },
    lbCat: function (c) { cat = c; MV.rerender(); },
    lbOpen: function (id) { var b = byId(id); if (b) detail(b); },
    lbRead: function (id) { var b = byId(id); if (!b) return; MV.closeModal(true); if (MV.openBook) MV.openBook(item(b)); },
    lbSave: function (id) { var s = saved(); if (s[id]) delete s[id]; else s[id] = Date.now(); MV.save('libreriaSaved', s); var b = byId(id); MV.toast(s[id] ? 'Guardado en tu Lectura' : 'Se quitó de tu Lectura', 2500); if (b) { MV.closeModal(true); detail(b); } },
    lbNew: function () { form(null); },
    lbEdit: function (id) { var b = byId(id); if (b) { MV.closeModal(true); form(b); } },
    lbKind: function (k) { readForm(); F.tipo = k; MV.closeModal(true); form(); },
    lbRemove: function (id) { var b = byId(id); if (!b) return; MV.confirm('¿Eliminar «' + b.nombre + '» de la Librería?', 'Deja de aparecer para todos.', 'Eliminar').then(function (ok) { if (ok) { MV.closeModal(true); forget([id]); MV.rerender(); publish(raw(), 'Se eliminó de la Librería'); } }); },
    // Eliminar varios a la vez
    lbSelect: function () { SEL = SEL ? null : {}; MV.rerender(); },
    lbPick: function (id, el) { if (!SEL) return; if (SEL[id]) delete SEL[id]; else SEL[id] = 1; if (el) el.classList.toggle('picked', !!SEL[id]); var c = document.getElementById('lbSelN'); if (c) c.textContent = Object.keys(SEL).length; },
    lbPickAll: function () { if (!SEL) return; LASTLIST.slice(0, LIM).forEach(function (b) { SEL[b.id] = 1; }); MV.rerender(); },
    lbPickNone: function () { if (SEL) { SEL = {}; MV.rerender(); } },
    lbDelSel: function () {
      var ids = SEL ? Object.keys(SEL) : []; if (!ids.length) return MV.toast('Toca los libros que quieres eliminar');
      MV.confirm('¿Eliminar ' + ids.length + (ids.length === 1 ? ' libro' : ' libros') + ' de la Librería?', 'Dejan de aparecer para todos.', 'Eliminar').then(function (ok) {
        if (!ok) return; forget(ids); SEL = null; MV.rerender();
        publish(raw(), ids.length + (ids.length === 1 ? ' libro eliminado' : ' libros eliminados'), true);
      });
    },
    lbMore: function () { LIM += 300; MV.rerender(); },
    lbSaveForm: function () {
      readForm(); var b = F;
      if (!b.nombre || !/^https?:\/\//.test(b.url || '')) return MV.toast('Escribe el título y un enlace que empiece por https://', 4000);
      var slug = String(b.nombre).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').slice(0, 30);
      var out = { id: b.id || ('l-' + slug + '-' + Date.now().toString(36)), tipo: b.tipo || 'libro' };
      FIELDS.forEach(function (f) { out[f[0]] = b[f[0]] || ''; });
      if (b.entry) out.entry = b.entry; if (b.archivo) out.archivo = b.archivo;
      if (b.ep && b.id && byId(b.id) && byId(b.id).url === out.url) out.ep = 1;
      out.fecha = b.fecha || new Date().toISOString().slice(0, 10); out.at = Date.now();
      var fm = MV.bookShelf && MV.bookShelf.fetchMeta, need = !out.portada || !out.descripcion;
      var btn = document.querySelector('[data-act="lbSaveForm"]'); if (btn && need) { btn.disabled = true; btn.textContent = 'Buscando portada e información…'; }
      var typed = { nombre: out.nombre, autor: out.autor, descripcion: out.descripcion, portada: out.portada };
      (need && !out.ep ? epubFill(out) : Promise.resolve(out)).then(function (e) {
        // Lo que escribiste a mano manda sobre lo del EPUB
        Object.keys(typed).forEach(function (k) { if (typed[k]) e[k] = typed[k]; });
        out = e; need = !out.portada || !out.descripcion;
        return need && fm ? fm({ key: 'libpub:' + out.url, name: out.nombre + (out.autor ? ' - ' + out.autor : '') }).catch(function () { return {}; }) : {};
      }).then(function (m) {
        var o = merge(out, m || {});
        var list = raw().filter(function (x) { return x.id !== o.id; }); list.unshift(o);
        MV.closeModal(true); publish(list, (b.id ? 'Cambios publicados: ' : 'Publicado en la Librería: ') + o.nombre + (o.portada ? '' : ' (no encontré la portada: puedes ponerla editando el libro)'));
      });
    }
  });
  if (MV.on) MV.on('acct', function () { if (MV.viewName && (MV.viewName() === 'libreria' || MV.viewName() === 'books') && !MV.modalOpen()) MV.rerender(); });

  var css = document.createElement('style');
  css.textContent =
    '.lb-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(118px,1fr));gap:12px}.lb-grid .lb-cover{border-radius:10px;padding:8px}.lb-grid .lb-cover b{font-size:12px}.lb-grid .lb-card>span{font-size:11.5px}.lb-grid .lb-card{gap:5px}.lb-grid .lb-del{width:26px;height:26px;right:5px;top:5px;font-size:11px}.lb-grid .td-tag{font-size:9.5px;padding:2px 7px;left:6px;top:6px}' +
    '.lb-wrap{position:relative}.lb-del{position:absolute;right:8px;top:8px;width:34px;height:34px;border-radius:50%;border:1px solid var(--line);background:rgba(0,0,0,.55);color:#fff}' +
    '.lb-card{width:100%;display:flex;flex-direction:column;gap:8px;padding:0;border:0;background:none;color:inherit;text-align:left;cursor:pointer;font:inherit}' +
    '.lb-card>span{font-size:13px;opacity:.7;padding:0 4px}' +
    '.lb-cover{position:relative;width:100%;aspect-ratio:2/3;border-radius:14px;overflow:hidden;background:linear-gradient(160deg,var(--glass),rgba(255,255,255,.02));border:1px solid var(--line);display:flex;align-items:flex-end;padding:12px}' +
    '.lb-cover b{font-size:15px;line-height:1.2}.lb-cover img{position:absolute;top:0;left:0;width:100%;height:100%;object-fit:cover}' +
    '.lb-card:focus .lb-cover{outline:3px solid var(--accent);outline-offset:2px}' +
    '.lb-det{grid-template-columns:minmax(0,260px) 1fr!important}.lb-det .lb-cover{width:100%}' +
    '@media (max-width:820px){.lb-det{grid-template-columns:1fr!important}.lb-det .lb-cover{max-width:220px}}';
  document.head.appendChild(css);
})();
