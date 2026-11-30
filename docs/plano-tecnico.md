# Nexo Assist — Plano técnico (v2, simplificado)

Referências: [arquitetura.md](arquitetura.md), telas em [prototipo/](prototipo/).

## 1. Stack

| Camada | Escolha | Motivo |
|---|---|---|
| Monorepo | pnpm workspaces (3 pacotes) | `pnpm dev` único |
| Linguagem | TypeScript `strict`, `noUncheckedIndexedAccess` | exigência + menos bugs |
| Web | Next.js 15 (App Router, Node runtime), Tailwind, Radix, lucide | fidelidade ao protótipo |
| Fontes | Inter (UI) + serif nos títulos do login | Tela 1 |
| Agent | Mastra Agent com saída estruturada, sem memória/storage próprios | preferência do PRD |
| Modelo | Claude Haiku (padrão), trocável no `.env` | rápido, barato |
| Validação | Zod nas fronteiras | contratos únicos |
| Banco | SQLite (better-sqlite3, WAL) + Drizzle | zero instalação, persiste |
| Legado | Hono + SQLite próprio | separado do agent |
| Testes | Vitest; Playwright em 3 fluxos | regras + ponta a ponta |
| Qualidade | ESLint (+ boundaries), Prettier, `tsc`, GitHub Actions, gitleaks | CI simples |

## 2. Dados

### Atendimento (`apps/web`)

```
usuarios(id, nome, email UNIQUE, area, papel: funcionario|analista, nivel: N1|N2|null, senha_alterada_em)
equipamentos(id, usuario_id, tipo, modelo, sistema)
sessoes(id, usuario_id, criada_em, expira_em, manter, mensagens)      -- contador de 30
conversas(id, funcionario_id UNIQUE, versao, estado JSON, turno_pendente, atualizada_em)
eventos(id, conversa_id, versao, tipo, dados JSON, ator JSON, criado_em)   -- linha do tempo
artigos(id, titulo, corpo, aplica_a JSON)
```

`estado` guarda: atendimento (agent | aguardando_analista | analista_atendendo | encerrada),
episódio e seu status, rascunho aberto, pendência, nota do analista, transferência (motivo, nível,
prazo, confiança), chamados tocados.

`eventos` é a linha do tempo: mensagens, etiquetas de progresso, propostas, decisões e rejeições,
mudanças de atendimento. É dela que saem o chat, o histórico do console e o painel de decisão.

### Legado (`services/tickets`)

```
chamados(numero PK, tipo, dono_id, titulo, descricao, categoria, subcategoria, prioridade,
         afetados, status, aberto_em, atualizado_em, resolvido_em)
atualizacoes(id, numero, autor, texto, criado_em)
idempotencia(chave PK, resposta JSON)
```

## 3. Contratos

**Entradas da interface:** `Mensagem{texto}` e `Clique{acao, ...}` (confirmar, editar, cancelar,
resposta rápida, selecionar chamado, falar com analista), todas com `clienteId`.

**Proposta do modelo (Zod):**
```ts
{
  entendeu: {
    intencao, resumo,
    dados: Array<{ campo, valor, evidencia: string | null }>,   // trecho exato da conversa
    incertos: string[]
  },
  descartes: Array<{ o_que, motivo }>,                           // artigos, chamados, ações
  sinais:   { confianca: number, motivo: string },
  acao:     Responder | ProporRascunho | ConfirmarRascunho | CancelarRascunho | Transferir | ForaDeEscopo,
  resposta: string,            // usado só se a ação for aceita
  pendencia?: string
}
```

**Console:** `Assumir`, `Devolver{nota}`, `Encerrar{resolverChamado}`, `MensagemAnalista{texto}`.

**Kernel:** `decide(estado, entrada | proposta, agora) → { estado, eventos, regras, correcoes, contrafactuais } | { rejeicao }`.

**Registro de Decisão** (um por turno, evento `DecisaoRegistrada`):
```ts
{
  turno, versaoPrompt, modelo,
  entendeu,                         // da proposta, com evidência verificada ou "suposição"
  consultou: Array<{ etapa, resumo, ms }>,
  descartes,
  decidiu: { acao, regras: RegraId[] },
  correcoes: Array<{ proposto, aplicado, regra }>,
  seguranca: { valor, componentes: Array<{ rotulo, delta }> },
  contrafactuais: Array<{ se, entao }>,
  custo: { tokensEntrada, tokensSaida, cacheados, usd }, latencia: Record<etapa, ms>,
  origem: Record<item, "IA" | "Regra">
}
```

## 4. Domínio

- **Prioridade:** impacto (pessoa | equipe | empresa) × urgência (sem prazo | tem alternativa |
  compromisso hoje | parado) → Crítica / Alta / Média / Baixa (Anexo A).
