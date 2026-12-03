# Nexo Assist

[![CI](https://github.com/renanfulas/next-assist/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/renanfulas/next-assist/actions/workflows/ci.yml)

Projeto de um assistente de service desk de TI. Pelo chat, o funcionário poderá tirar dúvidas, consultar seus chamados, conferir um rascunho antes de enviá-lo e pedir ajuda humana. O analista terá acesso ao histórico da conversa e ao motivo do encaminhamento.

**Estado atual — M0 a M7 implementados.** Domínio, serviço de chamados, chat, kernel, turnos duráveis e evals estão integrados. M2 acrescentou o Raio-X da decisão; M3 alinhou login, chat e perfil ao protótipo. M4 permite a Ana escolher um chamado vencido, ver o prazo original e a nova previsão desde a transferência, e entrar na fila N2 com o assistente pausado. O M5 acrescentou console do analista e comandos versionados. O [M6](docs/sprints/m6-cobertura.md) concluiu dúvida por artigo, complemento, reabertura, escopo e segurança; a [avaliação real atual](docs/evals/README.md) passou em 33/34 casos sintéticos, com zero falhas críticas em uma execução por caso. O [M7](docs/sprints/m7-entrega.md) validou instalação e fluxos em uma worktree limpa com PostgreSQL novo.

| Para quem quer…                               | Onde começar                                                                              |
| --------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Entender como uma mensagem vira uma decisão   | [Arquitetura e fluxo do turno](docs/arquitetura.md)                                       |
| Implementar ou revisar um marco               | [Plano técnico M0–M7](docs/plano-tecnico.md)                                              |
| Distribuir o trabalho entre agentes           | [Plano multiagentes](docs/plano-multiagentes.md) e [instruções do repositório](AGENTS.md) |
| Entender por que uma escolha foi feita        | [Registro de decisões](docs/decisoes.md)                                                  |
| Entender a divisão segura dos módulos grandes | [Plano de refatoração modular](docs/plano-refatoracao-modulos.md)                         |
| Conferir o fluxo esperado                     | [Login, chat, console e perfil](docs/prototipo/)                                          |

## Como rodar

Requer Node.js 22+, pnpm 11+ e Docker Desktop com Compose.

```powershell
Copy-Item .env.example .env
# Edite os segredos locais em .env
pnpm install
pnpm db:setup
pnpm db:isolation
pnpm db:seed:web
pnpm --filter @nexo/tickets seed
pnpm dev
```

A web abre em `localhost:3000` e o serviço de chamados em `localhost:4000/pronto`. O PostgreSQL local usa um volume Docker nomeado. Os bancos `nexo_atendimento` e `nexo_chamados` têm credenciais distintas. `pnpm db:setup` pode ser repetido sem perder dados; as migrações SQL de cada serviço são aplicadas uma vez, em transações. O serviço persiste chamados, atualizações e recibos idempotentes no seu banco.

Configure feriados locais como `FERIADOS_ATENDIMENTO=2026-12-25,2027-01-01` no `.env`, em datas `YYYY-MM-DD` separadas por vírgula. A lista entra no cálculo de prazos e previsões e é gravada em cada Registro de Decisão para que o replay use o mesmo calendário. Sem configuração, não se exclui nenhum feriado.

Em uma segunda cópia local enquanto a primeira usa 5432, configure outra `POSTGRES_PORT` no `.env` (por exemplo, `55433`) e a mesma porta nas duas `DATABASE_URL`. Se as pastas tiverem o mesmo nome, defina também um `COMPOSE_PROJECT_NAME` diferente para manter volumes separados. Em volume novo, `db:setup` espera os dois bancos da aplicação antes de migrar; o primeiro `pg_isready` sozinho não garante que a inicialização terminou.

O seed da web cria Bruno, Ana, Carla e Diego como funcionários, Rafael como analista, oito artigos e o equipamento Windows 11 de Bruno. O seed do serviço cria seus chamados de demonstração, inclusive três de Ana e um vencido. Podem ser repetidos sem redefinir conversas existentes. Se `INC-20311` já pertencer a outro dono num banco usado, o seed reserva `INC-30311` para Ana; escolha o chamado pela lista, sem fixar o número. Use os e-mails `nome@nexo.local` com qualquer senha não vazia no login de demonstração.

As rotas `/api/sessao`, `/api/conversa`, `/api/entradas` e `/api/stream` estão conectadas ao chat. Cada entrada recebe um `turnoId`; a linha do tempo e as operações pendentes ficam no PostgreSQL. O chat mostra “verificando o envio” até o recibo do serviço confirmar o número. `/api/decisoes/{turnoId}` lê o registro completo e `/api/decisoes/{turnoId}/replay` compara a decisão registrada ao kernel atual. Ambas são somente de leitura e restritas ao dono autenticado. O navegador nunca envia o id do dono do chamado. O M5 usa cookies separados para funcionário e analista, permitindo chat e console em abas simultâneas. O login continua sendo de demonstração, sem autenticação real.

A interpretação do modelo tem prazo máximo de 20 segundos e aborta a chamada se exceder esse limite; a falha vira resposta de indisponibilidade e libera o lock do turno. Erros de processamento e de recibo deixam um registro técnico sem texto da conversa. A varredura global de status tenta até quatro conversas por chamada, sem bloquear a listagem do console, com reivindicação atômica e intervalo de 30 segundos entre tentativas globais da mesma pendência. Sem worker contínuo, pendências retomam quando houver nova leitura/entrada do funcionário ou nova listagem do console.

Com os servidores em execução, `pnpm smoke:m1` confirma pelo HTTP que dois cliques da mesma revisão geram uma operação e um INC. `pnpm e2e` executa os fluxos no Chrome, incluindo recibo após recarregar, isolamento entre funcionários, transparência, o chamado vencido de Ana e a disputa de atendimento no console. `pnpm exec playwright test --config apps/web/server/evals/playwright-m1.config.ts` cobre limites de M1; `pnpm exec playwright test --config apps/web/server/evals/playwright-pendente.config.ts` cobre envio pendente; `pnpm exec playwright test --config apps/web/server/evals/playwright-m4.config.ts` desliga a leitura do legado e verifica o cache identificado sem transferência automática. As suítes criam contas temporárias e as removem ao terminar. `TICKETS_DROP_FIRST_RESPONSE=true` e `TICKETS_FAIL_READS=true` simulam falhas distintas no processo do legado.

`pnpm exec playwright test --config=playwright.mobile.config.ts` inicia Next com Turbopack e roda o smoke mobile em Chromium e WebKit, com toque simulado e sem banco ou serviço de chamados. Verifica a saída do analista, o chat de prévia, overflow e alvos de toque em 390 e 360 px. A ampliação para jornadas completas e aparelho real está descrita no [plano técnico](docs/plano-tecnico.md#estratégia-mobile-de-ponta-a-ponta).

O [M3](docs/sprints/m3-fidelidade.md) acrescenta escolha rápida de afetados, edição que invalida confirmação anterior, contador de 30 mensagens e perfil. O [M4](docs/sprints/m4-consulta.md) acrescenta o seletor, a transferência N2 persistida e a leitura anterior com data. O cache de chamados fica no banco da web, identificado pelo dono, com TTL de 30 segundos (`TICKETS_CACHE_TTL_MS`). A seleção e a confirmação exigem consulta vigente; se o legado falhar, a tela pode mostrar dados antigos sem autorizar escrita ou encaminhamento automático.

No [M5](docs/sprints/m5-atendimento-humano.md), Rafael usa `/console` para filtrar a fila, buscar conversas, consultar histórico e Raio-X, assumir, responder, devolver com nota ou encerrar. Cada comando envia `versaoEsperada`: uma disputa retorna HTTP 409 com a conversa atual, sem substituir silenciosamente o responsável. Um pedido humano sem chamado entra na fila N1; vencido ou prioridade Crítica vai a N2. O agent permanece pausado na fila e enquanto o analista atende. Se houver chamado vinculado, a mudança de status segue por operação durável e idempotente; a fila não depende da disponibilidade do legado.

No M5, typecheck, lint e build de produção passaram; os testes somaram 186 aprovações, o conjunto E2E passou em 10/10 e a retomada da operação no PostgreSQL da web passou em 2/2. A entrega 2→1→1 foi verificada com o serviço real por E2E.

No M6, a suíte passou em 9 testes dos contratos, 212 da web e 30 do serviço, além dos três E2E novos com PostgreSQL e legado reais. `pnpm eval` executa os cenários gravados sem chamar o modelo. O gate real M6 da CI valida o artefato de 30 propostas atuais, com meta de ≥90% e zero falhas críticas: `pnpm --filter @nexo/web exec node --import tsx server/evals/m6-runner.ts --mode=gravado --gate=release`. O corpus de propostas não observa efeitos; testes de kernel, banco e navegador cobrem isolamento, confirmação, idempotência e pausa. A CI também roda o build de produção, perde o primeiro recibo e simula leitura degradada.

No [ensaio limpo do M7](docs/sprints/m7-entrega.md), `pnpm install --frozen-lockfile`, setup e seed em volume novo, isolamento, lint, typecheck, build e gate M6 passaram. Foram **252/252 testes** e **13/13 E2E** contra o build de produção; as capturas desktop e mobile do chamado vencido foram revisadas. Para repetir os E2E locais no build de produção, execute `pnpm --filter @nexo/web exec next build`, `pnpm exec playwright install chromium` e defina `CI=1` ao rodar `pnpm e2e`.

O [relatório M6](docs/evals/README.md) registra **33/34 casos sintéticos aprovados**, sem falhas críticas, com 88.194 tokens de entrada, 14.800 de saída, 6.189 ms de latência média e 9.121 ms no p95. A divergência é não crítica: "Manda ver." foi tratado como resposta, e o kernel pede a confirmação pelo botão. O adaptador não informa custo faturado em USD. Uma amostra por caso não mede variabilidade entre chamadas. As avaliações M1 e M2 continuam disponíveis como histórico.

## Como o atendimento vai funcionar

O código monta o contexto a partir da sessão, dos equipamentos, da central de ajuda e dos chamados daquele funcionário. O modelo interpreta a mensagem e propõe uma ação. O kernel aplica as regras do Anexo A. O orquestrador grava a decisão e executa apenas as operações autorizadas. Chat e console leem a mesma linha do tempo.

```mermaid
flowchart LR
    UI["Chat e console"] --> T["Turno · Next.js"]
    T --> M["Modelo · proposta"]
    M --> T
    T --> K["Kernel e domínio · decisão"]
    K --> T
    T --> DB["PostgreSQL · nexo_atendimento"]
    T --> L["Serviço de chamados · Hono"]
    L --> TicketsDB["PostgreSQL · nexo_chamados"]
    L -->|recibo| T
```

- **Abrir, complementar ou reabrir.** O funcionário confere título, descrição, tipo, categoria, prioridade, afetados e destino. O mesmo problema em aberto gera rascunho de atualização; um resolvido há até sete dias gera reabertura. Após esse prazo, o servidor prepara um novo INC. Se houver dúvida entre chamados, o funcionário identifica o correto. Editar ou mudar o destino exige confirmar a nova revisão.
- **Recuperar um envio.** Se o serviço criar o chamado e a resposta se perder, o chat mostrará “verificando o envio”. Ao reabrir a conversa, o servidor retoma a mesma operação, recupera o número e publica uma única confirmação.
- **Consultar e transferir.** Ao selecionar um chamado vencido, o funcionário vê o prazo original e o encaminhamento automático a N2. A previsão de atendimento conta do encaminhamento. Um pedido explícito também transfere a conversa, mesmo antes de existir chamado. O agent pausa desde a entrada na fila até a devolução pelo analista.
- **Voltar outro dia.** A conversa, o rascunho, as operações pendentes e o estado de atendimento são persistidos. O analista pode assumir, devolver com nota ou encerrar o atendimento. Uma sincronização de status pendente é retomada em leituras e streams posteriores.

## O que o funcionário poderá conferir

No cenário de Bruno, o artigo do erro 809 se aplica ao Windows 10, mas o equipamento cadastrado usa Windows 11. A etiqueta mostrará qual fonte foi consultada. O cartão “Por quê?” explicará o descarte e a regra de prioridade. O Raio-X mostrará a evidência, o que foi interpretação do modelo, o que o kernel decidiu e, depois da confirmação, o resultado do serviço de chamados.

O cartão e o Raio-X mostram a proposta, a ação do kernel, regras, descartes, correções, evidências verificadas, consultas com duração e o recibo quando recebido. O painel apresenta um **indicador heurístico** de segurança com seus componentes e contrafactuais determinísticos da prioridade; esse indicador ainda não é uma probabilidade calibrada nem substitui as regras do kernel. O replay usa dados e relógio registrados para comparar ação, regras, estado e operação prevista sem rede nem escrita; registros antigos sem contexto completo ou de outra versão são indicados como indisponíveis. O [relato da sprint M2](docs/sprints/m2-transparencia.md) descreve entregas e limites.

## Roteiro de demonstração previsto

| Marco | Conta ou situação                                                        | Resultado que será verificado                                                      |
| ----- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| M1    | Bruno relata VPN 809 no Windows 11 e confirma duas vezes                 | Um único INC, inclusive após reinício com recibo perdido                           |
| M2–M3 | Bruno abre o detalhe da decisão e edita o rascunho antes de confirmar    | Artigo descartado e prazo explicados; confirmação anterior à edição perde validade |
| M4    | Ana consulta o próprio chamado vencido                                   | Seletor, atraso explicado, encaminhamento a N2 e agent pausado                     |
| M5    | Rafael assume pelo console; outro funcionário pede ajuda sem ter chamado | Conversas chegam à fila com resumo; o agent só retoma após devolução               |
| M6    | Carla relata que o problema do SAP voltou quatro dias após a resolução   | Rascunho de reabertura, confirmação antes da escrita e recibo do mesmo INC         |

## Qualidade, custo e escolhas técnicas

Cada regra terá um teste determinístico e cada comportamento do agent terá um cenário de avaliação. Os testes de navegador serão introduzidos com os fluxos de abertura, consulta de vencido e atendimento humano. A suíte combinará propostas gravadas no CI com execuções reais para medir acerto, custo por conversa e latência da primeira etiqueta e da resposta final.

**Critério de entrega:** meta global de pelo menos 90% nos cenários reais e zero falhas críticas nos cenários de privacidade entre donos, confirmação vigente, duplicação e pausa do agent. Os resultados medidos serão publicados por grupo a partir das execuções.

No GitHub, `main` exige PR atualizado com o check `verify` verde. Push direto, force push e exclusão da branch estão bloqueados, inclusive para administradores. O check roda testes, evals, build e os E2E contra o PostgreSQL real.

| Escolha planejada                                     | Motivo e custo                                                                                                                                                                                       |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript estrito e schemas Zod em `packages/shared` | UI, turno e legado partilham contratos verificáveis. Mudanças exigem coordenar os consumidores.                                                                                                      |
| Mastra com Claude Haiku                               | O prompt M6 atingiu 33/34 em casos sintéticos, uma chamada por caso, sem falha crítica. O kernel continua a bloquear efeitos sem autorização; são necessárias mais amostras para medir estabilidade. |
| Um servidor PostgreSQL com dois bancos                | A web e o legado têm acessos e migrações independentes. A configuração local e o CI passam a precisar de um serviço de banco.                                                                        |
| Oito artigos no contexto                              | Facilita explicar qual artigo se aplica ao equipamento. Uma central maior justificaria busca dedicada.                                                                                               |

O deploy era opcional no M7 e não foi executado nele. A estrutura para publicar numa VPS própria, em Docker Compose — Dockerfiles, compose de produção e passo a passo — está em [docs/deploy.md](docs/deploy.md); o próximo passo é limite por sessão e orçamento diário do modelo, hoje ainda ausentes. Com mais tempo, as prioridades são calibrar a confiança com decisões de analistas e medir quantos atendimentos terminam no chat.

## Ordem de desenvolvimento

M0 estabelece contratos e CI com um responsável. Depois entram quatro trilhas paralelas de domínio, serviço de chamados, interface e avaliações. O responsável pelo M0 segue como integrador e fecha os marcos na ordem M1–M7. A distribuição inclui pastas, primeira entrega e critérios de aceite para cada responsável. [Plano de trabalho multiagentes](docs/plano-multiagentes.md)
