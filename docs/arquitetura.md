# Nexo Assist — Arquitetura (v4, simplificada)

## Princípio

**O código monta o contexto, o modelo propõe, o kernel decide, a linha do tempo registra.**
A resposta ao funcionário é escrita depois da decisão do kernel, nunca antes.

## Transparência: o centro do projeto

O PRD diz que esta é a parte mais importante. Por isso ela não é uma tela: é um artefato que todo
turno produz, o **Registro de Decisão**. As etiquetas, o detalhe, o console e os evals leem dele.
Nada na tela de transparência é escrito à parte; se não está no registro, não aconteceu.

### O que o registro contém

| Bloco | Conteúdo | Quem produz |
|---|---|---|
| **Entendeu** | intenção + cada dado extraído com a **evidência** (o trecho exato da mensagem) | modelo; o código confere que o trecho existe na mensagem |
| **Consultou** | cada leitura, com resultado resumido e duração ("3 chamados abertos · 140 ms") | código |
| **Considerou e descartou** | alternativas com motivo ("artigo VPN 809: vale só para Windows 10; o seu é Windows 11") | modelo + código |
| **Decidiu** | a ação e as **regras do Anexo A aplicadas**, citadas pelo nome | kernel |
| **Corrigido pelas regras** | o que o modelo propôs e o kernel mudou ("quis criar novo; já existe o INC-20311 → virou atualização") | kernel |
| **Segurança** | valor e a conta que gerou ("0,86 = modelo 0,92 − 0,06 'afetados' não confirmado") | código |
| **O que mudaria a decisão** | vizinhos da matriz de prioridade ("se fosse a equipe toda → Crítica, 1 h") | kernel, deterministicamente |
| **Técnico** | modelo, versão do prompt, tokens, custo, latência por etapa, JSON completo | código |

Cada item leva um selo de origem: **IA** (interpretação do modelo) ou **Regra** (código do service
desk). A tela mostra literalmente o princípio da arquitetura: o modelo interpreta, a regra decide.

### Regras citáveis

`server/domain/regras.ts` declara cada regra do Anexo A com id, nome e texto humano
(`prioridade.alta`: "Impede uma pessoa de trabalhar ou há compromisso no mesmo dia → 4 h úteis";
`duplicidade`, `reabertura-7-dias`, `transferencia.vencido`, `escopo`, `privacidade`).
O kernel devolve os ids aplicados; a interface mostra o nome e o texto. Assim "seguiu o Anexo A"
deixa de ser afirmação e passa a ser verificável em cada resposta.

### Três níveis de leitura

1. **Etiquetas acima da resposta** (como no protótipo), aparecendo **ao vivo** durante o turno
   ("consultando seus chamados…" → "✓ consultou seus chamados"). É isso que dá a sensação de tempo real.
2. **"Por quê?"** — clique nas etiquetas expande, logo abaixo da resposta, um cartão em linguagem
   simples: Entendeu · Decidiu · Segurança · O que mudaria. Lê-se em 10 segundos.
3. **Raio-X do turno** — painel lateral com tudo: evidências destacadas na própria mensagem,
   descartes, correções das regras, linha do tempo com durações, custo e o JSON. Para o avaliador
   e o analista.

No console, o mesmo Raio-X aparece no motivo da transferência ("Agent pediu ajuda · 41%" → por quê).

### Garantias

- **Evidência verificada:** um dado extraído sem trecho correspondente na conversa é marcado
  "suposição" e reduz a segurança. Isso combate a invenção de dados.
- **Reprodutível:** o registro guarda o contexto usado. `pnpm replay <turno>` roda o kernel de novo
  com a mesma proposta e deve chegar à mesma decisão. Os evals usam o mesmo formato.
- **Privado:** o registro do turno é visível só para o dono e para analistas.

## Processos

| Processo | Papel |
|---|---|
| `apps/web` (Next.js, Node runtime) | telas, API, turnos do agent, SSE |
| `services/tickets` (Hono) | sistema legado simulado, banco próprio, falhas configuráveis |

Deploy: um container com volume persistente (Fly.io ou Railway). Não serverless: os turnos rodam
no próprio servidor e o SSE precisa de conexão longa.

## Fluxo de um turno

```
POST /api/entradas
  1. grava a entrada na linha do tempo (sempre aceita) e marca a conversa como "turno pendente"
  2. responde 202; o turno roda no mesmo processo, um por conversa (mutex em memória)

Turno
  3. lê a conversa (estado + versão). Se não está com o agent → fim.
  4. Contexto (código, sem modelo):
       perfil + equipamentos, chamados do dono (ao vivo, do legado),
       candidatos a duplicidade, central de ajuda inteira (8 artigos, cabe e é cacheável),
       últimas 12 mensagens, rascunho aberto, pendência, nota do analista
     → cada passo vira etiqueta de progresso no SSE ("consultou seus chamados")
  5. Modelo: UMA chamada com saída estruturada → Proposta
       { entendeu, sinais, acao, resposta, pendencia? }
  6. Kernel: decide(estado, proposta) → { novoEstado, eventos } | rejeição com motivo
       rejeição → nova chamada com o motivo (1 vez); de novo → transferência
  7. Grava novoEstado + eventos numa transação, só se a versão não mudou
       (analista assumiu no meio → turno descartado e registrado)
  8. Efeito no legado (criar/atualizar/transferir), chave de idempotência = id do rascunho,
     3 tentativas dentro do turno. Falhou → rascunho fica "não enviado" com botão de tentar de novo.
```

