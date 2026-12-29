// 《補習社帝國》經營課室 v2 — 2.5D isometric classroom
// Real furniture models (Kenney Furniture Kit, CC0) + cartoon student sprites
// matching the game's poster art. Drag to orbit.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const container = document.getElementById('tyFloor');
let renderer, scene, camera, clock, raf = null, ready = false;
let desks = [], students = [], items = {}, fanBlades = null;
let boardStars, posterMesh, teacherSprite, billyTeacher=null;
let camAngle = Math.PI / 4, camTargetAngle = Math.PI / 4;
let dragging = false, lastX = 0, dragMoved = 0;
let callbacks = { onPay: () => {}, onTapStudent: () => {} };
const models = {};
const studentTextures = [];

const DESK_GRID = [
  [-3.4, -0.7], [-1.15, -0.7], [1.15, -0.7], [3.4, -0.7],
  [-3.4, 1.65], [-1.15, 1.65], [1.15, 1.65], [3.4, 1.65],
];
const MODEL_FILES = ['desk', 'chair', 'bookcaseOpen', 'books', 'pottedPlant', 'plantSmall1',
  'rugRectangle', 'lampRoundFloor', 'computerScreen', 'laptop', 'ceilingFan', 'trashcan',
  'coatRackStanding', 'sideTableDrawers', 'loungeChair', 'bear', 'cardboardBoxOpen', 'speaker'];
const STUDENT_SPRITES = ['assets/char-student.webp', 'assets/student-girl1.webp',
  'assets/student-boy2.webp', 'assets/student-girl2.webp'];

function mat(color, rough = 0.85) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0.02 });
}
function box(w, h, d, color, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  return m;
}
function ball(r, color, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 18), mat(color, 0.65));
  m.position.set(x, y, z); m.castShadow = true;
  return m;
}
function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function floorTexture() {
  return canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = '#d9a05f'; g.fillRect(0, 0, w, h);
    const rows = 6;
    for (let r = 0; r < rows; r++) {
      const y = r * h / rows;
      g.fillStyle = r % 2 ? '#cf9550' : '#e2ab6a';
      g.fillRect(0, y, w, h / rows);
      g.fillStyle = 'rgba(120,72,30,.55)';
      g.fillRect(0, y, w, 3);
      const joint = (r * 197) % w;
      g.fillRect(joint, y, 3, h / rows);
      g.strokeStyle = 'rgba(150,95,45,.35)';
      for (let i = 0; i < 5; i++) {
        g.beginPath();
        const gy = y + 12 + i * 14;
        g.moveTo(0, gy); g.bezierCurveTo(w * .3, gy + 4, w * .6, gy - 4, w, gy + 2);
        g.stroke();
      }
    }
  });
}
function boardTexture() {
  return canvasTexture(1024, 420, (g, w, h) => {
    g.fillStyle = '#23513e'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,.05)';
    for (let i = 0; i < 40; i++) g.fillRect(Math.random() * w, Math.random() * h, 90, 22);
    g.fillStyle = '#f7f7ea';
    g.font = 'bold 64px "PingFang TC","Microsoft JhengHei",sans-serif';
    g.fillText('數學補習班', 48, 92);
    g.font = '52px "PingFang TC","Microsoft JhengHei",sans-serif';
    g.fillText('先除後乘', 48, 190);
    g.fillText('SSS · SAS · ASA', 48, 272);
    g.fillText('0 分 → 100 分！', 48, 354);
    g.strokeStyle = '#f7f7ea'; g.lineWidth = 6;
    g.beginPath(); g.moveTo(700, 320); g.lineTo(880, 320); g.lineTo(790, 130); g.closePath(); g.stroke();
    g.font = '44px sans-serif'; g.fillText('a²+b²=c²', 690, 96);
    g.fillStyle = '#ffd166'; g.font = 'bold 54px sans-serif';
    g.fillText('★ ★ ★', 700, 392);
  });
}
function windowTexture() {
  return canvasTexture(384, 448, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#7ec8f2'); grad.addColorStop(1, '#dff4ff');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffe066'; g.beginPath(); g.arc(310, 78, 42, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,255,255,.9)';
    [[90, 80], [210, 130], [130, 180]].forEach(([x, y]) => {
      g.beginPath(); g.ellipse(x, y, 62, 24, 0, 0, 7); g.fill();
      g.beginPath(); g.ellipse(x + 40, y + 8, 46, 19, 0, 0, 7); g.fill();
    });
    // Hong Kong skyline
    const cols = ['#9db8cc', '#7d9db5', '#b5c9d9', '#8aa8bf'];
    let x = -10;
    for (let i = 0; x < w; i++) {
      const bw = 44 + (i * 37) % 40, bh = 130 + (i * 83) % 170;
      g.fillStyle = cols[i % cols.length];
      g.fillRect(x, h - bh, bw, bh);
      g.fillStyle = 'rgba(255,255,230,.85)';
      for (let wy = h - bh + 14; wy < h - 16; wy += 26)
        for (let wx = x + 8; wx < x + bw - 10; wx += 18) g.fillRect(wx, wy, 9, 12);
      x += bw + 6;
    }
  });
}
function posterTexture() {
  return canvasTexture(320, 420, (g, w, h) => {
    g.fillStyle = '#fff8e6'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffc400'; g.fillRect(0, 0, w, 120);
    g.fillStyle = '#10234d'; g.textAlign = 'center';
    g.font = 'bold 58px "PingFang TC","Microsoft JhengHei",sans-serif';
    g.fillText('補習社帝國', w / 2, 80);
    g.font = 'bold 44px "PingFang TC","Microsoft JhengHei",sans-serif';
    g.fillStyle = '#d64550'; g.fillText('0 分變 100 分！', w / 2, 205);
    g.fillStyle = '#33415c'; g.font = '36px "PingFang TC","Microsoft JhengHei",sans-serif';
    g.fillText('數學 · 科學 · 中文', w / 2, 285);
    g.fillText('即刻報名！', w / 2, 350);
  });
}

