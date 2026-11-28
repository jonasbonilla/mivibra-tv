// Prueba de partida en línea: dos navegadores juegan Minigolf conectados (anfitrión e invitado) y se comparan los marcadores.
import { chromium } from 'playwright';
const base = process.argv[2] || 'http://localhost:8080/movimiento/minigolf/';
const code = 'T' + Math.random().toString(36).slice(2, 7).toUpperCase().replace(/[^A-HJ-NP-Z2-9]/g, 'K').padEnd(5, 'K');
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const mk = async (seat, me, rival) => {
  const p = await b.newPage({ viewport: { width: 960, height: 540 } });
  p.on('pageerror', (e) => console.log('[' + me + '] ERROR', e.message));
  p.on('console', (m) => { if (m.type() === 'error') console.log('[' + me + '] console', m.text().slice(0, 200)); });
  await p.goto(base + '?online=' + code + '&seat=' + seat + '&me=' + me + '&rival=' + rival + '&q=0');
  return p;
};
console.log('sala', code);
const A = await mk(0, 'Ana', 'Beto'), B = await mk(1, 'Beto', 'Ana');
const st = (p) => p.evaluate(() => ({ state: window.MVG && MVG.state, open: !!(window.MVNet && MVNet.open), phase: window.MG && MG.G.phase, ci: window.MG && MG.G.ci, turn: window.MG && MG.G.turn, strokes: window.MG && JSON.stringify(MG.G.strokes.slice(0, 2)), ball: window.MG && MG.G.ball && MG.G.ball.p.toArray().map((x) => +x.toFixed(2)).join(','), menu: window.MVHand && MVHand.open }));
const t0 = Date.now(); let picked = false, shots = 0;
while (Date.now() - t0 < 240000) {
  await new Promise((r) => setTimeout(r, 1500));
  const [a, bb] = await Promise.all([st(A), st(B)]);
  console.log(Math.round((Date.now() - t0) / 1000) + 's', 'A', JSON.stringify(a), '| B', JSON.stringify(bb));
  // el anfitrión elige el primer recorrido
  if (!picked && a.state === 'play' && a.menu) { await A.keyboard.press('Enter'); picked = true; }
  for (const [p, s, seat] of [[A, a, 0], [B, bb, 1]]) if (s.phase === 'aim' && s.turn === seat && !s.menu) { await p.evaluate(() => MG.shoot(0.35 + Math.random() * 0.4)); shots++; }
  if (a.ci >= 2 && bb.ci >= 2) break;
}
const [a, bb] = await Promise.all([st(A), st(B)]);
console.log('FIN tiros', shots, 'A', a.strokes, 'B', bb.strokes, a.strokes === bb.strokes ? 'IGUALES ✓' : 'DISTINTOS ✗');
await A.screenshot({ path: 'online-A.jpg', type: 'jpeg', quality: 60 }); await B.screenshot({ path: 'online-B.jpg', type: 'jpeg', quality: 60 });
await b.close();
process.exit(a.strokes === bb.strokes && shots > 2 ? 0 : 1);
