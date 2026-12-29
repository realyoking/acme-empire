// 《補習社帝國》老師 Boss 戰 — FPS arena vs Billy Au (Rivals-style)
// Left joystick / WASD to move, drag to aim, fire button / click to shoot pencils.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const container = document.getElementById('bossArena');
let renderer, scene, camera, clock, raf = null, ready = false;
let billy, billySprite, billyPos = new THREE.Vector3(0, 0, -9);
let billyTarget = new THREE.Vector3(0, 0, -9);
let player = { pos: new THREE.Vector3(0, 1.65, 8.5), yaw: 0, pitch: 0, hp: 100 };
let boss = { hp: 300, maxHp: 300, throwTimer: 2.2, strafeTimer: 0, rage: false };
let projectiles = [], tracers = [];
let keys = {}, joy = { x: 0, y: 0, active: false };
let ammo = 12, reloading = false, firing = false, lastShot = 0;
let callbacks = { onWin: () => {}, onLose: () => {}, onHud: () => {} };
let gunGroup, muzzleFlash;
const ARENA = { x: 8.6, zMin: -11.5, zMax: 10.5 };

function mat(color, rough = 0.85) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0.02 });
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
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

async function init() {
  if (renderer) return;
  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  container.appendChild(renderer.domElement);
  renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none';

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1a2440);
  scene.fog = new THREE.Fog(0x1a2440, 24, 46);
  camera = new THREE.PerspectiveCamera(72, 1, 0.1, 100);
  clock = new THREE.Clock();

  scene.add(new THREE.HemisphereLight(0xfff6e6, 0x5a4a6a, 1.0));
  const sun = new THREE.DirectionalLight(0xfff0d6, 2.1);
  sun.position.set(-8, 14, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -14; sun.shadow.camera.right = 14;
  sun.shadow.camera.top = 14; sun.shadow.camera.bottom = -14;
  scene.add(sun);
  const red = new THREE.PointLight(0xff4444, 12, 22);
  red.position.set(0, 4.5, -10);
  scene.add(red);

  buildArena();
  await buildBilly();
  buildGun();
  bindControls();
  resize();
  window.addEventListener('resize', resize);
  ready = true;
}