function placeModel(name, x, y, z, scale = 2.2, rotY = 0) {
  const src = models[name];
  if (!src) return null;
  const obj = src.clone(true);
  obj.position.set(x, y, z);
  obj.scale.setScalar(scale);
  obj.rotation.y = rotY;
  obj.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  scene.add(obj);
  return obj;
}

function buildRoom() {
  const room = new THREE.Group();
  const floorTex = floorTexture();
  floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping;
  floorTex.repeat.set(2, 2);
  const floor = new THREE.Mesh(new THREE.BoxGeometry(11, 0.3, 9),
    new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.8 }));
  floor.position.set(0, -0.15, 0.4); floor.receiveShadow = true;
  room.add(floor);
  room.add(box(11.6, 0.55, 9.6, 0x7a4a24, 0, -0.58, 0.4)); // diorama base

  const wallMat = mat(0xf6e7cb);
  const back = new THREE.Mesh(new THREE.BoxGeometry(11, 4.8, 0.3), wallMat);
  back.position.set(0, 2.4, -4.1); back.receiveShadow = true;
  const left = new THREE.Mesh(new THREE.BoxGeometry(0.3, 4.8, 9), mat(0xf0dcba));
  left.position.set(-5.5, 2.4, 0.4); left.receiveShadow = true;
  room.add(back, left);
  room.add(box(11, 0.5, 0.34, 0x9fd8f2, 0, 4.55, -4.08));   // top trim stripe
  room.add(box(0.34, 0.5, 9, 0x9fd8f2, -5.48, 4.55, 0.4));
  room.add(box(11, 0.35, 0.36, 0xd9b98a, 0, 0.17, -4.08));
  room.add(box(0.36, 0.35, 9, 0xd9b98a, -5.48, 0.17, 0.4));

  // blackboard with real chalk writing
  const board = new THREE.Group();
  board.add(box(6.6, 2.7, 0.16, 0x9a6a38, 0, 0, 0));
  const face = new THREE.Mesh(new THREE.PlaneGeometry(6.25, 2.38),
    new THREE.MeshStandardMaterial({ map: boardTexture(), roughness: 0.9 }));
  face.position.z = 0.1;
  board.add(face);
  board.add(box(6.6, 0.14, 0.42, 0x9a6a38, 0, -1.42, 0.12));
  boardStars = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const st = ball(0.15, 0xffc400, -2.5 + i * 1.25, 1.52, 0.1);
    st.scale.z = 0.4;
    boardStars.add(st);
  }
  boardStars.visible = false;
  board.add(boardStars);
  board.position.set(-0.7, 2.6, -3.9);
  room.add(board);

  // clock
  const clockG = new THREE.Group();
  const faceC = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.1, 32), mat(0xffffff));
  faceC.rotation.x = Math.PI / 2;
  clockG.add(faceC);
  clockG.add(new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.065, 10, 36), mat(0x33415c)));
  clockG.add(box(0.07, 0.27, 0.04, 0x222222, 0, 0.1, 0.09));
  const min = box(0.055, 0.37, 0.04, 0x222222, 0.13, 0.05, 0.09);
  min.rotation.z = -1.1;
  clockG.add(min);
  clockG.position.set(3.55, 3.75, -3.9);
  room.add(clockG);

  // windows with HK skyline on left wall
  const winTex = windowTexture();
  [-1.7, 1.1].forEach((z) => {
    const win = new THREE.Group();
    win.add(box(0.16, 2.4, 2.25, 0xffffff, 0, 0, 0));
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.95, 2.1),
      new THREE.MeshBasicMaterial({ map: winTex }));
    glass.rotation.y = Math.PI / 2;
    glass.position.x = 0.1;
    win.add(glass);
    win.add(box(0.2, 0.1, 2.0, 0xffffff, 0.02, 0, 0));
    win.add(box(0.2, 2.15, 0.1, 0xffffff, 0.02, 0, 0));
    win.position.set(-5.38, 2.75, z);
    room.add(win);
  });

  // door (students enter)
  const door = new THREE.Group();
  door.add(box(1.35, 3.0, 0.18, 0x7a4a24, 0, 0, 0));
  door.add(box(1.08, 2.75, 0.24, 0xa06a38, 0, 0, 0.02));
  door.add(box(0.8, 0.9, 0.28, 0xbfe6f7, 0, 0.75, 0.03));
  door.add(ball(0.1, 0xffc400, -0.4, -0.1, 0.2));
  door.position.set(4.6, 1.5, -3.92);
  room.add(door);

  // flyer poster
  posterMesh = new THREE.Group();
  posterMesh.add(box(1.25, 1.65, 0.06, 0xffffff, 0, 0, 0));
  const pf = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.55),
    new THREE.MeshStandardMaterial({ map: posterTexture(), roughness: 0.9 }));
  pf.position.z = 0.045;
  posterMesh.add(pf);
  posterMesh.position.set(2.95, 2.15, -3.9);
  posterMesh.visible = false;
  room.add(posterMesh);

  scene.add(room);
}

