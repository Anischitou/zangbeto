import { loadImage, loadRunCache, loadScene } from './assets.js';

const E = id => document.getElementById(id);
const canvas = E('view');
const status = E('loadState');
const gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: false });
const U = {}, textures = {};
let sceneProgram, sceneBuffer, scenePos, sceneUV;
let frame = 0, ready = false;
const vs=`attribute vec3 pos; attribute vec2 uv; varying vec2 tex; varying float depth; varying vec3 world; uniform float aspect; uniform float camX; uniform float camLift; void main(){vec3 p=pos-vec3(camX,2.68+camLift,-4.65);float cy=p.y*.97815+p.z*.20791;float cz=-p.y*.20791+p.z*.97815;gl_Position=vec4(p.x*1.62/aspect,cy*1.62,cz*1.002-0.202,cz);tex=uv;depth=cz;world=pos;}`;
const fs=`precision mediump float; varying vec2 tex;varying float depth;varying vec3 world;uniform float groundLight;uniform float barkLight;uniform float foliageLight;uniform float travel;uniform sampler2D image;uniform float opacity;uniform float fog;void main(){vec4 a=texture2D(image,tex);if(a.a<.09)discard;float f=clamp((depth-18.)/78.,0.,.74)*fog;float z=world.z+travel;float dapple=sin(world.x*2.3+z*.72)*sin(z*1.73-world.x*.38)+.65*sin(z*.43+world.x*3.15)+.35*cos(z*3.41+world.x*.88);float lum=mix(1.,.68+.48*smoothstep(-.50,.92,dapple),groundLight);lum*=mix(1.,.70+.32*smoothstep(-.6,.8,dapple)+.08*clamp(world.y/6.,0.,1.),foliageLight);lum*=mix(1.,.74+.38*max(0.,cos(tex.x*4.49+1.0)),barkLight);gl_FragColor=vec4(mix(a.rgb*lum,vec3(.45,.46,.29),f),a.a*opacity);}`;
function sh(type,src){let s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s}
function initSceneProgram(){let pr=gl.createProgram();gl.attachShader(pr,sh(gl.VERTEX_SHADER,vs));gl.attachShader(pr,sh(gl.FRAGMENT_SHADER,fs));gl.linkProgram(pr);if(!gl.getProgramParameter(pr,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(pr));gl.useProgram(pr);sceneProgram=pr;let buf=gl.createBuffer();sceneBuffer=buf;gl.bindBuffer(gl.ARRAY_BUFFER,buf);let p=gl.getAttribLocation(pr,'pos'),u=gl.getAttribLocation(pr,'uv');scenePos=p;sceneUV=u;gl.enableVertexAttribArray(p);gl.enableVertexAttribArray(u);gl.vertexAttribPointer(p,3,gl.FLOAT,false,20,0);gl.vertexAttribPointer(u,2,gl.FLOAT,false,20,12);for(let k of ['aspect','camX','camLift','image','opacity','fog','groundLight','barkLight','foliageLight','travel'])U[k]=gl.getUniformLocation(pr,k);gl.uniform1i(U.image,0);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.clearColor(0,0,0,0);
}

function uploadTexture(image, repeat = false) {
  const isPowerOfTwo = size => (size & (size - 1)) === 0;
  if (repeat && (!isPowerOfTwo(image.naturalWidth) || !isPowerOfTwo(image.naturalHeight))) {
    throw new Error('Dimensions incompatibles avec une texture répétée : ' + image.src);
  }
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, repeat ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
  if (repeat) gl.generateMipmap(gl.TEXTURE_2D);
  return texture;
}

function quad(k,a,b,c,d,opacity=1,fog=1){if(!textures[k])return;gl.bindTexture(gl.TEXTURE_2D,textures[k]);gl.uniform1f(U.opacity,opacity);gl.uniform1f(U.fog,fog);gl.uniform1f(U.groundLight,['laterite','humus'].includes(k)?1:0);gl.uniform1f(U.barkLight,['bark3','logBark','basketWeave','basketLid','rockStone'].includes(k)?1:0);gl.uniform1f(U.foliageLight,k.startsWith('crown')||k.startsWith('plant')||k==='leaf3'?1:0);gl.uniform1f(U.travel,dist);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([...a,0,1,...b,1,1,...c,1,0,...a,0,1,...c,1,0,...d,0,0]),gl.DYNAMIC_DRAW);gl.drawArrays(gl.TRIANGLES,0,6)}
function ground(k,x,z,w,len,y=0){quad(k,[x-w/2,y,z],[x+w/2,y,z],[x+w/2,y,z+len],[x-w/2,y,z+len])}
function sprite(k,x,y,z,w,h,opacity=1,fog=1){quad(k,[x-w/2,y,z],[x+w/2,y,z],[x+w/2,y+h,z],[x-w/2,y+h,z],opacity,fog)}