function buildArena() {
  const floorTex = canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = '#c98d54'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < 6; r++) {
      g.fillStyle = r % 2 ? '#bd8148' : '#d69c5e';
      g.fillRect(0, r * h / 6, w, h / 6);
      g.fillStyle = 'rgba(110,64,26,.6)'; g.fillRect(0, r * h / 6, w, 3);
    }
  });
  floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping;
  floorTex.repeat.set(4, 5);
  const floor = new THREE.Mesh(new THREE.BoxGeometry(19, 0.3, 25),
    new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.85 }));
  floor.position.set(0, -0.15, -0.5); floor.receiveShadow = true;
  scene.add(floor);

  // walls
  const wallC = 0xe8d9bd;
  scene.add(box(19, 6, 0.4, wallC, 0, 3, -12.7));
  scene.add(box(19, 6, 0.4, wallC, 0, 3, 11.7));
  scene.add(box(0.4, 6, 25, 0xdfcda9, -9.5, 3, -0.5));
  scene.add(box(0.4, 6, 25, 0xdfcda9, 9.5, 3, -0.5));
  scene.add(box(19, 0.7, 0.45, 0xd64550, 0, 5.6, -12.68));
  scene.add(box(0.45, 0.7, 25, 0x2b5cc4, -9.48, 5.6, -0.5));
  scene.add(box(0.45, 0.7, 25, 0x2b5cc4, 9.48, 5.6, -0.5));

  // giant blackboard behind Billy
  const boardTex = canvasTexture(1024, 380, (g, w, h) => {
    g.fillStyle = '#1d4634'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#f7f7ea'; g.textAlign = 'center';
    g.font = 'bold 92px "PingFang TC","Microsoft JhengHei",sans-serif';
    g.fillText('BILLY AU', w / 2, 130);
    g.font = '56px "PingFang TC","Microsoft JhengHei",sans-serif';
    g.fillText('如是者 · 掙扎 · 罰抄三次', w / 2, 230);
    g.fillStyle = '#ffd166';
    g.font = 'bold 52px sans-serif';
    g.fillText('SSS · SAS · ASA · 先除後乘', w / 2, 320);
  });
  const board = new THREE.Group();
  board.add(box(11, 4.1, 0.25, 0x9a6a38, 0, 0, 0));
  const face = new THREE.Mesh(new THREE.PlaneGeometry(10.5, 3.65),
    new THREE.MeshStandardMaterial({ map: boardTex, roughness: 0.9 }));
  face.position.z = 0.15;
  board.add(face);
  board.position.set(0, 3.1, -12.4);
  scene.add(board);

  // cover desks (two rows) + crates
  const loader = new GLTFLoader();
  loader.load('assets/models/desk.glb', (gltf) => {
    const proto = gltf.scene;
    [[-4.5, -4], [0, -4.6], [4.5, -4], [-4.5, 2.5], [4.5, 2.5], [-2.2, -8], [2.2, -8]].forEach(([x, z]) => {
      const d = proto.clone(true);
      d.position.set(x, 0, z);
      d.scale.setScalar(3.1);
      d.rotation.y = (Math.random() - 0.5) * 0.5;
      d.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      scene.add(d);
    });
  });
  [[-7.5, -1, 0xd64550], [7.5, -1, 0x2b5cc4], [-7.5, 6, 0xffc400], [7.5, 6, 0x35c759]].forEach(([x, z, c]) => {
    scene.add(box(1.7, 1.7, 1.7, c, x, 0.85, z));
    scene.add(box(1.2, 1.2, 1.2, 0xf3e3c8, x, 2.3, z));
  });
  // pillars
  [-6, 6].forEach((x) => {
    scene.add(box(1.1, 6, 1.1, 0xb9c6dd, x, 3, -0.5));
    scene.add(box(1.3, 0.5, 1.3, 0x33415c, x, 0.25, -0.5));
  });
}

async function buildBilly() {
  const texLoader = new THREE.TextureLoader();
  const tex = await texLoader.loadAsync('assets/char-billy.webp').catch(() => null);
  billy = new THREE.Group();
  if (tex) {
    tex.colorSpace = THREE.SRGBColorSpace;
    const aspect = tex.image.width / tex.image.height;
    billySprite = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6 * aspect, 2.6),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.08, side: THREE.DoubleSide }));
    billySprite.position.y = 1.32;
    billy.add(billySprite);
  }
  const blob = new THREE.Mesh(new THREE.CircleGeometry(0.85, 24),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3 }));
  blob.rotation.x = -Math.PI / 2; blob.position.y = 0.03;
  billy.add(blob);
  billy.position.copy(billyPos);
  scene.add(billy);
}

function buildGun() {
  gunGroup = new THREE.Group();
  // chunky pencil blaster
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.62, 14), mat(0xffc400, 0.5));
  body.rotation.x = Math.PI / 2;
  gunGroup.add(body);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.18, 14), mat(0xf3d9ae, 0.6));
  tip.rotation.x = -Math.PI / 2; tip.position.z = -0.4;
  gunGroup.add(tip);
  const lead = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.09, 10), mat(0x222222, 0.4));
  lead.rotation.x = -Math.PI / 2; lead.position.z = -0.52;
  gunGroup.add(lead);
  const eraser = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.09, 14), mat(0xff8fab, 0.6));
  eraser.rotation.x = Math.PI / 2; eraser.position.z = 0.35;
  gunGroup.add(eraser);
  const grip = box(0.07, 0.24, 0.1, 0x33415c, 0, -0.15, 0.12);
  grip.rotation.x = 0.25;
  gunGroup.add(grip);
  const sight = box(0.03, 0.09, 0.03, 0xd64550, 0, 0.1, -0.18);
  gunGroup.add(sight);
  muzzleFlash = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10),
    new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0 }));
  muzzleFlash.position.z = -0.58;
  gunGroup.add(muzzleFlash);
  gunGroup.position.set(0.34, -0.32, -0.75);
  camera.add(gunGroup);
  scene.add(camera);
}

