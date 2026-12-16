"""Baixa os pesos para o disco da RunPod (network volume) na primeira partida.

Nas partidas seguintes os arquivos já estão no disco e o snapshot_download só confere o cache.
Sem disco montado, cai para /models (baixa a cada partida a frio).
"""
import os

BASE = "/runpod-volume" if os.path.isdir("/runpod-volume") else "/models"
os.environ.setdefault("HF_HOME", f"{BASE}/hf")
os.environ.setdefault("U2NET_HOME", f"{BASE}/u2net")
import time

from huggingface_hub import snapshot_download

_t = time.time()

shape = os.environ.get("SHAPE_SUBFOLDER", "hunyuan3d-dit-v2-0-turbo")
mv = os.environ.get("MV_SUBFOLDER", "hunyuan3d-dit-v2-mv-turbo")

snapshot_download("tencent/Hunyuan3D-2", allow_patterns=[f"{shape}/*"])
snapshot_download("tencent/Hunyuan3D-2mv", allow_patterns=[f"{mv}/*"])
snapshot_download("tencent/Hunyuan3D-2", allow_patterns=["hunyuan3d-delight-v2-0/*"])
snapshot_download("tencent/Hunyuan3D-2", allow_patterns=["hunyuan3d-paint-v2-0-turbo/*"])
snapshot_download("Tencent-Hunyuan/HunyuanDiT-v1.1-Diffusers-Distilled")

from rembg import new_session  # baixa o u2net.onnx
new_session()
print(f"pesos prontos em {BASE} ({time.time() - _t:.0f}s)")
