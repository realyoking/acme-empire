// 《補習社帝國 Acme Empire》Firebase 登入（用戶名 + 密碼）+ 雲端存檔
// ---------------------------------------------------------------------------
// ★★★ 貼 firebaseConfig 喺下面呢行，成個登入系統就會自動開通 ★★★
// 未貼（null）嗰陣：完全跳過登入，game 照舊行，唔會壞。
// 設定步驟見同資料夾嘅 FIREBASE-SETUP.md
export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyAynUO84P44wfAZcWRjfxK469FnsaU7i20",
  authDomain: "acme-c16fc.firebaseapp.com",
  databaseURL: "https://acme-c16fc-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "acme-c16fc",
  storageBucket: "acme-c16fc.firebasestorage.app",
  messagingSenderId: "312891218569",
  appId: "1:312891218569:web:81a2d1699cc96b63788458"
};
// ---------------------------------------------------------------------------

const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
const EMAIL_DOMAIN = 'acme-empire.game';

/* ---------- 純函數（node 可測，唔掂 DOM / Firebase） ---------- */

// 用戶名：2–16 字，字母 / 數字 / 底線 / 中文
export function validateUsername(raw) {
  const name = String(raw == null ? '' : raw).trim();
  if (name.length < 2 || name.length > 16)
    return { ok: false, error: '用戶名要 2–16 個字' };
  if (!/^[\p{L}\p{N}_]+$/u.test(name))
    return { ok: false, error: '用戶名只可以用字母、數字、底線或中文' };
  return { ok: true, name };
}

// 用戶名 → 確定性 email（Firebase Auth 用 email 登入，玩家唔使知）
// ASCII 名直接用；中文名編碼做 hex（u- 開頭，普通用戶名唔准有 -，唔會撞）
export function usernameToEmail(raw) {
  const name = String(raw || '').trim().toLowerCase();
  if (/^[a-z0-9_]+$/.test(name)) return name + '@' + EMAIL_DOMAIN;
  const hex = [...name].map(c => c.codePointAt(0).toString(16)).join('-');
  return 'u-' + hex + '@' + EMAIL_DOMAIN;
}

// 本地 vs 雲端存檔邊個贏：冇雲端→上傳本地；冇本地→用雲端；
// 兩個都有→累積賺錢 (earned) 高嗰個贏；打和→雲端（跨機最新）
export function chooseSave(local, localHasSave, cloud) {
  if (!cloud || typeof cloud !== 'object') return { source: 'local', save: local };
  if (!localHasSave || !local) return { source: 'cloud', save: cloud };
  const le = Number(local.earned) || 0, ce = Number(cloud.earned) || 0;
  return ce >= le ? { source: 'cloud', save: cloud } : { source: 'local', save: local };
}

export function authErrorText(code) {
  switch (code) {
    case 'auth/email-already-in-use': return '呢個用戶名已經有人用咗，換個啦';
    case 'auth/weak-password': return '密碼太短，至少要 6 位';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found': return '用戶名或密碼錯誤';
    case 'auth/too-many-requests': return '試太多次喇，休息一陣再試';
    case 'auth/network-request-failed': return '網絡有問題，check 下連線再試';
    case 'auth/invalid-email': return '用戶名格式唔啱';
    case 'auth/operation-not-allowed': return '登入未開通（Firebase 未開 Email/Password）';
    default: return '出咗啲問題，再試一次啦';
  }
}

/* ---------- 瀏覽器部分 ---------- */

const state = {
  enabled: !!FIREBASE_CONFIG,
  ready: false,          // auth 狀態確定咗未
  user: null,
  username: '',
  fb: null,              // {auth, db, fns…}
  syncTimer: null,
  pendingSave: null,
  entered: false,
  offline: false,
};

function game() { return (typeof window !== 'undefined' && window.AcmeGame) || null; }
function toast(msg) { const g = game(); if (g && g.toast) g.toast(msg); }
function el(id) { return document.getElementById(id); }

function showLogin(show) {
  const s = el('authScreen'); if (!s) return;
  s.classList.toggle('show', !!show);
  s.setAttribute('aria-hidden', show ? 'false' : 'true');
  if (show) setTimeout(() => { const u = el('authUser'); if (u && !u.value) u.focus(); }, 350);
}
function enterHome() {
  if (state.entered) return;
  state.entered = true;
  showLogin(false);
  const g = game(); if (g && g.enterHome) g.enterHome();
}
function updateAccountUI() {
  const row = el('accountRow'), name = el('accountName'), btn = el('logoutBtn');
  if (row) row.style.display = state.user ? '' : 'none';
  if (name) name.textContent = state.username || '';
  if (btn) btn.style.display = state.user ? 'block' : 'none';
}

