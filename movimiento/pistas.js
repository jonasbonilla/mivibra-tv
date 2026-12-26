// MiVibra Movimiento — las pistas de Chuza total: su forma, lo que estorba y cómo rueda la bola en cada una.
// Aquí no se dibuja nada (eso es niveles.js): así la guía de tiro y MiVibra pueden "ensayar" un lanzamiento antes de hacerlo.
const PI = Math.PI, clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const ss = (a, b, t) => { const x = clamp((t - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
export const loma = (d, a, b, h) => (d <= a || d >= b ? 0 : h * (0.5 - 0.5 * Math.cos((d - a) / (b - a) * PI * 2)));
export const LW = 1.066, HEAD = -18.29, FIN = 19.4, W0 = 0.86, W1 = LW / 2, BR = 0.108, LADO = 1.18;
export const ancho = (d) => W0 + (W1 - W0) * ss(1.5, 14.5, d);
const cajas = (l) => l.map(([x, d, k, g, h]) => ({ t: 'caja', x, d, k, g, h }));
const conos = (l) => l.map(([x, d]) => ({ t: 'cono', x, d }));
const aire = (a, b) => { const n = Math.round((b - a - 0.4) / 2.05); return Array.from({ length: n }, (_, i) => ({ t: 'ventilador', d: a + (i + 0.5) * (b - a) / n, f: i })); };
const engr = (a, n) => Array.from({ length: n }, (_, i) => ({ t: 'engrane', d: a + 1.05 + i * 2.05, g: i % 2 ? -1 : 1 }));
const minas = (l) => l.map(([x, d], i) => ({ t: 'mina', x, d, f: i }));

// d = metros desde la línea. y: altura · hw: medio ancho · cx: centro · huecos: [desde, hasta] · obst: lo que estorba
export const LIGAS = [['Barrio', '#1f8a8c', 0], ['Localidad', '#3f7fd6', 6], ['Ciudad', '#3f9a4a', 15], ['Nacional', '#f45a00', 25], ['Continental', '#b8469c', 36], ['Profesional', '#d0304a', 47], ['Mundial', '#8a6a2a', 59], ['Leyenda', '#7a4fd0', 72]];
export const NIVELES = [
  // Barrio
  { id: 'recta', n: 'Calentamiento', d: 'Pista recta. Busca el bolsillo.' },
  { id: 'loma', n: 'La loma', d: 'Con poca fuerza la bola se devuelve.', y: (d) => loma(d, 3.4, 8.6, 0.42) + loma(d, 9, 14.6, 0.5) },
  { id: 'salto', n: 'El salto', d: 'Coge impulso y pasa al otro lado.', y: (d) => (d < 8.4 ? 0.62 * ss(3.4, 8.6, d) ** 1.4 : 0.36), huecos: [[8.2, 11.2]] },
  { id: 'rio', n: 'El río', d: 'Tablones sobre el agua. Si caes, te mojas.', piso: 'agua', cx: (d) => 0.2 * (ss(5.5, 6.9, d) - 2 * ss(9.4, 10.9, d) + ss(13.4, 14.8, d)), hw: (d) => (d < 4 || d > 15 ? ancho(d) : 0.42) },
  // Localidad
  { id: 'puente', n: 'El puente', d: 'Se angosta en la mitad: tira derecho.', hw: (d) => (d < 4.6 ? ancho(d) : d < 13 ? 0.34 : 0.34 + (W1 - 0.34) * ss(13, 15.6, d)) },
  { id: 'aire', n: 'Ventiladores', d: 'El aire sostiene la bola y la mece.', huecos: [[5, 13.4]], flota: true, obst: aire(5, 13.4) },
  { id: 'trasteo', n: 'El trasteo', d: 'Cajas por todo lado. Empújalas o esquívalas.', obst: cajas([[-0.52, 6, 0.44, 0], [-0.34, 9.2, 0.38, 0.3], [0.46, 8.2, 0.46, -0.2], [0.44, 8.2, 0.32, 0.35, 0.46], [0.3, 12, 0.36, 0.5], [-0.42, 13, 0.4, -0.3], [-0.42, 13, 0.28, 0.2, 0.4]]) },
  { id: 'juguetes', n: 'Juguetes', d: 'Bloques de madera: pasa por los arcos.', obst: [{ t: 'arco', d: 6.6, x: -0.06 }, { t: 'arco', d: 11.6, x: 0.06 }, { t: 'bloques', d: 9.2, x: 0.5 }, { t: 'bloques', d: 9.0, x: -0.62 }] },
  // Ciudad
  { id: 'latas', n: 'Tumba latas', d: 'No hay pinos: tumba la torre completa.', blanco: 'latas' },
  { id: 'cancha', n: 'La cancha', d: 'Pásale por el lado a la barrera.', piso: 'cancha', blanco: 'arcofut', obst: [{ t: 'barrera', d: 8.2, f: 0, n: 2 }, { t: 'barrera', d: 12.6, f: 1.9, n: 2 }] },
  { id: 'engranes', n: 'Engranajes', d: 'Giran y te desvían la bola.', huecos: [[5, 13.2]], solido: true, obst: engr(5, 4) },
  { id: 'playa', n: 'La playa', d: 'La arena frena: tira duro.', piso: 'arena', y: (d) => loma(d, 5, 9, 0.16) + loma(d, 10, 15, 0.2), obst: [{ t: 'castillo', d: 9.6, x: 0.42 }, { t: 'balon', d: 13, x: -0.4 }] },
  // Nacional
  { id: 'hielo', n: 'Pista de hielo', d: 'Las barandas rebotan. Rodea el barril.', piso: 'hielo', baranda: true, obst: [{ t: 'barril', x: 0, d: 15.4 }] },
  { id: 'monta', n: 'La montaña', d: 'Los pinos están arriba.', y: (d) => 0.5 * ss(4.6, 8.4, d) + 0.68 * ss(10.4, 15, d) },
  { id: 'gigantes', n: 'Pinos gigantes', d: 'Pesan el triple. Dale con todo.', blanco: 'gigantes' },
  { id: 'billar', n: 'Mesa de billar', d: 'Rompe el triángulo y manda bolas a las troneras.', piso: 'pano', blanco: 'billar', banda: true },
  // Continental
  { id: 'doble', n: 'Doble salto', d: 'Dos vacíos seguidos. No aflojes.', y: (d) => (d < 6 ? 0.55 * ss(2.4, 6, d) ** 1.3 : d < 11.4 ? 0.34 + 0.24 * ss(8.6, 11.2, d) : 0.32), huecos: [[5.8, 8], [11.2, 13.4]] },
  { id: 'cinta', n: 'Cintas locas', d: 'Las bandas te corren de lado. Compensa.', obst: [{ t: 'cinta', d: 5.6, l: 2.2, g: 1 }, { t: 'cinta', d: 9, l: 2.2, g: -1 }, { t: 'cinta', d: 12.4, l: 2.2, g: 1 }] },
  { id: 'eslalon', n: 'Eslalon', d: 'Conos en el camino: dale curva.', obst: conos([[0.12, 5.4], [0.34, 5.4], [-0.3, 8.6], [-0.52, 8.6], [0.26, 11.8], [0.46, 11.8]]) },
  { id: 'represa', n: 'La represa', d: 'Rampa, agua y al otro lado los pinos.', piso: 'agua', y: (d) => (d < 9 ? 0.7 * ss(3.8, 9, d) ** 1.3 : 0.4), huecos: [[8.8, 12]] },
  // Profesional
  { id: 'curva', n: 'La curva', d: 'Dale efecto para no caer al canal.', cx: (d) => 0.5 * Math.sin(Math.min(1, d / 15.5) * PI) ** 2, hw: (d) => 0.7 + (W1 - 0.7) * ss(2, 14.5, d) },
  { id: 'puertas', n: 'Las puertas', d: 'Se mueven: espera el momento.', obst: [{ t: 'puerta', d: 6.4, f: 0 }, { t: 'puerta', d: 11.4, f: 2.2 }] },
  { id: 'aros', n: 'Rampa de aros', d: 'La bola sube y cae en un aro: 10, 20, 30, 40 o 50.', blanco: 'aros', y: (d) => 0.5 * ss(13.4, 16.2, d) ** 1.6 },
  { id: 'molino', n: 'El molino', d: 'Pasa entre las aspas.', piso: 'golf', y: (d) => loma(d, 2.6, 6.6, 0.22), obst: [{ t: 'molino', d: 10.6 }] },
  // Mundial
  { id: 'rebotes', n: 'Rebotes', d: 'Topes que te mandan a cualquier lado.', banda: true, obst: [{ t: 'tope', x: -0.34, d: 5.6 }, { t: 'tope', x: 0.36, d: 8 }, { t: 'tope', x: -0.3, d: 10.6 }, { t: 'tope', x: 0.3, d: 13 }] },
  { id: 'partida', n: 'Pista partida', d: 'Hueco en el centro: escoge un lado.', hw: (d) => ancho(d) + 0.12 * ss(3, 5, d) * (1 - ss(12, 15, d)), isla: [[5.4, 8.2, 0.2], [10, 12.2, 0.16]] },
  { id: 'aspas', n: 'Las aspas', d: 'Barras que giran a ras de pista.', banda: true, obst: [{ t: 'aspa', x: 0.3, d: 6.8, g: 1 }, { t: 'aspa', x: 0.24, d: 11.6, g: -1.25 }] },
  { id: 'rusa', n: 'Montaña rusa', d: 'Sube, baja y curva. Todo junto.', y: (d) => loma(d, 2.6, 6.6, 0.5) + loma(d, 6.8, 10.4, 0.34) + loma(d, 10.6, 14.6, 0.56), cx: (d) => 0.26 * Math.sin(ss(2, 15, d) * PI * 2), hw: (d) => 0.68 + (W1 - 0.68) * ss(3, 15, d) },
  // Leyenda
  { id: 'pendulo', n: 'El péndulo', d: 'Pasa cuando esté al otro lado.', y: (d) => loma(d, 3, 9.4, 0.3), obst: [{ t: 'pendulo', d: 10.8 }] },
  { id: 'minas', n: 'Campo minado', d: 'Si pisas una, la bola vuela.', obst: minas([[-0.42, 5.6], [0.16, 5.6], [0.52, 7.8], [-0.36, 9], [0.36, 10.6], [-0.4, 12.4]]) },
  { id: 'tubo', n: 'Medio tubo', d: 'La bola sube por los lados y vuelve.', lado: (d) => 0.62 * ss(1.2, 4, d) * (1 - ss(13.6, 17, d)), hw: (d) => ancho(d) + 0.3 * ss(1.2, 4, d) * (1 - ss(13.6, 17, d)) },
  { id: 'locura', n: 'Locura total', d: 'Loma, puerta, salto y pinos arriba.', y: (d) => (d < 10.8 ? loma(d, 2.4, 6.4, 0.34) + 0.66 * ss(7, 11, d) : 0.5) + 0.35 * ss(14, 16.4, d), huecos: [[10.6, 12.8]], obst: [{ t: 'puerta', d: 6.6, f: 1 }] },
];

// ---------- Tipos para el torneo: siete pistas de cada uno, de la más suave a la más brava ----------
const N1 = (id) => NIVELES.find((n) => n.id === id);
const azar = (s) => () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
const de = (n, x) => Object.assign({ d: '' }, x, { n });
export const TIPOS = {
  ciudad: { n: 'Ciudad', d: 'Lomas, conos y trancones', img: 'eslalon', g: (k) => [
    de('La cuadra', { obst: conos([[-0.3, 7], [0.3, 11]]) }), de('Policía acostado', { y: (d) => loma(d, 4, 6, 0.16) + loma(d, 8, 10, 0.18) + loma(d, 12, 14, 0.2) }), de('Obra en la vía', { obst: conos([[0.1, 5.4], [0.32, 5.4], [-0.28, 9], [-0.5, 9], [0.28, 12.4]]).concat({ t: 'barril', x: -0.4, d: 6.6 }) }), N1('puente'), de('El parqueadero', { obst: [{ t: 'puerta', d: 8.4, f: 0.5 }] }), de('Trancón', { obst: conos([[-0.4, 5], [0.42, 6.4]]).concat(cajas([[-0.36, 9, 0.4, 0.2], [0.4, 10.6, 0.42, -0.2]]), { t: 'puerta', d: 13, f: 2 }) }), de('La circunvalar', { y: (d) => 0.6 * ss(4, 9, d), cx: (d) => 0.36 * Math.sin(ss(1, 15, d) * PI) ** 2, hw: (d) => 0.66 + (W1 - 0.66) * ss(2, 14.5, d) })][k] },
  agua: { n: 'Agua', d: 'Tablones, represas y chapuzones', img: 'rio', g: (k) => { const h = [0.5, 0.44, 0.42, 0.42, 0.4, 0.38, 0.36][k], a = [0, 0.14, 0.2, 0, 0.24, 0, 0.26][k];
    if (k === 3) return N1('represa'); if (k === 5) return de('Dos represas', { piso: 'agua', y: (d) => (d < 6 ? 0.55 * ss(2.4, 6, d) ** 1.3 : d < 11.4 ? 0.34 + 0.24 * ss(8.6, 11.2, d) : 0.32), huecos: [[5.8, 7.8], [11.2, 13.2]] });
    return de(['El muelle', 'La quebrada', 'El río', '', 'Los rápidos', '', 'El remolino'][k], { piso: 'agua', cx: (d) => a * (k === 6 ? Math.sin(ss(3, 15, d) * PI * 2) : ss(5, 6.8, d) - 2 * ss(9.2, 11, d) + ss(13.2, 14.8, d)), hw: (d) => (d < 3.6 || d > 15 ? ancho(d) : h), obst: k === 4 ? [{ t: 'barril', x: 0.42, d: 12 }] : [] }); } },
  trasteo: { n: 'Trasteo', d: 'Cajas y más cajas', img: 'trasteo', g: (k) => { const r = azar(311 + k * 97), l = []; for (let i = 0; i < 4 + k; i++) { const d = 4.8 + i * (9.4 / (3 + k)), s = i % 2 ? 1 : -1, z = 0.3 + r() * 0.14; l.push([s * (0.32 + r() * 0.2), d, z, (r() - 0.5) * 0.8]); if (r() < 0.3 + k * 0.06) l.push([s * 0.42, d, z * 0.72, r() - 0.5, z]); }
    return de(['El trasteo', 'La bodega', 'Mudanza al centro', 'El camión', 'Cajas al aire', 'La fábrica', 'Se cayó la estiba'][k], { obst: cajas(l).concat(k === 3 ? { t: 'puerta', d: 15, f: 0 } : k === 5 ? { t: 'cinta', d: 7, l: 2, g: 1 } : []), y: k === 4 || k === 6 ? (d) => loma(d, 3, 7.4, 0.3) + (k === 6 ? loma(d, 9, 13, 0.34) : 0) : undefined }); } },
  juguetes: { n: 'Juguetes', d: 'Arcos y bloques de madera', img: 'juguetes', g: (k) => { const r = azar(77 + k * 53), n = [1, 2, 2, 3, 2, 3, 3][k], o = []; for (let i = 0; i < n; i++) { const d = 6 + i * (7.4 / Math.max(1, n - 1 || 1)); o.push({ t: 'arco', d: n === 1 ? 9.6 : d, x: (i % 2 ? 1 : -1) * (0.02 + k * 0.016) }); if (i < n - 1) o.push({ t: 'bloques', d: d + 7.4 / (n - 1) / 2, x: (r() < 0.5 ? -1 : 1) * 0.56 }); }
    return de(['El castillo', 'La juguetería', 'Bloques y curvas', 'Tres arcos', 'La montaña de bloques', 'El pasillo', 'La torre del rey'][k], { obst: o.concat(k === 2 ? { t: 'balon', d: 9.6, x: 0.34 } : k === 6 ? { t: 'tope', d: 15.2, x: 0.42 } : []), y: k === 4 || k === 6 ? (d) => 0.6 * ss(2, 5, d) - 0.3 * ss(12.8, 15, d) : undefined }); } },
  saltos: { n: 'Saltos', d: 'Rampas y vacíos', img: 'salto', g: (k) => { if (k === 4) return N1('doble'); if (k === 6) return N1('locura'); const L = [1.6, 2.1, 2.5, 3, 0, 3.4][k], a = 7.6, h = 0.5 + k * 0.05; return de(['El brinco', 'La zanja', 'El salto', 'Salto largo', '', 'El cañón'][k], { y: (d) => (d < a + 0.2 ? h * ss(3, a + 0.2, d) ** 1.35 : h * 0.5), huecos: [[a, a + L]] }); } },
  maquinas: { n: 'Máquinas', d: 'Engranajes, bandas y ventiladores', img: 'engranes', g: (k) => [de('La banda', { obst: [{ t: 'cinta', d: 8.4, l: 3, g: 1 }] }), de('El soplador', { huecos: [[6, 10.2]], flota: true, obst: aire(6, 10.2) }), de('Dos ruedas', { huecos: [[6, 10.1]], solido: true, obst: engr(6, 2) }), N1('cinta'), N1('aspas'), N1('aire'), N1('engranes')][k] },
  cancha: { n: 'La cancha', d: 'Barreras y arqueros', img: 'cancha', g: (k) => { const f = [[1, 0], [2, 0], [1, 1], [2, 1], [2, 2], [3, 0], [3, 2]][k], o = [{ t: 'barrera', d: 7.6 + (k % 2), f: k, n: f[0] }]; if (f[1]) o.push({ t: 'barrera', d: 12.6, f: k * 1.7 + 1, n: f[1] }); return de(['El partidito', 'La barrera', 'Uno contra dos', 'Clásico', 'Semifinal', 'Muralla', 'La final'][k], { piso: 'cancha', blanco: 'arcofut', obst: o }); } },
  playa: { n: 'Playa', d: 'Arena, castillos y mar', img: 'playa', g: (k) => { const o = []; if (k > 0) o.push({ t: 'castillo', d: 8.8, x: k % 2 ? 0.44 : -0.44 }); if (k > 1) o.push({ t: 'balon', d: 12.2, x: k % 2 ? -0.36 : 0.36 }); if (k > 3) o.push({ t: 'castillo', d: 13.6, x: k % 2 ? -0.46 : 0.46 }); if (k === 6) o.push({ t: 'balon', d: 6, x: -0.5 }); return de(['La orilla', 'Castillos', 'Balones', 'Las dunas', 'Marea alta', 'El malecón', 'Tarde de sol'][k], { piso: 'arena', y: (d) => loma(d, 4.6, 8.6, 0.05 + k * 0.03) + loma(d, 9.6, 14.6, 0.06 + k * 0.035), obst: o }); } },
  hielo: { n: 'Hielo', d: 'Resbala y rebota', img: 'hielo', g: (k) => { const B = (x, d) => ({ t: 'barril', x, d }), T = (x, d) => ({ t: 'tope', x, d }); return de(['La pista', 'El barril', 'Dos barriles', 'Hockey', 'La helada', 'Rebote polar', 'Avalancha'][k], { piso: 'hielo', baranda: true, y: k === 4 || k === 6 ? (d) => 0.5 * ss(5, 10, d) : undefined, obst: [[], [B(0, 15.2)], [B(-0.3, 8), B(0.3, 12)], [T(0.3, 7), T(-0.3, 11)], [B(0, 12.4)], [T(-0.36, 6), T(0.34, 9), T(-0.3, 12)], [B(0.34, 6), T(-0.32, 10), B(0.1, 15.2)]][k] }); } },
  feria: { n: 'La feria', d: 'Latas, aros, billar y pinos gigantes', img: 'latas', g: (k) => [N1('latas'), N1('aros'), N1('gigantes'), N1('billar'), de('Latas en la loma', { blanco: 'latas', y: (d) => loma(d, 4, 10, 0.4) }), N1('rebotes'), de('Gigantes arriba', { blanco: 'gigantes', y: (d) => 0.6 * ss(6, 13, d) })][k] },
  minas: { n: 'Campo minado', d: 'Un paso en falso y vuelas', img: 'minas', g: (k) => { const r = azar(900 + k * 31), l = [], c = 0.1 * ((k % 3) - 1); for (let i = 0; i < 4 + k; i++) { const d = 5 + i * (8.6 / (3 + k)), s = i % 2 ? 1 : -1; l.push([clamp(c + s * (0.27 + r() * 0.24), -0.62, 0.62), d]); } return de(['Primeros pasos', 'Con cuidado', 'Zona roja', 'Campo minado', 'Ni respires', 'Todo o nada', 'La última mina'][k], { obst: minas(l) }); } },
};
export const variante = (tipo, k) => Object.assign({}, TIPOS[tipo].g(k), { id: tipo + k, tipo });

/** Completa una pista con sus valores de siempre */
export function forma(n) {
  if (typeof n === 'number') n = NIVELES[n]; const F = { y: () => 0, hw: ancho, cx: () => 0, huecos: [], isla: [], obst: [], lado: () => 0, blanco: 'pinos', piso: 'madera' };
  Object.entries(n).forEach(([k, v]) => { if (v !== undefined) F[k] = v; }); F.obst = F.obst.map((o) => Object.assign({ x: 0, ox: 0, od: 0, vx: 0, vd: 0, cae: 0 }, o)); return F;
}
/** Dónde va en este momento lo que se mueve solo */
export const paso = (o, t) => o.t === 'puerta' ? Math.sin(t * 1.35 + o.f) * 0.3 : o.t === 'pendulo' ? Math.sin(t * 1.9) * 0.95 : o.t === 'barrera' ? Math.sin(t * 1.1 + o.f) * 0.32 : 0;
export const AROS = [[0, 1.5, 0.17, 50], [-0.78, 1.5, 0.16, 40], [0.78, 1.5, 0.16, 40], [0, 0.72, 0.19, 30], [0, 0.72, 0.4, 20], [0, 0.75, 0.62, 10]];
const ARRASTRE = { madera: 0.015, hielo: 0.002, cancha: 0.05, golf: 0.05, arena: 0.13, pano: 0.03, agua: 0.015 }, EFECTO = { hielo: 0.4, arena: 0.7 };
const SOLIDO = { barril: 0.13, castillo: 0.3, tope: 0.2 }, SUELTO = { caja: 1, bloques: 1, cono: 1, balon: 1 };
const G1 = 9.8, GAIRE = 3.4;   // en el aire la bola cae más suave: el salto se ve y se disfruta

export const bola = (x, v, hook) => ({ x, d: -0.1, y: BR, vx: 0, vd: v, vy: 0, hook, aire: 0, gut: false, live: true, giro: 0 });
/** Mueve la bola un instante. ev(nombre, datos) avisa lo que pasa (canal, splash, salto, golpe, mina, aro…) */
export function rueda(b, F, dt, t, ev = () => {}) {
  if (!b.live) return; const d0 = b.d; b.d += b.vd * dt; b.x += b.vx * dt; const d = b.d, dd = 0.05;
  if (d < -0.6) { b.live = false; ev(b.golpe ? 'choco' : 'devuelta'); return; }
  const y = F.y(d), en = d > 0 && F.huecos.find((h) => d > h[0] && d < h[1]), cx = F.cx(d), hw = F.hw(d), rx = b.x - cx;
  const isla = F.isla.find((h) => d > h[0] && d < h[1] && Math.abs(b.x) < h[2]);
  // --- en el canal: sigue hasta el fondo
  if (b.gut) { const p = en && !F.flota && !F.solido ? -0.6 : F.y(d) - 0.15; b.y += (p + BR - b.y) * Math.min(1, dt * 14); b.x = clamp(b.x, -LADO + 0.2, LADO - 0.2); b.vx *= 1 - 3 * dt; b.vd = Math.max(1.6, b.vd * (1 - 0.1 * dt)); if (d > 19.7) { b.live = false; } return; }
  // --- en el aire
  if (b.aire) {
    b.vy -= GAIRE * dt; b.y += b.vy * dt;
    if (!en && !isla) { const sale = d0 > 0 && F.huecos.some((h) => d0 < h[1] && d >= h[1]);
      if (sale && b.y < y + BR - 0.14) { b.x = clamp(b.x, -1, 1); b.vd *= -0.15; b.cayo = true; b.hondo = 1; ev('choca', { x: b.x, d: b.d, y: b.y }); b.d = d0; }
      else if (b.y <= y + BR && Math.abs(rx) < hw + 0.03 && !b.hondo) { b.y = y + BR; const f = -b.vy; b.aire = 0; b.vy = 0; if (f > 0.6) ev('cae', { x: b.x, d, y, f }); } }
    if (b.y < (F.piso === 'agua' ? y - 0.1 : -0.55)) { if (Math.abs(rx) > hw && !en && F.piso !== 'agua') { b.gut = true; b.aire = 0; ev('canal', { x: b.x, d }); return; } b.live = false; ev(F.piso === 'agua' || F.piso === 'arena' ? 'splash' : 'vacio', { x: b.x, d, y: b.y }); }
    return;
  }
  // --- sobre la pista
  const m = (F.y(d + dd) - F.y(d - dd)) / (2 * dd);
  if (en && F.flota) { b.y += (y + 0.42 + Math.sin(t * 5 + d) * 0.03 - b.y) * Math.min(1, dt * 6); b.vx += Math.sin(d * 1.55 + 0.4) * 0.62 * dt; b.vd *= 1 - 0.03 * dt; b.vuela = 1; }
  else if ((en && !F.solido) || isla) { b.aire = 1; const h = F.huecos.find((q) => d > q[0] && d < q[1]); const m0 = h ? (F.y(h[0] - 0.05) - F.y(h[0] - 0.25)) / 0.2 : 0; b.vy = Math.max(0, m0 * b.vd) * (h ? 1 : 0); if (!h) b.vy = -1.2; ev(h ? 'salta' : 'cayendo', { x: b.x, d }); return; }
  else {
    if (b.vuela) { b.vuela = 0; }
    b.vd -= G1 * 1.75 * m * dt; b.vd *= 1 - (ARRASTRE[F.piso] || 0.015) * dt * (F.piso === 'arena' ? 1.4 : 1); if (d > 6) b.vx += b.hook * 0.9 * (EFECTO[F.piso] || 1) * dt;
    const l = F.lado(d), q = rx / hw; if (l) b.vx -= G1 * 0.62 * 2 * l * q / hw * dt; b.y = y + l * q * q + BR;
    // la cresta de una loma a toda velocidad: la bola se despega un poquito
    if (b.vd < 0.35 && b.vd > -4 && Math.abs(m) < 0.02 && b.vd < 0.12) { b.quieta = (b.quieta || 0) + dt; if (b.quieta > 0.5) { b.live = false; ev(b.golpe ? 'choco' : 'corta'); return; } }
  }
  // --- bordes
  if (F.baranda || F.banda) { const lim = hw - (F.banda ? BR : 0.09); if (Math.abs(rx) > lim) { b.x = cx + Math.sign(rx) * lim; if (Math.sign(b.vx) === Math.sign(rx)) { ev('rebota', { x: b.x, d, f: Math.abs(b.vx) }); b.vx *= -0.75; } } }
  else if (Math.abs(rx) > hw - 0.01) {
    if (F.piso === 'agua' || (en && F.flota)) { b.aire = 1; b.vy = 0; b.vx += Math.sign(rx) * 0.25; ev('cayendo', { x: b.x, d }); return; }
    if (d < 18.6) { b.gut = true; b.vx = Math.sign(rx) * Math.max(0.35, Math.abs(b.vx)); b.x += Math.sign(rx) * 0.12; ev('canal', { x: b.x, d }); return; }
  }
  // --- lo que estorba
  for (const o of F.obst) {
    const ox = F.cx(o.d) + o.x + o.ox + paso(o, t), od = o.d + o.od, dz = d - od, dx = b.x - ox; if (dz < -1.6 || dz > 1.6) continue;
    const pared = (a) => { if (d0 <= od && d > od - a - BR && b.vd > 0) { b.d = od - a - BR; b.vd *= -0.32; b.vx += (Math.random() - 0.5) * 0.3; b.golpe = 1; ev('golpe', { x: b.x, d: b.d, f: 1, o }); } };
    const disco = (r0, e, mo = 0) => { const R0 = r0 + BR * 0.9, q = Math.hypot(dx, dz); if (q >= R0 || q < 1e-4) return false; const nx = dx / q, nz = dz / q, v = (b.vx - o.vx) * nx + (b.vd - o.vd) * nz; if (v < 0) { const j = -(1 + e) * v / (1 + mo); b.vx += j * nx; b.vd += j * nz; if (mo) { o.vx -= j * nx * mo; o.vd -= j * nz * mo; } } b.x = ox + nx * R0; b.d = od + nz * R0; b.golpe = 1; return -v; };
    if (o.t === 'cinta') { if (Math.abs(dz) < o.l / 2) { b.vx += (o.g * 0.85 - b.vx) * 1.5 * dt; } continue; }
    if (o.t === 'engrane') { if (Math.abs(dz) < 1.03) b.vx += o.g * dz * -0.75 * dt * 1.1; continue; }
    if (o.t === 'mina') { if (!o.boom && Math.hypot(dx, dz) < 0.23) { o.boom = 1; b.aire = 1; b.vy = 1.5; b.vx += (dx >= 0 ? 1 : -1) * (0.5 + Math.random() * 0.4); b.vd *= 0.72; ev('mina', { x: ox, d: od, o }); return; } continue; }
    if (o.t === 'arco') { if (Math.abs(dx) > 0.3 - BR * 0.6 && Math.abs(dx) < 0.62 + BR) { if (Math.abs(dz) < 0.12) { b.x = ox + Math.sign(dx) * (Math.abs(dx) < 0.46 ? 0.3 - BR * 0.6 : 0.62 + BR); b.vx *= -0.4; } else pared(0.12); } continue; }
    if (o.t === 'puerta') { if (Math.abs(dx) > 0.34 - BR * 0.5) pared(0.06); continue; }
    if (o.t === 'molino') { if (Math.abs(dx) > 0.3 - BR * 0.6) { if (Math.abs(dz) < 0.3) { b.x = ox + Math.sign(dx) * (0.3 - BR * 0.6); b.vx *= -0.4; } else pared(0.3); } else { const a = ((-1.1 * t + 0.5) % (PI / 2) + PI / 2) % (PI / 2); if (Math.min(a, PI / 2 - a) < 0.2) pared(0.38); } continue; }
    if (o.t === 'aspa') { const a = t * o.g * 1.1, c = Math.cos(a), s = Math.sin(a), u = clamp(dx * c + dz * s, -0.42, 0.42), px = dx - u * c, pz = dz - u * s, q = Math.hypot(px, pz), R0 = 0.05 + BR; if (q < R0 && q > 1e-4) { const nx = px / q, nz = pz / q, w = o.g * 1.1 * u, vx = -s * w, vz = c * w, v = (b.vx - vx) * nx + (b.vd - vz) * nz; b.x += nx * (R0 - q); b.d += nz * (R0 - q); if (v < 0) { b.vx -= 1.15 * v * nx; b.vd -= 1.15 * v * nz; if (-v > 0.5) ev('golpe', { x: b.x, d: b.d, f: -v, o }); } } continue; }
    if (o.t === 'pendulo') { const f = disco(0.24, 0.5); if (f) { b.vx += Math.cos(t * 1.9) * 0.8; ev('golpe', { x: b.x, d: b.d, f, o }); } continue; }
    if (o.t === 'barrera') { for (let i = 0; i < o.n; i++) { if ((o.caidos || 0) & (1 << i)) continue; const q = dx - (i - (o.n - 1) / 2) * 0.34; if (Math.hypot(q, dz) < 0.12 + BR) { o.caidos = (o.caidos || 0) | (1 << i); b.vd *= 0.62; b.vx += Math.sign(q || 1) * 0.55; ev('golpe', { x: b.x, d: b.d, f: 2, o, i }); } } continue; }
    if (SOLIDO[o.t]) { const f = disco(SOLIDO[o.t], o.t === 'tope' ? 1.05 : 0.45); if (f) { if (o.t === 'tope') o.luz = 1; ev(o.t === 'tope' ? 'tope' : 'golpe', { x: b.x, d: b.d, f, o }); } continue; }
    if (SUELTO[o.t]) { if (o.h) continue; const r0 = o.t === 'caja' ? o.k * 0.52 : o.t === 'cono' ? 0.12 : o.t === 'balon' ? 0.2 : 0.17, f = disco(r0, 0.25, o.t === 'caja' ? 1.7 + (0.4 - o.k) * 4 : o.t === 'cono' ? 2.4 : 2); if (f > 0.15) { o.cae = o.cae || 0.001; ev('golpe', { x: b.x, d: b.d, f, o }); } }
  }
  if (b.golpe && b.vd < 0 && d < 1) { b.live = false; ev('choco'); return; }
  if (Math.abs(b.vd) < 0.25 && !b.aire) { b.quieta = (b.quieta || 0) + dt; if (b.quieta > 0.6) { b.live = false; ev(b.golpe ? 'choco' : 'corta'); return; } }
  // --- rampa de aros: la bola sube por el tablero y cae en el aro que le toque
  if (F.blanco === 'aros' && d > 17.95) { b.live = false; const s = clamp((b.vd - 2.4) / 3.7, 0.05, 1) * 1.72, a = AROS.find((q) => Math.hypot(b.x - q[0], s - q[1]) < q[2]); ev('aro', { x: b.x, s, puntos: a ? a[3] : 0, a }); return; }
  if (d > 19.7) b.live = false;
}
/** Las cosas sueltas (cajas, conos, balones) se deslizan y se quedan quietas */
export function sueltos(F, dt) { F.obst.forEach((o) => { if (!SUELTO[o.t]) return; if (o.base && o.base.cae && !o.cae) { o.cae = 0.001; o.vx = o.base.vx * 0.6 + 0.3 * Math.sign(o.base.vx || 1); o.vd = o.base.vd * 0.4; } const v = Math.hypot(o.vx, o.vd); if (v > 0) { const n = Math.max(0, v - (o.t === 'balon' ? 0.9 : 3.4) * dt); o.vx *= n / v; o.vd *= n / v; o.ox += o.vx * dt; o.od += o.vd * dt; } if (o.cae) o.cae = Math.min(1, o.cae + dt * 3); }); }
/** Deja todo como estaba para la próxima bola */
export function ordena(F) { F.obst.forEach((o) => { o.ox = o.od = o.vx = o.vd = o.cae = 0; o.boom = 0; o.caidos = 0; o.luz = 0; }); }
/** Ensaya un tiro sin mostrarlo: por dónde pasa y con qué llega a los pinos */
export function ensaya(F, x, v, hook, t = 0, guia = false) {
  const C = Object.assign({}, F, { obst: F.obst.map((o) => Object.assign({}, o)) }), b = bola(x, v, hook), pts = []; let fin = '', puntos = 0;
  for (let i = 0; i < 700 && b.live && b.d < 17.9; i++) { rueda(b, C, 1 / 60, t + i / 60, (n, q) => { if (n === 'aro') puntos = q.puntos; if (n !== 'salta' && n !== 'cae' && n !== 'rebota') fin = n; }); if (guia) { pts.push([b.x, b.y, b.d]); if (fin && fin !== 'aro') break; } if (b.gut) break; }
  return { ok: b.d >= 17.9 && !b.gut || fin === 'aro', x: b.x, vx: b.vx, v: b.vd, fin, pts, puntos };
}
/** Un buen tiro para esta pista en este momento (lo usa MiVibra). error: 0 perfecto, 1 bastante malo */
export function busca(F, t, error = 0.3, meta = 0.08, n = 90) {
  let m = null; const T = [0.5, 0.62, 0.72, 0.84, 0.95, 1]; for (let i = 0; i < n; i++) { const x = (Math.random() - 0.5) * 0.84, p = T[(Math.random() * T.length) | 0], h = Math.random() < 0.55 ? 0 : (Math.random() - 0.5) * 1.6, r = ensaya(F, x + 0.18, 4.5 + 5 * p, -h, t), s = r.fin === 'aro' ? ({ 50: 0.9, 40: 0.7, 30: 1.03, 20: 0.75, 10: 0.5 })[r.puntos] || 0.1 : r.ok ? 1 - Math.abs(Math.abs(r.x) - meta) * 1.6 + p * 0.1 : r.fin === '' ? 0 : -1; if (!m || s > m.s) m = { s, x, p, h }; if (s > 1.02) break; }
  return { x: clamp(m.x + (Math.random() - 0.5) * 0.24 * error, -0.42, 0.42), p: clamp(m.p + (Math.random() - 0.5) * 0.2 * error, 0.2, 1), h: clamp(m.h + (Math.random() - 0.5) * 0.7 * error, -1, 1), s: m.s };
}
