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
  <img src="docs/conexoes-full.jpg" width="220" alt="Conexões e estado da sincronização">
  <img src="docs/diagnostico.jpg" width="220" alt="Diagnóstico da persistência">
</p>

```
npm install
npm run dev      # http://localhost:3000
npm test         # 61 testes das fórmulas, parsers, Apple Health e sync
npm run build    # build de produção
```

---

## 1. Como o relógio se conecta (o ponto importante)

Vamos ser diretos: **a Xiaomi não publica API para o Mi Fitness**, e no iPhone **não existe Health Connect**. Mas existe um caminho automático que funciona de verdade — passando pelo **Apple Health**.

```
Redmi Watch 5  →  Mi Fitness  →  Apple Health  →  Health Auto Export  →  Pulso
                 (Bluetooth)     (HealthKit)      (HTTP a cada 1h)      (/api/health)
```

O Mi Fitness escreve no Apple Health. O app **Health Auto Export** lê o HealthKit e envia o JSON por HTTP. Você configura uma vez e não digita mais nada.

### Por que não sincroniza "direto"

O navegador no iOS não acessa Bluetooth de wearables nem o banco do Mi Fitness. Um PWA roda em sandbox — não há como ler outro app. O Apple Health é o único hub oficial que o iOS expõe, e é por ele que os dados saem.

### Os três caminhos, em ordem de preferência

| Caminho | Automação | Quando usar |
| --- | --- | --- |
| **Apple Health** → `POST /api/health` | Total, a cada 1h | Dia a dia |
| **Atalho do iOS** → `POST /api/ingest` | Semi (1 toque) | O que o Health não tem, como zonas de FC |
| **CSV** | Manual, em lote | Semear meses de histórico |

---

## 2. Apple Health — configuração (o caminho automático)

### 2.1 Pré-requisito: Mi Fitness escrevendo no Health

No app **Mi Fitness**, abra *Perfil → Configurações → Apple Health* (o nome varia um pouco entre versões) e autorize a sincronização de passos, sono, frequência cardíaca e energia. Depois abra o app **Saúde** do iPhone e confirme que os dados aparecem em *Explorar*.

> Se o Mi Fitness não tiver essa opção na sua versão, a alternativa é o **Atalho do iOS** (seção 3) ou a ponte via Android.

### 2.2 Instalar o Health Auto Export

Baixe o **Health Auto Export** na App Store (gratuito para configurar). Ao abrir, permita o acesso às métricas:

- `step_count`, `active_energy`, `heart_rate_variability`, `resting_heart_rate`
- `sleep_analysis`, `respiratory_rate`, `oxygen_saturation`
- `apple_sleeping_wrist_temperature` (opcional, melhora a recuperação)

### 2.3 Criar a automação de métricas

No app: **Export → Automated → New Automation**

| Campo | Valor |
| --- | --- |
| Nome | `Pulso — métricas` |
| Automation Type | **REST API** |
| URL | `https://SEU-APP.vercel.app/api/health` |
| HTTP Header | `Authorization` = `Bearer SEU_TOKEN` |
| Export Format | **JSON** |
| Export Version | **Version 2** |
| Summarize Data | **On** (recomendado) |
| Date Range | **Since Last Sync** |
| Sync Frequency | a cada **1 hora** |
| Enabled | **On** |

### 2.4 Criar a automação de treinos

O app exporta **um tipo de dado por automação**. Crie uma segunda, com os mesmos dados de conexão, mas:

| Campo | Valor |
| --- | --- |
| Nome | `Pulso — treinos` |
| Data Type | **Workouts** |
| Include Workout Metrics | **On** (traz a série de FC, que vira zonas) |

### 2.5 Trazer o histórico

Em cada automação, use **Manual Upload** com um intervalo de datas (por exemplo, os últimos 6 meses). O Pulso mescla sem duplicar treinos e sem apagar o que já existe.

### 2.6 O que o Pulso faz com cada métrica

| Métrica do Health | Vira no Pulso |
| --- | --- |
| `step_count` | Passos do dia |
| `sleep_analysis` | Duração, etapas e nota de sono |
| `heart_rate_variability` | HRV (base da recuperação) |
| `resting_heart_rate` | FC de repouso |
| `oxygen_saturation`, `respiratory_rate` | SpO₂ e respiração |
| `apple_sleeping_wrist_temperature` | Desvio de temperatura (calculado sobre sua base) |
| `active_energy` | Calorias ativas e esforço do dia |
| `workouts` | Treinos, com FC e distância |
| `heartRateData` do treino | Minutos por zona de FC → esforço exato |

