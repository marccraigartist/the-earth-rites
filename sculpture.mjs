import {EarthCore as E} from "./engine.mjs";
import LARGEST from "./largest-quakes.mjs";
const  DAY=86400000, MIN=60000, QUANT=10000;
const catalogCache=new Map(),shapeCache=new Map(), meshes=new Map();
const json=(body,status=200,ttl=0)=>Response.json(body,{status,headers:{"Cache-Control":ttl?"public, max-age="+ttl:"no-store","X-Content-Type-Options":"nosniff"}});
const remember=(map,k,v,n)=>{map.delete(k);map.set(k,v);while(map.size>n)map.delete(map.keys().next().value);return v;};
function mesh(level){return meshes.get(level)||remember(meshes,level,E.globe(level),5);}
function query(u,now){
 const p=u.searchParams,get=k=>p.get(k),mode=get("mode"),level=Number(get("level")),minimum=Number(get("minimum")),relief=get("relief"),phase=get("phase");
 if(!["live","rolling","day","event"].includes(mode)||!Number.isInteger(level)||level<1||level>5||!Number.isInteger(minimum)||minimum<2||minimum>9||!["fine","original"].includes(relief)||!["on","off"].includes(phase))throw Error("Invalid sculpture settings.");
 const time=Math.floor(now/MIN)*MIN;
 let anchor=get("anchor")===null?time:Number(get("anchor"));
 if(!Number.isSafeInteger(anchor)||anchor<time-2*3600000||anchor>time||anchor%MIN)throw Error("The replay window expired. Open the sculpture again.");
 let start,end=anchor, event=null;
 if(mode==="event"){
  event=LARGEST.find(e=>e.id===get("event"));
  if(!event)throw Error("Choose an earthquake from the largest-quakes list.");
  start=Math.floor(event.time/DAY)*DAY;
  end=start+DAY;
 }else if(mode==="day"){
  const d=get("date")||"";
  if(!/^\d{4}-\d{2}-\d{2}$/.test(d))throw Error("Choose a UTC date.");
  start=Date.parse(d+"T00:00:00Z");
  if(!Number.isFinite(start)||start>end||new Date(start).toISOString().slice(0,10)!==d||start<Date.UTC(1900,0,1))throw Error("Choose a valid date from 1900 to today.");
  end=Math.min(end,start+DAY);
 }else start=mode==="rolling"?end-DAY:Math.floor(end/DAY)*DAY;
 const prefix=get("prefix")===null?null:Number(get("prefix"));
 if(prefix!==null&&(!Number.isSafeInteger(prefix)||prefix<0||prefix>1000))throw Error("Invalid replay position.");
 return {mode,level,minimum,relief,phase,anchor,start,end,prefix,event};
}
async function catalogue(o,read=fetch){
 if(o.event)return [o.event];
 if(o.start===o.end)return [];
 const key=[o.start,o.end,o.minimum].join("/");
 let entry=catalogCache.get(key);if(entry&&entry.until>Date.now())return entry.data;
 const data=(async()=>{
   const u=o.mode==="live"?new URL("https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson"):new URL("https://earthquake.usgs.gov/fdsnws/event/1/query");
   if(o.mode!=="live")u.search=new URLSearchParams({format:"geojson",starttime:new Date(o.start).toISOString(),endtime:new Date(o.end).toISOString(),minmagnitude:String(o.minimum),eventtype:"earthquake",orderby:"time-asc"});
   const r=await read(u,{signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error("USGS catalogue unavailable. Try again shortly.");
   const rows=E.clean(await r.json(),o.start,o.end,o.minimum);
   if(rows.length>1000)throw Error("This is a very active window. Raise the minimum magnitude to see the sculpture.");
   return rows;
 })();
 remember(catalogCache,key,{data,until:Date.now()+(o.end<Date.now()-DAY?10*MIN:MIN)},40);
 try{return await data;}catch(err){if(catalogCache.get(key)?.data===data)catalogCache.delete(key);throw err;}
}
function packet(o,rows){
 const length=o.prefix??rows.length;
 if(length>rows.length)throw Error("The catalogue changed during playback. Reload the sculpture.");
 const model=o.relief==="original"?E.originalField:E.field, m=mesh(o.level);
 const key=[o.start,o.end,o.minimum,o.level,o.relief,o.phase,rows.map(q=>q.id+":"+q.updated).join(",")].join("/");
 let checkpoints=shapeCache.get(key);
 if(!checkpoints)checkpoints=remember(shapeCache,key,{final:null,partial:null},16);
 let saved=checkpoints.final?.length===length?checkpoints.final:checkpoints.partial?.length<=length?checkpoints.partial:null;
 let shape=saved?.shape??m.v,contacts=saved?.contacts??0;
 for(let i=saved?.length??0;i<length;i++){
   const c=model(m,shape,rows[i],o.phase==="on");
   shape=c.map(q=>q.target);
   contacts+=c.reduce((n,q)=>n+Number(q.interacted??q.scale>.045),0);
 }
 const result={length,shape,contacts};
 if(length===rows.length)checkpoints.final=result;else checkpoints.partial=result;
 return {prefix:length,points:shape.map(p=>p.map(x=>Math.round(x*QUANT))),contacts};
}
function scored(q){
 const lane=E.pitch(q.depth);
 return {id:q.id,time:q.time,mag:q.mag,depth:q.depth,lat:q.lat,lon:q.lon,place:q.place,lane,note:E.notes[lane],
 voices:E.voices(q).map(({midi,pluck,delay,gain,pan})=>({pluck,delay,gain,pan,...E.harpSample(midi,pluck==="near"&&q.mag>=3.25)}))};
}
export default {
 async fetch(request){
  const u=new URL(request.url);
  if(request.method!=="GET"&&request.method!=="HEAD")return json({message:"Method not allowed."},405);
  if(u.pathname.endsWith("/api/globe")){
   let o;try{o=query(u,Date.now());}catch(e){return json({message:e.message},400);}
   try{
    const r=await catalogue(o),shape=packet(o,r);
    return json({...shape,rows:o.prefix===null?r.map(scored):undefined,anchor:o.anchor,start:o.start,end:o.end,checked:Date.now()},200,o.end<Date.now()-DAY?300:35);
   }catch(e){return json({message:e.message==="USGS catalogue unavailable. Try again shortly."||e.message.startsWith("This is a very active window.")||e.message.startsWith("The catalogue changed")?e.message:"The sculpture is temporarily unavailable. Try again shortly."},503);}
  }
  return new Response("Not found",{status:404});
 }
};
