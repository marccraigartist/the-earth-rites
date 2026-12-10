const privateEngine={};
(function(base){
"use strict";
const PI=Math.PI,clamp=(x,a,b)=>Math.min(b,Math.max(a,x)), dot=(u,v)=>u.reduce((s,x,i)=>s+x*v[i],0),add=(u,v)=>u.map((x,i)=>x+v[i]), sub=(u,v)=>u.map((x,i)=>x-v[i]), mul=(u,k)=>u.map(x=>x*k), norm=u=>{let r=Math.hypot(...u);return r>1e-10?mul(u,1/r):[0,0,0]}, cross=(u,v)=>[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
function globe(level){
 const t=(1+Math.sqrt(5))/2;
 let v=[[-1,t,0],[1,t,0],[-1,-t,0],[1,-t,0],[0,-1,t],[0,1,t],[0,-1,-t],[0,1,-t],[t,0,-1],[t,0,1],[-t,0,-1],[-t,0,1]].map(norm);
 let f=[[0,11,5],[0,5,1],[0,1,7],[0,7,10],[0,10,11],[1,5,9],[5,11,4],[11,10,2],[10,7,6],[7,1,8],[3,9,4],[3,4,2],[3,2,6],[3,6,8],[3,8,9],[4,9,5],[2,4,11],[6,2,10],[8,6,7],[9,8,1]];
 for(let l=0;l<level;l++){const m=new Map();function mid(a,b){const k=Math.min(a,b)+":"+Math.max(a,b);if(!m.has(k)){m.set(k,v.length);v.push(norm(add(v[a],v[b])))}return m.get(k)}
 f=f.flatMap(([a,b,c])=>{const x=mid(a,b),y=mid(b,c),z=mid(c,a);return [[a,x,z],[b,y,x],[c,z,y],[x,y,z]]})}
 return {v,f};
}
const axis=(lat,lon)=>[Math.cos(lat*PI/180)*Math.sin(lon*PI/180),Math.sin(lat*PI/180),Math.cos(lat*PI/180)*Math.cos(lon*PI/180)];
const band=[5,10,20,35,55,80,120,180,260,380,520], notes=["C5","B4","B♭4","A4","A♭4","G4","G♭4","F4","E4","E♭4","D4","D♭4"];
function pitch(d){return band.reduce((a,x)=>a+(d>=x?1:0),0)}
function clean(g,start,end,minimum=3){
 let m=new Map();for(const x of g.features??[]){const p=x.properties??{},[lon,lat,depth]=x.geometry?.coordinates??[];
 if(typeof x.id!=="string"||p.type!=="earthquake"||![lon,lat,depth,p.mag,p.time].every(Number.isFinite)||p.mag<minimum||p.time<start||p.time>=end)continue;
 const j={id:x.id,time:p.time,mag:p.mag,lon,lat,depth,place:p.place??"Unlabelled location",updated:p.updated??p.time};
 if(!m.has(j.id)||m.get(j.id).updated<=j.updated)m.set(j.id,j);
 }return [...m.values()].sort((a,b)=>a.time-b.time||a.id.localeCompare(b.id));
}
function odds(phi,coherent=true){return coherent?(.5+.5*Math.cos(phi)):.5;}
function gate(x,y,z){return (x||y||!z)&&(!x||y||z)}
function hash(id,i){let x=2166136261^i;for(let j=0;j<id.length;j++)x=Math.imul(x^id.charCodeAt(j),16777619);x=Math.imul(x^(x>>>16),0x7feb352d);return ((x^(x>>>15))>>>0)/4294967296;}
function field(mesh, shape, q,coherent=true){
 const a=axis(q.lat,q.lon), gain=.24+1.16*(1-Math.exp(-.37*Math.max(0,q.mag-2))), reach=clamp(.36+.29*(q.mag-2),.30,1.75),width=.074+clamp(q.depth,0,700)*.00019;
 const r0=norm(cross(a,Math.abs(a[1])>.91?[1,0,0]:[0,1,0]));
 const r1=cross(a,r0),draw=hash(q.id,0);
 return mesh.v.map((u,i)=>{
  const dist=Math.acos(clamp(dot(u,a),-1,1));
  const az=Math.atan2(dot(u,r1),dot(u,r0)),focus=dist/reach;
  const scale=gain*Math.exp(-2.6*focus*focus);
  const prior=dot(shape[i],u)-1, scar=Math.abs(prior)>.0018, incoming=scale>.045;
  const polar=PI*(.08+q.depth/163+prior*21+Math.sin(az)*.26);
  const p=odds(polar,coherent), reinforce=draw<p;
  const soft=clamp(Math.abs(draw-p)*5,0,1);
  const memory=!scar?1:gate(scar,incoming,reinforce)?1+(reinforce?.34:-.39)*soft:0;
  const swirl=dist*(14+3*Math.sin(az))+1.7*Math.sin(2*az+dist*4)*Math.min(1,dist*5);
  const crest=.53*Math.cos(swirl)+.47*Math.cos(dist*10.5);
  const delta=.021*scale*crest*memory;
  const relief=clamp(prior+delta*(1-Math.abs(prior)/.086),-.085,.085);
  return {dist,az,scale,width,interacted:scar&&incoming,target:mul(u,1+relief)};
 });
}
function originalField(mesh, shape, q,coherent=true){
 const a=axis(q.lat,q.lon), gain=clamp(.35*Math.pow(2.3,q.mag-3),.3,4),reach=clamp(.42+.43*(q.mag-3),.37,2.12),width=.078+clamp(q.depth,0,700)*.00028;
 return mesh.v.map((u,i)=>{
  const dist=Math.acos(clamp(dot(u,a),-1,1));
  const along=norm(sub(mul(u,dot(u,a)),a)),across=norm(cross(a,u));
  const scale=gain*Math.exp(-2.75*Math.pow(dist/reach,2));
  const twist=Math.sin(dist*12+u[1]*15+u[0]*9),prior=dot(sub(shape[i],u),u);
  const scar=Math.abs(prior)>.003, wet=scale>.035;
  const polar=PI*(.08+q.depth/163+prior*13+dot(across,[0,1,0])*.16);
  const reinforce=hash(q.id,i)<odds(polar,coherent);
  const memory=scar&&gate(scar,wet,reinforce)?clamp((1+prior*7)*(reinforce?1.54:.48),.30,2.1):scar?0:1;
  const step=add(add(mul(along,.036*scale*memory*Math.sin(dist*9)),mul(across,.086*scale*memory*twist)),mul(u,.095*scale*(twist*.66+.34)*memory));
  const target=add(shape[i],step);
  const r=clamp(Math.hypot(...target),.72,1.29);
  return {dist,along,across,scale,width,interacted:scar&&wet,target:mul(norm(target),r)};
 });
}
// One tuned string per depth band; the same string can be plucked in two places.
function voices(q){
 const midi=72-pitch(q.depth), strength=clamp((q.mag-2)/4,0,1), gain=.06+.29*strength;
 const pan=.52*Math.sin(q.lon*PI/180), gap=.18+clamp(q.depth,0,700)*.00042;
 return [
  {midi,pluck:"near",delay:0,gain,pan:clamp(pan-.16,-.8,.8)},
  {midi,pluck:"centre",delay:gap,gain:gain*.55,pan:clamp(pan+.19,-.8,.8)},
  ...(q.mag>=4.5?[{midi:midi-12,pluck:"centre",delay:gap+.046,gain:gain*.62,pan:pan*.5}]:[])
 ];
}
// Concert harp, K. Smith / VCSL, FreePats 2020-07-02, CC0.
const harpSamples=[
 [48,"C3_mf3",1,"C3_f2",0],
 [52,"E3_mf1",2,"E3_f1",-3],
 [55,"G3_mf1",1,"G3_f1",-3],
 [59,"B3_mf1",8,"B3_f1",1],
 [62,"D4_mf1",7,"D4_mf1",7],
 [65,"F4_mf1",1,"F4_f1",0],
 [72,"C5_f1",3,"C5_f1",3]
];
function harpSample(midi,firm){
 const [root,soft,softTune,hard,hardTune]=harpSamples.reduce((best,row)=>
  Math.abs(row[0]-midi)<Math.abs(best[0]-midi)?row:best);
 return {file:firm?hard:soft, rate:2**((midi-root+(firm?hardTune:softTune)/100)/12)};
}
const TRACKS=[49,0,-49], STEPS=96;
function rayTable(f,v){
 return f.map(([a,b,c])=>{
  const o=v[a],u=sub(v[b],o),w=sub(v[c],o);
  return [o,u,w,...cross(u,w)];
 });
}
function hit(table,d){
 let near=0;
 for(const [o,u,w,nx,ny,nz] of table){
  const hx=d[1]*w[2]-d[2]*w[1],hy=d[2]*w[0]-d[0]*w[2],hz=d[0]*w[1]-d[1]*w[0];
  const det=u[0]*hx+u[1]*hy+u[2]*hz;
  if(Math.abs(det)<1e-10)continue;
  const a=-(o[0]*hx+o[1]*hy+o[2]*hz)/det;
  if(a<-.00000001||a>1.00000001)continue;
  const qx=-o[1]*u[2]+o[2]*u[1],qy=-o[2]*u[0]+o[0]*u[2],qz=-o[0]*u[1]+o[1]*u[0];
  const b=(d[0]*qx+d[1]*qy+d[2]*qz)/det;
  if(b<-.00000001||a+b>1.00000001)continue;
  const t=-(o[0]*nx+o[1]*ny+o[2]*nz)/det;
  if(t>near)near=t;
 }
 return near;
}
const surfacePitch=h=>61+Math.round(5.5*(1+Math.tanh(h/.021)));
function surfaceNotes(mesh,shape){
 const table=rayTable(mesh.f,shape), zero=rayTable(mesh.f,mesh.v), notes=[];
 for(let k=0;k<TRACKS.length;k++){
  const heights=Array.from({length:STEPS},(_,i)=>{
   const d=axis(TRACKS[k],-180+(i+.5)*360/STEPS), x=hit(table,d), z=hit(zero,d);
   return x>0&&z>0?x-z:0;
  });
  for(let i=0;i<STEPS;i++){
   const h=heights[i],a=heights[(i+STEPS-1)%STEPS],b=heights[(i+1)%STEPS];
   const crest=h>=a&&h>b, trough=h<=a&&h<b;
   const relief=Math.abs(h-(a+b)*.5);
   if((crest||trough)&&Math.abs(h)>.00115&&relief>.00025){
    notes.push({i,k,h,relief,midi:surfacePitch(h)});
   }
  }
 }
 return notes.sort((a,b)=>a.i-b.i||a.k-b.k);
}
base.EarthCore={globe,axis,pitch,notes,clean,field,originalField,odds,gate,voices,harpSample,harpSamples,surfaceNotes,surfacePitch};
})(privateEngine);

export const EarthCore=privateEngine.EarthCore;
