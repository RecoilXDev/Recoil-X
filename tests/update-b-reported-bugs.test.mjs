import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createFriendParties} from '../server/z5-parties.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('party invitations expire on the server at 60 seconds and can be resent',()=>{
 let now=1000;const p=createFriendParties({clock:()=>now});p.create('a');
 const i=p.invite('a','b');assert.equal(i.expiresAt,61000);
 now=60999;assert.equal(p.pending('b').remainingMs,1);
 now=61000;assert.equal(p.pending('b'),null);assert.throws(()=>p.accept('b'),/Invite unavailable/);
 p.invite('a','b');assert.deepEqual(p.accept('b').members,['a','b']);
 p.invite('a','c');p.leave('a');assert.equal(p.pending('c'),null);
});
test('declined invitations and invitations to users who form a party are cleared',()=>{
 const p=createFriendParties();p.create('a');p.invite('a','b');assert.equal(p.decline('b'),true);assert.equal(p.pending('b'),null);p.invite('a','b');p.create('b');assert.equal(p.pending('b'),null);
});
test('online graphics revalidate while cached assets remain an offline fallback',()=>{
 const sw=read('sw.js');assert.match(sw,/coastal-hotfix-3/);
 assert.match(sw,/fetch\(event\.request,\{cache:'no-cache'\}\)/);
 const theme=sw.slice(sw.indexOf('else if(themeAssets.has'),sw.indexOf('else if(assets.includes'));
 assert.match(theme,/fetch\(request,\{cache:'no-cache'\}\)/);assert.match(theme,/stored\(url.href\)/);
});
test('localization keeps current dynamic text and does not reuse stale sources',()=>{
 const h=read('index.html');assert.match(h,/current===record\.rendered/);assert.match(h,/rxAccessibilitySettings/);
 const start=h.indexOf('const B_UI_TEXT='),end=h.indexOf('const bTextSources=',start);
 const make=new Function('language',h.slice(start,end)+';return bL;');
 assert.equal(make('ar')('Accessibility'),'إمكانية الوصول');assert.equal(make('fr')('Accessibility'),'Accessibilité');assert.equal(make('en')('Accessibility'),'Accessibility');
});
test('Android wrapper configures UTF-8 and supports renderer recovery',()=>{
 const java=read('installers/android/app/src/main/java/net/recoilx/preview/GameActivity.java');
 assert.match(java,/setDefaultTextEncodingName\("UTF-8"\)/);assert.match(java,/onRenderProcessGone/);assert.match(java,/browserFallback/);
});
