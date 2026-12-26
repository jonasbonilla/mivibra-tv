# MiVibra Movimiento — avatar chibi propio. Cada pieza se modela con funciones de distancia (formas redondas que se funden),
# se pasa a malla y se le ponen los pesos del esqueleto de siempre (muneco.glb): así sirve en todos los juegos.
import numpy as np, json, struct, sys, os
from skimage.measure import marching_cubes
import fast_simplification as fs
OUT=os.environ.get('SALIDA') or os.path.join(os.path.dirname(os.path.abspath(__file__)),'piezas'); PRE=os.environ.get('PRE',''); SRC=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','movimiento','cuerpos','muneco.glb')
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
# ------------ esqueleto
raw=open(SRC,'rb').read(); jl=struct.unpack('<I',raw[12:16])[0]; J=json.loads(raw[20:20+jl]); BIN=raw[28+jl:]
NM=[J['nodes'][i]['name'] for i in J['skins'][0]['joints']]; B={n:i for i,n in enumerate(NM)}
Z0=-.048
def pesos(v,modo='todo'):
    x,y,z=v.T; ax=np.abs(x); W=np.zeros((len(v),len(NM)))
    if modo=='cabeza': W[:,B['head']]=1; return W
    # tronco
    ys=[('hips',.50),('spine',.60),('chest',.72),('upperChest',.86),('neck',1.02),('head',1.075)]
    T=np.zeros_like(W); prev=np.ones(len(v))
    for i,(n,y0) in enumerate(ys):
        nxt=sm(ys[i+1][1]-.035,ys[i+1][1]+.035,y) if i+1<len(ys) else np.zeros(len(v)); T[:,B[n]]+=prev*(1-nxt) if i else (1-nxt); prev=nxt if i==0 else prev*nxt
    # brazos
    ya=y+np.maximum(0,ax-.150)*1.6; arm=sm(.105,.215,ax)*sm(.815,.905,ya)*(y<1.06)
    if modo=='tronco': arm=sm(.100,.225,ax)*sm(.805,.905,ya)
    e=sm(.332,.392,ax); h=sm(.515,.56,ax)
    for s,sd in ((1,'left'),(-1,'right')):
        on=arm*(x*s>0); W[:,B[sd+'UpperArm']]+=on*(1-e); W[:,B[sd+'LowerArm']]+=on*e*(1-h); W[:,B[sd+'Hand']]+=on*h
    # piernas
    leg=(1-sm(.445,.575,y))*(1-arm); lado=sm(-.035,.035,x); k=1-sm(.255,.343,y); f=1-sm(.075,.125,y); t=sm(.045,.095,z)*(y<.12)
    for s,sd in ((lado,'left'),(1-lado,'right')):
        on=leg*s; W[:,B[sd+'UpperLeg']]+=on*(1-k); W[:,B[sd+'LowerLeg']]+=on*k*(1-f); W[:,B[sd+'Foot']]+=on*f*(1-t*.8); W[:,B[sd+'Toes']]+=on*f*t*.8
    W+=T*(1-arm-leg)[:,None]; return W/np.maximum(W.sum(1),1e-9)[:,None]