function resize() {
  if (!renderer) return;
  const w = container.clientWidth || window.innerWidth;
  const h = container.clientHeight || window.innerHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

let lookPointer = null, lastLX = 0, lastLY = 0;
function bindControls() {
  const el = renderer.domElement;
  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') { firing = true; }
    else if (lookPointer === null) { lookPointer = e.pointerId; lastLX = e.clientX; lastLY = e.clientY; }
  });
  window.addEventListener('pointermove', (e) => {
    if (e.pointerId !== lookPointer) return;
    player.yaw -= (e.clientX - lastLX) * 0.0042;
    player.pitch = THREE.MathUtils.clamp(player.pitch - (e.clientY - lastLY) * 0.0042, -0.9, 0.9);
    lastLX = e.clientX; lastLY = e.clientY;
  });
  const endPointer = (e) => {
    if (e.pointerId === lookPointer) lookPointer = null;
    if (e.pointerType === 'mouse') firing = false;
  };
  window.addEventListener('pointerup', endPointer);
  window.addEventListener('pointercancel', endPointer);
  window.addEventListener('keydown', (e) => { keys[e.key.toLowerCase()] = true; });
  window.addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });

  // joystick
  const joyBase = document.getElementById('joyBase');
  const joyKnob = document.getElementById('joyKnob');
  if (joyBase) {
    let joyId = null;
    const setKnob = (dx, dy) => {
      joyKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    };
    joyBase.addEventListener('pointerdown', (e) => {
      joyId = e.pointerId; joy.active = true;
      joyBase.setPointerCapture(e.pointerId);
      moveJoy(e);
    });
    const moveJoy = (e) => {
      if (e.pointerId !== joyId) return;
      const r = joyBase.getBoundingClientRect();
      let dx = e.clientX - (r.left + r.width / 2);
      let dy = e.clientY - (r.top + r.height / 2);
      const len = Math.hypot(dx, dy), max = r.width / 2 - 8;
      if (len > max) { dx = dx / len * max; dy = dy / len * max; }
      joy.x = dx / max; joy.y = dy / max;
      setKnob(dx, dy);
    };
    joyBase.addEventListener('pointermove', moveJoy);
    const endJoy = (e) => {
      if (e.pointerId !== joyId) return;
      joyId = null; joy.active = false; joy.x = 0; joy.y = 0;
      setKnob(0, 0);
    };
    joyBase.addEventListener('pointerup', endJoy);
    joyBase.addEventListener('pointercancel', endJoy);
  }
  const fireBtn = document.getElementById('fireBtn');
  if (fireBtn) {
    fireBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); firing = true; });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) =>
      fireBtn.addEventListener(ev, () => { firing = false; }));
  }
  const reloadBtn = document.getElementById('reloadBtn');
  if (reloadBtn) reloadBtn.addEventListener('click', reload);
}

function reload() {
  if (reloading || ammo === 12) return;
  reloading = true;
  callbacks.onHud({ ammo, reloading: true });
  setTimeout(() => {
    ammo = 12; reloading = false;
    callbacks.onHud({ ammo, reloading: false });
  }, 1100);
}

