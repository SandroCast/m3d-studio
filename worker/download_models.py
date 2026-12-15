"""Baixa os pesos na hora do build da imagem, para a GPU não esperar download a cada partida a frio."""
from huggingface_hub import snapshot_download
import os

shape = os.environ.get("SHAPE_SUBFOLDER", "hunyuan3d-dit-v2-0-turbo")
mv = os.environ.get("MV_SUBFOLDER", "hunyuan3d-dit-v2-mv-turbo")

snapshot_download("tencent/Hunyuan3D-2", allow_patterns=[f"{shape}/*"])
snapshot_download("tencent/Hunyuan3D-2mv", allow_patterns=[f"{mv}/*"])
snapshot_download("tencent/Hunyuan3D-2", allow_patterns=["hunyuan3d-delight-v2-0/*"])
snapshot_download("tencent/Hunyuan3D-2", allow_patterns=["hunyuan3d-paint-v2-0-turbo/*"])
snapshot_download("Tencent-Hunyuan/HunyuanDiT-v1.1-Diffusers-Distilled")

from rembg import new_session  # baixa o u2net.onnx
new_session()
print("pesos baixados")
