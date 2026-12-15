// M3D Studio: recebe o pedido do site, dispara o worker no RunPod e acompanha o resultado.
// Segredo:   firebase functions:secrets:set RUNPOD_API_KEY
// Parâmetro: RUNPOD_ENDPOINT_ID (perguntado no deploy, ou em functions/.env)
const { onRequest } = require("firebase-functions/v2/https");
const { defineSecret, defineString, defineInt } = require("firebase-functions/params");
const admin = require("firebase-admin");

admin.initializeApp();
const db = admin.firestore();
const bucket = admin.storage().bucket();

const RUNPOD_API_KEY = defineSecret("RUNPOD_API_KEY");
const RUNPOD_ENDPOINT_ID = defineString("RUNPOD_ENDPOINT_ID");
const LIMITE_POR_HORA = defineInt("LIMITE_POR_HORA", { default: 10 });

const VIEWS = ["front", "left", "back", "right"];
const FINAL = ["COMPLETED", "FAILED", "CANCELLED", "TIMED_OUT"];
const GLB = "model/gltf-binary";

async function runpod(path, init = {}) {
  const r = await fetch(`https://api.runpod.ai/v2/${RUNPOD_ENDPOINT_ID.value()}${path}`, {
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

async function criar(req, res) {
  const body = req.body || {};
  const mode = body.mode === "text" ? "text" : "image";
  const prompt = String(body.prompt ?? "").trim().slice(0, 300);
  const images = {};
  if (mode === "text" && !prompt) return res.status(400).json({ error: "Escreva o que você quer modelar." });
  if (mode === "image") {
    for (const v of VIEWS) {
      const d = body.images?.[v];
      if (typeof d !== "string" || !d) continue;
      if (d.length > 6_000_000) return res.status(413).json({ error: `A foto "${v}" passou de 4 MB.` });
      images[v] = d;
    }
    if (!images.front) return res.status(400).json({ error: "Envie pelo menos a foto de frente." });
  }

  const ip = String(req.headers["x-forwarded-for"] || req.ip || "desconhecido").split(",")[0].trim();
  const desde = admin.firestore.Timestamp.fromMillis(Date.now() - 3600_000);
  const recentes = await db.collection("geracoes").where("ip", "==", ip).where("createdAt", ">=", desde).count().get();
  if (recentes.data().count >= LIMITE_POR_HORA.value())
    return res.status(429).json({ error: "Limite de gerações por hora atingido. Tente mais tarde." });

  const ref = db.collection("geracoes").doc();
  const glbPath = `modelos/${ref.id}.glb`;
  const previewPath = mode === "text" ? `modelos/${ref.id}.jpg` : null;
  const texture = body.texture !== false;

  const job = await runpod("/run", {
    method: "POST",
    body: JSON.stringify({
      input: {
        mode, prompt, images, texture,
        seed: Number.isInteger(body.seed) ? body.seed : Math.floor(Math.random() * 1e6),
        upload_url: await signed(glbPath, "write", GLB),
        upload_type: GLB,
        preview_url: previewPath ? await signed(previewPath, "write", "image/jpeg") : undefined,
      },
    }),
  });

  await ref.set({
    mode, prompt: prompt || null, views: Object.keys(images), texture,
    status: job.status || "IN_QUEUE", runpodJob: job.id, glbPath, previewPath, ip,
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });
  return res.status(202).json({ id: ref.id, status: job.status || "IN_QUEUE" });
}

async function consultar(id, res) {
  const ref = db.collection("geracoes").doc(id);
  const snap = await ref.get();
  if (!snap.exists) return res.status(404).json({ error: "Geração não encontrada." });
  const g = snap.data();

  if (!FINAL.includes(g.status)) {
    const s = await runpod(`/status/${g.runpodJob}`);
    const out = s.output ?? null;
    const upd = { status: s.status, updatedAt: admin.firestore.FieldValue.serverTimestamp() };
    if (typeof out === "string") upd.progress = out;
    if (s.status === "COMPLETED" && out?.error) { upd.status = "FAILED"; upd.error = out.error; }
    else if (s.status === "COMPLETED") upd.result = out;
    else if (FINAL.includes(s.status)) upd.error = s.error || "A geração falhou na GPU.";
    await ref.update(upd);
    Object.assign(g, upd);
  }

  const resp = {
    id, status: g.status, progress: g.progress || null, error: g.error || null,
    mode: g.mode, prompt: g.prompt, views: g.views, result: g.result || null,
  };
  if (g.status === "COMPLETED") {
    resp.glb_url = await signed(g.glbPath, "read");
    if (g.previewPath) resp.preview_url = await signed(g.previewPath, "read");
  }
  return res.json(resp);
}

exports.gerar = onRequest(
  { region: "southamerica-east1", secrets: [RUNPOD_API_KEY], cors: true, timeoutSeconds: 60, memory: "512MiB" },
  async (req, res) => {
    try {
      if (req.method === "POST") return await criar(req, res);
      const id = String(req.query.id || "");
      if (req.method === "GET" && /^[A-Za-z0-9]{20}$/.test(id)) return await consultar(id, res);
      return res.status(400).json({ error: "Rota inválida." });
    } catch (e) {
      console.error(e);
      return res.status(500).json({ error: "Erro interno ao falar com a GPU." });
    }
  }
);
