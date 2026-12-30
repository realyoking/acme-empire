// 《補習社帝國》補習街 v0.11.0（賺夠 $500 解鎖） — Roblox-tycoon style server street.
// 16 plots along one street, each player owns a centre, buildings grow
// upward through 15 levels. Real multiplayer via Cloudflare Durable Object
// WebSocket (acme-street worker); if the socket cannot connect, clearly
// labelled simulated rivals fill a few plots so the street still works.
import * as THREE from 'three';
import { ROSTER, bustCanvas } from './students.js?v=0.15.0';

const WS_BASE = 'wss://acme-street.mrchicken14pp-3ef.workers.dev/ws';
const PLOTS = 16;
const PLOT_X = i => (i - 7.5) * 8.4;                 // 16 in a row, all facing the street/camera
const PLOT_SIDE = i => -1;
const PLOT_Z = i => PLOT_SIDE(i) * 10.5;
const AVATAR_SPRITES = ['assets/char-student.webp', 'assets/student-girl1.webp',
  'assets/student-boy2.webp', 'assets/student-girl2.webp'];
const SIM_RIVALS = [
  { name: '阿軒（模擬對手）', level: 3, coins: 2400,
    stats: { seats: 14, teachers: 2, students: 6, stars: 2.2, fee: 38, teacherTypes: { assistant: 2 } } },
  { name: 'Mia（模擬對手）', level: 5, coins: 8600,
    stats: { seats: 30, teachers: 4, students: 18, stars: 3.4, fee: 55, teacherTypes: { billy: 1, assistant: 3 } } },
  { name: '小晴（模擬對手）', level: 2, coins: 900,
    stats: { seats: 8, teachers: 1, students: 3, stars: 1.6, fee: 30, teacherTypes: { assistant: 1 } } },
  { name: '阿傑（模擬對手）', level: 7, coins: 31000,
    stats: { seats: 60, teachers: 7, students: 40, stars: 4.1, fee: 72, teacherTypes: { billy: 1, windson: 1, assistant: 5 } } },
  { name: '子朗（模擬對手）', level: 4, coins: 5200,
    stats: { seats: 20, teachers: 3, students: 11, stars: 2.8, fee: 45, teacherTypes: { zhou: 1, assistant: 2 } } },
];
const WALKER_NAMES = ['阿明','小晴','阿軒','Mia','子朗','阿傑','樂樂','阿Dee','梵仔','小夜',
  '阿飛','凱琳','子謙','阿朗','阿晴','俊傑','詠詩','浩然','嘉欣','天佑','芷晴','朗軒','思穎','卓賢'];
export const FLYER_BOOST_MS = 60000, FLYER_COOLDOWN_MS = 90000;
// Same attractiveness formula as the street server (server is authoritative
// online; this copy drives the offline simulated street).
export function attractiveness(stats, spawnX, plotX) {
  const free = Math.max(0, (stats.seats || 0) - (stats.students || 0));
  if (free <= 0) return 0;
  let score = 10 + Math.pow(Math.max(1, stats.level || 1), 1.35) * 4
    + Math.min(5, Math.max(0, stats.stars == null ? 1 : stats.stars)) * 6
    + Math.min(20, stats.teachers || 0) * 5
    + Math.min(30, free) * 0.8
    - Math.min(300, stats.fee || 25) * 0.05
    + Math.max(0, 12 - Math.abs((plotX || 0) - (spawnX || 0)) * 0.25);
  if (stats.boost) score *= 1.8;
  return Math.max(0.1, score);
}
export function chooseCentre(centres, spawnX, rand = Math.random) {
  const scored = centres.map(c => ({ c, w: attractiveness(c.stats, spawnX, c.plotX) }))
    .filter(o => o.w > 0);
  if (!scored.length) return null;
  let total = 0; for (const o of scored) total += o.w;
  let roll = rand() * total;
  for (const o of scored) { roll -= o.w; if (roll <= 0) return o.c; }
  return scored[scored.length - 1].c;
}

let renderer, scene, camera, clock, raf = null, built = false, running = false;
let opts = null;              // callbacks + building data from index.html
let plots = [];               // {group, owner|null, buildingGroup}
let ownPlot = -1, ownId = null;
let avatar, avatarLabel, avatarPos = new THREE.Vector3(0, 0, 4.5), avatarDir = 1, moving = false;
let remotes = new Map();      // id -> {sprite,label,target:Vector3,dir,plot}
let npcs = [];               // walking students （搶學生）
let walkerTimer = 3, localBoostUntil = 0, lastFlyerAt = 0;
let joyVec = { x: 0, y: 0 }, keys = {};
let camPan = { x: 0, z: 0 };
let ws = null, wsStreet = 1, wsTries = 0, wsOnline = false, simulated = false;
let lastSend = 0, lastSentPos = { x: 999, z: 999 };
let clouds = [], beamMat = null;
const raycaster = new THREE.Raycaster();
const texCache = {};

