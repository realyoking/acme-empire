// 《補習社帝國》2.5D 經營課室 — isometric diorama classroom (Three.js)
// Real room, real furniture, real students walking in and sitting down.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';

const container = document.getElementById('tyFloor');
let renderer, scene, camera, clock, raf = null;
let desks = [];        // {group, x, z, busy}
let students = [];     // active student agents
let boardMesh, boardStars, posterMesh, teacher;
let camAngle = Math.PI / 4, camTargetAngle = Math.PI / 4;
let dragging = false, lastX = 0;
let callbacks = { onPay: () => {}, onTapStudent: () => {} };
let flyerLevel = 0;

const DESK_GRID = [
  [-3.4, -0.6], [-1.15, -0.6], [1.15, -0.6], [3.4, -0.6],
  [-3.4, 1.7], [-1.15, 1.7], [1.15, 1.7], [3.4, 1.7],
];
const SHIRTS = [0xffffff, 0xffd166, 0x8ecae6, 0xffafcc, 0xb9fbc0, 0xffc8a2];
const HAIR = [0x3a2a1c, 0x14100c, 0x5b3a1e, 0x222222];
const SKIN = [0xffd9b3, 0xf2c094, 0xe0a878];

function mat(color, rough = 0.85) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0.02 });
}
function box(w, h, d, color, x = 0, y = 0, z = 0, rough) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, rough));
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function cyl(rt, rb, h, color, x = 0, y = 0, z = 0, seg = 20) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat(color));
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function ball(r, color, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 18), mat(color, 0.7));
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

