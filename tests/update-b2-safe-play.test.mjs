import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {createSafePlay} from '../server/b2-safe-play.mjs';import {createFriendParties} from '../server/z5-parties.mjs';import {readFileSync} from 'node:fs';
const fail=(status,message)=>Object.assign(Error(message),{status});
function setup(){const db=new DatabaseSync(':memory:');db.exec("PRAGMA foreign_keys=ON;CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT);INSERT INTO users VALUES(1,'One'),(2,'Two'),(3,'Three');");return {db,s:createSafePlay(db,{fail,clock:()=>123})};}
test('B2 block is bilateral, mute is recipient specific, and preferences persist',()=>{const {db,s}=setup();s.change({id:1},{id:2},'block');assert.equal(s.blocked(1,2),true);assert.equal(s.blocked(2,1),true);assert.equal(s.blocked(1,3),false);s.change({id:1},{id:2},'mute');assert.equal(s.muted(1,2),true);assert.equal(s.muted(2,1),false);const reopened=createSafePlay(db,{fail});assert.equal(reopened.view({id:1}).contacts.length,2);assert.equal(reopened.view({id:2}).contacts.length,0);assert.equal(reopened.view({id:1}).voice.available,false);s.change({id:1},{id:2},'unblock');assert.equal(s.blocked(1,2),false);assert.equal(s.muted(1,2),true);s.change({id:1},{id:2},'unmute');assert.equal(s.muted(1,2),false);db.close();});
test('B2 safety rejects self targets and invalid actions',()=>{const {db,s}=setup();assert.throws(()=>s.change({id:1},{id:1},'block'),{status:400});assert.throws(()=>s.change({id:1},{id:2},'constructor'),{status:400});db.close();});
test('B2 blocking invalidates pending invites and removes blocker from shared party',()=>{const {db,s}=setup();const p=createFriendParties({blocked:(a,b)=>s.blocked(Number(a),Number(b))});p.create(1);p.invite(1,2);s.change({id:2},{id:1},'block');p.onBlock(2,1);assert.equal(p.pending(2),null);assert.throws(()=>p.accept(2),/Invite unavailable/);assert.throws(()=>p.invite(1,2),/Invite unavailable/);s.change({id:2},{id:1},'unblock');p.invite(1,2);p.accept(2);p.invite(1,3);s.change({id:3},{id:2},'block');assert.equal(p.pending(3),null);s.change({id:2},{id:1},'block');p.onBlock(2,1);assert.equal(p.get(2),null);assert.deepEqual(p.get(1).members,['1']);db.close();});
test('B2 wiring uses authenticated report/moderation routes and does not request microphone',()=>{const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');const client=read('server/b2-safe-play.js'),server=read('server/server.mjs'),match=read('server/overdrive.mjs');assert.match(client,/api\('z2\/report'/);assert.match(client,/api\('z2\/admin'/);assert.match(server,/safePlay\.blocked\(user\.id,target\.id\)/);assert.match(match,/p=>canChat\(c\.id,p\.id\)/);assert.doesNotMatch(client,/getUserMedia\(/);});

test('optional voice lock and operator pause persist across instances and reveal no PIN',async()=>{
 const {db}=setup();
 try{
  const {scryptSync}=await import('node:crypto');
  const options={fail,hashSecret:(pin,salt)=>scryptSync(pin,salt,32).toString('hex')};
  const first=createSafePlay(db,options),second=createSafePlay(db,options);
  const player={id:1},admin={id:2,admin:true};
  assert.equal(first.locked(player.id),false);
  await first.changeLock(player,'lock','٥١٦٧٢٩');
  assert.ok(second.locked(player.id));
  assert.doesNotMatch(JSON.stringify(second.view(player)),/516729|٥١٦٧٢٩|salt|digest/);
  await assert.rejects(second.changeLock(player,'unlock','999999'),{status:403});
  await second.changeLock(player,'unlock','516729');assert.equal(first.locked(player.id),false);
  assert.throws(()=>second.setEnabled(player,false),{status:403});
  first.setEnabled(admin,false);assert.equal(second.enabled,false);
  second.setEnabled(admin,true);assert.equal(first.enabled,true);
 }finally{db.close();}
});
