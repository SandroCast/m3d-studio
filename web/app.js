{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const status = (t, err) => { $('status').textContent = t; $('status').className = err ? 'err' : '' };
const CFG = window.M3D || {};
const API = CFG.apiUrl || '';
const configured = API && !/SEU-PROJETO/.test(API);
const FB = CFG.firebase || {};
const fbConfigured = FB.apiKey && !/^SUA-|SEU-/.test(FB.apiKey + FB.projectId);

/* ---------- visualizador ---------- */
const view = $('view');
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputEncoding = THREE.sRGBEncoding;
view.prepend(renderer.domElement);
const scene = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(38, 1, .01, 100);
const ctl = new THREE.OrbitControls(cam, renderer.domElement);
ctl.enableDamping = true;
ctl.autoRotate = !matchMedia('(prefers-reduced-motion: reduce)').matches;
ctl.autoRotateSpeed = 1.4;
$('bRot').setAttribute('aria-pressed', ctl.autoRotate);
scene.add(new THREE.HemisphereLight(0xffffff, 0x555555, .9));
const sun = new THREE.DirectionalLight(0xffffff, .9); sun.position.set(3, 5, 4); scene.add(sun);
const fill = new THREE.DirectionalLight(0xffffff, .35); fill.position.set(-4, 2, -3); scene.add(fill);
const grid = new THREE.GridHelper(3, 24, 0x22d3ee, 0x64748b);
grid.material.transparent = true; grid.material.opacity = .22; grid.position.y = -.6; scene.add(grid);
let model = null, wire = false, modelH = 1;

function resetCam() { cam.position.set(1.9, .9 + modelH * .3, 2.5); ctl.target.set(0, -.6 + modelH / 2, 0); ctl.update() }
function dispose(o) { o.traverse(m => { m.geometry && m.geometry.dispose(); if (m.material) [].concat(m.material).forEach(x => { x.map && x.map.dispose(); x.dispose() }) }) }
function setModel(obj) {
  if (model) { scene.remove(model); dispose(model) }
  model = obj;
  let b = new THREE.Box3().setFromObject(obj), s = b.getSize(new THREE.Vector3());
  obj.scale.multiplyScalar(1.2 / Math.max(s.x, s.y, s.z));
  b.setFromObject(obj); const c = b.getCenter(new THREE.Vector3());
  obj.position.x -= c.x; obj.position.z -= c.z; obj.position.y += -.6 - b.min.y;
  b.setFromObject(obj); modelH = b.getSize(new THREE.Vector3()).y;
  scene.add(obj); applyWire(); resetCam(); $('empty').hidden = true;
}
function applyWire() { model && model.traverse(m => { if (m.material) [].concat(m.material).forEach(x => x.wireframe = wire) }) }
const ro = new ResizeObserver(() => { const w = view.clientWidth, h = view.clientHeight; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix() });
ro.observe(view);
(function loop() { requestAnimationFrame(loop); ctl.update(); renderer.render(scene, cam) })();
$('bRot').onclick = e => { ctl.autoRotate = !ctl.autoRotate; e.currentTarget.setAttribute('aria-pressed', ctl.autoRotate) };
$('bWire').onclick = e => { wire = !wire; e.currentTarget.setAttribute('aria-pressed', wire); applyWire() };
$('bReset').onclick = resetCam;

const loader = new THREE.GLTFLoader();
function showGlb(url, title, sub, stats) {
  $('busy').classList.add('on');
  return new Promise((ok, no) => loader.load(url, g => {
    setModel(g.scene);
    $('tag').innerHTML = `${esc(title)}<small>${esc(sub)}</small>`;
    $('stats').textContent = stats || '';
    $('dl').href = url; $('dl').hidden = false;
    $('busy').classList.remove('on'); ok();
  }, undefined, e => { $('busy').classList.remove('on'); no(new Error('Não consegui abrir o arquivo 3D.')) }));
}

/* ---------- entradas ---------- */
const VIEWS = [
  { id: 'front', n: 'Frente', req: 1, svg: 'M30 18v24h24V18z' },
  { id: 'right', n: 'Direita', svg: 'M54 18l10-8v24l-10 8z' },
  { id: 'back', n: 'Trás', svg: 'M40 10h24v24H40z' },
  { id: 'left', n: 'Esquerda', svg: 'M30 18l10-8v24l-10 8z' }];
const files = {};
$('angles').innerHTML = VIEWS.map(v => `<div class="slot${v.req ? ' req' : ''}" id="s_${v.id}">
 <svg viewBox="22 4 50 44" aria-hidden="true"><path d="M30 18l10-8h24v24l-10 8H30z M30 18h24v24 M54 18l10-8" fill="none" stroke="currentColor" stroke-opacity=".35" stroke-width="1.5"/><path d="${v.svg}" fill="#22d3ee" fill-opacity=".85"/></svg>
 <input type="file" accept="image/*" id="f_${v.id}" aria-label="Foto: ${v.n}">
 <button class="x" type="button" aria-label="Remover ${v.n}">×</button>
 <b>${v.n}${v.req ? ' <i>obrigatória</i>' : ''}</b></div>`).join('');
function paint(id) {
  const s = $('s_' + id), f = files[id];
  s.classList.toggle('on', !!f); s.style.backgroundImage = f ? `url("${f.url}")` : ''; s.draggable = !!f;
  s.querySelector('input').setAttribute('aria-label', `Foto: ${VIEWS.find(v => v.id === id).n}${f ? ' (enviada)' : ''}`);
  const n = Object.keys(files).length;
  $('nViews').textContent = `${n}/4 vistas`;
  $('multi').hidden = n === 4;
}
function setFile(id, file) {
  if (files[id]) URL.revokeObjectURL(files[id].url);
  if (file) files[id] = { file, url: URL.createObjectURL(file) }; else delete files[id];
  paint(id);
}
const isImg = f => f && f.type.startsWith('image/');
// Coloca várias fotos de uma vez: a primeira no quadro escolhido (se houver), as outras nos quadros vazios,
// na ordem frente → direita → trás → esquerda (a ordem de quem anda em volta do objeto).
function addFiles(list, first) {
  const imgs = [...list].filter(isImg);
  if (!imgs.length) return status('Esses arquivos não são imagens.', true);
  if (first) setFile(first, imgs.shift());
  for (const v of VIEWS) { if (!imgs.length) break; if (!files[v.id]) setFile(v.id, imgs.shift()) }
  status(imgs.length ? `Só cabem 4 vistas: ${imgs.length} foto(s) ficaram de fora.` : '', !!imgs.length);
}
function swap(a, b) { if (a === b) return; const t = files[a]; files[b] ? files[a] = files[b] : delete files[a]; t ? files[b] = t : delete files[b]; paint(a); paint(b) }
const SLOT = 'application/x-m3d-vista';
for (const v of VIEWS) {
  const s = $('s_' + v.id), inp = $('f_' + v.id);
  inp.multiple = true;
  inp.onchange = () => { inp.files.length && addFiles(inp.files, v.id); inp.value = '' };
  s.querySelector('.x').onclick = e => { e.stopPropagation(); setFile(v.id, null) };
  s.ondragstart = e => { e.dataTransfer.setData(SLOT, v.id); e.dataTransfer.effectAllowed = 'move' };
  s.ondragover = e => { e.preventDefault(); s.classList.add('drag') };
  s.ondragleave = () => s.classList.remove('drag');
  s.ondrop = e => {
    e.preventDefault(); e.stopPropagation(); s.classList.remove('drag');
    const from = e.dataTransfer.getData(SLOT);
    if (from) return swap(from, v.id);
    addFiles(e.dataTransfer.files, v.id);
  };
}
// Área para mandar até 4 fotos de uma vez (clique, arraste ou Ctrl+V)
const multi = $('multi'), mIn = $('fMulti');
mIn.onchange = () => { mIn.files.length && addFiles(mIn.files); mIn.value = '' };
multi.ondragover = e => { e.preventDefault(); multi.classList.add('drag') };
multi.ondragleave = () => multi.classList.remove('drag');
multi.ondrop = e => { e.preventDefault(); multi.classList.remove('drag'); addFiles(e.dataTransfer.files) };
document.addEventListener('paste', e => {
  const fs = [...(e.clipboardData?.files || [])].filter(isImg);
  if (!fs.length || /^(TEXTAREA|INPUT)$/.test(document.activeElement?.tagName) && !document.activeElement.type?.match(/file/)) return;
  e.preventDefault(); if (mode !== 'img') setMode('img'); addFiles(fs);
});
VIEWS.forEach(v => paint(v.id));

// Reduz a foto para no máximo 1024 px antes de enviar (mantém transparência em PNG)
function toDataUrl(file) {
  return new Promise((ok, no) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 1024 / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      ok(file.type === 'image/png' || file.type === 'image/webp' ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', .92));
    };
    img.onerror = () => no(new Error('Não consegui ler uma das fotos.'));
    img.src = files[Object.keys(files).find(k => files[k].file === file)].url;
  });
}