const raycaster = new THREE.Raycaster();
function shoot(now) {
  if (reloading || now - lastShot < 0.16) return;
  if (ammo <= 0) { reload(); return; }
  lastShot = now;
  ammo--;
  callbacks.onHud({ ammo, reloading });
  if (ammo === 0) reload();
  // recoil + flash
  gunGroup.position.z = -0.66;
  muzzleFlash.material.opacity = 0.95;
  muzzleFlash.scale.setScalar(0.8 + Math.random() * 0.7);
  // spread
  const dir = new THREE.Vector3(
    (Math.random() - 0.5) * 0.014, (Math.random() - 0.5) * 0.014, -1)
    .applyQuaternion(camera.quaternion).normalize();
  raycaster.set(camera.position, dir);
  const hits = billySprite ? raycaster.intersectObject(billySprite, false) : [];
  let endPoint = camera.position.clone().addScaledVector(dir, 30);
  if (hits.length) {
    endPoint = hits[0].point;
    const headshot = hits[0].point.y > billyPos.y + 2.0;
    const dmg = headshot ? 26 : 14;
    boss.hp = Math.max(0, boss.hp - dmg);
    if (billySprite) {
      billySprite.material.color.set(0xff8888);
      setTimeout(() => billySprite && billySprite.material.color.set(0xffffff), 90);
    }
    callbacks.onHud({ bossHp: boss.hp, bossMax: boss.maxHp, hit: dmg, headshot });
    if (boss.hp <= 0) { endBattle(true); return; }
    if (!boss.rage && boss.hp <= boss.maxHp / 2) {
      boss.rage = true;
      callbacks.onHud({ rage: true });
    }
  }
  // tracer
  const geo = new THREE.BufferGeometry().setFromPoints([
    camera.position.clone().add(new THREE.Vector3(0.25, -0.22, 0).applyQuaternion(camera.quaternion)),
    endPoint,
  ]);
  const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.9 }));
  scene.add(line);
  tracers.push({ line, life: 0.07 });
}

function throwPaper() {
  const paper = new THREE.Group();
  const sheet = box(0.62, 0.8, 0.03, 0xffffff, 0, 0, 0);
  paper.add(sheet);
  paper.add(box(0.4, 0.08, 0.045, 0xd64550, 0, 0.22, 0));
  paper.add(box(0.45, 0.06, 0.045, 0x33415c, 0, -0.05, 0));
  paper.add(box(0.45, 0.06, 0.045, 0x33415c, 0, -0.22, 0));
  paper.position.copy(billyPos).add(new THREE.Vector3(0, 1.9, 0.4));
  const target = player.pos.clone();
  target.x += (Math.random() - 0.5) * 1.6;
  target.y = 1.35 + (Math.random() - 0.5) * 0.5;
  const vel = target.sub(paper.position).normalize().multiplyScalar(boss.rage ? 13.5 : 10.5);
  scene.add(paper);
  projectiles.push({ mesh: paper, vel, spin: (Math.random() - 0.5) * 14 });
}

let ended = false;
function endBattle(won) {
  if (ended) return;
  ended = true;
  firing = false;
  setTimeout(() => {
    stopLoop();
    if (won) callbacks.onWin(); else callbacks.onLose();
  }, won ? 900 : 600);
  if (won && billy) {
    billy.rotation.z = 0.0; // fall handled in loop via ended flag
  }
}
function stopLoop() {
  if (raf) cancelAnimationFrame(raf);
  raf = null;
}

