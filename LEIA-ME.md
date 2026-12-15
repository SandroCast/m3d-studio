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
| `firebase/functions/` | Função `gerar`: confere o login, recebe o pedido, chama o RunPod e devolve o link do .glb |
| `firebase/*.rules`, `firestore.indexes.json` | Regras fechadas (só a função acessa) e índice da coleção `geracoes` |
| `web/` | O site (HTML + JS puro, login pelo Firebase Authentication). Configure `config.js` |
| `prototipo.html` | Prévia antiga que roda só no navegador, sem IA |

## Situação do projeto Firebase

Projeto **`m3d-studio-app`** (plano Blaze), já configurado:

- [x] Login com Google e e-mail/senha; `localhost` e os domínios do Hosting autorizados
- [x] App Web criado e `web/config.js` preenchido
- [x] Firestore e Storage em `southamerica-east1`, com regras e índice publicados
- [x] Papel *Service Account Token Creator* na conta de serviço do Compute (links assinados do .glb)
- [ ] Endpoint do RunPod (passo a passo abaixo)
- [ ] Segredo `RUNPOD_API_KEY` e parâmetro `RUNPOD_ENDPOINT_ID`
- [ ] Deploy da função `gerar` e do site (Hosting)

## Passo a passo do RunPod

Site: <https://www.runpod.io> (crie a conta e coloque crédito em *Billing*; a GPU é cobrada por segundo).

1. **Ligar o GitHub:** em *Settings → Connections*, conecte sua conta do GitHub e libere o repositório
   `SandroCast/m3d-studio`.
2. **Criar o endpoint:** *Serverless → New Endpoint → GitHub Repo*, escolha `SandroCast/m3d-studio`,
   branch `master`.
   - *Dockerfile Path*: `worker/Dockerfile`
   - *Build Context*: `worker`
3. **Configurar a GPU:**
   - GPU de **24 GB** (RTX 4090, A5000 ou L4). A variável `LOW_VRAM=1` já vem no Dockerfile.
     Com 48 GB (L40S, A6000) pode pôr `LOW_VRAM=0` em *Environment Variables*.
   - *Active (min) workers* = **0** (só paga quando gera), *Max workers* = **1** para começar.
   - *Idle timeout* ≈ **30 s** e *Execution timeout* = **600 s**.
4. **Esperar o build:** a primeira vez demora (baixa ~30 GB de pesos). Acompanhe em *Builds*; o endpoint
   fica pronto quando aparecer como *Ready*.
5. **Pegar os dois valores:**
   - **Endpoint ID**: aparece no topo da página do endpoint (algo como `abc123xyz`).
   - **Chave da API**: em *Settings → API Keys → Create API Key* (permissão de leitura e escrita).
6. **Gravar a chave no Firebase** (a chave é segredo: rode você mesmo, de qualquer pasta, e cole quando pedir):
   ```bash
   firebase functions:secrets:set RUNPOD_API_KEY --project m3d-studio-app
   ```
7. **Publicar:** coloque o Endpoint ID em `firebase/functions/.env` (`RUNPOD_ENDPOINT_ID=...`, arquivo fora
   do Git) e, dentro de `firebase/`:
   ```bash
   cd functions && npm install && cd ..
   ```
   ```bash
   firebase deploy --only functions,hosting
   ```

Limites por conta (parâmetros da função, em `functions/.env`): `LIMITE_POR_HORA` (padrão 10) e
`LIMITE_POR_MES` (padrão 100).

## O que o site tem

- **Criar:** texto ou até 4 fotos (clique, arrastar ou Ctrl+V; arraste entre quadros para trocar a vista).
- **Menu da conta** (foto/nome no topo): uso da hora e do mês, atalhos, tema automático/claro/escuro e sair.
- **Minhas gerações:** busca, filtro texto/fotos, abrir no visualizador, baixar, gerar de novo, renomear e apagar.
- **Minha conta:** nome, troca de senha por link, uso, preferências (textura e aba inicial) e excluir conta.
  As fotos enviadas ficam guardadas em `entradas/<id>/` para "gerar de novo" e são apagadas junto com o modelo.

## Entrada do worker (para testar no painel do RunPod)

```json
{ "input": { "mode": "text", "prompt": "caneca de café", "texture": true, "upload_url": "<URL assinada de upload>" } }
```

## Limites conhecidos

- O Hunyuan3D-2mv aceita 4 vistas: frente, esquerda, trás e direita. Cima e baixo ainda não entram no modelo.
- A primeira geração depois de a GPU ficar parada demora mais (partida a frio, carregando ~20 GB de pesos).
- Qualquer pessoa pode criar uma conta e gerar até `LIMITE_POR_HORA` modelos por hora. Antes de abrir ao
  público, vale decidir se haverá cota mensal, planos pagos ou lista de convidados.
- Gerações feitas antes do login existir não têm dono (`uid`) e não aparecem na lista de ninguém.

## Licença do modelo

Tencent Hunyuan 3D 2.0 Community License: uso comercial permitido, **exceto na União Europeia, Reino Unido
e Coreia do Sul**; acima de 1 milhão de usuários ativos por mês é preciso pedir licença à Tencent; os
resultados não podem ser usados para treinar outros modelos de IA. Um arquivo de exemplo do repositório
cita uma licença "não comercial", o que conflita com o arquivo LICENSE: confirme antes de lançar.
