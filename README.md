# Pulso

Painel pessoal de **sono, recuperação e esforço** para acompanhar o dia a dia com o Redmi Watch 5 — feito para virar app no iPhone (PWA), sem loja de aplicativos.

Interface em português, tema escuro, anéis no topo (sono, recuperação, esforço, estresse) e um painel por dia.

<p align="center">
  <img src="docs/painel-hoje.jpg" width="220" alt="Painel de hoje">
  <img src="docs/recuperacao.jpg" width="220" alt="Recuperação">
  <img src="docs/sono.jpg" width="220" alt="Sono">
</p>
<p align="center">
  <img src="docs/treinos.jpg" width="220" alt="Treinos">
  <img src="docs/conexoes.jpg" width="220" alt="Conexões">
</p>

```
npm install
npm run dev      # http://localhost:3000
npm test         # 29 testes das fórmulas e dos parsers
npm run build    # build de produção
```

---

## 1. Como o relógio se conecta (o ponto importante)

Vamos ser diretos: **a Xiaomi não publica API para o Mi Fitness**, e no iPhone **não existe Health Connect**. O Redmi Watch 5 conversa por Bluetooth com o app Mi Fitness, que guarda tudo na nuvem da Xiaomi. Não existe um "conectar com a conta" oficial e estável.

Por isso o Pulso não depende de uma única fonte: ele recebe dados por **três caminhos**, todos já implementados.

| Caminho | Como funciona | Quando usar |
| --- | --- | --- |
| **Atalho do iOS** | Um atalho pergunta os números do dia e faz `POST /api/ingest` | Dia a dia, ~30 segundos |
| **CSV** | Importa a exportação do Mi Fitness / planilha própria | Semear meses de histórico |
| **Ponte via Android ou nuvem** | Gadgetbridge pareia o Redmi Watch 5 e um script envia ao Pulso | Quem quer automático |

### Por que não sincroniza sozinho no iPhone

O navegador no iOS não acessa Bluetooth de wearables nem o banco do Mi Fitness. Um PWA roda em sandbox — não há como ler outro app. Qualquer projeto que prometa "sincronizar automático com o Mi Fitness no iPhone" está, na prática, lendo a nuvem da Xiaomi com API não oficial (que quebra sem aviso) ou pedindo um app nativo.

O caminho do Atalho é o único que é **oficial, gratuito e não quebra**.

---

## 2. Atalho do iOS — passo a passo

1. Abra o app, vá em **Conexões** e gere um **token** (copie na hora; ele não aparece de novo).
2. Abra o app **Atalhos** → **+** → novo atalho.
3. Adicione a ação **Pedir entrada** para cada número do dia:
   - Passos, minutos de sono, sono profundo, sono REM, HRV, FC de repouso.
   - Em cada uma, defina *Tipo de entrada* como **Número**.
4. Adicione **Obter conteúdo de URL**:
   - URL: `https://SEU-APP.vercel.app/api/ingest`
   - Método: **POST**
   - Cabeçalhos: `Authorization` = `Bearer SEU_TOKEN`
   - Corpo da requisição: **JSON**, com o conteúdo:

```json
{
  "steps": 8200,
  "sleep_minutes": 445,
  "deep_sleep_minutes": 88,
  "rem_sleep_minutes": 96,
  "hrv": 62,
  "resting_hr": 54
}
```

   > No Atalhos, monte o JSON com as variáveis das perguntas. O mais simples é usar **Dicionário** com as chaves acima e passar o dicionário como corpo.

5. Em **Automação** → **Hora do dia** (07:30) → *Executar atalho*, desligando "Perguntar antes de executar".

**Onde achar os números no Mi Fitness:** Sono mostra duração e etapas; Saúde mostra HRV, FC de repouso e passos. As zonas de FC aparecem no detalhe do treino.

### Enviar zonas de FC (opcional, deixa o esforço exato)

```json
{ "z1": 12, "z2": 25, "z3": 18, "z4": 6, "z5": 0 }
```

