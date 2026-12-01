import assert from 'node:assert/strict';
import {test} from 'node:test';
import {setTimeout as delay} from 'node:timers/promises';
import {localGame,until} from './helpers/b2-voice-game.mjs';
import {voiceTransportAllowed,VOICE_BYTES} from '../server/b2-voice.mjs';

const audio = wire => wire.events.filter(msg=>msg.type==='audio');
const closed = wire => until(()=>wire.ws.readyState===3,'voice close');
const frame = Buffer.alloc(VOICE_BYTES,7);

test('private voice opt-in, membership, privacy, moderation and reconnect over verified WSS',async t=>{
  const g=await localGame(4);t.after(()=>g.close());
  const [a,b,c,admin]=g.accounts;
  const game=await Promise.all(g.accounts.map(g.live));
  await g.voice(a,'party','error');
  await g.friends(a,b);
  game[0].send({type:'host',label:'Private friends match'});await until(()=>game[0].events.some(e=>e.type==='host-ready'),'friends host');
  game[1].send({type:'join',name:a.name});await until(()=>game[1].events.some(e=>e.type==='joined'),'friends join');
  const classicA=await g.voice(a),classicB=await g.voice(b);
  classicA.ws.send(frame);await until(()=>audio(classicB).length,'classic friends party audio');
  game[0].send({type:'leave'});await Promise.all([classicA,classicB].map(closed));
  await g.party(a,b);await g.friends(c,admin);await g.party(c,admin);
  let [alice,bob,other]=await Promise.all([g.voice(a),g.voice(b),g.voice(c)]);
  alice.ws.send(frame);bob.ws.send(frame);
  await until(()=>audio(alice).length&&audio(bob).length,'two-way party audio');
  assert.deepEqual(Object.keys(audio(alice)[0]).sort(),['from','pcm','type']);
  assert.deepEqual(Buffer.from(audio(bob)[0].pcm,'base64'),frame);
  assert.equal(audio(other).length,0);
  await g.api(b,'b2/safety',{action:'mute',name:a.name});
  alice.ws.send(frame);bob.ws.send(frame);await until(()=>audio(alice).length===2,'one-way mute');
  assert.equal(audio(bob).length,1);
  await g.api(b,'b2/safety',{action:'unmute',name:a.name});
  await g.api(a,'b2/voice-lock',{action:'lock',pin:'516729'});await closed(alice);
  await g.voice(a,'party','error');
  await g.api(a,'b2/voice-lock',{action:'unlock',pin:'111111'},403);
  await g.api(a,'b2/voice-lock',{action:'unlock',pin:'516729'});alice=await g.voice(a);
  await g.api(a,'b2/admin/voice',{enabled:false},403);
  await g.api(admin,'b2/admin/voice',{enabled:false});await Promise.all([alice,bob,other].map(closed));
  await g.voice(b,'party','error');await g.api(admin,'b2/admin/voice',{enabled:true});
  [alice,bob]=await Promise.all([g.voice(a),g.voice(b)]);
  await g.api(b,'z2/report',{name:a.name,reason:'Threats: test report'});
  await g.api(c,'z2/report',{name:a.name,reason:'Spam: test report'});
  await g.api(b,'z2/admin',undefined,403);
  const queue=await g.api(admin,'z2/admin');
  assert.equal(queue.reports[0].urgent,1);assert.equal(queue.reports[0].reporter,b.name);
  const resolve={action:'resolve',reportId:queue.reports[0].id,reason:'Reviewed and muted'};
  await g.api(c,'z2/admin/action',resolve,403);
  await g.api(admin,'z2/admin/action',{action:'mute',name:a.name,reason:'Reviewed threat'});
  await closed(alice);await g.voice(a,'party','error');
  await g.api(admin,'z2/admin/action',resolve);
  assert.ok((await g.api(admin,'z2/admin')).reports.find(r=>r.id===resolve.reportId).resolved_at);
  await g.api(admin,'z2/admin/action',{action:'unmute',name:a.name,reason:'Review complete'});
  alice=await g.voice(a);
  await g.api(b,'b2/safety',{action:'block',name:a.name});await Promise.all([alice,bob].map(closed));
  await g.voice(b,'party','error');await g.api(b,'b2/safety',{action:'unblock',name:a.name});
  await g.friends(a,b);
  game[0].send({type:'z2:create',mode:'arena',size:1,password:'test-duel'});
  const room=await until(()=>game[0].events.find(e=>e.type==='z2:lobby'),'private duel');
  game[1].send({type:'z2:join',code:room.code,password:'test-duel'});
  await until(()=>game[1].events.find(e=>e.type==='z2:lobby'),'second duel seat');
  [alice,bob]=await Promise.all([g.voice(a,'duel'),g.voice(b,'duel')]);
  alice.ws.send(frame);bob.ws.send(frame);await until(()=>audio(alice).length&&audio(bob).length,'duel audio');
  await g.voice(c,'duel','error');
  game[1].ws.close();await Promise.all([alice,bob].map(closed));
  await g.voice(b,'duel','error');const rejoined=await g.live(b);
  [alice,bob]=await Promise.all([g.voice(a,'duel'),g.voice(b,'duel')]);
  rejoined.send({type:'z2:leave'});await Promise.all([alice,bob].map(closed));
  await g.voice(b,'duel','error');
  // A rejoined account still needs a current game connection and a fresh voice join.
  await g.api(a,'z5/party',{action:'invite',name:b.name});await g.api(b,'z5/party',{action:'accept'});
  game[0].send({type:'z2:leave'});await until(()=>game[0].events.find(e=>e.type==='z2:left'),'host left');
  alice=await g.voice(a);bob=await g.voice(b);
  await g.api(b,'logout',{});await Promise.all([alice,bob].map(closed));
  await g.voice(b,'party','error');
});

