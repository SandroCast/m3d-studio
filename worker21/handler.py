"""
Worker "Ultra realista" do M3D Studio para RunPod Serverless: Hunyuan3D-2.1.

Mesmo contrato do worker rápido (../worker/handler.py): recebe texto ou fotos, gera a malha
com o Hunyuan3D-2.1, pinta a textura PBR (cor, metal e rugosidade) e envia o .glb para a URL assinada.

Entrada (job["input"]):
  mode:          "text" | "image"
  prompt:        texto (mode=text)
  images:        {"front": dataURL|base64, "left": ..., "back": ..., "right": ...}  (mode=image; front obrigatória)
                 A forma usa a frente; a textura usa todas as vistas enviadas.
  texture:       bool, padrão True
  steps:         passos de difusão da forma, padrão 50
  octree:        resolução da malha, padrão 512
  max_faces:     limite de faces da malha sem textura, padrão 200000 (com textura o 2.1 refaz a malha)
  seed:          int, padrão 1234
  upload_url:    URL assinada (PUT) do Cloud Storage (Firebase) para o .glb
  preview_url:   opcional, URL assinada (PUT) para a imagem usada (modo texto)
"""
import base64
import faulthandler
import io
import os
import sys
import tempfile
import threading
import time
import traceback
import types

# Se o processo morrer por sinal (falha nativa), imprime a pilha no log
faulthandler.enable()

# Baixa os pesos para o disco da RunPod (só na primeira vez) e aponta HF_HOME/U2NET_HOME para lá
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import download_models  # noqa: E402,F401

HY21 = "/opt/hy21"
for p in (f"{HY21}/hy3dpaint", f"{HY21}/hy3dshape", HY21):
    sys.path.insert(0, p)
# O hy3dpaint importa o Blender (bpy) só para converter OBJ em GLB; a conversão aqui é feita com o
# pygltflib (convert_utils), então um módulo vazio basta e evita instalar o Blender.
sys.modules.setdefault("bpy", types.ModuleType("bpy"))

import requests  # noqa: E402
import runpod  # noqa: E402
import torch  # noqa: E402
import trimesh  # noqa: E402
from PIL import Image  # noqa: E402

try:
    from torchvision_fix import apply_fix

    apply_fix()
except Exception:
    traceback.print_exc()

from hy3dshape.pipelines import Hunyuan3DDiTFlowMatchingPipeline  # noqa: E402
from hy3dshape.postprocessors import DegenerateFaceRemover, FaceReducer, FloaterRemover  # noqa: E402
from hy3dshape.rembg import BackgroundRemover  # noqa: E402

VIEWS = ("front", "left", "back", "right")
# Placa com menos de 40 GB (ex.: 24 GB) não comporta forma (10 GB) + textura (21 GB) juntas:
# a forma vai para a RAM enquanto a textura pinta, e volta depois.
VRAM_GB = torch.cuda.get_device_properties(0).total_memory / 1e9
ALTERNAR = VRAM_GB < 40
print(f"GPU {torch.cuda.get_device_name(0)} com {VRAM_GB:.0f} GB; alternar forma/textura: {ALTERNAR}", flush=True)
PAINT_VIEWS = int(os.environ.get("PAINT_VIEWS", "6"))  # 6 a 9 vistas pintadas
PAINT_RES = int(os.environ.get("PAINT_RES", "512"))  # 512 ou 768


def mem() -> str:
    """RAM do processo e VRAM em uso, para achar onde a partida estoura memória."""
    rss = next((ln.split()[1] for ln in open("/proc/self/status") if ln.startswith("VmRSS")), "0")
    return f"RAM {int(rss) / 1e6:.1f} GB, VRAM {torch.cuda.memory_allocated() / 1e9:.1f} GB"


def _vigia():
    """Enquanto um modelo carrega, registra RAM/VRAM a cada 5 s."""
    while True:
        _carregando.wait()
        print(f"[memória] {mem()}", flush=True)
        time.sleep(5)


