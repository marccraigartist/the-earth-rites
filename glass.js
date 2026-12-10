(function(root){
"use strict";
function packed(f,coords){
 const a=new Float32Array(f.length*18);let k=0;
 for(const [i,j,l] of f){
  const p=coords[i],q=coords[j],r=coords[l];
  const x=q[0]-p[0],y=q[1]-p[1],z=q[2]-p[2],u=r[0]-p[0],v=r[1]-p[1],w=r[2]-p[2];
  let nx=y*w-z*v,ny=z*u-x*w,nz=x*v-y*u,n=Math.hypot(nx,ny,nz);
  if(n<1e-12){[nx,ny,nz]=p;n=Math.hypot(...p)||1;}
  for(const t of [p,q,r]){a[k++]=t[0];a[k++]=t[1];a[k++]=t[2];a[k++]=nx/n;a[k++]=ny/n;a[k++]=nz/n;}
 }
 return a;
}
const version="#version 300 es\n";
const bgv=version+`
out vec2 uv;
void main(){vec2 v=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));uv=v*2.0-1.0;gl_Position=vec4(uv,.9,1.);}
`;
const bgf=version+`
precision highp float;
in vec2 uv;
out vec4 color;
float square(float a){return a*a;}
void main(){
 vec3 paper=vec3(.970,.968,.960)-.030*dot(uv,uv);
 float shadow=exp(-15.*square(uv.x-.048)-145.*square(uv.y+.785));
 float core=exp(-34.*square(uv.x-.028)-440.*square(uv.y+.772));
 color=vec4(paper-vec3(.17*shadow+.11*core),1.);
}`;
const vert=version+`
layout(location=0) in vec3 point;
layout(location=1) in vec3 normal;
uniform vec2 angles;
out vec3 at;
flat out vec3 face;
vec3 turn(vec3 p){
 float c=cos(angles.x),s=sin(angles.x),C=cos(angles.y),S=sin(angles.y);
 float x=c*p.x-s*p.z,z=s*p.x+c*p.z;
 return vec3(x,C*p.y-S*z,S*p.y+C*z);
}
void main(){
 at=turn(point);face=turn(normal);
 gl_Position=vec4(at.x*.686,at.y*.686+.065,-at.z*.56,1.);
}`;
const frag=version+`
precision highp float;
in vec3 at;
flat in vec3 face;
out vec4 color;
float spot(vec3 dir,vec3 r,float p){return pow(max(0.,dot(dir,r)),p);}
float panel(vec3 ray,vec3 center,vec3 across,vec3 up,vec2 width){
 float den=dot(ray,center);
 vec2 p=vec2(dot(ray,across),dot(ray,up))/max(.06,den);
 vec2 a=1.-smoothstep(width*.83,width*1.11,abs(p));
 return a.x*a.y*smoothstep(.10,.35,den);
}
void main(){
 vec3 view=vec3(0.,0.,1.);
 vec3 n=normalize(gl_FrontFacing?face:-face);
 n=normalize(.965*n+.035*normalize(at));
 vec3 r=reflect(-view,n);
 float d=max(0.,dot(n,normalize(vec3(-.48,.72,.65))));
 float rim=pow(1.-clamp(n.z,0.,1.),3.8);
 vec3 a=normalize(vec3(-.52,.53,.65)), b=normalize(vec3(.67,.29,.68));
 vec3 ay=normalize(cross(a,vec3(1.,.17,0.))),ax=normalize(cross(ay,a));
 vec3 by=normalize(cross(b,vec3(-1.,.19,0.))),bx=normalize(cross(by,b));
 float key=panel(r,a,ax,ay,vec2(.235,.69));
 float fill=panel(r,b,bx,by,vec2(.44,.125));
 float glint=spot(normalize(vec3(-.29,.88,.08)),r,14.);
 float floorLight=spot(normalize(vec3(.0,-.92,.29)),r,4.);
 vec3 base=vec3(.0024,.0026,.0031)+d*vec3(.015,.014,.014);
 vec3 reflection=key*vec3(.68,.69,.73)+fill*vec3(.32,.34,.40)+glint*.055+floorLight*.047;
 vec3 spec=reflection*(.81+.15*rim)+rim*vec3(.016,.017,.022);
 float grain=(fract(sin(dot(gl_FragCoord.xy,vec2(17.11,31.45)))*6198.)-.5)*.0017;
 color=vec4(pow(max(vec3(0.),base+spec+grain),vec3(.4545)),1.);
}`;
function create(canvas){
 const gl=canvas.getContext("webgl2",{alpha:false,antialias:true,preserveDrawingBuffer:true});
 if(!gl)throw Error("WebGL2 unavailable");
 function shader(type,source){const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;}
 function program(v,f){const p=gl.createProgram(),a=shader(gl.VERTEX_SHADER,v),b=shader(gl.FRAGMENT_SHADER,f);gl.attachShader(p,a);gl.attachShader(p,b);gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));gl.deleteShader(a);gl.deleteShader(b);return p;}
 const bg=program(bgv,bgf),obj=program(vert,frag),uniform=gl.getUniformLocation(obj,"angles");
 const buf=gl.createBuffer(),vao=gl.createVertexArray(),empty=gl.createVertexArray();
 gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buf);
 gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,24,0);
 gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,3,gl.FLOAT,false,24,12);
 let count=0;
 return {
  load(f,v){const data=packed(f,v);gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,data,gl.DYNAMIC_DRAW);count=data.length/6;},
  paint(yaw,tilt){gl.viewport(0,0,canvas.width,canvas.height);gl.disable(gl.DEPTH_TEST);gl.useProgram(bg);gl.bindVertexArray(empty);gl.drawArrays(gl.TRIANGLES,0,3);
   gl.clear(gl.DEPTH_BUFFER_BIT);gl.enable(gl.DEPTH_TEST);gl.useProgram(obj);gl.bindVertexArray(vao);gl.uniform2f(uniform,yaw,tilt);gl.drawArrays(gl.TRIANGLES,0,count);}
 };
}
function software(canvas,material="glass"){
 const clay=material==="porcelain";
 const ctx=canvas.getContext("2d",{alpha:false});
 if(!ctx)throw Error("Canvas unavailable");
 const unit=(x,y,z)=>{const l=Math.hypot(x,y,z)||1;return [x/l,y/l,z/l];};
 const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
 const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
 const u=v=>unit(...v), cx=(a,b)=>u(cross(a,b)),cap=(x)=>Math.min(1,Math.max(0,x));
 const band=(x,a,b)=>{const t=cap((x-a)/(b-a));return t*t*(3-2*t);};
 const lampA=unit(-.52,.53,.65), lampB=unit(.67,.29,.68), d0=unit(-.48,.72,.65), d1=unit(-.29,.88,.08), d2=unit(0,-.92,.29);
 const lampAY=cx(lampA,[1,.17,0]),lampAX=cx(lampAY,lampA),lampBY=cx(lampB,[-1,.19,0]),lampBX=cx(lampBY,lampB);
 function panel(ray,a,x,y,w,h){const d=dot(ray,a),n=Math.max(.06,d);return (1-band(Math.abs(dot(ray,x)/n),w*.83,w*1.11))*(1-band(Math.abs(dot(ray,y)/n),h*.83,h*1.11))*band(d,.10,.35);}
 let fs=[],vs=[],normals=[],image,zbuf,bg,size=0;
 const rgb=(x)=>255*Math.pow(cap(x),.4545);
 function frameSize(w){
  if(size===w)return;size=w;canvas.width=canvas.height=w;
  image=ctx.createImageData(w,w);bg=new Uint8ClampedArray(w*w*4);zbuf=new Float32Array(w*w);
  for(let y=0,k=0;y<w;y++)for(let x=0;x<w;x++,k+=4){
   const a=2*x/w-1,b=1-2*y/w;
   const shadow=.17*Math.exp(-15*(a-.048)**2-145*(b+.785)**2)+.11*Math.exp(-34*(a-.028)**2-440*(b+.772)**2);
   const light=clay?.992-.018*(a*a+b*b)-shadow*.67:.969-.030*(a*a+b*b)-shadow;
   bg[k]=255*(light+.001);bg[k+1]=255*light;bg[k+2]=255*(light-.008);bg[k+3]=255;
  }
 }
 return {
  load(f,v){
   fs=f;vs=v;if(!clay)return;
   const nn=v.map(()=>[0,0,0]);
   for(const [i,j,k] of f){
    const a=v[i],b=v[j],c=v[k];
    const normal=u(cross(b.map((x,d)=>x-a[d]),c.map((x,d)=>x-a[d])));
    for(const idx of [i,j,k])for(let d=0;d<3;d++)nn[idx][d]+=normal[d];
   }
   normals=nn.map(u);
  },
  paint(yaw,tilt,exporting){
   const w=exporting?1680:980;frameSize(w);
   const pixels=image.data;pixels.set(bg);zbuf.fill(-Infinity);
   const c=Math.cos(yaw),s=Math.sin(yaw),C=Math.cos(tilt),S=Math.sin(tilt),k=w*.343;
   const p=vs.map(v=>{const a=c*v[0]-s*v[2],b=s*v[0]+c*v[2];return [w*.5+k*a,w*.4675-k*(C*v[1]-S*b),k*(S*v[1]+C*b)];});
   const clayLight=n=>{
    const lit=Math.max(0,dot(n,d0));
    const fill=Math.max(0,dot(n,unit(.72,.08,.68)));
    const r=[2*n[0]*n[2],2*n[1]*n[2],2*n[2]*n[2]-1];
    return .115+.51*lit+.17*fill+.09*cap(n[2])+.105*Math.max(0,dot(r,lampA))**10;
   };
   const lit=clay?normals.map(([x,y,z])=>{
    const a=c*x-s*z,b=s*x+c*z;
    return clayLight([a,C*y-S*b,S*y+C*b]);
   }):[];
   const glaze=Array.from({length:1024},(_,i)=>[rgb(.99*i/1023),rgb(.954*i/1023),rgb(.861*i/1023)]);
   for(const [a,b,d] of fs){
    const [x,y,z]=p[a], [X,Y,Z]=p[b], [U,V,W]=p[d], dx=X-x,dy=Y-y,dz=Z-z,ux=U-x,uy=V-y,uz=W-z;
    const den=dx*uy-dy*ux;if(Math.abs(den)<1e-7)continue;
    let n=unit(dz*uy-dy*uz,dz*ux-dx*uz,-den);
    if(n[2]<0)n=n.map(x=>-x);
    const r=[2*n[0]*n[2],2*n[1]*n[2],2*n[2]*n[2]-1];
    const k1=panel(r,lampA,lampAX,lampAY,.235,.69),k2=panel(r,lampB,lampBX,lampBY,.44,.125),li=Math.max(0,dot(n,d0)),rim=(1-cap(n[2]))**3.8;
    const more=Math.max(0,dot(r,d1))**14*.06+Math.max(0,dot(r,d2))**4*.043;
    const Q=.81+.15*rim;
    const R=rgb(.0024+li*.015+(k1*.68+k2*.32+more)*Q+rim*.016);
    const G=rgb(.0026+li*.014+(k1*.69+k2*.34+more)*Q+rim*.017);
    const B=rgb(.0031+li*.014+(k1*.73+k2*.40+more)*Q+rim*.022);
    const fa=clay?.17*clayLight(n):0, l0=lit[a], l1=lit[b]-l0, l2=lit[d]-l0;
    const ax=Math.max(0,Math.floor(Math.min(x,X,U))),ex=Math.min(w-1,Math.ceil(Math.max(x,X,U))),ay=Math.max(0,Math.floor(Math.min(y,Y,V))),ey=Math.min(w-1,Math.ceil(Math.max(y,Y,V)));
    for(let yy=ay;yy<=ey;yy++)for(let xx=ax;xx<=ex;xx++){
     const tx=xx+.5-x,ty=yy+.5-y, a=(tx*uy-ty*ux)/den, b=(dx*ty-dy*tx)/den;
     if(a<0||b<0||a+b>1)continue;
     const i=yy*w+xx,h=z+a*dz+b*uz;
     if(zbuf[i]>=h)continue;zbuf[i]=h;
     const g=((i*97^i>>>6)&7)*.40-1.4,j=i*4;
     if(clay){
      const [R,G,B]=glaze[Math.round(1023*cap(fa+.83*(l0+a*l1+b*l2)))];
      pixels[j]=R+g*.4;pixels[j+1]=G+g*.4;pixels[j+2]=B+g*.4;
     }else{pixels[j]=R+g;pixels[j+1]=G+g;pixels[j+2]=B+g;}
    }
   }
   ctx.putImageData(image,0,0);
  }
 };
}
root.GlassStudio={create,packed,software};
})(typeof module==="object"?module.exports:globalThis);