function buildRoom() {
  const room = new THREE.Group();
  // floor: warm wood planks
  const floor = box(11, 0.3, 9, 0xc98d54, 0, -0.15, 0.4);
  room.add(floor);
  for (let i = -5; i <= 5; i++) {
    room.add(box(0.06, 0.02, 9, 0xb57a42, i, 0.01, 0.4));
  }
  // base platform edge (diorama feel)
  room.add(box(11.5, 0.5, 9.5, 0x8a5a30, 0, -0.55, 0.4));
  // back wall + left wall
  room.add(box(11, 4.6, 0.3, 0xf3e3c8, 0, 2.3, -4.1));
  room.add(box(0.3, 4.6, 9, 0xeed9ba, -5.5, 2.3, 0.4));
  // skirting
  room.add(box(11, 0.35, 0.36, 0xd9b98a, 0, 0.17, -4.08));
  room.add(box(0.36, 0.35, 9, 0xd9b98a, -5.48, 0.17, 0.4));

  // blackboard with frame + chalk tray
  const board = new THREE.Group();
  board.add(box(6.4, 2.5, 0.16, 0x9a6a38, 0, 0, 0));
  boardMesh = box(6.0, 2.15, 0.2, 0x24513f, 0, 0, 0.02);
  board.add(boardMesh);
  board.add(box(6.4, 0.14, 0.4, 0x9a6a38, 0, -1.32, 0.12));
  // chalk scribbles: thin white boxes as writing lines + a triangle
  const chalk = 0xf5f5e8;
  [[-2.2, 0.65, 1.7], [-2.35, 0.3, 1.4], [-2.1, -0.05, 1.9], [0.4, 0.65, 2.0], [0.2, 0.3, 1.5], [0.55, -0.05, 1.8]]
    .forEach(([x, y, w]) => board.add(box(w, 0.07, 0.03, chalk, x, y, 0.14)));
  boardStars = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const st = ball(0.13, 0xffc400, -2.4 + i * 1.2, -0.72, 0.16);
    st.scale.z = 0.35;
    boardStars.add(st);
  }
  boardStars.visible = false;
  board.add(boardStars);
  board.position.set(-0.6, 2.55, -3.9);
  room.add(board);

  // clock
  const clockG = new THREE.Group();
  const face = cyl(0.42, 0.42, 0.1, 0xffffff, 0, 0, 0);
  face.rotation.x = Math.PI / 2;
  clockG.add(face);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.06, 10, 32), mat(0x33415c));
  clockG.add(rim);
  const hour = box(0.06, 0.26, 0.04, 0x222222, 0, 0.1, 0.08);
  const min = box(0.05, 0.36, 0.04, 0x222222, 0.12, 0.05, 0.08);
  min.rotation.z = -1.1;
  clockG.add(hour, min);
  clockG.position.set(3.9, 3.5, -3.9);
  room.add(clockG);

  // windows on left wall with sky + frames
  [-1.6, 1.2].forEach((z) => {
    const win = new THREE.Group();
    win.add(box(0.14, 2.2, 2.1, 0xffffff, 0, 0, 0));
    const sky = box(0.18, 1.95, 1.85, 0x9fd8f2, 0, 0, 0);
    sky.material = new THREE.MeshBasicMaterial({ color: 0xa8dcf5 });
    win.add(sky);
    win.add(box(0.22, 0.1, 1.9, 0xffffff, 0, 0, 0));
    win.add(box(0.22, 2.0, 0.1, 0xffffff, 0, 0, 0));
    const sun = ball(0.26, 0xffe066, 0.05, 0.55, -0.5);
    sun.material = new THREE.MeshBasicMaterial({ color: 0xffe066 });
    win.add(sun);
    win.position.set(-5.38, 2.7, z);
    room.add(win);
  });

  // door on back wall right (students enter here)
  const door = new THREE.Group();
  door.add(box(1.25, 2.9, 0.18, 0x7a4a24, 0, 0, 0));
  door.add(box(1.0, 2.65, 0.22, 0x9a6236, 0, 0, 0.02));
  door.add(ball(0.09, 0xffc400, -0.38, 0, 0.18));
  door.position.set(4.55, 1.45, -3.92);
  room.add(door);

  // teacher desk + chair at front
  const td = new THREE.Group();
  td.add(box(2.2, 0.16, 1.0, 0xb57a42, 0, 0.95, 0));
  td.add(box(2.0, 0.85, 0.85, 0x9a6236, 0, 0.45, 0));
  td.add(box(0.55, 0.12, 0.4, 0xd64550, -0.6, 1.09, 0));       // book
  td.add(box(0.45, 0.1, 0.34, 0x2b5cc4, -0.58, 1.2, 0));        // book 2
  td.add(cyl(0.14, 0.11, 0.3, 0xff8fab, 0.75, 1.18, 0.15));     // mug
  td.position.set(-3.6, 0, -3.1);
  room.add(td);

  // bookshelf right wall area
  const shelf = new THREE.Group();
  shelf.add(box(0.35, 2.6, 2.2, 0x9a6236, 0, 1.3, 0));
  const bookColors = [0xd64550, 0x2b5cc4, 0x35c759, 0xffc400, 0x9b5de5, 0xff8fab];
  for (let s = 0; s < 3; s++) {
    for (let b = 0; b < 6; b++) {
      shelf.add(box(0.42, 0.55 + (b % 3) * 0.08, 0.26,
        bookColors[(s * 6 + b) % bookColors.length], 0.05, 0.55 + s * 0.8, -0.85 + b * 0.34));
    }
  }
  shelf.position.set(5.15, 0, 1.8);
  room.add(shelf);

  // plant corner
  const plant = new THREE.Group();
  plant.add(cyl(0.34, 0.26, 0.55, 0xc96f4a, 0, 0.28, 0));
  plant.add(cyl(0.07, 0.09, 0.7, 0x6a4a2a, 0, 0.85, 0));
  [[0, 1.5, 0, 0.55], [-0.4, 1.25, 0.15, 0.4], [0.4, 1.3, -0.1, 0.42], [0.1, 1.85, 0.1, 0.38]]
    .forEach(([x, y, z, r]) => plant.add(ball(r, 0x3d9970, x, y, z)));
  plant.position.set(-4.7, 0, 3.6);
  room.add(plant);

  // flyer poster (appears after 派傳單）
  posterMesh = new THREE.Group();
  posterMesh.add(box(1.15, 1.5, 0.06, 0xffffff, 0, 0, 0));
  posterMesh.add(box(0.95, 0.4, 0.08, 0xffc400, 0, 0.42, 0.02));
  posterMesh.add(box(0.8, 0.12, 0.08, 0x33415c, 0, -0.05, 0.02));
  posterMesh.add(box(0.8, 0.12, 0.08, 0x33415c, 0, -0.32, 0.02));
  posterMesh.position.set(3.35, 2.2, -3.9);
  posterMesh.visible = false;
  room.add(posterMesh);

  // rug centre
  const rug = cyl(1.7, 1.7, 0.04, 0x4a7fc9, 0, 0.03, 3.4, 36);
  rug.scale.z = 0.62;
  room.add(rug);

  return room;
}

