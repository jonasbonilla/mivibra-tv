import json,re
ids=dict(tenis='1192c22a0b0c2f17424f9d487232655e',futbol='2f04584bb7a74b0ebed8609029f45ca3',playa='b204ab289037ac96272fb431808cfd05',arco='20bcc8ee91fa5efc7352ede29a57d5c5',balon='59e79405ac932b1d76c6ef1535345f8e',boxeo='a5802a98119a51a0f041f53ffca19e94',b_triples='9cc12b222c73ae1733b2751c2112538d',b_lluvia='1011a1c067f4d391b27a53012a8f76ec',b_caballo='cd7a782cd8415260a14ad7ae2763d9aa',f_punteria='be5ea4d4c521204ea7f5df7cddfa34b5',f_arquero='6567b8a12c1644609ee6cbf2a60064c6',t_latas='f1abb1bb224c093cc6306ccafddb8f85',t_muro='a8005fd3d6239ec66a5aac4e646b6b41',v_remate='ff13b9bb0d55b6ce5ffb489621309181',v_pelotota='b055057deef34a7a4ee528f6760dbafe',x_blancos='91790cc220c041bfc564bfaedd2b9381',x_saco='cd62d0fc130f7e9700967c81ac72010b',a_globos='a96bfc1f4a3e35a641df75f7281e7e5c',a_frutas='2278c7c45bd12a98f4530e82db9556c9',h_pelo='dafbb8bdb78173dbeb0933b4361d04da',h_cara='6bbf1169aab0548b1a59a87f6f7f0510',h_ropa='130e56303abec01b53a002e4f3d7be21',h_acc='e6d863fa227245293e55a98c7f0c2db6',h_lugar='d643d373c727bb35ad0b3e910b529cee',m_rasgos='5e374824bf1f6b487faaa8f463a44dc8',m_ropa='4ccce0486f15515e78423fed67350c1a',m_accesorios='cef5c78a1b0e1e5cbd331e958e225fb4',m_marcas='4ed0446c1598743be6c51409e4acb743',foto='42bf73931180417a1a4335d9829a9f92')
json.dump(ids,open('ids.json','w'))
def pagina(n,t,w,h,cuerpo,js):
    s='''<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<title>%s</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800&display=swap">
<style>
body{margin:0}
a{color:#F3EFEA;text-decoration:none}a:hover{color:#FF8A3D}
</style>
</helmet>
%s
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":%d,"height":%d}}'>
%s
</script>
</body>
</html>
'''%(t,cuerpo.strip(),w,h,js.strip())
    s=re.sub(r'@@(\w+)',lambda m:'/_blob/'+ids[m.group(1)],s); open('project/%s.dc.html'%n,'w').write(s)
