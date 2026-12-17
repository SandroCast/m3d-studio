"""Baixa os pesos para o disco da RunPod (network volume) na primeira partida.

Nas partidas seguintes os arquivos já estão no disco e o snapshot_download só confere o que falta.
Sem disco montado, cai para /models (baixa a cada partida a frio).

Só baixa o que o worker usa (~40 GB): os repositórios têm cópias .ckpt e .safetensors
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
# O unet da textura precisa do .bin (o .safetensors do repositório não tem os pesos de ip-adapter)
sem_copias = ["*.ckpt", "hunyuan3d-paint-v2-0-turbo/unet/*.safetensors"]

snapshot_download(
    "tencent/Hunyuan3D-2",
    local_dir=f"{HY}/tencent/Hunyuan3D-2",
    allow_patterns=[f"{shape}/*", "hunyuan3d-vae-v2-0-turbo/*",
                    "hunyuan3d-delight-v2-0/*", "hunyuan3d-paint-v2-0-turbo/*"],
    ignore_patterns=sem_copias,
)
# Apaga o .safetensors incompleto do unet da textura, se uma versão anterior baixou
_sobra = f"{HY}/tencent/Hunyuan3D-2/hunyuan3d-paint-v2-0-turbo/unet/diffusion_pytorch_model.safetensors"
if os.path.exists(_sobra):
    os.remove(_sobra)

snapshot_download(
    "tencent/Hunyuan3D-2mv",
    local_dir=f"{HY}/tencent/Hunyuan3D-2mv",
    allow_patterns=[f"{mv}/*"],
    ignore_patterns=sem_copias,
)
snapshot_download("Tencent-Hunyuan/HunyuanDiT-v1.1-Diffusers-Distilled")

# O loader do unet da textura (modules.py, que vem junto com os pesos) só lê o
# diffusion_pytorch_model.bin (7,3 GB, fp32). Não baixamos esse .bin: ensina o loader a ler
# o .safetensors (3,7 GB, fp16, mesmos pesos) quando o .bin não existe.
import glob  # noqa: E402

ANTES = "unet_ckpt = torch.load(unet_ckpt_path, map_location='cpu', weights_only=True)"
DEPOIS = (
    "unet_ckpt = (torch.load(unet_ckpt_path, map_location='cpu', weights_only=True) "
    "if os.path.exists(unet_ckpt_path) else __import__('safetensors.torch', fromlist=['load_file'])"
    ".load_file(os.path.join(pretrained_model_name_or_path, 'diffusion_pytorch_model.safetensors')))"
)
for f in (glob.glob(f"{HY}/**/modules.py", recursive=True)
          + glob.glob(f"{os.environ['HF_HOME']}/modules/**/modules.py", recursive=True)
          + glob.glob("/opt/hy3d/hy3dgen/texgen/**/modules.py", recursive=True)):
    txt = open(f, encoding="utf-8").read()
    if ANTES in txt:
        open(f, "w", encoding="utf-8").write(txt.replace(ANTES, DEPOIS))
        print("loader do unet ajustado:", f)

from rembg import new_session  # noqa: E402  (baixa o u2net.onnx)
new_session()
print(f"pesos prontos em {BASE} ({time.time() - _t:.0f}s)")
