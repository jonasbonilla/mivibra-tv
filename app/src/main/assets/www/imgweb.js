/* MiVibra TV · Carátulas guardadas en televisores LG (webOS) y Samsung (Tizen).
   Allí no hay parte nativa (en Android lo hace ImgCache.kt): cada póster se pide una vez, se reduce al tamaño que se ve
   (360 px) y se guarda en el almacenamiento del navegador del TV. Además solo se cargan las imágenes que están en pantalla
   o a punto de entrar: así la memoria no se llena con cientos de pósters a tamaño completo.
   Si un servidor no deja leer su imagen (sin permiso CORS), esa imagen se carga normal. */
(function () {
  'use strict';
  var MV = window.MV;
  if (!MV || !MV.device || !MV.device.webtv) { if (MV) MV.imgHtml = function (h) { return h; }; return; }
  var BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  var MAXW = 360, CAP = 2500, URLS = {}, LIVE = [], IDX = null, dirty = 0, busy = 0, Q = [];

  /** Antes de dibujar: las imágenes de internet esperan a estar cerca de la pantalla */
  MV.imgHtml = function (html) {
    return String(html).replace(/<img([^>]*?)\ssrc="(https?:\/\/[^"]+)"/g, function (m, a, u) { return '<img' + a + ' data-mvsrc="' + u + '" src="' + BLANK + '"'; });
  };

  function index() { if (IDX) return Promise.resolve(IDX); return MV.idbGet('imgIndex').catch(function () { return null; }).then(function (x) { IDX = x && x.k ? x : { k: [] }; return IDX; }); }
  function touch(u) { var i = IDX.k.indexOf(u); if (i >= 0) IDX.k.splice(i, 1); IDX.k.push(u); if (++dirty % 20 === 0) saveIdx(); }
  function saveIdx() {
    // Tope de carátulas guardadas: se borran las que hace más tiempo no se ven
    if (IDX.k.length > CAP) IDX.k.splice(0, IDX.k.length - Math.round(CAP * 0.85)).forEach(function (u) { MV.idbDel('img:' + u); });
    MV.idbSet('imgIndex', IDX);
  }
  window.addEventListener('pagehide', function () { if (IDX && dirty) saveIdx(); });

  function shrink(blob) {
    return new Promise(function (res) {
      var u = URL.createObjectURL(blob), im = new Image();
      im.onload = function () {
        try {
          var w = im.naturalWidth, h = im.naturalHeight;
          if (!w || w <= MAXW) { URL.revokeObjectURL(u); return res(blob); }
          var c = document.createElement('canvas'); c.width = MAXW; c.height = Math.max(1, Math.round(h * MAXW / w));
          c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
          if (c.toBlob) c.toBlob(function (b) { res(b && b.size < blob.size ? b : blob); }, 'image/jpeg', 0.82); else res(blob);
        } catch (e) { URL.revokeObjectURL(u); res(blob); }
      };
      im.onerror = function () { URL.revokeObjectURL(u); res(blob); };
      im.src = u;
    });
  }
  function getImg(u) {
    if (URLS[u]) return Promise.resolve(URLS[u]);
    return index().then(function () { return MV.idbGet('img:' + u).catch(function () { return null; }); }).then(function (b) {
      if (b && b.size) { touch(u); return URLS[u] = URL.createObjectURL(b); }
      return fetch(u, { mode: 'cors', credentials: 'omit' }).then(function (r) { if (!r.ok) throw 0; return r.blob(); }).then(function (raw) {
        if (!/^image\//.test(raw.type || 'image/')) throw 0;
        return shrink(raw);
      }).then(function (s) {
        MV.idbSet('img:' + u, s); touch(u);
        return URLS[u] = URL.createObjectURL(s);
      });
    });
  }
  // De a 4 a la vez (el TV se traba si se piden decenas juntas)
  function pump() {
    // Con un video abierto no se descargan ni reducen carátulas: le quitaban fuerza al reproductor y se trababa
    if (MV.playing) return;
    while (busy < 4 && Q.length) {
      (function (el) {
        var u = el.getAttribute('data-mvsrc'); if (!u || el.isConnected === false) return;
        busy++;
        getImg(u).then(function (src) { el.src = src; }, function () { el.src = u; }).then(function () { el.removeAttribute('data-mvsrc'); busy--; pump(); });
      })(Q.shift());
    }
  }
  var io = 'IntersectionObserver' in window ? new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { io.unobserve(e.target); Q.push(e.target); } }); pump();
  }, { rootMargin: '600px 600px' }) : null;
  function scan(root) {
    var els = (root || document).querySelectorAll('img[data-mvsrc]');
    for (var i = 0; i < els.length; i++) { var el = els[i]; if (el._mvs) continue; el._mvs = 1; if (io) io.observe(el); else Q.push(el); }
    pump();
  }
  MV.imgScan = scan;
  // Cada vez que se dibuja algo nuevo, se buscan sus imágenes
  new MutationObserver(function (ms) { if (MV.playing) return; var any = false; for (var i = 0; i < ms.length; i++) if (ms[i].addedNodes.length) { any = true; break; } if (any) scan(document); })
    .observe(document.documentElement, { childList: true, subtree: true });
  // Las direcciones de imágenes que ya no están en pantalla se liberan de la memoria cada tanto
  setInterval(function () {
    var used = {}; [].forEach.call(document.images, function (im) { used[im.src] = 1; });
    Object.keys(URLS).forEach(function (u) { if (!used[URLS[u]]) { URL.revokeObjectURL(URLS[u]); delete URLS[u]; } });
  }, 60000);
})();
