// M3D Studio: recebe o pedido do site, dispara o worker no RunPod e acompanha o resultado.
// Segredo:   firebase functions:secrets:set RUNPOD_API_KEY
// Parâmetros: RUNPOD_ENDPOINT_ID (rápido, Hunyuan3D-2) e RUNPOD_ENDPOINT_ULTRA (ultra realista,
// Hunyuan3D-2.1; vazio = opção desligada), perguntados no deploy ou em functions/.env
// Login:     toda chamada precisa do cabeçalho "Authorization: Bearer <ID token do Firebase Auth>".
//
// Rotas (todas em /api/gerar):
//   POST {mode, prompt|images, texture, qualidade}  cria uma geração (qualidade: "rapida" | "ultra")
//   POST {acao:"refazer", id}                   gera de novo com o mesmo pedido (outra semente)
//   POST {acao:"renomear", id, nome}            dá nome a uma geração
//   POST {acao:"apagar", id}                    apaga a geração e os arquivos dela
//   POST {acao:"prefs", prefs:{...}}            salva as preferências da conta
//   POST {acao:"apagar_conta"}                  apaga tudo da conta e a própria conta (login recente)
//   GET  ?id=...                                situação de uma geração
//   GET  ?lista=1[&antes=<ms>]                  gerações da conta, 24 por página
//   GET  ?perfil=1                              uso (hora e mês) e preferências
const { onRequest } = require("firebase-functions/v2/https");
const { defineSecret, defineString, defineInt } = require("firebase-functions/params");
const admin = require("firebase-admin");

admin.initializeApp();
const db = admin.firestore();
const bucket = admin.storage().bucket();
const { Timestamp, FieldValue } = admin.firestore;

const RUNPOD_API_KEY = defineSecret("RUNPOD_API_KEY");
const RUNPOD_ENDPOINT_ID = defineString("RUNPOD_ENDPOINT_ID");
const RUNPOD_ENDPOINT_ULTRA = defineString("RUNPOD_ENDPOINT_ULTRA", { default: "desligado" });
// "desligado" (ou vazio) esconde a opção Ultra realista
const temUltra = () => !["", "desligado"].includes(RUNPOD_ENDPOINT_ULTRA.value());
const LIMITE_POR_HORA = defineInt("LIMITE_POR_HORA", { default: 10 });
const LIMITE_POR_MES = defineInt("LIMITE_POR_MES", { default: 100 });

const VIEWS = ["front", "left", "back", "right"];
const FINAL = ["COMPLETED", "FAILED", "CANCELLED", "TIMED_OUT"];
const GLB = "model/gltf-binary";
const POR_PAGINA = 24;

class Falha extends Error {
  constructor(status, msg) { super(msg); this.status = status; }
}

// Cada qualidade tem a sua máquina na RunPod
const endpoint = (qualidade) => (qualidade === "ultra" ? RUNPOD_ENDPOINT_ULTRA.value() : RUNPOD_ENDPOINT_ID.value());

async function runpod(path, init = {}, qualidade = "rapida") {
  const r = await fetch(`https://api.runpod.ai/v2/${endpoint(qualidade)}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${RUNPOD_API_KEY.value()}`, "Content-Type": "application/json" },
  });
  if (!r.ok) throw new Error(`RunPod ${r.status}: ${await r.text()}`);
  return r.json();
}

const signed = (path, action, contentType) =>
  bucket.file(path).getSignedUrl({
    version: "v4",
    action,
    expires: Date.now() + (action === "write" ? 30 : 60) * 60 * 1000,
    ...(contentType ? { contentType } : {}),
  }).then(([url]) => url);

// Confere o ID token do Firebase Auth. Contas de e-mail e senha só geram com o e-mail confirmado.
async function usuario(req) {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization || "");
  if (!m) return null;
  try {
    return await admin.auth().verifyIdToken(m[1]);
  } catch {
    return null;
  }
}

const inicioDoMes = () => { const d = new Date(); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1); };
async function uso(uid) {
  const q = (desde) => db.collection("geracoes").where("uid", "==", uid)
    .where("createdAt", ">=", Timestamp.fromMillis(desde)).count().get().then((s) => s.data().count);
  const [hora, mes] = await Promise.all([q(Date.now() - 3600_000), q(inicioDoMes())]);
  return { hora, mes, limiteHora: LIMITE_POR_HORA.value(), limiteMes: LIMITE_POR_MES.value() };
}

// Geração da própria conta; a de outra conta responde igual a inexistente, para não revelar que o id existe.
async function minha(id, u) {
  if (!/^[A-Za-z0-9]{20}$/.test(String(id || ""))) throw new Falha(400, "Geração inválida.");
  const ref = db.collection("geracoes").doc(id);
  const snap = await ref.get();
  if (!snap.exists || snap.data().uid !== u.uid) throw new Falha(404, "Geração não encontrada.");
  return { ref, g: snap.data() };
}

