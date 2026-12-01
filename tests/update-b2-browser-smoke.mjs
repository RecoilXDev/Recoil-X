// Run with the same Playwright and Chrome installation as update-b-browser-smoke.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {X509Certificate,createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {localGame,until} from './helpers/b2-voice-game.mjs';

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.RX_PLAYWRIGHT_MODULE||'playwright-core');
const game=await localGame(4), [a,b,c,admin]=game.accounts;
const key=new X509Certificate(game.cert).publicKey.export({format:'der',type:'spki'});
const pin=createHash('sha256').update(key).digest('base64');
const browsers=[];
async function player(account) {
  const browser=await chromium.launch(launchOptions);browsers.push(browser);
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:960,height:620}});
  const page=await context.newPage();page.setDefaultTimeout(30000);page.setDefaultNavigationTimeout(60000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(({token,origin,legacyAudio})=>{
    // Some WebViews expose AudioWorklet but never settle addModule. Exercise
    // the real ScriptProcessor fallback, including cancellation during setup.
    if(legacyAudio)Object.defineProperty(AudioContext.prototype,'audioWorklet',{
      get:()=>({addModule:()=>new Promise(()=>{})})
    });
    sessionStorage.setItem('recoil-z1-session',JSON.stringify({root:origin,token}));
    const probe=window.audioProbe={requests:0,tracks:[],buffers:0,peak:0,gains:[],hold:false};
    const media=navigator.mediaDevices;
    const capture=media.getUserMedia.bind(media);
    media.getUserMedia=async constraints=>{
      probe.requests++;const stream=await capture(constraints);
      probe.tracks.push(...stream.getTracks());
      if(probe.hold)await new Promise(resolve=>probe.release=resolve);
      return stream;
    };
    const connect=AudioBufferSourceNode.prototype.connect;
    AudioBufferSourceNode.prototype.connect=function(node,...args){
      // Inspect actual decoded samples and the per-speaker gain feeding the output.
      if(this.buffer?.length===800 && this.buffer.sampleRate===16000 && node instanceof GainNode){
        probe.buffers++;
        for(const sample of this.buffer.getChannelData(0))probe.peak=Math.max(probe.peak,Math.abs(sample));
        if(!probe.gains.includes(node))probe.gains.push(node);
      }
      return connect.call(this,node,...args);
    };
  },{token:account.token,origin:game.origin,legacyAudio:account===b});
  assert.equal((await page.goto(game.origin,{waitUntil:'domcontentloaded'})).status(),200);
  assert.equal(await page.locator('meta[name="rx-voice-revision"]').getAttribute('content'),'B2-2.0.4');
  await page.locator('#langSelect').evaluate(select=>{select.value='en';select.dispatchEvent(new Event('change',{bubbles:true}));});
  await page.locator('#choosePC').click();
  await page.locator('#bLobby [data-b-action=settings]').click();
  await page.locator('#z1SettingsMenu [data-b2-safety]').click();
  const ui=page.locator('#rxB2Safety');
  await ui.getByRole('button',{name:'Enable voice',exact:true}).waitFor();
  const enable=async()=>{
    await page.bringToFront();
    await ui.getByRole('button',{name:'Enable voice',exact:true}).click();
  };
  async function startVoice(){
    await enable();
    try{await page.waitForFunction(()=>RXB2Voice.state!=='connecting',null,{timeout:15000});}
    finally{
      const details=await page.evaluate(()=>({state:RXB2Voice.state,visibility:document.visibilityState,
        focused:document.hasFocus(),requests:audioProbe.requests,tracks:audioProbe.tracks.map(t=>t.readyState),
        status:document.querySelector('#rxB2Safety [role=status]')?.textContent}));
      assert.equal(details.state,'on',JSON.stringify(details));
    }
  }
  return {context,page,ui,errors,enable,startVoice};
}
const launchOptions={executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true,
  args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader',
    '--use-fake-device-for-media-stream','--ignore-certificate-errors-spki-list='+pin]};
