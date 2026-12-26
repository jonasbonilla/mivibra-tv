window.PNG={};const YOE={piel:'#ecb18a',peloColor:'#5a3322',boca:0,color:'#ff6a3d',c2:'#ffffff',dibujo:1,numero:'10',c3:'#2a3142'};
const luz2=(S)=>{S.add(new THREE.HemisphereLight('#ffffff','#d8b8a8',1.7));const k=new THREE.DirectionalLight('#fff4e6',2.2);k.position.set(2.2,4,3.4);k.castShadow=true;k.shadow.mapSize.set(2048,2048);Object.assign(k.shadow.camera,{left:-2,right:2,top:2.5,bottom:-1,near:.1,far:14});k.shadow.radius=5;k.shadow.bias=-.0006;k.shadow.normalBias=.012;S.add(k);const l=new THREE.DirectionalLight('#b9a4ff',.6);l.position.set(-3,2,-3);S.add(l);};
const hoja=(W0,H0,filas,camf)=>async()=>{const n=Math.max(...filas.map(f=>f.length)),cv=document.createElement('canvas');cv.width=W0*n;cv.height=H0*filas.length;const g=cv.getContext('2d');for(let j=0;j<filas.length;j++)for(let i=0;i<filas[j].length;i++){const it=filas[j][i];const S=new THREE.Scene();luz2(S);const a=await put(S,it.r,0,0,it.ry??.32,'Idle',.3);if(it.arms)it.arms(a);shot(S,camf(it),W0,H0,'#2b2f3a');g.drawImage(_r.domElement,i*W0,j*H0);}
 _r.setPixelRatio(1);_r.setSize(cv.width,cv.height);const S=new THREE.Scene(),t=new THREE.CanvasTexture(cv);t.colorSpace=THREE.SRGBColorSpace;const q=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.MeshBasicMaterial({map:t,toneMapped:false}));S.add(q);const c=new THREE.OrthographicCamera(-1,1,1,-1,0,2);c.position.z=1;_r.render(S,c);return cv.width+'x'+cv.height;};
const cab=()=>{const c=new THREE.PerspectiveCamera(20,1,.1,50);c.position.set(0,1.45,2.75);c.lookAt(0,1.42,0);return c;};
const cara=()=>{const c=new THREE.PerspectiveCamera(20,1,.1,50);c.position.set(0,1.32,1.75);c.lookAt(0,1.32,0);return c;};
const PEL=['corto','copete','afro','rizado','bob','largo','cola','monos','cresta','trenzas'];
Object.keys(window.JOBS).forEach(k=>delete JOBS[k]);

const cx=(y,d,t)=>()=>{const c=new THREE.PerspectiveCamera(20,1,.1,50);c.position.set(0,y+.03,d);c.lookAt(0,y,0);return c;};
const CAB=cx(1.40,3.0),CARA=cx(1.27,1.95);const brz=(a)=>{arm(a,'right',[-.2,1.0,.42]);arm(a,'left',[.24,.98,.42]);};
const N=184;
Object.assign(JOBS,{
 h_pelo:hoja(N,N,[CH.OPC.pelo.slice(0,6).map(p=>({r:{...YOE,pelo:p[0]}})),CH.OPC.pelo.slice(6).map(p=>({r:{...YOE,pelo:p[0]}}))],CAB),
 h_cara:hoja(N,N,[[0,1,2,3,4,5].map(o=>({r:{...YOE,ojos:o},ry:0})),[0,1,2,3,4,5].map(o=>({r:{...YOE,boca:o},ry:0})),[0,1,2,3].map(o=>({r:{...YOE,pelo:'copete',cejas:o},ry:0})),[0,1,2,3].map(o=>({r:{...YOE,pelo:'copete',barba:o},ry:0})).concat([0,1].map(o=>({r:{...YOE,pelo:'copete',pecas:o},ry:0})))],CARA),
 h_ropa:hoja(N,N,[['camiseta','sin_mangas','chaqueta','sudadera'].map(x=>({r:{...YOE,arriba:x,dibujo:0,c2:'#ffffff'},c:cx(.80,2.0)})),['corto','largo','falda'].map(x=>({r:{...YOE,abajo:x},c:cx(.40,1.9)})),[0,1,2,3,4,5].map(x=>({r:{...YOE,dibujo:x},ry:.1,c:cx(.80,1.5)}))],(it)=>it.c()),
 h_acc:hoja(N,N,[['','gorra','gorro','banda','audifonos','corona'].map(x=>({r:{...YOE,cabeza:x,cabezaColor:'#2f62e0'}})),['','sol','lectura','visor'].map(x=>({r:{...YOE,gafas:x}})),['','guantes','munequeras'].map(x=>({r:{...YOE,manos:x,manosColor:'#2f62e0'},arms:brz,c:cx(1.0,2.6)}))],(it)=>it.c?it.c():CAB()),
 h_lugar:hoja(240,N,[[{r:{...YOE,lp:'MiVibra',color:'#2f62e0'},ry:0,c:cx(.80,1.6)},{r:{...YOE,le:'MiVibra',color:'#2f62e0'},ry:Math.PI,c:cx(.82,1.6)},{r:{...YOE,lm:'MiVibra',color:'#2f62e0'},ry:1.25,c:cx(.86,1.1)},{r:{...YOE,cabeza:'gorra',lg:'MiVibra'},ry:.1,c:cx(1.62,1.9)}]],(it)=>it.c())
});