function buildFurniture() {
  // teacher desk area (front-left)
  placeModel('desk', -3.7, 0, -3.05, 2.6, 0);
  placeModel('chair', -3.7, 0, -3.75, 2.2, Math.PI);
  placeModel('books', -4.35, 1.02, -3.05, 2.0, 0.4);
  placeModel('plantSmall1', -2.95, 1.02, -3.2, 1.6);
  placeModel('trashcan', 5.0, 0, -3.3, 2.0);
  placeModel('coatRackStanding', 5.05, 0, -1.9, 2.1);
  placeModel('cardboardBoxOpen', -4.85, 0, -3.35, 2.0, 0.5);
  placeModel('rugRectangle', 0, 0.02, 3.55, 3.4);
  placeModel('bear', -4.8, 0, 3.9, 2.4, 0.7); // mascot corner

  // shop items (hidden until bought)
  items.ac = new THREE.Group();
  const acUnit = box(2.0, 0.62, 0.42, 0xf2f6fa, 0, 0, 0);
  items.ac.add(acUnit);
  items.ac.add(box(1.8, 0.14, 0.46, 0x9fd8f2, 0, -0.2, 0.02));
  items.ac.position.set(-0.7, 4.28, -3.82);
  items.ac.visible = false;
  scene.add(items.ac);
  const fan = placeModel('ceilingFan', 0, 4.55, 0.6, 2.4);
  items.fan = fan; if (fan) fan.visible = false;

  items.computer = new THREE.Group();
  scene.add(items.computer);
  items.library = new THREE.Group();
  scene.add(items.library);
  items.trophy = new THREE.Group();
  const shelf = box(1.7, 0.12, 0.5, 0x9a6a38, 0, 0, 0);
  items.trophy.add(shelf);
  for (let i = 0; i < 3; i++) {
    const cup = new THREE.Group();
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.11, 0.3, 18),
      new THREE.MeshStandardMaterial({ color: 0xffc400, metalness: 0.75, roughness: 0.3 }));
    bowl.position.y = 0.34; bowl.castShadow = true;
    cup.add(bowl);
    cup.add(box(0.09, 0.2, 0.09, 0xd9a400, 0, 0.12, 0));
    cup.add(box(0.3, 0.07, 0.3, 0x6a4a2a, 0, 0.035, 0));
    cup.position.set(-0.55 + i * 0.55, 0.06, 0);
    cup.scale.setScalar(1 - i * 0.14);
    items.trophy.add(cup);
  }
  items.trophy.position.set(-4.55, 2.5, -3.78);
  items.trophy.visible = false;
  scene.add(items.trophy);

  items.plant = placeModel('pottedPlant', 4.85, 0, 3.9, 2.6);
  if (items.plant) items.plant.visible = false;
  items.lamp = placeModel('lampRoundFloor', -5.0, 0, 0.9, 2.3);
  if (items.lamp) items.lamp.visible = false;
  items.sofa = new THREE.Group();
  scene.add(items.sofa);
  items.speaker = placeModel('speaker', 4.95, 0, 0.4, 2.2, -0.5);
  if (items.speaker) items.speaker.visible = false;
}