let mode = 'txt';
function setMode(m) { mode = m; $('tTxt').setAttribute('aria-selected', m === 'txt'); $('tImg').setAttribute('aria-selected', m === 'img'); $('pTxt').hidden = m !== 'txt'; $('pImg').hidden = m !== 'img'; status('') }
$('tTxt').onclick = () => setMode('txt'); $('tImg').onclick = () => setMode('img');
const PRESETS = ['cadeira de madeira', 'tênis esportivo branco', 'robô de brinquedo', 'vaso de cerâmica com planta', 'caneca de café', 'carro esportivo vermelho'];
$('chips').innerHTML = PRESETS.map(p => `<button type="button">${esc(p)}</button>`).join('');
$('chips').onclick = e => { if (e.target.tagName === 'BUTTON') $('prompt').value = e.target.textContent };
$('prompt').onkeydown = e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) generate() };

/* ---------- histórico (lista vem da conta; miniaturas ficam neste navegador) ---------- */
const TKEY = 'm3d.miniaturas';
let hist = [], thumbs = {};
try { thumbs = JSON.parse(localStorage.getItem(TKEY) || '{}') } catch { thumbs = {} }
const saveThumb = (id, url) => {
  thumbs[id] = url;
  const ids = Object.keys(thumbs); ids.slice(0, Math.max(0, ids.length - 40)).forEach(k => delete thumbs[k]);
  try { localStorage.setItem(TKEY, JSON.stringify(thumbs)) } catch {}
};
const histItem = g => g.mode === 'text'
  ? { id: g.id, title: 'Modelo do texto', sub: g.prompt || '' }
  : { id: g.id, title: 'Modelo das fotos', sub: `${(g.views || []).length}/4 vistas` };
