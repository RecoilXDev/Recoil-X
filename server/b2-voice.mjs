// Mono 16 kHz PCM. The relay holds frames only long enough to forward them.
export const VOICE_SAMPLES = 800, VOICE_BYTES = VOICE_SAMPLES * 2;
export const VOICE_CHANNELS = new Set(['party', 'duel', 'team']);

const loopback = ip => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(ip);

export function voiceTransportAllowed(req, trustedProxies, gameOrigins) {
  const {origin, host} = req.headers;
  if (origin === 'https://' + host || (origin?.startsWith('https://') && gameOrigins?.has(origin))) {
    return req.socket.encrypted === true ||
      (trustedProxies.has(req.socket.remoteAddress) && req.headers['x-forwarded-proto'] === 'https');
  }
  // Plaintext is exclusively for local development on the same machine.
  return !req.headers['x-forwarded-proto'] && loopback(req.socket.remoteAddress) &&
    loopback(req.socket.localAddress) && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host) &&
    origin === 'http://' + host;
}

export function createVoiceRelay({authenticate, eligible, group, canHear, WebSocket, originOk,
  allowed, clock = Date.now, maxConnections = 10}) {
  const peers = new Map(), pending = new Set();

  function send(peer, text) {
    if (peer.ws.readyState === 1 && !peer.socket.destroyed && peer.socket.writableLength < 16000)
      peer.ws.send(text);
  }
  function disconnect(id, reason = 'Voice access ended') {
    const peer = peers.get(id);
    if (!peer) return;
    peers.delete(id);
    peer.ws.close(1000, reason);
  }
  function valid(peer) {
    try {
      const user = authenticate(peer.token);
      return user.id === peer.id && eligible(user) && group(peer.id, peer.channel) === peer.groupKey;
    } catch { return false; }
  }
  function revalidate() {
    for (const peer of peers.values()) if (!valid(peer)) disconnect(peer.id);
  }
  function route(peer, bytes) {
    const now = clock();
    if (now - peer.since >= 1000) { peer.since = now; peer.count = 0; }
    if (++peer.count > 24 || bytes.length !== VOICE_BYTES) return;
    if (!valid(peer)) { disconnect(peer.id); return; }
    let packet;
    for (const listener of peers.values()) {
      if (listener === peer || listener.groupKey !== peer.groupKey || listener.channel !== peer.channel) continue;
      if (!valid(listener)) { disconnect(listener.id); continue; }
      if (!canHear(peer.id, listener.id)) continue;
      packet ??= JSON.stringify({type:'audio', from:peer.name, pcm:bytes.toString('base64')});
      send(listener, packet);
    }
  }
  function upgrade(req, socket, head) {
    if (!originOk(req) || !WebSocket.isWebSocket(req) || pending.size >= 10 ||
        !allowed('voice-upgrade:' + req.socket.remoteAddress, Math.max(30, maxConnections * 2), 60000)) {
      socket.destroy(); return;
    }
    let ws;
    try { ws = new WebSocket(req, socket, head, null, {maxLength:4096, ping:15}); }
    catch { socket.destroy(); return; }
    const entry = {ws, socket};
    pending.add(entry);
    let peer;
    const timeout = setTimeout(() => socket.destroy(), 5000);
    timeout.unref();
    ws.on('message', event => {
      if (ws.readyState !== 1) return;
      try {
        if (!peer) {
          if (typeof event.data !== 'string' || event.data.length > 1024) throw Error();
          const {type, channel, token} = JSON.parse(event.data);
          if (type !== 'join' || !VOICE_CHANNELS.has(channel)) throw Error();
          const user = authenticate(token);
          if (!eligible(user)) throw Error();
          const groupKey = group(user.id, channel);
          if (!groupKey || (!peers.has(user.id) && peers.size >= maxConnections)) throw Error();
          disconnect(user.id, 'Voice session replaced');
          peer = {...entry, id:user.id, name:user.name, token, channel, groupKey, since:clock(), count:0};
          clearTimeout(timeout);
          pending.delete(entry);
          peers.set(peer.id, peer);
          send(peer, JSON.stringify({type:'ready', channel}));
          return;
        }
        if (peers.get(peer.id) !== peer) return;
        if (event.data === 'leave') disconnect(peer.id, 'Voice ended');
        else if (ArrayBuffer.isView(event.data))
          route(peer, Buffer.from(event.data.buffer, event.data.byteOffset, event.data.byteLength));
        else if (event.data instanceof ArrayBuffer) route(peer, Buffer.from(event.data));
      } catch {
        send(entry, JSON.stringify({type:'error', message:'Voice unavailable for this account or channel.'}));
        ws.close(4003, 'Voice unavailable');
      }
    });
    ws.on('close', () => {
      clearTimeout(timeout);
      pending.delete(entry);
      if (peer && peers.get(peer.id) === peer) peers.delete(peer.id);
    });
  }
  const timer = setInterval(revalidate, 1000);
  timer.unref();
  function close() {
    clearInterval(timer);
    for (const peer of peers.values()) { disconnect(peer.id, 'Server stopped'); peer.socket.destroy(); }
    for (const peer of pending) peer.socket.destroy();
    pending.clear();
  }
  return {upgrade, close, disconnect, revalidate};
}