function showItem(name) {
  if (name === 'ac') {
    if (items.ac) items.ac.visible = true;
    if (items.fan) items.fan.visible = true;
  } else if (name === 'computer') {
    if (!items.computer.children.length) {
      const screen = models.computerScreen?.clone(true);
      if (screen) {
        screen.position.set(-3.75, 1.02, -3.25); screen.scale.setScalar(2.2);
        screen.traverse((o) => { if (o.isMesh) o.castShadow = true; });
        items.computer.add(screen);
      }
      const lap = models.laptop?.clone(true);
      if (lap) {
        lap.position.set(-3.05, 1.02, -2.95); lap.scale.setScalar(2.0); lap.rotation.y = -0.5;
        items.computer.add(lap);
      }
    }
    items.computer.visible = true;
  } else if (name === 'library') {
    if (!items.library.children.length) {
      const bc = models.bookcaseOpen?.clone(true);
      if (bc) {
        bc.position.set(5.12, 0, 2.2); bc.scale.setScalar(2.5); bc.rotation.y = -Math.PI / 2;
        bc.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
        items.library.add(bc);
      }
      const bk = models.books?.clone(true);
      if (bk) { bk.position.set(5.0, 1.35, 1.6); bk.scale.setScalar(2.2); items.library.add(bk); }
    }
    items.library.visible = true;
  } else if (name === 'sofa') {
    if (!items.sofa.children.length) {
      const lc = models.loungeChair?.clone(true);
      if (lc) {
        lc.position.set(-4.35, 0, 2.5); lc.scale.setScalar(2.5); lc.rotation.y = 0.9;
        lc.traverse((o) => { if (o.isMesh) o.castShadow = true; });
        items.sofa.add(lc);
      }
      const st = models.sideTableDrawers?.clone(true);
      if (st) { st.position.set(-4.9, 0, 1.55); st.scale.setScalar(2.2); items.sofa.add(st); }
    }
    items.sofa.visible = true;
  } else if (name === 'mascot') {
    if (!items.mascot) {
      items.mascot = new THREE.Group();
      const bear = models.bear?.clone(true);
      if (bear) {
        bear.position.set(4.55, 0, 3.35); bear.scale.setScalar(2.6); bear.rotation.y = -0.6;
        bear.traverse((o) => { if (o.isMesh) o.castShadow = true; });
        items.mascot.add(bear);
      }
      scene.add(items.mascot);
    }
    items.mascot.visible = true;
  } else if (name === 'snack') {
    if (!items.snack) {
      items.snack = new THREE.Group();
      const box = models.cardboardBoxOpen?.clone(true);
      if (box) {
        box.position.set(-4.8, 0, -1.4); box.scale.setScalar(2.3); box.rotation.y = 0.5;
        box.traverse((o) => { if (o.isMesh) o.castShadow = true; });
        items.snack.add(box);
      }
      const table = models.sideTableDrawers?.clone(true);
      if (table) { table.position.set(-4.85, 0, -2.35); table.scale.setScalar(2.2); items.snack.add(table); }
      scene.add(items.snack);
    }
    items.snack.visible = true;
  } else if (items[name]) {
    items[name].visible = true;
  }
}