let materialSource='local';
const sceneBatches={};function pushTri(k,a,b,c){(sceneBatches[k]??=[]).push(...a,...b,...c)}
function face(k,a,b,c,d){pushTri(k,a,b,c);pushTri(k,a,c,d)}
function flush(k,opacity=1,fog=1){let arr=sceneBatches[k];if(!arr?.length)return;gl.bindTexture(gl.TEXTURE_2D,textures[k]);gl.uniform1f(U.opacity,opacity);gl.uniform1f(U.fog,fog);gl.uniform1f(U.groundLight,['laterite','humus'].includes(k)?1:0);gl.uniform1f(U.barkLight,['bark3','logBark','basketWeave','basketLid','rockStone'].includes(k)?1:0);gl.uniform1f(U.foliageLight,k.startsWith('crown')||k.startsWith('plant')||k==='leaf3'?1:0);gl.uniform1f(U.travel,dist);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(arr),gl.DYNAMIC_DRAW);gl.drawArrays(gl.TRIANGLES,0,arr.length/5);sceneBatches[k]=[]}
function center(z){return 1.4*(Math.sin((dist+z)*.038)-Math.sin(dist*.038))*Math.max(0,z)/(Math.max(0,z)+5)}
function halfWidth(z){return 3.22+.24*Math.sin((dist+z)*.17)+.12*Math.sin((dist+z)*.47)}
function ribbon(k,x0,x1,z0,z1,y=0){let w0=halfWidth(z0),w1=halfWidth(z1),a=center(z0),b=center(z1),l0=x0*w0,l1=x1*w0,r0=x0*w1,r1=x1*w1;let sc=k==='laterite'?.48:.29;face(k,[a+l0,y,z0,l0*sc,(dist+z0)*sc],[a+l1,y,z0,l1*sc,(dist+z0)*sc],[b+r1,y,z1,r1*sc,(dist+z1)*sc],[b+r0,y,z1,r0*sc,(dist+z1)*sc])}
// Cylindrical trunks, branches and roots with real world-space depth. Foliage is alpha-cut geometry.
function tube(k,a,b,r0,r1,seed,n=9){let dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2],ll=Math.hypot(dx,dy,dz);if(ll<.01)return;let ux=dz,uz=-dx,ul=Math.hypot(ux,uz);if(ul<.0001){ux=1;uz=0;ul=1}ux/=ul;uz/=ul;let vx=dy*uz/ll,vy=(dz*ux-dx*uz)/ll,vz=-dy*ux/ll;function p(t,j){let q=j/n*Math.PI*2,rr=(t?r1:r0)*(1+.10*Math.sin(q*3+seed)),o=t?b:a;return[o[0]+rr*(ux*Math.cos(q)+vx*Math.sin(q)),o[1]+rr*vy*Math.sin(q),o[2]+rr*(uz*Math.cos(q)+vz*Math.sin(q)),k==='logBark'?j/n:j/n*1.4+seed*.17,k==='logBark'?t:t*ll*.32]}for(let i=0;i<n;i++)face(k,p(0,i),p(0,i+1),p(1,i+1),p(1,i))}
function leaf(x,y,z,a,len,w,tilt){let dx=Math.cos(a),dz=Math.sin(a),wx=-dz*w/2,wz=dx*w/2;let mid=[x+dx*len*.48,y+tilt*.55,z+dz*len*.48],end=[x+dx*len,y+tilt-.12,z+dz*len];let p=[x,y,z,.5,1],l=[mid[0]+wx,mid[1],mid[2]+wz,0,.5],r=[mid[0]-wx,mid[1],mid[2]-wz,1,.5],q=[end[0],end[1],end[2],.5,0];let ridge=[mid[0],mid[1]+.10,mid[2],.5,.5];pushTri('leaf3',p,l,ridge);pushTri('leaf3',p,ridge,r);pushTri('leaf3',l,q,ridge);pushTri('leaf3',ridge,q,r)}
function plant(x,z,n,scale){for(let j=0;j<12;j++){let a=j*Math.PI/6+rand(n)*5,len=scale*(.65+rand(n+j)*.7);leaf(x,.08,z,a,len,len*.68,.45+rand(n+j*4)*.65)}}
function canopy(x,y,z,size,seed){let k='crown'+Math.floor(rand(seed+7)*3);for(let i=0;i<3;i++){let a=i*Math.PI/3+rand(seed)*2,dx=Math.cos(a)*size*.5,dz=Math.sin(a)*size*.5,dy=size*(.28+rand(seed+i)*.09),tilt=(rand(seed+i*3)-.5)*size*.30;face(k,[x-dx,y-dy,z-dz,0,1],[x+dx,y-dy+tilt,z+dz,1,1],[x+dx,y+dy+tilt,z+dz,1,0],[x-dx,y+dy,z-dz,0,0])}}
function tree3(x,z,n,scale=1){let h=(6.3+rand(n+2)*4.8)*scale,r=(.29+rand(n+7)*.40)*scale,lean=(rand(n+9)-.5)*1.2;let pts=[[x,0,z],[x+lean*.13,h*.23,z+.09],[x+lean*.37,h*.50,z+.16],[x+lean,h,z+.28]];for(let i=0;i<3;i++)tube('bark3',pts[i],pts[i+1],r*[1.7,1,.67][i],r*[1,.67,.19][i],n,14);for(let j=0;j<5;j++){let a=j*1.256+rand(n)*3,root=[x+Math.cos(a)*r*3.7,.02,z+Math.sin(a)*r*3.7];tube('bark3',[x,.52,z],root,r*.56,r*.045,n+j,9)}for(let j=0;j<5;j++){let a=j*1.256+rand(n+6),len=1.3+rand(n+j*8)*1.6,ex=x+Math.cos(a)*len,ez=z+Math.sin(a)*len,ey=h*(.69+rand(n+j)*.25);tube('bark3',pts[2],[ex,ey,ez],r*.37,.035,n+j,9);canopy(ex,ey,ez,2.55+rand(n+j*9)*1.8,n*11+j)}canopy(pts[3][0],h,z,4.5,n+44)}
function guard3(x,z,w,h,variant,seed){
 let primary=variant?'fiberPurple':'fiberRed',keys=['fiberGold',primary,'fiberDark'];
 // Textured, closed 3D raffia skirt with a wider irregular hem; thin free fibres move around it.
 lathe('raffia'+variant,x,0,z,[[h*.025,w*.47],[h*.16,w*.43],[h*.38,w*.34],[h*.60,w*.23],[h*.77,w*.13]],40,seed);flush('raffia'+variant);
 for(let tier=0;tier<4;tier++){let count=tier===3?120:88,top=h*(.77-tier*.17),rt=w*(.14+tier*.09),rb=w*(.28+tier*.073);for(let j=0;j<count;j++){let q=j*13+tier*149+variant*711,a=j/count*6.283+seed+rand(q)*.12,twist=(rand(q+7)-.5)*.19,cy=Math.cos(a),sy=Math.sin(a),fall=Math.max(.008,h*(.35-tier*.108)+(rand(q+13)-.5)*h*.17),ww=w*(.0035+rand(q+15)*.006),bend=w*.035*Math.sin(t*7+j*.43+tier),k=rand(q+9)<(.39+tier*.14)?'fiberGold':rand(q+17)<.87?primary:'fiberDark';let topP=[x+cy*rt,top,z+sy*rt],mid=[x+Math.cos(a+twist)*(rt+rb)*.55,(top+fall)*.5,z+Math.sin(a+twist)*(rt+rb)*.55],bottom=[x+Math.cos(a+twist)*(rb+bend),fall,z+Math.sin(a+twist)*(rb+bend)];let wx=-sy*ww,wz=cy*ww;let v=(p,sg,u,v)=>[p[0]+wx*sg,p[1],p[2]+wz*sg,u,v];face(k,v(topP,-.5,0,0),v(topP,.5,1,0),v(mid,.55,1,.55),v(mid,-.55,0,.55));pushTri(k,v(mid,-.55,0,.55),v(mid,.55,1,.55),v(bottom,0,.5,1))}}
 for(let k of keys)flush(k);lathe('cap'+variant,x,0,z,[[h*.75,w*.175],[h*.78,w*.18],[h*.92,w*.132],[h*.94,w*.105]],40,seed*.4);flush('cap'+variant);
 for(let j=0;j<42;j++){let a=j*2.39996,r=w*(.05+rand(j+15)*.12);tube('fiberGold',[x,h*.94,z],[x+Math.cos(a)*r,h*(1.04+rand(j+8)*.13),z+Math.sin(a)*r],w*.009,.001,j,4)}flush('fiberGold')}

