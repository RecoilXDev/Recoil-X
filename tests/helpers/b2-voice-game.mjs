import assert from 'node:assert/strict';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createHash, randomBytes} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createServer as createTlsServer} from 'node:https';
import {createRequire} from 'node:module';
import {createRecoilServer} from '../../server/server.mjs';

const {Client} = createRequire(new URL('../../server/package.json', import.meta.url))('faye-websocket');

export async function until(read, label) {
  const end = performance.now() + 8000;
  while (performance.now() < end) {
    const value = read();
    if (value) return value;
    await delay(10);
  }
  assert.fail('Timed out waiting for ' + label);
}

// All identities and keys exist only in this disposable local game.
export async function localGame(count) {
  const dir = mkdtempSync(join(tmpdir(),'recoil-b2-')), database = join(dir,'game.sqlite');
  const game = createRecoilServer({database,shield:{maxRss:2**32}});
  const db = new DatabaseSync(database);
  const accounts = Array.from({length:count}, (_, index) => {
    const id = index+1, name = 'VoicePlayer'+id, token = randomBytes(32).toString('hex');
    db.prepare('INSERT INTO users(id,name,handle,salt,secret,admin) VALUES(?,?,?,?,?,?)')
      .run(id,name,name.toLowerCase(),'','',Number(id===count));
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(createHash('sha256').update(token).digest('hex'),id,Date.now()+3600000);
    return {id,name,token};
  });
  db.close();
  game.listen(0,'127.0.0.1'); await once(game,'listening');
  const http = 'http://127.0.0.1:'+game.address().port;
  const key = join(dir,'localhost.key'), certFile = join(dir,'localhost.crt');
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=localhost',
    '-addext','subjectAltName=DNS:localhost,IP:127.0.0.1','-keyout',key,'-out',certFile],{stdio:'ignore'});
  const cert = readFileSync(certFile);
  const tls = createTlsServer({key:readFileSync(key),cert},(req,res)=>game.emit('request',req,res));
  tls.on('upgrade',(...args)=>game.emit('upgrade',...args));
  tls.listen(0,'127.0.0.1'); await once(tls,'listening');
  const origin = 'https://127.0.0.1:'+tls.address().port, wires = new Set();
  async function api(account, path, body, expected=200) {
    const res = await fetch(http+'/rx-api/'+path,{method:body===undefined?'GET':'POST',
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+account.token},body:JSON.stringify(body)});
    const result = await res.json();
    assert.equal(res.status,expected,path+' '+(result.error||''));
    return result;
  }
  async function connect(path, joinMessage, expected) {
    const ws = new Client(origin.replace('https:','wss:')+path,null,{tls:{ca:cert,servername:'localhost'},headers:{Origin:origin}});
    const wire = {ws,events:[],send:data=>ws.send(JSON.stringify(data))};
    wires.add(ws);
    ws.on('message', e => {
      const msg = JSON.parse(e.data);
      if (wire.onAudio && msg.type==='audio') wire.onAudio(msg);
      else if (msg.type!=='z2:state') wire.events.push(msg);
    });
    const opened=once(ws,'open');
    await opened; wire.send(joinMessage);
    await until(()=>wire.events.find(e=>e.type===expected),path+' '+expected);
    return wire;
  }
  const live = a => connect('/rx-live',{type:'auth',token:a.token,compactState:1},'ready');
  const voice = (a,channel='party',expected='ready') => connect('/rx-voice',{type:'join',token:a.token,channel},expected);
  async function friends(a,b) {
    await api(a,'friends',{action:'request',name:b.name});await api(b,'friends',{action:'accept',name:a.name});
  }
  async function party(a,b) {
    await api(a,'z5/party',{action:'create'});await api(a,'z5/party',{action:'invite',name:b.name});await api(b,'z5/party',{action:'accept'});
  }
  async function close() {
    const closed=[];
    for(const ws of wires) if(ws.readyState!==3){closed.push(once(ws,'close'));ws.close();}
    await Promise.all(closed);
    await Promise.all([new Promise(r=>tls.close(r)),new Promise(r=>game.close(r))]);
    rmSync(dir,{recursive:true,force:true});
  }
  return {accounts,api,live,voice,friends,party,http,origin,cert,close};
}