function spritePlane(texture, height) {
  const img = texture.image;
  const aspect = img && img.width ? img.width / img.height : 0.45;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(height * aspect, height),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, alphaTest: 0.08, side: THREE.DoubleSide }));
  mesh.castShadow = false;
  return mesh;
}
function shadowBlob(r = 0.55) {
  const m = new THREE.Mesh(new THREE.CircleGeometry(r, 24),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22 }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.03;
  return m;
}

function buildDeskUnit() {
  const g = new THREE.Group();
  const desk = models.desk?.clone(true);
  if (desk) {
    desk.scale.setScalar(2.35);
    desk.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    g.add(desk);
  }
  const chair = models.chair?.clone(true);
  if (chair) {
    chair.position.set(0, 0, 0.98);
    chair.scale.setScalar(2.3);
    chair.rotation.y = Math.PI;
    chair.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    g.add(chair);
  }
  // workbook + pencil on desk
  const book = box(0.55, 0.06, 0.42, 0xffffff, -0.08, 0.98, 0.02);
  book.rotation.y = 0.16;
  g.add(book);
  g.add(box(0.57, 0.025, 0.44, 0x2b5cc4, -0.08, 0.95, 0.02));
  return g;
}

function progressBar() {
  const g = new THREE.Group();
  const bg = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.17),
    new THREE.MeshBasicMaterial({ color: 0x10234d, transparent: true, opacity: 0.78, side: THREE.DoubleSide }));
  const fg = new THREE.Mesh(new THREE.PlaneGeometry(0.88, 0.11),
    new THREE.MeshBasicMaterial({ color: 0x35c759, side: THREE.DoubleSide }));
  fg.position.z = 0.012;
  g.add(bg, fg);
  g.userData.fg = fg;
  return g;
}

async function init() {
  if (renderer) return;
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  container.appendChild(renderer.domElement);
  renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none';

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x8fc3e8);
  scene.fog = new THREE.Fog(0x8fc3e8, 30, 52);
  camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  clock = new THREE.Clock();

  scene.add(new THREE.HemisphereLight(0xfff6e6, 0x9a7a55, 1.15));
  const sun = new THREE.DirectionalLight(0xfff0d6, 2.3);
  sun.position.set(-8, 13, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -11; sun.shadow.camera.right = 11;
  sun.shadow.camera.top = 11; sun.shadow.camera.bottom = -11;
  sun.shadow.bias = -0.0004;
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xd6e9ff, 0.6);
  fill.position.set(9, 7, 10);
  scene.add(fill);

  const loader = new GLTFLoader();
  await Promise.all(MODEL_FILES.map(async (name) => {
    try {
      const gltf = await loader.loadAsync(`assets/models/${name}.glb`);
      models[name] = gltf.scene;
    } catch (e) { /* missing model: room still works */ }
  }));
  const texLoader = new THREE.TextureLoader();
  for (const src of STUDENT_SPRITES) {
    const t = await texLoader.loadAsync(src).catch(() => null);
    if (t) { t.colorSpace = THREE.SRGBColorSpace; studentTextures.push(t); }
  }
  const teacherTex = await texLoader.loadAsync('assets/char-student.webp').catch(() => null);
  if (teacherTex) {
    teacherTex.colorSpace = THREE.SRGBColorSpace;
    teacherSprite = new THREE.Group();
    const sp = spritePlane(teacherTex, 2.15);
    sp.position.y = 1.08;
    teacherSprite.add(sp, shadowBlob(0.5));
    teacherSprite.position.set(-1.85, 0, -2.75);
    teacherSprite.userData.sprite = sp;
    scene.add(teacherSprite);
  }

  const billyTex = await texLoader.loadAsync('assets/char-billy.webp').catch(() => null);
  if (billyTex) {
    billyTex.colorSpace = THREE.SRGBColorSpace;
    billyTeacher = new THREE.Group();
    const sp = spritePlane(billyTex, 2.3);
    sp.position.y = 1.16;
    billyTeacher.add(sp, shadowBlob(0.52));
    billyTeacher.position.set(3.1, 0, -2.8);
    billyTeacher.userData.sprite = sp;
    billyTeacher.visible = false;
    scene.add(billyTeacher);
  }
  buildRoom();
  buildFurniture();
  ready = true;

  const el = renderer.domElement;
  el.addEventListener('pointerdown', (e) => { dragging = true; lastX = e.clientX; dragMoved = 0; });
  window.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    dragMoved += Math.abs(e.clientX - lastX);
    camTargetAngle = THREE.MathUtils.clamp(
      camTargetAngle - (e.clientX - lastX) * 0.004, Math.PI / 4 - 0.6, Math.PI / 4 + 0.6);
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
  const view = aspect < 0.8 ? 9.0 : 7.4;
  camera.left = -view * aspect / 1.32;
  camera.right = view * aspect / 1.32;
  camera.top = view / 1.32;
  camera.bottom = -view / 1.32;
  camera.updateProjectionMatrix();
}