// data:image/png;base64,... → { buf, type, ext }
function decodificar(d) {
  const m = /^data:(image\/(png|jpeg|webp));base64,(.+)$/.exec(d);
  if (!m) throw new Falha(400, "Formato de foto não aceito.");
  return { buf: Buffer.from(m[3], "base64"), type: m[1], ext: m[2] === "jpeg" ? "jpg" : m[2] };
}

// Dispara o worker e grava a geração. As fotos ficam guardadas em entradas/<id>/ para "gerar de novo".
async function disparar(u, { mode, prompt, images, texture, qualidade = "rapida", nome, origem }) {
  if (qualidade === "ultra" && !temUltra()) throw new Falha(503, "A qualidade Ultra realista ainda não está disponível.");
  const usado = await uso(u.uid);
  if (usado.hora >= usado.limiteHora) throw new Falha(429, "Limite de gerações por hora atingido. Tente mais tarde.");
  if (usado.mes >= usado.limiteMes) throw new Falha(429, "Limite de gerações do mês atingido.");

  const ref = db.collection("geracoes").doc();
  const glbPath = `modelos/${ref.id}.glb`;
  const previewPath = mode === "text" ? `modelos/${ref.id}.jpg` : null;
  const entradas = {};
  await Promise.all(Object.entries(images).map(async ([v, d]) => {
    const { buf, type, ext } = decodificar(d);
    entradas[v] = `entradas/${ref.id}/${v}.${ext}`;
    await bucket.file(entradas[v]).save(buf, { contentType: type, resumable: false });
  }));

  const job = await runpod("/run", {
    method: "POST",
    body: JSON.stringify({
      input: {
        mode, prompt, images, texture,
        seed: Math.floor(Math.random() * 1e6),
        upload_url: await signed(glbPath, "write", GLB),
        upload_type: GLB,
        preview_url: previewPath ? await signed(previewPath, "write", "image/jpeg") : undefined,
      },
    }),
  }, qualidade);

  await ref.set({
    mode, prompt: prompt || null, views: Object.keys(images), texture, qualidade, nome: nome || null, origem: origem || null,
    status: job.status || "IN_QUEUE", runpodJob: job.id, glbPath, previewPath, entradas, uid: u.uid,
    createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
  });
  return { id: ref.id, status: job.status || "IN_QUEUE" };
}

function pedidoDoCorpo(body) {
  const mode = body.mode === "text" ? "text" : "image";
  const prompt = String(body.prompt ?? "").trim().slice(0, 300);
  const images = {};
  if (mode === "text" && !prompt) throw new Falha(400, "Escreva o que você quer modelar.");
  if (mode === "image") {
    for (const v of VIEWS) {
      const d = body.images?.[v];
      if (typeof d !== "string" || !d) continue;
      if (d.length > 6_000_000) throw new Falha(413, `A foto "${v}" passou de 4 MB.`);
      images[v] = d;
    }
    if (!images.front) throw new Falha(400, "Envie pelo menos a foto de frente.");
  }
  return { mode, prompt, images, texture: body.texture !== false, qualidade: body.qualidade === "ultra" ? "ultra" : "rapida" };
}

async function refazer(id, u) {
  const { g } = await minha(id, u);
  const images = {};
  for (const [v, path] of Object.entries(g.entradas || {})) {
    const f = bucket.file(path);
    const [[buf], [meta]] = await Promise.all([f.download(), f.getMetadata()]);
    images[v] = `data:${meta.contentType};base64,${buf.toString("base64")}`;
  }
  if (g.mode === "image" && !images.front) throw new Falha(410, "As fotos dessa geração não estão mais guardadas.");
  return disparar(u, { mode: g.mode, prompt: g.prompt || "", images, texture: g.texture !== false, qualidade: g.qualidade || "rapida", nome: g.nome, origem: id });
}

async function apagarArquivos(id, g) {
  const paths = [g.glbPath, g.previewPath, ...Object.values(g.entradas || {})].filter(Boolean);
  await Promise.all(paths.map((p) => bucket.file(p).delete({ ignoreNotFound: true })));
}

async function apagar(id, u) {
  const { ref, g } = await minha(id, u);
  await apagarArquivos(id, g);
  await ref.delete();
  return { ok: true };
}

async function renomear(id, nome, u) {
  const { ref } = await minha(id, u);
  const n = String(nome ?? "").trim().slice(0, 80);
  await ref.update({ nome: n || null, updatedAt: FieldValue.serverTimestamp() });
  return { ok: true, nome: n || null };
}