_carregando = threading.Event()
_carregando.set()
threading.Thread(target=_vigia, daemon=True).start()

t0 = time.time()
rembg = BackgroundRemover()
shape = Hunyuan3DDiTFlowMatchingPipeline.from_pretrained("tencent/Hunyuan3D-2.1")
clean_floaters, clean_degenerate, reduce_faces = FloaterRemover(), DegenerateFaceRemover(), FaceReducer()
print(f"forma 2.1 carregada em {time.time() - t0:.1f}s ({mem()})", flush=True)
_carregando.clear()

_paint = None
_t2i = None


def carregar(nome, fn):
    print(f"carregando {nome} ({mem()})", flush=True)
    _carregando.set()
    try:
        obj = fn()
    finally:
        _carregando.clear()
    print(f"{nome} carregado ({mem()})", flush=True)
    return obj


def get_paint():
    """Textura PBR do 2.1: carrega no primeiro pedido com textura."""
    global _paint
    if _paint is None:
        def _load():
            # O diffusers copia só o modules.py do modelo para o cache de módulos; os vizinhos que
            # ele importa (attn_processor.py, model.py) precisam estar lá também.
            import shutil
            from diffusers.utils.constants import HF_MODULES_CACHE

            destino = os.path.join(HF_MODULES_CACHE, "diffusers_modules", "local")
            os.makedirs(destino, exist_ok=True)
            for nome in ("attn_processor.py", "model.py"):
                shutil.copy(f"{HY21}/hy3dpaint/hunyuanpaintpbr/unet/{nome}", os.path.join(destino, nome))
            for pasta in (os.path.dirname(destino), destino):
                open(os.path.join(pasta, "__init__.py"), "a").close()

            from textureGenPipeline import Hunyuan3DPaintConfig, Hunyuan3DPaintPipeline
            import textureGenPipeline

            # O remesh oficial reduz faces com trimesh + open3d (não instalado); aqui usa o pymeshlab
            textureGenPipeline.remesh_mesh = remesh_pymeshlab

            conf = Hunyuan3DPaintConfig(PAINT_VIEWS, PAINT_RES)
            conf.realesrgan_ckpt_path = f"{HY21}/hy3dpaint/ckpt/RealESRGAN_x4plus.pth"
            conf.multiview_cfg_path = f"{HY21}/hy3dpaint/cfgs/hunyuan-paint-pbr.yaml"
            conf.custom_pipeline = f"{HY21}/hy3dpaint/hunyuanpaintpbr"
            return Hunyuan3DPaintPipeline(conf)

        _paint = carregar("textura 2.1", _load)
    return _paint


POS_TXT = ",白色背景,3D风格,最佳质量"
NEG_TXT = ("文本,特写,裁剪,出框,最差质量,低质量,JPEG伪影,PGLY,重复,病态,残缺,多余的手指,变异的手,画得不好的手,"
           "画得不好的脸,变异,畸形,模糊,脱水,糟糕的解剖学,糟糕的比例,多余的肢体,克隆的脸,毁容,恶心的比例,畸形的肢体,"
           "缺失的手臂,缺失的腿,额外的手臂,额外的腿,融合的手指,手指太多,长脖子")


def get_t2i():
    """Texto para imagem (HunyuanDiT, o mesmo do worker rápido): carrega no primeiro pedido por texto."""
    global _t2i
    if _t2i is None:
        def _load():
            from diffusers import HunyuanDiTPipeline

            return HunyuanDiTPipeline.from_pretrained(
                "Tencent-Hunyuan/HunyuanDiT-v1.1-Diffusers-Distilled", torch_dtype=torch.float16
            ).to("cuda")

        _t2i = carregar("texto-para-imagem", _load)
    return _t2i


def texto_para_imagem(prompt: str, seed: int) -> Image.Image:
    g = torch.Generator(device="cuda").manual_seed(seed)
    return get_t2i()(prompt=prompt[:60] + POS_TXT, negative_prompt=NEG_TXT, num_inference_steps=25,
                     width=1024, height=1024, generator=g).images[0]


