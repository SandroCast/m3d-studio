"""
Worker do M3D Studio para RunPod Serverless.

Recebe um pedido (texto ou fotos), gera a malha 3D com o Hunyuan3D-2,
aplica a textura e envia o .glb para a URL de upload assinada que veio no pedido.

Entrada (job["input"]):
  mode:          "text" | "image"
  prompt:        texto (mode=text)
  images:        {"front": dataURL|base64, "left": ..., "back": ..., "right": ...}  (mode=image; front obrigatória)
  texture:       bool, padrão True
  steps:         passos de difusão da forma, padrão 5 (modelos turbo)
  octree:        resolução da malha, padrão 380
  max_faces:     limite de faces depois da limpeza, padrão 40000
  seed:          int, padrão 1234
  upload_url:    URL assinada (PUT) do Cloud Storage (Firebase) para o .glb
  preview_url:   opcional, URL assinada (PUT) para a imagem usada (útil no modo texto)
"""
import base64
import io
import os
import time
import traceback

# Onde ficam os pesos. Com um disco da RunPod (network volume) ligado ao endpoint, ele aparece em
# /runpod-volume e os pesos vão para lá; sem disco, usa a pasta da própria imagem.
# Precisa vir antes de importar huggingface_hub, que lê HF_HOME na importação.
VOLUME = "/runpod-volume"
BASE = os.path.join(VOLUME, "m3d") if os.path.isdir(VOLUME) else "/models"
os.environ.setdefault("HF_HOME", os.path.join(BASE, "hf"))
os.environ.setdefault("U2NET_HOME", os.path.join(BASE, "u2net"))
print(f"pesos em {os.environ['HF_HOME']}")

if os.environ.get("BAIXAR_NA_PARTIDA", "0") == "1":
    from download_models import baixar
    baixar()  # na primeira vez baixa ~30 GB para o disco; depois só confere

import requests
import runpod
import torch
from PIL import Image

from hy3dgen.rembg import BackgroundRemover
from hy3dgen.shapegen import (
    DegenerateFaceRemover,
    FaceReducer,
    FloaterRemover,
    Hunyuan3DDiTFlowMatchingPipeline,
)
from hy3dgen.texgen import Hunyuan3DPaintPipeline
from hy3dgen.text2image import HunyuanDiTPipeline

SINGLE_SUB = os.environ.get("SHAPE_SUBFOLDER", "hunyuan3d-dit-v2-0-turbo")
MV_SUB = os.environ.get("MV_SUBFOLDER", "hunyuan3d-dit-v2-mv-turbo")
LOW_VRAM = os.environ.get("LOW_VRAM", "1") == "1"
VIEWS = ("front", "left", "back", "right")  # o Hunyuan3D-2mv aceita só estas quatro

t0 = time.time()
rembg = BackgroundRemover()
shape_single = Hunyuan3DDiTFlowMatchingPipeline.from_pretrained(
    "tencent/Hunyuan3D-2", subfolder=SINGLE_SUB, variant="fp16"
)
shape_mv = Hunyuan3DDiTFlowMatchingPipeline.from_pretrained(
    "tencent/Hunyuan3D-2mv", subfolder=MV_SUB, variant="fp16"
)
for p in (shape_single, shape_mv):
    try:
        p.enable_flashvdm()
    except Exception:
        traceback.print_exc()
paint = Hunyuan3DPaintPipeline.from_pretrained("tencent/Hunyuan3D-2")
if LOW_VRAM:
    paint.enable_model_cpu_offload()
t2i = HunyuanDiTPipeline("Tencent-Hunyuan/HunyuanDiT-v1.1-Diffusers-Distilled")
clean_floaters, clean_degenerate, reduce_faces = FloaterRemover(), DegenerateFaceRemover(), FaceReducer()
print(f"modelos carregados em {time.time() - t0:.1f}s")


def decode_image(data: str) -> Image.Image:
    if "," in data[:100]:
        data = data.split(",", 1)[1]
    img = Image.open(io.BytesIO(base64.b64decode(data)))
    img = img.convert("RGBA")
    # Fotos sem transparência passam pelo recorte de fundo
    if img.getextrema()[3][0] == 255:
        img = rembg(img.convert("RGB"))
    return img


def put(url: str, data: bytes, ctype: str):
    # URL assinada (V4) do Cloud Storage: o Content-Type precisa ser o mesmo usado na assinatura
    r = requests.put(url, data=data, headers={"Content-Type": ctype}, timeout=120)
    r.raise_for_status()


def handler(job):
    inp = job.get("input") or {}
    mode = inp.get("mode", "image")
    texture = bool(inp.get("texture", True))
    steps = int(inp.get("steps", 5))
    octree = int(inp.get("octree", 380))
    max_faces = int(inp.get("max_faces", 40000))
    seed = int(inp.get("seed", 1234))
    upload_url = inp.get("upload_url")
    if not upload_url:
        return {"error": "upload_url ausente"}

    timings = {}
    t = time.time()
    preview = None

    if mode == "text":
        prompt = (inp.get("prompt") or "").strip()
        if not prompt:
            return {"error": "prompt vazio"}
        runpod.serverless.progress_update(job, "Criando imagem de referência")
        preview = t2i(prompt, seed=seed)
        front = rembg(preview.convert("RGB"))
        views = {"front": front}
        timings["texto_para_imagem"] = round(time.time() - t, 1)
    else:
        raw = inp.get("images") or {}
        if "front" not in raw:
            return {"error": "a foto de frente é obrigatória"}
        views = {k: decode_image(raw[k]) for k in VIEWS if raw.get(k)}
        timings["preparo"] = round(time.time() - t, 1)

    t = time.time()
    runpod.serverless.progress_update(job, "Gerando a forma")
    gen = torch.manual_seed(seed)
    if len(views) > 1:
        mesh = shape_mv(image=views, num_inference_steps=steps, octree_resolution=octree,
                        num_chunks=20000, generator=gen, output_type="trimesh")[0]
    else:
        mesh = shape_single(image=views["front"], num_inference_steps=steps, octree_resolution=octree,
                            num_chunks=20000, generator=gen, output_type="trimesh")[0]
    mesh = clean_floaters(mesh)
    mesh = clean_degenerate(mesh)
    mesh = reduce_faces(mesh, max_facenum=max_faces)
    timings["forma"] = round(time.time() - t, 1)

    if texture:
        t = time.time()
        runpod.serverless.progress_update(job, "Pintando a textura")
        refs = [views["front"]] + [v for k, v in views.items() if k != "front"]
        mesh = paint(mesh, image=refs)
        timings["textura"] = round(time.time() - t, 1)

    t = time.time()
    glb = mesh.export(file_type="glb")
    put(upload_url, glb, "model/gltf-binary")
    if preview is not None and inp.get("preview_url"):
        buf = io.BytesIO()
        preview.convert("RGB").save(buf, "JPEG", quality=88)
        put(inp["preview_url"], buf.getvalue(), "image/jpeg")
    timings["envio"] = round(time.time() - t, 1)

    return {
        "ok": True,
        "faces": int(len(mesh.faces)),
        "vertices": int(len(mesh.vertices)),
        "views": list(views.keys()),
        "bytes": len(glb),
        "timings": timings,
    }


if __name__ == "__main__":
    runpod.serverless.start({"handler": handler})
