// Prueba del celular como cámara: directo, por el respaldo (sin WebRTC) y sin el servidor de PeerJS.
import { chromium } from 'playwright';
const base = process.argv[2] || 'http://localhost:8080/movimiento/', out = []; let mal = 0;
const VB = `export const FilesetResolver={forVisionTasks:async()=>({})};export const PoseLandmarker={createFromOptions:async()=>({detectForVideo:()=>({landmarks:[Array.from({length:33},(_,i)=>({x:.5,y:i/33,z:0,visibility:1}))],worldLandmarks:[Array.from({length:33},()=>({x:0,y:0,z:0}))]}),close(){}})};`;
const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
for (const caso of ['directo', 'sin-webrtc', 'sin-peerjs', 'solo-turn']) {
  const mk = async () => { const cx = await b.newContext({ permissions: ['camera'] });
    await cx.route(/vision_bundle/, (r) => r.fulfill({ body: VB, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' } })); await cx.route(/\.task$/, (r) => r.fulfill({ body: Buffer.alloc(4000), headers: { 'access-control-allow-origin': '*' } }));
    if (caso === 'sin-peerjs') await cx.route(/peerjs/, (r) => r.abort());
    if (caso === 'sin-webrtc') await cx.addInitScript(() => { const o = RTCPeerConnection.prototype.addIceCandidate; RTCPeerConnection.prototype.addIceCandidate = async function () {}; const s = RTCPeerConnection.prototype.setRemoteDescription; RTCPeerConnection.prototype.setRemoteDescription = function (d) { return s.call(this, { type: d.type, sdp: d.sdp.replace(/a=candidate.*\r\n/g, '') }); }; const g = window.RTCPeerConnection; window.RTCPeerConnection = function (c) { return new g(Object.assign({}, c, { iceServers: [], iceTransportPolicy: 'relay' })); }; window.RTCPeerConnection.prototype = g.prototype; });
    if (caso === 'solo-turn') await cx.addInitScript(() => { window.MVEnlace0 = 1; Object.defineProperty(window, 'MVEnlace', { get: () => undefined, set() {} }); const g = window.RTCPeerConnection; window.RTCPeerConnection = function (c) { return new g(Object.assign({}, c, { iceTransportPolicy: 'relay' })); }; window.RTCPeerConnection.prototype = g.prototype; });
    const p = await cx.newPage(); p.on('pageerror', (e) => out.push(caso + ' ERROR ' + e.message)); return p; };
  const tv = await mk(); await tv.goto(base + 'bolos/pruebaenlace.html'); await tv.waitForFunction(() => window.MVLink && MVLink.code); const code = await tv.evaluate(() => { window.N = 0; MVLink.onPose((l, ts) => { N++; }); return MVLink.code; });
  await tv.waitForTimeout(3000); const cel = await mk(), t0 = Date.now(); await cel.goto(base + 'camara/?c=' + code);
  let r = 'NO CONECTA'; for (let i = 0; i < 70; i++) { await cel.waitForTimeout(500); if (await tv.evaluate(() => N > 5)) { r = 'conecta en ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s'; break; } }
  const n0 = await tv.evaluate(() => N); await tv.waitForTimeout(3000); const hz = ((await tv.evaluate(() => N)) - n0) / 3;
  let re = ''; if (caso === 'sin-peerjs' || caso === 'directo') { await tv.reload(); const t1 = Date.now(); await tv.waitForFunction(() => window.MVLink && MVLink.code); await tv.evaluate(() => { window.N = 0; MVLink.onPose(() => { N++; }); }); re = ' | al cambiar de juego: NO VUELVE'; for (let i = 0; i < 60; i++) { await tv.waitForTimeout(500); if (await tv.evaluate(() => N > 2)) { re = ' | al cambiar de juego vuelve en ' + ((Date.now() - t1) / 1000).toFixed(1) + ' s'; break; } } }
  const info = await cel.evaluate(() => [document.getElementById('st').textContent, document.getElementById('sub').textContent, (document.getElementById('err') || {}).textContent].join(' / '));
  out.push(caso + ': ' + r + ', ' + hz.toFixed(0) + ' por segundo' + re + ' | ' + info); if (caso !== 'solo-turn' && /NO (CONECTA|VUELVE)/.test(r + re)) mal++;
  await tv.context().close(); await cel.context().close();
}
await b.close(); console.log(out.join('\n')); console.log('::notice title=enlace::' + out.join('%0A')); process.exit(mal ? 1 : 0);
