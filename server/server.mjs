import { createServer } from 'node:http';
import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { existsSync, readFileSync, createReadStream, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { backupBeforeMigration, migrateOverdrive, overdriveStore } from './overdrive-store.mjs';
import { migrateMissions, missionStore } from './mission-store.mjs';
import { createOverdrive } from './overdrive.mjs';
import { createAdminPatch } from './admin-patch.mjs';
import { createZ5Core, migrateZ5, migrateZ5ClanWars } from './z5-core.mjs';
import { createZ5Economy, migrateZ5Economy } from './z5-economy.mjs';
import { createZ5Challenges, migrateZ5Challenges } from './z5-challenges.mjs';
import { createZ5Operations } from './z5-operations.mjs';
import { startZ5Backups } from './z5-backups.mjs';
import { createZ5Expansion } from './z5-expansion.mjs';
import {createSafePlay} from './b2-safe-play.mjs';
import {createVoiceRelay, VOICE_CHANNELS, voiceTransportAllowed} from './b2-voice.mjs';
import {createAccountSessions,createDeliveryPolicy} from './a-foundation.mjs';
import {createServerShield} from './a-server-shield.mjs';
import {createCitySessions} from './a1-city-sessions.mjs';
import {createAProgression,SEASON_START,SEASON_END,seasonState} from './a-progression.mjs';
import {createCurator} from './a-curator.mjs';
import {createCuratorRooms} from './a-curator-rooms.mjs';
import {curatorField} from './a-curator-fps.mjs';

const WebSocket = createRequire(import.meta.url)('faye-websocket');
const derive = promisify(scrypt);
const sessionAge = 14 * 24 * 3600 * 1000;
const userPattern = /^[\p{L}\p{N}_-]{3,18}$/u;
const hashToken = token => createHash('sha256').update(token).digest('hex');
const canonical = value => typeof value === 'string' ? value.trim().normalize('NFKC').toLowerCase() : '';
const sqlTime = () => Date.now();
const dummySalt = randomBytes(16).toString('hex');
const fail = (status, message) => Object.assign(new Error(message), { status });
const offlineAssets = new Map([
  ['/manifest.webmanifest','application/manifest+json'], ['/sw.js','text/javascript; charset=utf-8'],
  ['/recoil-icon-192.png','image/png'], ['/recoil-icon-512.png','image/png']
]);

const cityAssets = new Map([
  ['/server/recoil-city-world.js', 'text/javascript; charset=utf-8'],
  ['/server/recoil-city-view.js', 'text/javascript; charset=utf-8'],
  ['/server/recoil-city-radio.js', 'text/javascript; charset=utf-8'],
  ['/server/city-radio/tracks.json', 'application/json; charset=utf-8'],
  ['/server/recoil-city.js', 'text/javascript; charset=utf-8'],
  ['/server/recoil-city-cover.webp', 'image/webp'],
  ['/server/b-coastal-reference.webp', 'image/webp'],
  ['/server/b-coastal-hd.avif', 'image/avif'],
  ['/server/b-theme-aero.svg', 'image/svg+xml; charset=utf-8'],
  ['/server/b-theme-sand.svg', 'image/svg+xml; charset=utf-8'],
  ['/server/b-theme-zone90.svg', 'image/svg+xml; charset=utf-8'],
  ['/server/b-theme-metro.svg', 'image/svg+xml; charset=utf-8'],
  ['/server/b-theme-midnight.svg', 'image/svg+xml; charset=utf-8'],
  ['/server/b-theme-aurora.svg', 'image/svg+xml; charset=utf-8'],
  ['/server/b-theme-cyber.svg', 'image/svg+xml; charset=utf-8'],
  ['/server/b-theme-golden.svg', 'image/svg+xml; charset=utf-8']
]);

const radioRoot = '/server/city-radio/';
const radioFiles = new Set(JSON.parse(readFileSync(new URL('./city-radio/tracks.json', import.meta.url), 'utf8')).map(track => radioRoot + track.file));
function serveRecording(req, res, path) {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
  const source = new URL(path.slice('/server/'.length), import.meta.url);
  const size = statSync(source).size;
  const headers = {'Content-Type':'audio/mpeg','Accept-Ranges':'bytes','Cache-Control':'public, max-age=86400'};
  let start = 0, end = size - 1, code = 200;
  if (req.headers.range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
    if (match && (match[1] || match[2])) {
      start = match[1] ? Number(match[1]) : Math.max(0,size-Number(match[2]));
      end = match[1] && match[2] ? Math.min(size-1, Number(match[2])) : size-1;
    } else start = size;
    if (!Number.isSafeInteger(start) || start >= size || end < start) {
      res.writeHead(416,{...headers,'Content-Range':'bytes */'+size}).end(); return;
    }
    code = 206; headers['Content-Range'] = 'bytes '+start+'-'+end+'/'+size;
  }
  res.writeHead(code,{...headers,'Content-Length':end-start+1});
  if (req.method === 'HEAD') { res.end(); return; }
  const stream = createReadStream(source,{start,end});
  res.on('close',()=>stream.destroy());stream.on('error',()=>res.destroy());stream.pipe(res);
}
function roomPair(a, b) {
  return a < b ? [a, b] : [b, a];
}

function openDb(filename) {
  const db = new DatabaseSync(filename);
  db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA foreign_keys=ON;
    PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, handle TEXT NOT NULL UNIQUE,
      salt TEXT NOT NULL, secret TEXT NOT NULL, admin INTEGER NOT NULL DEFAULT 0,
      banned INTEGER NOT NULL DEFAULT 0, joins INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY, account INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires);
    CREATE TABLE IF NOT EXISTS friends (
      lo INTEGER NOT NULL REFERENCES users(id), hi INTEGER NOT NULL REFERENCES users(id),
      requester INTEGER NOT NULL REFERENCES users(id), accepted INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (lo,hi)
    );
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY, lo INTEGER NOT NULL, hi INTEGER NOT NULL, sender INTEGER NOT NULL REFERENCES users(id),
      body TEXT NOT NULL, sent INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS message_history ON messages(lo,hi,id);
  `);
  return db;
}

async function readJson(req) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || ''))
    throw fail(415, 'Use JSON.');
  let text = '';
  for await (const part of req) {
    text += part;
    if (Buffer.byteLength(text) > 8192) throw fail(413, 'The request is too large.');
  }
  try {
    const data = JSON.parse(text);
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error();
    return data;
  } catch {
    throw fail(400, 'Invalid request.');
  }
}

const windowLimits = new Map();
function allowed(key, count, duration) {
  const now = sqlTime();
  let item = windowLimits.get(key);
  if (!item || item.until < now) {
    if(!item&&windowLimits.size>=50000)return false;
    item = { count: 0, until: now + duration };
    windowLimits.set(key, item);
  }
  item.count++;
  return item.count <= count;
}

async function passwordHash(password, salt) {
  return (await derive(password, Buffer.from(salt, 'hex'), 64, {
    N: 1 << 17, r: 8, p: 1, maxmem: 160 * 1024 * 1024
  })).toString('hex');
}

export function createRecoilServer(options = {}) {
  const filename = options.database ?? 'recoil-x.sqlite';
  const existing = filename !== ':memory:' && existsSync(filename);
  const db = openDb(filename);
  try {
    const hasTable=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?");
    if(existing&&hasTable.get('rx5_clan_wars')&&!hasTable.get('rx_a_progress')){
      backupBeforeMigration(db,filename,'update-a-b6');
    }
    const upgraded=migrateOverdrive(db,filename,existing);
    // One consistent backup covers every migration in this startup.
    // Keep the legacy one-backup-per-startup migration invariant.
    const needMission=!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='rx_mission_save'").get();
    migrateMissions(db,filename,existing&&!upgraded);
    // Previous migration already backed up this database, if needed.
    const hadZ5=!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='rx5_version'").get();
    migrateZ5(db,filename,existing&&!upgraded&&!needMission);
    const hadEconomy=!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='rx5_economy_version'").get();
    migrateZ5Economy(db,filename,existing&&!upgraded&&!needMission&&hadZ5);
    migrateZ5Challenges(db,filename,existing&&!upgraded&&!needMission&&hadZ5&&hadEconomy);
    migrateZ5ClanWars(db,filename,existing&&!upgraded&&!needMission&&hadZ5&&hadEconomy);
  }
  catch(error) {db.close();throw error;}
  const origins = new Set(options.origins ?? []);
  const htmlPath = options.html ?? new URL('../index.html', import.meta.url);
  const assetDirectory=dirname(htmlPath instanceof URL?fileURLToPath(htmlPath):htmlPath);
  const clients = new Map(), rooms = new Map();
  const citySessions=createCitySessions({fail,clock:sqlTime});
  const delivery=createDeliveryPolicy();
  const shield=createServerShield(db,options.shield);
  const beta=options.beta===true;
  const progression=createAProgression(db);
  const curator=createCurator(db,fail);
  const curatorRooms=createCuratorRooms(fail);
  progression.finalize();
  const accountSessions=createAccountSessions(db,{disconnect:(id,keep)=>{
    const active=clients.get(id);
    if(active&&active.tokenHash!==keep)cutConnection(active,'Session revoked from account settings.');
  }});
  let expansion;
  let lastExpiry = 0;
  const overdriveData = overdriveStore(db,fail);
  const safePlay=createSafePlay(db,{fail,hashSecret:(pin,salt)=>shield.hashJob(()=>passwordHash(pin,salt))});
  const missions = missionStore(db,fail);
  const adminPatch = createAdminPatch(db,fail,()=>clients.size);
  const z5 = createZ5Core(db);
  const economy = createZ5Economy(db);
  const challenges = createZ5Challenges(db);
  const overdrive = createOverdrive({
    client:id=>clients.get(id),send,store:overdriveData,fail,allowed,leaveLegacy:leave,cleanChat,canChat:(from,to)=>!safePlay.blocked(from,to)&&!safePlay.muted(to,from),
    clanOf:id=>z5.clanFor(id),
    displayTitle:progression.displayTitle,
    loadDawnEquipment:id=>economy.dawnEquipment({id}),
    loadCuratorField:(user,id)=>curatorField(curator.list(user).projects.find(p=>p.id===id)||curator.shared(id).project),
    canSendSnapshot:connection=>delivery.allowSnapshot(connection),
    loadEvolutionLevels:ids=>expansion?.loadEvolutionLevels(ids)??new Map(),
    onLiveStart:e=>expansion?.onStart(e),
    onLiveInput:(...args)=>expansion?.onInput(...args),
    onLiveRejected:(...args)=>{try{expansion?.onRejectedInput(...args);}catch(error){console.error('Input evidence write failed',error.message);}},
    onLiveFrame:e=>expansion?.onFrame(e),
    onLiveEnd:(...args)=>expansion?.onEnd(...args),
    onSettled:(result,now)=>{try{economy.onMatchSettled(result,now);}finally{try{challenges.onMatchSettled(result,now);}finally{try{z5.recordClanWar(result,now);}finally{progression.settle(result,now);}}}}
  });

  const operations = createZ5Operations(db,{online:()=>clients.size,roomStats:()=>overdrive.statistics()});
  const backups = startZ5Backups(db,filename);
  const st = sql => db.prepare(sql);
  const byName = st('SELECT * FROM users WHERE handle=?');
  const byId = st('SELECT * FROM users WHERE id=?');
  const findFriend = st('SELECT requester,accepted FROM friends WHERE lo=? AND hi=?');
  const session = st(`SELECT u.*,s.expires,s.token_hash FROM sessions s JOIN users u ON s.account=u.id
    WHERE s.token_hash=? AND s.expires>?`);
  expansion=createZ5Expansion({db,fail,allowed,clients,isFriend:(a,b)=>isFriend(a,b),blocked:(a,b)=>safePlay.blocked(Number(a),Number(b)),contact,overdrive,byId,byName,
    canonical,passwordHash:(...args)=>shield.hashJob(()=>passwordHash(...args)),send,cutConnection});
  const roster = st(`SELECT u.id,u.name,u.joins,u.banned,f.accepted,f.requester
    FROM friends f JOIN users u ON u.id=CASE WHEN f.lo=? THEN f.hi ELSE f.lo END WHERE f.lo=? OR f.hi=? ORDER BY u.handle`);

  function originOk(req) {
    const origin = req.headers.origin, host = req.headers.host;
    return !origin || origin === 'null' || origins.has(origin) ||
      origin === 'https://' + host || origin === 'http://' + host;
  }

  function cors(req, res) {
    res.setHeader('Vary', 'Origin');
    if (req.headers.origin && originOk(req)) res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if(req.headers['access-control-request-private-network']==='true'&&originOk(req))
      res.setHeader('Access-Control-Allow-Private-Network','true');
  }

  function authenticate(token) {
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) throw fail(401, 'Sign in first.');
    const user = session.get(hashToken(token), sqlTime());
    if (!user) throw fail(401, 'Sign in again.');
    verifyBan(user);
    return user;
  }

  function verifyBan(user) {
    const ban=overdriveData.activeBan(user.id,sqlTime());
    if (user.banned || ban) {
      const end=ban?.until ? ' until '+new Date(ban.until).toISOString() : '';
      throw fail(403,'This account is banned'+end+'.'+(ban?.reason?' '+ban.reason:''));
    }
  }

  const profile = user => ({ id:user.id, name:user.name, admin:!!user.admin, joins:!!user.joins });
  const isFriend = (a,b) => !safePlay.blocked(a,b)&&!!findFriend.get(...roomPair(a,b))?.accepted;
  // All signed-in accounts may opt into private friend voice; server-wide emergency off switch.
  const voiceEnabled=options.voiceEnabled??(process.env.RX_VOICE_ENABLED!=='0');
  const voiceEligible = user => voiceEnabled && safePlay.enabled && clients.get(user.id)?.tokenHash === user.token_hash &&
    !safePlay.locked(user.id) && !overdriveData.muted(user.id,sqlTime());
  function voiceGroup(id, channel) {
    const client = clients.get(id);
    if (!client) return null;
    const friendPresent = other => clients.has(other) && isFriend(id, other);
    if (channel !== 'party') return overdrive.voiceGroup(id, channel, friendPresent);
    // Switching to an arena requires a new opt-in to the relevant duel or team.
    if (overdrive.inRoom(id)) return null;
    if (client.room != null) {
      const room = rooms.get(client.room);
      if (!room?.members.has(id)) return null;
      for (const other of room.members)
        if (other !== id && friendPresent(other)) return 'friends-room:' + room.host;
      return null;
    }
    const party = expansion.partyFor(id);
    const shared = party?.members.some(member => {
      const other = Number(member);
      return other !== id && clients.get(other)?.room === client.room && !overdrive.inRoom(other) && friendPresent(other);
    });
    return shared ? 'party:' + party.id : null;
  }
  const trustedVoiceProxies = new Set(['127.0.0.1','::1','::ffff:127.0.0.1',
    ...(process.env.RX_VOICE_TLS_PROXIES || '').split(',').map(ip=>ip.trim()).filter(Boolean)]);
  const voice = createVoiceRelay({authenticate,eligible:voiceEligible,group:voiceGroup,
    canHear:(a,b)=>isFriend(a,b)&&!safePlay.muted(b,a),WebSocket,
    originOk:req=>voiceTransportAllowed(req,trustedVoiceProxies,origins),allowed,maxConnections:options.shield?.maxPlayers ?? 40});
  function safetyView(user) {
    const available = voiceEligible(user);
    return {...safePlay.view(user),accountId:user.id,voice:{available, locked:safePlay.locked(user.id),
      channels:available ? [...VOICE_CHANNELS].filter(channel=>voiceGroup(user.id,channel)) : [],
      ...(user.admin ? {serverEnabled:safePlay.enabled, operatorEnabled:voiceEnabled} : {})}};
  }
  function contact(user, name) {
    const row = byName.get(canonical(name));
    if (!row || row.id === user.id || overdriveData.banned(row.id,sqlTime())) throw fail(404, 'Player is unavailable.');
    return row;
  }

  function send(client, event) {
    if (client?.socket.readyState !== 1) return;
    const transport=client.transport;
    const replaceable=event.type==='z2:state'||(event.type==='relay'&&
      (event.packet?.t==='pos'||(event.packet?.t==='z1-frame'&&event.packet.phase==='playing')));
    if(transport.destroyed)return;
    // Hard backlog guard must precede the replaceable-state early return.
    if(transport.writableLength>=400000){transport.destroy();return;}
    if(replaceable&&(transport.writableNeedDrain||transport.writableLength>=8192))return;
    const payload=JSON.stringify(event);
    client.socket.send(payload);
    if(event.type==='z2:state')delivery.sent(client,Buffer.byteLength(payload));
  }
  function refresh(userId) { send(clients.get(userId), { type:'refresh' }); }

  function leave(client, reason = 'left') {
    const host = client.room;
    if (!host) return;
    client.room = null;
    const room = rooms.get(host);
    if (!room) return;
    if (room.host === client.id) {
      rooms.delete(host);
      for (const id of room.members) {
        if (id === host) continue;
        const member = clients.get(id);
        if (member) member.room = null;
        send(member, { type:'room-closed', reason });
      }
      return;
    }
    room.members.delete(client.id);
    send(clients.get(host), { type:'member-left', user:client.id });
  }

  function cutConnection(client, message) {
    if (!client) return;
    if (clients.get(client.id) === client) voice.disconnect(client.id);
    leave(client, message);
    overdrive.disconnect(client);
    send(client, { type:'account-closed', message });
    if (clients.get(client.id) === client) clients.delete(client.id);
    client.socket.close(1000, 'Session ended');
  }

  async function credentials(req, body, signup) {
    const ip = req.socket.remoteAddress || '';
    if (!allowed('auth-ip:'+ip, 16, 60000)){shield.note('auth-ip-rate-limit');throw fail(429, 'Wait a minute before trying again.');}
    const name = typeof body.name === 'string' ? body.name.trim().normalize('NFKC') : '';
    const handle = canonical(name);
    const password = typeof body.password === 'string' ? body.password : '';
    if (!userPattern.test(name) || password.length > 128 || password.length < (signup ? 10 : 1))
      throw fail(400, signup ? 'Use 3–18 letters, numbers, hyphens or underscores and a password of at least 10 characters.' : 'Enter your account name and password.');
    if (!allowed('auth-name:'+handle, 9, 60000)){shield.note('auth-name-rate-limit');throw fail(429, 'Wait a minute before trying again.');}
    let account = byName.get(handle);
    if (signup && account) throw fail(409, 'That account name is already taken.');
    const salt = signup ? randomBytes(16).toString('hex') : account?.salt || dummySalt;
    const secret=await shield.hashJob(()=>passwordHash(password,salt));
    if (signup) {
      try { st('INSERT INTO users(name,handle,salt,secret) VALUES(?,?,?,?)').run(name,handle,salt,secret); }
      catch (error) {
        if (byName.get(handle)) throw fail(409, 'That account name is already taken.');
        throw error;
      }
      account = byName.get(handle);
    } else if (!account || !timingSafeEqual(Buffer.from(secret,'hex'),Buffer.from(account.secret,'hex'))) {
      throw fail(401, 'Account name or password is incorrect.');
    }
    // Password changes and bans may have occurred during asynchronous hashing.
    const latest=byId.get(account.id);
    if(!latest||latest.salt!==account.salt||latest.secret!==account.secret)throw fail(401,'Account name or password is incorrect.');
    account=latest;verifyBan(account);
    const token = randomBytes(32).toString('hex');
    st('INSERT INTO sessions(token_hash,account,expires) VALUES (?,?,?)').run(hashToken(token),account.id,sqlTime()+sessionAge);
    return { token, user:profile(account) };
  }

  function directMessage(from, target, raw) {
    if (overdriveData.muted(from.id,sqlTime())) throw fail(403,'Your chat is muted.');
    if (!isFriend(from.id, target.id)) throw fail(403, 'Chat opens after the friend request is accepted.');
    const body = cleanChat(raw);
    if (!allowed('dm:'+from.id,12,10000)) throw fail(429, 'You are sending messages too quickly.');
    const [lo,hi] = roomPair(from.id,target.id), sent = sqlTime();
    const result = st('INSERT INTO messages (lo,hi,sender,body,sent) VALUES (?,?,?,?,?)').run(lo,hi,from.id,body,sent);
    st(`DELETE FROM messages WHERE lo=? AND hi=? AND id < (
      SELECT id FROM messages WHERE lo=? AND hi=? ORDER BY id DESC LIMIT 1 OFFSET 199
    )`).run(lo,hi,lo,hi);
    const message = { id:Number(result.lastInsertRowid), from:from.name, to:target.name, body, sent };
    if(!safePlay.muted(target.id,from.id))send(clients.get(target.id),{type:'dm',message});
    return { message };
  }

  function cleanChat(raw) {
    const body = typeof raw === 'string' ? raw.replace(/[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g,' ').trim() : '';
    if (!body || body.length > 240) throw fail(400, 'Write a message of 1–240 characters.');
    return body;
  }

  function doFriend(user, body) {
    const target = contact(user,body.name);
    const [lo,hi] = roomPair(user.id,target.id), current = findFriend.get(lo,hi);
    if(body.action!=='remove'&&safePlay.blocked(user.id,target.id))throw fail(403,'Player is unavailable.');
    if (body.action === 'remove') {
      st('DELETE FROM friends WHERE lo=? AND hi=?').run(lo,hi);
      const a = clients.get(user.id), b = clients.get(target.id);
      for (const [guest,host] of [[a,target.id],[b,user.id]]) {
        if (guest?.room!==host) continue;
        leave(guest);
        send(guest,{type:'room-closed',reason:'You must be friends to stay in this party.'});
      }
    } else if (body.action === 'accept') {
      if (!current || current.requester === user.id) throw fail(409,'There is no incoming friend request.');
      st('UPDATE friends SET accepted=1 WHERE lo=? AND hi=?').run(lo,hi);
    } else if (body.action === 'request') {
      if (current && current.requester === target.id)
        st('UPDATE friends SET accepted=1 WHERE lo=? AND hi=?').run(lo,hi);
      else if (!current) {
        if (roster.all(user.id,user.id,user.id).length >= 200 || roster.all(target.id,target.id,target.id).length >= 200)
          throw fail(409,'The friends list is full.');
        st('INSERT INTO friends(lo,hi,requester) VALUES(?,?,?)').run(lo,hi,user.id);
      }
    } else throw fail(400,'Choose a friend action.');
    if (body.action === 'remove') voice.revalidate();
    refresh(user.id);refresh(target.id);
    return { ok:true };
  }

  function moderate(user, body) {
    const now=sqlTime();
    const result=overdriveData.moderation(user,body,now);
    if (result.action === 'mute') voice.disconnect(result.id);
    if (['tempban','ban'].includes(result.action)){st('DELETE FROM sessions WHERE account=?').run(result.id);shield.leaveQueue({id:result.id});curatorRooms.leave({id:result.id});}
    if (['kick','tempban','ban'].includes(result.action)) {
      const message=result.action==='kick'?'An administrator removed you from the server.':'This account is banned.';
      overdrive.drop(result.id,now,message);
      cutConnection(clients.get(result.id),message);
    }
    return result;
  }

  function shieldBatch(user,body){
    if(!user.admin)throw fail(403,'Administrator access required.');
    if(!Array.isArray(body.names)||body.names.length<1||body.names.length>10||!['ban','unban'].includes(body.action))throw fail(400,'Choose 1–10 accounts and ban or unban.');
    if(body.names.some(n=>typeof n!=='string'||!userPattern.test(n)))throw fail(400,'Invalid account name.');
    const handles=[...new Set(body.names.map(canonical))];
    const targets=handles.map(h=>byName.get(h));
    if(targets.some(t=>!t||t.admin||t.id===user.id))throw fail(400,'Every target must exist and be a non-admin account.');
    const names=targets.map(t=>t.name),confirmation=body.action.toUpperCase()+' '+names.length+' ACCOUNTS';
    if(body.preview===true)return {names,confirmation};
    if(body.confirmation!==confirmation||typeof body.reason!=='string'||body.reason.trim().length<5||body.reason.length>160)throw fail(400,'Confirm the exact action and provide a reason.');
    const results=[];
    for(const name of names){try{moderate(user,{name,action:body.action,reason:body.reason.trim()});results.push({name,ok:true});}
      catch(e){results.push({name,ok:false,error:e.status?e.message:'Moderation failed.'});}}
    shield.note('batch-'+body.action,user.id);return {results};
  }

  async function endpoint(req, path) {
    if ((path === '/register' || path === '/login') && req.method === 'POST')
      return credentials(req,await readJson(req),path === '/register');
    if (path === '/recovery/reset' && req.method === 'POST')
      return expansion.reset(req,await readJson(req));
    const token = req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : undefined;
    const body = req.method === 'POST' ? await readJson(req) : null;
    const user = authenticate(token);
    if(!allowed('a-http:'+user.id,240,60000))throw fail(429,'Too many requests. Retry shortly.');
    if (req.method === 'GET') {
      if(path==='/a/shield/queue')return shield.queueStatus(user,clients.size);
      if(path==='/a/curator/discover')return curator.discover();
      if(path==='/a/curator/review')return curator.pending(user);
      if(path==='/a/curator/room')return curatorRooms.state(user);
      if(path==='/a/curator/list')return {...curator.list(user),activeRoom:curatorRooms.state(user,true)};
      if(path==='/a/curator/shared')return curator.shared(new URL(req.url,'http://localhost').searchParams.get('id'));
      if(path==='/a/season/pass')return progression.passView(user);
      if(path==='/a/season/cosmetics')return {equipment:economy.dawnEquipment(user)};
      if(path==='/a/progression')return progression.view(user);
      if(path==='/a/season/kills')return progression.killsBoard(user);
      if(path==='/a/season/reward')return {reward:progression.reward(user)};
      if(path==='/a/community')return progression.board();
      if(path==='/a/community/cup')return progression.weeklyCup(user);
      if(path==='/a/shield')return shield.status(clients.size);
      if(path==='/a/admin/shield')return shield.inspect(user,clients.size);
      if (['/z5/party','/z5/evolutions','/z5/spectate','/z5/spectate/frame','/z5/anti-cheat/review'].includes(path))
        return expansion.get(user,path,req);
      if (path === '/z5/rooms') {
        const params=new URL(req.url,'http://localhost').searchParams;
        const size=params.has('size')?Number(params.get('size')):null;
        if(size!==null&&(!Number.isInteger(size)||size<1||size>5))throw fail(400,'Invalid team size filter.');
        return {rooms:overdrive.browse({mode:params.get('mode')||'',size})};
      }
      if (path === '/z5/matches') return operations.recent(user);
      if (path.startsWith('/z5/matches/')) return operations.details(user,path.slice('/z5/matches/'.length));
      if (path === '/z5/diagnostics') return operations.diagnostics();
      if (path === '/z5/admin/health') return operations.health(user);
      if (path === '/z5/economy') return economy.view(user);
      if (path === '/z5/challenges') return challenges.board(user);
      if (path === '/z5/status') return z5.status(user);
      if (path === '/z5/clan') return z5.clan(user);
       if (path === '/z5/clan/wars') return z5.clanWars(user);
      if (path === '/z5/titles') return z5.titles(user);
      if (path === '/z5/ping') return z5.ping();
      if (path === '/z5/admin/audit') return z5.adminAudit(user);
      if (path === '/missions') return missions.read(user.id);
      if (path === '/a/sessions') return accountSessions.view(user);
      if (path === '/a/connection') {const c=clients.get(user.id);return delivery.view(c?.tokenHash===user.token_hash?c:null);}
      if (path === '/me') return {user:profile(user)};
      if (path === '/z2/profile') return overdriveData.profile(user.id,sqlTime());
      if (path === '/z2/admin') return overdriveData.history(user);
      if (path === '/admin/overview') return adminPatch.overview(user);
      if (path === '/admin/ledger') return adminPatch.ledger(user);
      if (path === '/admin/player') return adminPatch.player(user,new URL(req.url,'http://localhost').searchParams.get('name'));
      if (path === '/z3/map') {
        if(!allowed('shared-map-read:'+user.id,30,60000))throw fail(429,'Wait before opening more maps.');
        return overdriveData.loadMap(new URL(req.url,'http://localhost').searchParams.get('code'));
      }
      if (path === '/b2/safety') return safetyView(user);
      if (path === '/friends') {
        const friends = roster.all(user.id,user.id,user.id).filter(row=>!safePlay.blocked(user.id,row.id)&&!overdriveData.banned(row.id,sqlTime())).map(row=>({
          name:row.name, status:row.accepted?'friend':row.requester===user.id?'sent':'incoming',
          online:!!row.accepted&&clients.has(row.id),
          playing:row.accepted&&row.joins ? rooms.get(row.id)?.label || '' : ''
        }));
        return { friends };
      }
      if (path === '/messages') {
        const params = new URL(req.url,'http://localhost').searchParams;
        const target = contact(user,params.get('with'));
        if (!isFriend(user.id,target.id)) throw fail(403,'Accept a friend request first.');
        const rows = st('SELECT id,sender,body,sent FROM messages WHERE lo=? AND hi=? ORDER BY id DESC LIMIT 50')
          .all(...roomPair(user.id,target.id)).reverse();
        return { messages:rows.filter(m=>!safePlay.muted(user.id,m.sender)).map(m=>({id:m.id,from:m.sender===user.id?user.name:target.name,
          to:m.sender===user.id?target.name:user.name,body:m.body,sent:m.sent})) };
      }
    }
    if (req.method === 'POST') {
      if(path.startsWith('/a1/city/')){if(!allowed('a1-city:'+user.id,100,60000))throw fail(429,'City requests are too frequent.');if(path==='/a1/city/leave')return citySessions.leave(user,body?.lease);if(shield.status(clients.size).busy)throw fail(503,'City server busy.');if(path==='/a1/city/create')return citySessions.create(user);if(path==='/a1/city/join')return citySessions.join(user,body?.code);if(path==='/a1/city/pulse')return citySessions.pulse(user,body);}
      if(path==='/a/admin/shield/batch'){if(!allowed('a-batch:'+user.id,6,60000))throw fail(429,'Retry shortly.');return shieldBatch(user,body);}
      if(path==='/a/shield/queue'){if(!allowed('a-queue:'+user.id,20,60000))throw fail(429,'Retry shortly.');return body.leave===true?shield.leaveQueue(user):shield.queueStatus(user,clients.size,true);}
      if(path.startsWith('/a/curator/')){
        if(path==='/a/curator/move'){if(!allowed('a-curator-move:'+user.id,175,60000))throw fail(429,'Move more slowly.');return curatorRooms.move(user,body);}
        if(path==='/a/curator/leave')return curatorRooms.leave(user);
        if(!allowed('a-curator:'+user.id,20,60000))throw fail(429,'Too many Curator changes. Retry shortly.');
        if(shield.status(clients.size).maintenance&&!user.admin)throw fail(503,'Curator writes paused during maintenance.');
        if(path==='/a/curator/submit')return curator.submit(user,body);
        if(path==='/a/curator/review')return curator.moderate(user,body);
        if(path==='/a/curator/create-fps'){
          if(shield.status(clients.size).busy)throw fail(503,'Server busy.');
          const c=clients.get(user.id);if(!c||c.tokenHash!==user.token_hash)throw fail(409,'Connect through Multiplayer on this session first.');
          if(typeof body.id!=='string')throw fail(400,'Select a saved map.');
          overdrive.packet(c,user,{type:'z2:create',mode:'arena',size:body.size,limit:body.limit,password:body.password,curatorId:body.id});
          const room=overdrive.roomInfo(user.id);return {code:room.code,size:room.size,mode:room.mode};
        }
        if(path==='/a/curator/create-room'){if(shield.status(clients.size).busy)throw fail(503,'Server busy.');const p=curator.list(user).projects.find(p=>p.id===body.id)||curator.shared(body.id).project;return curatorRooms.create(user,p);}
        if(path==='/a/curator/join-room'){if(shield.status(clients.size).busy)throw fail(503,'Server busy.');return curatorRooms.join(user,body.code);}
        if(path==='/a/curator/save')return curator.save(user,body);
        if(path==='/a/curator/share')return curator.share(user,body);
        if(path==='/a/curator/delete')return curator.remove(user,body);
      }
      if(path==='/a/season/pass'){if(!allowed('a-pass:'+user.id,12,60000))throw fail(429,'Retry shortly.');return progression.claimPass(user,body.tier);}
      if(path==='/a/season/pass/equip'){
        if(!allowed('a-pass-equip:'+user.id,12,60000))throw fail(429,'Retry shortly.');
        const pass=progression.equipPass(user,body.tier);
        overdrive.refreshTitle(user.id);
        return pass;
      }
      if(path==='/a/season/reward'){if(!allowed('a-season-equip:'+user.id,12,60000))throw fail(429,'Retry shortly.');return {reward:progression.equipReward(user,body.equipped)};}
      if(path==='/a/community'){if(!allowed('a-public:'+user.id,8,60000))throw fail(429,'Retry shortly.');return progression.setPublic(user,body.public);}
      if(path==='/a/admin/shield'){if(!allowed('a-maintenance:'+user.id,8,60000))throw fail(429,'Retry shortly.');return shield.setMaintenance(user,body.maintenance);}
      if(path==='/a/sessions/revoke-others'){
        if(!allowed('a-revoke:'+user.id,5,60000))throw fail(429,'Try again shortly.');
        return accountSessions.revokeOthers(user);
      }
      if(path==='/a/connection'){
        if(!allowed('a-profile:'+user.id,12,60000))throw fail(429,'Try again shortly.');
        const c=clients.get(user.id);if(!c||c.tokenHash!==user.token_hash)throw fail(409,'Connect through Multiplayer on this session first.');
        return delivery.setProfile(c,body.profile);
      }
      if (path.startsWith('/z5/')) {
        if (!allowed('z5:'+user.id,35,60000)) throw fail(429,'Too many Z.5 actions. Try again soon.');
        if(path==='/z5/party'&&shield.status(clients.size).maintenance&&!user.admin)throw fail(503,'Party changes are paused for maintenance.');
        if (path === '/z5/party') {
          const result = await expansion.post(user,path,body);
          voice.revalidate();
          return result;
        }
        if (['/z5/spectate','/z5/recovery/create'].includes(path))return expansion.post(user,path,body);
        if (path === '/z5/checkin') {const claim=z5.checkin(user);economy.onDailyCheckin(user,claim);challenges.onCheckin(user,claim);return claim;}
        if (path === '/z5/challenges/claim') return challenges.claimDaily(user,body);
        if (path === '/z5/story/claim') return challenges.claimStory(user,body);
        if (path === '/z5/prestige') return challenges.prestige(user);
        if (path === '/z5/season/crate') return economy.claimSeasonCrate(user,body);
        if (path === '/z5/craft') return economy.craft(user,body);
        if (path === '/z5/equip') return economy.equip(user,body);
        if (path === '/z5/auction/list') return economy.list(user,body);
        if (path === '/z5/auction/buy') return economy.buy(user,body);
        if (path === '/z5/auction/cancel') return economy.cancelListing(user,body);
        if (path === '/z5/trade/offer') return economy.offer(user,body);
        if (path === '/z5/trade/accept') return economy.accept(user,body);
        if (path === '/z5/trade/decline') return economy.decline(user,body);
        if (path === '/z5/clan/create') return z5.createClan(user,body);
        if (path === '/z5/clan/invite') return z5.invite(user,body);
        if (path === '/z5/clan/accept') return z5.accept(user,body);
        if (path === '/z5/clan/leave') return z5.leave(user);
        if (path === '/z5/clan/kick') return z5.kick(user,body);
        if (path === '/z5/title/equip') return z5.equip(user,body);
      }
      if (path === '/missions') {
        if(!allowed('mission-save:'+user.id,160,60000))throw fail(429,'Mission saves are busy. Retry shortly.');
        return missions.write(user.id,body);
      }
      if (path === '/b2/admin/voice') {
        safePlay.setEnabled(user, body.enabled);
        voice.revalidate();
        shield.note(body.enabled ? 'voice-enabled' : 'voice-disabled', user.id);
        return safetyView(user);
      }
      if (path === '/b2/voice-lock') {
        if (!allowed('b2-lock:'+user.id,5,60000)) throw fail(429,'Wait a minute before retrying your voice PIN.');
        await safePlay.changeLock(user,body.action,body.pin);
        voice.revalidate();
        return safetyView(user);
      }
      if(path==='/b2/safety'){
        if(!allowed('b2-safety:'+user.id,30,60000))throw fail(429,'Retry shortly.');
        const target=byName.get(canonical(body.name));safePlay.change(user,target,body.action);
        if(body.action==='block'){
          const [lo,hi]=roomPair(user.id,target.id);st('DELETE FROM friends WHERE lo=? AND hi=?').run(lo,hi);
          const a=clients.get(user.id),b=clients.get(target.id);if(a?.room&&a.room===b?.room)leave(a,'Player blocked.');
          expansion.onBlock?.(user.id,target.id);voice.revalidate();refresh(user.id);refresh(target.id);
        }return safetyView(user);
      }
      if (path === '/friends') return doFriend(user,body);
      if (path === '/messages') return directMessage(user,contact(user,body.name),body.body);
      if (path === '/ban') {
        const action=body.banned===false?'unban':'ban';
        return moderate(user,{name:body.name,action,reason:'Updated from the Friends moderation panel'});
      }
      if (path === '/z2/admin/action') return moderate(user,body);
      if (path === '/admin/coins') {
        if(!allowed('admin-coins:'+user.id,30,60000))throw fail(429,'Too many coin grants.');
        const grant=adminPatch.grantCoins(user,body,sqlTime());
        send(clients.get(grant.id),{type:'rx-admin:coins',coins:grant.coins,granted:grant.amount});
        return grant;
      }
      if (path === '/z2/report') return overdriveData.report(user,body,sqlTime());
      if (path === '/z3/map') {
        if(!allowed('shared-map-write:'+user.id,6,60000))throw fail(429,'Wait before sharing more maps.');
        return overdriveData.shareMap(user,body,sqlTime());
      }
      if (path === '/logout') {
        st('DELETE FROM sessions WHERE token_hash=?').run(user.token_hash);
        const active = clients.get(user.id);
        if (active?.tokenHash === user.token_hash) {
          overdrive.drop(user.id,sqlTime(),'Signed out.');
          cutConnection(active,'Signed out.');
        }
        return {ok:true};
      }
      if (path === '/settings') {
        if (typeof body.joins !== 'boolean') throw fail(400,'Choose whether friends can join.');
        st('UPDATE users SET joins=? WHERE id=?').run(Number(body.joins),user.id);
        const c = clients.get(user.id);
        if (!body.joins && c?.room===user.id) leave(c,'Friend joins turned off.');
        for (const row of roster.all(user.id,user.id,user.id)) if (row.accepted) refresh(row.id);
        return {user:profile(byId.get(user.id))};
      }
    }
    throw fail(404,'Unknown game service route.');
  }

  const server = createServer(async (req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Permissions-Policy','microphone=(self), camera=()');
    const path = new URL(req.url,'http://localhost').pathname;
    if(radioFiles.has(path)){
      try{serveRecording(req,res,path);}catch{res.writeHead(404).end();}return;
    }
    if(offlineAssets.has(path)||cityAssets.has(path)){
      if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405).end();return;}
      try{
        const source=cityAssets.has(path)?new URL(path.slice('/server/'.length),import.meta.url):resolve(assetDirectory,path.slice(1));
        const data=readFileSync(source);
        res.writeHead(200,{'Content-Type':offlineAssets.get(path)??cityAssets.get(path),'Cache-Control':'no-cache'});
        res.end(req.method==='HEAD'?undefined:data);
      }catch{res.writeHead(404).end();}
      return;
    }
    if(path==='/b2-safe-play.js'||path==='/b2-voice.js'||path==='/b2-voice-pcm.js'){
      if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405).end();return;}
      try{const js=readFileSync(new URL('.'+path,import.meta.url));res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-cache'});res.end(req.method==='HEAD'?undefined:js);}catch{res.writeHead(404).end();}return;
    }
    if (path === '/z5-ingame.js') {
      if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405).end();return;}
      try{const js=readFileSync(new URL('./z5-ingame.js',import.meta.url));
        res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-cache'});
        res.end(req.method==='HEAD'?undefined:js);
      }catch{res.writeHead(404).end();}return;
    }
    if (path === '/z5-player-guide.js') {
      if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405).end();return;}
      try{const js=readFileSync(new URL('./z5-player-guide.js',import.meta.url));
        res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-cache'});
        res.end(req.method==='HEAD'?undefined:js);
      }catch{res.writeHead(404).end();}return;
    }
    if(path==='/a-curator.js'){
      if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405).end();return;}
      try{const js=readFileSync(new URL('./a-curator.js',import.meta.url));res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-cache'});res.end(req.method==='HEAD'?undefined:js);}catch{res.writeHead(404).end();}return;
    }
    if(path==='/a-control-center.js'){
      if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405).end();return;}
      try{const js=readFileSync(new URL('./a-control-center.js',import.meta.url));
        res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-cache'});
        res.end(req.method==='HEAD'?undefined:js);
      }catch{res.writeHead(404).end();}return;
    }
    if (path === '/z5-expansion.js') {
      if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405).end();return;}
      try{const js=readFileSync(new URL('./z5-expansion.js',import.meta.url));
        res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-cache'});
        res.end(req.method==='HEAD'?undefined:js);
      }catch{res.writeHead(404).end();}return;
    }
    if (path === '/z5-matchhub.js') {
      if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405).end();return;}
      try{const js=readFileSync(new URL('./z5-matchhub.js',import.meta.url));
        res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-cache'});
        res.end(req.method==='HEAD'?undefined:js);
      }catch{res.writeHead(404).end();}return;
    }
    if (path === '/z5-economy-panel.js') {
      if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405).end();return;}
      try{const js=readFileSync(new URL('./z5-economy-panel.js',import.meta.url));
        res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-cache'});
        res.end(req.method==='HEAD'?undefined:js);
      }catch{res.writeHead(404).end();}return;
    }
    if (path === '/z5-panel.js') {
      if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405).end();return;}
      try{const js=readFileSync(new URL('./z5-panel.js',import.meta.url));
        res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-cache'});
        res.end(req.method==='HEAD'?undefined:js);
      }catch{res.writeHead(404).end();}return;
    }
    if (path === '/admin-panel.js') {
      if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405).end();return;}
      try{const js=readFileSync(new URL('./admin-panel.js',import.meta.url));
        res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-cache'});
        res.end(req.method==='HEAD'?undefined:js);
      }catch{res.writeHead(404).end();}return;
    }
    if (path === '/' || path === '/index.html') {
      if (req.method!=='GET'&&req.method!=='HEAD') {res.writeHead(405).end();return;}
      try {
        const html = readFileSync(htmlPath,'utf8').replace(/<\/body>/i,'<script src="/admin-panel.js" defer></script><script src="/z5-panel.js" defer></script><script src="/z5-economy-panel.js" defer></script><script src="/z5-matchhub.js" defer></script><script src="/z5-ingame.js" defer></script><script src="/z5-expansion.js" defer></script><script src="/z5-player-guide.js" defer></script><script src="/a-curator.js" defer></script><script src="/a-control-center.js" defer></script><script src="/b2-voice.js" defer></script><script src="/b2-safe-play.js" defer></script></body>');
        res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache'});
        res.end(req.method==='HEAD'?undefined:html);
      } catch {res.writeHead(404).end('Put index.html beside the server folder.');}
      return;
    }
    if (!path.startsWith('/rx-api/')) {res.writeHead(404).end();return;}
    cors(req,res);
    res.setHeader('Cache-Control','no-store');
    if (!originOk(req)) {res.writeHead(403).end();return;}
    if (req.method==='OPTIONS') {res.writeHead(204).end();return;}
    res.setHeader('Content-Type','application/json; charset=utf-8');
    let releaseHttp;
    try {
      if(path!=='/rx-api/health')releaseHttp=shield.reserveHttp();
      const result = path==='/rx-api/health' ? {recoil:'Z.5',protocol:1,overdrive:1,missionLevels:500,release:beta?'update-a-beta-candidate':'update-b-preview',...(beta?{channel:'beta',readyForProduction:false}:{})} : path==='/rx-api/a/season/schedule'&&req.method==='GET' ? {name:'Season 1 — New Dawn',start:SEASON_START,end:SEASON_END,now:sqlTime(),state:seasonState(sqlTime())} : await endpoint(req,path.slice(7));
      res.end(JSON.stringify(result));
    } catch (error) {
      if (!error.status) console.error(error);
      res.statusCode = error.status || 500;
      if([429,503].includes(res.statusCode))res.setHeader('Retry-After','15');
      if(!res.destroyed)res.end(JSON.stringify({error:error.status?error.message:'Game server error.'}));
    } finally {releaseHttp?.();}
  });

  function socketPacket(c, data) {
    // Wire admission is checked before decoding every message in the upgrade handler.
    const current = session.get(c.tokenHash,sqlTime());
    if (!current || current.banned || overdriveData.activeBan(c.id,sqlTime())) {
      overdrive.drop(c.id,sqlTime(),'This session ended.');
      cutConnection(c,'Sign in again.');return;
    }
    if(['z2:create','z2:join','z2:queue','host','join'].includes(data.type)&&shield.status(clients.size).maintenance&&!current.admin)throw fail(503,'New matches are paused for maintenance.');
    if(data.type==='z5:quality-ping'){
      if(!Number.isSafeInteger(data.seq)||data.seq<0)throw fail(400,'Invalid ping sequence.');
      send(c,{type:'z5:quality-pong',seq:data.seq,serverAt:sqlTime()});return;
    }
    if (typeof data.type==='string'&&data.type.startsWith('z2:')) {
      overdrive.packet(c,current,data);
      if (['z2:join','z2:create','z2:leave','z2:team','z2:pickteam','z2:remove'].includes(data.type)) voice.revalidate();
      return;
    }
    if (data.type === 'leave') {leave(c);voice.revalidate();return;}
    if (data.type === 'host') {
      if (overdrive.inRoom(c.id)) throw fail(409,'Leave Overdrive before hosting a Friends match.');
      if (!current.joins) throw fail(403,'Friend joins are turned off.');
      const label = typeof data.label==='string' ? data.label.trim().slice(0,64) : '';
      if (!label) throw fail(400,'Playing mode is required.');
      if (c.room!==c.id) {
        leave(c);
        rooms.set(c.id,{host:c.id,label,members:new Set([c.id])});
        c.room=c.id;
      }
      const room=rooms.get(c.id);
      room.label=label;
      voice.revalidate();
      send(c,{type:'host-ready'});
      for (const row of roster.all(c.id,c.id,c.id)) if (row.accepted) refresh(row.id);
      return;
    }
    if (data.type === 'join') {
      if (overdrive.inRoom(c.id)) throw fail(409,'Leave Overdrive before joining a Friends match.');
      const target=contact(current,data.name),room=rooms.get(target.id);
      if (!target.joins || !isFriend(c.id,target.id) || !room) throw fail(409,'That friend’s match is unavailable.');
      if (c.room===target.id) return;
      if (room.members.size>=8) throw fail(409,'This match is full.');
      if([...room.members].some(id=>safePlay.blocked(c.id,id)))throw fail(409,'That friend’s match is unavailable.');
      leave(c);
      room.members.add(c.id);c.room=target.id;
      voice.revalidate();
      send(c,{type:'joined',host:target.id,name:target.name,label:room.label});
      send(clients.get(target.id),{type:'member-joined',user:c.id,name:current.name});
      return;
    }
    const room=rooms.get(c.room);
    if (!room || !room.members.has(c.id)) return;
    if (data.type==='room-chat') {
      if (overdriveData.muted(c.id,sqlTime())) throw fail(403,'Your chat is muted.');
      if (!allowed('chat:'+c.id,12,10000)) throw fail(429,'You are sending messages too quickly.');
      const message={from:current.name,body:cleanChat(data.body),sent:sqlTime()};
      for (const id of room.members) if(!safePlay.blocked(c.id,id)&&!safePlay.muted(id,c.id))send(clients.get(id),{type:'room-chat',message});
      return;
    }
    if (data.type!=='relay' || !data.packet || typeof data.packet!=='object') return;
    if (c.id!==room.host) {
      send(clients.get(room.host),{type:'relay',from:c.id,packet:data.packet});
      return;
    }
    if (data.to===undefined) {
      for (const id of room.members) if (id!==c.id) send(clients.get(id),{type:'relay',from:c.id,packet:data.packet});
    } else if (data.to!==c.id && room.members.has(data.to)) {
      send(clients.get(data.to),{type:'relay',from:c.id,packet:data.packet});
    }
  }

  server.on('upgrade',(req,socket,head)=>{
    if(req.url==='/rx-voice'){voice.upgrade(req,socket,head);return;}
    if (req.url!=='/rx-live' || !originOk(req) || !WebSocket.isWebSocket(req) ||
      !allowed('upgrade:'+req.socket.remoteAddress,70,60000)) {socket.destroy();return;}
    let releasePending;
    try{releasePending=shield.reserveUpgrade();}catch{socket.end('HTTP/1.1 503 Service Unavailable\r\nRetry-After: 15\r\nConnection: close\r\n\r\n');return;}
    let ws;
    try{ws=new WebSocket(req,socket,head,null,{maxLength:65536,ping:20});}catch{releasePending();socket.destroy();return;}
    socket.once('close',releasePending);
    let connected = null,preAuthMessages=0;
    const timeout = setTimeout(()=>{if (!connected) {ws.close(1000,'Sign in first');socket.destroy();}},6000);
    timeout.unref();
    ws.on('message',event=>{
      if(!connected&&++preAuthMessages>8){ws.close(1008,'Authentication required');return;}
      if(connected){
        if(clients.get(connected.id)!==connected)return;
        if(!shield.packet(connected)){if(connected.aShieldWindow.count>520){shield.note('wire-flood-disconnect',connected.id);cutConnection(connected,'Connection exceeded the message rate limit.');}return;}
      }
      if (typeof event.data!=='string' || event.data.length>65536) return;
      let overdriveRequest=false;
      try {
        const data=JSON.parse(event.data);
        if (!data || typeof data!=='object' || Array.isArray(data)) return;
        overdriveRequest=typeof data.type==='string'&&data.type.startsWith('z2:');
        if (!connected) {
          if (data.type!=='auth') throw fail(401,'Sign in first.');
          const user=authenticate(data.token);
          shield.admission(clients.size,clients.has(user.id),!!user.admin,user.id);
          releasePending();
          cutConnection(clients.get(user.id),'Signed in on another device.');
          connected={id:user.id,tokenHash:user.token_hash,socket:ws,transport:socket,room:null,
            compactState:data.compactState===1};
          clients.set(user.id,connected);clearTimeout(timeout);
          send(connected,{type:'ready',user:profile(user)});
          overdrive.attach(connected,true);
          return;
        }
        if (clients.get(connected.id)===connected) socketPacket(connected,data);
      } catch(error) {
        if (ws.readyState===1) {
          ws.send(JSON.stringify({type:overdriveRequest?'z2:error':'error',message:error.status?error.message:'Invalid game message.'}));
        }
        if (!connected) ws.close(1000,'Sign in again');
      }
    });
    ws.on('close',()=>{
      releasePending();clearTimeout(timeout);
      if (connected&&clients.get(connected.id)===connected) {
        voice.disconnect(connected.id);
        leave(connected,'Your friend disconnected.');clients.delete(connected.id);
        overdrive.disconnect(connected);
      }
    });
  });

  server.requestTimeout=20000;server.headersTimeout=10000;
  const cleanup=setInterval(()=>{
    const now=sqlTime();
    curatorRooms.sweep();citySessions.sweep();
    try{progression.finalize(now);}catch(error){console.error('Season reward finalization failed',error.message);}
    for (const [k,value] of windowLimits) if (value.until<now) windowLimits.delete(k);
    for(const c of clients.values())if(!session.get(c.tokenHash,now))cutConnection(c,'Session expired. Sign in again.');
    if (now-lastExpiry>3600000) {st('DELETE FROM sessions WHERE expires<?').run(now);lastExpiry=now;}
  },60000);
  cleanup.unref();
  server.on('close',()=>{
    clearInterval(cleanup);backups.stop();voice.close();overdrive.close();
    for (const c of clients.values()) cutConnection(c,'Game server stopped.');
    db.close();
  });
  return server;
}

if (process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const beta=process.env.RX_CHANNEL==='beta';
  const database=process.env.RX_DB || (beta?'recoil-x-beta.sqlite':'recoil-x.sqlite');
  if(beta&&/^(recoil-x|recoil-x-production)\.sqlite$/i.test(database.split(/[\\/]/).pop()))throw Error('Beta must use a separate database.');
  if (process.argv[2]==='admin') {
    const db=openDb(database);
    const result=db.prepare('UPDATE users SET admin=1 WHERE handle=? AND banned=0').run(canonical(process.argv[3]));
    console.log(result.changes?'Administrator enabled.':'Create the account in-game before enabling administrator access.');
    db.close();
    if (!result.changes) process.exitCode=1;
  } else {
    const port=Number(process.env.PORT)||8787;
    const origins=(process.env.RX_ORIGINS||'https://recoilxdev.github.io').split(',').map(s=>s.trim()).filter(Boolean);
    const integer=(name,fallback)=>{const raw=process.env[name];if(raw===undefined)return fallback;const v=Number(raw);if(!Number.isSafeInteger(v)||v<1)throw Error('Invalid '+name);return v;};
    const shield={maxPlayers:integer('RX_MAX_PLAYERS',40),maxPending:integer('RX_MAX_PENDING',12),maxRss:integer('RX_MAX_RSS_MIB',512)*1048576,maxAuthJobs:integer('RX_MAX_AUTH_JOBS',2),maxHttp:integer('RX_MAX_HTTP',48),maxQueue:integer('RX_MAX_QUEUE',100)};
    const server=createRecoilServer({database,origins,beta,shield});
    server.listen(port,process.env.RX_BIND||process.env.IP||process.env.HOST||'127.0.0.1',()=>console.log('RECOIL X '+(beta?'Update A Beta candidate':'server')+' listening on port '+port));
  }
}
