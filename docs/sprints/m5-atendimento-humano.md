# M5 — console e atendimento humano

## Cenário demonstrado

O funcionário pede ajuda sem chamado e entra na fila N1; um chamado vencido ou de prioridade Crítica vai para N2. O agent pausa imediatamente. Rafael abre `/console`, filtra e busca conversas, consulta mensagens, chamados e Raio-X, assume, responde, devolve com nota ou encerra. O chat do funcionário e o console mantêm sessões distintas em duas abas. Com duas ações sobre a mesma versão, só a primeira altera a conversa; a segunda recebe 409 e a projeção atual.

Quando há chamado vinculado, a mudança local registra uma operação `sincronizar_status` no outbox. A indisponibilidade do serviço de chamados não retira a conversa da fila nem libera resposta do agent. O recibo do legado decide se a operação foi aplicada ou superada; uma entrega antiga não regride o status mais recente.

## Entrega por trilha

| Trilha | Entrega | Evidência |
|---|---|---|
| A · domínio | Plano puro de transferência N1/N2 e transições de assumir, responder, devolver e encerrar com versão esperada. | Sete testes puros de estado e transferência. |
| B · chamados | Sincronização idempotente por vínculo conversa–chamado e sequência; falha configurável. | Testes em PostgreSQL de entrega 2, 1 e repetição de 1 com recibo estável. |
| C · interface | Console com lista, filtros, busca, histórico, Raio-X, chamados, comandos e aviso de conflito. | Testes de componentes e `e2e/console-m5.spec.ts`. |
| D · avaliações | Observações de pedido sem chamado, pausa, disputa e devolução. | O cenário de status fora de ordem permanece pendente no runner puro até a observação com PostgreSQL. |
| Integração | Sessões por papel, rotas do console, persistência transacional e outbox de status. | `status-m5-db.test.ts` cobre pendência e retomada; E2E cobre duas abas e 409. |

## Contratos e recuperação

`GET /api/console/conversas` aceita `filtro=todas|fila|minhas|agent` e busca. `GET /api/console/conversas/:id` devolve a conversa, histórico e chamados do funcionário. `POST /api/console/conversas/:id` recebe comando com `versaoEsperada`; versão antiga retorna `VERSAO_CONFLITANTE` (409) e a conversa atual. A rota exige sessão de analista; a identidade do funcionário vem da conversa, não do pedido.

Transferência e comando do analista gravam evento e, quando aplicável, operação pendente na mesma transação local. O serviço de chamados valida dono e chave idempotente, aplica apenas sequência maior por vínculo e guarda recibo também para operação superada. O console consulta a lista e o detalhe por HTTP a cada três segundos; essas leituras e o SSE do chat retomam pendências. Ainda não há trabalhador de fundo nem garantia de retomada sem acesso posterior ao app.

## Verificação e limites

Na integração, `pnpm typecheck`, `pnpm lint`, o build de produção e isolamento dos bancos passaram; `pnpm test` passou com 186 testes. O conjunto de navegador observado passou em 10/10 casos (8 anteriores, console e ordem de status com serviço real), e o teste de PostgreSQL da web para pendência/retomada passou em 2/2. O gate de CI do PR e do `main` é verificado na etapa de merge.

O login continua de demonstração, sem autenticação real. O console visualiza chamados e pode solicitar resolução ao encerrar, mas não edita seus campos. A sincronização por sequência vale para o status do vínculo; não ordena complementos de texto. Não há múltiplas instâncias, fila externa, presença ou digitação em tempo real. A meta global de pelo menos 90% na avaliação real e as regras restantes pertencem ao M6.