function orientedLog(x,z,y,len,r,angle,seed){let dx=Math.cos(angle),dz=Math.sin(angle),a=[x-dx*len/2,y,z-dz*len/2],b=[x+dx*len/2,y+.07,z+dz*len/2];tube('logBark',a,b,r,r*.88,seed,18);for(let [p,rr] of [[a,r],[b,r*.88]]){for(let j=0;j<18;j++){let q=j*Math.PI/9,v=(t)=>[p[0]-dz*rr*Math.cos(t),p[1]+rr*Math.sin(t),p[2]+dx*rr*Math.cos(t),.5+.5*Math.cos(t),.5+.5*Math.sin(t)];pushTri('endGrain',[...p,.5,.5],v(q),v(q+Math.PI/9))}}flush('logBark');flush('endGrain')}
function lathe(k,x,y,z,profile,n=20,rot=0){let v=(i,j)=>{let a=j/n*Math.PI*2+rot,[h,r]=profile[i];return[x+r*Math.cos(a),y+h,z+r*Math.sin(a),j/n,1-(h-profile[0][0])/(profile.at(-1)[0]-profile[0][0]||1)]};for(let i=0;i<profile.length-1;i++)for(let j=0;j<n;j++)face(k,v(i,j),v(i,j+1),v(i+1,j+1),v(i+1,j));}
function basket3(x,z){lathe('basketWeave',x,0,z,[[0,.05],[.04,.33],[.18,.45],[.56,.48],[.79,.38],[.83,.35]],24);lathe('basketLid',x,.79,z,[[0,.35],[.04,.44],[.09,.43],[.18,.18],[.23,.09],[.23,0]],24);flush('basketWeave');flush('basketLid')}
function rock3(x,z,seed){let n=11,levels=[[0,.52],[.16,.78],[.49,.64],[.76,.33],[.85,.02]];let v=(i,j)=>{let a=j/n*6.283,r=levels[i][1]*(.86+.25*rand(seed+i*37+(j%n)*3)),y=levels[i][0]+(i>0&&i<4?(rand(seed+i*8+(j%n))-.5)*.16:0);return[x+Math.cos(a)*r,y,z+Math.sin(a)*r*.69,j/n,i/4]};for(let i=0;i<4;i++)for(let j=0;j<n;j++){let a=v(i,j),b=v(i,j+1),c=v(i+1,j+1),d=v(i+1,j);face('rockStone',a,b,c,d)}flush('rockStone')}
function shell3(x,y,z,rare,spin){let k=rare?'shellGold':'shellIvory',n=24,m=12,c=Math.cos(spin),s=Math.sin(spin);function p(a,b,v,u){return[x+a*c-b*s,y+v,z+a*s+b*c,u,.5+v/.54]};function v(i,j){let th=i/m*Math.PI,az=j/n*2*Math.PI,r=Math.sin(th);return p(.16*r*Math.cos(az),.105*r*Math.sin(az),.245*Math.cos(th),j/n)}for(let i=0;i<m;i++)for(let j=0;j<n;j++)face(k,v(i,j),v(i+1,j),v(i+1,j+1),v(i,j+1));flush(k);for(let i=0;i<16;i++){let a=-.19+i*.38/16,b=a+.38/16,w=.013+.005*Math.sin(i*Math.PI/16),za=.105*Math.sqrt(1-(a/.245)**2)+.002,zb=.105*Math.sqrt(1-(b/.245)**2)+.002;face('slotDark',p(-w,za,a,0),p(w,za,a,1),p(w,zb,b,1),p(-w,zb,b,0))}flush('slotDark')}
function relic3(x,y,z){let w=.46,h=.70,th=.10;face('power',[x-w/2,y,z-th,0,1],[x+w/2,y,z-th,1,1],[x+w/2,y+h,z-th,1,0],[x-w/2,y+h,z-th,0,0]);face('power',[x+w/2,y,z+th,0,1],[x-w/2,y,z+th,1,1],[x-w/2,y+h,z+th,1,0],[x+w/2,y+h,z+th,0,0]);for(let a of [-1,1])face('royalBack',[x+a*w/2,y,z-th,0,1],[x+a*w/2,y,z+th,1,1],[x+a*w/2,y+h,z+th,1,0],[x+a*w/2,y+h,z-th,0,0]);flush('power');flush('royalBack')}
function branch3(x,z,seed){for(let side of [-1,1]){let x0=x+side*3.35;tube('bark3',[x0,0,z],[x0-side*.27,1.17,z+.16],.25,.21,seed+side,13);tube('bark3',[x0-side*.27,1.17,z+.16],[x0-side*.9,1.60,z+.10],.21,.17,seed+side,13)}let p=[[x-2.45,1.60,z+.10],[x-1.1,1.71,z-.05],[x+.6,1.64,z],[x+2.45,1.60,z+.10]];for(let j=0;j<3;j++)tube('logBark',p[j],p[j+1],.19,.18,seed+j,14);for(let k=0;k<3;k++){let xx=x-1.9+k*1.9,yy=1.52,zz=z-.18;face('fiberRed',[xx-.08,yy+.12,zz,0,0],[xx+.08,yy+.12,zz,1,0],[xx+.10,yy-.34,zz+.03,1,1],[xx-.065,yy-.32,zz,0,1])}flush('bark3');flush('logBark');flush('fiberRed')}

