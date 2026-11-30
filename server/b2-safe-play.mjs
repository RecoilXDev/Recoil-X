// B.2 account safety controls. No audio capture or storage.
export function createSafePlay(db,{fail,clock=Date.now}){
 db.exec(`CREATE TABLE IF NOT EXISTS rx_b2_contacts (
 owner INTEGER NOT NULL REFERENCES users(id), target INTEGER NOT NULL REFERENCES users(id),
 kind TEXT NOT NULL CHECK(kind IN ('block','mute')), created INTEGER NOT NULL,
 PRIMARY KEY(owner,target,kind), CHECK(owner<>target));
 CREATE INDEX IF NOT EXISTS rx_b2_contact_target ON rx_b2_contacts(target,kind,owner);`);
 const has=db.prepare('SELECT 1 FROM rx_b2_contacts WHERE owner=? AND target=? AND kind=?');
 const put=db.prepare('INSERT OR IGNORE INTO rx_b2_contacts(owner,target,kind,created) VALUES(?,?,?,?)');
 const del=db.prepare('DELETE FROM rx_b2_contacts WHERE owner=? AND target=? AND kind=?');
 const list=db.prepare('SELECT u.name,c.kind,c.created FROM rx_b2_contacts c JOIN users u ON u.id=c.target WHERE c.owner=? ORDER BY c.created DESC');
 const count=db.prepare('SELECT COUNT(*) AS n FROM rx_b2_contacts WHERE owner=?');
 const blocked=(a,b)=>a!==b&&!!(has.get(a,b,'block')||has.get(b,a,'block'));
 const muted=(listener,sender)=>!!has.get(listener,sender,'mute');
 function view(user){return {contacts:list.all(user.id),voice:{available:false,reason:'Voice beta is disabled pending age assurance, relay infrastructure and device safety testing.'}};}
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
 return {blocked,muted,view,change};
}