function buildDesk() {
  const g = new THREE.Group();
  // tabletop + legs + drawer
  g.add(box(1.35, 0.13, 0.95, 0xe8b877, 0, 0.92, 0));
  g.add(box(1.1, 0.32, 0.78, 0xd9a45f, 0, 0.68, 0));
  [[-0.58, -0.36], [0.58, -0.36], [-0.58, 0.36], [0.58, 0.36]]
    .forEach(([x, z]) => g.add(box(0.11, 0.9, 0.11, 0xe8e8e8, x, 0.45, z)));
  // workbook + pencil on top
  const book = box(0.55, 0.07, 0.42, 0xffffff, -0.1, 1.02, 0.05);
  book.rotation.y = 0.18;
  g.add(book);
  const cover = box(0.57, 0.03, 0.44, 0x2b5cc4, -0.1, 0.99, 0.05);
  cover.rotation.y = 0.18;
  g.add(cover);
  const pencil = cyl(0.035, 0.035, 0.5, 0xffc400, 0.42, 1.02, 0.18, 8);
  pencil.rotation.z = Math.PI / 2; pencil.rotation.y = 0.5;
  g.add(pencil);
  // chair behind desk (student side, +z)
  const chair = new THREE.Group();
  chair.add(box(0.78, 0.11, 0.72, 0x3d8bfd, 0, 0.55, 0));
  chair.add(box(0.78, 0.85, 0.11, 0x3d8bfd, 0, 1.05, 0.36));
  [[-0.32, -0.28], [0.32, -0.28], [-0.32, 0.28], [0.32, 0.28]]
    .forEach(([x, z]) => chair.add(box(0.09, 0.55, 0.09, 0xd8d8d8, x, 0.27, z)));
  chair.position.set(0, 0, 0.95);
  g.add(chair);
  return g;
}

function buildKid(isTeacher = false) {
  const kid = new THREE.Group();
  const shirt = isTeacher ? 0xffffff : SHIRTS[Math.floor(Math.random() * SHIRTS.length)];
  const hairC = isTeacher ? 0x3a2a1c : HAIR[Math.floor(Math.random() * HAIR.length)];
  const skin = SKIN[Math.floor(Math.random() * SKIN.length)];
  const s = isTeacher ? 1.12 : 0.92 + Math.random() * 0.14;

  const body = new THREE.Group();
  // legs (pivot at hip for swing)
  const legL = new THREE.Group(); legL.position.set(-0.16, 0.78, 0);
  legL.add(box(0.24, 0.72, 0.27, isTeacher ? 0x2b5cc4 : 0x35507a, 0, -0.36, 0));
  legL.add(box(0.27, 0.16, 0.42, 0xffffff, 0, -0.72, 0.07));
  const legR = legL.clone(); legR.position.x = 0.16;
  body.add(legL, legR);
  // torso
  const torso = cyl(0.34, 0.4, 0.78, shirt, 0, 1.16, 0);
  torso.scale.z = 0.78;
  body.add(torso);
  // arms (pivot at shoulder)
  const armL = new THREE.Group(); armL.position.set(-0.42, 1.42, 0);
  armL.add(cyl(0.11, 0.1, 0.62, shirt, 0, -0.28, 0));
  armL.add(ball(0.13, skin, 0, -0.62, 0));
  const armR = armL.clone(); armR.position.x = 0.42;
  body.add(armL, armR);
  // backpack
  if (!isTeacher) {
    const pack = box(0.55, 0.7, 0.3, [0x2b5cc4, 0xd64550, 0x35c759, 0xff9500][Math.floor(Math.random() * 4)], 0, 1.18, 0.36);
    body.add(pack);
  }
  // head + hair + eyes
  const head = new THREE.Group(); head.position.y = 1.95;
  head.add(ball(0.42, skin, 0, 0, 0));
  const hair = ball(0.45, hairC, 0, 0.14, 0.07);
  hair.scale.set(1, 0.82, 1);
  head.add(hair);
  head.add(ball(0.07, 0x1c1c1c, -0.15, 0.02, -0.38));
  head.add(ball(0.07, 0x1c1c1c, 0.15, 0.02, -0.38));
  const cheekL = ball(0.09, 0xffb3a0, -0.27, -0.12, -0.33); cheekL.scale.z = 0.4;
  const cheekR = cheekL.clone(); cheekR.position.x = 0.27;
  head.add(cheekL, cheekR);
  body.add(head);
  kid.add(body);
  kid.scale.setScalar(s);
  kid.userData = { body, legL, legR, armL, armR, head };
  return kid;
}

