import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const start=html.indexOf('function blocked('),end=html.indexOf('function dist(',start);
assert.ok(start>=0&&end>start);
function harness(obstacles=[],covers=[]){
 const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
 const len2=Math.hypot;
 const rx2CoverBlocked=(x,z,r)=>covers.some(c=>c.hp>0&&Math.hypot(x-clamp(x,c.x-c.w/2,c.x+c.w/2),z-clamp(z,c.z-c.d/2,c.z+c.d/2))<r);
 return new Function('obstacles','rx2CoverBlocked','clamp','len2','crownArena','ARENA_HALF',html.slice(start,end)+';return {slide,rxSweepMove,blocked};')(obstacles,rx2CoverBlocked,clamp,len2,null,30);
}
test('fast movement cannot tunnel through a thin wall in either direction',()=>{
 const {slide,blocked}=harness([{x:0,z:0,w:.12,d:5}]);
 for(const sign of [-1,1]){
  const p={x:-2*sign,z:0};slide(p,4*sign,0,.44);
  assert.ok(p.x*sign<0);assert.equal(blocked(p.x,p.z,.44),false);
 }
});
test('ordinary movement, wall sliding and arena bounds remain intact',()=>{
 const {slide,blocked}=harness([{x:0,z:0,w:.12,d:5}]);
 const p={x:-1,z:0};slide(p,.1,.12);assert.ok(Math.abs(p.x+.9)<1e-9&&Math.abs(p.z-.12)<1e-9);
 slide(p,3,1);assert.ok(p.x<0&&p.z>1);assert.equal(blocked(p.x,p.z,.44),false);
 const q={x:29,z:5};slide(q,4,0);assert.ok(q.x<=29.56);
});
test('grapple sweep stops before live cover but permits destroyed cover',()=>{
 const cover={x:0,z:0,w:.12,d:5,hp:10};
 const {rxSweepMove}=harness([], [cover]);const p={x:-3,z:0};
 assert.ok(rxSweepMove(p,8,0,.55)<3);assert.ok(p.x<0);
 cover.hp=0;const q={x:-3,z:0};assert.equal(rxSweepMove(q,8,0,.55),8);assert.equal(q.x,5);
 assert.match(html,/const moved=rxSweepMove\(probe,vec.x\*25.8,vec.z\*25.8,.55\)/);
});
test('invalid and unreasonably large movement cannot corrupt coordinates',()=>{
 const {rxSweepMove}=harness();const p={x:1,z:2};
 for(const dx of [NaN,Infinity,1e9])assert.equal(rxSweepMove(p,dx,0),0);
 assert.deepEqual(p,{x:1,z:2});
});
