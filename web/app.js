{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const status = (t, err) => { $('status').textContent = t; $('status').className = err ? 'err' : '' };
const CFG = window.M3D || {};
const API = CFG.apiUrl || '';
const configured = API && !/SEU-PROJETO/.test(API);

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
const grid = new THREE.GridHelper(3, 24, 0x888888, 0x888888);
grid.material.transparent = true; grid.material.opacity = .3; grid.position.y = -.6; scene.add(grid);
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
 <svg viewBox="22 4 50 44" aria-hidden="true"><path d="M30 18l10-8h24v24l-10 8H30z M30 18h24v24 M54 18l10-8" fill="none" stroke="currentColor" stroke-opacity=".35" stroke-width="1.5"/><path d="${v.svg}" fill="#e4002b" fill-opacity=".8"/></svg>
 <input type="file" accept="image/*" id="f_${v.id}" aria-label="Foto: ${v.n}">
 <button class="x" type="button" aria-label="Remover ${v.n}">×</button>
 <b>${v.n}${v.req ? ' <i>obrigatória</i>' : ''}</b></div>`).join('');
function setFile(id, file) {
  const s = $('s_' + id);
  if (files[id]) URL.revokeObjectURL(files[id].url);
  if (!file) { delete files[id]; s.classList.remove('on'); s.style.backgroundImage = ''; return }
  const url = URL.createObjectURL(file); files[id] = { file, url };
  s.classList.add('on'); s.style.backgroundImage = `url("${url}")`;
}
for (const v of VIEWS) {
  const s = $('s_' + v.id), inp = $('f_' + v.id);
  inp.onchange = () => { inp.files[0] && setFile(v.id, inp.files[0]); inp.value = '' };
  s.querySelector('.x').onclick = e => { e.stopPropagation(); setFile(v.id, null) };
  s.ondragover = e => { e.preventDefault(); s.classList.add('drag') };
  s.ondragleave = () => s.classList.remove('drag');
  s.ondrop = e => { e.preventDefault(); s.classList.remove('drag'); const f = [...e.dataTransfer.files].find(f => f.type.startsWith('image/')); f && setFile(v.id, f) };
}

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

/* ---------- histórico (guardado neste navegador) ---------- */
const HKEY = 'm3d.historico';
let hist = [];
try { hist = JSON.parse(localStorage.getItem(HKEY) || '[]') } catch { hist = [] }
const saveHist = () => { try { localStorage.setItem(HKEY, JSON.stringify(hist.slice(0, 30))) } catch {} };
function drawHist() {
  $('list').innerHTML = hist.length ? hist.map((h, i) => `<button type="button" data-i="${i}">${h.thumb ? `<img alt="" src="${esc(h.thumb)}">` : ''}<span>${esc(h.title)}<em>${esc(h.sub)}</em></span></button>`).join('')
    : '<p class="hint">Nenhuma geração ainda.</p>';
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

/* ---------- geração ---------- */
async function api(path, body) {
  const r = await fetch(API + (path || ''), body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Erro ${r.status} no servidor.`);
  return j;
}
const statsOf = r => r.result ? `${(r.result.faces || 0).toLocaleString('pt-BR')} faces · ${(r.result.views || []).length} vista(s)` : '';
const LABEL = { IN_QUEUE: 'Na fila: ligando a GPU (a primeira vez pode levar alguns minutos)…', IN_PROGRESS: 'Gerando na GPU…' };
const PCT = { IN_QUEUE: 12, IN_PROGRESS: 55, COMPLETED: 100 };
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function generate() {
  if (!configured) return status('Configure o arquivo config.js com o endereço da função do Firebase antes de gerar.', true);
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
    hist.unshift({ id, title, sub, thumb: renderer.domElement.toDataURL('image/jpeg', .6) });
    saveHist(); drawHist();
    const t = r.result && r.result.timings;
    status('Modelo pronto' + (t ? ` em ${Math.round(Object.values(t).reduce((a, b) => a + b, 0))}s de GPU.` : '.'));
  } catch (e) { status(e.message, true) }
  finally { go.disabled = false; setTimeout(() => { bar.hidden = true }, 800) }
}
$('go').onclick = generate;

drawHist();
if (!configured) status('Falta configurar o config.js com o endereço da função do Firebase.', true);
}
