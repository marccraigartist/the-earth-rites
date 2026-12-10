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
const $=id=>document.querySelector("#"+id),canvas=$("globe"),ctx=canvas.getContext("2d"),world=$("world"),map=world.getContext("2d"),glass=$("glass");
const DAY=864e5, SCORE_SECONDS=60;

let m,shape,mode="live",generation=0,audio=null,sound=false,rows=[],run=null;
let yaw=.4,tilt=.2,drag=null,needs=true,auto=null,coherent=true,bus=null,heads=[];
let flat=false,mapDirty=true,mapLayer=document.createElement("canvas"),glassMode=false,glassDirty=true,studio=null;
let active=[];
let options,pending=null,inFlight=false,lastFull=null,geomFrom=null,geomTo=null,geomStart=0;
const harpFiles = ["B3_f1", "B3_mf1", "C3_f2", "C3_mf3", "C5_f1", "D4_mf1", "E3_f1", "E3_mf1", "F4_f1", "F4_mf1", "G3_f1", "G3_mf1"];
function reset(){
 active=[];geomFrom=geomTo=null; m=globe(+$("density").value);shape=m.v;
 needs=glassDirty=mapDirty=true;rows=[];heads=[];drawRows();
 $("scoreline").hidden=true;$("facecount").textContent=m.f.length.toLocaleString("en-GB")+" faces";
}
const announce=t=>$("status").textContent=t;
const stampUTC=t=>new Date(t).toISOString().slice(11,16)+" UTC";
const levels=q=>q.note;
function drawRows(){
 const el=$("entries");el.replaceChildren();
 for(const q of [...rows].reverse()){
  const li=document.createElement("li"), b=document.createElement("button"),meta=document.createElement("small");
  b.type="button";b.append(document.createTextNode(q.place));
  meta.textContent=stampUTC(q.time)+"  /  M"+q.mag.toFixed(1)+"  /  "+q.depth.toFixed(1)+" km  /  "+levels(q);
  b.append(meta);b.onclick=()=>{auto={y:q.lon*PI/180,t:q.lat*PI/180};needs=true;};li.append(b);el.append(li);
 }
}
function muteNotes(){
 if(!audio||!bus)return;
 const old=bus,now=audio.currentTime;old.gain.cancelScheduledValues(now);old.gain.setTargetAtTime(.0001,now,.014);
 setTimeout(()=>{try{old.disconnect();}catch{}},100);
 bus=null;
}
const strings=new Map();
let harpLoading;
function loadHarp(){
 if(!harpLoading){
  const files=harpFiles;
  harpLoading=Promise.all(files.map(async file=>{
   const r=await fetch("harp/"+file+".mp3",{signal:AbortSignal.timeout(10000)});
   if(!r.ok)throw Error("Harp recording unavailable");
   return [file,await audio.decodeAudioData(await r.arrayBuffer())];
  })).then(entries=>{for(const [name,clip] of entries)strings.set(name,clip);})
    .catch(e=>{harpLoading=null;throw e;});
 }
 return harpLoading;
}
function tone(q){
 if(!sound||!audio||audio.state!=="running"||!strings.size)return;
 if(!bus){
  bus=audio.createGain();bus.gain.value=.93;
  const comp=audio.createDynamicsCompressor();
  comp.threshold.value=-14;comp.knee.value=14;comp.ratio.value=4;comp.attack.value=.004;comp.release.value=.28;
  bus.connect(comp);comp.connect(audio.destination);
 }
 const t=audio.currentTime+.012;
 for(const {file,rate,pluck,delay,gain,pan} of q.voices){
  const o=audio.createBufferSource(),g=audio.createGain(),p=audio.createStereoPanner?.();
  const soft=pluck==="centre"?audio.createBiquadFilter():null;
  o.buffer=strings.get(file);o.playbackRate.value=rate;g.gain.value=gain*1.62;
  if(soft){soft.type="lowpass";soft.frequency.value=4800;soft.Q.value=.25;o.connect(soft);soft.connect(g);}else o.connect(g);
  if(p){p.pan.value=pan*.65;g.connect(p);p.connect(bus);}else g.connect(bus);
  o.onended=()=>{o.disconnect();g.disconnect();soft?.disconnect();p?.disconnect();};
  o.start(t+delay);
 }
}
function staff(data,start,end){
 $("scoretitle").textContent="Score · 12 harp strings";
 const svg=$("staff"),NS="http://www.w3.org/2000/svg";
 svg.replaceChildren();$("scoreline").hidden=false;
 function line(x1,y1,x2,y2,w,c){const l=document.createElementNS(NS,"line");for(const [k,v] of Object.entries({x1,y1,x2,y2,stroke:c,"stroke-width":w}))l.setAttribute(k,v);svg.append(l);return l;}
 for(let k=0;k<12;k++)line(0,5+k*7,600,5+k*7,.65,"#d0d0d0");
 heads=data.map(q=>{
  const x=599*(q.time-start)/Math.max(1,end-start),y=5+q.lane*7;
  return line(x,y,Math.min(600,x+2+Math.max(0,q.mag-2)*1.1),y,1.1+Math.max(0,q.mag-2)*.38,"#777");
 });
 const cursor=line(0,0,0,87,1,"#111");
 return cursor;
}