def preparar(img: Image.Image, lado: int = 1024, margem: float = 0.08) -> Image.Image:
    """Foto já sem fundo (RGBA): apaga pedaços soltos (marcas d'água, restos de fundo), recorta justo
    na figura e amplia num quadrado de `lado` px com margem, para a forma ver o máximo de detalhe."""
    import numpy as np
    from scipy import ndimage

    a = np.array(img)
    alfa = a[..., 3] > 127
    rot, n = ndimage.label(alfa)
    if n > 1:
        areas = ndimage.sum(alfa, rot, range(1, n + 1))
        manter = np.isin(rot, 1 + np.flatnonzero(areas >= 0.02 * areas.max()))
        a[~manter] = 0
        alfa = manter
    ys, xs = np.nonzero(alfa)
    if len(xs) == 0:
        return img
    fig = Image.fromarray(a).crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
    escala = lado * (1 - 2 * margem) / max(fig.size)
    fig = fig.resize((max(1, round(fig.width * escala)), max(1, round(fig.height * escala))), Image.LANCZOS)
    tela = Image.new("RGBA", (lado, lado), (0, 0, 0, 0))
    tela.paste(fig, ((lado - fig.width) // 2, (lado - fig.height) // 2), fig)
    return tela


def decode_image(data: str) -> Image.Image:
    if "," in data[:100]:
        data = data.split(",", 1)[1]
    img = Image.open(io.BytesIO(base64.b64decode(data))).convert("RGBA")
    # Fotos sem transparência passam pelo recorte de fundo
    if img.getextrema()[3][0] == 255:
        img = rembg(img.convert("RGB"))
    try:
        return preparar(img)
    except Exception:
        traceback.print_exc()
        return img


def limpar_malha(mesh, max_faces: int):
    """Remove pedaços soltos e faces ruins e limita as faces; usa só o trimesh se o pymeshlab falhar."""
    try:
        mesh = clean_floaters(mesh)
        mesh = clean_degenerate(mesh)
        return reduce_faces(mesh, max_facenum=max_faces)
    except Exception as e:
        print(f"pymeshlab falhou ({e}); limpando com trimesh", flush=True)
    partes = mesh.split(only_watertight=False)
    if len(partes) > 1:
        maior = max(len(p.faces) for p in partes)
        mesh = trimesh.util.concatenate([p for p in partes if len(p.faces) >= 0.01 * maior])
    mesh.update_faces(mesh.nondegenerate_faces())
    mesh.remove_unreferenced_vertices()
    return mesh


def remesh_pymeshlab(entrada: str, saida: str, alvo: int = int(os.environ.get("PAINT_FACES", "100000"))):
    """Mesmo papel do remesh_mesh do 2.1: malha única com no máximo `alvo` faces, salva em `saida`."""
    import pymeshlab

    ms = pymeshlab.MeshSet()
    ms.load_new_mesh(entrada, load_in_a_single_layer=True) if entrada.endswith(".glb") else ms.load_new_mesh(entrada)
    if ms.current_mesh().face_number() > alvo:
        ms.meshing_decimation_quadric_edge_collapse(targetfacenum=alvo, preservenormal=True, preservetopology=True)
    tmp = saida.rsplit(".", 1)[0] + "_remesh.obj"
    ms.save_current_mesh(tmp, save_textures=False)
    trimesh.load(tmp, force="mesh").export(saida)


def com_normais_suaves(glb: str) -> bytes:
    """O GLB do 2.1 sai sem normais, e os visualizadores desenham cada triângulo chapado (facetas,
    "buracos"). Calcula normais suaves, iguais dos dois lados das costuras da textura."""
    import numpy as np

    cena = trimesh.load(glb, process=False)
    for g in cena.geometry.values():
        unido = trimesh.Trimesh(g.vertices, g.faces, process=False)
        unido.merge_vertices(merge_tex=True, merge_norm=True, digits_vertex=5)
        # vértice original -> vértice unido (mesma posição)
        _, idx = trimesh.proximity.ProximityQuery(unido).vertex(g.vertices)
        g.vertex_normals = np.asarray(unido.vertex_normals)[idx]
    return cena.export(file_type="glb", include_normals=True)


def pintar(mesh, refs, pasta: str) -> bytes:
    """Pinta a textura PBR e devolve o .glb; se várias vistas falharem, tenta só com a frente."""
    from convert_utils import create_glb_with_pbr_materials

    branca = os.path.join(pasta, "branca.glb")
    alvo = int(os.environ.get("PAINT_FACES", "100000"))
    if len(mesh.faces) > alvo:  # limite de faces da malha que recebe a textura
        try:
            mesh = reduce_faces(mesh, max_facenum=alvo)
        except Exception:
            traceback.print_exc()
    mesh.export(branca)
    obj = os.path.join(pasta, "pintada.obj")
    paint = get_paint()
    try:
        paint(mesh_path=branca, image_path=refs if len(refs) > 1 else refs[0], output_mesh_path=obj, save_glb=False)
    except Exception:
        if len(refs) == 1:
            raise
        traceback.print_exc()
        print("textura com várias vistas falhou; tentando só com a frente", flush=True)
        torch.cuda.empty_cache()
        paint(mesh_path=branca, image_path=refs[0], output_mesh_path=obj, save_glb=False)
    glb = os.path.join(pasta, "pintada.glb")
    create_glb_with_pbr_materials(obj, {
        "albedo": obj.replace(".obj", ".jpg"),
        "metallic": obj.replace(".obj", "_metallic.jpg"),
        "roughness": obj.replace(".obj", "_roughness.jpg"),
    }, glb)
    return com_normais_suaves(glb)


def put(url: str, data: bytes, ctype: str):
    # URL assinada (V4) do Cloud Storage: o Content-Type precisa ser o mesmo usado na assinatura
    r = requests.put(url, data=data, headers={"Content-Type": ctype}, timeout=180)
    r.raise_for_status()


def handler(job):
    inp = job.get("input") or {}
    mode = inp.get("mode", "image")
    texture = bool(inp.get("texture", True))
    steps = int(inp.get("steps", 50))
    octree = int(inp.get("octree", 512))
    max_faces = int(inp.get("max_faces", 200000))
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
        preview = texto_para_imagem(prompt, seed)
        views = {"front": rembg(preview.convert("RGB"))}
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
    mesh = shape(image=views["front"], num_inference_steps=steps, octree_resolution=octree,
                 num_chunks=20000, generator=gen, output_type="trimesh")[0]
    mesh = limpar_malha(mesh, max_faces)
    timings["forma"] = round(time.time() - t, 1)

    with tempfile.TemporaryDirectory() as pasta:
        if texture:
            t = time.time()
            runpod.serverless.progress_update(job, "Pintando a textura")
            refs = [views["front"]] + [v for k, v in views.items() if k != "front"]
            if ALTERNAR:
                shape.to("cpu")
                torch.cuda.empty_cache()
            try:
                glb = pintar(mesh, refs, pasta)
            finally:
                if ALTERNAR:
                    torch.cuda.empty_cache()
                    shape.to("cuda")
            timings["textura"] = round(time.time() - t, 1)
            final = trimesh.load(io.BytesIO(glb), file_type="glb", force="mesh")
        else:
            glb = mesh.export(file_type="glb")
            final = mesh

    t = time.time()
    put(upload_url, glb, "model/gltf-binary")
    if preview is not None and inp.get("preview_url"):
        buf = io.BytesIO()
        preview.convert("RGB").save(buf, "JPEG", quality=88)
        put(inp["preview_url"], buf.getvalue(), "image/jpeg")
    timings["envio"] = round(time.time() - t, 1)

    return {
        "ok": True,
        "modelo": "Hunyuan3D-2.1",
        "faces": int(len(final.faces)),
        "vertices": int(len(final.vertices)),
        "views": list(views.keys()),
        "bytes": len(glb),
        "timings": timings,
    }


if __name__ == "__main__":
    runpod.serverless.start({"handler": handler})