Métricas não reconhecidas são listadas na resposta da API (`metricsIgnored`), não quebram nada.

### 2.7 Saber se está funcionando

A sincronização roda em segundo plano e é invisível — se ela quebrar, você só
nota quando o painel mostra números velhos. Por isso o Pulso acompanha cada
automação separadamente:

- **Conexões** mostra o estado de *Métricas*, *Treinos* e *Manual*, cada um com
  quando foi o último envio e o que chegou.
- **Hoje** mostra um aviso no topo e o ponto do cabeçalho muda de cor quando
  algum envio atrasa.

As regras: até 8h desde o último envio = em dia; até 36h = atrasado; acima
disso = parado. O estado exibido é sempre o **pior** entre as automações — uma
automação parada não fica escondida porque a outra está funcionando.

### Limites honestos do iOS

- O iPhone precisa estar **desbloqueado** quando o app lê o Health.
- O iOS **não garante** a hora exata das execuções em segundo plano — na prática os dados chegam algumas vezes por dia.
- Mantenha o **Background App Refresh** ligado e o **Modo de Pouca Energia** desligado.

---

## 3. Atalho do iOS (para o que o Health não tem)

Zonas de FC por dia e minutos em cada faixa não existem como métrica do Health. Para isso, um Atalho envia direto ao Pulso.

1. Abra o app, vá em **Conexões** e gere um **token** (copie na hora).
2. **Atalhos → +** → adicione **Pedir entrada** (tipo Número) para cada valor.
3. Adicione **Obter conteúdo de URL**:
   - URL: `https://SEU-APP.vercel.app/api/ingest`
   - Método: **POST**
   - Cabeçalho: `Authorization` = `Bearer SEU_TOKEN`
   - Corpo: **JSON**

```json
{
  "z1": 12, "z2": 25, "z3": 18, "z4": 6, "z5": 0
}
```

4. Em **Automação → Hora do dia** (07:30), rode o atalho.

## 4. A API

Dois endpoints de escrita, ambos autenticados por token:

| Endpoint | Recebe |
| --- | --- |
| `POST /api/health` | JSON do **Health Auto Export** (Apple Health) |
| `POST /api/ingest` | JSON simples, do Atalho do iOS ou de qualquer script |

### 4.1 `/api/health` (Apple Health)

```bash
curl -X POST https://SEU-APP.vercel.app/api/health \
  -H "Authorization: Bearer SEU_TOKEN" \
  -H "Content-Type: application/json" \
  -d @export.json
```

Resposta:

```json
{
  "ok": true,
  "days": 1,
  "dates": ["2026-12-01"],
  "activitiesAdded": 2,
  "metricsSeen": ["step_count", "sleep_analysis", "heart_rate_variability"],
  "metricsIgnored": ["flights_climbed"],
  "warnings": []
}
```

`GET /api/health` devolve um exemplo de payload aceito — útil para testar antes de configurar o app.

### 4.2 `/api/ingest` (manual)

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

## 5. Importar CSV

Aceita a exportação do Mi Fitness (ZIP com vários CSVs — importe um por vez), Google Fit e planilhas próprias. O importador reconhece colunas em português e inglês e ignora unidades nos cabeçalhos:

```csv
Data;Passos;Sono (min);HRV;FC de repouso
20/11/2026;8200;445;62;54
21/11/2026;5100;380;58;56
```

Colunas reconhecidas: `data`, `passos`, `sono`/`sleep_minutes`, `profundo`, `rem`, `leve`, `acordado`, `eficiência`, `hrv`, `fc_repouso`, `calorias`, `estresse`, `spo2`.

Linhas do mesmo dia são somadas quando o valor é aditivo (passos) e preservadas quando é instantâneo (HRV).

---

## 6. Deploy na Vercel

### 6.1 Subir o código

```bash
git init
git add .
git commit -m "Pulso: painel de recuperação"
git branch -M main
git remote add origin https://github.com/SEU-USUARIO/pulso.git
git push -u origin main
```

Na Vercel: **Add New → Project → importe o repositório**. O framework é detectado sozinho; não precisa configurar nada.

### 6.2 Persistência (obrigatório na Vercel)

O disco da Vercel é **somente leitura** e as funções são efêmeras. Sem banco, o Pulso cai no modo memória e você perde os dados entre requisições. Leva dois minutos:

1. No painel do projeto: **Storage → Create Database → Upstash Redis** (plano gratuito serve).
2. **Connect** ao projeto. A Vercel injeta `KV_REST_API_URL` e `KV_REST_API_TOKEN`.
3. **Redeploy**. Em **Conexões** o selo muda para **nuvem**.

