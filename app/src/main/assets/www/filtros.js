/* MiVibra TV · Filtros de las tiendas (Librería, Música de MiVibra, Tienda de juegos).
   Una fila de botones «Autor: Todos ▾», «Género: Rock ▾»…: cada uno abre la lista de opciones con cuántos hay de cada una
   (con buscador si son muchas). También el orden (recientes, A–Z…). El estado queda guardado por tienda. */
(function () {
  'use strict';
  var MV = window.MV; if (!MV) return;
  var esc = MV.esc || function (s) { return String(s); };
  var ST = MV.load('flt', {}) || {}, DEFS = {}, OPEN = null;
  function st(id) { return ST[id] = ST[id] || {}; }
  function save() { MV.save('flt', ST); }
  function vals(def, it) { var v = def.of(it); return (Array.isArray(v) ? v : [v]).map(function (x) { return String(x || '').trim(); }).filter(Boolean); }

  MV.flt = {
    /** Aplica los filtros y el orden. defs: [{ key, label, of(item) }] · sorts: [[clave, nombre, comparador]] */
    apply: function (id, items, defs, sorts) {
      DEFS[id] = { defs: defs, sorts: sorts || [], items: items };
      var s = st(id), out = items.filter(function (it) {
        return defs.every(function (d) { var cur = s[d.key]; return !cur || vals(d, it).some(function (v) { return v.toLowerCase() === cur.toLowerCase(); }); });
      });
      var so = (sorts || []).filter(function (x) { return x[0] === s._sort; })[0];
      if (so && so[2]) out = out.slice().sort(so[2]);
      return out;
    },
    /** Fila de botones de filtro (después de apply) */
    bar: function (id) {
      var D = DEFS[id]; if (!D) return '';
      var s = st(id), any = false;
      var h = D.defs.map(function (d) {
        var n = {}; D.items.forEach(function (it) { vals(d, it).forEach(function (v) { n[v.toLowerCase()] = 1; }); });
        if (Object.keys(n).length < 2 && !s[d.key]) return '';   // un filtro con una sola opción no sirve
        if (s[d.key]) any = true;
        return '<button class="chip f' + (s[d.key] ? ' on' : '') + '" data-act="fltOpen" data-arg="' + esc(id + '|' + d.key) + '">' + esc(d.label) + ': ' + esc(s[d.key] || 'Todos') + ' ▾</button>';
      }).join('');
      if (D.sorts.length) { var so = D.sorts.filter(function (x) { return x[0] === s._sort; })[0] || D.sorts[0]; h += '<button class="chip f" data-act="fltOpen" data-arg="' + esc(id + '|_sort') + '">Orden: ' + esc(so[1]) + ' ▾</button>'; }
      if (any) h += '<button class="chip f" data-act="fltClear" data-arg="' + esc(id) + '">✕ Quitar filtros</button>';
      return h ? '<div class="chips flt-bar" style="margin:0 0 14px;flex-wrap:wrap;overflow:visible">' + h + '</div>' : '';
    },
    active: function (id) { var s = st(id); return Object.keys(s).some(function (k) { return k !== '_sort' && s[k]; }); },
    set: function (id, key, v) { st(id)[key] = v || ''; save(); }
  };

  function pick(id, key, q) {
    var D = DEFS[id]; if (!D) return; OPEN = { id: id, key: key };
    var s = st(id), opts;
    if (key === '_sort') {
      MV.modal('<h2>Ordenar</h2>' + D.sorts.map(function (x, i) { return '<button class="line f" data-act="fltSet" data-arg="' + i + '"' + ((s._sort || D.sorts[0][0]) === x[0] ? ' style="border-color:var(--accent)"' : '') + '><div class="t"><b>' + esc(x[1]) + '</b></div></button>'; }).join('') +
        '<div class="btns"><button class="btn ghost f" data-act="closeModal">Cerrar</button></div>');
      return;
    }
    var d = D.defs.filter(function (x) { return x.key === key; })[0]; if (!d) return;
    // Cuántos hay de cada opción, con los otros filtros ya aplicados
    var base = D.items.filter(function (it) { return D.defs.every(function (o) { if (o.key === key) return true; var cur = s[o.key]; return !cur || vals(o, it).some(function (v) { return v.toLowerCase() === cur.toLowerCase(); }); }); });
    var cnt = {}, name = {};
    base.forEach(function (it) { vals(d, it).forEach(function (v) { var k = v.toLowerCase(); cnt[k] = (cnt[k] || 0) + 1; if (!name[k]) name[k] = v; }); });
    opts = Object.keys(cnt).map(function (k) { return [name[k], cnt[k]]; });
    opts.sort(function (a, b) { return d.alpha ? a[0].localeCompare(b[0], 'es') : b[1] - a[1] || a[0].localeCompare(b[0], 'es'); });
    var w = q ? MV.norm(q) : '';
    var shown = w ? opts.filter(function (o) { return MV.norm(o[0]).indexOf(w) >= 0; }) : opts;
    OPEN.opts = shown;
    // En la Librería, cuántos libros hay solo lo ve el superadministrador
    var hideN = id === 'lib' && !(MV.acct && MV.acct.isAdmin && MV.acct.isAdmin()), N = function (n) { return hideN ? '' : n; };
    MV.modal('<h2>' + esc(d.label) + '</h2>' +
      (opts.length > 12 ? '<input class="in f" id="fltQ" placeholder="Buscar ' + esc(d.label.toLowerCase()) + '…" value="' + esc(q || '') + '" autocomplete="off" style="margin-bottom:10px">' : '') +
      '<div style="max-height:56vh;overflow:auto">' +
      '<button class="line f" data-act="fltSet" data-arg="-1"' + (!s[key] ? ' style="border-color:var(--accent)"' : '') + '><div class="t"><b>Todos</b><span>' + N(base.length) + '</span></div></button>' +
      shown.slice(0, 400).map(function (o, i) { return '<button class="line f" data-act="fltSet" data-arg="' + i + '"' + (s[key] && s[key].toLowerCase() === o[0].toLowerCase() ? ' style="border-color:var(--accent)"' : '') + '><div class="t"><b>' + esc(o[0]) + '</b><span>' + N(o[1]) + '</span></div></button>'; }).join('') +
      (shown.length > 400 ? '<p class="muted">Escribe arriba para ver más' + (hideN ? '' : ' (' + shown.length + ')') + '.</p>' : '') + '</div>' +
      '<div class="btns"><button class="btn ghost f" data-act="closeModal">Cerrar</button></div>');
    var inp = document.getElementById('fltQ');
    if (inp) { if (q != null) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
      inp.addEventListener('input', function () { clearTimeout(inp.t); inp.t = setTimeout(function () { pick(id, key, inp.value); }, 300); }); }
  }
  Object.assign(MV.ACT, {
    fltOpen: function (arg) { var p = String(arg).split('|'); pick(p[0], p[1]); },
    fltSet: function (i) {
      if (!OPEN) return; var D = DEFS[OPEN.id], s = st(OPEN.id);
      if (OPEN.key === '_sort') s._sort = D.sorts[+i] ? D.sorts[+i][0] : '';
      else s[OPEN.key] = +i < 0 ? '' : (OPEN.opts[+i] || [''])[0];
      save(); MV.closeModal(true); MV.rerender(); window.scrollTo(0, 0);
    },
    fltClear: function (id) { var s = st(id), so = s._sort; ST[id] = { _sort: so }; save(); MV.rerender(); }
  });
})();