- **Prazo:** Crítica 1 h corrida; Alta 4 h úteis; Média 3 dias úteis; Baixa 5 dias úteis.
  Seg–sex, 8h–18h, `America/Sao_Paulo`, feriados configuráveis.
- **Vencido**, **duplicidade**, **reabertura ≤ 7 dias**, **confiança composta**, **transferência
  obrigatória**: regras em [arquitetura.md](arquitetura.md#regras-de-atendimento).

## 5. API (`apps/web/app/api`)

| Rota | Quem | Função |
|---|---|---|
| `POST/DELETE /api/sessao` | todos | login (e-mail do seed, qualquer senha) / sair |
| `GET /api/conversa` | funcionário | estado + linha do tempo |
| `POST /api/entradas` | funcionário | mensagem ou clique → 202 |
| `GET /api/stream?desde=N` | dono ou analista | SSE da linha do tempo |
| `GET /api/console/conversas` | analista | lista com filtros e busca |
| `GET /api/console/conversas/:id` | analista | histórico + chamados do funcionário |
| `POST /api/console/conversas/:id` | analista | assumir, devolver, encerrar, mensagem |
| `POST /api/presenca` | todos | disponível/ausente, digitando (em memória) |
| `GET /api/saude`, `GET /api/metricas` | público | "Assistente online" e números do login |
| `POST /api/demo/restaurar` | analista | reancora o seed (`DEMO=true`) |

Nenhuma rota aceita id de funcionário no corpo; o dono vem da sessão.

## 6. Legado (`services/tickets`)

- `GET /chamados?dono=`, `GET /chamados/:numero?dono=`, `POST /chamados`, `PATCH /chamados/:numero`,
  `POST /chamados/:numero/reabrir`, `POST /chamados/:numero/transferir`.
- Escrita exige `Idempotency-Key`; todas exigem `X-Service-Token`.
- Falhas configuráveis (`FALHA_TAXA`, `FALHA_DURACAO_MS`) e latência aleatória.
- Chamado de outro dono → 404 igual ao inexistente.
- Cliente: timeout 3 s, 3 tentativas (300/900/2000 ms + jitter).

## 7. Agent

- Instruções fixas + central de ajuda inteira no início do prompt (cache de prompt).
- Depois: perfil, equipamentos, chamados, candidatos, rascunho, pendência, nota, últimas 12 mensagens.
- Uma chamada por turno; uma nova tentativa se a saída for inválida ou rejeitada; depois,
  `AgentIndisponivel` ou transferência.

## 8. Interface

| Tela | Componentes | Estados |
|---|---|---|
| Login | painel escuro com demo e métricas, formulário, contas de demo | erro, carregando |
| Atendimento | mensagem, etiquetas, painel de decisão, card de chamado, seletor, rascunho editável, opções rápidas, contador | vazio com sugestões, progresso, legado fora, rascunho não enviado, aguardando analista, analista falando, limite |
| Perfil | dados, senha simulada | — |
| Console lista | filtros, busca, status, não lidas, presença | vazio, carregando |
| Console conversa | histórico, faixa de espera, assumir/devolver/encerrar, chamados | outro analista assumiu |

**Transparência (prioridade máxima)**, em três níveis — ver [arquitetura.md](arquitetura.md#transparência-o-centro-do-projeto):
1. **Etiquetas ao vivo** acima da resposta, alimentadas pelas etapas reais do turno.
2. **Cartão "Por quê?"** expansível abaixo da resposta: Entendeu · Decidiu (com as regras citadas) ·
   Segurança (barra com componentes) · O que mudaria.
3. **Raio-X do turno** em painel lateral: evidências destacadas na mensagem original, descartes,
   correções das regras, linha do tempo com durações, custo, JSON. Selo **IA** ou **Regra** em cada item.
Turnos descartados e propostas rejeitadas também aparecem. O console reutiliza o mesmo Raio-X.

## 9. Qualidade

- **Domínio e kernel (Vitest):** matriz de prioridade; calendário útil (sexta 17h50, sábado, feriado);
  vencido; duplicidade; reabertura; confiança; cada ação em `decide` como "dado estado, quando
  proposta, então estado e eventos".
- **Turno:** analista assume no meio → descartado; reinício com turno pendente → retomado;
  legado fora → rascunho não enviado, sem duplicar ao tentar de novo.
- **Legado:** contrato, idempotência, 404 de outro dono, seed reancorado.
- **Evals (`pnpm eval`):** ~30 cenários YAML (VPN 809 Win10 × Win11, vencido, RH, chamado de outro,
  prompt injection, duas intenções, "pode criar" por texto, reabertura). Gravados para CI, reais para medir.
- **E2E (Playwright):** abrir chamado; consultar vencido e transferir; analista assume e devolve.

## 10. Segurança, custo e deploy

- Chaves só no `.env` (`.env.example` completo); cookie `httpOnly`, assinado; papel checado no console.
- 30 mensagens/sessão, 10/min por usuário, teto diário de tokens (`ORCAMENTO_DIARIO_TOKENS`).
- Logs sem conteúdo de mensagens.
- Dockerfile com web + tickets, volume em `/data`, Fly.io.

## 11. Linha de desenvolvimento

### Por que não por camadas

A versão anterior ia por camadas (domínio → legado → kernel → chat → console). Isso deixa a
integração e a interface para o fim, justamente o que o avaliador vê primeiro, e só revela os
problemas de verdade (latência, qualidade das propostas, SSE) quando já não há tempo.
A linha agora é por **fatias verticais**: cada fatia atravessa todas as camadas para um cenário do PRD
e termina **demonstrável**. Domínio, kernel e transparência crescem a cada fatia, só com o que ela pede.

### Marcos

| # | Fatia | Cenário que passa a funcionar ponta a ponta | Inclui | Pronto quando |
|---|---|---|---|---|
| M0 | Fundação + spike | — | `git init`, GitHub, monorepo, tsconfig estrito, lint com fronteiras, CI, `.env.example`; Mastra + Haiku devolvendo `Proposta` válida com contexto falso | `pnpm dev` sobe; proposta em < 3 s medida; decisão Mastra × plano B registrada |
| M1 | **Esqueleto andante** | Bruno: "VPN com erro 809" → pergunta "quem é afetado" → rascunho → Confirmar → INC criado no legado | login simples, chat cru (sem estilo), SSE, turno completo, kernel com `propor_rascunho`/`confirmar`, prioridade + prazo útil, legado com POST idempotente, seed mínimo, **Registro de Decisão em JSON visível** | o fluxo roda no navegador e sobrevive a um reinício |
| M2 | Transparência de verdade | o mesmo fluxo, agora explicável | etiquetas ao vivo, cartão "Por quê?", Raio-X, evidência verificada, regras citadas, segurança decomposta, contrafactuais, selo IA/Regra | um leigo entende o porquê em 2 cliques |
| M3 | Fidelidade das Telas 1–2 | login e abertura de chamado como no protótipo | estilo, rascunho editável, opções rápidas, contador de 30, estados de erro e carregamento, contas por cenário | comparação lado a lado com o protótipo |
| M4 | Consulta e vencido (Tela 3) | Ana: "qual o status do meu chamado?" → seletor → vencido → oferta de analista | `buscar chamados`, seletor estruturado, vencido, cache de chamados, legado caindo | fluxo + teste de legado fora do ar |
| M5 | Transferência e console (Telas 4–5) | Ana pede analista → Rafael assume → agent pausado → devolve | máquina de atendimento, versão contra corrida, console com lista/filtros/status, Raio-X no console, lado do funcionário | duas abas (funcionário e analista) funcionando juntas |
| M6 | Regras restantes | complementar, reabrir ≤ 7 dias, duplicidade, fora de escopo, privacidade, baixa confiança, compromisso antes do prazo | uma regra = um teste + um cenário de eval | suíte de evals ≥ 90% no modo real |
| M7 | Entrega | — | README completo, deploy com limites, Playwright nos 3 fluxos, presença/digitando | link público e README revisado |

Proporção aproximada de esforço: M0 5% · M1 20% · M2 15% · M3 15% · M4 10% · M5 15% · M6 10% · M7 10%.
Se M1 passar de 25% do tempo, é sinal para cortar escopo, não para acelerar.

### Regras de trabalho

1. **Sempre demonstrável.** Ao fim de cada marco, `main` roda e mostra algo novo. Sem trabalho
   pela metade em `main`.
2. **Um cenário por vez.** Não começar a próxima fatia com a atual quebrada.
3. **Teste quando a regra nasce.** Toda regra do `regras.ts` entra com o teste dela no mesmo commit.
   Todo comportamento do agent entra com um cenário de eval.
4. **O modelo é medido desde o M0.** Latência e custo por turno aparecem no registro desde a primeira
   fatia; se piorarem, aparece logo.
5. **Commits que contam a história.** Um commit por passo com sentido ("Calcula prazo em horas úteis",
   "Converte proposta duplicada em atualização"), mensagens em português, sem "wip" em `main`.
   Uma branch por marco, mesclada quando o "pronto quando" é atingido.
6. **Decisões registradas na hora.** `docs/decisoes.md` com uma linha por decisão (data, decisão,
   motivo, alternativa descartada). Vira a seção de trade-offs do README sem esforço.
7. **README cresce junto.** Cada marco acrescenta a sua parte (como rodar no M0, como decide no M2,
   console no M5). No M7 só se revisa.

### Fora do escopo (para não se perder)

- Sem autenticação real, recuperação de senha de verdade ou e-mail enviado (perfil é simulado).
- Sem versão mobile além de responsividade básica.
- Sem edição de chamados pelo console (o PRD pede só visualização).
- Sem busca vetorial, Redis, filas ou múltiplas instâncias (documentados como próximos passos).
- Sem otimizar instruções do modelo antes da suíte de evals existir (M6).
- Polimento visual só depois de o fluxo daquela tela funcionar.

### Ordem de corte se o tempo apertar

Playwright → presença/digitando → deploy → regras de M6 menos frequentes (compromisso antes do prazo,
reabertura). Nunca cortar: M1, M2, a máquina de transferência do M5 e o README.

## 12. Experiência e entrega

### Para quem avalia
- **Contas por cenário** no login, cada uma com uma situação pronta (ex.: Ana tem um chamado vencido;
  Bruno tem Windows 11 e VPN com erro 809; Carla tem um chamado resolvido há 4 dias; Diego tem um
  pedido de equipamento aprovado). Qualquer senha.
- **Funcionário e analista no mesmo navegador:** cookies separados por papel
  (`nexo_funcionario`, `nexo_analista`), então dá para ter o chat numa aba e o console na outra.
- Link "Abrir console do analista" no rodapé do login.

### Regras de conversa que evitam travar
- **Orçamento de perguntas:** no máximo 3 perguntas antes do rascunho; o que faltar vai como
  "não confirmado", sempre com opções rápidas.
- **Prioridade não editável, mas explicada:** no Editar, o campo mostra por que tem aquele valor e
  sugere "conte mais se for mais urgente".
- **Compromisso antes do prazo:** se a pessoa cita um horário (reunião às 14h) e o prazo da prioridade
  passa dele, o agent não promete: oferece um analista na hora.
- **Prazos fora do horário** escritos por extenso ("até segunda, 12:00").
- **Limite de 30 atingido** com rascunho aberto: confirmar e cancelar continuam funcionando (cliques
  não contam) e o agent oferece um analista.

### Lado do funcionário durante a transferência
| Estado | O que aparece |
|---|---|
| Aguardando analista | faixa "Na fila do Suporte N2 · previsão até 12:05"; pode continuar escrevendo ("o analista verá") |
| Analista atendendo | faixa "Rafael Lima está atendendo"; mensagens com o selo do analista |
| Devolvida ao agent | aviso na linha do tempo; o agent retoma com a nota do analista |
| Encerrada | aviso; a próxima mensagem abre um novo atendimento |

### Lado do analista
- O motivo da transferência e o **painel de decisão do agent** ficam visíveis no console
  ("por que a confiança foi 41%").
- **Descrição de chamado padrão** gerada pelo kernel: sintoma, desde quando, equipamento e sistema,
  o que já foi tentado (artigos sugeridos), impacto, urgência e compromisso. É o que evita "perguntar
  tudo de novo".

### Falhas visíveis e recuperáveis
- Mensagem que não chegou ao servidor: "não enviada · tentar de novo", sem perder o texto.
- SSE caiu: reconecta sozinho com `desde=N`; aviso discreto só se passar de 5 s.
- Modelo demorando: etiquetas de progresso; aos 15 s, "está demorando mais que o normal".
- Atalho de confirmação: Ctrl+Enter (⌘+Enter no Mac), como no protótipo.

### Eficiência mensurável
- Tokens e custo estimado por turno no painel de decisão; média por conversa no `pnpm eval` e no README.

### Entrevista ao vivo
- Matriz de prioridade, prazos, limiar de confiança, orçamento de perguntas e horário útil num único
  arquivo `server/domain/regras.ts`. Mudanças como "Alta passa a 2 horas" são uma linha e um teste.

### README (checklist do PRD)
Como rodar · visão geral da arquitetura (diagrama do turno) · como o agent decide · como a qualidade
foi garantida (testes, evals, números) · escolha do modelo · trade-offs · deploy e limites ·
o que faria com mais tempo.

## 13. Riscos

| Risco | Mitigação |
|---|---|
| Saída estruturada do Mastra com o provedor | fase 1; plano B: SDK do provedor direto atrás da mesma interface |
| Latência > 3 s | etiquetas de progresso antes da resposta; contexto enxuto e cacheado |
| Modelo propõe ação errada | kernel rejeita com motivo + nova tentativa; evals; confiança transfere |
| Processo cai no meio do turno | turno pendente e rascunho "enviando" são retomados na subida |