function mat(color, rough = 0.85) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0.03 });
}
function box(w, h, d, color, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  return m;
}
function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function loadTex(src) {
  if (!texCache[src]) {
    texCache[src] = new THREE.TextureLoader().load(src);
    texCache[src].colorSpace = THREE.SRGBColorSpace;
  }
  return texCache[src];
}
function rr(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
function hex(c) { return '#' + c.toString(16).padStart(6, '0'); }
function shade(c, f) {
  const r = Math.min(255, ((c >> 16) & 255) * f), g = Math.min(255, ((c >> 8) & 255) * f),
    b = Math.min(255, (c & 255) * f);
  return `rgb(${r|0},${g|0},${b|0})`;
}

// ---------- building facade / sign textures ----------
function facadeTexture(b, ownerName, isOwn) {
  const floors = b.floors;
  return canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = hex(b.color); g.fillRect(0, 0, w, h);
    // subtle vertical stripes so walls are not flat colour
    g.fillStyle = 'rgba(255,255,255,.07)';
    for (let x = 0; x < w; x += 64) g.fillRect(x, 0, 30, h);
    g.fillStyle = 'rgba(0,0,0,.08)';
    for (let x = 32; x < w; x += 64) g.fillRect(x, 0, 8, h);
    // sign band
    const signH = 86;
    g.fillStyle = b.level >= 8 ? '#10234d' : '#fff8e7';
    rr(g, 26, 16, w - 52, signH, 18); g.fill();
    g.lineWidth = 6; g.strokeStyle = b.level >= 8 ? '#ffc400' : '#1c2340'; g.stroke();
    g.textAlign = 'center';
    g.fillStyle = b.level >= 8 ? '#ffd34d' : '#1c2340';
    const title = ((isOwn ? '★ ' : '') + ownerName).slice(0, 13);
    g.font = `900 ${title.length > 8 ? 34 : 44}px "PingFang TC","Microsoft JhengHei",sans-serif`;
    g.fillText(title, w / 2, 62, w - 80);
    g.font = '800 30px "PingFang TC","Microsoft JhengHei",sans-serif';
    g.fillStyle = b.level >= 8 ? '#fff' : '#d62839';
    g.fillText(`Lv${b.level} ${b.name}`, w / 2, 94, w - 90);
    // windows
    const top = signH + 34, bottom = h - 128;
    const rows = Math.max(1, Math.min(9, floors));
    const cols = 4;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const wx = 52 + c * 112, wy = top + r * ((bottom - top) / rows);
        const wh = Math.min(64, (bottom - top) / rows - 18);
        const lit = b.level >= 13 || ((r * 7 + c * 3 + b.level) % 4 === 0);
        g.fillStyle = '#1c2340'; rr(g, wx - 4, wy - 4, 76, wh + 8, 8); g.fill();
        const grad = g.createLinearGradient(0, wy, 0, wy + wh);
        if (lit) { grad.addColorStop(0, '#fff3b0'); grad.addColorStop(1, '#ffd34d'); }
        else { grad.addColorStop(0, '#bfe6ff'); grad.addColorStop(1, '#5aa7d6'); }
        g.fillStyle = grad; rr(g, wx, wy, 68, wh, 6); g.fill();
        g.fillStyle = 'rgba(255,255,255,.55)';
        g.beginPath(); g.moveTo(wx + 8, wy + wh); g.lineTo(wx + 34, wy); g.lineTo(wx + 48, wy);
        g.lineTo(wx + 22, wy + wh); g.closePath(); g.fill();
      }
    }
    // door + awning + step
    g.fillStyle = '#d62839';
    g.beginPath(); g.moveTo(176, h - 118); g.lineTo(336, h - 118); g.lineTo(352, h - 84);
    g.lineTo(160, h - 84); g.closePath(); g.fill();
    g.fillStyle = 'rgba(255,255,255,.85)';
    for (let x = 186; x < 340; x += 34) g.fillRect(x, h - 116, 15, 30);
    g.fillStyle = '#24304f'; rr(g, 206, h - 86, 100, 86, 10); g.fill();
    g.fillStyle = '#9fd8f5'; rr(g, 218, h - 76, 34, 66, 6); g.fill(); rr(g, 260, h - 76, 34, 66, 6); g.fill();
    g.fillStyle = '#ffc400'; g.beginPath(); g.arc(250, h - 42, 5, 0, 7); g.fill();
    // ground floor side windows / posters
    g.fillStyle = '#fff8e7'; rr(g, 56, h - 96, 92, 70, 8); g.fill();
    g.strokeStyle = '#1c2340'; g.lineWidth = 4; g.stroke();
    g.fillStyle = '#d62839'; g.font = '900 30px "PingFang TC",sans-serif';
    g.fillText('招生中', 102, h - 52);
    g.fillStyle = '#fff8e7'; rr(g, 364, h - 96, 92, 70, 8); g.fill(); g.stroke();
    g.fillStyle = '#1f9d4d'; g.fillText('0→100分', 410, h - 52);
  });
}
function sideTexture(b) {
  return canvasTexture(256, 512, (g, w, h) => {
    g.fillStyle = shade(b.color, 0.82); g.fillRect(0, 0, w, h);
    const rows = Math.max(1, Math.min(9, b.floors));
    for (let r = 0; r < rows; r++) for (let c = 0; c < 2; c++) {
      const wx = 36 + c * 112, wy = 60 + r * ((h - 130) / rows);
      const wh = Math.min(58, (h - 130) / rows - 16);
      g.fillStyle = '#1c2340'; rr(g, wx - 3, wy - 3, 72, wh + 6, 7); g.fill();
      g.fillStyle = b.level >= 13 ? '#ffd34d' : '#8fc7e8';
      rr(g, wx, wy, 66, wh, 5); g.fill();
    }
  });
}
function emptyPlotTexture() {
  return canvasTexture(384, 256, (g, w, h) => {
    g.fillStyle = '#fff8e7'; rr(g, 8, 8, w - 16, h - 16, 22); g.fill();
    g.lineWidth = 8; g.strokeStyle = '#1c2340'; g.stroke();
    g.textAlign = 'center'; g.fillStyle = '#d62839';
    g.font = '900 84px "PingFang TC","Microsoft JhengHei",sans-serif';
    g.fillText('待租', w / 2, 118);
    g.fillStyle = '#42506e'; g.font = '800 36px "PingFang TC",sans-serif';
    g.fillText('空地 · 等新校長', w / 2, 182);
  });
}
function labelSprite(text, own) {
  const tex = canvasTexture(384, 96, (g, w, h) => {
    g.fillStyle = own ? '#ffc400' : 'rgba(255,248,231,.95)';
    rr(g, 34, 10, w - 68, 62, 30); g.fill();
    g.lineWidth = 5; g.strokeStyle = '#1c2340'; g.stroke();
    g.fillStyle = '#1c2340'; g.textAlign = 'center';
    const label = text.slice(0, 12);
    g.font = `900 ${label.length > 8 ? 30 : 38}px "PingFang TC","Microsoft JhengHei",sans-serif`;
    g.fillText(label, w / 2, 54, w - 84);
  });
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sp.scale.set(2.6, 0.65, 1);
  return sp;
}
function studentSprite(student, scale = 1.55) {
  const tex = new THREE.CanvasTexture(bustCanvas(student));
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sp.scale.set(scale * 0.74, scale, 1);
  sp.center.set(0.5, 0.08);
  return sp;
}
function charSprite(src, scale = 1.9) {
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: loadTex(src), transparent: true, depthWrite: false }));
  sp.scale.set(scale, scale, 1);
  sp.center.set(0.5, 0.08);
  return sp;
}