function pitAt(z){return objects.find(o=>o.k==='pit'&&Math.abs(o.z-dist-z)<1.16)}
function pit3(o){let z=o.z-dist,a=z-1.15,b=z+1.15,x=center(z),w=halfWidth(z),y=-1.45;face('pitwall',[x-w,0,a,0,0],[x+w,0,a,2,0],[x+w,y,a,2,1],[x-w,y,a,0,1]);face('pitwall',[x-w,0,b,0,0],[x+w,0,b,2,0],[x+w,y,b,2,1],[x-w,y,b,0,1]);face('pitwall',[x-w,0,a,0,0],[x-w,0,b,1,0],[x-w,y,b,1,1],[x-w,y,a,0,1]);face('pitwall',[x+w,0,a,0,0],[x+w,0,b,1,0],[x+w,y,b,1,1],[x+w,y,a,0,1]);flush('pitwall');ground('pit',x,a,2*w,b-a,y+.02)}
function drawForest(){for(let k in sceneBatches)sceneBatches[k]=[];for(let i=52;i>=-4;i--){let z=i*2-(dist%2);ribbon('humus',-5,-1,z,z+2,-.045);ribbon('humus',1,5,z,z+2,-.045);{let cuts=[z,z+2];for(let o of objects)if(o.k==='pit'){let p=o.z-dist;for(let e of [p-1.15,p+1.15])if(e>z&&e<z+2)cuts.push(e)}cuts.sort((a,b)=>a-b);for(let j=0;j<cuts.length-1;j++)if(!pitAt((cuts[j]+cuts[j+1])/2))ribbon('laterite',-1,1,cuts[j],cuts[j+1],0)}}flush('humus');flush('laterite');for(let i=34;i>=-3;i--){let zz=i*3-(dist%3),n=Math.floor(dist/3)+i;for(let j=0;j<8;j++){let q=n*19+j,z=zz+rand(q+41)*2.9,side=rand(q+6)<.5?-1:1,x=center(z)+side*(.4+rand(q+3)*3.15),a=rand(q+15)*6.28,w=.10+rand(q+7)*.12,l=.19+rand(q+5)*.16,dx=Math.cos(a)*l/2,dz=Math.sin(a)*l/2,wx=-Math.sin(a)*w/2,wz=Math.cos(a)*w/2,key=['dryA','dryB','dryC'][Math.floor(rand(q+20)*3)];if(pitAt(z))continue;face(key,[x-dx-wx,.012,z-dz-wz,0,0],[x-dx+wx,.012,z-dz+wz,1,0],[x+dx+wx,.018,z+dz+wz,1,1],[x+dx-wx,.018,z+dz-wz,0,1]);}}flush('dryA');flush('dryB');flush('dryC');let off=dist%5;for(let i=17;i>=-1;i--){let z=i*5-off;if(z<-3)continue;let n=Math.floor(dist/5)+i;for(let sign of [-1,1]){let q=n*9+(sign>0?3:0),zz=z+rand(q+9)*2.3,x=center(zz)+sign*(4.05+rand(q)*2.2);tree3(x,zz,q,.82+rand(q+32)*.42);if(n%2===0){let z2=zz+1.8;tree3(center(z2)+sign*(8.2+rand(q+13)*3),z2,q+71,1.2)}plant(center(zz)+sign*(3.65+rand(q+3)*.45),zz-.8,q,1.1+rand(q+8)*.65);plant(x+sign*.7,zz+1,q+31,1.4);if(n%2===0)plant(center(zz)+sign*(3.9+rand(q+7)*.5),zz+2,q+83,.95);}}flush('bark3');flush('leaf3');flush('crown0');flush('crown1');flush('crown2');for(let i=17;i>=-1;i--){let zz=i*5-off;if(zz<-2)continue;let n=Math.floor(dist/5)+i;for(let sign of [-1,1]){let q=n*9+(sign>0?3:0),z=zz+rand(q+9)*2.3,x=center(z)+sign*(3.80+rand(q+3)*.4),key=['plantA','plantB','plantC'][Math.floor(rand(q+12)*3)];sprite(key,x,.0,z-.4,2.2+rand(q)*.9,1.45+rand(q+2)*.9,1,1);if(n%2===0){sprite(key,center(z)+sign*(5.8+rand(q)*1.2),.45,z+.7,3.0,2.8,1,1);sprite('plantA',center(z)+sign*(3.85+rand(q+11)*.35),0,z+1.65,1.6,1.1,1,1)}}}for(let i=15;i>=0;i--){let z=i*5-off;if(z<.2)continue;let n=Math.floor(dist/5)+i;for(let sign of [-1,1]){let q=n*9+(sign>0?3:0);let mark=(n+(sign>0?3:0))%7;if(mark!==0&&mark!==3)continue;let zz=z+rand(q+9)*2.3,x=center(zz)+sign*(4.05+rand(q)*2.2);if(mark===0)sprite('carving3',x,1.25,zz-.56,.88,1.62,1,1);else sprite('redCloth',x,1.6,zz-.56,1.12,1.55,1,1)}}}

