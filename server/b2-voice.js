// Microphone ownership and playback are scoped to one explicitly enabled session.
(() => {
  'use strict';
  if (window.RXB2Voice) return;
  let session = null;
  const moduleUrl = new URL('b2-voice-pcm.js', document.currentScript?.src || location.href).href;
  const muted = new Set();
  const key = name => 'player:' + String(name).trim().toLowerCase();
  const token = () => window.RXB2Session?.token() ?? sessionStorage.getItem('rx5-token');
  const notify = () => window.dispatchEvent(new Event('rx-b2-voice-state'));
  const supported = () => !!(window.isSecureContext && (window.AudioContext || window.webkitAudioContext) &&
    typeof navigator.mediaDevices?.getUserMedia === 'function' && window.WebSocket);
  const labels = {
    en:['Hold to talk (V)','Talking','Mic on · stop','Microphone access denied','Voice connection unavailable','Microphone unavailable'],
    ar:['اضغط للتحدث (V)','جارٍ التحدث','الميكروفون نشط · إيقاف','لم يُمنح إذن الميكروفون','الاتصال الصوتي غير متاح','الميكروفون غير متاح'],
    es:['Mantén pulsado para hablar (V)','Hablando','Micrófono activo · detener','Permiso de micrófono denegado','Conexión de voz no disponible','Micrófono no disponible'],
    fr:['Maintenir pour parler (V)','En train de parler','Micro actif · arrêter','Accès au micro refusé','Connexion vocale indisponible','Micro indisponible'],
    tr:['Konuşmak için basılı tut (V)','Konuşuyorsun','Mikrofon açık · durdur','Mikrofon izni verilmedi','Ses bağlantısı kullanılamıyor','Mikrofon kullanılamıyor']
  };
  const text = i => (labels[document.documentElement.lang] || labels.en)[i];
  const label = document.createElement('button');
  label.type = 'button';
  label.id = 'rxB2Microphone';
  label.hidden = true;
  label.style.cssText = 'position:fixed;inset-inline-end:12px;bottom:100px;z-index:2147483100;border:1px solid var(--b-menu-edge,#b3edff);background:var(--b-button,#154363);color:white;border-radius:12px;min-height:44px;padding:10px;touch-action:none';
  document.body.append(label);

  function volume(name) {
    const p = session.prefs();
    return p.all || muted.has(key(name)) ? 0 :
      Math.max(0, Math.min(1, Number(p.volume ?? 75) * Number(p.individual?.[key(name)] ?? 100) / 10000));
  }
  function refresh() {
    const s = session;
    label.hidden = !s?.ready;
    if (!s?.ready) return;
    const prefs = s.prefs(), open = prefs.mode === 'open';
    const enabled = open || s.pressed, gain = Number(prefs.mic ?? 80) / 100;
    if (s.transmitting !== enabled || s.gain !== gain) {
      if (s.transmitting !== enabled) { s.epoch++; s.encoder?.reset(); }
      s.transmitting = enabled;
      s.gain = gain;
      for (const track of s.media.getAudioTracks()) track.enabled = enabled;
      s.processor.port?.postMessage({enabled, gain, epoch:s.epoch});
    }
    const description = text(open ? 2 : enabled ? 1 : 0);
    label.textContent = '🎙 ' + description;
    label.setAttribute('aria-label', description);
    label.setAttribute('aria-pressed', String(enabled));
    for (const [name, speaker] of s.speakers) speaker.gain.gain.value=volume(name);
  }
  function press(value) {
    if (!session?.ready || session.pressed === value) return;
    session.pressed = value;
    refresh();
  }
  label.addEventListener('pointerdown', e => {
    if (session?.prefs().mode !== 'open') {
      e.preventDefault();
      label.setPointerCapture?.(e.pointerId);
      press(true);
    }
  });
  label.addEventListener('click', () => { if (session?.prefs().mode === 'open') stop(); });
  for (const name of ['pointerup','pointercancel','lostpointercapture']) label.addEventListener(name, () => press(false));
  function talkKey(e) {
    return e.code === 'KeyV' || e.target === label && ['Enter','Space'].includes(e.code);
  }
  window.addEventListener('keydown', e => {
    if (!session?.ready || session.prefs().mode === 'open' || !talkKey(e) ||
        /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName) || e.target?.isContentEditable) return;
    e.preventDefault(); e.stopImmediatePropagation(); press(true);
  }, true);
  window.addEventListener('keyup', e => { if (talkKey(e)) press(false); }, true);
  window.addEventListener('blur', () => press(false));
  window.addEventListener('pagehide', () => stop());
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  window.addEventListener('rx5-auth-changed', () => {
    if (session && session.token !== token()) stop();
  });

  function stop() {
    const s = session;
    if (!s) return;
    session = null;
    label.hidden = true;
    s.ws?.close();
    s.media?.getTracks().forEach(track => track.stop());
    if (s.processor?.port) s.processor.port.close();
    else if (s.processor) s.processor.onaudioprocess = null;
    s.source?.disconnect(); s.processor?.disconnect(); s.silent?.disconnect();
    for (const speaker of s.speakers.values()) speaker.gain.disconnect();
    s.ctx?.close().catch(() => {});
    notify();
  }
  function current(s) {
    if (session !== s) return false;
    if (document.hidden || token() !== s.token) { stop(); return false; }
    return true;
  }
  function receive(s, msg) {
    if (!s.ready || !current(s) || msg.type !== 'audio' || typeof msg.from !== 'string' ||
        typeof msg.pcm !== 'string' || msg.pcm.length !== 2136 || volume(msg.from) === 0) return;
    const ctx = s.ctx;
    let p = s.speakers.get(msg.from);
    if (!p) {
      if (s.speakers.size >= 10) {
        for (const [name, prior] of s.speakers) {
          if (prior.next < ctx.currentTime - 1) { prior.gain.disconnect(); s.speakers.delete(name); }
        }
      }
      if (s.speakers.size >= 10) return;
      const gain = ctx.createGain(); gain.connect(ctx.destination);
      p = {gain, next:0}; s.speakers.set(msg.from, p);
    }
    if (p.next > ctx.currentTime + .25) return;
    const raw = atob(msg.pcm);
    if (raw.length !== 1600) return;
    p.gain.gain.value=volume(msg.from);
    const b = ctx.createBuffer(1,800,16000), f = b.getChannelData(0);
    for (let i=0; i<f.length; i++) {
      const pcm = raw.charCodeAt(i*2) | raw.charCodeAt(i*2+1) << 8;
      f[i] = (pcm >= 32768 ? pcm-65536 : pcm) / 32768;
    }
    const node = ctx.createBufferSource();
    node.buffer = b; node.connect(p.gain);
    p.next = Math.max(ctx.currentTime + .045, p.next);
    node.start(p.next); p.next += b.duration;
    node.onended = () => node.disconnect();
  }
  function connect(s, channel) {
    const url = new URL('/rx-voice', window.RXB2Session?.origin || location.origin);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = s.ws = new WebSocket(url);
    return new Promise((resolve,reject) => {
      const denied = () => { clearTimeout(timer); reject(Error(text(4))); };
      const timer = setTimeout(denied, 5000);
      ws.onopen = () => { if (current(s)) ws.send(JSON.stringify({type:'join', channel, token:s.token})); };
      ws.onerror = ws.onclose = denied;
      ws.onmessage = e => {
        let msg;
        try { msg = JSON.parse(e.data); } catch { denied(); return; }
        if (msg.type !== 'ready' || msg.channel !== channel) { denied(); return; }
        clearTimeout(timer);
        ws.onerror = ws.onclose = () => { if (session === s) stop(); };
        ws.onmessage = e => { try { receive(s, JSON.parse(e.data)); } catch {} };
        resolve();
      };
    });
  }
  function sendFrame(s, frame, epoch) {
    if (current(s) && s.ready && s.transmitting && epoch === s.epoch &&
        s.ws.readyState === WebSocket.OPEN && s.ws.bufferedAmount < 6400) s.ws.send(frame);
  }
  async function audioDeadline(promise, ms) {
    let timer;
    try {
      return await Promise.race([promise, new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error(text(4))), ms);
      })]);
    } finally { clearTimeout(timer); }
  }
  async function setupCapture(s) {
    const ctx = s.ctx;
    if (ctx.audioWorklet && window.AudioWorkletNode) {
      try {
        await audioDeadline(ctx.audioWorklet.addModule(moduleUrl), 2500);
        if (!current(s)) return;
        s.processor = new AudioWorkletNode(ctx,'rx-voice-capture');
        s.processor.port.onmessage = ({data}) => sendFrame(s,data.buffer,data.epoch);
        s.processor.onprocessorerror = () => { if (session === s) stop(); };
      } catch { /* Older WebViews can still use ScriptProcessor. */ }
    }
    if (!current(s)) return;
    if (!s.processor) {
      const {createVoiceEncoder} = await audioDeadline(import(moduleUrl), 5000);
      if (!current(s)) return;
      s.encoder = createVoiceEncoder(ctx.sampleRate, frame => sendFrame(s,frame,s.epoch));
      s.processor = ctx.createScriptProcessor(2048,1,1);
      s.processor.onaudioprocess = e => {
        if (s.transmitting && current(s)) s.encoder.write(e.inputBuffer.getChannelData(0), s.gain);
      };
    }
    s.source = ctx.createMediaStreamSource(s.media); s.silent = ctx.createGain();
    s.silent.gain.value = 0; s.source.connect(s.processor); s.processor.connect(s.silent); s.silent.connect(ctx.destination);
  }
  async function start(channel, prefs) {
    stop();
    const s = session = {token:token(), prefs, speakers:new Map(), ready:false, pressed:false, epoch:0};
    notify();
    try {
      if (!s.token || !supported() || document.hidden) throw Error(text(4));
      s.ctx = new (window.AudioContext || window.webkitAudioContext)();
      await audioDeadline(s.ctx.resume(), 5000);
      if (!current(s)) return;
      await connect(s, channel);
      if (!current(s)) return;
      const media = await navigator.mediaDevices.getUserMedia({
        audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:false}, video:false
      });
      if (!current(s)) { media.getTracks().forEach(t => t.stop()); return; }
      s.media = media;
      for (const track of media.getAudioTracks()) {
        track.enabled = false;
        track.addEventListener('ended', () => { if (session === s) stop(); });
      }
      await setupCapture(s);
      if (!current(s)) return;
      s.ready = true; refresh(); notify();
    } catch (error) {
      if (session !== s) return;
      stop();
      if (error.name === 'NotAllowedError') throw Error(text(3));
      if (['NotFoundError','NotReadableError'].includes(error.name)) throw Error(text(5));
      throw Error(text(4));
    }
  }
  function syncMuted(rows) {
    muted.clear();
    for (const row of rows || []) if (row.kind === 'mute' || row.kind === 'block') muted.add(key(row.name));
    refresh();
  }
  function setMuted(name, value) {
    if (value) muted.add(key(name)); else muted.delete(key(name));
    refresh();
  }
  window.RXB2Voice = {start,stop,supported,refresh,setMuted,syncMuted,
    get state(){ return session ? session.ready ? 'on' : 'connecting' : 'off'; }};
})();
