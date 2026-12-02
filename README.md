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
  <img src="docs/atalho.jpg" width="220" alt="Automação gratuita com Atalhos">
</p>

```
npm install
npm run dev      # http://localhost:3000
npm test         # 72 testes das fórmulas, parsers, Apple Health e sync
npm run build    # build de produção
```

---

## 1. Como o relógio se conecta (o ponto importante)

Vamos ser diretos: **a Xiaomi não publica API para o Mi Fitness**, e no iPhone **não existe Health Connect**. Mas existe um caminho automático que funciona de verdade — passando pelo **Apple Health**.

```
Redmi Watch 5  →  Mi Fitness  →  Apple Health  →  Health Auto Export  →  Pulso
                 (Bluetooth)     (HealthKit)      (HTTP a cada 1h)      /api/health
                                       │
                                       └──── export.xml ────────────→  /importar
                                            (histórico completo)
```

Confirmei no seu export real: o **Mi Fitness escreve no Apple Health** (7.234
registros, desde dezembro de 2025). A partir daí existem dois caminhos, e eles
se complementam.

### Por que não sincroniza "direto"

O navegador no iOS não acessa Bluetooth de wearables nem o banco do Mi Fitness. Um PWA roda em sandbox — não há como ler outro app. O Apple Health é o único hub oficial que o iOS expõe, e é por ele que os dados saem.

### Os caminhos, em ordem de preferência

| Caminho | Automação | Traz | Custo |
| --- | --- | --- | --- |
| **`export.xml`** → `/importar` | Uma vez | Anos de histórico | Grátis |
| **Atalhos nativo** → `POST /api/ingest` | Diária | Dia a dia, **com HRV** | Grátis |
| **Health Auto Export** → `POST /api/health` | A cada hora | Dia a dia, **com HRV** | US$ 6,99/ano |
| **CSV** | Manual | Planilhas próprias | Grátis |

Você **não** precisa exportar toda vida. O `export.xml` é só o ponto de partida:
traz o histórico de uma vez e nunca mais é necessário.

**Comece pelo `export.xml`** (seção 3): é imediato e traz o histórico inteiro.
Depois escolha **um** caminho para o dia a dia — o atalho gratuito (seção 4) ou
o Health Auto Export (seção 2). Os dois trazem HRV e FC de repouso, que o
`export.xml` não tem.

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

## 3. Importar `export.xml` (histórico completo, uma vez)

O próprio iPhone gera um arquivo com **anos de histórico**. É o jeito mais
rápido de começar — e não depende de nenhum app de terceiros.

### Como pegar o arquivo

1. **Saúde** → toque na sua foto (canto superior direito)
2. Role até o fim → **Exportar Todos os Dados de Saúde**
3. Salve o ZIP, descompacte e localize `export.xml`
4. No Pulso: **Conexões → Importar export.xml**

> Use o `export.xml`. O `export_cda.xml` é outro formato (HL7), clínico.

### O arquivo é processado no seu navegador

Um export típico tem 40–60 MB. O Pulso lê e soma **no cliente**, em blocos, e
envia ao servidor apenas o resumo por dia (alguns KB). Os dados brutos de saúde
nunca saem do seu dispositivo.

Testado com um arquivo real de 48,8 MB: 122.495 registros, 910 dias, ~6 s.

### O que esse arquivo traz — e o que não traz

| Dado | Situação |
| --- | --- |
| Passos, distância, energia ativa/basal | Completo |
| Frequência cardíaca (série horária) | Completo |
| Sono | Só **tempo na cama** (o Mi Fitness não manda as fases) |
| Treinos | Completo (duração, kcal, distância) |
| Peso, altura, ano de nascimento | Completo |
| **HRV, FC de repouso, SpO₂, temperatura** | **Ausentes** |

Isso muda o cálculo, e o app é explícito sobre isso:

- A **FC de repouso** é *estimada* como a média das leituras mais baixas do dia.
- A **recuperação** usa FC de repouso + sono, e redistribui o peso que seria da
  HRV (que não existe). Sem isso, `hrv = 0` derrubaria a nota para o piso todo dia.
- A **nota de sono** ignora a composição (profundo/REM) quando a fonte não
  registra as fases — em vez de punir "0% de profundo".

### Duas armadilhas que o importador já resolve

