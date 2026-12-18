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


/* ---------- utilidades ---------- */
const FALHOU = ['FAILED', 'CANCELLED', 'TIMED_OUT'];
const CUBE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.5l8.5 4.9v9.2L12 21.5l-8.5-4.9V7.4z"/><path d="M3.5 7.4l8.5 4.9 8.5-4.9M12 12.3v9.2"/></svg>';
const ICON = {
  baixar: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  refazer: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
  renomear: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  apagar: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'
};
const ico = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k]}</svg>`;
const fmtData = ms => ms ? new Date(ms).toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
const nomeDe = g => g.nome || (g.mode === 'text' ? (g.prompt || 'Modelo do texto') : 'Modelo das fotos');
const subDe = g => g.mode === 'text' ? 'Texto' : `Fotos · ${(g.views || []).length}/4 vistas`;
let toastT;
function toast(t, err) {
  const el = $('toast'); el.textContent = t; el.className = 'toast on' + (err ? ' err' : '');
  clearTimeout(toastT); toastT = setTimeout(() => { el.className = 'toast' }, 4000);
}

// Uma janela só para confirmar, pedir um nome ou pedir a senha. Devolve o texto digitado, true, ou null se cancelar.
function pedir({ titulo, texto = '', campo = null, botao = 'Confirmar', perigo = false, palavra = null }) {
  return new Promise(ok => {
    const d = $('dlgPedir'), inp = $('pdIn'), btn = $('pdOk');
    $('pdTit').textContent = titulo; $('pdTxt').textContent = texto;
    $('pdCampo').hidden = !campo && !palavra;
    $('pdLbl').textContent = palavra ? `Digite ${palavra} para confirmar` : campo?.label || '';
    inp.type = campo?.type || 'text'; inp.value = campo?.valor || ''; inp.autocomplete = campo?.type === 'password' ? 'current-password' : 'off';
    btn.textContent = botao; btn.className = perigo ? 'btn danger' : 'btn';
    const check = () => { btn.disabled = !!palavra && inp.value.trim().toUpperCase() !== palavra };
    inp.oninput = check; check();
    d.returnValue = '';
    d.onclose = () => ok(d.returnValue !== 'ok' ? null : campo || palavra ? (palavra ? true : inp.value.trim()) : true);
    d.showModal();
    if (campo || palavra) { inp.focus(); inp.select() }
  });
}
$('pdCancel').onclick = () => $('dlgPedir').close('');
$('pdForm').onsubmit = e => { e.preventDefault(); if (!$('pdOk').disabled) $('dlgPedir').close('ok') };

/* ---------- tema (fica neste aparelho) ---------- */
const TEMA = 'm3d.tema';
let tema = 'auto';
try { tema = localStorage.getItem(TEMA) || 'auto' } catch {}
function aplicarTema(t) {
  tema = t;
  document.documentElement.style.colorScheme = t === 'light' || t === 'dark' ? t : '';
  document.querySelectorAll('[data-tema]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tema === t));
  try { localStorage.setItem(TEMA, t) } catch {}
}
document.addEventListener('click', e => { const b = e.target.closest('[data-tema]'); if (b) aplicarTema(b.dataset.tema) });
aplicarTema(tema);

/* ---------- gerações da conta (miniaturas ficam neste navegador) ---------- */
const TKEY = 'm3d.miniaturas';
let thumbs = {};
try { thumbs = JSON.parse(localStorage.getItem(TKEY) || '{}') } catch { thumbs = {} }
const salvarThumbs = () => { try { localStorage.setItem(TKEY, JSON.stringify(thumbs)) } catch {} };
const saveThumb = (id, url) => {
  thumbs[id] = url;
  const ids = Object.keys(thumbs); ids.slice(0, Math.max(0, ids.length - 60)).forEach(k => delete thumbs[k]);
  salvarThumbs();
};
let gens = [], mais = null, filtro = 'all';

function cardHTML(g, i, cheio) {
  const th = thumbs[g.id] || g.preview_url;
  const st = g.status === 'COMPLETED' ? '' : FALHOU.includes(g.status) ? '<mark class="bad">Falhou</mark>' : '<mark>Gerando…</mark>';
  const pronto = g.status === 'COMPLETED';
  const acoes = cheio ? `<div class="acts">
    <button type="button" data-a="baixar" title="Baixar .glb" aria-label="Baixar .glb"${pronto ? '' : ' disabled'}>${ico('baixar')}</button>
    <button type="button" data-a="refazer" title="Gerar de novo" aria-label="Gerar de novo"${g.refazer === false ? ' disabled' : ''}>${ico('refazer')}</button>
    <button type="button" data-a="renomear" title="Renomear" aria-label="Renomear">${ico('renomear')}</button>
    <button type="button" data-a="apagar" class="danger" title="Apagar" aria-label="Apagar">${ico('apagar')}</button></div>` : '';
  return `<article class="gcard" data-i="${i}"><button type="button" class="gopen" data-a="abrir">${th ? `<img alt="" src="${esc(th)}" loading="lazy">` : `<span class="ph">${CUBE}</span>`}${st}<span class="gtx"><b>${esc(nomeDe(g))}</b><em>${esc(subDe(g))}${g.criado ? ' · ' + esc(fmtData(g.criado)) : ''}</em></span></button>${acoes}</article>`;
}
function drawRecentes(msg) {
  $('list').innerHTML = msg ? `<p class="hint">${esc(msg)}</p>`
    : gens.length ? gens.slice(0, 8).map((g, i) => cardHTML(g, i, false)).join('') : '<p class="hint">Nenhuma geração ainda. Crie a primeira acima.</p>';
  $('verTodas').hidden = !user || !gens.length;
}
function drawBib() {
  const q = $('busca').value.trim().toLowerCase();
  const vis = gens.map((g, i) => [g, i]).filter(([g]) =>
    (filtro === 'all' || g.mode === filtro) && (!q || `${nomeDe(g)} ${g.prompt || ''}`.toLowerCase().includes(q)));
  $('bibGrid').innerHTML = vis.length ? vis.map(([g, i]) => cardHTML(g, i, true)).join('')
    : `<div class="vazio">${CUBE}<p>${gens.length ? 'Nada encontrado com essa busca.' : 'Você ainda não gerou nenhum modelo.'}</p>${gens.length ? '' : '<a class="btn" href="#/criar">Criar meu primeiro modelo</a>'}</div>`;
  $('maisBtn').hidden = !mais;
  $('bibCount').textContent = gens.length ? `${gens.length}${mais ? '+' : ''} ${gens.length === 1 ? 'modelo' : 'modelos'}` : '';
}
async function loadGens(proxima) {
  if (!user) { gens = []; mais = null; drawRecentes('Entre na sua conta para ver suas gerações.'); drawBib(); return }
  if (!configured) return drawRecentes();
  try {
    const r = await api('?lista=1' + (proxima && mais ? '&antes=' + mais : ''));
    gens = proxima ? gens.concat(r.itens || []) : (r.itens || []); mais = r.mais;
    drawRecentes(); drawBib();
  } catch (e) { drawRecentes(e.message) }
}
$('busca').oninput = drawBib;
$('filtros').onclick = e => {
  const b = e.target.closest('[data-f]'); if (!b) return;
  filtro = b.dataset.f;
  $('filtros').querySelectorAll('[data-f]').forEach(x => x.setAttribute('aria-pressed', x === b));
  drawBib();
};
$('maisBtn').onclick = async () => { $('maisBtn').disabled = true; await loadGens(true); $('maisBtn').disabled = false };

async function acaoCard(e) {
  const b = e.target.closest('[data-a]'); if (!b || b.disabled) return;
  const g = gens[+b.closest('.gcard').dataset.i]; if (!g) return;
  try {
    switch (b.dataset.a) {
      case 'abrir': case 'baixar': {
        const r = await api('?id=' + g.id);
        g.status = r.status;
        if (r.status !== 'COMPLETED') return toast(r.error || 'Essa geração ainda não terminou.', !!r.error);
        if (b.dataset.a === 'baixar') { location.href = r.glb_url; return }
        go('#/criar');
        await showGlb(r.glb_url, nomeDe(g), subDe(g), statsOf(r));
        scrollTo({ top: 0, behavior: 'smooth' });
        break;
      }
      case 'renomear': {
        const n = await pedir({ titulo: 'Renomear modelo', campo: { label: 'Nome', valor: g.nome || nomeDe(g) }, botao: 'Salvar' });
        if (n === null) return;
        const r = await api('', { acao: 'renomear', id: g.id, nome: n });
        g.nome = r.nome; drawRecentes(); drawBib(); toast('Nome salvo.');
        break;
      }
      case 'apagar': {
        if (!await pedir({ titulo: 'Apagar este modelo?', texto: `"${nomeDe(g)}" e o arquivo .glb serão apagados para sempre.`, botao: 'Apagar', perigo: true })) return;
        await api('', { acao: 'apagar', id: g.id });
        gens = gens.filter(x => x !== g); delete thumbs[g.id]; salvarThumbs();
        drawRecentes(); drawBib(); carregarPerfil(true); toast('Modelo apagado.');
        break;
      }
      case 'refazer': {
        if (!await pronto()) return;
        const r = await api('', { acao: 'refazer', id: g.id });
        go('#/criar');
        acompanhar(r.id, { mode: g.mode, prompt: g.prompt, views: g.views, nome: g.nome, texture: g.texture });
        break;
      }
    }
  } catch (err) { toast(err.message, true) }
}
$('list').onclick = acaoCard;
$('bibGrid').onclick = acaoCard;

/* ---------- login (Firebase Authentication) ---------- */
let auth = null, user = null, signup = false, authPronto = false;
const dlg = $('auth');
const aMsg = (t, err) => { $('aMsg').textContent = t || ''; $('aMsg').className = err ? 'err' : '' };
const isPassword = u => u && u.providerData.some(p => p.providerId === 'password');
const isGoogle = u => u && u.providerData.some(p => p.providerId === 'google.com');
const ERROS = {
  'auth/invalid-email': 'E-mail inválido.',
  'auth/missing-password': 'Digite a senha.',
  'auth/weak-password': 'A senha precisa ter pelo menos 6 caracteres.',
  'auth/email-already-in-use': 'Já existe uma conta com esse e-mail. Use "Entrar".',
  'auth/invalid-credential': 'E-mail ou senha incorretos.',
  'auth/wrong-password': 'E-mail ou senha incorretos.',
  'auth/user-not-found': 'E-mail ou senha incorretos.',
  'auth/user-mismatch': 'Use a mesma conta com que você entrou.',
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
  if (dlg.open) return aMsg(msg || '');
  setSignup(false); aMsg(msg || '');
  dlg.showModal(); $('aEmail').focus();
}
async function busyAuth(fn) {
  const btns = dlg.querySelectorAll('button:not(#fechar)');
  btns.forEach(b => b.disabled = true);
  try { await fn() } catch (e) { aMsg(authErr(e), true) }
  finally { btns.forEach(b => b.disabled = false) }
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
      $('aSenha').value = ''; dlg.close();
      status(`Conta criada. Enviamos um link de confirmação para ${email}; você já pode gerar seu modelo.`);
    } else {
      await auth.signInWithEmailAndPassword(email, senha);
      $('aSenha').value = ''; dlg.close();
    }
  });
};

/* ---------- menu da conta ---------- */
const primeiroNome = u => (u.displayName || (u.email || '').split('@')[0] || 'Conta').trim();
const avatar = u => u.photoURL ? `<img alt="" src="${esc(u.photoURL)}" referrerpolicy="no-referrer">` : esc((primeiroNome(u)[0] || '?').toUpperCase());
async function reenviarConfirmacao() {
  try { await user.sendEmailVerification(); toast('Enviamos o link de confirmação para ' + user.email + '. Veja também o spam.') }
  catch (e) { toast(authErr(e), true) }
}
function fecharMenu() { const m = $('menu'); if (m && !m.hidden) { m.hidden = true; $('menuBtn').setAttribute('aria-expanded', 'false') } }
function drawConta() {
  const c = $('conta');
  $('nav').hidden = !user;
  if (!user) {
    c.innerHTML = '<button class="ghost" id="entrar" type="button">Entrar</button>';
    $('entrar').onclick = () => openLogin();
    return;
  }
  const falta = isPassword(user) && !user.emailVerified;
  c.innerHTML = `<button class="avbtn" id="menuBtn" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="menu">
      <span class="av">${avatar(user)}</span><span class="nm">${esc(primeiroNome(user))}</span>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>
    <div class="menu" id="menu" role="menu" hidden>
      <div class="mhead"><span class="av lg">${avatar(user)}</span><div><b>${esc(user.displayName || primeiroNome(user))}</b><small>${esc(user.email || '')}</small></div></div>
      ${falta ? '<button class="maviso" type="button" id="mReenviar" role="menuitem">E-mail não confirmado. Reenviar link</button>' : ''}
      <div class="muso" id="mUso"></div>
      <a role="menuitem" href="#/criar">${CUBE}Criar modelo</a>
      <a role="menuitem" href="#/biblioteca"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>Minhas gerações</a>
      <a role="menuitem" href="#/conta"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>Minha conta</a>
      <div class="mtema"><span>Tema</span><div class="seg" role="group" aria-label="Tema"><button type="button" data-tema="auto">Auto</button><button type="button" data-tema="light">Claro</button><button type="button" data-tema="dark">Escuro</button></div></div>
      <button type="button" role="menuitem" id="sair" class="msair"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/></svg>Sair</button>
    </div>`;
  $('menuBtn').onclick = e => {
    e.stopPropagation();
    const m = $('menu'); m.hidden = !m.hidden; $('menuBtn').setAttribute('aria-expanded', !m.hidden);
    if (!m.hidden) { carregarPerfil(); m.querySelector('a').focus() }
  };
  $('menu').onclick = e => { if (e.target.closest('a,#sair,#mReenviar')) fecharMenu() };
  $('sair').onclick = () => auth.signOut();
  if (falta) $('mReenviar').onclick = reenviarConfirmacao;
  aplicarTema(tema); drawUso();
}
document.addEventListener('click', e => { if (!e.target.closest('#conta')) fecharMenu() });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('menu') && !$('menu').hidden) { fecharMenu(); $('menuBtn').focus() } });

/* ---------- uso e preferências ---------- */
let usoAtual = null, prefs = {}, modoTocado = false;
function medidor(rotulo, n, max) {
  const p = Math.min(100, Math.round(n / Math.max(1, max) * 100));
  return `<div class="meter"><div class="mrow"><span>${rotulo}</span><b>${n} de ${max}</b></div><div class="mbar${p >= 100 ? ' full' : p >= 80 ? ' warn' : ''}"><i style="width:${p}%"></i></div></div>`;
}
function drawUso(msg) {
  const u = usoAtual;
  const html = msg ? `<p class="hint">${esc(msg)}</p>` : u ? medidor('Nesta hora', u.hora, u.limiteHora) + medidor('Neste mês', u.mes, u.limiteMes) : '<p class="hint">Carregando uso…</p>';
  if ($('mUso')) $('mUso').innerHTML = html;
  $('usoBox').innerHTML = html + (u ? '<p class="hint">Cada geração conta por 60 minutos no limite da hora. O limite do mês recomeça no dia 1.</p>' : '');
}
let perfilEm = 0;
async function carregarPerfil(forcar) {
  if (!user || !configured || (!forcar && Date.now() - perfilEm < 5000)) return;
  perfilEm = Date.now();
  try {
    const r = await api('?perfil=1');
    usoAtual = r.uso; prefs = r.prefs || {}; $('qualBox').hidden = !r.ultra; setQual(r.ultra && localStorage.getItem('m3d-qualidade') === 'ultra' ? 'ultra' : 'rapida');
    drawUso(); aplicarPrefs();
  } catch (e) { usoAtual = null; drawUso(e.message) }
}
function aplicarPrefs() {
  $('pTex').checked = prefs.texturaPadrao !== false;
  $('pModo').value = prefs.modoPadrao || 'text';
  if (!gerando) $('tex').checked = prefs.texturaPadrao !== false;
  if (!modoTocado && prefs.modoPadrao) setMode(prefs.modoPadrao === 'image' ? 'img' : 'txt');
}
$('tTxt').addEventListener('click', () => { modoTocado = true });
$('tImg').addEventListener('click', () => { modoTocado = true });
async function salvarPrefs() {
  prefs = { texturaPadrao: $('pTex').checked, modoPadrao: $('pModo').value };
  try { await api('', { acao: 'prefs', prefs }); toast('Preferências salvas.') } catch (e) { toast(e.message, true) }
}
$('pTex').onchange = salvarPrefs;
$('pModo').onchange = salvarPrefs;

/* ---------- página "Minha conta" ---------- */
function drawPerfil() {
  if (!user) return;
  $('pAv').innerHTML = avatar(user);
  $('pNome').value = user.displayName || '';
  $('pEmail').textContent = user.email || '';
  $('pVia').textContent = [isGoogle(user) && 'Google', isPassword(user) && 'E-mail e senha'].filter(Boolean).join(' e ') || 'Firebase';
  $('pVerif').hidden = !(isPassword(user) && !user.emailVerified);
  $('pSenhaBox').hidden = !isPassword(user);
  drawUso(); carregarPerfil();
}
$('pNomeForm').onsubmit = async e => {
  e.preventDefault();
  const n = $('pNome').value.trim().slice(0, 60);
  try { await user.updateProfile({ displayName: n || null }); drawConta(); drawPerfil(); toast('Nome atualizado.') }
  catch (err) { toast(authErr(err), true) }
};
$('pReenviar').onclick = reenviarConfirmacao;
$('pSenha').onclick = async () => {
  try { await auth.sendPasswordResetEmail(user.email); toast('Enviamos um link para ' + user.email + ' para você criar uma nova senha.') }
  catch (e) { toast(authErr(e), true) }
};
// Excluir a conta: confirma digitando EXCLUIR e, se o login for antigo, pede para entrar de novo.
$('pApagar').onclick = async () => {
  const ok = await pedir({ titulo: 'Excluir sua conta?', texto: 'Todos os seus modelos e arquivos serão apagados para sempre. Isso não pode ser desfeito.', palavra: 'EXCLUIR', botao: 'Excluir conta', perigo: true });
  if (!ok) return;
  try {
    const t = await user.getIdTokenResult();
    if (Date.now() - Date.parse(t.authTime) > 4 * 60_000) {
      if (isGoogle(user)) await user.reauthenticateWithPopup(new firebase.auth.GoogleAuthProvider());
      else {
        const senha = await pedir({ titulo: 'Confirme sua senha', texto: 'Por segurança, digite sua senha para excluir a conta.', campo: { label: 'Senha', type: 'password' }, botao: 'Continuar', perigo: true });
        if (!senha) return;
        await user.reauthenticateWithCredential(firebase.auth.EmailAuthProvider.credential(user.email, senha));
      }
      await user.getIdToken(true);
    }
    await api('', { acao: 'apagar_conta' });
    thumbs = {}; salvarThumbs();
    await auth.signOut();
    go('#/criar'); toast('Sua conta foi excluída.');
  } catch (e) { toast(e.code ? authErr(e) : e.message, true) }
};

/* ---------- páginas ---------- */
const ROTAS = { '#/criar': 'vCriar', '#/biblioteca': 'vBib', '#/conta': 'vConta' };
function rota() {
  let h = ROTAS[location.hash] ? location.hash : '#/criar';
  if (h !== '#/criar' && !user) {
    if (!authPronto) return;
    openLogin('Entre para ver essa página.'); h = '#/criar';
    history.replaceState(null, '', '#/criar');
  }
  for (const [k, v] of Object.entries(ROTAS)) $(v).hidden = k !== h;
  document.querySelectorAll('#nav a').forEach(a => a.setAttribute('aria-current', a.getAttribute('href') === h ? 'page' : 'false'));
  if (h === '#/biblioteca') drawBib();
  if (h === '#/conta') drawPerfil();
  document.title = { '#/criar': 'M3D Studio', '#/biblioteca': 'Minhas gerações · M3D Studio', '#/conta': 'Minha conta · M3D Studio' }[h];
}
function go(h) { if (location.hash !== h) location.hash = h; else rota() }
addEventListener('hashchange', () => { fecharMenu(); rota(); scrollTo({ top: 0 }) });

if (fbConfigured && window.firebase) {
  firebase.initializeApp(FB);
  auth = firebase.auth();
  auth.languageCode = 'pt';
  auth.onAuthStateChanged(u => {
    const trocou = (u && u.uid) !== (user && user.uid);
    user = u; authPronto = true;
    if (!u) { usoAtual = null; prefs = {}; modoTocado = false }
    drawConta(); rota();
    if (trocou) { loadGens(); carregarPerfil(true) }
  });
} else {
  authPronto = true; drawConta(); loadGens(); rota();
}

// Garante que a conta pode gerar: basta estar logada (a confirmação do e-mail não é exigida).
async function pronto() {
  if (!user) { openLogin('Entre para gerar seu modelo.'); return false }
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
let gerando = false;

// Acompanha uma geração até o fim: mostra o progresso, abre o modelo e atualiza a lista e o uso.
async function acompanhar(id, meta) {
  gerando = true;
  const go_ = $('go'); go_.disabled = true;
  const bar = $('prog'); bar.hidden = false; bar.firstChild.style.width = '8%';
  const g = { id, status: 'IN_QUEUE', criado: Date.now(), refazer: true, ...meta };
  gens = gens.filter(x => x.id !== id); gens.unshift(g); drawRecentes(); drawBib(); carregarPerfil(true);
  try {
    const t0 = Date.now();
    let r;
    for (;;) {
      await sleep(4000);
      r = await api('?id=' + id);
      const secs = Math.round((Date.now() - t0) / 1000);
      g.status = r.status;
      if (r.status === 'COMPLETED') break;
      if (FALHOU.includes(r.status)) throw new Error(r.error || 'A geração falhou.');
      status(`${r.progress || LABEL[r.status] || r.status} ${secs}s`);
      bar.firstChild.style.width = (PCT[r.status] || 30) + Math.min(35, secs / 8) + '%';
    }
    bar.firstChild.style.width = '100%';
    await showGlb(r.glb_url, nomeDe(g), subDe(g), statsOf(r));
    await sleep(80);
    saveThumb(id, renderer.domElement.toDataURL('image/jpeg', .6));
    const t = r.result && r.result.timings;
    status('Modelo pronto' + (t ? ` em ${Math.round(Object.values(t).reduce((a, b) => a + b, 0))}s de GPU.` : '.'));
  } catch (e) { status(e.message, true) }
  finally {
    gerando = false; go_.disabled = false; drawRecentes(); drawBib();
    setTimeout(() => { bar.hidden = true }, 800);
  }
}

async function generate() {
  if (!configured) return status('Configure o arquivo config.js com o endereço da função do Firebase antes de gerar.', true);
  if (gerando) return;
  if (!await pronto()) return;
  const go_ = $('go'); go_.disabled = true; status('Enviando pedido…');
  try {
    let body, meta;
    if (mode === 'txt') {
      const p = $('prompt').value.trim(); if (!p) throw new Error('Escreva o que você quer modelar.');
      body = { mode: 'text', prompt: p }; meta = { mode: 'text', prompt: p };
    } else {
      if (!files.front) throw new Error('Envie pelo menos a foto de frente.');
      const images = {};
      for (const k in files) images[k] = await toDataUrl(files[k].file);
      body = { mode: 'image', images }; meta = { mode: 'image', views: Object.keys(images) };
    }
    body.texture = meta.texture = $('tex').checked;
    body.qualidade = meta.qualidade = qualidade;
    const { id } = await api('', body);
    acompanhar(id, meta);
  } catch (e) { status(e.message, true); go_.disabled = false }
}
$('go').onclick = generate;

// Qualidade: Rápida (Hunyuan3D-2) ou Ultra realista (Hunyuan3D-2.1, textura PBR, GPU maior)
let qualidade = 'rapida';
function setQual(q) {
  qualidade = q; try { localStorage.setItem('m3d-qualidade', q) } catch (e) {}
  document.querySelectorAll('[data-qual]').forEach(b => b.setAttribute('aria-pressed', b.dataset.qual === q));
  $('qualHint').textContent = q === 'ultra'
    ? 'Hunyuan3D-2.1: forma mais fiel e textura realista (brilho e material). Leva de 4 a 8 minutos.'
    : 'Hunyuan3D-2: pronto em 1 a 2 minutos.';
}
document.addEventListener('click', e => { const b = e.target.closest('[data-qual]'); if (b) setQual(b.dataset.qual) });

if (!configured) status('Falta configurar o config.js com o endereço da função do Firebase.', true);
else if (!fbConfigured) status('Falta configurar o bloco "firebase" do config.js para ativar o login.', true);
}
