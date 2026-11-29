import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const a=html.indexOf('function rxAppleTouchDevice('),b=html.indexOf('if(rxAppleTouchDevice(navigator))',a);
const {device,rapid}=new Function(html.slice(a,b)+';return {device:rxAppleTouchDevice,rapid:rxRapidTouch};')();
test('detects iPadOS desktop Safari without misidentifying ordinary Macs or Android',()=>{
 assert.ok(device({userAgent:'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)'}));
 assert.ok(device({userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',platform:'MacIntel',maxTouchPoints:5}));
 assert.equal(device({userAgent:'Macintosh',maxTouchPoints:0}),false);
 assert.equal(device({userAgent:'Android',maxTouchPoints:5}),false);
});
test('rapid nearby taps are detected; slow taps and distant multitouch are not',()=>{
 const p={at:100,x:50,y:50};
 assert.ok(rapid(p,{at:230,x:55,y:53}));
 assert.equal(rapid(p,{at:500,x:55,y:53}),false);
 assert.equal(rapid(p,{at:230,x:90,y:90}),false);
 assert.equal(rapid(null,p),false);
});
test('touch default is suppressed before rapid-action deduplication, without removing game handlers',()=>{
 const start=html.indexOf('function press(btn,ev){'),end=html.indexOf("root.addEventListener('pointerdown'",start);
 const body=html.slice(start,end);
 assert.ok(body.indexOf('ev.preventDefault()')>=0&&body.indexOf('ev.preventDefault()')<body.indexOf('now-(last.get(btn)'));
 assert.match(body,/btn\.click\(\)/);
 assert.match(body,/mobileFire=true;fire/);
 assert.match(html,/touch-action:pan-y/);
});