Sem zonas, o esforço do dia é estimado pelos passos e o do treino pela FC média.

---

## 3. A API

Um único endpoint de escrita, autenticado por token.

```bash
curl -X POST https://SEU-APP.vercel.app/api/ingest \
  -H "Authorization: Bearer SEU_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "steps": 8200,
    "sleep_minutes": 445,
    "hrv": 62,
    "resting_hr": 54,
    "activities": [
      { "type": "corrida", "durationMinutes": 42, "avgHr": 156, "distanceKm": 7.4 }
    ]
  }'
```

Resposta:

```json
{ "ok": true, "date": "2026-12-01", "updated": ["sono", "recuperação", "esforço", "passos"], "activitiesAdded": 1 }
```

### Regras que valem a pena saber

- **Atualização parcial:** envie só o que você tem. Campos ausentes preservam o valor anterior.
- **Nomes em português ou inglês:** `passos`/`steps`, `sono`/`sleep`, `data`/`date`, `fc_repouso`/`resting_hr`.
- **Números no padrão brasileiro:** `"8.200"` vira 8200, `"7,4"` vira 7.4.
- **Datas:** `2026-12-01`, `01/12/2026` ou timestamp. Sem data, usa "hoje" no seu fuso.
- **Token:** `Authorization: Bearer …`, `X-Pulso-Token: …`, `?token=…` ou `{"token": "…"}`.
- **Backup:** `GET /api/export` baixa todo o banco em JSON.

---

## 4. Importar CSV

Aceita a exportação do Mi Fitness (ZIP com vários CSVs — importe um por vez), Google Fit e planilhas próprias. O importador reconhece colunas em português e inglês e ignora unidades nos cabeçalhos:

```csv
Data;Passos;Sono (min);HRV;FC de repouso
20/11/2026;8200;445;62;54
21/11/2026;5100;380;58;56
```

Colunas reconhecidas: `data`, `passos`, `sono`/`sleep_minutes`, `profundo`, `rem`, `leve`, `acordado`, `eficiência`, `hrv`, `fc_repouso`, `calorias`, `estresse`, `spo2`.

Linhas do mesmo dia são somadas quando o valor é aditivo (passos) e preservadas quando é instantâneo (HRV).

---

## 5. Deploy na Vercel

### 5.1 Subir o código

```bash
git init
git add .
git commit -m "Pulso: painel de recuperação"
git branch -M main
git remote add origin https://github.com/SEU-USUARIO/pulso.git
git push -u origin main
```

Na Vercel: **Add New → Project → importe o repositório**. O framework é detectado sozinho; não precisa configurar nada.

### 5.2 Persistência (obrigatório na Vercel)

O disco da Vercel é **somente leitura** e as funções são efêmeras. Sem banco, o Pulso cai no modo memória e você perde os dados entre requisições. Leva dois minutos:

1. No painel do projeto: **Storage → Create Database → Upstash Redis** (plano gratuito serve).
2. **Connect** ao projeto. A Vercel injeta `KV_REST_API_URL` e `KV_REST_API_TOKEN`.
3. **Redeploy**. Em **Conexões** o selo muda para **nuvem**.

O app detecta sozinho: Redis → arquivo local → memória. Você não precisa mexer em código.

### 5.3 Instalar no iPhone

1. Abra a URL no **Safari** (precisa ser Safari; Chrome no iOS não instala PWA).
2. **Compartilhar** → **Adicionar à Tela de Início**.
3. Abra pelo ícone: roda em tela cheia, sem barra de endereço, e o service worker guarda as telas para consulta offline.

### 5.4 Segurança

O Pulso não tem login: a URL é pública para leitura e os tokens protegem a escrita. Para um app pessoal isso costuma bastar. Se quiser fechar de vez:

- Vercel → Settings → **Deployment Protection** → *Password Protection*; ou
- Vercel → Settings → **Firewall** → bloqueie por país/IP.

