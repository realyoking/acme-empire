// v0.15.0 street logic: attractiveness / capacity / flyer / stats cleaning,
// and client formula must match server formula exactly.
import { attractiveness, chooseCentre, cleanStats } from '../../acme-street-server/src/index.js';
import { readFileSync } from 'node:fs';
let fail = 0;
const ok = (c, m) => { console.log((c ? 'ok - ' : 'FAIL - ') + m); if (!c) fail++; };

const base = { level: 3, stars: 2.5, teachers: 2, seats: 12, students: 4, fee: 40 };
ok(attractiveness(base, -58, -20) > 0, 'normal centre attractive');
ok(attractiveness({ ...base, students: 12 }, 0, 0) === 0, 'full centre excluded (12/12)');
ok(attractiveness({ ...base, seats: 0, students: 0 }, 0, 0) === 0, 'no seats excluded');
ok(attractiveness({ ...base, level: 10 }, 0, 0) > attractiveness(base, 0, 0), 'higher building more attractive');
ok(attractiveness({ ...base, stars: 5 }, 0, 0) > attractiveness({ ...base, stars: 1 }, 0, 0), 'more stars more attractive');
ok(attractiveness({ ...base, teachers: 8 }, 0, 0) > attractiveness(base, 0, 0), 'more teachers more attractive');
ok(attractiveness({ ...base, fee: 200 }, 0, 0) < attractiveness(base, 0, 0), 'higher fee less attractive');
ok(attractiveness(base, -58, -55) > attractiveness(base, -58, 55), 'nearer centre preferred');
const boosted = attractiveness({ ...base, boost: true }, 0, 0);
ok(Math.abs(boosted - attractiveness(base, 0, 0) * 1.8) < 1e-9, 'flyer boost exactly x1.8');

// chooseCentre: full centre never picked even with huge level
const centres = [
  { plot: 1, plotX: -50, stats: { level: 15, stars: 5, teachers: 20, seats: 10, students: 10, fee: 10 } },
  { plot: 2, plotX: 50, stats: { level: 1, stars: 1, teachers: 0, seats: 4, students: 0, fee: 25 } },
];
for (let i = 0; i < 50; i++)
  if (chooseCentre(centres, 0).plot !== 2) { ok(false, 'full centre never chosen'); break; }
  else if (i === 49) ok(true, 'full centre never chosen (50 rolls)');
ok(chooseCentre([centres[0]], 0) === null, 'all full -> walker passes through (null)');
ok(chooseCentre([], 0) === null, 'no centres -> null');
// boosted centre wins more often
let wins = 0;
const duel = [
  { plot: 1, plotX: 0, stats: { ...base, boost: true } },
  { plot: 2, plotX: 0, stats: { ...base } },
];
for (let i = 0; i < 2000; i++) if (chooseCentre(duel, 0).plot === 1) wins++;
ok(wins > 1150 && wins < 1450, `boosted win share ~64% (got ${wins}/2000)`);

// cleanStats clamps + teacherTypes whitelist
const cs = cleanStats({ seats: 99999, teachers: -3, students: 5, stars: 99, fee: 'x',
  teacherTypes: { billy: 2, windson: 1, hacker: 50 } }, null);
ok(cs.seats === 1600 && cs.teachers === 0 && cs.stars === 5 && cs.fee === 25, 'stats clamped');
ok(cs.teacherTypes.billy === 2 && cs.teacherTypes.windson === 1 && !('hacker' in cs.teacherTypes),
  'teacherTypes whitelisted');
const cs2 = cleanStats(null, cs);
ok(cs2.seats === 1600 && cs2.teacherTypes.billy === 2, 'missing stats keep previous');

// client formula parity: extract attractiveness from street.js and compare
const streetSrc = readFileSync(new URL('../street.js', import.meta.url), 'utf8');
const m = streetSrc.match(/export function attractiveness[\s\S]*?\n}\n/);
ok(!!m, 'client attractiveness found in street.js');
const clientAttr = eval('(' + m[0].replace('export function attractiveness', 'function attractiveness') + ')');
for (const [st, sx, px] of [[base, -58, -20], [{ ...base, boost: true }, 58, 30],
    [{ level: 15, stars: 5, teachers: 30, seats: 100, students: 99, fee: 300 }, 0, 0],
    [{ level: 1, stars: 1, teachers: 0, seats: 4, students: 4, fee: 25 }, 0, 0]]) {
  ok(Math.abs(clientAttr(st, sx, px) - attractiveness(st, sx, px)) < 1e-9,
    'client/server formula parity ' + JSON.stringify(st.level));
}
console.log(fail ? fail + ' FAIL' : 'ALL PASS');
process.exit(fail ? 1 : 0);