Ao iniciar, o servidor retoma conversas com turno pendente e rascunhos "enviando".
Isso cobre reinício no meio de um turno.

SSE: um `EventEmitter` em memória empurra os eventos novos; ao reconectar, o cliente pede
`desde=N` e o servidor lê do banco. Chat e console usam o mesmo endpoint.

## O que o modelo pode propor

| `acao` | Efeito no kernel |
|---|---|
| `responder` | só texto, opcionalmente com opções rápidas ou seletor de chamados |
| `propor_rascunho` | novo chamado ou atualização (complementar/reabrir); kernel calcula prioridade e prazo, checa duplicidade e reabertura ≤ 7 dias |
| `confirmar_rascunho` / `cancelar_rascunho` | só com rascunho pendente nesta conversa |
| `transferir` | motivo + resumo |
| `fora_de_escopo` | redireciona RH, financeiro, facilities |

Uma ação por turno. Se a mensagem tiver várias intenções, o modelo trata uma e guarda a outra em
`pendencia`, que volta no contexto do turno seguinte.

Cliques (Confirmar, Editar, Cancelar, respostas rápidas, seletor, Falar com analista) vão direto ao
kernel, sem passar pelo modelo, quando não precisam de interpretação.

## Regras de atendimento

- **Duplicidade:** o código acha candidatos (mesma categoria, abertos ou resolvidos ≤ 7 dias); o modelo
  julga; criar novo com candidato exige justificativa, senão o kernel devolve a pergunta "é sobre o INC-x?".
- **Confiança:** autoavaliação do modelo com descontos (campo obrigatório faltando, mais de um
  candidato, rejeição no turno). Abaixo de 0,5 → transferência "sem segurança".
- **Transferência obrigatória:** pedido explícito, Crítica, chamado vencido em foco, baixa confiança,
  duas rejeições.
- **Transferência:** N1 por padrão, N2 se vencido ou Crítico. Prazo = menor entre o restante do chamado
  e o da prioridade; fora do horário conta do próximo horário útil (Crítico: plantão 24 h).
  Resumo do modelo, ou por template quando o kernel força. No legado: transferir → aguardando
  analista; assumir → em andamento; encerrar → o analista escolhe se resolve.
- **Prazos:** uma função do core, usada no kernel e nas telas. Nada é recalculado na interface.
- **Privacidade:** o dono vem da sessão; o contexto só tem dados dele; o legado responde
  "não encontrado" para chamado de outra pessoa.
- **Limite de 30:** só mensagens digitadas, só com o agent. Sessão nova no login ou após 8 h parada.
- **Status no console:** derivado do estado da conversa e do motivo da transferência
  (Agent atendendo, Transferida, Agent pediu ajuda · N%, Atendendo, Resolvida pelo agent, Encerrada).
  Não lidas = mensagens do funcionário depois da última resposta (agent ou analista).
- **Presença, digitando e saúde:** em memória (não precisam sobreviver a reinício).
- **Demo:** seed com datas relativas, reancorado no `pnpm seed`, na subida com banco vazio e por um
  botão no console. Login lista as contas de demonstração.

## Cache

Sem Redis: com uma instância, ele só acrescenta um processo. Os gargalos reais são o modelo e o legado.

| O quê | Técnica | Ganho |
|---|---|---|
| Instruções + central de ajuda | cache de prompt do provedor (prefixo fixo no início) | menos latência e custo por turno |
| Chamados do funcionário | cache em memória por dono, TTL 30 s, invalidado em toda escrita nossa | evita ir ao legado a cada turno |
| Legado fora do ar | serve o último valor conhecido, marcado como "pode estar desatualizado" | o chat continua respondendo consultas |
| Artigos, equipamentos, prazos do calendário | carregados na subida, em memória | zero consultas |
| Respostas repetidas do modelo | não fazer cache | depende do contexto de cada pessoa; arriscado para privacidade |

Redis entra quando houver mais de uma instância: lock por conversa, pub/sub do SSE, limite de taxa
compartilhado e o cache de chamados.

## Estrutura

```
nexo-assist/
├─ apps/web/
│  ├─ app/                    telas e rotas de API (finas)
│  ├─ components/
│  └─ server/                 camadas com fronteira verificada por lint
│     ├─ domain/              prioridade, prazo útil, duplicidade, confiança (puro)
│     ├─ kernel/              decide, tipos de estado, propostas e eventos (puro)
│     ├─ agent/               Mastra: instruções, schema da Proposta, montagem do contexto
│     ├─ turno/               orquestra um turno: contexto → modelo → kernel → gravação → efeito
│     ├─ infra/               Drizzle/SQLite, cliente do legado, mutex, emitter
│     └─ evals/
├─ services/tickets/          Hono + SQLite próprio, idempotência, falhas, seed
├─ packages/shared/           Zod da API do legado (usado pelos dois lados)
└─ docs/
```

`domain` e `kernel` não importam nada de fora deles (regra do `eslint-plugin-boundaries`).

## Limites conscientes e como escalar

| Simplificação | Quando trocar | Por quê |
|---|---|---|
| Central de ajuda inteira no contexto | > ~50 artigos | busca lexical/vetorial como ferramenta |
| Mutex e emitter em memória | mais de uma instância | lock no banco + pub/sub (ex.: Postgres LISTEN/NOTIFY) |
| Retentativa dentro do turno | volume alto ou legado lento | fila de efeitos |
| SQLite | concorrência real | Postgres |

Em todos os casos só muda a camada `infra`; domínio e kernel ficam iguais.
