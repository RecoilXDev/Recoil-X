// Server-relayed mono PCM voice beta. No peer IP exposure or server-side recording.
export const VOICE_SAMPLES=800,VOICE_BYTES=1600,VOICE_CHANNELS=new Set(['party','duel','team']);
export function createVoiceRelay({authenticate,eligible,group,canHear,WebSocket,originOk,allowed,clock=Date.now,maxConnections=10}){
 const peers=new Map(),pending=new Set();
 function send(p,msg){if(p.ws.readyState===1&&!p.socket.destroyed&&p.socket.writableLength<16000)p.ws.send(JSON.stringify(msg));}
 function stop(p,reason){if(peers.get(p.id)===p)peers.delete(p.id);p.ws.close(1000,reason);p.socket.destroy();}
 function valid(p){try{return eligible(p.user)&&group(p.id,p.channel)===p.groupKey&&authenticate(p.token).id===p.id;}catch{return false;}}
 function route(p,bytes){
  if(!valid(p)){stop(p,'Voice access ended');return;}
  const key=group(p.id,p.channel);if(!key)return;
  const now=clock();if(now-p.since>=1000){p.since=now;p.count=0;}if(++p.count>24)return;
  if(bytes.length!==VOICE_BYTES)return;
  const data=Buffer.from(bytes).toString('base64');
  for(const q of peers.values()){
   if(q===p||q.channel!==p.channel||group(q.id,q.channel)!==key||!canHear(p.id,q.id))continue;
   if(!valid(q)){stop(q,'Voice access ended');continue;}
   send(q,{type:'audio',from:p.user.name,pcm:data});
  }
 }
 function upgrade(req,socket,head){
  if(!originOk(req)||!WebSocket.isWebSocket(req)||!allowed('voice-upgrade:'+req.socket.remoteAddress,15,60000)||pending.size>=10||peers.size>=maxConnections){socket.destroy();return;}
  let ws;try{ws=new WebSocket(req,socket,head,null,{maxLength:4096,ping:15});}catch{socket.destroy();return;}
  const entry={ws,socket};pending.add(entry);let p=null;
  const timeout=setTimeout(()=>{if(!p)socket.destroy();},5000);timeout.unref();
  ws.on('message',event=>{
   try{
    if(!p){
     if(typeof event.data!=='string'||event.data.length>1024)throw Error();
     const d=JSON.parse(event.data);if(d.type!=='join'||!VOICE_CHANNELS.has(d.channel))throw Error();
     const user=authenticate(d.token);if(!eligible(user)||!group(user.id,d.channel)||peers.size>=maxConnections)throw Error();
     const old=peers.get(user.id);if(old)stop(old,'Voice session replaced');
     p={...entry,id:user.id,user,token:d.token,channel:d.channel,groupKey:group(user.id,d.channel),since:clock(),count:0};
     pending.delete(entry);clearTimeout(timeout);peers.set(p.id,p);send(p,{type:'ready',channel:p.channel});return;
    }
    if(peers.get(p.id)!==p)return;
    if(typeof event.data==='string'){if(event.data==='leave')stop(p,'Voice ended');return;}
    if(Buffer.isBuffer(event.data)||ArrayBuffer.isView(event.data))route(p,Buffer.from(event.data.buffer,event.data.byteOffset,event.data.byteLength));else if(event.data instanceof ArrayBuffer)route(p,Buffer.from(event.data));
   }catch{send(entry,{type:'error',message:'Voice is unavailable for this account or channel.'});ws.close(1008,'Voice unavailable');}
  });
  ws.on('close',()=>{clearTimeout(timeout);pending.delete(entry);if(p&&peers.get(p.id)===p)peers.delete(p.id);});
 }
 const timer=setInterval(()=>{for(const p of peers.values())if(!valid(p))stop(p,'Voice access ended');},1000);timer.unref();
 function close(){clearInterval(timer);for(const p of peers.values())stop(p,'Server stopped');for(const p of pending)p.socket.destroy();pending.clear();}
 return {upgrade,close};
}
