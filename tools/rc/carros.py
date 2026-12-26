# MiVibra RC — carrocerías propias. Cada carro se modela con funciones de distancia (formas redondas que se funden, como un
# juguete de metal fundido), se pasa a malla y se guarda por partes: pintura, franja, negro, metal, vidrio, luces y piloto.
# Frente = -X, arriba = +Y. Las ruedas las pone rcveh.js.   Uso: python3 carros.py [carpeta]
import numpy as np, json, struct, sys, os
from skimage.measure import marching_cubes
import fast_simplification as fs
OUT=sys.argv[1] if len(sys.argv)>1 else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','movimiento','rcm')
V=lambda *a:np.array(a,float)
ln=lambda p:np.sqrt((p*p).sum(-1))
def sph(p,c,r): return ln(p-V(*c))-r
def ell(p,c,r):
    q=(p-V(*c)); r=V(*r); k0=ln(q/r); k1=ln(q/(r*r)); return k0*(k0-1)/np.maximum(k1,1e-9)
def rc(p,a,b,ra,rb):   # cono redondeado
    a,b=V(*a),V(*b); ba=b-a; h=np.clip(((p-a)@ba)/(ba@ba),0,1); return ln(p-a-h[...,None]*ba)-(ra+(rb-ra)*h)
def box(p,c,s,r):
    q=np.abs(p-V(*c))-V(*s)+r; return ln(np.maximum(q,0))+np.minimum(q.max(-1),0)-r
def tor(p,c,R,r,ax=1,sx=1,sz=1):
    q=(p-V(*c))/V(sx,1,sz) if ax==1 else p-V(*c); o=[i for i in range(3) if i!=ax]; d=np.sqrt(q[...,o[0]]**2+q[...,o[1]]**2)-R; return np.sqrt(d*d+q[...,ax]**2)-r
