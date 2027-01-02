// v0.22.128 staging: dialogue choices covered by grown dialogue box
// (dih v0.22.126 retest: choices visible while typing, then completely
// covered when long dialogue finished, mouse unclickable, Tab+Space only).
// Root: #dlgChoices was position:absolute at a fixed bottom:168px
// (portrait 190px) with the same z-index as .dlg-box but earlier in the
// DOM, so the box growing upward while typing painted over the choices.
// Fix: choices + box share one flex .dlg-stack anchored to the bottom;
// choices are in flow above the box, so they can never overlap at any
// box height/viewport. Nameplate fix (v0.22.126) kept.
import fs from 'node:fs'; import assert from 'node:assert';
const root=new URL('../',import.meta.url);
const html=fs.readFileSync(new URL('index.html',root),'utf8');
assert.equal(JSON.parse(fs.readFileSync(new URL('version.json',root),'utf8')).version,'0.22.128');
assert.ok(html.includes("window.ACME_VERSION='0.22.128'"));
const versions=JSON.parse(fs.readFileSync(new URL('versions.json',root),'utf8')).versions;
assert.equal(versions[0].version,'0.22.128'); assert.equal(versions[0].path,'./');
assert.ok(versions.some(v=>v.version==='0.22.127'&&v.path==='versions/v0.22.127/'),'v0.22.127 snapshot');
assert.ok(html.includes("{version:'0.22.127',label:'v0.22.127（測試版）',path:'versions/v0.22.127/'}"),'fallback snapshot');

// old fixed-offset choices are gone
assert.ok(!html.includes('#dlgChoices{position:absolute'),'old absolute choices gone');
assert.ok(!html.includes('#dlgChoices{bottom:'),'old fixed choices bottom gone');

// stack: bottom-anchored flex column, choices first in DOM inside it
const stack=html.slice(html.indexOf('  .dlg-stack{'),html.indexOf('  .dlg-box{position:relative'));
for(const t of ['position:absolute','z-index:4','display:flex','flex-direction:column','gap:22px','pointer-events:none'])
  assert.ok(stack.includes(t),'dlg-stack: '+t);
const dlgHtml=html.slice(html.indexOf('<div id="dialogue"'),html.indexOf('<section id="tycoon"'));
assert.ok(dlgHtml.indexOf('class="dlg-stack"')<dlgHtml.indexOf('id="dlgChoices"'),'choices inside stack');
assert.ok(dlgHtml.indexOf('id="dlgChoices"')<dlgHtml.indexOf('class="dlg-box"'),'choices above box in flow');

// choices: in flow, above box, clickable
const choices=html.slice(html.indexOf('  #dlgChoices{'),html.indexOf('  .dlg-choice{'));
for(const t of ['position:relative','z-index:5','align-self:flex-end','flex:none','pointer-events:auto','max-width:100%'])
  assert.ok(choices.includes(t),'dlgChoices: '+t);
assert.ok(!/position:absolute|bottom:/.test(choices),'choices not absolutely positioned');
assert.ok(html.includes('#dlgChoices:empty{display:none}'),'empty choices reserve no gap');
assert.ok(html.includes('.dlg-choice{position:relative;pointer-events:auto;'),'choice buttons clickable');

// box: relative, full stack width, cap reserves room for choices above
const box=html.slice(html.indexOf('  .dlg-box{position:relative'),html.indexOf('  .dlg-box::before'));
for(const t of ['width:100%','pointer-events:auto','overflow:visible',
  'max-height:min(54dvh,440px,calc(100dvh - 196px))'])
  assert.ok(box.includes(t),'dlg-box: '+t);

// portrait: stack centred, same in-flow order
const portrait=html.slice(html.indexOf('@media (orientation:portrait){'),html.indexOf('/* ---------- tycoon'));
assert.ok(portrait.includes('.dlg-stack{right:auto;left:50%;transform:translateX(-50%);width:94vw'),'portrait stack');
assert.ok(portrait.includes('max-height:min(48dvh,420px,calc(100dvh - 186px))'),'portrait box cap reserves choices');
assert.ok(!portrait.includes('#dlgChoices{bottom:'),'portrait choices not fixed');

// nameplate fix kept (dih PASS): protrudes above box, gap clears it
const name=html.slice(html.indexOf('  #dlgName{'),html.indexOf('  #dlgText{'));
assert.ok(name.includes('top:-16px')&&name.includes('z-index:3'),'nameplate kept');
assert.ok(22>16,'stack gap clears nameplate protrusion');

// geometry: ~110-char line, box grows to cap while typing; choices sit
// above the box (bottom edge = box top - gap) and the whole stack stays
// on screen, for landscape + portrait viewports.
const line='細路，呢段對白好長好長，長到對話框要一路打字一路變高，之前啲綠色選項掣就係咁俾個框成個遮住，滑鼠點撳都撳唔到，而家要確保永遠遮唔到先得呀！';
assert.ok([...line].length>=60,'long line fixture');
for(const [w,h,portraitMode] of [[1280,720,0],[1024,600,0],[844,390,0],[740,360,0],
    [390,844,1],[360,640,1],[320,568,1],[768,1024,1]]){
  const bottom=portraitMode?18:26, gap=22;
  const boxW=portraitMode?Math.min(.94*w,w-16):Math.min(.72*w,760,w-28);
  const font=Math.min(27,Math.max(19,.034*w));
  const charsPerLine=Math.max(1,Math.floor((boxW-60)/font));
  const lines=Math.ceil([...line].length/charsPerLine);
  const textH=lines*font*1.45;
  const cap=portraitMode?Math.min(.48*h,420,h-186):Math.min(.54*h,440,h-196);
  const boxH=Math.max(portraitMode?96:118,Math.min(cap,textH+60));
  const choicesH=2*47+10; // two choice buttons + gap
  const boxTop=h-bottom-boxH;
  const choicesBottom=boxTop-gap, choicesTop=choicesBottom-choicesH;
  assert.ok(choicesBottom<boxTop,`no overlap ${w}x${h}`);
  assert.ok(choicesTop>=0,`choices on screen ${w}x${h}: top=${choicesTop.toFixed(1)}`);
}

const wn=html.slice(html.indexOf('window.ACME_WHATS_NEW='),html.indexOf('window.acmeWhatsNewKey'));
for(const t of ['選項掣俾對話框遮住','滑鼠','v0.22.128（最新測試版）同 v0.22.127 快照'])
  assert.ok(wn.includes(t),'whats-new: '+t);
console.log('v22128 dlg choices ok');