try {
  await game.friends(a,b);await game.friends(a,c);await game.friends(b,c);await game.party(a,b);
  await game.api(a,'z5/party',{action:'invite',name:c.name});await game.api(c,'z5/party',{action:'accept'});
  await game.live(c);
  const alice=await player(a),bob=await player(b);
  for(const p of [alice,bob]){
    assert.equal(await p.page.evaluate(()=>audioProbe.requests),0);
    await p.ui.getByRole('button',{name:'Refresh',exact:true}).click();
  }
  await bob.context.grantPermissions([],{origin:game.origin});
  await bob.enable();
  await bob.ui.getByText('Microphone access denied',{exact:true}).waitFor();
  assert.equal(await bob.page.evaluate(()=>RXB2Voice.state),'off');
  for(const p of [alice,bob])await p.context.grantPermissions(['microphone'],{origin:game.origin});
  await bob.startVoice();
  await alice.startVoice();
  assert.equal(await alice.page.evaluate(()=>audioProbe.tracks.at(-1).enabled),false);
  await delay(200);assert.equal(await bob.page.evaluate(()=>audioProbe.buffers),0);
  await alice.ui.getByRole('button',{name:'Close',exact:true}).click();
  await alice.page.keyboard.down('v');await bob.page.waitForFunction(()=>audioProbe.peak>0);
  await alice.page.keyboard.up('v');
  await bob.ui.getByLabel('Microphone mode').selectOption('open');
  await alice.page.waitForFunction(()=>audioProbe.peak>0);
  console.log('PASS two browsers captured, transmitted, decoded and scheduled non-silent audio over WSS');

  // A third authenticated speaker lets us distinguish per-player gain from master volume.
  const third=await game.voice(c),pcm=Buffer.alloc(1600,3);
  third.ws.send(pcm);await bob.page.waitForFunction(()=>audioProbe.gains.length===2);
  await bob.ui.getByLabel('Player account name').fill(a.name);
  await bob.ui.getByRole('button',{name:'Individual voice volume',exact:true}).click();
  await bob.ui.getByRole('slider',{name:/Individual voice volume/}).fill('40');
  const gains=await bob.page.evaluate(()=>audioProbe.gains.map(g=>Math.round(g.gain.value*100)));
  assert.deepEqual(gains,[30,75]);
  await bob.ui.getByRole('button',{name:'Mute',exact:true}).click();
  await bob.page.waitForFunction(()=>audioProbe.gains[0].gain.value===0);
  assert.equal(await bob.page.evaluate(()=>audioProbe.gains[1].gain.value),.75);
  await bob.ui.getByRole('button',{name:'Unmute',exact:true}).click();
  console.log('PASS microphone denial, push to talk, open mic, individual mute and per-player volume');

  await game.api(b,'z5/party',{action:'leave'});
  await bob.page.waitForFunction(()=>RXB2Voice.state==='off'&&audioProbe.tracks.every(t=>t.readyState==='ended'));
  await bob.ui.getByRole('button',{name:'Refresh',exact:true}).click();
  await until(()=>bob.ui.getByRole('button',{name:'Enable voice',exact:true}).isDisabled(),'unavailable room');
  await game.api(a,'z5/party',{action:'invite',name:b.name});await game.api(b,'z5/party',{action:'accept'});
  await bob.ui.getByRole('button',{name:'Refresh',exact:true}).click();
  await bob.page.evaluate(()=>audioProbe.hold=true);await bob.enable();
  await bob.page.waitForFunction(()=>!!audioProbe.release);
  await game.api(admin,'b2/admin/voice',{enabled:false});
  await bob.page.waitForFunction(()=>RXB2Voice.state==='off');
  await bob.page.evaluate(()=>{audioProbe.release();audioProbe.hold=false;});
  await bob.page.waitForFunction(()=>audioProbe.tracks.every(t=>t.readyState==='ended'));
  await alice.page.waitForFunction(()=>RXB2Voice.state==='off'&&audioProbe.tracks.every(t=>t.readyState==='ended'));
  await game.api(admin,'b2/admin/voice',{enabled:true});
  await bob.ui.getByRole('button',{name:'Refresh',exact:true}).click();await bob.enable();
  await bob.page.waitForFunction(()=>RXB2Voice.state==='on');
  await bob.ui.getByRole('button',{name:'Close',exact:true}).click();
  await bob.page.locator('#z1SignOut').evaluate(button=>button.click());
  await bob.page.waitForFunction(()=>!sessionStorage.getItem('rx5-token')&&RXB2Voice.state==='off'&&audioProbe.tracks.every(t=>t.readyState==='ended'));
  console.log('PASS room exit, explicit rejoin, delayed microphone permission, emergency stop and sign-out');

  await alice.page.locator('#z1SettingsMenu [data-b2-safety]').click();
  for(const [lang,title,rules] of [
    ['ar','الأمان والصوت','إرشادات الصوت والخصوصية'],['es','Seguridad y voz','Normas de voz y privacidad'],
    ['fr','Sécurité et voix','Règles du chat vocal et confidentialité'],['tr','Güvenlik ve ses','Sesli sohbet kuralları ve gizlilik'],
    ['en','Safety & Voice','Voice guidelines and privacy']
  ]){
    await alice.page.locator('#langSelect').evaluate((select,lang)=>{select.value=lang;select.dispatchEvent(new Event('change',{bubbles:true}));},lang);
    await alice.ui.getByRole('heading',{name:title,exact:true}).waitFor();
    await alice.ui.getByText(rules,{exact:true}).waitFor();
    assert.equal(await alice.ui.getAttribute('dir'),lang==='ar'?'rtl':'ltr');
  }
  console.log('PASS Safety Center and privacy guidance in five languages');
  // Switch through the same authenticated account event used by Career & Clans.
  await alice.startVoice();
  await alice.page.evaluate(account=>{
    sessionStorage.setItem('rx5-token',account.token);
    window.dispatchEvent(new CustomEvent('rx5-auth-changed',{detail:{
      source:'career',token:account.token,user:{id:account.id,name:account.name,admin:true}
    }}));
  },admin);
  await alice.page.waitForFunction(()=>RXB2Voice.state==='off'&&audioProbe.tracks.every(t=>t.readyState==='ended')&&document.getElementById('rxB2Safety').hidden);
  await game.api(a,'z2/report',{name:c.name,reason:'Threats: test of urgent review'});
  await alice.page.locator('#z1SettingsMenu [data-b2-safety]').click();
  await alice.ui.getByRole('button',{name:'View reports',exact:true}).click();
  await alice.ui.getByText(/Urgent.*test of urgent review/).waitFor();
  await alice.ui.getByLabel('Review outcome').fill('Reviewed and escalated');
  await alice.ui.getByRole('button',{name:'Resolve report',exact:true}).click();
  await alice.ui.getByText(/test of urgent review ✓/).waitFor();
  await alice.page.evaluate(()=>{navigator.mediaDevices.getUserMedia=undefined;RXSafePlay.open();});
  await alice.ui.getByText(/This device cannot use a microphone/).waitFor();
  assert.equal(await alice.ui.getByRole('button',{name:'Enable voice',exact:true}).isDisabled(),true);
  assert.equal(await alice.ui.getByRole('button',{name:'Submit report',exact:true}).isEnabled(),true);
  assert.deepEqual([...alice.errors,...bob.errors],[]);
  console.log('PASS account switch, administrator report review and microphone-free device fallback');
} finally {
  await Promise.all(browsers.map(browser=>browser.close()));
  await game.close();
}