const raycaster = new THREE.Raycaster();
function onTap(e) {
  if (dragMoved > 8) return;
  const rect = renderer.domElement.getBoundingClientRect();
  const pointer = new THREE.Vector2(
    ((e.clientX - rect.left) / rect.width) * 2 - 1,
    -((e.clientY - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(students.map((s) => s.sprite), false);
  if (hits.length) {
    const st = students.find((s) => s.sprite === hits[0].object);
    if (st && st.state === 'study') {
      st.progress = Math.min(0.99, st.progress + 0.16);
      st.hop = 1;
      callbacks.onTapStudent(project(st.group.position, 2.7));
    }
  }
}
function project(pos, yOff = 0) {
  const v = new THREE.Vector3(pos.x, pos.y + yOff, pos.z).project(camera);
  return { x: (v.x * 0.5 + 0.5) * 100, y: (-v.y * 0.5 + 0.5) * 100 };
}

function setDeskCount(n) {
  if (!ready) return;
  while (desks.length < n) {
    const [x, z] = DESK_GRID[desks.length];
    const g = buildDeskUnit();
    g.position.set(x, 0, z);
    g.scale.setScalar(0.01);
    scene.add(g);
    desks.push({ group: g, x, z, busy: false, broken: false, pop: 0 });
  }
}
function setDeskBroken(index, broken) {
  const d = desks[index];
  if (!d) return;
  d.broken = broken;
  d.group.rotation.z = broken ? 0.14 : 0;
  d.group.position.y = broken ? -0.06 : 0;
}
function brokenDeskIndex() {
  const ok = desks.map((d, i) => (d.broken ? -1 : i)).filter((i) => i >= 0);
  return ok.length ? ok[Math.floor(Math.random() * ok.length)] : -1;
}

function spawnStudent(studySeconds) {
  if (!ready || !studentTextures.length) return false;
  const free = desks.filter((d) => !d.busy && !d.broken);
  if (!free.length) return false;
  const desk = free[Math.floor(Math.random() * free.length)];
  desk.busy = true;
  const tex = studentTextures[Math.floor(Math.random() * studentTextures.length)];
  const group = new THREE.Group();
  const sprite = spritePlane(tex, 1.95);
  sprite.position.y = 0.98;
  group.add(sprite, shadowBlob(0.48));
  group.position.set(4.6, 0, -3.25);
  scene.add(group);
  const bar = progressBar();
  bar.visible = false;
  scene.add(bar);
  students.push({
    group, sprite, desk, bar, state: 'walk-in', progress: 0,
    studySeconds, t: Math.random() * 10, hop: 0,
    to: new THREE.Vector3(desk.x, 0, desk.z + 0.98),
  });
  return true;
}

function animateStudent(st, dt) {
  st.t += dt;
  // billboard around Y so sprites always face the camera
  st.group.rotation.y = camAngle;
  if (st.state === 'walk-in' || st.state === 'walk-out') {
    const target = st.state === 'walk-in' ? st.to : new THREE.Vector3(4.6, 0, -3.25);
    const dir = target.clone().sub(st.group.position); dir.y = 0;
    const dist = dir.length();
    if (dist < 0.09) {
      if (st.state === 'walk-in') {
        st.state = 'study';
        st.group.position.copy(st.to);
        st.bar.visible = true;
      } else st.dead = true;
    } else {
      dir.normalize();
      st.group.position.addScaledVector(dir, dt * 2.7);
      st.sprite.position.y = 0.98 + Math.abs(Math.sin(st.t * 10)) * 0.09;
      st.sprite.rotation.z = Math.sin(st.t * 10) * 0.05;
    }
  } else if (st.state === 'study') {
    // seated behind desk: lower body hidden by desk, gentle writing bob
    st.sprite.position.y = 0.62 + Math.sin(st.t * 2.4) * 0.025;
    st.sprite.rotation.z = Math.sin(st.t * 2.4) * 0.02;
    if (st.hop > 0) {
      st.hop = Math.max(0, st.hop - dt * 3);
      st.sprite.position.y += Math.sin(st.hop * Math.PI) * 0.24;
    }
    st.progress += dt / st.studySeconds;
    st.bar.position.copy(st.group.position).add(new THREE.Vector3(0, 2.05, 0));
    st.bar.quaternion.copy(camera.quaternion);
    const fg = st.bar.userData.fg;
    fg.scale.x = Math.max(0.001, Math.min(1, st.progress));
    fg.position.x = -0.44 * (1 - fg.scale.x);
    if (st.progress >= 1) {
      st.state = 'walk-out';
      st.bar.visible = false;
      st.sprite.position.y = 0.98;
      callbacks.onPay(project(st.group.position, 2.4));
      st.desk.busy = false;
    }
  }
}

function loop() {
  raf = requestAnimationFrame(loop);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;
  camAngle += (camTargetAngle - camAngle) * 0.06;
  const R = 25;
  camera.position.set(Math.sin(camAngle) * R, 18.5, Math.cos(camAngle) * R);
  camera.lookAt(0, 0.2, 0.25);
  if (teacherSprite) {
    teacherSprite.rotation.y = camAngle;
    teacherSprite.userData.sprite.position.y = 1.08 + Math.sin(t * 1.9) * 0.035;
  }
  if (billyTeacher && billyTeacher.visible) {
    billyTeacher.rotation.y = camAngle;
    billyTeacher.userData.sprite.position.y = 1.16 + Math.sin(t * 1.6 + 2) * 0.03;
  }
  if (items.fan && items.fan.visible) items.fan.rotation.y += dt * 7;
  desks.forEach((d) => {
    if (d.pop < 1) {
      d.pop = Math.min(1, d.pop + dt * 2.4);
      const e = 1 - Math.pow(1 - d.pop, 3);
      d.group.scale.setScalar(0.01 + e * 0.99);
    }
  });
  students = students.filter((st) => {
    animateStudent(st, dt);
    if (st.dead) { scene.remove(st.group); scene.remove(st.bar); return false; }
    return true;
  });
  renderer.render(scene, camera);
}

window.AcmeTycoon = {
  async start(opts) {
    callbacks = Object.assign(callbacks, opts || {});
    await init();
    resize();
    if (!raf) { clock.start(); loop(); }
    return ready;
  },
  stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = null;
  },
  setDeskCount,
  spawnStudent,
  showBilly() { if (billyTeacher) billyTeacher.visible = true; },
  showItem,
  setDeskBroken,
  brokenDeskIndex,
  boostAll(amount) {
    let n = 0;
    students.forEach((st) => {
      if (st.state === 'study') { st.progress = Math.min(0.99, st.progress + amount); st.hop = 1; n++; }
    });
    return n;
  },
  setBoardLevel(level) {
    if (boardStars) boardStars.visible = level >= 2;
  },
  setFlyer(level) {
    if (posterMesh) posterMesh.visible = level >= 1;
  },
};