function loop() {
  raf = requestAnimationFrame(loop);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;

  if (!ended) {
    // movement
    const speed = 5.4;
    let mx = joy.x, mz = joy.y;
    if (keys.w) mz -= 1; if (keys.s) mz += 1;
    if (keys.a) mx -= 1; if (keys.d) mx += 1;
    const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }
    const sin = Math.sin(player.yaw), cos = Math.cos(player.yaw);
    const fwd = new THREE.Vector3(-sin, 0, -cos);
    const right = new THREE.Vector3(cos, 0, -sin);
    player.pos.addScaledVector(fwd, -mz * speed * dt);
    player.pos.addScaledVector(right, mx * speed * dt);
    player.pos.x = THREE.MathUtils.clamp(player.pos.x, -ARENA.x, ARENA.x);
    player.pos.z = THREE.MathUtils.clamp(player.pos.z, ARENA.zMin, ARENA.zMax);
    if (firing) shoot(t);
  }

  camera.position.copy(player.pos);
  camera.position.y = player.pos.y + Math.sin(t * 2.2) * 0.02;
  camera.rotation.order = 'YXZ';
  camera.rotation.y = player.yaw;
  camera.rotation.x = player.pitch;
  gunGroup.position.z += (-0.75 - gunGroup.position.z) * 0.25;
  gunGroup.position.y = -0.32 + Math.sin(t * 2.2) * 0.008;
  if (muzzleFlash.material.opacity > 0) muzzleFlash.material.opacity -= dt * 14;

  // Billy AI: strafe between points, face player, throw papers
  if (billy && !ended) {
    boss.strafeTimer -= dt;
    if (boss.strafeTimer <= 0) {
      boss.strafeTimer = boss.rage ? 1.1 + Math.random() : 1.8 + Math.random() * 1.4;
      billyTarget.set((Math.random() - 0.5) * 13, 0, -6.5 - Math.random() * 4.5);
    }
    const dir = billyTarget.clone().sub(billyPos); dir.y = 0;
    const dist = dir.length();
    if (dist > 0.15) {
      dir.normalize();
      billyPos.addScaledVector(dir, dt * (boss.rage ? 4.6 : 3.1));
    }
    billy.position.copy(billyPos);
    billy.position.y = Math.abs(Math.sin(t * 7)) * 0.06;
    billy.rotation.y = Math.atan2(player.pos.x - billyPos.x, player.pos.z - billyPos.z);
    boss.throwTimer -= dt;
    if (boss.throwTimer <= 0) {
      boss.throwTimer = boss.rage ? 1.15 + Math.random() * 0.6 : 1.9 + Math.random() * 0.9;
      throwPaper();
      if (boss.rage && Math.random() < 0.45) setTimeout(throwPaper, 220);
      callbacks.onHud({ bossThrow: true });
    }
  }
  if (ended && billy && boss.hp <= 0) {
    billy.rotation.x = Math.max(-Math.PI / 2, billy.rotation.x - dt * 3);
  }

  // projectiles
  projectiles = projectiles.filter((p) => {
    p.mesh.position.addScaledVector(p.vel, dt);
    p.mesh.rotation.z += p.spin * dt;
    p.mesh.rotation.y += p.spin * 0.6 * dt;
    const d = p.mesh.position.distanceTo(new THREE.Vector3(player.pos.x, 1.4, player.pos.z));
    if (d < 0.85 && !ended) {
      player.hp = Math.max(0, player.hp - (boss.rage ? 13 : 10));
      callbacks.onHud({ playerHp: player.hp, hurt: true });
      scene.remove(p.mesh);
      if (player.hp <= 0) endBattle(false);
      return false;
    }
    if (p.mesh.position.length() > 40 || p.mesh.position.y < 0) {
      scene.remove(p.mesh);
      return false;
    }
    return true;
  });
  tracers = tracers.filter((tr) => {
    tr.life -= dt;
    tr.line.material.opacity = Math.max(0, tr.life / 0.07) * 0.9;
    if (tr.life <= 0) { scene.remove(tr.line); return false; }
    return true;
  });

  renderer.render(scene, camera);
}

window.AcmeBoss = {
  async start(opts) {
    callbacks = Object.assign(callbacks, opts || {});
    await init();
    resize();
    // reset fight
    ended = false;
    player = { pos: new THREE.Vector3(0, 1.65, 8.5), yaw: 0, pitch: 0, hp: 100 };
    boss = { hp: 300, maxHp: 300, throwTimer: 2.4, strafeTimer: 0, rage: false };
    billyPos.set(0, 0, -9);
    billyTarget.set(0, 0, -9);
    if (billy) { billy.rotation.set(0, 0, 0); billy.position.copy(billyPos); }
    projectiles.forEach((p) => scene.remove(p.mesh));
    projectiles = [];
    ammo = 12; reloading = false; firing = false;
    callbacks.onHud({ bossHp: boss.hp, bossMax: boss.maxHp, playerHp: 100, ammo, reloading: false });
    if (!raf) { clock.start(); loop(); }
    return ready;
  },
  stop: stopLoop,
};