/* 雲端存檔 */
async function cloudLoadAndMerge(user) {
  const g = game(); if (!g) return;
  const { ref, get } = state.fb.dbFns;
  let snap = null;
  try {
    snap = await Promise.race([
      get(ref(state.fb.db, 'acmeUsers/' + user.uid)),
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 6000)),
    ]);
  } catch (e) {
    state.offline = true;
    toast('📴 離線模式：用本地存檔，上返網會自動同步');
    return;
  }
  const data = snap && snap.exists() ? snap.val() : null;
  if (data && data.username) {
    state.username = data.username;
    try { localStorage.setItem('acme-account-name', state.username); } catch (e) {}
  }
  const cloudSave = data && data.save ? data.save : null;
  const local = g.getSave(), had = g.hasSave();
  const pick = chooseSave(local, had, cloudSave);
  if (pick.source === 'cloud') {
    g.applySave(pick.save);
    toast('☁️ 已載入雲端存檔（' + state.username + '）');
  } else {
    await cloudPush(local, true);
    if (cloudSave) toast('☁️ 本地進度較高，已上傳做雲端存檔');
    else if (had) toast('☁️ 本地存檔已搬上雲，換機都玩得返');
  }
  updateAccountUI();
}

async function cloudPush(save, immediate) {
  if (!state.user || !state.fb) return;
  const { ref, set } = state.fb.dbFns;
  try {
    await set(ref(state.fb.db, 'acmeUsers/' + state.user.uid), {
      username: state.username || '',
      save: save || (game() && game().getSave()) || {},
      updatedAt: Date.now(),
    });
    state.offline = false;
  } catch (e) {
    state.offline = true; // 靜默：本地存檔照行，上網再 sync
  }
}

// saveTy() 每次改存檔都叫呢個；2 秒 debounce 先上雲
function queueCloudSync(save) {
  if (!state.user || !state.fb) return;
  state.pendingSave = save;
  clearTimeout(state.syncTimer);
  state.syncTimer = setTimeout(() => {
    const s = state.pendingSave; state.pendingSave = null;
    cloudPush(s);
  }, 2000);
}

/* 登入 / 註冊 */
let mode = 'login'; // 'login' | 'register'
function setMode(m) {
  mode = m;
  el('authTitle').textContent = m === 'login' ? '校長登入' : '開新帳號';
  el('authSubmit').textContent = m === 'login' ? '登入' : '註冊並開始';
  el('authToggle').textContent = m === 'login' ? '未有帳號？註冊' : '已經有帳號？登入';
  el('authError').textContent = '';
}
function setBusy(busy, text) {
  const b = el('authSubmit');
  b.disabled = busy;
  b.textContent = busy ? (text || '等陣…') : (mode === 'login' ? '登入' : '註冊並開始');
  b.classList.toggle('cant', busy);
}

async function submitAuth() {
  const v = validateUsername(el('authUser').value);
  const pw = el('authPass').value;
  const err = el('authError');
  if (!v.ok) { err.textContent = v.error; return; }
  if (!pw || pw.length < 6) { err.textContent = '密碼太短，至少要 6 位'; return; }
  err.textContent = '';
  setBusy(true, mode === 'login' ? '登入緊…' : '註冊緊…');
  const email = usernameToEmail(v.name);
  try {
    const { signInWithEmailAndPassword, createUserWithEmailAndPassword } = state.fb.authFns;
    const cred = mode === 'login'
      ? await signInWithEmailAndPassword(state.fb.auth, email, pw)
      : await createUserWithEmailAndPassword(state.fb.auth, email, pw);
    state.username = v.name;
    try { localStorage.setItem('acme-account-name', v.name); } catch (e) {}
    // onAuthStateChanged 會接手載入雲端存檔 + 入 Home
    if (state.ready && state.user && state.user.uid === cred.user.uid) { /* 已處理 */ }
  } catch (e) {
    err.textContent = authErrorText(e && e.code);
    if (e && e.code === 'auth/network-request-failed') {
      const off = el('authOffline'); if (off) off.style.display = '';
    }
    setBusy(false);
  }
}

