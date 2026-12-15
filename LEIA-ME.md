# M3D Studio

Gera modelos 3D (.glb) a partir de texto ou de fotos (frente obrigatória; esquerda, trás e direita opcionais),
usando o modelo aberto **Hunyuan3D-2** numa GPU sob demanda do **RunPod**. Sem custo de API por geração:
você paga só os segundos de GPU usados.

```
site (web/)  ──►  função "gerar" no Firebase  ──►  RunPod Serverless (worker/)
     ▲              │ Firestore guarda o pedido           │ Hunyuan3D-2 gera forma + textura
     └── .glb ◄── Cloud Storage "modelos/" ◄── upload ───┘
```

## Pastas

| Pasta | O que é |
|---|---|
| `worker/` | Imagem Docker que roda na GPU: `handler.py`, `Dockerfile`, `download_models.py` |
| `firebase/functions/` | Função `gerar`: recebe o pedido, chama o RunPod e devolve o link do .glb |
| `firebase/*.rules`, `firestore.indexes.json` | Regras fechadas (só a função acessa) e índice da coleção `geracoes` |
| `web/` | O site (HTML + JS puro). Configure `config.js` |
| `prototipo.html` | Prévia antiga que roda só no navegador, sem IA |

## Passo a passo

1. **Projeto Firebase:** precisa do plano **Blaze** (pago por uso), porque a função chama o RunPod pela
   internet. Ative Firestore e Storage no console.
2. **Imagem da GPU:** coloque esta pasta num repositório GitHub. No RunPod: *Serverless → New Endpoint →
   GitHub repo*, aponte para a pasta `worker/` (Dockerfile). O build baixa os pesos (~30 GB) uma vez.
   - GPU: 24 GB (RTX 4090 / A5000 / L4) com `LOW_VRAM=1` (padrão). Com 48 GB (L40S / A6000) pode usar `LOW_VRAM=0`.
   - *Min workers* = 0 (só paga quando gera), *Max workers* = 1 para começar, *Idle timeout* ≈ 30 s.
   - *Execution timeout*: 600 s.
3. **Segredo e parâmetros da função** (dentro de `firebase/`):
   ```bash
   firebase use --add
   ```
   ```bash
   firebase functions:secrets:set RUNPOD_API_KEY
   ```
   O `RUNPOD_ENDPOINT_ID` é perguntado no primeiro deploy (ou ponha em `functions/.env`).
   `LIMITE_POR_HORA` (padrão 10) limita gerações por IP.
4. **Permissão para links assinados:** no Google Cloud, dê à conta de serviço padrão do Compute
   (`...-compute@developer.gserviceaccount.com`) o papel **Service Account Token Creator**. Sem isso a
   função não consegue criar os links de upload/download do .glb.
5. **Publicar tudo:**
   ```bash
   cd firebase/functions && npm install && cd ..
   ```
   ```bash
   firebase deploy
   ```
   Isso publica a função, as regras, o índice e o site (Hosting, a partir de `web/`).
6. **Site:** se usar o Firebase Hosting, ponha `apiUrl: "/api/gerar"` em `web/config.js`. Se hospedar em
   outro lugar, use a URL da função que aparece no fim do deploy.

## Entrada do worker (para testar no painel do RunPod)

```json
{ "input": { "mode": "text", "prompt": "caneca de café", "texture": true, "upload_url": "<URL assinada de upload>" } }
```

## Limites conhecidos

- O Hunyuan3D-2mv aceita 4 vistas: frente, esquerda, trás e direita. Cima e baixo ainda não entram no modelo.
- A primeira geração depois de a GPU ficar parada demora mais (partida a frio, carregando ~20 GB de pesos).
- O site não tem login ainda: qualquer pessoa com o link pode gerar (limitado por IP). Adicionar o
  Firebase Authentication é o próximo passo antes de abrir ao público.

## Licença do modelo

Tencent Hunyuan 3D 2.0 Community License: uso comercial permitido, **exceto na União Europeia, Reino Unido
e Coreia do Sul**; acima de 1 milhão de usuários ativos por mês é preciso pedir licença à Tencent; os
resultados não podem ser usados para treinar outros modelos de IA. Um arquivo de exemplo do repositório
cita uma licença "não comercial", o que conflita com o arquivo LICENSE: confirme antes de lançar.
