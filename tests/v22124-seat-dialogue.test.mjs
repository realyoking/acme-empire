// v0.22.127 staging: 一鍵升級全部座椅 + 長對白溢出修復
import fs from 'node:fs'; import assert from 'node:assert';
const root=new URL('../',import.meta.url);
const html=fs.readFileSync(new URL('index.html',root),'utf8');
assert.equal(JSON.parse(fs.readFileSync(new URL('version.json',root),'utf8')).version,'0.22.128');
assert.ok(html.includes("window.ACME_VERSION='0.22.128'"));
const versions=JSON.parse(fs.readFileSync(new URL('versions.json',root),'utf8')).versions;
assert.equal(versions[0].version,'0.22.128');
assert.ok(versions.some(v=>v.version==='0.22.123'&&v.path==='versions/v0.22.123/'),'v0.22.123 snapshot');
// dialogue: wrap + max-height + scroll + choices inside viewport
for(const t of ['max-height:min(54dvh,440px,calc(100dvh - 196px))','overflow-y:auto','overflow-wrap:anywhere',
  '#dlgChoices{position:relative','white-space:normal','max-width:calc(100vw - 28px)'])
  assert.ok(html.includes(t),'dialogue css: '+t);
assert.ok(!html.includes('transform:translateX(-38%)'),'old overflowing dlg-box offset gone');
assert.ok(html.includes('.dlg-choice::after{content:"";position:absolute;right:2px'),'choice arrow inside edge');
// seat bulk: shop panel, +1 / to MAX, warehouse included, cumulative tiers
for(const t of ['id="seatBulkBar"','id="seatBulk1"','id="seatBulkMax"','一鍵升級全部座椅（連倉庫）',
  'function seatBulkPlan(toMax)','function doSeatBulk(toMax)','function confirmSeatBulk()',
  'ty.warehouseChairLvs','CHAIR_TIERS[i].cost','seat.chairLv=p.toMax?6:Math.min(6,lv+1)',
  '全部升到 MAX','🪑 確認升級座椅','已取消升級座椅，冇扣錢'])
  assert.ok(html.includes(t),'seat bulk: '+t);
// cost math: Lv1 chair to MAX = 200+600+1500+4000+10000
const tiers=[0,0,200,600,1500,4000,10000];
assert.equal(tiers.slice(2).reduce((a,b)=>a+b,0),16300);
// confirm re-plans + funds check before deduct; insufficient no partial
const conf=html.slice(html.indexOf('function confirmSeatBulk'),html.indexOf('(function wireSeatBulk'));
assert.ok(conf.indexOf('closeTrainConfirm()')<conf.indexOf('ty.coins-=plan.cost'),'pending cleared first');
assert.ok(conf.indexOf('if(ty.coins<plan.cost)')<conf.indexOf('ty.coins-=plan.cost'),'funds checked');
const doFn=html.slice(html.indexOf('function doSeatBulk'),html.indexOf('function confirmSeatBulk'));
assert.ok(doFn.indexOf('if(ty.coins<plan.cost)')<doFn.indexOf('pendingSeat='),'insufficient never opens dialog');
assert.ok(!doFn.includes('confirm('),'no native confirm for seats');
// whats-new
const wn=html.slice(html.indexOf('window.ACME_WHATS_NEW='),html.indexOf('window.acmeWhatsNewKey'));
for(const t of ['一鍵升級全部座椅','長對白溢出','v0.22.128（最新測試版）同 v0.22.127 快照'])
  assert.ok(wn.includes(t),'whats-new: '+t);
console.log('v22124 seat bulk + dialogue overflow ok');