function drawHist(msg) {
  $('list').innerHTML = msg ? `<p class="hint">${esc(msg)}</p>` : hist.length ? hist.map((h, i) => {
    const th = thumbs[h.id] || h.preview_url;
    const st = h.status && h.status !== 'COMPLETED' ? ` · ${['FAILED', 'CANCELLED', 'TIMED_OUT'].includes(h.status) ? 'falhou' : 'em andamento'}` : '';
    return `<button type="button" data-i="${i}">${th ? `<img alt="" src="${esc(th)}">` : ''}<span>${esc(h.title)}<em>${esc(h.sub)}${st}</em></span></button>`;
  }).join('') : '<p class="hint">Nenhuma geração ainda.</p>';
}
async function loadHist() {
  if (!user) { hist = []; return drawHist('Entre na sua conta para ver suas gerações.') }
  if (!configured) return drawHist();
  try {
    const r = await api('?lista=1');
    hist = (r.itens || []).map(g => ({ ...histItem(g), status: g.status, preview_url: g.preview_url }));
    drawHist();
  } catch (e) { drawHist(e.message) }
}
$('list').onclick = async e => {
  const b = e.target.closest('button'); if (!b) return;
  const h = hist[+b.dataset.i];
  try {
    const r = await api('?id=' + h.id);
    if (r.status !== 'COMPLETED') return status(r.error || 'Essa geração ainda não terminou.', !!r.error);
    await showGlb(r.glb_url, h.title, h.sub, statsOf(r));
    scrollTo({ top: 0, behavior: 'smooth' });
  } catch (err) { status(err.message, true) }
};

