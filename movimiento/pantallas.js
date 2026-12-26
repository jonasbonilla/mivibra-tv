// MiVibra Movimiento — pantallas nuevas (elegir, pausa y resultado) para los juegos del motor común.
// Se manejan con control, dedo, ratón o la mano frente a la cámara. Con ellas la interfaz del motor toma el mismo estilo.
const CSS = `:root{--u:max(.62px,min(100vw / 1280,100vh / 720))}
body.np{background:#0D0C0B;color:#F3EFEA;font-family:Inter,'DM Sans',system-ui,sans-serif}
body.np button{font-family:inherit;color:#F3EFEA;cursor:pointer;border:0;outline:0}
body.np #hud,body.np #keys,body.np #score{display:none!important}.osc{background:rgba(13,12,11,.84)}
body.np .glass{background:rgba(13,12,11,.84)!important;border:0;box-shadow:none;backdrop-filter:none;-webkit-backdrop-filter:none;border-radius:calc(var(--u)*26)}
body.np #credit{font-family:inherit;left:auto;right:2.8%;transform:none;bottom:5px}body.np.juega #credit{display:none}
body.np #cue{z-index:35;top:auto;bottom:27%;background:#F3EFEA!important;color:#14100C;border-radius:99px;padding:.75em 1.35em;font-size:max(13px,calc(var(--u)*19));font-weight:800}body.np #cue.hot{background:#FF6900!important}
body.np #big{z-index:35;top:20%}body.np #big b{font:800 calc(var(--u)*92)/.98 Inter,system-ui,sans-serif;letter-spacing:-.05em;color:#F3EFEA;text-shadow:none;-webkit-text-stroke:calc(var(--u)*12) #14100C;paint-order:stroke fill}body.np #big span{background:#FF6900;color:#14100C;font-size:max(13px,calc(var(--u)*20))}
body.np #phone{right:auto;left:2.8%;bottom:27%;width:calc(var(--u)*120);padding:8px}body.np #phone small{display:none}body.np #phone svg{width:100%;height:auto;margin:0}body.np #phone path{stroke:#FF6900}
body.np #connect.on{z-index:31;right:3.4%;top:4%;width:auto;display:flex;flex-wrap:wrap;align-items:center;gap:2px 14px;padding:8px 8px 8px 20px;text-align:left;border-radius:26px;max-width:calc(var(--u)*420)}
body.np #connect small{order:0;letter-spacing:0;font-size:0;width:auto}body.np #connect small::before{content:'Únete con el celular';font-size:max(12px,calc(var(--u)*16));font-weight:700;color:#F3EFEA}body.np #connect .code{font:800 max(18px,calc(var(--u)*26)) Inter,system-ui,sans-serif;letter-spacing:.1em;color:#FFB37A}
body.np #connect img{order:3;width:calc(var(--u)*176);height:calc(var(--u)*176);border-radius:10px;padding:0;margin:0}body.np #connect .st,body.np #connect i{display:none}
body.np .mvh-selfbtn{order:4;margin:4px 0 0;padding:9px 14px;border:0;border-radius:99px;background:#F3EFEA;color:#14100C;font:700 13px Inter,system-ui,sans-serif}
body.np.touch #connect small,body.np.touch #connect .code,body.np.touch #connect img{display:none}body.np.touch #connect{padding:6px!important}body.np.touch #connect:not(:has(.mvh-selfbtn)){display:none!important}
body.np #pauseBtn{width:46px;height:46px;border-radius:50%;top:auto;bottom:32%;right:2.8%;font-size:14px}
body.np:not(.juega) #pauseBtn,body.np:not(.juega) #touchbar{display:none}body.np #touchbar{bottom:calc(10px + env(safe-area-inset-bottom));left:2.8%;right:2.8%;transform:none;justify-content:center}body.np #touchbar button{flex:1;max-width:170px;height:62px;border-radius:22px;border:0;background:rgba(13,12,11,.84);font:800 24px Inter,system-ui,sans-serif}body.np #touchbar button:active{background:#FF6900;color:#14100C}
#npm{position:fixed;inset:0;z-index:30;font-size:calc(var(--u)*18)}#npm.hide,#npm .hide{display:none!important}#npm h1,#npm h2,#npm p{margin:0}#npm h1{font-weight:800;letter-spacing:-.04em;line-height:.94}
#npm .f{box-shadow:0 0 0 4px #FF6900!important}
#npm .redondo{position:absolute;left:3.4%;top:4%;width:max(44px,calc(var(--u)*50));height:max(44px,calc(var(--u)*50));border-radius:50%;background:rgba(13,12,11,.84);display:grid;place-items:center;padding:0}#npm .redondo svg{width:46%}
#npm .fila{display:flex;gap:calc(var(--u)*12);flex-wrap:wrap}
#npm .bt{height:max(44px,calc(var(--u)*58));border-radius:99px;background:#26231F;padding:0 1.45em;font-weight:700;font-size:max(13px,calc(var(--u)*18));white-space:nowrap;display:flex;align-items:center;justify-content:center;gap:.6em}#npm .bt.cl{background:#F3EFEA;color:#14100C;font-weight:800}#npm .bt svg{width:1em}
#npm.panel{display:flex;flex-direction:column;justify-content:center;gap:calc(var(--u)*18);padding:0 4.7%;background:linear-gradient(90deg,rgba(13,12,11,.95) 0%,rgba(13,12,11,.8) 36%,rgba(13,12,11,0) 66%)}#npm.panel h1{font-size:calc(var(--u)*92);max-width:7.2em;text-wrap:balance}#npm.panel p{font-size:max(14px,calc(var(--u)*21));font-weight:600;color:#E3DDD6}
@media (max-aspect-ratio:1/1){#npm.panel{background:linear-gradient(0deg,rgba(13,12,11,.95) 42%,rgba(13,12,11,.2) 78%);justify-content:flex-end;padding-bottom:max(28px,env(safe-area-inset-bottom))}#npm.panel h1{font-size:50px}body.np #cue{white-space:normal;text-align:center;width:max-content;max-width:88vw}body.np #big b{font-size:54px;-webkit-text-stroke-width:8px}}`;
export const ICO = { atras: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"></path></svg>', play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 3l15 9-15 9z"></path></svg>' };
export const limpio = (t) => String(t).replace(/[<>&"]/g, '');
export function pantallas() {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const fl = document.createElement('link'); fl.rel = 'stylesheet'; fl.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800&display=swap'; document.head.appendChild(fl);
  const m = document.createElement('div'); m.id = 'npm'; m.className = 'hide'; document.body.append(m); document.body.classList.add('np');
  const P = { filas: [], f: 0, c: 0 };
  const X = {
    el: m, abierta: () => !m.classList.contains('hide'),
    bot: (id, cls, html, ex = '') => `<button class="${cls}${P.filas[P.f] && P.filas[P.f][P.c] === id ? ' f' : ''}" data-id="${id}" ${ex}>${html}</button>`,
    foco(id) { P.filas.forEach((f, y) => { const x = f.indexOf(id); if (x >= 0) { P.f = y; P.c = x; } }); },
    dibuja() { P.dib(m); m.querySelectorAll('button').forEach((b) => { b.onclick = () => { X.foco(b.dataset.id); P.hace(b.dataset.id); }; }); },
    /** filas: ids por fila (para las flechas) · dib(el): escribe el HTML · hace(id) · atras: id del botón Atrás · foco: id inicial */
    abre(o) { Object.assign(P, { f: 0, c: 0 }, o); if (o.foco) X.foco(o.foco); m.className = o.cls || ''; document.body.classList.remove('juega'); X.dibuja(); window.MVHand.botones(() => [...m.querySelectorAll('button')]); },
    panel(t, sub, acc, hace, extra = '') { X.abre({ cls: 'panel', filas: [acc.map((a) => a[0])], hace, atras: acc[0][0] === 'resume' ? 'resume' : 'exit', dib: () => { m.innerHTML = `${extra && extra.antes || ''}<h1>${limpio(t)}</h1><p>${limpio(sub)}</p>${extra && extra.medio || ''}<div class="fila">${acc.map((a, i) => X.bot(a[0], 'bt' + (i ? '' : ' cl'), a[1])).join('')}</div>`; } }); },
    cierra() { m.className = 'hide'; window.MVHand.botones(null); },
    key(e) {
      if (!X.abierta()) return false; const k = e.key, F = P.filas, el = (id) => m.querySelector('[data-id="' + id + '"]'), vis = (id) => { const b = el(id); return b && !b.classList.contains('hide'); };
      if (k === 'Escape' || k === 'Backspace') { P.hace(P.atras); return true; }
      if (k === 'Enter' || k === ' ' || e.keyCode === 23) { P.hace(F[P.f][P.c]); return true; }
      if (k === 'ArrowLeft' || k === 'ArrowRight') { let c = P.c; const d = k === 'ArrowRight' ? 1 : -1; do c += d; while (F[P.f][c] && !vis(F[P.f][c])); if (F[P.f][c]) { P.c = c; X.dibuja(); } return true; }
      if (k === 'ArrowUp' || k === 'ArrowDown') { const fila = F[P.f + (k === 'ArrowDown' ? 1 : -1)]; if (!fila) return true; const a = m.querySelector('.f'), r0 = a ? a.getBoundingClientRect() : { left: 0, width: 0 }, x0 = r0.left + r0.width / 2; let n = 0, dm = 1e9;
        fila.forEach((id, i) => { if (!vis(id)) return; const r = el(id).getBoundingClientRect(), d = Math.abs(r.left + r.width / 2 - x0); if (r0.width > r.width * 2.2) return; if (d < dm) { dm = d; n = i; } }); P.f = F.indexOf(fila); P.c = n; X.dibuja(); return true; }
      return false;
    },
  };
  return X;
}
