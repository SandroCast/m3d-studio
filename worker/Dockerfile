# Worker do M3D Studio: Hunyuan3D-2 no RunPod Serverless (GPU de 24 GB ou mais)
FROM pytorch/pytorch:2.5.1-cuda12.4-cudnn9-devel

ENV DEBIAN_FRONTEND=noninteractive \
    PYTHONUNBUFFERED=1 \
    TORCH_CUDA_ARCH_LIST="8.0;8.6;8.9;9.0" \
    SHAPE_SUBFOLDER=hunyuan3d-dit-v2-0-turbo \
    MV_SUBFOLDER=hunyuan3d-dit-v2-mv-turbo \
    LOW_VRAM=1

RUN apt-get update && apt-get install -y --no-install-recommends git libgl1 libglib2.0-0 libopengl0 libglu1-mesa libgomp1 \
    && rm -rf /var/lib/apt/lists/*

# Código aberto do Hunyuan3D-2, fixado num commit conhecido
ARG HY_COMMIT=f8db63096c8282cb27354314d896feba5ba6ff8a
RUN git clone https://github.com/Tencent-Hunyuan/Hunyuan3D-2 /opt/hy3d \
    && cd /opt/hy3d && git checkout $HY_COMMIT
WORKDIR /opt/hy3d
# Versões fixadas: as mais novas do transformers exigem PyTorch 2.6 (a imagem tem o 2.5.1)
RUN pip install --no-cache-dir -r requirements.txt && pip install --no-cache-dir -e . \
    && pip install --no-cache-dir "transformers==4.48.3" "diffusers==0.32.2" "huggingface_hub>=0.27,<1.0" \
       "runpod>=1.7,<2" requests sentencepiece fast_simplification \
    && pip uninstall -y kernels gradio gradio_client
# kernels (trazido pelo transformers novo) quebra o setup.py com o huggingface_hub fixado;
# gradio só serve para a demo do Hunyuan e também pede o hub novo
# Extensões CUDA usadas na textura
RUN cd hy3dgen/texgen/custom_rasterizer && python3 setup.py install \
    && cd ../differentiable_renderer && python3 setup.py install

# Os pesos (~30 GB) não ficam na imagem: ficam no disco da RunPod (network volume, /runpod-volume)
# e são baixados uma vez na primeira partida (veja download_models.py).
COPY download_models.py handler.py /opt/app/

CMD ["python3", "-u", "/opt/app/handler.py"]