/* ---------- login (Firebase Authentication) ---------- */
let auth = null, user = null, signup = false;
const dlg = $('auth');
const aMsg = (t, err) => { $('aMsg').textContent = t || ''; $('aMsg').className = err ? 'err' : '' };
const isPassword = u => u && u.providerData.some(p => p.providerId === 'password');
const ERROS = {
  'auth/invalid-email': 'E-mail inválido.',
  'auth/missing-password': 'Digite a senha.',
  'auth/weak-password': 'A senha precisa ter pelo menos 6 caracteres.',
  'auth/email-already-in-use': 'Já existe uma conta com esse e-mail. Use "Entrar".',
  'auth/invalid-credential': 'E-mail ou senha incorretos.',
  'auth/wrong-password': 'E-mail ou senha incorretos.',
  'auth/user-not-found': 'E-mail ou senha incorretos.',
  'auth/too-many-requests': 'Muitas tentativas. Espere alguns minutos e tente de novo.',
  'auth/popup-blocked': 'O navegador bloqueou a janela do Google. Permita pop-ups para este site.',
  'auth/popup-closed-by-user': '',
  'auth/cancelled-popup-request': '',
  'auth/network-request-failed': 'Sem conexão. Verifique a internet.',
  'auth/unauthorized-domain': 'Este domínio não está autorizado no Firebase Authentication.',
  'auth/operation-not-allowed': 'Esse tipo de login não está ativado no Firebase Authentication.'
};
const authErr = e => e.code in ERROS ? ERROS[e.code] : (e.message || 'Não consegui entrar.');

function setSignup(v) {
  signup = v;
  $('aTit').textContent = v ? 'Criar conta' : 'Entrar';
  $('aOk').textContent = v ? 'Criar conta' : 'Entrar';
  $('aTroca').textContent = v ? 'Já tenho conta' : 'Criar uma conta';
  $('aEsqueci').hidden = v;
  $('aSenha').autocomplete = v ? 'new-password' : 'current-password';
  aMsg('');
}
function openLogin(msg) {
  if (!auth) return status('Configure o bloco "firebase" no config.js para ativar o login.', true);
  setSignup(false); aMsg(msg || '');
  dlg.showModal(); $('aEmail').focus();
}
async function busyAuth(fn) {
  const btns = dlg.querySelectorAll('button:not(#fechar)');
  btns.forEach(b => b.disabled = true);
  try { await fn() } catch (e) { aMsg(authErr(e), true) }
  finally { btns.forEach(b => b.disabled = false) }
}
function drawConta() {
  const c = $('conta');
  if (!user) { c.innerHTML = '<button class="ghost" id="entrar" type="button">Entrar</button>'; $('entrar').onclick = () => openLogin(); return }
  const aviso = isPassword(user) && !user.emailVerified
    ? ' <button class="link" id="reenviar" type="button">Reenviar e-mail de confirmação</button>' : '';
  c.innerHTML = `<span>${esc(user.email || user.displayName || 'Conectado')}</span><button class="ghost" id="sair" type="button">Sair</button>${aviso}`;
  $('sair').onclick = () => auth.signOut();
  if (aviso) $('reenviar').onclick = async () => {
    try { await user.sendEmailVerification(); status('Enviamos o link de confirmação para ' + user.email + '. Veja também o spam.') }
    catch (e) { status(authErr(e), true) }
  };
}

$('fechar').onclick = () => dlg.close();
$('aTroca').onclick = () => setSignup(!signup);
$('aGoogle').onclick = () => busyAuth(async () => {
  await auth.signInWithPopup(new firebase.auth.GoogleAuthProvider());
  dlg.close();
});
$('aEsqueci').onclick = () => busyAuth(async () => {
  const email = $('aEmail').value.trim();
  if (!email) return aMsg('Digite seu e-mail acima e toque de novo em "Esqueci a senha".', true);
  await auth.sendPasswordResetEmail(email);
  aMsg('Se existir uma conta com esse e-mail, enviamos um link para criar uma nova senha.');
});
$('aForm').onsubmit = e => {
  e.preventDefault();
  busyAuth(async () => {
    const email = $('aEmail').value.trim(), senha = $('aSenha').value;
    if (signup) {
      const cred = await auth.createUserWithEmailAndPassword(email, senha);
      await cred.user.sendEmailVerification();
      $('aSenha').value = '';
      dlg.close();
      status(`Conta criada. Abra o link que enviamos para ${email} (veja também o spam) e depois gere seu modelo.`);
    } else {
      await auth.signInWithEmailAndPassword(email, senha);
      $('aSenha').value = '';
      dlg.close();
    }
  });
};

