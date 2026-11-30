// Opt-in voice beta; mono 16 kHz PCM over dedicated authenticated TLS WebSocket.
(()=>{'use strict';
 if(window.RXB2Voice)return;
 let socket=null,ctx=null,stream=null,source=null,processor=null,silent=null,ready=false,pressed=false,generation=0,readPrefs=null;
 const speakers=new Map(),muted=new Set();let state='off';
 const stateEvent=()=>window.dispatchEvent(new Event('rx-b2-voice-state'));
 function setState(v){state=v;stateEvent();}
 const label=document.createElement('button');label.type='button';label.textContent='🎙 Hold to talk';label.hidden=true;label.setAttribute('aria-label','Hold to talk');label.style.cssText='position:fixed;right:12px;bottom:100px;z-index:2147483100;border:1px solid #b3edff;background:linear-gradient(#438abc,#154363);color:white;border-radius:12px;padding:10px;touch-action:none';document.body.append(label);
 function talking(v){pressed=v;label.setAttribute('aria-pressed',String(v));}
 label.addEventListener('pointerdown',e=>{e.preventDefault();if(prefs().mode==='open'){stop();return;}label.setPointerCapture?.(e.pointerId);talking(true);});for(const name of ['pointerup','pointercancel','lostpointercapture'])label.addEventListener(name,()=>talking(false));
 window.addEventListener('keydown',e=>{if(ready&&e.code==='KeyV'&&!e.repeat&&!/INPUT|TEXTAREA|SELECT/.test(e.target?.tagName||'')&&!e.target?.isContentEditable)talking(true);});window.addEventListener('keyup',e=>{if(e.code==='KeyV')talking(false);});
 window.addEventListener('blur',()=>talking(false));document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});window.addEventListener('pagehide',()=>stop());
 function stop(){generation++;ready=false;talking(false);label.hidden=true;if(socket){const s=socket;socket=null;s.close();}if(processor){processor.onaudioprocess=null;processor.disconnect();}source?.disconnect();silent?.disconnect();stream?.getTracks().forEach(t=>t.stop());for(const p of speakers.values())try{p.gain.disconnect();}catch{}speakers.clear();if(ctx)ctx.close().catch(()=>{});ctx=stream=source=processor=silent=null;setState('off');}
 const key=name=>'player:'+String(name).trim().toLowerCase();
 function prefs(){return readPrefs?.()||{};}
 function volume(name){const p=prefs();return p.all||muted.has(key(name))?0:Math.max(0,Math.min(1,(Number(p.volume??75)/100)*(Number(p.individual?.[key(name)]??100)/100)));}
 function refresh(){for(const [name,p] of speakers)p.gain.gain.value=volume(name);label.hidden=!ready;label.textContent=prefs().mode==='open'?'🎙 Mic on · stop':'🎙 Hold to talk';}
 function setMuted(name,value){if(value)muted.add(key(name));else muted.delete(key(name));refresh();}
 function syncMuted(rows){muted.clear();for(const row of rows||[])if(row.kind==='mute'||row.kind==='block')muted.add(key(row.name));refresh();}
 function receive(msg){if(!ready||!ctx||msg.type!=='audio'||typeof msg.from!=='string'||typeof msg.pcm!=='string'||msg.pcm.length!==2136||volume(msg.from)===0)return;
  let p=speakers.get(msg.from);if(!p){if(speakers.size>=10)return;const gain=ctx.createGain();gain.connect(ctx.destination);p={gain,next:0};speakers.set(msg.from,p);}p.gain.gain.value=volume(msg.from);
  const raw=atob(msg.pcm);if(raw.length!==1600)return;const b=ctx.createBuffer(1,800,16000),f=b.getChannelData(0);for(let i=0;i<800;i++){const n=raw.charCodeAt(i*2)|(raw.charCodeAt(i*2+1)<<8);f[i]=(n>=32768?n-65536:n)/32768;}if(p.next>ctx.currentTime+.25)return;
  const node=ctx.createBufferSource();node.buffer=b;node.connect(p.gain);p.next=Math.max(ctx.currentTime+.045,p.next);node.start(p.next);p.next+=.05;node.onended=()=>node.disconnect();
 }
 async function start(channel,getPrefs){stop();const g=generation;readPrefs=getPrefs;setState('connecting');
  try{
   const token=sessionStorage.getItem('rx5-token');if(!token)throw Error('Sign in first.');
   const C=window.AudioContext||window.webkitAudioContext;if(!C||!navigator.mediaDevices?.getUserMedia||!window.isSecureContext)throw Error('This device does not support voice chat.');
   ctx=new C();await ctx.resume();if(g!==generation)return;
   const url=new URL('/rx-voice',location.href);url.protocol=location.protocol==='https:'?'wss:':'ws:';const ws=new WebSocket(url);socket=ws;
   await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Voice connection timed out.')),5000);ws.onopen=()=>ws.send(JSON.stringify({type:'join',channel,token}));ws.onerror=()=>{clearTimeout(timer);reject(Error('Voice connection failed.'));};ws.onclose=()=>{clearTimeout(timer);reject(Error('Voice unavailable for this account or room.'));};ws.onmessage=e=>{try{const m=JSON.parse(e.data);if(m.type==='ready'){clearTimeout(timer);resolve();}else if(m.type==='error'){clearTimeout(timer);reject(Error(m.message));}}catch{}};});
   if(g!==generation)return;
   ws.onclose=()=>{if(socket===ws)stop();};ws.onerror=()=>{if(socket===ws)stop();};ws.onmessage=e=>{try{receive(JSON.parse(e.data));}catch{}};
   const media=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:false},video:false});if(g!==generation){media.getTracks().forEach(t=>t.stop());return;}stream=media;
   if(!ctx||ws.readyState!==1)throw Error('Voice connection ended.');
   source=ctx.createMediaStreamSource(media);processor=ctx.createScriptProcessor(2048,1,1);silent=ctx.createGain();silent.gain.value=0;source.connect(processor);processor.connect(silent);silent.connect(ctx.destination);
   let frame=new Int16Array(800),at=0,acc=0,n=0,phase=0;const rate=ctx.sampleRate;
   processor.onaudioprocess=e=>{if(!ready||socket!==ws||ws.readyState!==1)return;if(sessionStorage.getItem('rx5-token')!==token){stop();return;}const p=prefs();if(p.mode!=='open'&&!pressed){at=0;acc=n=phase=0;return;}const input=e.inputBuffer.getChannelData(0);for(const value of input){acc+=value;n++;phase+=16000;if(phase<rate)continue;phase-=rate;const v=Math.max(-1,Math.min(1,(acc/n)*(Number(p.mic??80)/100)));acc=n=0;frame[at++]=Math.round(v*(v<0?32768:32767));if(at===800){if(ws.bufferedAmount<6400)ws.send(frame.buffer);frame=new Int16Array(800);at=0;}}};
   ready=true;setState('on');refresh();
  }catch(e){if(g===generation){stop();throw e;}}
 }
 window.RXB2Voice={start,stop,refresh,setMuted,syncMuted,get state(){return state;}};
})();