const background=new Worker(new URL("sculpture-worker.mjs",document.baseURI),{type:"module"});
const jobs=new Map();let jobId=0;
background.onmessage=({data:m})=>{
 const job=jobs.get(m.id);if(!job)return;
 jobs.delete(m.id);clearTimeout(job.timer);
 if(m.ok)job.resolve(m.data);else job.reject(Error(m.data.message||"The sculpture is temporarily unavailable."));
};
background.onerror=()=>{
 for(const job of jobs.values()){clearTimeout(job.timer);job.reject(Error("Could not start the sculpture. Try reloading."));}
 jobs.clear();
};
async function ask(o,prefix){
 const u=new URL("api/globe",document.baseURI);
 for(const [k,v] of Object.entries(o))u.searchParams.set(k,v);
 if(prefix!==undefined)u.searchParams.set("prefix",prefix);
 const id=++jobId;
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>{jobs.delete(id);reject(Error("The sculpture took too long. Try again shortly."));},24000);
  jobs.set(id,{resolve,reject,timer});
  background.postMessage({id,url:u.href});
 });
}
function accept(data,animate){
 if(data.points.length!==m.v.length)throw Error("The preview mesh does not match.");
 const to=data.points.map(p=>p.map(v=>v/10000));
 geomFrom=animate?shape:null; geomTo=animate?to:null;geomStart=performance.now();
 if(!animate)shape=to;
 mapDirty=glassDirty=needs=true;
}
function queueFrame(prefix){
 pending={o:options,prefix,g:generation};
 if(inFlight)return;
 (async()=>{
   inFlight=true;
   try{
    while(pending){
     const {o,prefix,g}=pending;pending=null;
     try{const d=await ask(o,prefix);if(g===generation&&(run||d.prefix===lastFull?.rows.length))accept(d,true);}
     catch{if(g===generation&&!run&&lastFull)accept(lastFull,false);}
    }
   }finally{inFlight=false;}
 })();
}
function requestOptions(){
 return {mode,date:mode==="day"?$("date").value:"",event:mode==="event"?$("largest").value:"",minimum:$("minimum").value,level:$("density").value,
        relief:$("relief").value,phase:coherent?"on":"off"};
}
async function open(which,play=false,soundReady=null,refresh=false){
 const gen=++generation;pending=null;mode=which;run=null;
 if(mode!=="event")$("largest").value="";
 $("minimum").disabled=mode==="event";
 const previous=lastFull;options=requestOptions();lastFull=null;
 if(!refresh){muteNotes();reset();announce("Reading the earthquake catalogue…");}
 for(const id of ["live","rolling","day"])$(id).setAttribute("aria-pressed",id===mode);
 $("ledgerTitle").textContent=mode==="live"?"Today’s earthquakes":mode==="rolling"?"Last 24 hours":mode==="event"?"One earthquake":"Earthquakes · "+$("date").value;
 try{
  const d=await ask(options);if(gen!==generation)return;
  lastFull=d; options={...options,anchor:String(d.anchor)};
  if(mode==="event"&&d.rows[0]){
   const q=d.rows[0];
   $("ledgerTitle").textContent=q.place;
   if(!play){auto={y:q.lon*PI/180,t:q.lat*PI/180};}
  }
  if(play&&d.rows.length){
   const harpOK=soundReady?await soundReady:true;if(gen!==generation)return;
   run={data:d.rows,index:0,start:d.start,end:d.end,t:performance.now()+600,cursor:staff(d.rows,d.start,d.end)};
   announce(d.rows.length+" recorded · score plays in 60 seconds"+(harpOK?"":" · harp unavailable"));
  }else{
   const next=refresh&&previous?.start===d.start?d.rows.filter(q=>!rows.some(p=>p.id===q.id)):[];
   accept(d,next.length>0);
   if(next.length){for(const q of next.slice(-5))ripple(q,performance.now());if(sound)tone(next[0]);}
   rows=d.rows;drawRows();
   if(!refresh&&mode!=="live"&&rows.length){staff(rows,d.start,d.end);$("scoretime").textContent="UTC order";}
   announce((mode==="event"?"1 isolated event · "+new Date(d.start).toISOString().slice(0,10):rows.length+" reported · "+(mode==="live"?"checked "+stampUTC(d.checked):"catalogue window"))+(d.contacts?" · "+d.contacts+" crease encounters":""));
  }
 }catch(e){if(gen===generation)announce(e.message);}
}
function setMap(on){
 flat=on;canvas.hidden=on||glassMode;world.hidden=!on;glass.hidden=on||!glassMode;$("material").textContent=on||!glassMode?"Porcelain":"Wireframe";needs=true;mapDirty=true;
 $("unfold").textContent=on?"Fold to globe":"Unfold globe";
 $("viewhint").textContent=on?"West to east · flat map":glassMode?"Porcelain · drag to turn":"Drag to turn";
}
function material(){
 glassMode=flat||!glassMode;
 if(glassMode){
  try{studio??=GlassStudio.software(glass,"porcelain");}
  catch(e){console.error("Porcelain render:",e);glassMode=false;setMap(false);$("material").textContent="Porcelain";$("viewhint").textContent="Porcelain could not start in this browser.";return;}
 }
 setMap(false);$("material").textContent=glassMode?"Wireframe":"Porcelain";needs=true;
}
// Display-only displacement from public catalogue coordinates. The fold engine
// and the authoritative settled surface are not part of this animation.
const WAVE_MS=8600;
function ripple(q,now){
 const lat=q.lat*PI/180,lon=q.lon*PI/180;
 const a=[Math.cos(lat)*Math.sin(lon),Math.sin(lat),Math.cos(lat)*Math.cos(lon)];
 const e=norm(cross(a,Math.abs(a[1])>.91?[1,0,0]:[0,1,0])), n=cross(a,e);
 const width=.075+clamp(q.depth,0,700)*.00014;
 const strength=.35+.65*(1-Math.exp(-.58*Math.max(0,q.mag-2)));
 active.push({now,width,strength,field:m.v.map(u=>{
   const c=clamp(dot(u,a),-1,1), angle=Math.acos(c);
   return {angle,along:norm(sub(mul(u,c),a)),across:norm(cross(a,u)),az:Math.atan2(dot(u,n),dot(u,e)),
           damp:Math.sin(Math.min(1,angle/.09)*PI/2)*Math.sin(Math.min(1,(PI-angle)/.16)*PI/2)*Math.exp(-.48*angle)};
 })});
 if(active.length>5)active.shift();
 needs=true;
}
function crest(offset,phase){
 return Math.abs(offset)<4?Math.sin(offset*2.25+phase)*Math.exp(-offset*offset*.53):0;
}
function waveEnvelope(record,width,strength,t){
 const {angle,damp,az}=record;
 const p=crest((angle-.73*t)/width,0);
 const s=t>.32?crest((angle-.44*(t-.32))/(width*1.32),.92*Math.sin(3*az+2*angle)):0;
 const fade=strength*damp*clamp(t/.16,0,1)*clamp((WAVE_MS/1000-t)/.5,0,1);
 return [p*fade,s*fade];
}
function waveShape(now){
 const records=active.map(q=>({field:q.field,width:q.width,strength:q.strength,t:(now-q.now)/1000}));
 const fine=$("relief").value==="fine";
 return shape.map((v,i)=>{
  const u=m.v[i];let x=0,y=0,z=0;
  for(const {field,width,strength,t} of records){
   const f=field[i];
   const [p,s]=waveEnvelope(f,width,strength,t);
   const h=fine?.027*p+.034*s:.038*p+.024*s;
   x+=u[0]*h;y+=u[1]*h;z+=u[2]*h;
   if(!fine){const a=.039*p,b=.070*s;
    x+=a*f.along[0]+b*f.across[0];y+=a*f.along[1]+b*f.across[1];z+=a*f.along[2]+b*f.across[2];}
  }
  const cap=Math.max(1,Math.hypot(x,y,z)/(fine?.05:.10));
  return [v[0]+x/cap,v[1]+y/cap,v[2]+z/cap];
 });
}
function paintGlass(full=false,surface=shape){
 if(!studio)return;
 if(glassDirty){studio.load(m.f,surface);glassDirty=false;}
 studio.paint(yaw,tilt,full);
}
function paintMap(surface=shape){
 if(!flat)return;
 if(mapDirty){
  mapLayer.width=world.width;mapLayer.height=world.height;
  const c=mapLayer.getContext("2d"),W=world.width,H=world.height;
  c.fillStyle="#fff";c.fillRect(0,0,W,H);
  const pts=m.v.map(u=>[(Math.atan2(u[0],u[2])/PI+1)*W*.5,(.5-Math.asin(clamp(u[1],-1,1))/PI)*H]);
  for(const [a,b,d] of m.f){
   const [x,y]=pts[a],wrap=v=>v+Math.round((x-v)/W)*W;
   const bx=wrap(pts[b][0]),dx=wrap(pts[d][0]),by=pts[b][1],dy=pts[d][1];
   const h=(dot(surface[a],m.v[a])+dot(surface[b],m.v[b])+dot(surface[d],m.v[d]))/3-1;
   const v=Math.round(248-clamp(Math.abs(h)*1650,0,144));c.fillStyle="rgb("+v+","+v+","+v+")";c.strokeStyle="#252525";c.lineWidth=m.f.length>5120?.48:.78;
   for(const off of [-W,0,W]){
    if(Math.min(x,bx,dx)+off>W||Math.max(x,bx,dx)+off<0)continue;
    c.beginPath();c.moveTo(x+off,y);c.lineTo(bx+off,by);c.lineTo(dx+off,dy);c.closePath();c.fill();c.stroke();
   }
  }
  mapDirty=false;
 }
 const W=world.width,H=world.height;
 map.drawImage(mapLayer,0,0);
}
function rotate(p){
 const c=Math.cos(yaw),s=Math.sin(yaw),C=Math.cos(tilt),S=Math.sin(tilt);
 const x=c*p[0]-s*p[2],z=s*p[0]+c*p[2];return [x,p[1]*C-z*S,p[1]*S+z*C];
}
function paint(surface=shape){
 const w=canvas.width,R=w*.362,vis=surface.map(rotate);
 ctx.fillStyle="#fff";ctx.fillRect(0,0,w,w);ctx.lineJoin="round";ctx.lineCap="round";
 const front=[];
 for(const f of m.f){const [a,b,c]=f.map(i=>vis[i]);const z=(a[2]+b[2]+c[2])/3;
  if(cross(sub(b,a),sub(c,a))[2]>-.0004&&z>-.28)front.push({a,b,c,z});}
 front.sort((a,b)=>a.z-b.z);
 for(const {a,b,c,z} of front){ctx.beginPath();ctx.moveTo(w/2+a[0]*R,w/2-a[1]*R);ctx.lineTo(w/2+b[0]*R,w/2-b[1]*R);ctx.lineTo(w/2+c[0]*R,w/2-c[1]*R);ctx.closePath();ctx.fill();ctx.lineWidth=(z<.23?1.78:1.38)*(m.f.length>5120?.61:m.f.length>1280?.79:1);ctx.strokeStyle="#101010";ctx.stroke();}
}