if (fbConfigured && window.firebase) {
  firebase.initializeApp(FB);
  auth = firebase.auth();
  auth.languageCode = 'pt';
  auth.onAuthStateChanged(u => { user = u; drawConta(); loadHist() });
} else {
  drawConta(); loadHist();
}

// Garante que a conta pode gerar: logada e, se for por e-mail e senha, com o e-mail confirmado.
async function pronto() {
  if (!user) { openLogin('Entre para gerar seu modelo.'); return false }
  if (isPassword(user) && !user.emailVerified) {
    await user.reload(); user = auth.currentUser;
    if (!user.emailVerified) { drawConta(); status('Confirme seu e-mail pelo link que enviamos antes de gerar.', true); return false }
    await user.getIdToken(true); drawConta();
  }
  return true;
}

/* ---------- geração ---------- */
async function api(path, body) {
  if (!user) throw new Error('Entre na sua conta para continuar.');
  const headers = { Authorization: 'Bearer ' + await user.getIdToken() };
  if (body) headers['Content-Type'] = 'application/json';
  const r = await fetch(API + (path || ''), body ? { method: 'POST', headers, body: JSON.stringify(body) } : { headers });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) { openLogin(j.error || 'Sua sessão expirou. Entre de novo.'); throw new Error(j.error || 'Entre na sua conta para continuar.') }
  if (!r.ok) throw new Error(j.error || `Erro ${r.status} no servidor.`);
  return j;
}
const statsOf = r => r.result ? `${(r.result.faces || 0).toLocaleString('pt-BR')} faces · ${(r.result.views || []).length} vista(s)` : '';
const LABEL = { IN_QUEUE: 'Na fila: ligando a GPU (a primeira vez pode levar alguns minutos)…', IN_PROGRESS: 'Gerando na GPU…' };
const PCT = { IN_QUEUE: 12, IN_PROGRESS: 55, COMPLETED: 100 };
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function generate() {
  if (!configured) return status('Configure o arquivo config.js com o endereço da função do Firebase antes de gerar.', true);
  if (!await pronto()) return;
  const go = $('go'); go.disabled = true; status('Enviando pedido…');
  const bar = $('prog'); bar.hidden = false; bar.firstChild.style.width = '5%';
  try {
    let body, title, sub;
    if (mode === 'txt') {
      const p = $('prompt').value.trim(); if (!p) throw new Error('Escreva o que você quer modelar.');
      body = { mode: 'text', prompt: p }; title = 'Modelo do texto'; sub = p;
    } else {
      if (!files.front) throw new Error('Envie pelo menos a foto de frente.');
      const images = {};
      for (const k in files) images[k] = await toDataUrl(files[k].file);
      body = { mode: 'image', images }; title = 'Modelo das fotos'; sub = `${Object.keys(images).length}/4 vistas`;
    }
    body.texture = $('tex').checked;
    const { id } = await api('', body);
    const t0 = Date.now();
    let r;
    for (;;) {
      await sleep(4000);
      r = await api('?id=' + id);
      const secs = Math.round((Date.now() - t0) / 1000);
      if (r.status === 'COMPLETED') break;
      if (['FAILED', 'CANCELLED', 'TIMED_OUT'].includes(r.status)) throw new Error(r.error || 'A geração falhou.');
      status(`${r.progress || LABEL[r.status] || r.status} ${secs}s`);
      bar.firstChild.style.width = (PCT[r.status] || 30) + Math.min(35, secs / 8) + '%';
    }
    bar.firstChild.style.width = '100%';
    await showGlb(r.glb_url, title, sub, statsOf(r));
    await sleep(80);
    saveThumb(id, renderer.domElement.toDataURL('image/jpeg', .6));
    hist = hist.filter(h => h.id !== id); hist.unshift({ id, title, sub, status: 'COMPLETED' });
    drawHist();
    const t = r.result && r.result.timings;
    status('Modelo pronto' + (t ? ` em ${Math.round(Object.values(t).reduce((a, b) => a + b, 0))}s de GPU.` : '.'));
  } catch (e) { status(e.message, true) }
  finally { go.disabled = false; setTimeout(() => { bar.hidden = true }, 800) }
}
$('go').onclick = generate;

if (!configured) status('Falta configurar o config.js com o endereço da função do Firebase.', true);
else if (!fbConfigured) status('Falta configurar o bloco "firebase" do config.js para ativar o login.', true);
}
