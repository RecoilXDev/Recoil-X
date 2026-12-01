import test from 'node:test';import assert from 'node:assert/strict';import {EventEmitter} from 'node:events';import {createVoiceRelay,VOICE_BYTES} from '../server/b2-voice.mjs';import {readFileSync} from 'node:fs';
class FakeWS extends EventEmitter{
 static isWebSocket(){return true;}
 constructor(req,socket){super();this.readyState=1;this.sent=[];socket.ws=this;}
 send(v){this.sent.push(JSON.parse(v));}
 close(){if(this.readyState===3)return;this.readyState=3;this.emit('close');}
}
function fixture(){
 let time=0;const connected=new Set([1,2,3]),groups=new Map([[1,'party:1'],[2,'party:1'],[3,'party:2']]),muted=new Set(),blocked=new Set();const users=new Map([[1,{id:1,name:'Alice'}],[2,{id:2,name:'Bob'}],[3,{id:3,name:'Carol'}],[4,{id:4,name:'Unknown'}]]);
 const relay=createVoiceRelay({authenticate:token=>{const user=users.get(Number(token));if(!user)throw Error('auth');return user;},eligible:u=>connected.has(u.id),group:(id,channel)=>channel==='party'?groups.get(id):null,canHear:(a,b)=>!muted.has(b+':'+a)&&!blocked.has([a,b].sort().join(':')),WebSocket:FakeWS,originOk:()=>true,allowed:()=>true,clock:()=>time});
 function connect(id,channel='party'){const sock={destroyed:false,writableLength:0,destroy(){this.destroyed=true;this.ws?.close();}};relay.upgrade({socket:{remoteAddress:'test'}},sock,null);sock.ws.emit('message',{data:JSON.stringify({type:'join',channel,token:String(id)})});return sock.ws;}
 const frame=Buffer.alloc(VOICE_BYTES,7);const send=ws=>ws.emit('message',{data:frame});const received=ws=>ws.sent.filter(x=>x.type==='audio');
 return {relay,connect,send,received,groups,muted,blocked,connected,advance:v=>time+=v};
}
test('real audio payload routes only to opted-in same-channel peers, with server-side mute and block',()=>{const f=fixture();try{const a=f.connect(1),b=f.connect(2),c=f.connect(3),d=f.connect(4);assert.equal(a.sent[0].type,'ready');assert.equal(d.sent[0].type,'error');f.send(a);assert.equal(f.received(b).length,1);assert.equal(Buffer.from(f.received(b)[0].pcm,'base64').length,VOICE_BYTES);assert.equal(f.received(c).length,0);f.muted.add('2:1');f.send(a);assert.equal(f.received(b).length,1);f.send(b);assert.equal(f.received(a).length,1);f.muted.clear();f.blocked.add('1:2');f.send(a);f.send(b);assert.equal(f.received(b).length,1);assert.equal(f.received(a).length,1);}finally{f.relay.close();}});
test('voice drops oversized frames, rate limits, and stops on room change or revocation',()=>{const f=fixture();try{const a=f.connect(1),b=f.connect(2);a.emit('message',{data:Buffer.alloc(VOICE_BYTES+1)});assert.equal(f.received(b).length,0);for(let i=0;i<40;i++)f.send(a);assert.equal(f.received(b).length,23);f.advance(1000);f.send(a);assert.equal(f.received(b).length,24);f.groups.set(1,'party:2');f.send(a);assert.equal(a.readyState,3);f.connected.delete(2);f.send(b);assert.equal(b.readyState,3);}finally{f.relay.close();}});
test('deployment verifies the actual B2 script order and assets',()=>{const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');const wf=read('.github/workflows/deploy-alwaysdata.yml'),server=read('server/server.mjs'),client=read('server/b2-voice.js');assert.match(wf,/'b2-voice','b2-safe-play'\]\.map/);assert.match(server,/<script src="\/b2-voice.js" defer><\/script><script src="\/b2-safe-play.js"/);assert.match(client,/getUserMedia/);assert.match(client,/gain\.gain\.value=volume/);assert.match(server,/RX_VOICE_ENABLED/);assert.doesNotMatch(server,/RX_VOICE_APPROVED_ADULTS/);assert.match(server,/canHear:\(a,b\)=>isFriend\(a,b\)&&!safePlay\.muted\(b,a\)/);});

test('native and Pages clients use only the game origin that issued the current login',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const start=html.indexOf('const b2OnPages'),end=html.indexOf('async function z1Fetch',start);
 const session=new Function('location','window','z1Account','z1Token','z1ApiRoot','z1ServerRoot',html.slice(start,end)+'return window.RXB2Session;');
 const pages='https://recoilxdev.github.io',game='https://recoil-x.alwaysdata.net';
 for(const origin of [pages,game]){
  const active=session({origin},{},{id:1},'session',game,s=>s);
  assert.equal(active.origin,game);assert.equal(active.token(),'session');
  assert.equal(session({origin},{},{id:1},'session','https://other.example',s=>s).token(),'');
  assert.equal(session({origin},{},null,'session',game,s=>s).token(),'');
 }
});