test('ten active players route PCM only to mutual friends on their own 5v5 team',async t=>{
  const g=await localGame(12);t.after(()=>g.close());
  const players=g.accounts.slice(0,10),extra=g.accounts.slice(10);
  const game=await Promise.all(players.map(g.live));
  // All opponents are also friends, so team isolation is actually exercised.
  for(let i=0;i<10;i++)for(let j=i+1;j<10;j++)await g.friends(g.accounts[i],g.accounts[j]);
  await g.party(g.accounts[0],g.accounts[1]);
  const party=await g.voice(g.accounts[0]);
  game[0].send({type:'z2:create',size:5,mode:'arena',password:'test-team',limit:50});
  const room=await until(()=>game[0].events.find(e=>e.type==='z2:lobby'),'team lobby');
  await closed(party);
  for(let i=1;i<10;i++){
    game[i].send({type:'z2:join',code:room.code,password:'test-team'});
    await until(()=>game[i].events.find(e=>e.type==='z2:lobby'),'team seat');
  }
  await g.voice(g.accounts[1],'party','error');
  game[0].send({type:'z2:start'});await until(()=>game.every(p=>p.events.some(e=>e.type==='z2:begin')),'ten-player match');
  const members=game[0].events.findLast(e=>e.type==='z2:lobby').members;
  const teams=new Map(members.map(m=>[m.name,m.team]));
  const peers=await Promise.all(players.map(a=>g.voice(a,'team')));
  // An unrelated private party can enable voice while the ten match seats are occupied.
  await Promise.all(extra.map(g.live));await g.friends(...extra);await g.party(...extra);
  const parallel=await Promise.all(extra.map(a=>g.voice(a)));
  parallel[0].ws.send(frame);await until(()=>audio(parallel[1]).length,'concurrent private party');
  assert.ok(peers.every(p=>audio(p).length===0));
  const received=Array(10).fill(0),timings=[],leaks=[];
  peers.forEach((p,i)=>p.onAudio=msg=>{
    if(teams.get(msg.from)!==teams.get(g.accounts[i].name)||msg.from===g.accounts[i].name)leaks.push(msg.from);
    received[i]++;timings.push(performance.now()-Buffer.from(msg.pcm,'base64').readDoubleLE(0));
  });
  const seconds=Number(process.env.RX_VOICE_LOAD_SECONDS||2);
  assert.ok(Number.isInteger(seconds)&&seconds>=1&&seconds<=600);
  let sent=0;
  const begin=performance.now(),cpu=process.cpuUsage();
  while(performance.now()-begin<seconds*1000){
    const packet=Buffer.alloc(VOICE_BYTES);packet.writeDoubleLE(performance.now(),0);
    peers.forEach(p=>p.ws.send(packet));sent++;await delay(50);
  }
  await until(()=>received.every(n=>n===sent*4),'all teammate deliveries');
  assert.deepEqual(leaks,[]);assert.ok(peers.every(p=>p.ws.readyState===1));
  assert.deepEqual(parallel.map(p=>audio(p).length),[0,1]);
  timings.sort((a,b)=>a-b);const usage=process.cpuUsage(cpu);
  t.diagnostic(JSON.stringify({players:10,seconds,framesSent:sent*10,deliveries:timings.length,
    relayP95ms:+timings[Math.floor(timings.length*.95)].toFixed(1),processCpuMs:Math.round((usage.user+usage.system)/1000)}));
});

test('transport accepts TLS and explicitly trusted termination, with a loopback development exception',()=>{
  const proxies=new Set(['127.0.0.1']),headers={host:'game.example',origin:'https://game.example'};
  const req={headers,socket:{encrypted:true,remoteAddress:'192.0.2.1',localAddress:'192.0.2.2'}};
  assert.equal(voiceTransportAllowed(req,proxies),true);req.socket.encrypted=false;
  assert.equal(voiceTransportAllowed(req,proxies),false);headers['x-forwarded-proto']='https';
  assert.equal(voiceTransportAllowed(req,proxies),false);req.socket.remoteAddress='127.0.0.1';
  assert.equal(voiceTransportAllowed(req,proxies),true);
  headers.origin='https://recoilxdev.github.io';
  assert.equal(voiceTransportAllowed(req,proxies,new Set([headers.origin])),true);
  assert.equal(voiceTransportAllowed(req,proxies,new Set()),false);headers.origin='null';
  assert.equal(voiceTransportAllowed(req,proxies),false);
});
