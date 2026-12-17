"""Baixa os pesos para o disco da RunPod (network volume) na primeira partida.

Nas partidas seguintes os arquivos já estão no disco e o snapshot_download só confere o que falta.
Sem disco montado, cai para /models (baixa a cada partida a frio).

Só baixa o que o worker usa (~36 GB): os repositórios têm cópias .ckpt e .bin
dos mesmos pesos que dobrariam o tamanho.
"""
import os
import time

BASE = "/runpod-volume" if os.path.isdir("/runpod-volume") else "/models"
HY = f"{BASE}/hy3dgen"
os.environ.setdefault("HF_HOME", f"{BASE}/hf")
os.environ.setdefault("U2NET_HOME", f"{BASE}/u2net")
# O hy3dgen procura primeiro em HY3DGEN_MODELS/<repo>/<subpasta> antes de ir ao Hugging Face
os.environ.setdefault("HY3DGEN_MODELS", HY)

from huggingface_hub import snapshot_download  # noqa: E402

_t = time.time()

shape = os.environ.get("SHAPE_SUBFOLDER", "hunyuan3d-dit-v2-0-turbo")
mv = os.environ.get("MV_SUBFOLDER", "hunyuan3d-dit-v2-mv-turbo")
sem_copias = ["*.ckpt", "*/unet/*.bin"]

snapshot_download(
    "tencent/Hunyuan3D-2",
    local_dir=f"{HY}/tencent/Hunyuan3D-2",
    allow_patterns=[f"{shape}/*", "hunyuan3d-vae-v2-0-turbo/*",
                    "hunyuan3d-delight-v2-0/*", "hunyuan3d-paint-v2-0-turbo/*"],
    ignore_patterns=sem_copias,
)
snapshot_download(
    "tencent/Hunyuan3D-2mv",
    local_dir=f"{HY}/tencent/Hunyuan3D-2mv",
    allow_patterns=[f"{mv}/*"],
    ignore_patterns=sem_copias,
)
snapshot_download("Tencent-Hunyuan/HunyuanDiT-v1.1-Diffusers-Distilled")

from rembg import new_session  # noqa: E402  (baixa o u2net.onnx)
new_session()
print(f"pesos prontos em {BASE} ({time.time() - _t:.0f}s)")