class Glb:
    def __init__(s): s.j=json.loads(json.dumps(J)); s.b=bytearray(); s.v=[]; s.a=[]; s.m=[]; s.nodes=[]; ib=J['accessors'][J['skins'][0]['inverseBindMatrices']]; bv=J['bufferViews'][ib['bufferView']]; o=bv.get('byteOffset',0)+ib.get('byteOffset',0); s.ibm=s.acc(np.frombuffer(BIN,np.float32,16*len(NM),o).reshape(-1,16),'MAT4')
    def acc(s,arr,t,tgt=None,mm=False,norm=False):
        while len(s.b)%4: s.b.append(0)
        o=len(s.b); d=arr.tobytes(); s.b+=d; bv={'buffer':0,'byteOffset':o,'byteLength':len(d)}
        if tgt: bv['target']=tgt
        s.v.append(bv); a={'bufferView':len(s.v)-1,'componentType':{'float32':5126,'uint8':5121,'uint16':5123,'uint32':5125,'int16':5122,'int8':5120}[arr.dtype.name],'count':len(arr),'type':t}
        if mm: a['min']=arr.min(0).tolist(); a['max']=arr.max(0).tolist()
        if norm: a['normalized']=True
        s.a.append(a); return len(s.a)-1
    def add(s,name,M,modo='todo'):
        v,n,f=M[:3]; ao=M[3] if len(M)>3 else np.ones(len(v)); W=pesos(v,modo); idx=np.argsort(-W,1)[:,:4]; w=np.take_along_axis(W,idx,1); w/=w.sum(1,keepdims=True); wi=np.round(w*255).astype(int); wi[:,0]+=255-wi.sum(1)
        n8=np.zeros((len(n),4),np.int8); n8[:,:3]=np.round(n*127); at={'POSITION':s.acc(v.astype(np.float32),'VEC3',34962,True),'NORMAL':None,'JOINTS_0':s.acc(idx.astype(np.uint8),'VEC4',34962),'WEIGHTS_0':s.acc(wi.astype(np.uint8),'VEC4',34962,norm=True)}
        at['NORMAL']=s.acc(n8,'VEC3',34962,norm=True); s.v[-1]['byteStride']=4
        c=np.zeros((len(v),4),np.uint8); c[:,:3]=np.round(ao*255)[:,None]; c[:,3]=255; at['COLOR_0']=s.acc(c,'VEC4',34962,norm=True)
        s.m.append({'name':name,'primitives':[{'attributes':at,'indices':s.acc(f.astype(np.uint16 if len(v)<65535 else np.uint32).reshape(-1),'SCALAR',34963)}]}); s.nodes.append(name); print(name,len(v),'vértices',len(f),'caras',flush=True)
    def save(s,p):
        j=s.j; old=[i for i,x in enumerate(j['nodes']) if 'mesh' in x][0]; root=j['nodes']; base=root[old]; 
        for i,n in enumerate(s.nodes):
            nd={'name':n,'mesh':i,'skin':0}
            if i==0: root[old]=nd; k=old
            else:
                root.append(nd); k=len(root)-1
                for q in root:
                    if old in q.get('children',[]): q['children'].append(k); break
                else: j['scenes'][0]['nodes'].append(k)
        j['meshes']=s.m; j['accessors']=s.a; j['bufferViews']=s.v; j['skins'][0]['inverseBindMatrices']=s.ibm; j.pop('materials',None); j.pop('images',None); j.pop('textures',None); j.pop('animations',None)
        while len(s.b)%4: s.b.append(0)
        j['buffers']=[{'byteLength':len(s.b)}]; t=json.dumps(j,separators=(',',':')).encode(); t+=b' '*(-len(t)%4); open(p,'wb').write(struct.pack('<III',0x46546C67,2,28+len(t)+len(s.b))+struct.pack('<II',len(t),0x4E4F534A)+t+struct.pack('<II',len(s.b),0x004E4942)+bytes(s.b)); print(p,os.path.getsize(p)//1024,'KB')
# ------------ cabeza
def craneo(p):
    q=mir(p); d=ell(q,(0,1.335,-.045),(.268,.250,.258)); d=su(d,ell(q,(0,1.215,.000),(.216,.146,.200)),.09); d=su(d,ell(q,(0,1.098,.086),(.062,.044,.075)),.10); d=su(d,ell(q,(.122,1.182,.094),(.092,.074,.086)),.075); return d
def cabeza(p):
    q=mir(p); d=craneo(p)
    d=ss(d,ell(q,(.102,1.246,.272),(.090,.085,.045)),.055)                      # cuencas suaves
    d=su(d,ell(q,(0,1.176,.216),(.012,.010,.018)),.026)                          # naricita
    o=ell(q,(.262,1.222,-.038),(.026,.056,.042)); o=ss(o,ell(q,(.288,1.226,-.026),(.018,.036,.024)),.012); d=su(d,o,.018)
    return su(d,rc(p,(0,.985,-.045),(0,1.12,-.04),.060,.062),.03)
def mano(q):
    a=np.stack([q[...,0],q[...,1]-.922,q[...,2]-Z0],-1); d=ell(a,(.592,-.002,.002),(.053,.035,.046))
    for z,l,r in ((.031,.047,.0145),(.011,.054,.0152),(-.010,.050,.0148),(-.029,.040,.0135)): 
        f=np.minimum(rc(a,(.625,.0,z),(.625+l*.55,-.004,z*1.08),r*1.04,r),rc(a,(.625+l*.55,-.004,z*1.08),(.625+l,-.017,z*1.08),r,r*.93)); d=su(d,f,.010)
    t=np.minimum(rc(a,(.572,-.006,.034),(.604,-.012,.062),.0175,.016),rc(a,(.604,-.012,.062),(.632,-.016,.069),.016,.0145)); return su(d,t,.014)
def brazo(q): d=su(rc(q,(.12,.922,Z0),(.362,.922,Z0),.050,.043),rc(q,(.362,.922,Z0),(.55,.922,Z0),.043,.036),.02); return su(d,mano(q),.02)
def pierna(q): return su(rc(q,(.092,.50,-.047),(.107,.299,-.052),.070,.058),rc(q,(.107,.299,-.052),(.119,.075,-.075),.058,.045),.025)
def torso(q,e=0):
    d=ell(q,(0,.865,-.046),(.150+e,.125+e,.108+e)); d=su(d,ell(q,(0,.665,-.046),(.133+e,.135+e,.104+e)),.09); return d
def cuerpo(p): q=mir(p); return U(su(su(torso(q),brazo(q),.035),rc(p,(0,.95,-.046),(0,1.03,-.045),.066,.058),.03),pierna(q))
def cara():   # piel fina pegada a la cara donde se dibujan ojos, cejas y boca
    N,M=33,31; X=np.linspace(-.205,.205,N); Y=np.linspace(1.055,1.425,M); g=np.array([(x,y) for y in Y for x in X]); z=np.full(len(g),.34)
    for _ in range(90): z=np.maximum(z-np.maximum(craneo_ojos(np.c_[g,z]),-.02)*.7,-.02)
    v=np.c_[g,z]; e=.003; f=craneo_ojos; n=np.stack([f(v+V(e,0,0))-f(v-V(e,0,0)),f(v+V(0,e,0))-f(v-V(0,e,0)),f(v+V(0,0,e))-f(v-V(0,0,e))],-1); n/=np.maximum(ln(n),1e-9)[:,None]; ok=np.abs(f(v))<.004; v=v+n*.0022
    fa=[]; 
    for j in range(M-1):
        for i in range(N-1): a=j*N+i; fa+=[t for t in ((a,a+1,a+N),(a+1,a+N+1,a+N)) if ok[list(t)].all()]
    us=np.unique(np.array(fa)); m=np.full(len(v),-1); m[us]=np.arange(len(us)); v=v[us]; n=n[us]; fa=m[np.array(fa)]
    return v,n,np.array(fa),np.ones(len(v))
def craneo_ojos(p): return cabeza(p)
# ------------ ropa (con espesor, bordes y arrugas)
def arruga(p): x,y,z=p[...,0],p[...,1],p[...,2]; return .0032*np.sin(y*62+np.abs(x)*34+z*21)*sm(.0,.09,np.abs(x))*sm(.70,.58,y)+.0026*np.sin(np.abs(x)*70-y*46+z*30)*np.exp(-((np.abs(x)-.15)/.07)**2)*sm(.98,.86,y)
def corte(d,g,r=.006): return -su(-d,-g,r)      # intersección suave
def tubo(d,hueco,plano,r=.005): return corte(ss(d,hueco,.004),plano,r)
def camiseta(p):
    q=mir(p); y=q[...,1]; b=torso(q,.020); b=su(b,ell(q,(0,.60,-.046),(.156,.09,.126)),.06); m=rc(q,(.13,.925,Z0),(.285,.915,Z0),.072,.069); d=su(b,m,.035)+arruga(p)
    h=su(torso(q,.004),rc(q,(.1,.922,Z0),(.5,.922,Z0),.053,.050),.03); d=tubo(d,h+np.where(y>.70,.02*sm(.70,.80,y)*0,0),np.maximum(.562-y,q[...,0]-.290)); d=ss(d,rc(p,(0,.965,-.04),(0,1.10,-.03),.070,.082),.008)
    c=tor(p,(0,.999,-.040),.074,.0125,1,1.04,1.0); return su(d,c,.010)
def sin_mangas(p):
    q=mir(p); y=q[...,1]; b=torso(q,.020); b=su(b,ell(q,(0,.60,-.046),(.156,.09,.126)),.06)+arruga(p); d=tubo(b,torso(q,.004),.562-y); d=ss(d,rc(q,(.148,.925,Z0),(.4,.95,Z0),.066,.09),.010); return su(ss(d,rc(p,(0,.94,-.03),(0,1.10,-.02),.088,.10),.008),0*d+9,.001)
def chaqueta(p):
    q=mir(p); x,y,z=p[...,0],q[...,1],p[...,2]; b=torso(q,.034); b=su(b,ell(q,(0,.60,-.046),(.172,.088,.138)),.05); m=su(rc(q,(.13,.925,Z0),(.36,.918,Z0),.078,.070),rc(q,(.36,.918,Z0),(.500,.918,Z0),.070,.060),.03); f=.0042*np.sin(q[...,0]*75+z*30)*sm(.2,.3,q[...,0])*sm(.52,.44,q[...,0]); d=su(b,m,.04)+arruga(p)*1.5+f
    h=su(torso(q,.018),rc(q,(.1,.922,Z0),(.56,.922,Z0),.050,.044),.03); d=tubo(d,h,np.maximum(.548-y,q[...,0]-.508)); d=ss(d,rc(p,(0,.965,-.04),(0,1.10,-.03),.083,.094),.008)
    d=su(d,tor(p,(0,.560,-.046),.145,.017,1,1.0,.80),.008); pu=np.sqrt((np.sqrt((q[...,1]-.918)**2+(q[...,2]-Z0)**2)-.046)**2+np.maximum(np.abs(q[...,0]-.498)-.012,0)**2)-.013; d=su(d,pu,.006)
    k=np.stack([p[...,0],p[...,1],p[...,2]+.030],-1); R=np.sqrt(k[...,0]**2+k[...,2]**2); cu=np.maximum(np.abs(R-(.089+.10*(y-1.0)))-.0085,np.abs(y-1.018)-.036)-.004; cu=np.maximum(cu,-(np.maximum(np.abs(x)-.017,-(z)))); d=su(d,cu,.008)
    return ss(d,box(p,(0,.80,.115),(.0026,.30,.05),.001),.004)       # cierre
def sudadera(p):
    q=mir(p); y=q[...,1]; b=su(torso(q,.036),ell(q,(0,.60,-.046),(.172,.090,.138)),.05); m=su(rc(q,(.13,.925,Z0),(.36,.918,Z0),.080,.074),rc(q,(.36,.918,Z0),(.500,.918,Z0),.074,.064),.03); d=su(b,m,.045)+arruga(p)*1.6; h=su(torso(q,.018),rc(q,(.1,.922,Z0),(.56,.922,Z0),.050,.046),.03); d=tubo(d,h,np.maximum(.548-y,q[...,0]-.508)); d=ss(d,rc(p,(0,.965,-.04),(0,1.10,-.03),.080,.092),.008)
    d=su(d,tor(p,(0,.560,-.046),.145,.018,1,1,.80),.008); pu=np.sqrt((np.sqrt((q[...,1]-.918)**2+(q[...,2]-Z0)**2)-.048)**2+np.maximum(np.abs(q[...,0]-.498)-.012,0)**2)-.014; d=su(d,pu,.006)
    ho=su(ell(p,(0,.985,-.135),(.135,.075,.060)),tor(p,(0,1.005,-.052),.100,.026,1,1.05,1.02),.04); ho=ss(ho,ell(p,(0,1.04,-.105),(.085,.055,.050)),.02); d=su(d,ho,.014); bo=ell(q,(0,.655,.072),(.092,.052,.022)); return su(d,bo,.010)
def corto(p):
    q=mir(p); y=q[...,1]; d=su(ell(q,(0,.575,-.046),(.148,.075,.120)),rc(q,(.088,.52,-.047),(.110,.33,-.052),.088,.094),.03)+.003*np.sin(y*70+q[...,2]*30)*sm(.5,.42,y); h=su(ell(q,(0,.60,-.046),(.128,.10,.102)),rc(q,(.092,.52,-.047),(.110,.25,-.052),.070,.080),.02); d=tubo(d,h,np.maximum(.335-y,y-.618)); return su(d,tor(p,(0,.606,-.046),.127,.014,1,1,.82),.006)
def largo(p):
    q=mir(p); y=q[...,1]; f=.0065*np.sin(y*88+q[...,2]*26+q[...,0]*20)*(np.exp(-((y-.16)/.055)**2)+.6*np.exp(-((y-.31)/.05)**2)); d=su(ell(q,(0,.575,-.046),(.148,.075,.120)),su(rc(q,(.088,.52,-.047),(.110,.299,-.052),.088,.082),rc(q,(.110,.299,-.052),(.119,.150,-.066),.082,.072),.03),.03)+f; h=su(ell(q,(0,.60,-.046),(.128,.10,.102)),su(rc(q,(.092,.52,-.047),(.107,.299,-.052),.070,.056),rc(q,(.107,.299,-.052),(.119,.05,-.075),.056,.046),.02),.02); d=tubo(d,h,np.maximum(.128-y,y-.618)); pu=tor(np.stack([q[...,0]-.119,y,q[...,2]+.071],-1),(0,.140,0),.052,.0165); return su(su(d,pu,.010),tor(p,(0,.606,-.046),.127,.014,1,1,.82),.006)
def falda(p):
    y=p[...,1]; th=np.arctan2(p[...,0],p[...,2]+.046); R=np.sqrt((p[...,0]/1.06)**2+((p[...,2]+.046)/.92)**2); r=.128+.30*sm(.62,.36,y)*.34+.010*np.cos(th*18)*sm(.60,.40,y); d=np.maximum(np.abs(R-r)-.006,np.maximum(.375-y,y-.612)); return su(d,tor(p,(0,.606,-.046),.127,.014,1,1,.82),.008)
def tenis_(p):
    q=mir(p); a=.10; c=np.stack([(q[...,0]-.121)*np.cos(a)-(q[...,2]-.0)*np.sin(a),q[...,1],(q[...,0]-.121)*np.sin(a)+(q[...,2]-.0)*np.cos(a)],-1); z=c[...,2]
    up=su(ell(c,(0,.062,.070),(.071,.058,.104)),ell(c,(0,.066,-.070),(.062,.068,.078)),.05); up=su(up,rc(c,(0,.09,-.072),(0,.135,-.070),.065,.064),.02); up=ss(up,rc(c,(0,.128,-.068),(0,.22,-.066),.052,.056),.006); up=su(up,box(c,(0,.112,.006),(.028,.034,.011),.010)*1.0,.012)
    w=.062+.006*np.cos(z*9); s=np.maximum(np.sqrt((c[...,0]/(.066-.10*np.maximum(z-.09,0)))**2+((z-.004)/.158)**2)-1,0*z)*0; so=box(c,(0,.022,-.004),(.064,.022,.150),.0); R=(np.abs(c[...,0]/(.080+.004*np.sin(z*14)))**2.4+np.abs((z-.004)/.172)**2.4)**(1/2.4); sol=np.maximum((R-1)*.078,np.abs(c[...,1]-.022)-.019)-.004
    lac=9+0*z
    for i in range(4): zz=.050-.021*i; yy=.110+.0085*i; lac=np.minimum(lac,rc(c,(-.030,yy-.006,zz),(0,yy+.006,zz-.003),.0052,.0055)); lac=np.minimum(lac,rc(c,(0,yy+.006,zz-.003),(.030,yy-.006,zz),.0055,.0052))
    return su(U(su(up,sol,.004)),lac,.003)
def medias(p): q=mir(p); d=rc(q,(.111,.225,-.058),(.119,.075,-.075),.0590,.052)+.0014*np.sin(q[...,1]*230); d=np.maximum(d,q[...,1]-.226)-.002; w=np.maximum(np.abs(rc(q,(.111,.225,-.058),(.119,.075,-.075),.0665,.060)),np.abs(q[...,1]-.205)-.022)-.006; return su(d,w,.006)
# ------------ pelo
CL=.0
def linea(p,alto=1.40,pat=.0):   # frontera del pelo: frente alta, baja por detrás de la oreja
    z=p[...,2]; return alto-.235*sm(.13,-.10,z)-.10*sm(-.02,-.22,z)+pat
def gorro(p,g=.020,alto=1.405,pat=0): return corte(craneo(p)-g,linea(p,alto,pat)-p[...,1],.012)
def mechon(d,p,pts,rad,k=.012): return su(d,bez(p,pts,rad),k)
def flequillo(d,p,L,k=.010):
    for a,c,b,r in L: d=mechon(d,p,(a,c,b),r,k)
    return d
def fleco(d,p,L,z0=.13,y0=1.52,k=.011):   # flequillo de mechones en punta: (x en la frente, x de la punta, alto de la punta, grosor)
    for x0,x1,yy,r in L: d=mechon(d,p,((x0*.55,y0,z0),(x0*1.08,1.462,.262-.5*x0*x0),(x1,yy,.236-1.0*x1*x1)),(r*.95,r*1.05,r*.72,.005),k)
    return d
def h_corto(p):
    d=gorro(p,.030,1.41); o=V(0,1.335,-.045)
    d=fleco(d,p,((-.17,-.232,1.265,.046),(-.095,-.150,1.290,.054),(-.01,-.050,1.318,.056),(.075,.062,1.302,.054),(.160,.200,1.270,.048)))
    # corona: mechones grandes que salen del remolino y levantan la punta
    for t,l,sal,r in ((.55,1.15,.050,.070),(1.35,1.50,.062,.078),(2.05,1.85,.066,.082),(2.75,2.02,.060,.084),(3.5,2.02,.060,.084),(4.2,1.85,.066,.082),(4.95,1.50,.062,.078),(5.75,1.15,.050,.070)):
        P=[]
        for k,e in ((.10,.030),(.60,.034),(1.,sal)):
            u=l*k; c=V(np.sin(t)*np.sin(u),np.cos(u),np.cos(t)*np.sin(u)); w=V(0,np.cos(-.32),np.sin(-.32)); c=V(c[0],c[1]*np.cos(.32)-c[2]*np.sin(.32)*-1*0+c[1]*0,c[2]-np.sin(.32)*c[1]); c/=np.linalg.norm(c); P.append(tuple(o+c*V(.268,.250,.258)*1.0+c*e))
        d=mechon(d,p,P,(r*.62,r*.80,.005),.014)
    for s in (-1,1): d=mechon(d,p,((s*.232,1.37,.050),(s*.282,1.28,.062),(s*.262,1.170,.058)),(.040,.034,.005),.012)
    return d
def h_bajo(p):   # lo que asoma debajo de una gorra
    d=gorro(p,.026,1.40); d=fleco(d,p,((-.17,-.225,1.275,.040),(-.085,-.125,1.305,.044),(.0,-.030,1.318,.044),(.085,.080,1.305,.044),(.165,.210,1.275,.040)),.16,1.47)
    for s in (-1,1): d=mechon(d,p,((s*.240,1.36,.035),(s*.285,1.26,.045),(s*.262,1.160,.045)),(.042,.036,.005),.012)
    for x in (-.17,-.06,.06,.17): d=mechon(d,p,((x*.9,1.30,-.255+.6*x*x),(x*1.05,1.20,-.300+.9*x*x),(x*1.15,1.085,-.262+.8*x*x)),(.055,.050,.006),.014)
    return d
def h_copete(p):
    d=corte(craneo(p)-.011,linea(p,1.415)-p[...,1],.006)
    for x,r in ((-.115,.050),(-.055,.062),(.01,.066),(.075,.060),(.125,.046)): d=mechon(d,p,((x,1.455,.185),(x*1.05,1.66-abs(x)*.45,.255),(x*.9,1.585-abs(x)*.3,-.06)),(r*.8,r*1.1,r,.03),.020)
    return d
def h_afro(p):
    d=ss(ell(p,(0,1.425,-.075),(.372,.330,.335)),ell(p,(0,1.235,.20),(.245,.205,.235)),.03); x,y,z=p[...,0],p[...,1],p[...,2]; b=.013*np.sin(x*52+1)*np.sin(y*52)*np.sin(z*52+2)+.006*np.sin(x*97)*np.sin(y*91)*np.sin(z*99); return U(d+b,gorro(p,.02,1.41))
def h_rizado(p):
    d=gorro(p,.022,1.415); R=np.random.RandomState(2); o=V(0,1.34,-.05)
    for i in range(62):
        y=1-i/62*1.18; q=np.sqrt(max(0,1-y*y)); t=i*2.39996; c=V(np.cos(t)*q,y,np.sin(t)*q); 
        if c[2]>.55 and c[1]<.42: continue
        a=o+c*V(.268,.258,.262); d=su(d,sph(p,a,.058+.014*R.rand()),.010)
    return d
def h_bob(p):
    d=gorro(p,.030,1.41); q=mir(p); m=ell(q,(.165,1.235,-.055),(.135,.205,.185)); m=su(m,ell(p,(0,1.22,-.15),(.235,.205,.155)),.05); m=np.maximum(m,1.082-p[...,1]+.02*np.sin(p[...,0]*40)); m=ss(m,ell(p,(0,1.215,.155),(.232,.26,.185)),.02); d=su(d,m,.03)
    for x0,x1,r in ((-.17,-.200,.040),(-.105,-.128,.046),(-.035,-.045,.048),(.035,.040,.048),(.105,.122,.046),(.17,.200,.040)): d=mechon(d,p,((x0*.6,1.52,.12),(x0,1.45,.262),(x1,1.318,.232)),(r,r,r*.95,.020),.010)
    for s in (-1,1): d=mechon(d,p,((s*.225,1.40,.07),(s*.290,1.26,.085),(s*.235,1.10,.085)),(.045,.050,.012),.02)
    return d
def h_largo(p):
    d=h_bob(p); 
    for x,z,l,r in ((-.18,-.16,.80,.075),(-.09,-.225,.76,.085),(.0,-.24,.74,.088),(.09,-.225,.76,.085),(.18,-.16,.80,.075)): d=mechon(d,p,((x,1.30,z),(x*1.25,1.02,z-.045),(x*1.15,l,z+.03)),(r,r*1.05,r*.8,.012),.02)
    return d
def h_cola(p):
    d=gorro(p,.024,1.415)
    for x0,x1,yy,r in ((-.16,-.232,1.26,.038),(-.08,-.158,1.322,.044),(.02,-.045,1.345,.046),(.11,.110,1.33,.044),(.17,.235,1.25,.038)): d=mechon(d,p,((x0*.4,1.54,.10),(x0,1.47,.250),(x1,yy,.215)),(r,r,r*.75,.007),.011)
    d=su(d,tor(p,(0,1.53,-.255),.030,.022,2),.012)
    for x,b,r in ((0,(0,1.14,-.40),.078),(-.05,(-.12,1.20,-.38),.055),(.05,(.12,1.20,-.38),.055)): d=mechon(d,p,((0,1.535,-.26),(x*1.6,1.53,-.47),b),(.045,r*1.15,r,.010),.02)
    return d
def h_monos(p):
    d=gorro(p,.024,1.415); q=mir(p)
    for x0,x1,yy,r in ((-.15,-.215,1.29,.040),(-.075,-.115,1.325,.046),(0,0,1.335,.046),(.075,.115,1.325,.046),(.15,.215,1.29,.040)): d=mechon(d,p,((x0*.5,1.53,.11),(x0,1.46,.255),(x1,yy,.228)),(r,r,r*.8,.010),.011)
    b=sph(q,(.190,1.575,-.075),.098); u=q-V(.190,1.575,-.075); b=b+.006*np.sin(np.arctan2(u[...,1],u[...,0])*5+ln(u)*60); return su(d,b,.018)
def h_cresta(p):
    d=corte(craneo(p)-.009,linea(p,1.415)-p[...,1],.006)
    for i in range(9): t=-.42+i*.30; c=V(0,np.cos(t),np.sin(-t)); o=V(0,1.335,-.045); a=o+c*.225; b=o+c*(.415-.012*abs(i-3))+V(0,.0,-.035); d=mechon(d,p,(a,(a+b)/2+V(0,.02,.012),b),(.058,.050,.007),.018)
    return d
def h_trenzas(p):
    d=h_bob.__wrapped__(p) if hasattr(h_bob,'__wrapped__') else gorro(p,.024,1.415); q=mir(p)
    for x0,x1,yy,r in ((-.15,-.215,1.29,.040),(-.075,-.115,1.325,.046),(0,0,1.335,.046),(.075,.115,1.325,.046),(.15,.215,1.29,.040)): d=mechon(d,p,((x0*.5,1.53,.11),(x0,1.46,.255),(x1,yy,.228)),(r,r,r*.8,.010),.011)
    for i in range(7): t=i/6; c=(.255+.045*np.sin(t*2),1.225-.40*t,-.075+.05*t); d=su(d,ell(q,c,(.050-.012*t,.044,.046-.010*t)),.006)
    return su(d,ell(q,(.292,.79,-.022),(.026,.040,.024)),.008)
PELO=[('corto',h_corto),('bajo',h_bajo),('copete',h_copete),('afro',h_afro),('rizado',h_rizado),('bob',h_bob),('largo',h_largo),('cola',h_cola),('monos',h_monos),('cresta',h_cresta),('trenzas',h_trenzas)]
# ------------ accesorios de cabeza y manos
def gorra(p):
    d=np.maximum(craneo(p)-.040,1.395-.10*sm(.05,-.2,p[...,2])-p[...,1]); d=ss(d,craneo(p)-.028,.004); v=np.stack([p[...,0],p[...,1]-1.408+.55*np.maximum(p[...,2]-.20,0)**1.5+.55*p[...,0]**2,p[...,2]],-1); R=np.sqrt((v[...,0]/.225)**2+((v[...,2]-.165)/.235)**2); vi=np.maximum(np.maximum((R-1)*.2,np.abs(v[...,1])-.0115),.12-v[...,2])-.004; return U(su(d,vi,.008),sph(p,(0,1.628,-.045),.016))
def gorro_lana(p): y=p[...,1]; d=np.maximum(craneo(p)-.044-.0035*np.sin(np.arctan2(p[...,0],p[...,2]+.045)*44),1.385-.10*sm(.05,-.2,p[...,2])-y); d=ss(d,craneo(p)-.028,.004); do=np.abs(craneo(p)-.046)-.016; do=np.maximum(do,np.abs(y-(1.410-.10*sm(.05,-.2,p[...,2])))-.034)-.004; po=sph(p,(0,1.655,-.055),.066)+.006*np.sin(p[...,0]*120)*np.sin(p[...,1]*120)*np.sin(p[...,2]*120); return U(su(d,do,.006),po)
def banda(p): return np.maximum(np.abs(craneo(p)-.034)-.010,np.abs(p[...,1]-(1.420-.06*sm(.1,-.25,p[...,2])))-.028)-.004
def audifonos(p): q=mir(p); a=np.sqrt((np.sqrt(p[...,0]**2+(p[...,1]-1.325)**2)-.318)**2+np.maximum(np.abs(p[...,2]+.045)-.018,0)**2)-.013; a=np.maximum(a,1.30-p[...,1]); c=su(rc(q,(.262,1.235,-.045),(.312,1.235,-.045),.066,.058),tor(q,(.262,1.235,-.045),.052,.018,0),.006); return su(a,c,.008)
def gafas(p): q=mir(p); w=np.stack([(q[...,0]-.110),(q[...,1]-1.252),q[...,2]-(.262-.9*q[...,0]**2)],-1); R=np.sqrt((w[...,0]/1.10)**2+w[...,1]**2); a=np.sqrt((R-.070)**2+w[...,2]**2)-.0072; b=rc(q,(0,1.262,.266),(.036,1.262,.263),.006,.006); t=rc(q,(.190,1.262,.225),(.275,1.250,-.04),.0065,.006); return U(a,b,t)
def lentes(p): q=mir(p); w=np.stack([(q[...,0]-.110),(q[...,1]-1.252),q[...,2]-(.262-.9*q[...,0]**2)],-1); return np.maximum(np.sqrt((w[...,0]/1.10)**2+w[...,1]**2)-.069,np.abs(w[...,2])-.003)
def visor(p): d=np.maximum(np.abs(craneo(p)-.030)-.007,np.maximum(np.abs(p[...,1]-1.262)-.052+.35*np.abs(p[...,0])**2,.02-p[...,2]))-.004; return d
def corona(p): y=p[...,1]; th=np.arctan2(p[...,0],p[...,2]+.045); R=np.sqrt(p[...,0]**2+(p[...,2]+.045)**2); al=1.665+.055*np.abs(np.cos(th*3.5))**1.5*1.0; return U(np.maximum(np.abs(R-(.165+.12*(y-1.56)))-.008,np.maximum(1.555-y,y-al))-.003,*[sph(p,(np.sin(k*np.pi/3.5)*.187,1.735,np.cos(k*np.pi/3.5)*.187-.045),.014) for k in range(7)])
def guantes(p): q=mir(p); a=np.stack([q[...,0],q[...,1]-.922,q[...,2]-Z0],-1); d=su(ell(a,(.632,.006,.006),(.088,.075,.076)),ell(a,(.665,-.028,.012),(.060,.052,.068)),.03); d=ss(d,rc(a,(.62,-.07,.085),(.72,-.05,.085),.004,.004),.02); d=su(d,rc(a,(.598,-.012,.066),(.664,-.026,.088),.034,.030),.010); pu=np.maximum(np.sqrt(a[...,1]**2+a[...,2]**2)-(.052+.05*np.abs(a[...,0]-.53)),np.abs(a[...,0]-.525)-.036)-.006; return su(d,pu,.008)
def munequeras(p): q=mir(p); return np.maximum(np.sqrt((q[...,1]-.922)**2+(q[...,2]-Z0)**2)-.043,np.abs(q[...,0]-.500)-.020)-.005
H=float(os.environ.get('PASO',.006)); K=float(os.environ.get('CARAS',1))
B1=((-.36,.0,-.36),(.36,1.12,.24)); HD=((-.36,.96,-.40),(.36,1.70,.36)); HG=((-.44,.66,-.58),(.44,1.82,.40)); BR=((-.76,.50,-.30),(.76,1.12,.20))
def g(f,b,n,h=None): return malla(f,*b,h or H,int(n*K))
if __name__=='__main__':
    sel=sys.argv[1:]
    if not sel or 'cuerpo' in sel:
        G=Glb(); G.add('piel',g(lambda p:U(cuerpo(p)),((-.74,.03,-.26),(.74,1.08,.16)),9000)); G.add('cabeza',g(cabeza,HD,7000,H*.8),'cabeza'); G.add('cara',cara(),'cabeza')
        G.save(OUT+'/'+PRE+'base.glb')
    if not sel or 'ropa' in sel:
        G=Glb()
        for n,f,b,c in (('camiseta',camiseta,((-.34,.52,-.26),(.34,1.06,.16)),6500),('sin_mangas',sin_mangas,((-.24,.52,-.26),(.24,1.06,.16)),4500),('chaqueta',chaqueta,((-.56,.50,-.28),(.56,1.10,.18)),10500),('sudadera',sudadera,((-.56,.50,-.30),(.56,1.12,.18)),10500)): G.add(n,g(f,b,c,H*.75),'tronco')
        for n,f,b,c in (('corto',corto,((-.26,.30,-.24),(.26,.66,.14)),4500),('largo',largo,((-.24,.10,-.24),(.24,.66,.14)),7000),('falda',falda,((-.28,.35,-.30),(.28,.65,.20)),6000),('medias',medias,((-.22,.03,-.17),(.22,.25,.04)),2400),('tenis',tenis_,((-.25,-.01,-.21),(.25,.18,.22)),9000)): G.add(n,g(f,b,c,H*.65))
        G.save(OUT+'/'+PRE+'ropa.glb')
    if not sel or 'pelo' in sel:
        G=Glb()
        for n,f in PELO: G.add(n,g(f,HG,9000 if n!='rizado' else 11000,H*1.05),'cabeza')
        G.save(OUT+'/'+PRE+'pelo.glb')
    if not sel or 'acc' in sel:
        G=Glb()
        for n,f,c in (('gorra',gorra,5000),('gorro',gorro_lana,6500),('banda',banda,3000),('audifonos',audifonos,4500),('gafas',gafas,4000),('lentes',lentes,700),('visor',visor,2500),('corona',corona,4500)): G.add(n,g(f,HG if n!='gorra' else (HG[0],(HG[1][0],HG[1][1],.44)),c,H*.62),'cabeza')
        G.add('guantes',g(guantes,((-.76,.80,-.20),(.76,1.06,.10)),6500,H*.8)); G.add('munequeras',g(munequeras,((-.56,.85,-.14),(.56,1.0,.04)),1600,H*.7)); G.save(OUT+'/'+PRE+'acc.glb')