**Contagem dupla de passos.** 59 dias do export real têm passos do iPhone *e* do
Mi Fitness. Somar tudo inflaria o total. A regra: soma dentro de cada fonte,
depois usa o **maior** valor entre as fontes.

**Energia inflada do Mi Fitness.** Ele declara "energia ativa" com valores ~10×
maiores que os da Apple (chega a 1 kcal por passo, quando o normal é 0,03–0,07 —
fisicamente impossível). Um dia de 1.300 passos viraria esforço máximo. O Pulso
prioriza as medições de hardware Apple e só usa as outras quando não há
alternativa.

### Quer HRV de verdade?

O export nativo não traz. Para ter HRV, FC de repouso, SpO₂ e temperatura
contínuos, use o **Health Auto Export** (seção 2) — ele lê essas métricas direto
do HealthKit. Os dois caminhos se complementam: o `export.xml` traz o histórico,
o Health Auto Export mantém o dia a dia atualizado.

---

## 4. Automação gratuita com Atalhos (sem app de terceiros)

O app **Atalhos** do iOS tem a ação nativa **Localizar Amostras de Saúde**, que
lê o Apple Health direto. Com ela você monta uma automação diária sem pagar nada
e sem depender de nenhum app externo.

### Antes de começar

Em **Saúde → seu perfil → Apps e Serviços → Atalhos**, ligue
*Acesso a Dados de Saúde*. Sem isso o atalho não encontra nenhuma amostra.

### O atalho

Para cada métrica, o padrão é sempre o mesmo:
`Localizar Amostras de Saúde` → `Calcular Estatísticas` → `Definir Variável`.

| Métrica | Tipo no Atalhos | Período | Estatística | Variável |
| --- | --- | --- | --- | --- |
| Passos | Contagem de Passos | Hoje | Soma | `passos` |
| FC de repouso | Frequência Cardíaca de Repouso | Últimas 24h | Média | `fcRepouso` |
| HRV | Variabilidade da Frequência Cardíaca | Últimas 24h | Média | `hrv` |
| Energia ativa | Energia Ativa | Hoje | Soma | `energia` |
| Sono | Análise de Sono | Desde ontem 18:00 | Soma da *Duração* | `sono` |

O sono é o mais chato: filtre as amostras cujo valor seja **Dormindo** antes de
somar a duração. Se preferir, pule — o resto do painel funciona sem ele.

### O envio

Ação **Obter Conteúdo de URL**:

- Método: `POST`
- URL: `https://SEU-APP.vercel.app/api/ingest`
- Cabeçalho: `Authorization` = `Bearer SEU_TOKEN` (gere em Conexões)
- Corpo: **JSON**

```json
{
  "steps": "passos",
  "hrv": "hrv",
  "resting_hr": "fcRepouso",
  "active_calories": "energia",
  "sleep_minutes": "sono"
}
```

Troque cada `"nome"` pela variável correspondente. Pule as linhas do que não
coletou — campos ausentes são preservados.

### Rodar sozinho

**Atalhos → Automação → + → Hora do Dia** (07:30, diariamente) → *Executar
Atalho* → escolha o seu. **Desligue "Perguntar Antes de Executar"** — é isso que
faz rodar sem você tocar em nada.

### Quanto custa cada caminho

| Caminho | Custo | Montagem | Automação |
| --- | --- | --- | --- |
| **Atalhos nativo** | Grátis | ~10 ações | Sim |
| **Health Auto Export · Basic** | US$ 2,99 único | Menos | Via Atalhos |
| **Health Auto Export · Premium** | US$ 6,99/ano ou US$ 24,99 vitalício | Nenhuma | Nativa, a cada hora |

O Health Auto Export tem 7 dias gratuitos; depois, exportar exige um dos planos.
O Premium é o único que envia **sem** montar atalho.

### Limites honestos

- O iPhone precisa estar **desbloqueado** quando o atalho rodar.
- Automações de horário **não têm hora garantida** — o iOS pode atrasar.
- Confira em **Conexões**: o card de sincronização mostra o último envio de cada
  fonte e avisa quando algo para.

---

## 5. A API

Dois endpoints de escrita, ambos autenticados por token:

| Endpoint | Recebe |
| --- | --- |
| `POST /api/health` | JSON do **Health Auto Export** (Apple Health) |
| `POST /api/ingest` | JSON simples, do Atalho do iOS ou de qualquer script |

