import sculpture from "./sculpture.mjs";
self.onmessage=async ({data:{id,url}})=>{
 try {
  const response=await sculpture.fetch(new Request(url));
  self.postMessage({id,ok:response.ok,data:await response.json()});
 } catch { self.postMessage({id,ok:false,data:{message:"The sculpture is temporarily unavailable."}}); }
};