function progressBar() {
  const g = new THREE.Group();
  const bg = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.16),
    new THREE.MeshBasicMaterial({ color: 0x10234d, transparent: true, opacity: 0.75, side: THREE.DoubleSide }));
  const fg = new THREE.Mesh(new THREE.PlaneGeometry(0.88, 0.1),
    new THREE.MeshBasicMaterial({ color: 0x35c759, side: THREE.DoubleSide }));
  fg.position.z = 0.01;
  g.add(bg, fg);
  g.userData.fg = fg;
  return g;
}

function init() {
  if (renderer) return;
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);
  renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none';

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x87b5d9);
  scene.fog = new THREE.Fog(0x87b5d9, 26, 46);

  camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  clock = new THREE.Clock();

  scene.add(new THREE.HemisphereLight(0xfff4e0, 0x8a6a4a, 1.05));
  const sun = new THREE.DirectionalLight(0xfff0d6, 2.0);
  sun.position.set(-7, 12, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -10; sun.shadow.camera.right = 10;
  sun.shadow.camera.top = 10; sun.shadow.camera.bottom = -10;
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xcfe4ff, 0.55);
  fill.position.set(8, 6, 9);
  scene.add(fill);

  scene.add(buildRoom());

  // protagonist teacher at the front, facing the class
  teacher = buildKid(true);
  teacher.position.set(-1.9, 0, -2.7);
  teacher.rotation.y = Math.PI; // face +z (the students / camera)
  scene.add(teacher);

  // drag to orbit a little
  const el = renderer.domElement;
  el.addEventListener('pointerdown', (e) => { dragging = true; lastX = e.clientX; });
  window.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    camTargetAngle = THREE.MathUtils.clamp(
      camTargetAngle - (e.clientX - lastX) * 0.004, Math.PI / 4 - 0.55, Math.PI / 4 + 0.55);
    lastX = e.clientX;
  });
  window.addEventListener('pointerup', () => { dragging = false; });
  el.addEventListener('click', onTap);

  resize();
  window.addEventListener('resize', resize);
}

function resize() {
  if (!renderer) return;
  const w = container.clientWidth || window.innerWidth;
  const h = container.clientHeight || window.innerHeight;
  renderer.setSize(w, h);
  const aspect = w / h;
  const view = aspect < 0.8 ? 8.6 : 7.2; // portrait: zoom out a bit
  camera.left = -view * aspect / 1.35;
  camera.right = view * aspect / 1.35;
  camera.top = view / 1.35;
  camera.bottom = -view / 1.35;
  camera.updateProjectionMatrix();
}