// ---------- scene ----------
function tree(x, z, s = 1) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 1.5, 8), mat(0x8a5a33));
  trunk.position.y = 0.75; trunk.castShadow = true; g.add(trunk);
  [[0, 2.1, 0, 1.05], [-0.62, 1.65, 0.15, 0.72], [0.62, 1.7, -0.1, 0.78]].forEach(([x2, y, z2, r]) => {
    const c = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 14), mat(0x3da35d, 0.95));
    c.position.set(x2, y, z2); c.castShadow = true; g.add(c);
  });
  g.position.set(x, 0, z); g.scale.setScalar(s);
  return g;
}
function lamp(x, z) {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 3.4, 8), mat(0x33415c, 0.6));
  pole.position.y = 1.7; pole.castShadow = true; g.add(pole);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12),
    new THREE.MeshStandardMaterial({ color: 0xfff3b0, emissive: 0xffd34d, emissiveIntensity: 0.9 }));
  bulb.position.y = 3.5; g.add(bulb);
  g.position.set(x, 0, z);
  return g;
}
function buildScene(container) {
  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);
  renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none';

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x8fd3f4);
  scene.fog = new THREE.Fog(0xa8dcf5, 70, 150);
  camera = new THREE.PerspectiveCamera(55, 1, 0.1, 300);
  clock = new THREE.Clock();

  scene.add(new THREE.HemisphereLight(0xdff4ff, 0x8a9a6a, 1.05));
  const sun = new THREE.DirectionalLight(0xfff2d8, 2.0);
  sun.position.set(24, 38, 20);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -45; sun.shadow.camera.right = 45;
  sun.shadow.camera.top = 35; sun.shadow.camera.bottom = -35;
  sun.shadow.camera.far = 110;
  scene.add(sun); scene.add(sun.target);
  scene.userData.sun = sun;

  // ground: grass base, road, sidewalks
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(220, 90), mat(0x7ec850, 1));
  grass.rotation.x = -Math.PI / 2; grass.position.y = -0.03; grass.receiveShadow = true;
  scene.add(grass);
  const roadTex = canvasTexture(512, 256, (g, w, h) => {
    g.fillStyle = '#3c4657'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,.06)';
    for (let i = 0; i < 500; i++) g.fillRect(Math.random() * w, Math.random() * h, 3, 3);
    g.fillStyle = '#ffd34d';
    for (let x = 10; x < w; x += 86) g.fillRect(x, h / 2 - 5, 48, 10);
    g.fillStyle = 'rgba(255,255,255,.9)';
    g.fillRect(0, 12, w, 7); g.fillRect(0, h - 19, w, 7);
  });
  roadTex.wrapS = THREE.RepeatWrapping; roadTex.repeat.set(9, 1);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(150, 8.4),
    new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.95 }));
  road.rotation.x = -Math.PI / 2; road.receiveShadow = true;
  scene.add(road);
  [-5.9, 5.9].forEach(z => {
    const walkTex = canvasTexture(256, 128, (g, w, h) => {
      g.fillStyle = '#e8ddc8'; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(120,100,70,.45)'; g.lineWidth = 3;
      for (let x = 0; x <= w; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
      g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
    });
    walkTex.wrapS = THREE.RepeatWrapping; walkTex.repeat.set(16, 1);
    const walk = new THREE.Mesh(new THREE.PlaneGeometry(150, 3.4),
      new THREE.MeshStandardMaterial({ map: walkTex, roughness: 1 }));
    walk.rotation.x = -Math.PI / 2; walk.position.set(0, 0.01, z); walk.receiveShadow = true;
    scene.add(walk);
  });
  // zebra crossings
  [-21, 0, 21].forEach(x => {
    for (let i = 0; i < 5; i++) {
      const stripe = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.85), mat(0xffffff, 0.9));
      stripe.rotation.x = -Math.PI / 2;
      stripe.position.set(x, 0.02, -3.2 + i * 1.6);
      stripe.receiveShadow = true;
      scene.add(stripe);
    }
  });

  // distant HK skyline + hills + clouds
  for (let i = 0; i < 34; i++) {
    const hgt = 7 + ((i * 37) % 17);
    const b = box(4 + (i % 4), hgt, 4, i % 3 ? 0x9db8cc : 0x7d9db5,
      -78 + i * 4.8, hgt / 2, i % 2 ? -34 - (i % 5) * 2 : 36 + (i % 4) * 2);
    b.castShadow = false;
    scene.add(b);
  }
  for (let i = 0; i < 7; i++) {
    const cloud = new THREE.Group();
    [[0, 0, 0, 2.6], [2.2, -0.3, 0, 1.9], [-2.2, -0.4, 0, 1.7]].forEach(([x, y, z, r]) => {
      const s = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12),
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, transparent: true, opacity: 0.92 }));
      s.position.set(x, y, z); s.scale.y = 0.55; cloud.add(s);
    });
    cloud.position.set(-60 + i * 19, 24 + (i % 3) * 3.5, -26 + (i % 4) * 13);
    clouds.push(cloud); scene.add(cloud);
  }

  // plots
  plots = [];
  for (let i = 0; i < PLOTS; i++) {
    const group = new THREE.Group();
    group.position.set(PLOT_X(i), 0, PLOT_Z(i));
    if (PLOT_SIDE(i) > 0) group.rotation.y = Math.PI;
    scene.add(group);
    plots.push({ group, owner: null, building: null });
    renderPlot(i);
    // street furniture between plots
    if (i !== 7) {
      scene.add(tree(PLOT_X(i) + 4.2, PLOT_SIDE(i) * 6.4, 0.95 + (i % 3) * 0.14));
    }
    if (i % 2 === 0) scene.add(lamp(PLOT_X(i), PLOT_SIDE(i) * 4.9));
  }
  // foreground trees on the near sidewalk for depth
  for (let x = -52; x <= 52; x += 17.5) scene.add(tree(x + 3, 7.4, 0.8));
  // street name arch at centre
  const archTex = canvasTexture(1024, 160, (g, w, h) => {
    g.fillStyle = '#10234d'; rr(g, 6, 6, w - 12, h - 12, 34); g.fill();
    g.lineWidth = 7; g.strokeStyle = '#ffc400'; g.stroke();
    g.textAlign = 'center'; g.fillStyle = '#ffd34d';
    g.font = '900 72px "PingFang TC","Microsoft JhengHei",sans-serif';
    g.fillText('補習街 · ACME STREET', w / 2, 104);
  });
  const arch = new THREE.Mesh(new THREE.PlaneGeometry(13, 2.05),
    new THREE.MeshStandardMaterial({ map: archTex, transparent: true, side: THREE.DoubleSide }));
  arch.position.set(0, 7.6, 0);
  scene.add(arch);
  [-6.8, 6.8].forEach(x => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 7.6, 10), mat(0xd62839, 0.6));
    post.position.set(x, 3.8, 0); post.castShadow = true; scene.add(post);
  });

  // own avatar
  avatar = charSprite(AVATAR_SPRITES[0], 2.35);
  avatar.position.copy(avatarPos);
  scene.add(avatar);
  avatarLabel = null;

  bindInput(container);
  resize();
  window.addEventListener('resize', resize);
  built = true;
}

