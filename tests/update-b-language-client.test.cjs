const {test}=require('node:test');
const assert=require('node:assert/strict');
const {makeHarness}=require('./helpers/dom-harness.cjs');
test('Ocean Breeze boots and translates static and dynamic labels through all five languages',()=>{
 const h=makeHarness({'zone90v2_language':JSON.stringify('en')},undefined,null,
 'globalThis.crownTest={select:rxSelectLanguage,show:showScreen,open:bOpen,pick:pickDevice};');
 const q=s=>h.ui.querySelector(s);
 h.api.pick(false);
 for(const [lang,quick,theme,back] of [['en','QUICK PLAY','Themes','Back'],['ar','لعب سريع','السمات','رجوع'],['es','PARTIDA RÁPIDA','Temas','Atrás'],['fr','PARTIE RAPIDE','Thèmes','Retour'],['tr','HIZLI OYUN','Temalar','Geri'],['en','QUICK PLAY','Themes','Back']]){
  h.api.select(lang);
  assert.equal(h.ui.documentElement.lang,lang);
  assert.equal(h.ui.documentElement.dir,lang==='ar'?'rtl':'ltr');
  assert.ok(q('#bLobby [data-b-action=quick]').textContent.includes(quick));
  h.api.open('bThemesMenu');
  assert.equal(q('#bThemesMenu .z1-screen-heading').textContent,theme);
  assert.equal(q('#bThemesMenu .z1-back').textContent,back);
  h.api.show('mainMenu');
  assert.equal(JSON.parse(h.local.getItem('zone90v2_language')),lang);
 }
});
