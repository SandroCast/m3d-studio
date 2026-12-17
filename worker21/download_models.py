"""Baixa os pesos do Hunyuan3D-2.1 para o disco da RunPod (network volume) na primeira partida.

Usa o mesmo disco do worker rápido: os pesos do 2.1 ficam ao lado dos do 2.0, e o
gerador de imagem por texto (HunyuanDiT) já baixado por ele é reaproveitado pelo cache do Hugging Face.
Nas partidas seguintes o snapshot_download só confere o que falta.
"""
import os
import time

BASE = "/runpod-volume" if os.path.isdir("/runpod-volume") else "/models"
HY = f"{BASE}/hy3dgen"
os.environ.setdefault("HF_HOME", f"{BASE}/hf")
os.environ.setdefault("U2NET_HOME", f"{BASE}/u2net")
# O hy3dshape procura primeiro em HY3DGEN_MODELS/<repo>/<subpasta> antes de ir ao Hugging Face
os.environ.setdefault("HY3DGEN_MODELS", HY)

from huggingface_hub import snapshot_download  # noqa: E402

_t = time.time()

# Forma (dit + vae) no layout do hy3dshape
snapshot_download(
    "tencent/Hunyuan3D-2.1",
    local_dir=f"{HY}/tencent/Hunyuan3D-2.1",
    allow_patterns=["hunyuan3d-dit-v2-1/*", "hunyuan3d-vae-v2-1/*"],
)
# Textura PBR: o hy3dpaint carrega pelo cache do Hugging Face (HF_HOME)
snapshot_download("tencent/Hunyuan3D-2.1", allow_patterns=["hunyuan3d-paintpbr-v2-1/*"])
# DINOv2 usado pela textura: só o .safetensors (o .bin é cópia dos mesmos pesos)
snapshot_download("facebook/dinov2-giant", ignore_patterns=["*.bin", "*.msgpack", "*.h5"])
# Texto para imagem (já baixado pelo worker rápido; aqui só confere)
snapshot_download("Tencent-Hunyuan/HunyuanDiT-v1.1-Diffusers-Distilled")

from rembg import new_session  # noqa: E402

new_session()
print(f"pesos do 2.1 prontos em {BASE} ({time.time() - _t:.0f}s)", flush=True)
