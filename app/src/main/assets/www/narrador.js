/* MiVibra — Narrador: prepara el texto de los libros para que la voz lo lea como una persona.
   · split(): frases completas, sin cortar «Dr. Pérez» ni «3.500», y con la pausa que pide cada punto, párrafo o título
   · say(): números, romanos, abreviaturas, guiones de diálogo y signos, tal como se dicen en voz alta */
(function (root) {
  'use strict';
  var U = ['cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte', 'veintiuno', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve'];
  var D = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'], C = ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos', 'ochocientos', 'novecientos'];
  function n999(n, g) {
    var o = '';
    if (n === 100) return 'cien';
    if (n > 99) { o = C[Math.floor(n / 100)]; if (g === 'f') o = o.replace(/os$/, 'as'); n %= 100; if (!n) return o; o += ' '; }
    var s = n < 30 ? U[n] : D[Math.floor(n / 10)] + (n % 10 ? ' y ' + U[n % 10] : '');
    if (g && /uno$/.test(s)) s = s.replace(/uno$/, g === 'f' ? 'una' : (n === 21 ? 'ún' : 'un'));
    return o + s;
  }
  /** g: 'm' = antes de un masculino («un libro»), 'f' = femenino («una», «doscientas»), nada = contando */
  function num(n, g) {
    n = Math.floor(n); if (n < 0) return 'menos ' + num(-n, g); if (n < 1000) return n999(n, g);
    if (n < 1e6) { var m = Math.floor(n / 1000), r = n % 1000; return (m === 1 ? 'mil' : n999(m, g === 'f' ? 'f' : 'm') + ' mil') + (r ? ' ' + n999(r, g) : ''); }
    if (n < 1e12) { var M = Math.floor(n / 1e6), q = n % 1e6; return (M === 1 ? 'un millón' : num(M, 'm') + ' millones') + (q ? ' ' + num(q, g) : ''); }
    return String(n).split('').map(function (x) { return U[+x]; }).join(' ');
  }
  var ORD = ['', 'primer', 'segund', 'tercer', 'cuart', 'quint', 'sext', 'séptim', 'octav', 'noven', 'décim'];
  function ord(n, f) { return n > 0 && n <= 10 ? ORD[n] + (f ? 'a' : 'o') : num(n); }
  function roman(s) { var v = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 }, t = 0, i; if (!/^(?=.)M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/.test(s)) return 0; for (i = 0; i < s.length; i++) t += v[s[i]] < (v[s[i + 1]] || 0) ? -v[s[i]] : v[s[i]]; return t; }
  var AB = [
    [/\b[Dd]r\.\s?/g, 'doctor '], [/\b[Dd]ra\.\s?/g, 'doctora '], [/\b[Ss]r\.\s?/g, 'señor '], [/\b[Ss]ra\.\s?/g, 'señora '], [/\b[Ss]rta\.\s?/g, 'señorita '], [/\b[Ss]res\.\s?/g, 'señores '], [/\b[Pp]rof\.\s?/g, 'profesor '],
    [/\bD\.\s(?=[A-ZÁÉÍÓÚÑ])/g, 'don '], [/\bD(ª|ña)\.?\s(?=[A-ZÁÉÍÓÚÑ])/g, 'doña '], [/\b[Uu]ds?\.\s?/g, function (m) { return /ds/.test(m) ? 'ustedes ' : 'usted '; }], [/\b[Ee]tc\./g, 'etcétera.'], [/\b[Pp]\.\s?ej\./g, 'por ejemplo'], [/\b[Pp]ág\.\s?/g, 'página '], [/\b[Pp]ágs\.\s?/g, 'páginas '],
    [/\b[Aa]v\.\s?/g, 'avenida '], [/\bSto\.\s?/g, 'santo '], [/\bSta\.\s?/g, 'santa '], [/\b[Gg]ral\.\s?/g, 'general '], [/\b[Cc]ap\.\s?(?=\d|[IVXL])/g, 'capítulo '], [/\b[Vv]ol\.?\s?(?=\d|[IVXL])/g, 'volumen '], [/\bEE\.?\s?UU\.?/g, 'Estados Unidos'], [/\ba\.\s?C\./g, 'antes de Cristo'], [/\bd\.\s?C\./g, 'después de Cristo'], [/\b[Nn](\.º|º|°|ro\.|úm\.)\s?(?=\d)/g, 'número ']
  ];
  var UNIT = { km: 'kilómetro', m: 'metro', cm: 'centímetro', mm: 'milímetro', kg: 'kilo', g: 'gramo', l: 'litro', ml: 'mililitro' };
  var FEM = /^\s+(?:[a-záéíóúñ]+\s+)?(?:horas?|veces|vez|personas?|páginas?|semanas?|noches?|mañanas?|puertas?|monedas?|libras?|mujeres|niñas?|chicas?|casas?|calles?|palabras?|cartas?|millas?|toneladas?|pulgadas?|manos|piezas?|balas?|velas?|cosas?|copas?|botellas?|cajas?|llaves|estrellas?|flores|almas|espadas|criaturas|familias?|ciudades|islas|naves|tropas|unidades)\b/i;

  function say(t) {
    t = ' ' + String(t || '') + ' ';
    t = t.replace(/[\u00ad\u200b-\u200d\ufeff]/g, '').replace(/https?:\/\/(?:www\.)?([^\s\/]+)\S*/g, '$1').replace(/\[\s*(\d{1,3}|nota[^\]]*|\*)\s*\]/gi, '').replace(/([a-záéíóúñ»”.,;])[¹²³⁰-⁹]+/gi, '$1');
    // Guiones de diálogo: el inciso del narrador va entre pausas cortas
    t = t.replace(/^\s*[—–―-]\s*/, ' ').replace(/([.!?…])\s*[—–―]\s*([.,;:])/g, '$1').replace(/\s*[—–―]\s*([.,;:!?…])/g, '$1').replace(/([,;:])\s*[—–―]\s*/g, '$1 ').replace(/([.!?…])\s*[—–―]\s*/g, '$1 ').replace(/\s+[—–―]\s*|\s*[—–―]\s+/g, ', ').replace(/[—–―]/g, '-');
    t = t.replace(/[«»“”„"]/g, ' ').replace(/(^|\s)['‘’]|['‘’](?=\s|[.,;:!?])/g, '$1 ').replace(/[_*~|#<>{}=\\^]+/g, ' ').replace(/\s*\(\s*/g, ', ').replace(/\s*\)\s*([.,;:!?])/g, '$1').replace(/\s*\)/g, ',').replace(/\.{3,}|…/g, '… ').replace(/\s&\s/g, ' y ');
    AB.forEach(function (a) { t = t.replace(a[0], a[1]); });
    // Romanos: siglos, capítulos, tomos y reyes; una sola letra suelta no se toca
    t = t.replace(/\b(siglos?|cap[ií]tulos?|vol[uú]men(?:es)?|tomos?|partes?|libros?|actos?|escenas?|lib|n[uú]mero|secci[oó]n|fase|nivel|cl[aá]usula|art[ií]culo|guerra mundial)\s+([IVXLCDM]+)\b/gi, function (m, a, r) { var n = r === r.toUpperCase() ? roman(r) : 0; return n ? a + ' ' + num(n) : m; });
    t = t.replace(/\b([A-ZÁÉÍÓÚÑ][a-záéíóúñ]+)\s+([IVX]{1,5})\b(?!\.[A-Z])/g, function (m, a, r) { var n = roman(r); return n && !(r.length === 1 && r !== 'V' && r !== 'I') ? a + ' ' + (n <= 10 ? ord(n, (/a$/.test(a) && a !== 'Papa') || /^(Isabel|Beatriz|Inés|Carmen|Leonor)$/.test(a)) : num(n)) : m; });
    // Horas, dinero, porcentajes, ordinales y medidas
    t = t.replace(/\b([01]?\d|2[0-4]):([0-5]\d)\b(?::\d\d)?/g, function (m, h, mi) { return num(+h, 'f') + (+mi ? ' y ' + num(+mi) : ' en punto'); });
    t = t.replace(/(US\$|\$|€|£)\s?(\d[\d.,]*\d|\d)/g, function (m, s, n) { return n + ({ '€': ' euros', '£': ' libras' }[s] || (s === '$' ? ' pesos' : ' dólares')); });
    t = t.replace(/(\d)\s?%/g, '$1 por ciento').replace(/\b(\d{1,2})\.?([ºª])/g, function (m, n, g) { return ord(+n, g === 'ª'); }).replace(/(\d)\s?°\s?C?\b/g, '$1 grados');
    t = t.replace(/(\d)\s?(km|cm|mm|kg|ml|m|g|l)\b(?!\/)/g, function (m, d, u) { return d + ' ' + UNIT[u] + 's'; });
    // Miles con punto o coma y decimales
    t = t.replace(/\b\d{1,3}(?:[.,\u00a0 ]\d{3})+(?!\d)/g, function (m) { return m.replace(/[^\d]/g, ''); });
    t = t.replace(/\b(\d+)[.,](\d{1,2})(?!\d)/g, function (m, a, b) { return num(+a) + ' coma ' + (b[0] === '0' ? 'cero ' : '') + num(+b); });
    t = t.replace(/(\d+)\s?-\s?(\d+)/g, '$1 a $2');
    t = t.replace(/\d+/g, function (n, i, all) { var r = all.slice(i + n.length); return n.length > 12 || (n.length > 1 && n[0] === '0') ? n.split('').map(function (x) { return U[+x]; }).join(' ') : num(+n, FEM.test(r) ? 'f' : /^\s+[a-záéíóúñ]/.test(r) && !/^\s+(y|e|o|u|a|de|del|en|por|que|con|es|se|al|para|como|cuando|pero|fue|era|euros? con)\b/.test(r) ? 'm' : ''); });
    // Todo en mayúsculas (títulos, gritos): se lee normal en vez de deletrearse
    t = t.replace(/\b[A-ZÁÉÍÓÚÜÑ]{4,}\b/g, function (w) { return w[0] + w.slice(1).toLowerCase(); });
    return t.replace(/\s+([.,;:!?…])/g, '$1').replace(/([¿¡])\s+/g, '$1').replace(/,(\s*,)+/g, ',').replace(/([.!?…;:])\s*,/g, '$1').replace(/,\s*([.;:!?…])/g, '$1').replace(/([.,;:])\1+/g, '$1').replace(/\s+/g, ' ').replace(/^[\s,.;:]+/, '').trim();
  }

  var NOEND = /(?:^|[\s(«"“¿¡—-])(?:dr|dra|sr|sra|srta|sres|prof|d|dña|ud|uds|pág|págs|p|av|sto|sta|gral|cap|vol|núm|nro|no|art|fig|st|mr|mrs|ms|jr|[a-záéíóúñ])\.$/i;
  /** Frases enteras (los signos ¿ ¡ se conservan: dan la entonación). */
  function sentences(text) {
    var t = String(text || '').replace(/\s+/g, ' ').trim(), out = [], from = 0, re = /[.!?…]+["»”'’)\]]*\s*(?:[—–―]\s*(?=[.,;:]))?/g, m;
    while ((m = re.exec(t))) {
      var end = m.index + m[0].length, nx = t.slice(end), cur = t.slice(from, m.index + 1);
      if (!nx) break;
      if (!/\s$/.test(m[0])) continue;                                  // 3.500, a.C.
      if (m[0][0] === '.' && NOEND.test(cur)) continue;                  // Dr. Pérez, J. Mora
      if (/^[a-záéíóúñ,;:]|^[—–―]\s*[a-záéíóúñ]/.test(nx)) continue;    // «¡Corre! —gritó Ana», puntos suspensivos a mitad de frase
      out.push(t.slice(from, end).trim()); from = end;
    }
    if (from < t.length) out.push(t.slice(from).trim());
    return out.filter(function (s) { return /[a-z0-9áéíóúñü\u3400-\u9fff]/i.test(s); });
  }
  /** Una frase larguísima se parte en una coma o un punto y coma, nunca en medio de una idea. */
  function cut(s, max) {
    var o = [];
    while (s.length > max) { var w = s.slice(0, max), i = Math.max(w.lastIndexOf('; '), w.lastIndexOf(': ')); if (i < max * .4) i = w.lastIndexOf(', '); if (i < max * .35) i = w.lastIndexOf(' '); if (i < 1) i = max - 1; o.push(s.slice(0, i + 1).trim()); s = s.slice(i + 1).trim(); }
    if (s) o.push(s); return o;
  }
  /** Trozos para la voz: frases seguidas que suenan de una vez. first = arrancar pronto (el primer trozo es corto). */
  function split(text, first, max) {
    max = max || 240;   // más largo, la voz natural mete un silencio en la mitad
    var out = [], cur = '';
    sentences(text).forEach(function (s) {
      cut(s, max + 30).forEach(function (p) {
        var lim = first && !out.length ? 120 : max;
        if (cur && (cur.length + p.length > lim)) { out.push(cur); cur = p; } else cur = cur ? cur + ' ' + p : p;
      });
    });
    if (cur) { if (cur.length < 40 && out.length > 1) out[out.length - 1] += ' ' + cur; else out.push(cur); }
    return out;
  }
  /** Silencio después de un trozo, en milisegundos: seguido, fin de párrafo, título o cambio de escena. */
  function pause(kind) { return { seguido: 90, parrafo: 380, dialogo: 240, titulo: 750, escena: 1000 }[kind] || 90; }
  var STOP = { es: /\b(el|la|los|las|que|de|y|en|un|una|se|no|por|con|su|para|como|pero|más)\b/g, en: /\b(the|and|of|to|in|was|he|she|that|it|his|her|with|for|had|you)\b/g, pt: /\b(o|os|as|que|de|e|em|um|uma|não|com|seu|para|mais|ele|ela|você|foi)\b/g, fr: /\b(le|la|les|et|des|un|une|dans|est|que|il|elle|pas|pour|sur|qui)\b/g };
  /** Idioma de verdad del texto (la ficha de muchos libros lo trae mal). */
  function lang(text, def) { var t = String(text || '').toLowerCase().slice(0, 4000), b = '', n = 0; if (t.length < 80) return def || 'es'; Object.keys(STOP).forEach(function (k) { var c = (t.match(STOP[k]) || []).length; if (c > n * (b ? 1.12 : 1)) { n = c; b = k; } }); return b || def || 'es'; }
  var api = { say: say, split: split, sentences: sentences, pause: pause, lang: lang, num: num };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Narrador = api;
})(typeof window !== 'undefined' ? window : this);