### 5.1 `/api/health` (Apple Health)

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

### 5.2 `/api/ingest` (manual)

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

## 6. Importar CSV

Aceita a exportação do Mi Fitness (ZIP com vários CSVs — importe um por vez), Google Fit e planilhas próprias. O importador reconhece colunas em português e inglês e ignora unidades nos cabeçalhos:

```csv
Data;Passos;Sono (min);HRV;FC de repouso
20/11/2026;8200;445;62;54
21/11/2026;5100;380;58;56
```

Colunas reconhecidas: `data`, `passos`, `sono`/`sleep_minutes`, `profundo`, `rem`, `leve`, `acordado`, `eficiência`, `hrv`, `fc_repouso`, `calorias`, `estresse`, `spo2`.

Linhas do mesmo dia são somadas quando o valor é aditivo (passos) e preservadas quando é instantâneo (HRV).

---

## 7. Deploy na Vercel

### 7.1 Subir o código

```bash
git init
git add .
git commit -m "Pulso: painel de recuperação"
git branch -M main
git remote add origin https://github.com/SEU-USUARIO/pulso.git
git push -u origin main
```

Na Vercel: **Add New → Project → importe o repositório**. O framework é detectado sozinho; não precisa configurar nada.

### 7.2 Persistência (obrigatório na Vercel)

O disco da Vercel é **somente leitura** e as funções são efêmeras. Sem banco, o Pulso cai no modo memória e você perde os dados entre requisições. Leva dois minutos:

1. No painel do projeto: **Storage → Create Database → Upstash Redis** (plano gratuito serve).
2. **Connect** ao projeto. A Vercel injeta `KV_REST_API_URL` e `KV_REST_API_TOKEN`.
3. **Redeploy**. Em **Conexões** o selo muda para **nuvem**.

O app detecta sozinho: Redis → arquivo local → memória. Você não precisa mexer em código.

### 7.3 Confirmar que o Upstash está funcionando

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

### 7.4 Instalar no iPhone

1. Abra a URL no **Safari** (precisa ser Safari; Chrome no iOS não instala PWA).
2. **Compartilhar** → **Adicionar à Tela de Início**.
3. Abra pelo ícone: roda em tela cheia, sem barra de endereço, e o service worker guarda as telas para consulta offline.

### 7.5 Segurança

O Pulso não tem login: a URL é pública para leitura e os tokens protegem a escrita. Para um app pessoal isso costuma bastar. Se quiser fechar de vez:

- Vercel → Settings → **Deployment Protection** → *Password Protection*; ou
- Vercel → Settings → **Firewall** → bloqueie por país/IP.

---

## 8. Como as notas são calculadas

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

## 9. Estrutura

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
  importar/             importação do export.xml (lê no navegador)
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
  health.ts             parser do JSON do Health Auto Export
  apple-health-xml.ts   parser do export.xml nativo (processado no navegador)
  sync.ts               regra de saúde da sincronização (compartilhada)
  csv.ts                parser e reconhecimento de colunas
  seed.ts               dados de demonstração determinísticos
  date.ts               datas por fuso, sem armadilha de UTC
tests/                  72 testes (node:test, sem dependências)
public/sw.js            service worker (offline de leitura)
scripts/generate-icons.mjs  gera os ícones do PWA sem bibliotecas
```

## 10. Comandos

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Servidor de desenvolvimento |
| `npm run build` | Build de produção |
| `npm start` | Roda o build |
| `npm test` | Testes das fórmulas, parsers (CSV, JSON e XML), sync e storage |
| `npm run lint` | Checagem de tipos |
| `npm run icons` | Regenera os ícones em `public/icons` |

## 11. Variáveis de ambiente

Nenhuma é obrigatória para rodar local.

| Variável | Para que serve |
| --- | --- |
| `KV_REST_API_URL` / `KV_REST_API_TOKEN` | Upstash Redis (injetadas pela Vercel) |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Mesma coisa, nomes alternativos |
| `PULSO_DATA_FILE` | Caminho do JSON local (padrão `.data/pulso.json`) |
| `PULSO_REDIS_KEY` | Chave no Redis (padrão `pulso:db:v1`) |

---

Feito para uso pessoal. Sem login, sem telemetria, sem dependência de serviço de terceiros além do banco que você escolher.