def su(a,b,k): h=np.clip(.5+.5*(b-a)/k,0,1); return b+(a-b)*h-k*h*(1-h)
def ss(a,b,k): return -su(-a,b,k)      # a menos b, suave
def U(*a): return np.minimum.reduce(a)
def mir(p): q=p.copy(); q[...,0]=np.abs(q[...,0]); return q
def sm(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def bez(p,pts,rad,flat=1.0,n=9):   # mechón: curva con grosor que se afina
    pts=np.array(pts,float); t=np.linspace(0,1,n)[:,None]; C=((1-t)**2)*pts[0]+2*(1-t)*t*pts[1]+t*t*pts[2]; R=np.interp(t[:,0],np.linspace(0,1,len(rad)),rad); d=None
    for i in range(n-1): e=rc(p,C[i],C[i+1],R[i],R[i+1]); d=e if d is None else np.minimum(d,e)
    return d
def malla(f,lo,hi,h,caras):
    ax=[np.arange(l,u+h,h) for l,u in zip(lo,hi)]; g=np.stack(np.meshgrid(*ax,indexing='ij'),-1).astype(np.float64); out=np.empty(g.shape[:3])
    for i in range(0,g.shape[0],24): out[i:i+24]=f(g[i:i+24])
    v,fa,_,_=marching_cubes(out,0,spacing=(h,)*3); v=v+V(*lo); 
    if len(fa)>caras: v,fa=fs.simplify(v.astype(np.float32),fa.astype(np.int32),target_count=caras,agg=3)
    v=v.astype(float); e=h*.6; n=np.stack([f(v+V(e,0,0))-f(v-V(e,0,0)),f(v+V(0,e,0))-f(v-V(0,e,0)),f(v+V(0,0,e))-f(v-V(0,0,e))],-1); n/=np.maximum(ln(n),1e-9)[:,None]
    a,b,c=v[fa[:,0]],v[fa[:,1]],v[fa[:,2]]; w=(np.cross(b-a,c-a)*(n[fa[:,0]]+n[fa[:,1]]+n[fa[:,2]])).sum(-1)<0; fa=fa.copy(); fa[w]=fa[w][:,[0,2,1]]
    ao=np.ones(len(v))
    for d_,w_ in ((.012,.30),(.032,.35),(.075,.35)): ao-=w_*(1-np.clip(f(v+n*d_)/d_,0,1))
    return v,n,fa,np.clip(ao,0,1)

def cilz(p,c,r,hz,k=.02):   # cilindro acostado (eje Z)
    q=np.stack([np.sqrt((p[...,0]-c[0])**2+(p[...,1]-c[1])**2)-r,np.abs(p[...,2]-c[2])-hz],-1)+k; return ln(np.maximum(q,0))+np.minimum(q.max(-1),0)-k
def mz(p): q=p.copy(); q[...,2]=np.abs(q[...,2]); return q
def corte(d,g,r=.02): return -su(-d,-g,r)
def capa(d,e): return d-e
def tubos(p,pts,r): d=None
def cade(p,pts,r):
    d=None
    for a,b in zip(pts[:-1],pts[1:]): e=rc(p,a,b,r,r); d=e if d is None else np.minimum(d,e)
    return d
def caja_incl(p,c,s,r,ang):   # caja girada sobre Z
    x,y=p[...,0]-c[0],p[...,1]-c[1]; ca,sa=np.cos(ang),np.sin(ang); q=np.stack([x*ca+y*sa,-x*sa+y*ca,p[...,2]-c[2]],-1); return box(q,(0,0,0),s,r)
LO=lambda a:(-a[0],a[1],-a[2]); 
# ---------------- 1. Llamarada: muscle bajo, trompa larga, guardabarros anchos y cola levantada
def ll_base(p):
    q=mz(p); d=box(q,(-.02,.46,0),(1.62,.21,.66),.17)
    d=su(d,ell(q,(-1.02,.50,.62),(.52,.30,.22)),.12); d=su(d,ell(q,(1.02,.56,.64),(.58,.36,.26)),.13)     # guardabarros
    d=su(d,ell(q,(-.85,.62,0),(.80,.12,.52)),.10)                                                             # capó
    d=su(d,caja_incl(q,(1.50,.76,0),(.20,.035,.70),.03,.32),.09)                                               # cola de pato
    d=su(d,box(q,(-1.62,.30,0),(.10,.055,.66),.05),.05); return d
def ll_cab(p): q=mz(p); x=q[...,0]; d=ell(q,(.36,.70,0),(.80,.42,.56)); return corte(d,.0+q[...,1]-1.06,.10)
def ll_arcos(p): q=mz(p); return U(cilz(q,(-1.02,.36,.86),.40,.34),cilz(q,(1.02,.42,.90),.49,.40))
def ll(p): d=su(ll_base(p),ll_cab(p),.07); d=ss(d,ll_arcos(p),.03); q=mz(p); d=ss(d,box(q,(.28,.56,.80),(.006,.26,.2),.004),.012); d=ss(d,box(q,(-.36,.56,.80),(.006,.26,.2),.004),.012); return np.maximum(d,.16-q[...,1])
def ll_vid(p): q=mz(p); x,y,z=q[...,0],q[...,1],q[...,2]; v=np.maximum(ll_cab(p)-.012,.80-y+.02*0); v=np.maximum(v,y-1.03); post=np.maximum(np.abs(x-.38)-.045,.40-z); tr=np.maximum(np.abs(np.abs(x-.36)-.52)-.035,.36-z); return np.maximum(v,-np.minimum(post,tr))
def ll_fra(p): q=mz(p); f=np.maximum(ll(p)-.011,np.abs(np.abs(q[...,2])-.155)-.085); return np.maximum(np.maximum(f,.52-q[...,1]),-(ll_vid(p)-.012))
def ll_neg(p): q=mz(p); a=box(q,(-1.665,.42,0),(.05,.085,.40),.03); b=box(q,(-.86,.765,0),(.27,.075,.20),.05); b=ss(b,box(q,(-1.12,.775,0),(.10,.045,.16),.03),.01); c=box(q,(0,.20,.70),(1.0,.045,.06),.03); e=box(q,(1.60,.32,0),(.06,.09,.50),.04); return U(a,b,c,e)
def ll_met(p): q=mz(p); return U(cade(q,[(-.62,.27,.80),(.52,.27,.80),(.60,.27,.86)],.052),cade(q,[(1.60,.24,.36),(1.78,.24,.36)],.05),box(q,(-1.70,.30,0),(.03,.02,.42),.015))
def ll_luz(p): return ell(mz(p),(-1.615,.52,.50),(.055,.085,.115))
def ll_roj(p): return box(mz(p),(1.625,.56,.46),(.035,.045,.17),.03)
# ---------------- 2. Chispa: buggy de arena, trompa corta, jaula y alerón
def ch_base(p): q=mz(p); d=ell(q,(-.55,.56,0),(.98,.24,.40)); d=su(d,ell(q,(.62,.64,0),(.78,.30,.46)),.16); d=su(d,ell(q,(.15,.50,.42),(.80,.17,.20)),.12); d=ss(d,ell(q,(.10,.98,0),(.46,.34,.30)),.06); return np.maximum(d,.34-q[...,1])
def ch(p): q=mz(p); d=ch_base(p); d=ss(d,box(q,(-.86,.56,.5),(.18,.006,.4),.004),.01); return d
def ch_fra(p): q=mz(p); x,z=q[...,0],q[...,2]; f=np.maximum(ch(p)-.011,np.abs(z-(.10+.10*(x+1.2)))-.055); return np.maximum(np.maximum(f,.62-q[...,1]),np.maximum(-1.35-x,x-.0))
def ch_ala(p): q=mz(p); a=caja_incl(q,(1.36,1.28,0),(.30,.028,.80),.026,.20); b=caja_incl(q,(1.36,1.28,.80),(.34,.15,.022),.02,.20); return U(a,b)
def ch_neg(p): q=mz(p); a=cade(q,[(1.10,.78,.30),(1.32,1.24,.30)],.032); b=box(q,(-.02,.36,0),(1.36,.045,.46),.03); c=cade(q,[(-1.58,.50,.34),(-1.66,.42,.0)],.055); c=np.minimum(c,cade(q,[(-1.58,.50,.34),(-1.25,.50,.30)],.04)); return U(a,b,c)
def ch_met(p): q=mz(p); a=cade(q,[(-.42,.72,.36),(-.10,1.26,.29),(.42,1.30,.29),(.86,.82,.36)],.036); b=cade(q,[(-.10,1.26,0),(-.10,1.26,.29)],.036); c=cade(q,[(.42,1.30,0),(.42,1.30,.29)],.036); e=cade(q,[(1.20,.52,.22),(1.62,.62,.22)],.055); s=U(*[cade(q,[(x,.56,.36),(x+.05,.80,.52)],.045) for x in (-.93,.98)]); return U(a,b,c,e,s)
def ch_luz(p): q=mz(p); return U(ell(q,(-1.46,.62,.18),(.05,.07,.08)),*[ell(q,(-.14,1.33,z),(.055,.06,.06)) for z in (.08,.23)])
def ch_roj(p): return ell(mz(p),(1.36,.68,.28),(.04,.05,.09))
# ---------------- 3. Titán: camioneta alta con guardabarros y platón
H=1.02
def ti_base(p):
    q=mz(p); d=box(q,(0,H+.30,0),(1.60,.25,.72),.14); d=su(d,ell(q,(-1.12,H+.36,.72),(.62,.26,.24)),.10); d=su(d,ell(q,(1.12,H+.36,.72),(.62,.26,.24)),.10); d=su(d,box(q,(-1.05,H+.50,0),(.50,.09,.58),.08),.08)
    d=ss(d,box(q,(1.02,H+.72,0),(.56,.36,.54),.06),.03); return d
def ti_cab(p): q=mz(p); d=box(q,(-.06,H+.78,0),(.50,.36,.60),.16); d=corte(d,-(q[...,0]+.72)+ (q[...,1]-(H+.78))*.62,.06); return d
def ti_arc(p): q=mz(p); return U(cilz(q,(-1.18,H-.12,1.0),.62,.40),cilz(q,(1.18,H-.12,1.0),.62,.40))
def ti(p): q=mz(p); d=su(ti_base(p),ti_cab(p),.05); d=ss(d,ti_arc(p),.03); d=ss(d,box(q,(.42,H+.40,.80),(.006,.34,.2),.004),.012); d=ss(d,box(q,(-.42,H+.40,.80),(.006,.30,.2),.004),.012); return d
def ti_vid(p): q=mz(p); x,y,z=q[...,0],q[...,1],q[...,2]; v=np.maximum(ti_cab(p)-.012,np.maximum(H+.68-y,y-(H+1.04))); post=np.maximum(np.abs(x+.02)-.04,.45-z); esq=np.maximum(np.minimum(np.abs(x+.46-(y-H-.8)*.55)-.04,np.abs(x-.40)-.04),.44-z); return np.maximum(v,-np.minimum(post,esq))
def ti_fra(p): q=mz(p); x,y,z=q[...,0],q[...,1],q[...,2]; w=.075+.05*np.sin(x*3.2); f=np.maximum(ti(p)-.012,np.abs(y-(H+.40+.10*np.sin(x*2.1+.6)))-w); return np.maximum(np.maximum(f,.55-z),np.abs(x)-1.55)
def ti_neg(p): q=mz(p); a=box(q,(-1.66,H+.12,0),(.09,.085,.74),.05); b=box(q,(1.66,H+.12,0),(.07,.075,.72),.04); c=box(q,(0,H+.02,0),(1.45,.10,.36),.05); g=box(q,(-1.615,H+.36,0),(.04,.10,.36),.03); r=U(cade(q,[(.48,H+.50,.50),(.48,H+1.22,.46),(.48,H+1.22,0)],.045),cade(q,[(.48,H+1.22,.46),(1.30,H+.56,.56)],.04)); m=box(q,(1.02,H+.44,0),(.54,.02,.52),.01); return U(a,b,c,g,r,m)
def ti_met(p): q=mz(p); a=U(*[cade(q,[(x,.88,0),(x,.88,1.05)],.075) for x in (-1.18,1.18)]); b=U(*[ell(q,(x,.88,0),(.20,.20,.20)) for x in (-1.18,1.18)]); s=U(*[cade(q,[(x+dx,.92,.52),(x+dx*.55,H+.20,.50)],.06) for x in (-1.18,1.18) for dx in (-.26,.26)]); e=cade(q,[(.60,H+.55,.64),(.60,H+1.10,.64)],.06); return U(a,b,s,e)
def ti_luz(p): q=mz(p); return U(ell(q,(-1.60,H+.40,.52),(.05,.085,.12)),*[ell(q,(.42,H+1.31,z),(.06,.075,.075)) for z in (.13,.36)])
def ti_roj(p): return box(mz(p),(1.60,H+.40,.62),(.035,.09,.05),.03)
# ---------------- 4. Rayo: moto de cross
def ra(p):
    q=mz(p); d=ell(q,(-.28,1.02,0),(.42,.24,.19)); d=su(d,rc(q,(-.62,.98,.10),(-.20,.66,.17),.10,.07),.10); d=su(d,ell(q,(.78,1.10,0),(.42,.06,.12)),.08); d=su(d,ell(q,(.62,.98,.10),(.30,.13,.06)),.06)
    g=ell(q,(-1.02,.93,0),(.42,.045,.115)); n=ell(q,(-.80,1.24,0),(.07,.17,.14)); return U(d,su(g,n,.03))
def ra_fra(p): q=mz(p); x,y=q[...,0],q[...,1]; return np.maximum(np.maximum(ra(p)-.010,np.abs(y-(.93+.35*(x+.3)))-.05),np.maximum(-.75-x,x-.15))
def ra_neg(p): q=mz(p); a=ell(q,(.28,1.12,0),(.56,.075,.125)); b=cade(q,[(-.62,1.36,0),(-.60,1.40,.20),(-.52,1.40,.42)],.028); m=cade(q,[(-.53,1.40,.30),(-.52,1.40,.42)],.045); c=cade(q,[(-.62,1.15,0),(.05,.95,0),(.55,1.0,0)],.05); return U(a,b,m,c)
def ra_met(p): q=mz(p); a=cade(q,[(-.98,.44,.13),(-.62,1.34,.11)],.042); b=cade(q,[(.95,.44,.12),(.18,.62,.11)],.045); e=box(q,(-.08,.66,0),(.23,.20,.15),.06); e=np.minimum(e,cilz(q,(.02,.58,.13),.14,.05)); x=cade(p,[(-.2,.62,.18),(.35,.62,.20),(.95,.92,.18)],.055); return U(a,b,e,x)
def ra_luz(p): return ell(p,(-.875,1.25,0),(.03,.07,.09))
def ra_roj(p): return ell(p,(1.17,1.10,0),(.03,.035,.08))
# ---------------- piloto cabezón (el mismo aire de los avatares): casco, visor y traje; origen = asiento
def casco(p): q=mz(p); d=ell(p,(0,.62,0),(.335,.315,.315)); d=su(d,ell(p,(-.16,.47,0),(.22,.13,.22)),.08); return ss(d,visor0(p)-.004,.012)
def visor0(p): return np.maximum(ell(p,(-.02,.64,0),(.335,.27,.312)),np.maximum(p[...,0]+.10,np.abs(p[...,1]-.63)-.105))
def visor(p): return np.maximum(ell(p,(-.012,.62,0),(.335,.305,.310)),np.maximum(p[...,0]+.09,np.abs(p[...,1]-.63)-.11))
def casco_f(p): q=mz(p); return np.maximum(np.maximum(casco(p)-.010,q[...,2]-.055),np.maximum(.72-p[...,1],-.30-p[...,0]))
def traje(p): q=mz(p); d=ell(q,(.02,.12,0),(.20,.24,.21)); d=su(d,rc(q,(0,.24,.17),(-.16,.06,.27),.085,.075),.05); d=su(d,rc(q,(-.16,.06,.27),(-.40,.10,.17),.075,.07),.03); return d
def guante(p): return ell(mz(p),(-.44,.11,.16),(.075,.07,.07))
def traje_m(p): q=mz(p); d=ell(q,(.02,.14,0),(.19,.26,.20)); d=su(d,rc(q,(0,.26,.17),(-.24,.10,.33),.08,.07),.05); d=su(d,rc(q,(-.24,.10,.33),(-.54,.02,.36),.07,.06),.03); d=su(d,rc(q,(.04,-.05,.12),(-.26,-.20,.22),.10,.085),.05); return su(d,rc(q,(-.26,-.20,.22),(.0,-.52,.21),.085,.07),.03)
def guante_m(p): return ell(mz(p),(-.57,.02,.37),(.07,.065,.07))
def bota_m(p): return su(rc(mz(p),(.0,-.46,.21),(.01,-.62,.21),.085,.08),ell(mz(p),(-.07,-.66,.21),(.15,.065,.075)),.04)
class G:
    def __init__(s): s.b=bytearray(); s.v=[]; s.a=[]; s.m=[]; s.n=[]
    def acc(s,x,t,tgt,mm=False,norm=False):
        while len(s.b)%4: s.b.append(0)
        s.v.append({'buffer':0,'byteOffset':len(s.b),'byteLength':x.nbytes,'target':tgt}); s.b+=x.tobytes(); a={'bufferView':len(s.v)-1,'componentType':{'float32':5126,'uint8':5121,'uint16':5123,'uint32':5125,'int8':5120}[x.dtype.name],'count':len(x),'type':t}
        if mm: a['min']=x.min(0).tolist(); a['max']=x.max(0).tolist()
        if norm: a['normalized']=True
        s.a.append(a); return len(s.a)-1
    def add(s,name,M):
        v,n,f,ao=M; n8=np.zeros((len(n),4),np.int8); n8[:,:3]=np.round(n*127); c=np.zeros((len(v),4),np.uint8); c[:,:3]=np.round((.35+.65*ao)*255)[:,None]; c[:,3]=255
        at={'POSITION':s.acc(v.astype(np.float32),'VEC3',34962,True)}; at['NORMAL']=s.acc(n8,'VEC3',34962,norm=True); s.v[-1]['byteStride']=4; at['COLOR_0']=s.acc(c,'VEC4',34962,norm=True)
        s.m.append({'name':name,'primitives':[{'attributes':at,'indices':s.acc(f.astype(np.uint16 if len(v)<65535 else np.uint32).reshape(-1),'SCALAR',34963)}]}); s.n.append({'name':name,'mesh':len(s.m)-1}); print('  ',name,len(f))
    def save(s,p):
        while len(s.b)%4: s.b.append(0)
        j={'asset':{'version':'2.0','generator':'MiVibra RC'},'scene':0,'scenes':[{'nodes':list(range(len(s.n)))}],'nodes':s.n,'meshes':s.m,'accessors':s.a,'bufferViews':s.v,'buffers':[{'byteLength':len(s.b)}]}
        t=json.dumps(j,separators=(',',':')).encode(); t+=b' '*(-len(t)%4); open(p,'wb').write(struct.pack('<III',0x46546C67,2,28+len(t)+len(s.b))+struct.pack('<II',len(t),0x4E4F534A)+t+struct.pack('<II',len(s.b),0x004E4942)+bytes(s.b)); print(p,os.path.getsize(p)//1024,'KB')
B1=((-1.85,.1,-1.0),(1.9,1.2,1.0)); B2=((-1.8,.25,-.95),(1.8,1.5,.95)); B3=((-1.85,.6,-1.2),(1.85,2.5,1.2)); B4=((-1.5,.35,-.5),(1.3,1.55,.5)); BP=((-.7,-.8,-.5),(.45,1.0,.5))
CAR={'llamarada':(B1,[('pintura',ll,9000,.026),('franja',ll_fra,2600,.018),('vidrio',ll_vid,2200,.024),('negro',ll_neg,2200,.02),('metal',ll_met,1600,.02),('luz',ll_luz,400,.018),('roja',ll_roj,300,.018)]),
'chispa':(B2,[('pintura',ch,7000,.026),('franja',ch_fra,1600,.018),('ala',ch_ala,1200,.018),('negro',ch_neg,1800,.02),('metal',ch_met,3200,.017),('luz',ch_luz,500,.016),('roja',ch_roj,200,.016)]),
'titan':(B3,[('pintura',ti,9000,.03),('franja',ti_fra,2200,.02),('vidrio',ti_vid,1800,.026),('negro',ti_neg,3200,.022),('metal',ti_met,2600,.024),('luz',ti_luz,500,.018),('roja',ti_roj,250,.018)]),
'rayo':(B4,[('pintura',ra,5200,.018),('franja',ra_fra,900,.014),('negro',ra_neg,1800,.015),('metal',ra_met,2600,.017),('luz',ra_luz,200,.012),('roja',ra_roj,150,.012)]),
'piloto':(BP,[('casco',casco,3200,.018),('casco_franja',casco_f,700,.014),('visor',visor,900,.016),('traje',traje,1800,.02),('guante',guante,400,.018)]),
'piloto_moto':(BP,[('casco',casco,3200,.018),('casco_franja',casco_f,700,.014),('visor',visor,900,.016),('traje',traje_m,2600,.02),('guante',guante_m,400,.018),('bota',bota_m,900,.018)])}
if __name__=='__main__':
    os.makedirs(OUT,exist_ok=True); sel=os.environ.get('SOLO','').split(',') if os.environ.get('SOLO') else CAR
    for n in sel:
        (lo,hi),pz=CAR[n]; g=G()
        for nm,f,t,h in pz: g.add(nm,malla(f,lo,hi,h,t))
        g.save(os.path.join(OUT,n+'.glb'))
