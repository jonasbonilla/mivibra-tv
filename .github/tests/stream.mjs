// Prueba del modo transmisión: el anfitrión abre Dardos y el invitado la pantalla de transmisión.
import { chromium } from 'playwright';
const site = process.argv[2] || 'http://localhost:8080/movimiento/';
const code = 'S' + Math.random().toString(36).slice(2, 7).toUpperCase().replace(/[^A-HJ-NP-Z2-9]/g, 'K').padEnd(5, 'K');
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const page = async (path, me) => { const p = await b.newPage({ viewport: { width: 960, height: 540 } }); p.on('pageerror', (e) => console.log('[' + me + '] ERROR', e.message)); await p.goto(site + path); return p; };
const q = (seat, me, rival) => '?online=' + code + '&seat=' + seat + '&me=' + me + '&rival=' + rival + '&mode=stream&q=0';
const H = await page('dardos/' + q(0, 'Ana', 'Beto'), 'Ana'), G = await page('online/' + q(1, 'Beto', 'Ana'), 'Beto');
let ok = false, keyOk = false;
await H.evaluate(() => { window.__keys = []; addEventListener('keydown', (e) => { if (e.mvSlot !== undefined) window.__keys.push(e.key + '@' + e.mvSlot); }, true); });
for (let i = 0; i < 60; i++) {
  await new Promise((r) => setTimeout(r, 2000));
  const h = await H.evaluate(() => ({ open: MVNet.open, guest: MVNet.guestSlot, phones: MVLink.count(), keys: (window.__keys || []).join(',') }));
  const g = await G.evaluate(() => { const v = document.getElementById('v'); return { open: MVNet.open, w: v.videoWidth, h: v.videoHeight, t: +v.currentTime.toFixed(1), audio: v.srcObject ? v.srcObject.getAudioTracks().length : -1 }; });
  console.log(i * 2 + 's', 'anfitrión', JSON.stringify(h), '| invitado', JSON.stringify(g));
  if (g.w > 0 && g.t > 1) ok = true;
  if (ok && !keyOk) await G.keyboard.press('ArrowRight');
  if (h.keys.indexOf('ArrowRight@') >= 0) keyOk = true;
  if (ok && keyOk) break;
}
await G.screenshot({ path: 'stream-invitado.jpg', type: 'jpeg', quality: 60 }); await H.screenshot({ path: 'stream-anfitrion.jpg', type: 'jpeg', quality: 60 });
console.log('FIN video', ok ? '✓' : '✗', 'tecla del invitado', keyOk ? '✓' : '✗');
await b.close(); process.exit(ok && keyOk ? 0 : 1);