let tick=0;
function loop(now){
 if(run){
  const fraction=clamp((now-run.t)/(SCORE_SECONDS*1000),0,1);
  const through=run.start+(run.end-run.start)*fraction;
  run.cursor.setAttribute("x1",600*fraction);run.cursor.setAttribute("x2",600*fraction);
  $("scoretime").textContent=Math.floor(SCORE_SECONDS*fraction)+" / 60 sec";
  const before=run.index;
  while(run.index<run.data.length&&now>=run.t&&run.data[run.index].time<=through){
   const q=run.data[run.index];heads[run.index++]?.setAttribute("stroke","#111");tone(q);ripple(q,now);rows.push(q);
  }
  if(run.index!==before){drawRows();queueFrame(run.index);}
  if(fraction>=1){run=null;pending=null;if(lastFull)accept(lastFull,true);announce(rows.length+" recorded · replay finished");}
 }
 if(auto){const x=auto.y-yaw; const gap=Math.atan2(Math.sin(x),Math.cos(x));yaw+=gap*.10;tilt+=(auto.t-tilt)*.10;needs=true;if(Math.abs(gap)+Math.abs(auto.t-tilt)<.006)auto=null;}
 const oldCount=active.length;active=active.filter(q=>now-q.now<WAVE_MS);
 const settling=oldCount!==active.length; if(settling){needs=glassDirty=mapDirty=true;}
 if(now-tick>(flat||glassMode?62:38)&&(needs||geomTo||active.length)){
  if(geomTo){const s=clamp((now-geomStart)/1350,0,1),t=s*s*(3-2*s);shape=geomTo.map((v,i)=>v.map((x,j)=>geomFrom[i][j]+t*(x-geomFrom[i][j])));if(s===1)geomFrom=geomTo=null;mapDirty=glassDirty=true;}
  const surface=active.length?waveShape(now):shape;
  if(active.length)glassDirty=mapDirty=true;
  if(flat)paintMap(surface);else if(glassMode)paintGlass(false,surface);else paint(surface);
  needs=false;tick=now;
 }
 requestAnimationFrame(loop);
}
canvas.onpointerdown=glass.onpointerdown=e=>{auto=null;drag=[e.clientX,e.clientY];e.currentTarget.setPointerCapture(e.pointerId)};
canvas.onpointermove=glass.onpointermove=e=>{if(!drag)return;const k=3.5/e.currentTarget.clientWidth;yaw-=(e.clientX-drag[0])*k;tilt=clamp(tilt+(e.clientY-drag[1])*k,-PI/2,PI/2);drag=[e.clientX,e.clientY];needs=true;};
canvas.onpointerup=canvas.onpointercancel=glass.onpointerup=glass.onpointercancel=()=>{drag=null;};
canvas.onkeydown=glass.onkeydown=e=>{const turns={ArrowLeft:[-.13,0],ArrowRight:[.13,0],ArrowUp:[0,.13],ArrowDown:[0,-.13]};if(!turns[e.key])return;e.preventDefault();auto=null;yaw+=turns[e.key][0];tilt=clamp(tilt+turns[e.key][1],-PI/2,PI/2);needs=true;};
$("material").onclick=material;
$("unfold").onclick=()=>setMap(!flat);
let soundRequest=0;
async function audioOn(){
 const request=++soundRequest;const control=$("sound");
 control.textContent="Loading harp…";control.disabled=true;
 try{
  audio??=new (window.AudioContext||window.webkitAudioContext)();
  await Promise.all([audio.resume(),loadHarp()]);
  if(request===soundRequest){sound=true;syncSound();}
  return true;
 }catch(e){
  if(request===soundRequest){sound=false;syncSound();announce("Harp couldn’t load. Tap Sound off to retry.");}
  return false;
 }finally{if(request===soundRequest)control.disabled=false;}
}
function syncSound(){$("sound").textContent=sound?"Sound on":"Sound off";$("sound").setAttribute("aria-pressed",sound);}
$("sound").onclick=()=>{if(!sound)audioOn();else{sound=false;muteNotes();syncSound();}};

$("phase").onclick=()=>{coherent=!coherent;$("phase").textContent=coherent?"Interference on":"Phase erased";$("phase").setAttribute("aria-pressed",coherent);open(mode);};
$("relief").onchange=$("minimum").onchange=$("density").onchange=()=>open(mode);
$("live").onclick=()=>open("live");$("rolling").onclick=()=>open("rolling");
$("day").onclick=$("date").onchange=()=>open("day");
$("largest").onchange=()=>{if($("largest").value)open("event");else open("live");};
$("score").onclick=()=>{const harp=audioOn();if(mode==="live")$("date").value=new Date().toISOString().slice(0,10);open(mode==="event"?"event":mode==="rolling"?"rolling":"day",true,harp);};
$("date").value=new Date(Date.now()-DAY).toISOString().slice(0,10);$("date").max=new Date().toISOString().slice(0,10);
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&mode==="live")open("live",false,null,true);});
reset();open("live");setInterval(()=>{if(mode==="live"&&!document.hidden)open("live",false,null,true);},60000);requestAnimationFrame(loop);
})(globalThis);