---

## 6. Como as notas são calculadas

O Redmi Watch 5 entrega valores brutos (minutos por zona, FC de repouso, HRV, etapas de sono). Ele **não** entrega "recuperação" nem "esforço" no estilo WHOOP. O Pulso calcula os dois com heurísticas determinísticas e documentadas — em `lib/metrics.ts`.

### Esforço (0 a 21)

Cada minuto em zona vale mais quanto mais alta a zona (1×, 1,5×, 2,5×, 4×, 6×). O total ponderado passa por uma curva saturante, então um dia absurdo chega perto de 21 sem estourar.

### Recuperação (0 a 100)

| Fator | Peso | Como é lido |
| --- | --- | --- |
| HRV | 45% | comparado à **sua** média dos últimos 14 dias |
| FC de repouso | 30% | mais baixa que a sua base = melhor |
| Sono | 20% | nota de sono da noite |
| Temperatura da pele | 5% | desvio da sua base |

A comparação é sempre com a sua própria linha de base, nunca com a média da população — isso é o que torna o número útil.

### Sono (0 a 100)

50% duração (8h como referência), 20% eficiência, 30% composição (profundo ≈ 20%, REM ≈ 22%).

### Zonas de FC

Cinco faixas por percentual da FC máxima: Z1 50–60%, Z2 60–70%, Z3 70–80%, Z4 80–90%, Z5 90%+. A FC máxima é a que você informar; sem ela, usamos Tanaka (208 − 0,7 × idade).

> Essas notas são um **guia pessoal de tendência**, não diagnóstico médico. Se um número não fizer sentido, ajuste os pesos em `lib/metrics.ts` — cada fórmula tem o porquê comentado.

---

## 7. Estrutura

```
app/
  page.tsx              painel "Hoje"
  sono/                 etapas, tendência e consistência do sono
  recuperacao/          HRV, FC de repouso e de onde vem a nota
  treinos/              histórico, zonas de FC e esforço
  plano/                metas semanais e ajustes do perfil
  diario/               anotações e humor
  conexoes/             tokens, Atalho, CSV, API, backup
  registrar/            entrada manual do dia
  api/ingest/           POST autenticado por token
  api/export/           backup JSON
  manifest.ts           manifesto do PWA
  actions.ts            Server Actions (tudo que grava)
components/             UI, gráficos SVG, formulários
lib/
  types.ts              modelo de dados
  metrics.ts            fórmulas (esforço, recuperação, sono, zonas)
  data.ts               visão de tela, linha de base, insights, plano
  store.ts              Redis → arquivo → memória
  ingest.ts             normalização de payloads
  csv.ts                parser e reconhecimento de colunas
  seed.ts               dados de demonstração determinísticos
  date.ts               datas por fuso, sem armadilha de UTC
tests/                  29 testes (node:test, sem dependências)
public/sw.js            service worker (offline de leitura)
scripts/generate-icons.mjs  gera os ícones do PWA sem bibliotecas
```

## 8. Comandos

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Servidor de desenvolvimento |
| `npm run build` | Build de produção |
| `npm start` | Roda o build |
| `npm test` | Testes das fórmulas, ingestão e CSV |
| `npm run lint` | Checagem de tipos |
| `npm run icons` | Regenera os ícones em `public/icons` |

## 9. Variáveis de ambiente

Nenhuma é obrigatória para rodar local.

| Variável | Para que serve |
| --- | --- |
| `KV_REST_API_URL` / `KV_REST_API_TOKEN` | Upstash Redis (injetadas pela Vercel) |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Mesma coisa, nomes alternativos |
| `PULSO_DATA_FILE` | Caminho do JSON local (padrão `.data/pulso.json`) |
| `PULSO_REDIS_KEY` | Chave no Redis (padrão `pulso:db:v1`) |

---

Feito para uso pessoal. Sem login, sem telemetria, sem dependência de serviço de terceiros além do banco que você escolher.
