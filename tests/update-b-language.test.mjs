import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const start=html.indexOf('const B_UI_TEXT='),end=html.indexOf('const bTextSources=',start);
assert.ok(start>=0&&end>start);
const make=new Function('language',html.slice(start,end)+';return {bL,B_UI_TEXT};');
test('B localization covers all five supported languages and dynamic placeholders',()=>{
 for(const lang of ['en','ar','es','fr','tr']){
  const {bL,B_UI_TEXT}=make(lang);
  assert.ok(B_UI_TEXT.size>=80);
  for(const [key,row] of B_UI_TEXT){assert.equal(row.length,5,key);assert.ok(row.every(v=>typeof v==='string'&&v.length));for(const tr of row)assert.deepEqual([...tr.matchAll(/\{(\d+)\}/g)].map(m=>m[1]).sort(),[...key.matchAll(/\{(\d+)\}/g)].map(m=>m[1]).sort(),key);}
  assert.match(bL('Friends ({0} online)',12),/12/);
  assert.ok(!bL('Next reward · {0} · {1}',5,'Aero').includes('{'));
 }
 assert.equal(make('ar').bL('QUICK PLAY'),'لعب سريع');
 assert.equal(make('tr').bL('THEMES'),'TEMALAR');
 assert.equal(make('en').bL('QUICK PLAY'),'QUICK PLAY');
});
test('Aero solid geometry is registered independently of graphics settings',()=>{
 const start=html.indexOf('function bBuildAeroMap('),end=html.indexOf('function buildMap()',start);
 const build=html.slice(start,end);
 assert.match(build,/obstacles\.push\(\{x,z,w:sx,d:sz,h\}\)/);
 assert.match(build,/solid\(x,0,\.35,59,6,glass\)/);
 assert.match(build,/solid\(-32,z,\.6,\.6,6,white\)/);
 assert.doesNotMatch(build,/rxTvUltraLight|v91EffectiveGraphics/);
});