async function init() {
  // 未貼 config：完全唔開登入，game 照舊
  if (!FIREBASE_CONFIG) { state.ready = true; return; }

  // UI 綁定
  el('authToggle').addEventListener('click', () => setMode(mode === 'login' ? 'register' : 'login'));
  el('authSubmit').addEventListener('click', submitAuth);
  el('authPass').addEventListener('keydown', e => { if (e.key === 'Enter') submitAuth(); });
  el('authUser').addEventListener('keydown', e => { if (e.key === 'Enter') el('authPass').focus(); });
  el('authShowPw').addEventListener('click', () => {
    const p = el('authPass');
    p.type = p.type === 'password' ? 'text' : 'password';
    el('authShowPw').textContent = p.type === 'password' ? '👁️' : '🙈';
  });
  el('authOffline').addEventListener('click', () => {
    state.offline = true;
    toast('📴 離線模式：用本地存檔玩住先');
    enterHome();
  });
  const logout = el('logoutBtn');
  if (logout) logout.addEventListener('click', async () => {
    try { await state.fb.authFns.signOut(state.fb.auth); } catch (e) {}
    state.user = null; state.username = ''; state.entered = false;
    try { localStorage.removeItem('acme-account-name'); } catch (e) {}
    updateAccountUI();
    const g = game(); if (g && g.backToLogin) g.backToLogin();
    showLogin(true);
    toast('已登出，拜拜校長 👋');
  });
  window.addEventListener('online', () => {
    if (state.user && state.offline) cloudPush(null);
  });
  try { state.username = localStorage.getItem('acme-account-name') || ''; } catch (e) {}

  // 載入 Firebase SDK（modular，CDN）
  let appMod, authMod, dbMod;
  try {
    [appMod, authMod, dbMod] = await Promise.all([
      import(SDK + 'firebase-app.js'),
      import(SDK + 'firebase-auth.js'),
      import(SDK + 'firebase-database.js'),
    ]);
  } catch (e) {
    // CDN 俾網絡擋住：唔好卡死，俾離線入去
    state.ready = true;
    showLogin(true);
    el('authError').textContent = '連唔到登入伺服器（網絡問題）';
    el('authOffline').style.display = '';
    setBusy(false);
    return;
  }
  const app = appMod.initializeApp(FIREBASE_CONFIG);
  const auth = authMod.getAuth(app);
  const db = dbMod.getDatabase(app);
  state.fb = { auth, db, authFns: authMod, dbFns: dbMod };
  try { await authMod.setPersistence(auth, authMod.browserLocalPersistence); } catch (e) {}

  let first = true;
  authMod.onAuthStateChanged(auth, async user => {
    state.user = user || null;
    if (user) {
      if (!state.username) {
        const prefix = (user.email || '').split('@')[0];
        state.username = prefix && !prefix.startsWith('u-') ? prefix : state.username;
      }
      updateAccountUI();
      await cloudLoadAndMerge(user);
      state.ready = true;
      enterHome();
      setBusy(false);
    } else {
      state.ready = true;
      updateAccountUI();
      if (!state.entered) showLogin(true);
      setBusy(false);
    }
    first = false;
  });
  // 保底：10 秒都未有 auth 狀態（網絡死）→ 出登入畫面 + 離線掣，唔好白畫面
  setTimeout(() => {
    if (!state.ready) {
      state.ready = true;
      if (!state.entered) {
        showLogin(true);
        el('authError').textContent = '網絡好慢，連唔到登入伺服器';
        el('authOffline').style.display = '';
      }
    }
  }, 10000);
}

if (typeof window !== 'undefined') {
  window.AcmeAuth = {
    get enabled() { return state.enabled; },
    get ready() { return state.ready; },
    get username() { return state.user ? state.username : ''; },
    refreshAccountUI() { updateAccountUI(); },
    get signedIn() { return !!state.user; },
    // loading 完嗰陣叫：要登入就等，唔使就即入 Home
    requestEnter() {
      if (!state.enabled) { enterHome(); return; }
      if (state.user) { enterHome(); return; }
      if (state.ready) showLogin(true);
      // 未 ready：onAuthStateChanged 之後會自己 enterHome / showLogin
    },
    queueCloudSync,
  };
  init();
}
