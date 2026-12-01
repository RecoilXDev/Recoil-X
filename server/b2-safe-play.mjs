import {randomBytes, timingSafeEqual} from 'node:crypto';

// B.2 account safety controls. No audio capture or storage.
export function createSafePlay(db,{fail,clock=Date.now,hashSecret}){
 db.exec(`CREATE TABLE IF NOT EXISTS rx_b2_contacts (
 owner INTEGER NOT NULL REFERENCES users(id), target INTEGER NOT NULL REFERENCES users(id),
 kind TEXT NOT NULL CHECK(kind IN ('block','mute')), created INTEGER NOT NULL,
 PRIMARY KEY(owner,target,kind), CHECK(owner<>target));
 CREATE INDEX IF NOT EXISTS rx_b2_contact_target ON rx_b2_contacts(target,kind,owner);
 CREATE TABLE IF NOT EXISTS rx_b2_voice_settings (id INTEGER PRIMARY KEY CHECK(id=1), enabled INTEGER NOT NULL);
 INSERT OR IGNORE INTO rx_b2_voice_settings VALUES(1,1);
 CREATE TABLE IF NOT EXISTS rx_b2_voice_locks (
 account INTEGER PRIMARY KEY REFERENCES users(id), salt TEXT NOT NULL, digest TEXT NOT NULL);`);
 const has=db.prepare('SELECT 1 FROM rx_b2_contacts WHERE owner=? AND target=? AND kind=?');
 const put=db.prepare('INSERT OR IGNORE INTO rx_b2_contacts(owner,target,kind,created) VALUES(?,?,?,?)');
 const del=db.prepare('DELETE FROM rx_b2_contacts WHERE owner=? AND target=? AND kind=?');
 const list=db.prepare('SELECT u.name,c.kind,c.created FROM rx_b2_contacts c JOIN users u ON u.id=c.target WHERE c.owner=? ORDER BY c.created DESC');
 const count=db.prepare('SELECT COUNT(*) AS n FROM rx_b2_contacts WHERE owner=?');
 const blocked=(a,b)=>a!==b&&!!(has.get(a,b,'block')||has.get(b,a,'block'));
 const muted=(listener,sender)=>!!has.get(listener,sender,'mute');
 function view(user){return {contacts:list.all(user.id),voice:{available:false,reason:'Voice status requires an active authenticated game connection.'}};}
 function change(user,target,action){
  if(!target||target.id===user.id)throw fail(400,'Choose another player.');
  const kinds={block:'block',unblock:'block',mute:'mute',unmute:'mute'};
  const kind=kinds[action];if(!Object.hasOwn(kinds,action))throw fail(400,'Choose a safety action.');
  if(action==='block'||action==='mute'){
   if(!has.get(user.id,target.id,kind)&&count.get(user.id).n>=500)throw fail(409,'Safety list is full.');
   put.run(user.id,target.id,kind,clock());
  }else del.run(user.id,target.id,kind);
  return view(user);
 }
 const lock = db.prepare('SELECT salt,digest FROM rx_b2_voice_locks WHERE account=?');
 const readSetting = db.prepare('SELECT enabled FROM rx_b2_voice_settings WHERE id=1');
 const locked = id => !!lock.get(id);
 function setEnabled(user, value) {
  if (!user.admin) throw fail(403,'Administrator access required.');
  if (typeof value !== 'boolean') throw fail(400,'Choose a voice setting.');
  db.prepare('UPDATE rx_b2_voice_settings SET enabled=? WHERE id=1').run(+value);
 }
 async function changeLock(user, action, pin) {
  if (typeof pin === 'string') pin = pin.replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) & 15));
  if (!['lock','unlock'].includes(action) || typeof pin !== 'string' || !/^\d{6,12}$/.test(pin))
   throw fail(400,'Use a PIN of 6–12 digits.');
  const row = lock.get(user.id);
  if ((action === 'lock') === !!row) throw fail(409,'Voice lock has changed. Refresh and try again.');
  const salt = row?.salt ?? randomBytes(16).toString('hex');
  const digest = await hashSecret(pin, salt);
  if (action === 'lock') {
   const saved = db.prepare('INSERT OR IGNORE INTO rx_b2_voice_locks VALUES(?,?,?)').run(user.id,salt,digest);
   if (!saved.changes) throw fail(409,'Voice is already locked.');
  } else {
   if (!timingSafeEqual(Buffer.from(row.digest,'hex'),Buffer.from(digest,'hex'))) throw fail(403,'Incorrect voice PIN.');
   const removed = db.prepare('DELETE FROM rx_b2_voice_locks WHERE account=? AND salt=?').run(user.id,salt);
   if (!removed.changes) throw fail(409,'Voice lock has changed. Refresh and try again.');
  }
 }
 return {blocked,muted,view,change,locked,changeLock,setEnabled,get enabled(){return !!readSetting.get().enabled;}};
}