O app detecta sozinho: Redis → arquivo local → memória. Você não precisa mexer em código.

### 6.3 Confirmar que o Upstash está funcionando

O selo "nuvem" na tela de Conexões só prova que as variáveis existem — não que
o banco responde. Para testar de verdade, abra:

```
https://SEU-APP.vercel.app/diagnostico
```

(ou `GET /api/diagnostico`, que devolve o mesmo em JSON)

O diagnóstico faz uma conexão real, grava uma chave temporária, lê de volta e
apaga. Três verificações: **Conexão**, **Escrita e leitura** e **Dados do Pulso**.

| O que aparece | Significado | O que fazer |
| --- | --- | --- |
| Tudo verde | Persistindo | Nada |
| "Memória temporária" | Nenhuma variável | Conecte o Upstash e refaça o deploy |
| "TCP — o Pulso usa REST" | Conectou pelo tipo errado | Copie a URL/token da aba **REST API** da Upstash |
| "O banco recusou a autenticação (401)" | Token errado ou rotacionado | Gere/copie o token de novo e refaça o deploy |
| "A URL do Redis não existe" | URL inválida | Confira `KV_REST_API_URL` |

**Atenção ao nome das variáveis.** O Pulso usa a API REST:

- ✅ `KV_REST_API_URL` + `KV_REST_API_TOKEN`
- ✅ `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`
- ❌ `KV_URL` / `REDIS_URL` — são conexão TCP, não servem

A integração da Vercel normalmente injeta as variáveis certas. Se você criou o
banco direto no painel da Upstash, copie os valores da aba **REST API** (não da
aba *Connect*).

**Variáveis novas só valem em deploys novos** — sempre faça Redeploy depois de
alterar.

### 6.4 Instalar no iPhone

1. Abra a URL no **Safari** (precisa ser Safari; Chrome no iOS não instala PWA).
2. **Compartilhar** → **Adicionar à Tela de Início**.
3. Abra pelo ícone: roda em tela cheia, sem barra de endereço, e o service worker guarda as telas para consulta offline.

### 6.5 Segurança

O Pulso não tem login: a URL é pública para leitura e os tokens protegem a escrita. Para um app pessoal isso costuma bastar. Se quiser fechar de vez:

- Vercel → Settings → **Deployment Protection** → *Password Protection*; ou
- Vercel → Settings → **Firewall** → bloqueie por país/IP.

---

## 7. Como as notas são calculadas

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

## 8. Estrutura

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
  api/health/           POST do Health Auto Export (Apple Health)
  api/ingest/           POST manual, autenticado por token
  api/export/           backup JSON
  api/diagnostico/      teste real da persistência (Redis)
  diagnostico/          mesma verificação em tela
  manifest.ts           manifesto do PWA
  actions.ts            Server Actions (tudo que grava)
components/             UI, gráficos SVG, formulários
lib/
  types.ts              modelo de dados
  metrics.ts            fórmulas (esforço, recuperação, sono, zonas)
  data.ts               visão de tela, linha de base, insights, plano
  store.ts              Redis → arquivo → memória
  ingest.ts             normalização de payloads
  health.ts             parser do Apple Health (Health Auto Export)
  sync.ts               regra de saúde da sincronização (compartilhada)
  csv.ts                parser e reconhecimento de colunas
  seed.ts               dados de demonstração determinísticos
  date.ts               datas por fuso, sem armadilha de UTC
tests/                  61 testes (node:test, sem dependências)
public/sw.js            service worker (offline de leitura)
scripts/generate-icons.mjs  gera os ícones do PWA sem bibliotecas
```

## 9. Comandos

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Servidor de desenvolvimento |
| `npm run build` | Build de produção |
| `npm start` | Roda o build |
| `npm test` | Testes das fórmulas, ingestão, CSV, Apple Health, sync e storage |
| `npm run lint` | Checagem de tipos |
| `npm run icons` | Regenera os ícones em `public/icons` |

## 10. Variáveis de ambiente

Nenhuma é obrigatória para rodar local.

| Variável | Para que serve |
| --- | --- |
| `KV_REST_API_URL` / `KV_REST_API_TOKEN` | Upstash Redis (injetadas pela Vercel) |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Mesma coisa, nomes alternativos |
| `PULSO_DATA_FILE` | Caminho do JSON local (padrão `.data/pulso.json`) |
| `PULSO_REDIS_KEY` | Chave no Redis (padrão `pulso:db:v1`) |

---

Feito para uso pessoal. Sem login, sem telemetria, sem dependência de serviço de terceiros além do banco que você escolher.