const BODY_DESC=[{"n":42684,"indexCount":148452,"indices":0,"uv":296904,"frames":467640,"normals":5589720,"material":0},{"n":17936,"indexCount":61239,"indices":8150760,"uv":8273240,"frames":8344984,"normals":10497304,"material":0},{"n":26970,"indexCount":97926,"indices":11573464,"uv":11769316,"frames":11877196,"normals":15113596,"material":0},{"n":8015,"indexCount":40512,"indices":16731796,"uv":16812820,"frames":16844880,"normals":17806680,"material":1},{"n":26040,"indexCount":85422,"indices":18287580,"uv":18458424,"frames":18562584,"normals":21687384,"material":0},{"n":1598,"indexCount":4794,"indices":23249784,"uv":23259372,"frames":23265764,"normals":23457524,"material":0}];
// Vertex animation cache made from the V6 22-bone character, CMU 35_17 running capture and corrected garment mesh.
// All vertices are projected in the same 3D world as the road. No character billboard is used.
let bodyParts = [], bodyProgram, bodyUniform = {}, bodyAttrs = {}, bodyTex;

function initBody(raw, image) {
 for(let p of BODY_DESC){let n=p.n*3;for(let [key,Type] of [['frames',Int16Array],['normals',Int8Array]]){let a=new Type(raw,p[key],20*n);for(let k=1;k<20;k++){let st=k*n;for(let i=0;i<n;i++)a[st+i]+=a[st+i-n]}}}
 let vertex=`attribute vec3 a0;attribute vec3 a1;attribute vec3 n0;attribute vec3 n1;attribute vec2 uv;uniform float mixFrame,aspect,camX,camLift,playerX,air,turn,crouch;varying vec2 vUv;varying vec3 N;void main(){vec3 p=mix(a0,a1,mixFrame)/20000.;vec3 n=normalize(mix(n0,n1,mixFrame));float y=p.y;float bend=crouch*smoothstep(.38,.88,y);p.y-=bend*.27;p.z+=bend*.38;float lean=.13*smoothstep(.35,.90,y)*(1.-crouch);p.z+=lean*max(0.,y-.36);float c=cos(turn),s=sin(turn);p.xz=mat2(c,-s,s,c)*p.xz;n.xz=mat2(c,-s,s,c)*n.xz;N=n;vUv=uv;p*=2.15;p+=vec3(playerX,air,0.);p-=vec3(camX,2.68+camLift,-4.65);float cy=p.y*.97815+p.z*.20791;float cz=-p.y*.20791+p.z*.97815;gl_Position=vec4(p.x*1.62/aspect,cy*1.62,cz*1.002-.202,cz);}`;
 let fragment=`precision mediump float;varying vec2 vUv;varying vec3 N;uniform sampler2D image;uniform vec4 baseColor;uniform float textured;void main(){vec3 c=mix(baseColor.rgb,texture2D(image,vUv).rgb,textured);vec3 n=normalize(N);float sun=max(0.,dot(n,normalize(vec3(-.55,.86,-.75))));float bounce=max(0.,dot(n,normalize(vec3(.8,.2,-.35))));vec3 col=c*(.67+.40*sun+.12*bounce)*vec3(1.07,.99,.88);gl_FragColor=vec4(col,1.);}`;
 bodyProgram=gl.createProgram();gl.attachShader(bodyProgram,sh(gl.VERTEX_SHADER,vertex));gl.attachShader(bodyProgram,sh(gl.FRAGMENT_SHADER,fragment));gl.linkProgram(bodyProgram);if(!gl.getProgramParameter(bodyProgram,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(bodyProgram));
 for(let k of ['mixFrame','aspect','camX','camLift','playerX','air','turn','crouch','image','baseColor','textured'])bodyUniform[k]=gl.getUniformLocation(bodyProgram,k);
 for(let k of ['a0','a1','n0','n1','uv'])bodyAttrs[k]=gl.getAttribLocation(bodyProgram,k);
 function b(type,data){let b=gl.createBuffer();gl.bindBuffer(type,b);gl.bufferData(type,data,gl.STATIC_DRAW);return b}
 for(let p of BODY_DESC){let frames=[],normals=[];for(let k=0;k<20;k++){frames.push(b(gl.ARRAY_BUFFER,new Int16Array(raw,p.frames+k*p.n*6,p.n*3)));normals.push(b(gl.ARRAY_BUFFER,new Int8Array(raw,p.normals+k*p.n*3,p.n*3)))}bodyParts.push({frames,normals,uv:b(gl.ARRAY_BUFFER,new Uint16Array(raw,p.uv,p.n*2)),indices:b(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(raw,p.indices,p.indexCount)),count:p.indexCount,material:p.material})}
 gl.bindBuffer(gl.ARRAY_BUFFER, sceneBuffer);
 gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
 bodyTex = uploadTexture(image);
}

async function init() {
  status.textContent = 'Chargement des ressources 3D…';
  if (!gl) throw new Error('WebGL indisponible sur cet appareil');
  const [scene, raw, image] = await Promise.all([loadScene(), loadRunCache(), loadImage('mere.jpg')]);
  if (gl.isContextLost()) return;
  initSceneProgram();
  for (const [name, texture] of scene) {
    if (name === 'menu' || name === 'forest') {
      E(name === 'menu' ? 'menu' : 'back').style.backgroundImage = 'url(' + texture.src + ')';
    } else {
      textures[name] = uploadTexture(texture, ['laterite', 'humus', 'bark3'].includes(name));
    }
  }
  Object.assign(E('back').style, {
    backgroundSize: 'auto 52%', backgroundPosition: 'center top',
    backgroundRepeat: 'no-repeat', backgroundColor: '#43502b', filter: 'brightness(.85) saturate(.95)',
  });
  initBody(raw, image);
  const error = gl.getError();
  if (error !== gl.NO_ERROR) throw new Error('Initialisation WebGL (code ' + error + ')');
  materialSource = 'embedded-seamless';
  ready = true;
  E('play').disabled = E('altplay').disabled = false;
  status.textContent = 'Personnage 3D prêt';
  window.beninDiagnostics = {
    ready, parts: bodyParts.length, triangles: bodyParts.reduce((total, part) => total + part.count / 3, 0),
  };
}

function showFailure(error) {
  ready = false;
  cancelAnimationFrame(frame);
  E('home').click();
  E('play').disabled = E('altplay').disabled = true;
  status.textContent = error.message + ' — recharge la page.';
  window.beninDiagnostics = { ready, error: error.message };
}

canvas.addEventListener('webglcontextlost', () => {
  showFailure(new Error('Le contexte WebGL a été perdu'));
});

function drawBody(air){
 // The root travels one stride every ~2.262 world units, rather than an arbitrary clock speed.
 const strideMap=[0, 0.09, 0.214, 0.311, 0.451, 0.563, 0.675, 0.823, 0.933, 1.038, 1.108, 1.181, 1.305, 1.411, 1.547, 1.666, 1.781, 1.941, 2.067, 2.177, 2.262];let within=dist%strideMap[20],k=0;while(k<19&&within>=strideMap[k+1])k++;const j=(k+1)%20,f=(within-strideMap[k])/(strideMap[k+1]-strideMap[k]);
 gl.useProgram(bodyProgram);let u=bodyUniform,a=bodyAttrs;gl.uniform1f(u.mixFrame,f);gl.uniform1f(u.aspect,canvas.width/canvas.height);gl.uniform1f(u.camX,camTrack);gl.uniform1f(u.camLift,camLift);gl.uniform1f(u.playerX,px);gl.uniform1f(u.air,air);gl.uniform1f(u.turn,Math.max(-.2,Math.min(.2,(lane*L-px)*.18)));gl.uniform1f(u.crouch,slide>0?Math.min(1,slide*5,(1.05-slide)*5):0);gl.uniform1i(u.image,0);gl.bindTexture(gl.TEXTURE_2D,bodyTex);
 function attr(name,buf,size,type,norm){gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.enableVertexAttribArray(a[name]);gl.vertexAttribPointer(a[name],size,type,norm,0,0)}
 for(let p of bodyParts){attr('a0',p.frames[k],3,gl.SHORT,false);attr('a1',p.frames[j],3,gl.SHORT,false);attr('n0',p.normals[k],3,gl.BYTE,true);attr('n1',p.normals[j],3,gl.BYTE,true);attr('uv',p.uv,2,gl.UNSIGNED_SHORT,true);gl.uniform1f(u.textured,p.material===0?1:0);gl.uniform4f(u.baseColor,.39,.18,.09,1);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,p.indices);gl.drawElements(gl.TRIANGLES,p.count,gl.UNSIGNED_SHORT,0)}
 for(let n of Object.values(a))gl.disableVertexAttribArray(n);
 gl.useProgram(sceneProgram);gl.bindBuffer(gl.ARRAY_BUFFER,sceneBuffer);gl.enableVertexAttribArray(scenePos);gl.enableVertexAttribArray(sceneUV);gl.vertexAttribPointer(scenePos,3,gl.FLOAT,false,20,0);gl.vertexAttribPointer(sceneUV,2,gl.FLOAT,false,20,12);
}

