// v0.22.127 staging: dialogue nameplate top clipped (dih v124 retest)
// Root: v124 put overflow-y:auto on .dlg-box, clipping #dlgName at top:-16px.
// Fix: box overflow:visible, scroll moved to #dlgText; choices unchanged.
import fs from 'node:fs'; import assert from 'node:assert';
const root=new URL('../',import.meta.url);
const html=fs.readFileSync(new URL('index.html',root),'utf8');
assert.equal(JSON.parse(fs.readFileSync(new URL('version.json',root),'utf8')).version,'0.22.128');
assert.ok(html.includes("window.ACME_VERSION='0.22.128'"));
const versions=JSON.parse(fs.readFileSync(new URL('versions.json',root),'utf8')).versions;
assert.equal(versions[0].version,'0.22.128'); assert.equal(versions[0].path,'./');
assert.ok(versions.some(v=>v.version==='0.22.127'&&v.path==='versions/v0.22.127/'),'v0.22.127 snapshot');
assert.ok(html.includes("{version:'0.22.127',label:'v0.22.127（測試版）',path:'versions/v0.22.127/'}"),'fallback snapshot');
// dlg-box must not clip/scroll; nameplate protrudes above it
const box=html.slice(html.indexOf('  .dlg-box{position:relative'),html.indexOf('  .dlg-box::before'));
assert.ok(box.includes('overflow:visible'),'dlg-box overflow visible');
assert.ok(!/overflow-y\s*:\s*auto\s*;/.test(box.replace(/\/\*[\s\S]*?\*\//g,'')),'dlg-box no longer scrolls/clips');
assert.ok(box.includes('max-height:min(54dvh,440px,calc(100dvh - 196px))'),'box cap kept');
const name=html.slice(html.indexOf('  #dlgName{'),html.indexOf('  #dlgText{'));
assert.ok(name.includes('top:-16px')&&name.includes('z-index:3'),'nameplate above box edge');
assert.ok(name.includes('line-height:1.25')&&name.includes('white-space:nowrap'),'nameplate text not clipped');
// long dialogue still wraps + scrolls, now inside #dlgText (both orientations)
const text=html.slice(html.indexOf('  #dlgText{'),html.indexOf('  #dlgNext{'));
for(const t of ['overflow-wrap:anywhere','word-break:break-word','white-space:pre-wrap',
  'max-height:calc(min(54dvh,440px,calc(100dvh - 196px)) - 62px)','overflow-y:auto','overscroll-behavior:contain'])
  assert.ok(text.includes(t),'dlgText: '+t);
assert.ok(html.includes('#dlgText{max-height:calc(min(48dvh,420px,calc(100dvh - 186px)) - 56px)}'),'portrait text cap');
// choices still inside viewport (v124 fix kept)
for(const t of ['max-width:100%','white-space:normal','max-width:calc(100vw - 28px)'])
  assert.ok(html.includes(t),'choices/viewport: '+t);
const wn=html.slice(html.indexOf('window.ACME_WHATS_NEW='),html.indexOf('window.acmeWhatsNewKey'));
for(const t of ['名牌頂部俾裁走','主角','v0.22.128（最新測試版）同 v0.22.127 快照'])
  assert.ok(wn.includes(t),'whats-new: '+t);
console.log('v22126 dlg nameplate ok');
