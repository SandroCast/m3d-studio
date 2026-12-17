# Worker "Ultra realista" do M3D Studio: Hunyuan3D-2.1 (forma + textura PBR) no RunPod Serverless.
# Precisa de GPU de 48 GB (forma ~10 GB + textura ~21 GB). O worker rápido (Hunyuan3D-2) fica em ../worker.
FROM pytorch/pytorch:2.5.1-cuda12.4-cudnn9-devel

ENV DEBIAN_FRONTEND=noninteractive \
    PYTHONUNBUFFERED=1 \
    TORCH_CUDA_ARCH_LIST="8.0;8.6;8.9;9.0" \
    PYOPENGL_PLATFORM=egl

RUN apt-get update && apt-get install -y --no-install-recommends git wget build-essential \
       libgl1 libglib2.0-0 libopengl0 libglu1-mesa libgomp1 libegl1 libxrender1 \
    && rm -rf /var/lib/apt/lists/*

# Código aberto do Hunyuan3D-2.1, fixado num commit conhecido
ARG HY_COMMIT=82920d643c0dc2f7bfd7255f45f62d386edfe60c
RUN git clone https://github.com/Tencent-Hunyuan/Hunyuan3D-2.1 /opt/hy21 \
    && cd /opt/hy21 && git checkout $HY_COMMIT \
    # A textura só aceita uma foto de referência por causa de um if; com isto aceita a lista de vistas
    && sed -i 's/        elif isinstance(image_path, Image.Image):/        else:/' hy3dpaint/textureGenPipeline.py
WORKDIR /opt/hy21

# Só o que a geração usa (o requirements.txt oficial traz gradio, bpy, deepspeed etc., que não cabem no build).
# Versões fixadas como no requirements.txt do Hunyuan3D-2.1.
RUN pip install --no-cache-dir \
       "numpy<2" transformers==4.46.0 diffusers==0.30.0 accelerate==1.1.1 pytorch-lightning==1.9.5 \
       huggingface-hub==0.30.2 safetensors==0.4.4 einops==0.8.0 omegaconf==2.3.0 pyyaml configargparse \
       opencv-python-headless==4.10.0.84 imageio==2.36.0 scikit-image==0.24.0 scipy \
       rembg==2.0.65 onnxruntime==1.16.3 realesrgan==0.3.0 \
       trimesh==4.4.7 pymeshlab==2022.2.post3 pygltflib==1.16.3 xatlas==0.0.9 \
       timm torchdiffeq peft tqdm psutil pybind11==2.13.4 ninja sentencepiece \
       "runpod>=1.7,<2" requests \
    && pip install --no-cache-dir --no-build-isolation basicsr==1.4.2

# Extensões compiladas da textura
RUN cd hy3dpaint/custom_rasterizer && pip install --no-cache-dir --no-build-isolation . \
    && cd ../DifferentiableRenderer && bash compile_mesh_painter.sh \
    && mkdir -p /opt/hy21/hy3dpaint/ckpt \
    && wget -q https://github.com/xinntao/Real-ESRGAN/releases/download/v0.1.0/RealESRGAN_x4plus.pth -P /opt/hy21/hy3dpaint/ckpt

# Os pesos (~20 GB) ficam no disco da RunPod (network volume, /runpod-volume), baixados na primeira partida.
COPY download_models.py handler.py /opt/app/

CMD ["python3", "-u", "/opt/app/handler.py"]