const PREFS = { texturaPadrao: "boolean", modoPadrao: ["text", "image"] };
async function salvarPrefs(prefs, u) {
  const limpo = {};
  for (const [k, tipo] of Object.entries(PREFS)) {
    const v = prefs?.[k];
    if (Array.isArray(tipo) ? tipo.includes(v) : typeof v === tipo) limpo[k] = v;
  }
  await db.collection("usuarios").doc(u.uid).set({ prefs: limpo, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  return { ok: true, prefs: limpo };
}

async function perfil(u) {
  const [usado, doc] = await Promise.all([uso(u.uid), db.collection("usuarios").doc(u.uid).get()]);
  return { uso: usado, prefs: doc.exists ? doc.data().prefs || {} : {}, ultra: temUltra() };
}

// Excluir a conta pede login feito há menos de 5 minutos, como o próprio Firebase exige para ações sensíveis.
async function apagarConta(u) {
  if (Date.now() / 1000 - u.auth_time > 300)
    throw new Falha(401, "Por segurança, entre de novo na sua conta e repita a exclusão.");
  for (;;) {
    const q = await db.collection("geracoes").where("uid", "==", u.uid).limit(100).get();
    if (q.empty) break;
    await Promise.all(q.docs.map((d) => apagarArquivos(d.id, d.data())));
    const lote = db.batch(); q.docs.forEach((d) => lote.delete(d.ref)); await lote.commit();
  }
  await db.collection("usuarios").doc(u.uid).delete();
  await admin.auth().deleteUser(u.uid);
  return { ok: true };
}

async function consultar(id, u) {
  const { ref, g } = await minha(id, u);
  if (!FINAL.includes(g.status)) {
    const s = await runpod(`/status/${g.runpodJob}`, {}, g.qualidade || "rapida");
    const out = s.output ?? null;
    const upd = { status: s.status, updatedAt: FieldValue.serverTimestamp() };
    if (typeof out === "string") upd.progress = out;
    if (s.status === "COMPLETED" && out?.error) { upd.status = "FAILED"; upd.error = out.error; }
    else if (s.status === "COMPLETED") upd.result = out;
    else if (FINAL.includes(s.status)) upd.error = s.error || "A geração falhou na GPU.";
    await ref.update(upd);
    Object.assign(g, upd);
  }
  const resp = {
    id, status: g.status, progress: g.progress || null, error: g.error || null, nome: g.nome || null,
    mode: g.mode, prompt: g.prompt, views: g.views, result: g.result || null,
  };
  if (g.status === "COMPLETED") {
    resp.glb_url = await signed(g.glbPath, "read");
    if (g.previewPath) resp.preview_url = await signed(g.previewPath, "read");
  }
  return resp;
}

async function listar(u, antes) {
  let q = db.collection("geracoes").where("uid", "==", u.uid).orderBy("createdAt", "desc");
  if (Number(antes) > 0) q = q.startAfter(Timestamp.fromMillis(Number(antes)));
  const snap = await q.limit(POR_PAGINA + 1).get();
  const docs = snap.docs.slice(0, POR_PAGINA);
  const itens = await Promise.all(docs.map(async (d) => {
    const g = d.data();
    const item = {
      id: d.id, status: g.status, mode: g.mode, prompt: g.prompt, views: g.views, nome: g.nome || null,
      texture: g.texture, qualidade: g.qualidade || "rapida", criado: g.createdAt?.toMillis() || null,
      refazer: g.mode === "text" || !!g.entradas?.front,
    };
    if (g.status === "COMPLETED" && g.previewPath) item.preview_url = await signed(g.previewPath, "read");
    return item;
  }));
  return { itens, mais: snap.docs.length > POR_PAGINA ? itens[itens.length - 1].criado : null };
}

exports.gerar = onRequest(
  { region: "southamerica-east1", secrets: [RUNPOD_API_KEY], cors: true, timeoutSeconds: 120, memory: "512MiB" },
  async (req, res) => {
    try {
      const u = await usuario(req);
      if (!u) return res.status(401).json({ error: "Entre na sua conta para continuar." });
      const body = req.body || {};
      if (req.method === "POST") {
        switch (body.acao || "criar") {
          case "criar": return res.status(202).json(await disparar(u, pedidoDoCorpo(body)));
          case "refazer": return res.status(202).json(await refazer(body.id, u));
          case "renomear": return res.json(await renomear(body.id, body.nome, u));
          case "apagar": return res.json(await apagar(body.id, u));
          case "prefs": return res.json(await salvarPrefs(body.prefs, u));
          case "apagar_conta": return res.json(await apagarConta(u));
          default: throw new Falha(400, "Ação inválida.");
        }
      }
      if (req.method === "GET") {
        if (req.query.perfil) return res.json(await perfil(u));
        if (req.query.lista) return res.json(await listar(u, req.query.antes));
        if (req.query.id) return res.json(await consultar(String(req.query.id), u));
      }
      throw new Falha(400, "Rota inválida.");
    } catch (e) {
      if (e instanceof Falha) return res.status(e.status).json({ error: e.message });
      console.error(e);
      return res.status(500).json({ error: "Erro interno ao falar com a GPU." });
    }
  }
);