QR='/_blob/046f61dba4d1edee341fbbfa7c0c3613'
# ---------------- 1. menú
pagina('Main','Juegos de movimiento',1280,720,'''
<div style="width: 1280px; height: 720px; box-sizing: border-box; background: #0D0C0B; color: #F3EFEA; font-family: Inter, system-ui, sans-serif; padding: 28px 0 0 44px; overflow: hidden; display: flex; flex-direction: column; gap: 20px">
  <header style="display: flex; align-items: center; gap: 12px; padding-right: 44px">
    <h1 style="margin: 0; flex: 1; font-size: 34px; font-weight: 800; letter-spacing: -0.02em">Juegos de movimiento</h1>
    <a href="Avatar.dc.html" style="height: 48px; border-radius: 24px; background: #26231F; font-size: 16px; font-weight: 700; padding: 0 20px 0 6px; display: flex; align-items: center; gap: 10px"><img src="@@foto" alt="" style="width: 38px; height: 38px; border-radius: 19px; background: #4B2A9B; object-fit: cover">Mi avatar</a>
  </header>
  <section style="height: 300px; flex: none; margin-right: 44px; border-radius: 28px; position: relative; overflow: hidden; background: #1B2036">
    <img src="@@balon" alt="Tu avatar lanza al aro en el Coliseo MiVibra" style="position: absolute; right: 0; top: -96px; width: 800px; height: 450px; object-fit: cover">
    <div style="position: absolute; left: 392px; top: 0; width: 330px; height: 300px; background: linear-gradient(90deg, #1B2036 4%, rgba(27,32,54,0))"></div>
    <div style="position: absolute; left: 36px; top: 28px; width: 370px; display: flex; flex-direction: column; align-items: flex-start; gap: 11px">
      <span style="background: #FF6900; color: #14100C; font-size: 14px; font-weight: 800; padding: 6px 12px; border-radius: 10px">Nuevo</span>
      <h2 style="margin: 0; font-size: 52px; line-height: 1; font-weight: 800; letter-spacing: -0.03em">Baloncesto</h2>
      <p style="margin: 0; font-size: 17px; line-height: 1.45; color: #D5DBEE">Salta y lanza de verdad: la fuerza y la dirección salen de tus brazos. 4 minijuegos.</p>
      <a href="Antes.dc.html" style="margin-top: 6px; height: 56px; border-radius: 28px; background: #F3EFEA; color: #14100C; font-size: 18px; font-weight: 800; padding: 0 30px 0 24px; display: flex; align-items: center; gap: 12px; box-shadow: 0 0 0 4px #FF6900"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="#14100C"><path d="M6 3l15 9-15 9z"></path></svg>Jugar</a>
    </div>
  </section>
  <section style="display: flex; flex-direction: column; gap: 12px">
    <h2 style="margin: 0; font-size: 21px; font-weight: 700">Deportes</h2>
    <div style="display: flex; gap: 16px">
      <sc-for list="{{ dep }}" as="g" hint-placeholder-count="6">
        <a href="Antes.dc.html" style="width: 224px; flex: none; display: flex; flex-direction: column; gap: 9px">
          <img src="{{ g.img }}" alt="" style="width: 224px; height: 126px; border-radius: 18px; object-fit: cover; display: block">
          <span style="font-size: 16px; font-weight: 700">{{ g.t }}<span style="display: block; margin-top: 2px; font-size: 14px; font-weight: 400; color: #B8B0A8">{{ g.s }}</span></span>
        </a>
      </sc-for>
    </div>
  </section>
  <section style="display: flex; flex-direction: column; gap: 12px">
    <h2 style="margin: 0; font-size: 21px; font-weight: 700">Minijuegos rápidos</h2>
    <div style="display: flex; gap: 16px">
      <sc-for list="{{ ret }}" as="g" hint-placeholder-count="6">
        <img src="{{ g.img }}" alt="{{ g.t }}" style="width: 224px; height: 126px; flex: none; border-radius: 18px; object-fit: cover; display: block">
      </sc-for>
    </div>
  </section>
</div>''','''
class Component extends DCLogic {
  renderVals() {
    return {
      dep: [
        { t: 'Fútbol', s: '3 minijuegos', img: '@@futbol' }, { t: 'Tenis', s: '3 minijuegos', img: '@@tenis' }, { t: 'Voleibol de playa', s: '3 minijuegos', img: '@@playa' },
        { t: 'Boxeo', s: '3 minijuegos', img: '@@boxeo' }, { t: 'Tiro con arco', s: '3 minijuegos', img: '@@arco' }, { t: 'Baloncesto', s: '4 minijuegos', img: '@@b_triples' }
      ],
      ret: [ { t: 'Pelota gigante', img: '@@v_pelotota' }, { t: 'Revienta globos', img: '@@a_globos' }, { t: 'Rompe el muro', img: '@@t_muro' }, { t: 'Tú eres el arquero', img: '@@f_arquero' }, { t: 'Lluvia de balones', img: '@@b_lluvia' }, { t: 'Saco de boxeo', img: '@@x_saco' } ]
    };
  }
}''')
# ---------------- 2. elegir minijuego
DEP=[('Baloncesto','Coliseo MiVibra',[('Uno contra uno','balon','Lanzas y defiendes por turnos. Gana quien llegue a 21.','Salta y suelta con las dos manos'),('Concurso de triples','b_triples','5 puestos y 25 balones en 60 segundos. El balón dorado vale doble.','Lanza y pasa al siguiente puesto'),('Lluvia de balones','b_lluvia','Atrapa los que caen y encéstalos antes de que toquen el piso.','Estira los brazos hacia cada balón'),('MIVIBRA','b_caballo','Repite el lanzamiento del otro. Si fallas, te ganas una letra.','Lanza desde el círculo marcado')]),
('Fútbol','Estadio de día',[('Penales','futbol','Cinco cobros por lado, con muerte súbita.','Patea hacia donde quieres la bola'),('Puntería','f_punteria','Tumba los blancos del arco. Los de las esquinas valen más.','Patea suave o fuerte para subir la bola'),('Tú eres el arquero','f_arquero','Ataja diez tiros cada vez más rápidos.','Lánzate y pon las manos')]),
('Tenis','Arcilla entre cerros',[('Partido','tenis','Un set corto contra MiVibra o contra otro jugador.','Golpea de derecha y de revés'),('Tumba las latas','t_latas','Tres torres y diez bolas. Cada lata suma.','Apunta con el giro del cuerpo'),('Rompe el muro','t_muro','La bola rebota y va quitando ladrillos de colores.','No dejes pasar la bola')]),
('Voleibol','Playa del Caribe',[('2 contra 2','playa','Partido a 11 puntos en la arena.','Recibe, levanta y remata'),('Remate a los aros','v_remate','Clava la bola en el aro encendido.','Salta y baja el brazo con fuerza'),('Pelota gigante','v_pelotota','Entre todos, que la pelota no toque la arena.','Empuja hacia arriba con las dos manos')]),
('Boxeo','Noche de pelea',[('Combate','boxeo','Tres asaltos. Golpea, cúbrete y esquiva.','Sube la guardia para cubrirte'),('Blancos','x_blancos','Rojo con la derecha, azul con la izquierda, al ritmo de la música.','Pega con la mano del color'),('Saco','x_saco','60 segundos: cuenta golpes y fuerza.','Golpes rápidos y seguidos')]),
('Tiro con arco','Valle de palmas',[('Diana','arco','Tres distancias y viento que cambia.','Estira el brazo de atrás y suelta'),('Revienta globos','a_globos','Los globos suben: revienta los de tu color.','Apunta con el brazo de adelante'),('Fruta al blanco','a_frutas','Parte la fruta sin tumbar el tronco.','Respira, apunta y suelta')])]
pagina('Antes','Elegir minijuego',1280,720,'''
<div style="width: 1280px; height: 720px; box-sizing: border-box; background: #0D0C0B; color: #F3EFEA; font-family: Inter, system-ui, sans-serif; overflow: hidden; padding: 28px 44px; display: flex; flex-direction: column; gap: 20px">
  <nav aria-label="Deportes" style="display: flex; align-items: center; gap: 10px">
    <a href="Main.dc.html" aria-label="Volver" style="width: 48px; height: 48px; border-radius: 24px; background: #26231F; display: flex; align-items: center; justify-content: center; margin-right: 6px"><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#F3EFEA" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"></path></svg></a>
    <sc-for list="{{ deportes }}" as="d" hint-placeholder-count="6">
      <button onClick="{{ d.pick }}" style="height: 48px; border: none; border-radius: 24px; padding: 0 20px; background: {{ d.bg }}; color: {{ d.fg }}; font: 700 16px Inter, sans-serif; cursor: pointer">{{ d.t }}</button>
    </sc-for>
  </nav>
  <div style="flex: 1; min-height: 0; display: flex; gap: 24px">
    <section style="width: 790px; flex: none; display: flex; flex-direction: column; gap: 16px">
      <div style="height: 444px; border-radius: 28px; overflow: hidden; position: relative">
        <img src="{{ img }}" alt="{{ t }}" style="width: 790px; height: 444px; object-fit: cover; display: block">
        <p style="position: absolute; left: 18px; top: 18px; margin: 0; background: #0D0C0B; border-radius: 14px; padding: 9px 15px; font-size: 15px; font-weight: 700">{{ lugar }}</p>
      </div>
      <div style="display: flex; align-items: flex-start; gap: 24px">
        <div style="flex: 1">
          <h1 style="margin: 0; font-size: 36px; line-height: 1.05; font-weight: 800; letter-spacing: -0.02em">{{ t }}</h1>
          <p style="margin: 8px 0 0; font-size: 17px; line-height: 1.45; color: #D9D2CA">{{ s }}</p>
          <p style="margin: 8px 0 0; font-size: 16px; font-weight: 700; color: #FFB07A">{{ como }}</p>
        </div>
        <a href="Partida.dc.html" style="flex: none; height: 64px; border-radius: 32px; background: #FF6900; color: #14100C; font-size: 20px; font-weight: 800; padding: 0 38px; display: flex; align-items: center">Empezar</a>
      </div>
    </section>
    <section style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 12px">
      <sc-for list="{{ juegos }}" as="j" hint-placeholder-count="4">
        <button onClick="{{ j.pick }}" style="height: 92px; border: none; border-radius: 22px; background: {{ j.bg }}; color: {{ j.fg }}; padding: 8px; display: flex; align-items: center; gap: 16px; font: 800 18px Inter, sans-serif; text-align: left; cursor: pointer"><img src="{{ j.img }}" alt="" style="width: 135px; height: 76px; border-radius: 16px; object-fit: cover">{{ j.t }}</button>
      </sc-for>
      <div style="margin-top: auto; background: #191715; border-radius: 24px; padding: 18px 20px; display: flex; flex-direction: column; gap: 14px">
        <div style="display: flex; align-items: center; gap: 8px"><span style="width: 92px; font-size: 15px; font-weight: 700">Jugadores</span><sc-for list="{{ jug }}" as="n" hint-placeholder-count="4"><button onClick="{{ n.pick }}" style="width: 44px; height: 44px; border: none; border-radius: 22px; background: {{ n.bg }}; color: {{ n.fg }}; font: 700 16px Inter, sans-serif; cursor: pointer">{{ n.t }}</button></sc-for></div>
        <div style="display: flex; align-items: center; gap: 8px"><span style="width: 92px; font-size: 15px; font-weight: 700">Nivel</span><sc-for list="{{ niv }}" as="n" hint-placeholder-count="3"><button onClick="{{ n.pick }}" style="height: 44px; border: none; border-radius: 22px; padding: 0 14px; background: {{ n.bg }}; color: {{ n.fg }}; font: 700 15px Inter, sans-serif; cursor: pointer">{{ n.t }}</button></sc-for></div>
      </div>
    </section>
  </div>
</div>''','''
class Component extends DCLogic {
  constructor(p) { super(p); this.state = { d: 0, j: 0, p: 0, n: 1 }; }
  renderVals() {
    const D = %s;
    const s = this.state, d = D[s.d], j = d[2][s.j], on = (x) => ({ bg: x ? '#F3EFEA' : '#26231F', fg: x ? '#14100C' : '#F3EFEA' });
    return { lugar: d[1], t: j[0], img: j[1], s: j[2], como: j[3],
      deportes: D.map((x, i) => ({ t: x[0], ...on(s.d === i), pick: () => this.setState({ d: i, j: 0 }) })),
      juegos: d[2].map((x, i) => ({ t: x[0], img: x[1], ...on(s.j === i), pick: () => this.setState({ j: i }) })),
      jug: [1, 2, 3, 4].map((t, i) => ({ t, ...on(s.p === i), pick: () => this.setState({ p: i }) })),
      niv: ['Fácil', 'Normal', 'Difícil'].map((t, i) => ({ t, ...on(s.n === i), pick: () => this.setState({ n: i }) })) };
  }
}'''%json.dumps([[a,b,[[x[0],'@@'+x[1],x[2],x[3]] for x in c]] for a,b,c in DEP],ensure_ascii=False))
# ---------------- 3. jugando
p=open('project/Partida.dc.html').read(); p=re.sub(r'(<img src=")/_blob/\w+(" alt="Tu avatar salta)',lambda m:m.group(1)+'/_blob/'+ids['balon']+m.group(2),p); p=p.replace('#140D2B','#1B2036').replace('#171122','#141826').replace('#372C52','#333B57').replace('left: 800px; top: 112px','left: 830px; top: 296px'); open('project/Partida.dc.html','w').write(p)
# ---------------- 4. editor
pagina('Avatar','Editor de avatar',1280,720,'''
<div style="width: 1280px; height: 720px; box-sizing: border-box; background: #0D0C0B; color: #F3EFEA; font-family: Inter, system-ui, sans-serif; display: flex; overflow: hidden">
  <section style="width: 470px; height: 720px; flex: none; background: #2B2440; position: relative; overflow: hidden">
    <div style="position: absolute; left: -65px; top: 570px; width: 600px; height: 260px; border-radius: 50%; background: #40365E"></div>
    <div style="position: absolute; left: 145px; top: 616px; width: 196px; height: 34px; border-radius: 50%; background: #211B33"></div>
    <img src="{{ grande }}" alt="Tu avatar" style="position: absolute; left: 11px; top: 28px; width: 448px; height: 646px; object-fit: cover">
    <h1 style="position: absolute; left: 28px; top: 24px; margin: 0; font-size: 26px; font-weight: 800; letter-spacing: -0.02em">Mi avatar</h1>
    <div style="position: absolute; left: 0; right: 0; bottom: 20px; display: flex; justify-content: center; gap: 8px">
      <sc-for list="{{ poses }}" as="p" hint-placeholder-count="4"><button onClick="{{ p.pick }}" style="height: 44px; border: none; border-radius: 22px; padding: 0 16px; background: {{ p.bg }}; color: {{ p.fg }}; font: 700 15px Inter, sans-serif; cursor: pointer">{{ p.t }}</button></sc-for>
    </div>
  </section>
  <section style="flex: 1; min-width: 0; box-sizing: border-box; padding: 24px 32px; display: flex; flex-direction: column; gap: 18px">
    <nav aria-label="Partes" style="display: flex; background: #191715; border-radius: 28px; padding: 5px; gap: 4px">
      <sc-for list="{{ tabs }}" as="t" hint-placeholder-count="4"><button onClick="{{ t.pick }}" style="flex: 1; height: 48px; border: none; border-radius: 24px; background: {{ t.bg }}; color: {{ t.fg }}; font: 800 16px Inter, sans-serif; cursor: pointer">{{ t.t }}</button></sc-for>
    </nav>
    <div style="display: flex; flex-wrap: wrap; gap: 8px">
      <sc-for list="{{ subs }}" as="t" hint-placeholder-count="5"><button onClick="{{ t.pick }}" style="height: 44px; border: none; border-radius: 22px; padding: 0 18px; background: {{ t.bg }}; color: {{ t.fg }}; font: 700 15px Inter, sans-serif; cursor: pointer">{{ t.t }}</button></sc-for>
    </div>
    <sc-if value="{{ hayOp }}" hint-placeholder-val="{{ true }}">
      <div style="display: grid; grid-template-columns: repeat(5, 132px); gap: 14px 13px">
        <sc-for list="{{ ops }}" as="o" hint-placeholder-count="10">
          <button onClick="{{ o.pick }}" style="border: none; padding: 0; background: none; color: #F3EFEA; font: 700 14px Inter, sans-serif; display: flex; flex-direction: column; align-items: center; gap: 8px; cursor: pointer">
            <span style="position: relative; display: block; width: 126px; height: 126px; border-radius: 22px; overflow: hidden; background: #2B2440; box-shadow: 0 0 0 4px {{ o.ring }}"><img src="{{ o.img }}" alt="" style="position: absolute; left: {{ o.x }}; top: {{ o.y }}; width: {{ o.w }}; max-width: none"></span>{{ o.t }}
          </button>
        </sc-for>
      </div>
    </sc-if>
    <sc-if value="{{ marcas }}" hint-placeholder-val="{{ false }}">
      <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px">
        <sc-for list="{{ logos }}" as="l" hint-placeholder-count="4">
          <button onClick="{{ l.pick }}" style="height: 92px; border: none; border-radius: 22px; background: {{ l.bg }}; color: {{ l.fg }}; font: {{ l.f }} Inter, sans-serif; box-shadow: 0 0 0 4px {{ l.ring }}; cursor: pointer">{{ l.t }}</button>
        </sc-for>
      </div>
      <h2 style="margin: 4px 0 0; font-size: 18px; font-weight: 800">¿Dónde va?</h2>
      <div style="display: grid; grid-template-columns: repeat(4, 172px); gap: 12px">
        <sc-for list="{{ lugares }}" as="o" hint-placeholder-count="4">
          <button onClick="{{ o.pick }}" style="border: none; padding: 0; background: none; color: #F3EFEA; font: 700 15px Inter, sans-serif; display: flex; flex-direction: column; align-items: center; gap: 9px; cursor: pointer">
            <span style="position: relative; display: block; width: 168px; height: 123px; border-radius: 22px; overflow: hidden; background: #2B2440; box-shadow: 0 0 0 4px {{ o.ring }}"><img src="@@h_lugar" alt="" style="position: absolute; left: {{ o.x }}; top: 0; width: 672px; max-width: none"></span>{{ o.t }}
          </button>
        </sc-for>
      </div>
      <p style="margin: 0; font-size: 16px; line-height: 1.45; color: #D9D2CA">Puedes llevar un logo distinto en cada lugar. Las marcas las subes tú desde el panel de MiVibra; estas son de ejemplo.</p>
    </sc-if>
    <sc-if value="{{ hayCol }}" hint-placeholder-val="{{ true }}">
      <div style="display: flex; align-items: center; gap: 16px">
        <h2 style="margin: 0; width: 96px; flex: none; font-size: 15px; line-height: 1.3; font-weight: 700">{{ colTit }}</h2>
        <div style="display: flex; gap: 12px">
          <sc-for list="{{ colores }}" as="c" hint-placeholder-count="10"><button onClick="{{ c.pick }}" aria-label="{{ c.c }}" style="width: 44px; height: 44px; border: none; border-radius: 22px; background: {{ c.c }}; box-shadow: 0 0 0 3px #0D0C0B, 0 0 0 6px {{ c.ring }}; cursor: pointer"></button></sc-for>
        </div>
      </div>
    </sc-if>
    <div style="margin-top: auto; display: flex; gap: 12px">
      <button style="flex: 1; height: 56px; border: none; border-radius: 28px; background: #FF6900; color: #14100C; font: 800 18px Inter, sans-serif">Guardar</button>
      <button style="height: 56px; border: none; border-radius: 28px; padding: 0 26px; background: #26231F; color: #F3EFEA; font: 700 17px Inter, sans-serif">Sorpréndeme</button>
      <a href="Main.dc.html" style="height: 56px; border-radius: 28px; padding: 0 26px; background: #26231F; font-size: 17px; font-weight: 700; display: flex; align-items: center">Volver</a>
    </div>
  </section>
</div>''','''
class Component extends DCLogic {
  constructor(p) { super(p); this.state = { t: 0, s: 0, sel: { '0-0': 2, '0-2': 1, '1-0': 2, '1-1': 1, '2-0': 3, '2-2': 1 }, col: { '0-2': 6, '1-0': 1, '1-1': 9, '1-2': 1, '2-1': 9 }, l: 0, p: 0 }; }
  renderVals() {
    const P = '@@h_pelo', K = '@@h_cara', R = '@@h_ropa', A = '@@h_acc';
    const PEL = ['#21140E', '#6B3A1E', '#C4863F', '#F0D590', '#C0392B', '#B8B8BC', '#2F7DF6', '#8E5CF7', '#34D399', '#FF4FA0'], TEL = ['#FF6A3D', '#2F62E0', '#22A06B', '#D8213A', '#FFD23F', '#8E5CF7', '#FF4FA0', '#F4F4F2', '#6B7280', '#1C2433'], OJ = ['#5A3218', '#2A1A12', '#2F7FD0', '#2F9D6A', '#8A8F98', '#7B4FD0', '#C98A1E', '#C0392B', '#19B5C9', '#FF4FA0'];
    const T = [
      ['Rasgos', '@@m_rasgos', [
        ['Pelo', P, 5, 0, 0, ['Corto', 'Copete', 'Afro', 'Rizado', 'Melena', 'Largo', 'Cola', 'Moños', 'Cresta', 'Trenzas'], 'Color del pelo', PEL],
        ['Ojos', K, 6, 0, 0, ['Vivos', 'Grandes', 'Risueños', 'Tranquilos', 'Pestañas', 'Guiño'], 'Color de ojos', OJ],
        ['Boca y piel', K, 6, 1, 0, ['Sonrisa', 'Risa', 'Seria', 'Pícara', 'Carcajada', 'Apretada'], 'Tono de piel', ['#F9D9C0', '#F6CFAE', '#E9B089', '#D79A6B', '#C98A5E', '#A86B43', '#8D5A3B', '#6E4329', '#5B3724', '#3F2517']],
        ['Cejas y bigote', K, 6, 2, 0, ['Suaves', 'Bravas', 'Finas', 'Gruesas', 'Bigote', 'Barba'], 'Color', PEL] ]],
      ['Ropa', '@@m_ropa', [
        ['Arriba', R, 4, 0, 0, ['Camiseta', 'Sin mangas', 'Chaqueta', 'Buzo'], 'Color', TEL],
        ['Abajo', R, 4, 1, 0, ['Pantaloneta', 'Pantalón', 'Falda'], 'Color', TEL],
        ['Tenis', R, 4, 1, 3, ['Botín'], 'Color', TEL] ]],
      ['Accesorios', '@@m_accesorios', [
        ['Cabeza', A, 5, 0, 0, ['Gorra', 'Gorro', 'Banda', 'Audífonos', 'Corona'], 'Color', TEL],
        ['Gafas', A, 5, 1, 0, ['De sol', 'Redondas', 'Visor'], 'Color', TEL],
        ['Manos', A, 5, 1, 3, ['Guantes', 'Muñequeras'], 'Color', TEL] ]],
      ['Logos y marcas', '@@m_marcas', [ ['Mis marcas', '', 1, 0, 0, [], '', []] ]] ];
    const s = this.state, t = T[s.t], u = t[2][s.s], k = s.t + '-' + s.s, on = (x) => ({ bg: x ? '#F3EFEA' : '#26231F', fg: x ? '#14100C' : '#F3EFEA' }), sel = s.sel[k] || 0, col = s.col[k] || 0;
    return { grande: t[1], marcas: s.t === 3, hayOp: s.t !== 3, hayCol: s.t !== 3, colTit: u[6],
      poses: ['Quieto', 'Bailar', 'Correr', 'Celebrar'].map((x, i) => ({ t: x, ...on(s.p === i), pick: () => this.setState({ p: i }) })),
      tabs: T.map((x, i) => ({ t: x[0], bg: s.t === i ? '#FF6900' : '#191715', fg: s.t === i ? '#14100C' : '#F3EFEA', pick: () => this.setState({ t: i, s: 0 }) })),
      subs: s.t === 3 ? [] : t[2].map((x, i) => ({ t: x[0], ...on(s.s === i), pick: () => this.setState({ s: i }) })),
      ops: u[5].map((n, i) => { const q = i + u[4]; return { t: n, img: u[1], w: u[2] * 126 + 'px', x: -(q % u[2]) * 126 + 'px', y: -(u[3] + Math.floor(q / u[2])) * 126 + 'px', ring: sel === i ? '#FF6900' : '#0D0C0B', pick: () => this.setState({ sel: { ...s.sel, [k]: i } }) }; }),
      colores: u[7].map((c, i) => ({ c, ring: col === i ? '#FF6900' : '#0D0C0B', pick: () => this.setState({ col: { ...s.col, [k]: i } }) })),
      logos: [['BRÍO', '#FFD23F', '#14161C', 'italic 900 27px'], ['MiVibra', '#FF6900', '#14100C', '800 25px'], ['nube', '#F3EFEA', '#1F5FC4', '800 28px'], ['Click Technology', '#1C2433', '#FFFFFF', '800 17px'], ['KÓNDOR', '#17443A', '#E9F5D0', '800 21px'], ['Sabana', '#7A2136', '#FFE3D6', 'italic 700 24px'], ['TU MARCA', '#3A3550', '#F3EFEA', '800 19px'], ['Sin logo', '#26231F', '#F3EFEA', '700 17px']].map((x, i) => ({ t: x[0], bg: x[1], fg: x[2], f: x[3], ring: s.l === i ? '#FF6900' : '#0D0C0B', pick: () => this.setState({ l: i }) })),
      lugares: ['Pecho', 'Espalda', 'Manga', 'Gorra'].map((x, i) => ({ t: x, x: -i * 168 + 'px', ring: (s.lug || 0) === i ? '#FF6900' : '#0D0C0B', pick: () => this.setState({ lug: i }) })) };
  }
}''')
# ---------------- 5. escenarios
e=open('project/Escenarios.dc.html').read()
for a,b,d in (('Baloncesto','balon','Coliseo MiVibra: madera con reflejo, banderines, marcador y tribuna llena. Juego nuevo.'),('Voleibol de playa','playa','Playa del Caribe de día, con mar turquesa, palmas, la muralla y la ciudad vieja.'),('Fútbol','futbol','Estadio de día, con pasto de verdad, sombras y cubierta sobre las tribunas.'),('Tenis','tenis','Arcilla rodeada de árboles, con los cerros de Bogotá detrás.'),('Tiro con arco','arco','Valle de palmas de cera, con hierba, flores y montañas entre la bruma.'),('Boxeo','boxeo','Noche de pelea: reflectores sobre el ring y público en la penumbra.')):
    e=re.sub(r"\{ t: '%s', s: '[^']*', (alt: '[^']*'), img: b\('\w+'\)"%a,lambda m:"{ t: '%s', s: '%s', %s, img: b('%s')"%(a,d,m.group(1),ids[b]),e)