const raycaster = new THREE.Raycaster();
function onTap(e) {
  const rect = renderer.domElement.getBoundingClientRect();
  const pointer = new THREE.Vector2(
    ((e.clientX - rect.left) / rect.width) * 2 - 1,
    -((e.clientY - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(students.map((s) => s.kid), true);
  if (hits.length) {
    let obj = hits[0].object;
    while (obj && !students.some((s) => s.kid === obj)) obj = obj.parent;
    const st = students.find((s) => s.kid === obj);
    if (st && st.state === 'study') {
      st.progress = Math.min(0.99, st.progress + 0.16);
      st.hop = 1;
      callbacks.onTapStudent(project(st.kid.position, 2.6));
    }
  }
}

function project(pos, yOff = 0) {
  const v = new THREE.Vector3(pos.x, pos.y + yOff, pos.z).project(camera);
  return { x: (v.x * 0.5 + 0.5) * 100, y: (-v.y * 0.5 + 0.5) * 100 };
}

function setDeskCount(n) {
  init();
  while (desks.length < n) {
    const [x, z] = DESK_GRID[desks.length];
    const g = buildDesk();
    g.position.set(x, 0, z);
    g.scale.setScalar(0.01);
    scene.add(g);
    desks.push({ group: g, x, z, busy: false, pop: 0 });
  }
}

function spawnStudent(studySeconds) {
  init();
  const free = desks.filter((d) => !d.busy);
  if (!free.length) return false;
  const desk = free[Math.floor(Math.random() * free.length)];
  desk.busy = true;
  const kid = buildKid(false);
  kid.position.set(4.55, 0, -3.3); // at the door
  scene.add(kid);
  const bar = progressBar();
  bar.visible = false;
  scene.add(bar);
  students.push({
    kid, desk, bar, state: 'walk-in', progress: 0,
    studySeconds, t: Math.random() * 10, hop: 0,
    from: kid.position.clone(),
    to: new THREE.Vector3(desk.x, 0, desk.z + 0.95),
  });
  return true;
}

function animateStudent(st, dt) {
  const u = st.kid.userData;
  st.t += dt;
  if (st.state === 'walk-in' || st.state === 'walk-out') {
    const target = st.state === 'walk-in' ? st.to : new THREE.Vector3(4.55, 0, -3.3);
    const dir = target.clone().sub(st.kid.position);
    dir.y = 0;
    const dist = dir.length();
    if (dist < 0.08) {
      if (st.state === 'walk-in') {
        st.state = 'study';
        st.kid.position.copy(st.to);
        st.kid.rotation.y = 0; // face blackboard (-z)
        st.bar.visible = true;
      } else {
        st.dead = true;
      }
    } else {
      dir.normalize();
      st.kid.position.addScaledVector(dir, dt * 2.6);
      st.kid.rotation.y = Math.atan2(-dir.x, -dir.z);
      const swing = Math.sin(st.t * 11) * 0.65;
      u.legL.rotation.x = swing; u.legR.rotation.x = -swing;
      u.armL.rotation.x = -swing * 0.8; u.armR.rotation.x = swing * 0.8;
      u.body.position.y = Math.abs(Math.sin(st.t * 11)) * 0.07;
    }
  } else if (st.state === 'study') {
    // seated: legs bent, head bobbing over the workbook, writing arm
    u.legL.rotation.x = -1.35; u.legR.rotation.x = -1.35;
    u.body.position.y = -0.34 + Math.sin(st.t * 2.2) * 0.02;
    u.head.rotation.x = 0.38 + Math.sin(st.t * 2.2) * 0.06;
    u.armR.rotation.x = -0.95 + Math.sin(st.t * 7) * 0.12;
    u.armL.rotation.x = -0.75;
    if (st.hop > 0) {
      st.hop = Math.max(0, st.hop - dt * 3);
      u.body.position.y += Math.sin(st.hop * Math.PI) * 0.22;
    }
    st.progress += dt / st.studySeconds;
    st.bar.position.copy(st.kid.position).add(new THREE.Vector3(0, 2.75, 0));
    st.bar.quaternion.copy(camera.quaternion);
    const fg = st.bar.userData.fg;
    fg.scale.x = Math.max(0.001, Math.min(1, st.progress));
    fg.position.x = -0.44 * (1 - fg.scale.x);
    if (st.progress >= 1) {
      st.state = 'walk-out';
      st.bar.visible = false;
      u.head.rotation.x = 0;
      u.body.position.y = 0;
      callbacks.onPay(project(st.kid.position, 2.6));
      st.desk.busy = false;
    }
  }
}

function loop() {
  raf = requestAnimationFrame(loop);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;
  camAngle += (camTargetAngle - camAngle) * 0.06;
  const R = 24;
  camera.position.set(Math.sin(camAngle) * R, 17.5, Math.cos(camAngle) * R);
  camera.lookAt(0, 0.4, 0.2);
  // teacher idle: gentle sway + occasional arm wave
  if (teacher) {
    teacher.userData.body.position.y = Math.sin(t * 1.8) * 0.03;
    teacher.userData.armR.rotation.z = -0.25 + Math.sin(t * 1.8) * 0.12;
    teacher.userData.armL.rotation.z = 0.25 - Math.sin(t * 1.8) * 0.12;
  }
  desks.forEach((d) => {
    if (d.pop < 1) {
      d.pop = Math.min(1, d.pop + dt * 2.4);
      const e = 1 - Math.pow(1 - d.pop, 3);
      d.group.scale.setScalar(0.01 + e * 0.99);
    }
  });
  students = students.filter((st) => {
    animateStudent(st, dt);
    if (st.dead) { scene.remove(st.kid); scene.remove(st.bar); return false; }
    return true;
  });
  renderer.render(scene, camera);
}

window.AcmeTycoon = {
  start(opts) {
    callbacks = Object.assign(callbacks, opts || {});
    init();
    resize();
    if (!raf) { clock.start(); loop(); }
  },
  stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = null;
  },
  setDeskCount,
  spawnStudent,
  setBoardLevel(level) {
    init();
    if (boardStars) boardStars.visible = level >= 2;
    if (boardMesh) boardMesh.material.color.set(level >= 3 ? 0x1d6a4f : 0x24513f);
  },
  setFlyer(level) {
    init();
    flyerLevel = level;
    if (posterMesh) posterMesh.visible = level >= 1;
  },
};