function renderPlot(i) {
  const plot = plots[i];
  if (plot.building) {
    plot.group.remove(plot.building);
    plot.building.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => {
        if (m.map) m.map.dispose(); m.dispose();
      });
    });
    plot.building = null;
  }
  const g = new THREE.Group();
  g.userData.plot = i;
  const owner = plot.owner;
  // plot slab + pavement edge
  const slab = box(7.6, 0.22, 6.4, owner ? 0xd9c9a8 : 0xa8d98a, 0, 0.11, 0);
  slab.castShadow = false;
  g.add(slab);

  if (!owner) {
    // empty plot: grass, 待租 board, little fence, tree
    const board = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.4),
      new THREE.MeshStandardMaterial({ map: emptyPlotTexture(), transparent: true, side: THREE.DoubleSide }));
    board.position.set(0, 1.9, 1.6);
    g.add(board);
    [-1.3, 1.3].forEach(x => {
      const post = box(0.16, 1.5, 0.16, 0x8a5a33, x, 0.75, 1.55);
      g.add(post);
    });
    for (let x = -3.3; x <= 3.3; x += 1.1) g.add(box(0.14, 0.85, 0.08, 0xffffff, x, 0.45, 3.05));
    g.add(box(7, 0.12, 0.08, 0xffffff, 0, 0.72, 3.05));
    const t = tree(-2.7, -1.4, 0.85); g.add(t);
    const t2 = tree(2.8, -0.6, 0.65); g.add(t2);
  } else {
    const b = opts.buildings[owner.level - 1];
    const isOwn = i === ownPlot;
    const height = 2.5 + b.floors * 1.55;
    const width = 6.1 + Math.min(1.1, b.level * 0.07);
    const depth = 4.6;
    const front = new THREE.MeshStandardMaterial({ map: facadeTexture(b, owner.name, isOwn), roughness: 0.85 });
    const side = new THREE.MeshStandardMaterial({ map: sideTexture(b), roughness: 0.9 });
    const roof = mat(shadeNum(b.color, 0.62), 0.95);
    const body = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth),
      [side, side, roof, roof, front, side]);
    body.position.set(0, height / 2 + 0.2, -0.5);
    body.castShadow = true; body.receiveShadow = true;
    body.userData.plot = i;
    g.add(body);
    // parapet + roof trim
    const trim = box(width + 0.35, 0.34, depth + 0.35, b.level >= 15 ? 0xffc400 : 0xffffff,
      0, height + 0.34, -0.5);
    g.add(trim);
    // entrance step + planters
    g.add(box(2.4, 0.22, 1.0, 0xb9c6dd, 0, 0.2, 2.15));
    [-2.5, 2.5].forEach(x => {
      g.add(box(0.9, 0.55, 0.9, 0xc46a4a, x, 0.42, 2.0));
      const bush = new THREE.Mesh(new THREE.SphereGeometry(0.52, 14, 10), mat(0x3da35d, 0.95));
      bush.position.set(x, 0.95, 2.0); bush.castShadow = true; g.add(bush);
    });
    if (b.level >= 8) {
      // LED sign glow strip
      const led = new THREE.Mesh(new THREE.BoxGeometry(width * 0.92, 0.2, 0.12),
        new THREE.MeshStandardMaterial({ color: 0xffd34d, emissive: 0xffb300, emissiveIntensity: 1.6 }));
      led.position.set(0, height - 0.35, depth / 2 - 0.42);
      g.add(led);
    }
    if (b.level >= 11) {
      // rooftop ACME sign
      const signTex = canvasTexture(512, 128, (gg, w, h) => {
        gg.fillStyle = '#10234d'; rr(gg, 4, 4, w - 8, h - 8, 24); gg.fill();
        gg.lineWidth = 6; gg.strokeStyle = '#ffc400'; gg.stroke();
        gg.textAlign = 'center'; gg.fillStyle = '#ffd34d';
        gg.font = '900 72px sans-serif'; gg.fillText('ACME ★', w / 2, 88);
      });
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 1.15),
        new THREE.MeshStandardMaterial({ map: signTex, transparent: true, side: THREE.DoubleSide,
          emissive: 0x664d00, emissiveIntensity: 0.35 }));
      sign.position.set(0, height + 1.25, -0.5);
      g.add(sign);
      [-1.8, 1.8].forEach(x => g.add(box(0.14, 0.8, 0.14, 0x33415c, x, height + 0.6, -0.5)));
    }
    if (b.level >= 14) {
      // helipad
      const padTex = canvasTexture(256, 256, (gg, w, h) => {
        gg.fillStyle = '#33415c'; gg.beginPath(); gg.arc(128, 128, 124, 0, 7); gg.fill();
        gg.lineWidth = 10; gg.strokeStyle = '#ffd34d';
        gg.beginPath(); gg.arc(128, 128, 104, 0, 7); gg.stroke();
        gg.fillStyle = '#fff'; gg.textAlign = 'center';
        gg.font = '900 130px sans-serif'; gg.fillText('H', 128, 172);
      });
      const pad = new THREE.Mesh(new THREE.CircleGeometry(1.9, 28),
        new THREE.MeshStandardMaterial({ map: padTex, transparent: true }));
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(0, height + 0.53, -0.5);
      g.add(pad);
    }
    if (b.level >= 15) {
      // golden crown + light beam landmark
      const crown = new THREE.Group();
      const band = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.7, 0.8, 8, 1, true),
        new THREE.MeshStandardMaterial({ color: 0xffc400, metalness: 0.55, roughness: 0.3,
          emissive: 0x8a5a00, emissiveIntensity: 0.45, side: THREE.DoubleSide }));
      crown.add(band);
      for (let k = 0; k < 8; k++) {
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.5, 6),
          new THREE.MeshStandardMaterial({ color: 0xffd34d, metalness: 0.55, roughness: 0.3,
            emissive: 0x8a5a00, emissiveIntensity: 0.4 }));
        const a = k / 8 * Math.PI * 2;
        spike.position.set(Math.cos(a) * 1.55, 1.05, Math.sin(a) * 1.55);
        crown.add(spike);
        const gem = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10),
          new THREE.MeshStandardMaterial({ color: k % 2 ? 0xd62839 : 0x2b7de9,
            emissive: k % 2 ? 0xd62839 : 0x2b7de9, emissiveIntensity: 0.7 }));
        gem.position.set(Math.cos(a) * 1.68, 0, Math.sin(a) * 1.68);
        crown.add(gem);
      }
      crown.position.set(0, height + 1.6, -0.5);
      crown.userData.spin = true;
      g.add(crown);
      beamMat = new THREE.MeshBasicMaterial({ color: 0xffe98a, transparent: true, opacity: 0.32,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.7, 46, 18, 1, true), beamMat);
      beam.position.set(0, height + 24, -0.5);
      g.add(beam);
    }
    if (isOwn) {
      // golden outline ring so you can spot your own centre
      const ring = new THREE.Mesh(new THREE.RingGeometry(3.9, 4.25, 40),
        new THREE.MeshBasicMaterial({ color: 0xffc400, transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(0, 0.26, 0.4);
      ring.userData.pulse = true;
      g.add(ring);
    }
  }
  g.traverse(o => { if (o.isMesh && o.userData.plot == null) o.userData.plot = i; });
  plot.building = g;
  plot.group.add(g);
}
function shadeNum(c, f) {
  const r = Math.min(255, ((c >> 16) & 255) * f), g = Math.min(255, ((c >> 8) & 255) * f),
    b = Math.min(255, (c & 255) * f);
  return (r << 16) | (g << 8) | b;
}

// ---------- walking students （搶學生 v0.15.0） ----------
// Students spawn at either end of the street, walk the pavement and enrol
// at ONE centre chosen by attractiveness. Online the server decides and
// broadcasts; offline the same formula runs locally vs simulated rivals.
// Only new walkers are contested — nobody's enrolled students get stolen.
function centreStats(plotIdx) {
  const owner = plots[plotIdx].owner;
  if (!owner) return null;
  const st = owner.stats || {};
  return {
    level: owner.level, stars: st.stars, teachers: st.teachers,
    seats: st.seats, students: st.students, fee: st.fee,
    boost: !!st.boost || (plotIdx === ownPlot && Date.now() < localBoostUntil),
  };
}
function spawnWalkerVisual(msg) {
  const student = ROSTER[Math.abs(msg.studentId || 0) % ROSTER.length];
  const sprite = studentSprite(student, 1.7);
  const label = labelSprite(msg.studentName || student.name, false);
  label.scale.set(1.7, 0.43, 1);
  const npc = {
    sprite, label, name: msg.studentName || student.name,
    studentId: msg.studentId, target: msg.plot,
    ownerId: msg.ownerId, ownerName: msg.ownerName,
    pos: new THREE.Vector3(msg.spawnX, 0, -5.9),
    dir: msg.dir || (msg.spawnX < 0 ? 1 : -1),
    speed: 3.4 + Math.random() * 0.9, phase: Math.random() * 9,
    state: msg.plot == null ? 'pass' : 'walk', counted: false,
  };
  sprite.position.copy(npc.pos);
  scene.add(sprite); scene.add(label);
  npcs.push(npc);
  if (npc.target != null && opts.onWalkerChosen) {
    opts.onWalkerChosen({
      studentName: npc.name, plot: npc.target, ownerId: npc.ownerId,
      ownerName: npc.ownerName, own: npc.target === ownPlot,
    });
  }
}
function spawnLocalWalker() {
  const fromLeft = Math.random() < 0.5;
  const spawnX = fromLeft ? -58 : 58;
  const centres = plots.map((p, i) => p.owner ? {
    plot: i, plotX: PLOT_X(i), ownerId: p.owner.id, ownerName: p.owner.name,
    stats: centreStats(i),
  } : null).filter(Boolean);
  const chosen = chooseCentre(centres, spawnX);
  spawnWalkerVisual({
    studentId: Math.floor(Math.random() * ROSTER.length),
    studentName: WALKER_NAMES[Math.floor(Math.random() * WALKER_NAMES.length)],
    spawnX, dir: fromLeft ? 1 : -1,
    plot: chosen ? chosen.plot : null,
    ownerId: chosen ? chosen.ownerId : null,
    ownerName: chosen ? chosen.ownerName : null,
  });
}
function updateNpcs(dt, time) {
  // offline / simulated street: spawn walkers locally on a timer
  if (!wsOnline) {
    walkerTimer -= dt;
    if (walkerTimer <= 0) {
      walkerTimer = (Date.now() < localBoostUntil ? 4.5 : 7) + Math.random() * 4;
      if (plots.some(p => p.owner)) spawnLocalWalker();
    }
  }
  for (let i = npcs.length - 1; i >= 0; i--) {
    const npc = npcs[i];
    let done = false;
    if (npc.state === 'walk') {
      const doorX = PLOT_X(npc.target);
      const dx = doorX - npc.pos.x;
      if (Math.abs(dx) < 0.35) npc.state = 'enter';
      else {
        npc.dir = dx >= 0 ? 1 : -1;
        npc.pos.x += npc.dir * Math.min(Math.abs(dx), npc.speed * dt);
        npc.pos.z += (-5.9 - npc.pos.z) * Math.min(1, dt * 3);
      }
    } else if (npc.state === 'enter') {
      npc.pos.z -= npc.speed * 0.85 * dt; // up the step to the door
      if (npc.pos.z <= PLOT_SIDE(npc.target) * 7.7) {
        if (!npc.counted) {
          npc.counted = true;
          if (npc.target === ownPlot && opts.onStudentEnter)
            opts.onStudentEnter({ studentName: npc.name, studentId: npc.studentId });
          // simulated rival actually gains the student (fills their seats)
          const owner = plots[npc.target] && plots[npc.target].owner;
          if (owner && owner.simulated && owner.stats)
            owner.stats.students = Math.min(owner.stats.seats, (owner.stats.students || 0) + 1);
        }
        done = true;
      }
    } else { // pass: every centre full, walk through and leave
      npc.pos.x += npc.dir * npc.speed * dt;
      if (Math.abs(npc.pos.x) > 64) done = true;
    }
    if (done) {
      scene.remove(npc.sprite); scene.remove(npc.label);
      npcs.splice(i, 1);
      continue;
    }
    npc.sprite.position.set(npc.pos.x,
      Math.abs(Math.sin(time * 7.5 + npc.phase)) * 0.13, npc.pos.z);
    npc.sprite.scale.x = 1.7 * 0.74 * (npc.dir >= 0 ? 1 : -1);
    npc.label.position.set(npc.pos.x, 2.05, npc.pos.z);
  }
}

// ---------- input ----------
function bindInput(container) {
  const el = renderer.domElement;
  let down = null;
  el.addEventListener('pointerdown', e => {
    down = { x: e.clientX, y: e.clientY, t: Date.now(), moved: 0 };
  });
  el.addEventListener('pointermove', e => {
    if (!down) return;
    const dx = e.clientX - down.x, dy = e.clientY - down.y;
    down.moved = Math.max(down.moved, Math.hypot(dx, dy));
    if (down.moved > 8) {
      camPan.x = THREE.MathUtils.clamp(camPan.x - dx * 0.012, -7, 7);
      camPan.z = THREE.MathUtils.clamp(camPan.z - dy * 0.012, -4, 4);
      down.x = e.clientX; down.y = e.clientY;
    }
  });
  el.addEventListener('pointerup', e => {
    if (!down) return;
    const wasTap = down.moved < 8 && Date.now() - down.t < 450;
    down = null;
    if (!wasTap) return;
    const rect = el.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(plots.map(p => p.building).filter(Boolean), true);
    if (hits.length && hits[0].object.userData.plot != null && opts.onTapPlot) {
      opts.onTapPlot(hits[0].object.userData.plot);
    }
  });
  // joystick (DOM in index.html)
  const joy = document.getElementById('stJoy');
  const knob = document.getElementById('stJoyKnob');
  if (joy && knob) {
    let joyId = null;
    const setKnob = (dx, dy) => {
      knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    };
    joy.addEventListener('pointerdown', e => {
      joyId = e.pointerId; joy.setPointerCapture(e.pointerId);
      move(e);
    });
    const move = e => {
      if (e.pointerId !== joyId) return;
      const r = joy.getBoundingClientRect();
      let dx = e.clientX - (r.left + r.width / 2);
      let dy = e.clientY - (r.top + r.height / 2);
      const len = Math.hypot(dx, dy), max = r.width / 2 - 8;
      if (len > max) { dx = dx / len * max; dy = dy / len * max; }
      setKnob(dx, dy);
      joyVec.x = dx / max; joyVec.y = dy / max;
    };
    joy.addEventListener('pointermove', move);
    const end = e => {
      if (e.pointerId !== joyId) return;
      joyId = null; joyVec.x = 0; joyVec.y = 0; setKnob(0, 0);
    };
    joy.addEventListener('pointerup', end);
    joy.addEventListener('pointercancel', end);
  }
  window.addEventListener('keydown', e => { keys[e.key.toLowerCase()] = true; });
  window.addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
}
function resize() {
  if (!renderer) return;
  const c = renderer.domElement.parentElement;
  const w = c.clientWidth || window.innerWidth, h = c.clientHeight || window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = camera.aspect < 0.8 ? 62 : 52;
  camera.updateProjectionMatrix();
}

// ---------- multiplayer ----------
function ownData() { return opts.getOwn(); }
function setStatus(text) { if (opts.onStatus) opts.onStatus(text, simulated); }
function emitRanking() {
  if (!opts.onRanking) return;
  const list = plots.map((p, i) => p.owner ? {
    plot: i, name: p.owner.name, level: p.owner.level, coins: p.owner.coins || 0,
    own: i === ownPlot, simulated: !!p.owner.simulated,
    stats: p.owner.stats || null,
  } : null).filter(Boolean)
    .sort((a, b) => b.level - a.level || b.coins - a.coins);
  opts.onRanking(list);
}
function applyPlayers(players) {
  const seen = new Set();
  for (const p of players) {
    seen.add(p.id);
    const isOwn = p.id === ownId;
    const prev = plots[p.plot].owner;
    plots[p.plot].owner = { id: p.id, name: p.name || '學生', level: p.level || 1,
      coins: p.coins || 0, stats: p.stats || (prev && prev.stats) || null };
    if (!prev || prev.id !== p.id || prev.level !== p.level || prev.name !== p.name) renderPlot(p.plot);
    if (!isOwn) upsertRemote(p);
  }
  // clear plots whose owner left
  plots.forEach((plot, i) => {
    if (plot.owner && plot.owner.id && !seen.has(plot.owner.id) && i !== ownPlot) {
      plot.owner = null; renderPlot(i);
    }
  });
  for (const [id, r] of remotes) {
    if (!seen.has(id)) {
      scene.remove(r.sprite); if (r.label) scene.remove(r.label);
      remotes.delete(id);
    }
  }
  emitRanking();
}
function upsertRemote(p) {
  let r = remotes.get(p.id);
  if (!r) {
    const sprite = charSprite(AVATAR_SPRITES[(p.plot + 1) % AVATAR_SPRITES.length], 2.15);
    sprite.position.set(p.x || 0, 0, p.z || 4.5);
    scene.add(sprite);
    r = { sprite, label: null, target: new THREE.Vector3(p.x || 0, 0, p.z || 4.5), dir: p.dir || 1, name: '' };
    remotes.set(p.id, r);
  }
  r.target.set(p.x || 0, 0, p.z || 4.5);
  r.dir = p.dir || 1;
  if (r.name !== p.name) {
    r.name = p.name;
    if (r.label) scene.remove(r.label);
    r.label = labelSprite(p.name || '學生', false);
    scene.add(r.label);
  }
}
function connect(street) {
  wsStreet = street;
  setStatus(`連線緊去補習街 ${street} 號…`);
  let socket;
  try { socket = new WebSocket(`${WS_BASE}?street=${street}`); }
  catch { return connectFailed(); }
  ws = socket;
  const failTimer = setTimeout(() => {
    if (ws === socket && !wsOnline) { try { socket.close(); } catch {} connectFailed(); }
  }, 4500);
  socket.addEventListener('open', () => {
    const own = ownData();
    socket.send(JSON.stringify({
      type: 'join', name: own.name, level: own.level, coins: own.coins,
      x: avatarPos.x, z: avatarPos.z, stats: own.stats || null,
    }));
  });
  socket.addEventListener('message', e => {
    let msg; try { msg = JSON.parse(e.data); } catch { return; }
    if (msg.type === 'welcome') {
      clearTimeout(failTimer);
      wsOnline = true; simulated = false; wsTries = 0;
      ownId = msg.id; ownPlot = msg.plot;
      clearSimulated();
      const own = ownData();
      plots[ownPlot].owner = { id: ownId, name: own.name, level: own.level,
        coins: own.coins, stats: own.stats || null };
      avatarPos.set(PLOT_X(ownPlot), 0, PLOT_SIDE(ownPlot) * 6.2);
      renderPlot(ownPlot);
      applyPlayers(msg.players || []);
      setStatus(`🟢 補習街 ${wsStreet} 號 · ${(msg.players || []).length} 人在線`);
      emitRanking();
    } else if (msg.type === 'full') {
      clearTimeout(failTimer);
      wsOnline = false;
      if (wsStreet < 20) connect(wsStreet + 1);
      else connectFailed();
    } else if (msg.type === 'presence') {
      applyPlayers(msg.players || []);
      setStatus(`🟢 補習街 ${wsStreet} 號 · ${(msg.players || []).length} 人在線`);
    } else if (msg.type === 'pos') {
      if (msg.id !== ownId) {
        upsertRemote(msg);
        const plot = plots[msg.plot];
        if (plot && plot.owner && plot.owner.id === msg.id &&
            (plot.owner.level !== msg.level || plot.owner.name !== msg.name)) {
          plot.owner.level = msg.level; plot.owner.name = msg.name;
          plot.owner.coins = msg.coins;
          renderPlot(msg.plot); emitRanking();
        } else if (plot && plot.owner) {
          plot.owner.coins = msg.coins;
        }
        if (plot && plot.owner && msg.stats) plot.owner.stats = msg.stats;
      }
    } else if (msg.type === 'walker') {
      spawnWalkerVisual(msg);
    } else if (msg.type === 'flyer') {
      const plot = plots[msg.plot];
      if (plot && plot.owner && plot.owner.id === msg.id) {
        plot.owner.stats = Object.assign({}, plot.owner.stats, { boost: true });
        setTimeout(() => {
          if (plot.owner && plot.owner.stats) plot.owner.stats.boost = false;
        }, Math.max(0, (msg.boostUntil || 0) - Date.now()));
      }
      if (opts.onFlyer) opts.onFlyer(msg);
    } else if (msg.type === 'flyerDenied') {
      if (opts.onFlyerDenied) opts.onFlyerDenied(msg.retryMs || 0);
    } else if (msg.type === 'leave') {
      const r = remotes.get(msg.id);
      if (r) { scene.remove(r.sprite); if (r.label) scene.remove(r.label); remotes.delete(msg.id); }
      if (plots[msg.plot] && plots[msg.plot].owner && plots[msg.plot].owner.id === msg.id) {
        plots[msg.plot].owner = null; renderPlot(msg.plot);
      }
      emitRanking();
    }
  });
  socket.addEventListener('close', () => {
    clearTimeout(failTimer);
    if (ws !== socket) return;
    const wasOnline = wsOnline;
    wsOnline = false; ws = null;
    if (!running) return;
    if (wasOnline) {
      setStatus('🔴 斷咗線，重新連線緊…');
      setTimeout(() => { if (running && !wsOnline) connect(wsStreet); }, 2000);
    }
  });
  socket.addEventListener('error', () => {});
}
function clearSimulated() {
  plots.forEach((plot, i) => {
    if (plot.owner && plot.owner.simulated) { plot.owner = null; renderPlot(i); }
  });
}
function connectFailed() {
  if (!running || wsOnline) return;
  wsTries++;
  if (wsTries <= 2) {
    setStatus('連線唔到，試多次…');
    setTimeout(() => { if (running && !wsOnline) connect(wsStreet); }, 1800);
    return;
  }
  // Offline fallback: simulated rivals, clearly labelled.
  simulated = true;
  if (ownPlot < 0) {
    ownPlot = 2;
    const own = ownData();
    plots[ownPlot].owner = { id: 'own', name: own.name, level: own.level,
      coins: own.coins, stats: own.stats || null };
    avatarPos.set(PLOT_X(ownPlot), 0, PLOT_SIDE(ownPlot) * 6.2);
    renderPlot(ownPlot);
  }
  const spots = [1, 4, 6, 9, 12];
  SIM_RIVALS.forEach((r, k) => {
    const i = spots[k];
    if (i === ownPlot || plots[i].owner) return;
    plots[i].owner = { id: 'sim' + k, name: r.name, level: r.level, coins: r.coins,
      simulated: true, stats: JSON.parse(JSON.stringify(r.stats)) };
    renderPlot(i);
  });
  setStatus('🟡 離線模式 · 模擬對手（連唔到 server）');
  emitRanking();
}
function sendPos(force) {
  if (!ws || !wsOnline || ws.readyState !== 1) return;
  const now = performance.now();
  const movedFar = Math.hypot(avatarPos.x - lastSentPos.x, avatarPos.z - lastSentPos.z) > 0.04;
  if (!force && now - lastSend < 110) return;
  if (!force && !movedFar && now - lastSend < 900) return;
  lastSend = now;
  lastSentPos = { x: avatarPos.x, z: avatarPos.z };
  const own = ownData();
  ws.send(JSON.stringify({
    type: 'pos', x: +avatarPos.x.toFixed(2), z: +avatarPos.z.toFixed(2),
    dir: avatarDir, name: own.name, level: own.level, coins: own.coins,
    stats: own.stats || null,
  }));
}
function sendUpdate() {
  if (!ws || !wsOnline || ws.readyState !== 1) return;
  const own = ownData();
  ws.send(JSON.stringify({ type: 'update', name: own.name, level: own.level,
    coins: own.coins, stats: own.stats || null }));
}

// ---------- main loop ----------
function animate() {
  if (!running) return;
  raf = requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const time = clock.elapsedTime;

  // movement: joystick + WASD/arrows, relative to camera (street runs along X)
  let mx = joyVec.x, mz = joyVec.y;
  if (keys['a'] || keys['arrowleft']) mx -= 1;
  if (keys['d'] || keys['arrowright']) mx += 1;
  if (keys['w'] || keys['arrowup']) mz -= 1;
  if (keys['s'] || keys['arrowdown']) mz += 1;
  const len = Math.hypot(mx, mz);
  moving = len > 0.12;
  if (moving) {
    const speed = 7.2 * Math.min(1, len);
    avatarPos.x = THREE.MathUtils.clamp(avatarPos.x + mx / (len || 1) * speed * dt, -62, 62);
    avatarPos.z = THREE.MathUtils.clamp(avatarPos.z + mz / (len || 1) * speed * dt, -7.6, 7.6);
    if (Math.abs(mx) > 0.15) avatarDir = mx >= 0 ? 1 : -1;
    camPan.x *= 0.96; camPan.z *= 0.96;
  }
  avatar.position.set(avatarPos.x,
    moving ? Math.abs(Math.sin(time * 9)) * 0.16 : Math.sin(time * 2.2) * 0.04, avatarPos.z);
  avatar.scale.x = 2.35 * avatarDir;
  if (avatarLabel) avatarLabel.position.set(avatarPos.x, 2.95, avatarPos.z);
  sendPos(false);

  // remote avatars smooth toward targets
  for (const r of remotes.values()) {
    const before = r.sprite.position.clone();
    r.sprite.position.lerp(new THREE.Vector3(r.target.x, 0, r.target.z), Math.min(1, dt * 9));
    const dist = before.distanceTo(r.sprite.position);
    r.sprite.position.y = dist > 0.004 ? Math.abs(Math.sin(time * 9)) * 0.15 : 0;
    r.sprite.scale.x = 2.15 * (r.dir >= 0 ? 1 : -1);
    if (r.label) r.label.position.set(r.sprite.position.x, 2.8, r.sprite.position.z);
  }

  updateNpcs(dt, time);
  clouds.forEach((c, i) => {
    c.position.x += dt * (0.35 + i * 0.05);
    if (c.position.x > 85) c.position.x = -85;
  });
  // crown spin / ring pulse / beam shimmer
  plots.forEach(p => {
    if (!p.building) return;
    p.building.traverse(o => {
      if (o.userData.spin) o.rotation.y += dt * 0.7;
      if (o.userData.pulse) {
        const s = 1 + Math.sin(time * 3.2) * 0.045;
        o.scale.set(s, s, 1);
      }
    });
  });
  if (beamMat) beamMat.opacity = 0.26 + Math.sin(time * 2.4) * 0.09;

  // camera follow (portrait-friendly: higher + further back)
  const portrait = camera.aspect < 0.8;
  const camTarget = new THREE.Vector3(
    avatarPos.x + camPan.x, 0, avatarPos.z * 0.35 + camPan.z);
  const camPos = new THREE.Vector3(
    camTarget.x, portrait ? 30 : 24, camTarget.z + (portrait ? 27 : 30));
  camera.position.lerp(camPos, Math.min(1, dt * 4.5));
  camera.lookAt(camTarget.x, 1.6 + Math.max(0, (ownData().level - 6)) * 0.6, camTarget.z - 2.5);
  const sun = scene.userData.sun;
  if (sun) {
    sun.position.set(avatarPos.x + 24, 38, 20);
    sun.target.position.set(avatarPos.x, 0, 0);
  }
  renderer.render(scene, camera);
}

// ---------- public API ----------
window.AcmeStreet = {
  start(container, options) {
    opts = options;
    if (!built) buildScene(container);
    running = true;
    resize();
    const own = ownData();
    if (avatarLabel) scene.remove(avatarLabel);
    avatarLabel = labelSprite(own.name, true);
    scene.add(avatarLabel);
    // show own building immediately on a tentative plot while connecting;
    // the server welcome may move it to the assigned plot.
    if (ownPlot < 0) {
      ownPlot = 2;
      plots[ownPlot].owner = { id: 'own', name: own.name, level: own.level,
        coins: own.coins, stats: own.stats || null };
      avatarPos.set(PLOT_X(ownPlot), 0, PLOT_SIDE(ownPlot) * 6.2);
      renderPlot(ownPlot);
    } else {
      plots[ownPlot].owner = { id: ownId || 'own', name: own.name, level: own.level,
        coins: own.coins, stats: own.stats || null };
      renderPlot(ownPlot);
    }
    camera.position.set(avatarPos.x, 30, avatarPos.z + 27);
    clock.getDelta();
    animate();
    if (!wsOnline && !ws) { wsTries = 0; connect(1); }
    else if (wsOnline) { sendUpdate(); emitRanking(); }
    emitRanking();
  },
  stop() {
    running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = null;
    joyVec.x = 0; joyVec.y = 0;
    // keep the socket open in the background so your centre stays on the
    // street while you manage the classroom; position heartbeat pauses.
  },
  refreshOwn() {
    if (!built || ownPlot < 0) return;
    const own = ownData();
    plots[ownPlot].owner = { id: ownId || 'own', name: own.name, level: own.level,
      coins: own.coins, stats: own.stats || null };
    renderPlot(ownPlot);
    if (avatarLabel) scene.remove(avatarLabel);
    avatarLabel = labelSprite(own.name, true);
    scene.add(avatarLabel);
    sendUpdate();
    emitRanking();
  },
  plotInfo(i) {
    const p = plots[i];
    return {
      plot: i, owner: p && p.owner ? { ...p.owner } : null,
      own: i === ownPlot, simulated: !!(p && p.owner && p.owner.simulated),
    };
  },
  ownPlotIndex() { return ownPlot; },
  isOnline() { return wsOnline; },
  isSimulated() { return simulated; },
  // 派傳單: returns {ok} or {ok:false, retryMs}; caller pays the coins.
  flyer() {
    const now = Date.now();
    if (now - lastFlyerAt < FLYER_COOLDOWN_MS)
      return { ok: false, retryMs: FLYER_COOLDOWN_MS - (now - lastFlyerAt) };
    lastFlyerAt = now;
    localBoostUntil = now + FLYER_BOOST_MS;
    if (wsOnline && ws && ws.readyState === 1)
      ws.send(JSON.stringify({ type: 'flyer' }));
    return { ok: true, boostUntil: localBoostUntil };
  },
  boostLeftMs() { return Math.max(0, localBoostUntil - Date.now()); },
  flyerCooldownMs() {
    return Math.max(0, FLYER_COOLDOWN_MS - (Date.now() - lastFlyerAt));
  },
  focusOwn() {
    if (ownPlot >= 0) avatarPos.set(PLOT_X(ownPlot), 0, PLOT_SIDE(ownPlot) * 6.2);
  },
};
