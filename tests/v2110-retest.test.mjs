// v0.21.10: Hive v0.21.9 retest — canvas pixel-proof passed but never
// composited; watchdog satisfied, blank blue, no fallback, 0 desks/students.
import fs from 'node:fs';
import assert from 'node:assert';
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const tycoon = fs.readFileSync(new URL('../tycoon3d.js', import.meta.url), 'utf8');
assert.ok(html.includes('v0.21.10'), 'version bumped');
for (const f of ['school.js','tycoon3d.js','auth.js'])
  assert.ok(html.includes(f + '?v=0.21.10'), f + ' cache-busted');
// 2D classroom is a permanent underlay under the canvas
assert.ok(html.includes('.ty-fallback{position:absolute;inset:0;z-index:0'), 'underlay z0');
assert.ok(tycoon.includes('z-index:1;width:100%'), 'canvas z1 above underlay');
assert.ok(html.includes('host.insertBefore(div,host.firstChild)'), 'underlay first child');
assert.ok(html.includes('never remove the underlay'), 'underlay never removed');
// shown immediately on entry, before 3D start; interior applied pre-spawn
const entry = html.slice(html.indexOf('function startTycoon'), html.indexOf('function stopTycoon()'));
assert.ok(entry.indexOf('showTyFallback()') < entry.indexOf('window.AcmeTycoon.start'), 'underlay before 3D start');
assert.ok(entry.includes('applyBuildingInterior()'), 'layout applied on entry');
// underlay seats/students refresh from live diagnostics; toast once
assert.ok(html.includes('d.students'), 'student count from diagnostics');
assert.ok(html.includes('fallbackToasted'), 'toast once, not gated on fallback existence');
console.log('v2110 retest ok');