const L=1.9;let camTrack=0,camLift=0;let mode='menu',dist=0,score=0,coins=0,best=0,lane=0,px=0,jump=0,slide=0,shield=0,stumble=0,objects=[],next=0,t=0,last=0,nt=0;try{best=+localStorage.getItem('benin_v2_best')||0}catch{};
function resize(){let r=canvas.getBoundingClientRect(),d=Math.min(1.35,devicePixelRatio||1);let w=Math.round(r.width*d),h=Math.round(r.height*d);if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}if(gl){gl.viewport(0,0,w,h);gl.uniform1f(U.aspect,w/h)}}
function rand(n){return ((Math.sin(n*127.1+17)*43758.5453)%1+1)%1}
function row(z,index){let k=['basket','rock','log','branch','pit','zangbeto_01_face'][Math.floor(rand(index*7)*6)],l=Math.floor(rand(index*9+3)*3)-1,wide=k==='branch'||k==='pit';objects.push({z,l:wide?0:l,k,wide});let safe=wide?l:[-1,0,1].filter(q=>q!==l)[Math.floor(rand(index*5+7)*2)];for(let i=0;i<5;i++)objects.push({z:z+4+i*1.6,l:safe,k:rand(index*13+i)<.12?'gold':'coin'});if(index%5===2)objects.push({z:z+13,l:safe,k:'power'})}
let sequence=0;
function begin(){if(!ready)return;mode='run';dist=score=coins=0;lane=px=jump=slide=shield=stumble=nt=camTrack=camLift=0;objects=[];sequence=1;for(let i=0;i<5;i++)objects.push({z:5+i*2,l:0,k:'coin'});objects.push({z:14,l:-1,k:'basket'},{z:19,l:0,k:'log'},{z:24,l:1,k:'power'},{z:32,l:1,k:'zangbeto_01_face'});for(let i=0;i<4;i++)objects.push({z:16+i*1.7,l:1,k:'coin'});for(let i=0;i<5;i++)objects.push({z:27+i*1.6,l:-1,k:'coin'});for(let z=41;z<100;z+=17)row(z,sequence++);next=109;E('menu').classList.add('hidden');E('overlay').classList.add('hidden');E('hud').classList.remove('hidden');E('controls').classList.remove('hidden');E('mission').classList.remove('hidden');E('notice').textContent='Glisse pour esquiver · ↑ saut · ↓ glissade';nt=3;hud();scheduleFrame()}
function hud(){window.beninState={mode,dist,score,coins,lane,px,jump,slide,stumble,shield,materialSource,stride:2.262,camTrack,camLift};E('score').textContent=score.toLocaleString('fr-FR');E('coins').textContent=coins;E('bar').firstElementChild.style.width=Math.min(100,dist/3)+'%'}
function warnHazard() {
  const hazard = objects.find(object => object.wide && !object.warned &&
    object.z > dist && object.z - dist < 8);
  if (!hazard) return;
  hazard.warned = true;
  notify(hazard.k === 'pit' ? 'Ravin devant · glisse vers le haut pour sauter' :
    'Branche basse · glisse vers le bas');
}
function notify(s){E('notice').textContent=s;nt=2.5}
function end(reason='Le Zangbéto t’a rattrapée.'){mode='over';hud();best=Math.max(best,score);try{localStorage.setItem('benin_v2_best',best)}catch{}E('overlay').classList.remove('hidden');E('controls').classList.add('hidden');E('title').textContent='FIN DE COURSE';E('msg').textContent=reason+' Distance : '+Math.floor(dist)+' m.';E('best').textContent=best;E('endcoins').textContent=coins;E('again').textContent='REJOUER'}
function pause(){if(mode==='run'){mode='pause';hud();E('overlay').classList.remove('hidden');E('controls').classList.add('hidden');E('title').textContent='PAUSE';E('msg').textContent='Prête à reprendre la course ?';E('best').textContent=best;E('endcoins').textContent=coins;E('again').textContent='REPRENDRE'}else if(mode==='pause'){mode='run';hud();E('overlay').classList.add('hidden');E('controls').classList.remove('hidden');scheduleFrame()}}
function act(a){if(mode!=='run')return;if(a==='left')lane=Math.max(-1,lane-1);if(a==='right')lane=Math.min(1,lane+1);if(a==='jump'&&jump===0&&slide===0)jump=.95;if(a==='slide'&&slide===0&&jump===0)slide=1.05}
function update(dt){if(mode!=='run')return;t+=dt;let v=Math.min(6.1,3.35+dist*.008),dz=v*dt;dist+=dz;px+=(lane*L-px)*(1-Math.exp(-dt*11));camTrack+=(px*.86-camTrack)*(1-Math.exp(-dt*18));jump=Math.max(0,jump-dt);slide=Math.max(0,slide-dt);camLift+=((jump?Math.sin(Math.PI*jump/.95)*.16:0)-camLift)*(1-Math.exp(-dt*8));stumble=Math.max(0,stumble-dt);shield=Math.max(0,shield-dt);if(nt>0&&(nt-=dt)<=0)E('notice').textContent='';warnHazard();if(next-dist<95){row(next,sequence++);next+=Math.max(14,19-dist*.005)}for(let o of objects){if(o.k==='pit'){if(o.done||dist<o.z-1.03)continue;if(dist>o.z+1.03){o.done=true;continue}let py=jump>0?Math.sin(Math.PI*jump/.95)*1.03:0;if(py<.13){end('Tu es tombée dans le ravin.');return}continue}if(o.done||o.z>dist+.15)continue;o.done=true;if(Math.abs(px-o.l*L)>.85&&!o.wide)continue;if(o.k==='coin'||o.k==='gold'){coins+=o.k==='gold'?5:1;continue}if(o.k==='power'){shield=8;notify('Protection royale · 8 s');continue}let air=jump>0&&Math.sin(Math.PI*jump/.95)>.34;let ok=(o.k==='log'||o.k==='pit')?air:o.k==='branch'?slide>0:false;if(!ok){if(shield>0){shield=0;notify('Protection utilisée')}else if(o.k==='pit'||stumble>0){end();return}else{stumble=5;notify('Attention ! Le Zangbéto se rapproche')}}}objects=objects.filter(o=>['coin','gold','power'].includes(o.k)?!o.done&&o.z>dist-1:o.z>dist-5);score=Math.floor(dist*3)+coins*10;if(dist>=300&&dist-dz<300)notify('Mission accomplie !');hud()}
function render(){resize();gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.uniform1f(U.camX,camTrack);gl.uniform1f(U.camLift,camLift);drawForest();
let sorted=objects.slice().sort((a,b)=>b.z-a.z);for(let o of sorted){let z=o.z-dist;if(z<(o.k==='pit'?-5:['coin','gold','power'].includes(o.k)?-.15:-3.5)||z>99)continue;let xx=center(z)+o.l*L;switch(o.k){case'coin':case'gold':shell3(xx,.83+Math.sin(t*4+z)*.05,z,o.k==='gold',t*2.6+o.z*.15);break;case'power':relic3(xx,.65,z);break;case'log':ground('shadow3d',xx,z-.55,2.1,1.1,.015);orientedLog(xx,z,.27,1.85,.27,.10,o.z);break;case'branch':branch3(center(z),z,o.z);break;case'pit':pit3(o);break;case'rock':ground('shadow3d',xx,z-.55,1.7,1.15,.015);rock3(xx,z,o.z);break;case'basket':ground('shadow3d',xx,z-.43,1.1,.95,.015);basket3(xx,z);break;default:guard3(xx,z,1.55,2.18,1,o.z)}}
let air=jump?Math.sin(Math.PI*jump/.95)*1.03:0; if(dist<20||stumble>0){let retreat=stumble>0?0:Math.max(0,(dist-10)/10);let gx=px-.90-.38*retreat,gz=-1.10-2.6*retreat;guard3(gx,gz,1.10,1.54,0,0)} {ground('shadow3d',px,-.55,1.08+air*.28,1.15+air*.22,.024);drawBody(air)} }
E('play').onclick=E('altplay').onclick=begin;E('pause').onclick=pause;E('again').onclick=()=>mode==='pause'?pause():begin();E('home').onclick=()=>{mode='menu';E('overlay').classList.add('hidden');E('hud').classList.add('hidden');E('mission').classList.add('hidden');E('controls').classList.add('hidden');E('menu').classList.remove('hidden');E('notice').textContent='';hud()};document.querySelectorAll('[data-a]').forEach(b=>b.onpointerdown=e=>{e.preventDefault();act(b.dataset.a)});let start=null;canvas.onpointerdown=e=>{if(!e.isPrimary)return;start=[e.clientX,e.clientY,e.pointerId];try{canvas.setPointerCapture(e.pointerId)}catch{}};canvas.onpointerup=e=>{if(start?.[2]!==e.pointerId)return;let x=e.clientX-start[0],y=e.clientY-start[1];start=null;if(Math.max(Math.abs(x),Math.abs(y))<15)return;act(Math.abs(x)>Math.abs(y)?x>0?'right':'left':y<0?'jump':'slide')};canvas.onlostpointercapture=e=>{if(start?.[2]===e.pointerId)start=null};addEventListener('keydown',e=>{let a={ArrowLeft:'left',ArrowRight:'right',ArrowUp:'jump',ArrowDown:'slide',' ':'jump'}[e.key];if(a){e.preventDefault();act(a)}if(e.key==='Escape')pause()});function scheduleFrame() {
  if (frame) return;
  last = 0;
  frame = requestAnimationFrame(loop);
}

function loop(now) {
  frame = 0;
  if (!ready || mode !== 'run') return;
  let dt = last ? Math.min(.12, Math.max(0, (now - last) / 1000)) : 0;
  last = now;
  while (dt > 0) {
    const step = Math.min(.02, dt);
    update(step);
    dt -= step;
  }
  render();
  if (mode === 'run') frame = requestAnimationFrame(loop);
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden && mode === 'run') pause();
});

init().catch(showFailure);