open('project/Escenarios.dc.html','w').write(e)
# ---------------- 6. todos los minijuegos
L=[(a,[x[0] for x in c],'Rediseñado' if i else 'Nuevo') for i,(a,b,c) in enumerate(DEP)]
L[1]=('Fútbol',['Penales','Puntería','Tú eres el arquero'],'')
L+= [('Atletismo',['100 m planos','200 m con vallas','Salto largo','Relevos por equipos'],''),('Bolos',['Partida de 10 turnos','Solo chuzas','Pinos de colores'],''),('Béisbol',['Derby de batazos','Atrapa la bola','Lanza al blanco'],''),('Tenis de mesa',['Partido a 11','Bola loca','Contra la pared'],''),('Golfito',['5 mundos','Hoyo en uno','Contra el reloj'],''),('Fútbol americano',['Reto del mariscal','Esquiva la defensa','Patada larga'],''),('Dardos',['5 rondas','Vuelta al reloj','Globos'],''),('Esquí',['Slalom','Salto con trucos','Avalancha'],''),('Baile',['Tus canciones','Estatua','Duelo de pasos'],''),('Carrera loca',['Poderes y trampas','Supervivencia','Por equipos'],'')]
pagina('Minijuegos','Minijuegos de cada juego',1280,880,'''
<div style="width: 1280px; height: 880px; box-sizing: border-box; background: #0D0C0B; color: #F3EFEA; font-family: Inter, system-ui, sans-serif; padding: 40px 44px; display: flex; flex-direction: column; gap: 26px">
  <h1 style="margin: 0; font-size: 34px; font-weight: 800; letter-spacing: -0.02em">Minijuegos de cada juego</h1>
  <div style="display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 30px 28px">
    <sc-for list="{{ L }}" as="g" hint-placeholder-count="16">
      <section style="border-top: 3px solid #FF6900; padding-top: 13px">
        <h2 style="margin: 0 0 10px; font-size: 20px; font-weight: 800">{{ g.t }}</h2>
        <sc-for list="{{ g.m }}" as="m" hint-placeholder-count="3"><p style="margin: 0; font-size: 16px; line-height: 1.7; color: #DDD6CE">{{ m }}</p></sc-for>
      </section>
    </sc-for>
  </div>
</div>''','''
class Component extends DCLogic {
  renderVals() { return { L: %s }; }
}'''%json.dumps([{'t':a,'m':b} for a,b,_ in L],ensure_ascii=False))
c=json.load(open('project/canvas.json')); c['boards']['Antes.dc.html']['title']='2. Elegir minijuego (toca cada deporte)'; c['boards']['Avatar.dc.html']['title']='4. Editor de avatar (toca las pestañas)'; c['boards']['Minijuegos.dc.html']={'x':1360,'y':1680,'w':1280,'h':880,'title':'6. Minijuegos de cada juego'}
if 'Minijuegos.dc.html' not in c['order']: c['order'].append('Minijuegos.dc.html')
json.dump(c,open('project/canvas.json','w'),ensure_ascii=False)
