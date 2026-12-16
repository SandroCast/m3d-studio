"""Baixa os pesos dos modelos (cerca de 30 GB) para o cache do Hugging Face (HF_HOME).

Na imagem com os pesos embutidos, roda no build. Na versão com disco da RunPod (network volume),
roda na primeira partida do worker e grava no disco; nas seguintes só confere que já está tudo lá.
"""
import os
import time


def baixar():
    from huggingface_hub import snapshot_download

    shape = os.environ.get("SHAPE_SUBFOLDER", "hunyuan3d-dit-v2-0-turbo")
    mv = os.environ.get("MV_SUBFOLDER", "hunyuan3d-dit-v2-mv-turbo")
    t = time.time()
    snapshot_download("tencent/Hunyuan3D-2", allow_patterns=[f"{shape}/*"])
    snapshot_download("tencent/Hunyuan3D-2mv", allow_patterns=[f"{mv}/*"])
    snapshot_download("tencent/Hunyuan3D-2", allow_patterns=["hunyuan3d-delight-v2-0/*"])
    snapshot_download("tencent/Hunyuan3D-2", allow_patterns=["hunyuan3d-paint-v2-0-turbo/*"])
    snapshot_download("Tencent-Hunyuan/HunyuanDiT-v1.1-Diffusers-Distilled")

    from rembg import new_session  # baixa o u2net.onnx
    new_session()
    print(f"pesos prontos em {os.environ.get('HF_HOME')} ({time.time() - t:.0f}s)")


if __name__ == "__main__":
    baixar()
