# Plano de trabalho multiagentes

O primeiro resultado demonstrável será Bruno confirmar um rascunho de VPN, perder a conexão depois da criação e recuperar um único INC. Os agentes entregam primeiro as partes necessárias para esse cenário. As prioridades seguintes vêm dos [marcos técnicos](plano-tecnico.md#marcos). As regras de contribuição estão no [AGENTS.md](../AGENTS.md).

**Situação atual:** M0–M6 estão integrados no `main` com CI verde. No [M6](sprints/m6-cobertura.md), A entregou regras de atualização, sete dias, escopo, compromisso e confiança; B implementou reabertura idempotente no PostgreSQL; C distinguiu os estados de criação, complemento e reabertura; D entregou corpus de 30 casos e gate real. O integrador ligou turno, outbox, artigo revisado e três E2E. O prompt v7 passou em 30/30 propostas sintéticas, sem falhas críticas em uma execução por caso. O [M7](sprints/m7-entrega.md) foi validado em worktree limpa: 252 testes, 13 E2E no build de produção, seed relativo e revisão visual. A correção de espera dos bancos e a documentação seguem nesta branch de entrega para PR.

**Base M0 usada pelas trilhas A–D:** os schemas de `@nexo/shared` e os seis exemplos de `@nexo/shared/examples` permanecem congelados. As [quatro propostas reais do spike](spike-mastra-haiku.json) registram a linha de base histórica: JSON válido em todos os casos, com divergências de Windows 11 e negação. O kernel trata obrigatórios e consentimento como bloqueios; o prompt atual é medido pelo corpus real M2.

## Sequência e dependências

| Etapa | Quem trabalha | Quando liberar a próxima etapa |
|---|---|---|
| M0 · fundação | Um agente de fundação | Contratos v1, exemplos, processos, CI e resultado do spike integrados em `main`. Usar esse commit como base comum. |
| Preparação de M1 | A, B, C e D em paralelo, cada qual em sua branch | Cada trilha entrega seu primeiro incremento assim que os próprios testes passam. O integrador pode iniciar o núcleo após M0 e consumir incrementos aceitos na branch do marco. |
| M1–M7 · integração | Um agente integrador por vez. A–D podem preparar seus próximos incrementos nas respectivas pastas | O integrador fecha os marcos em ordem. A liberação de um marco exige a demonstração e os testes daquele cenário. |

O agente de fundação já é o integrador designado antes de abrir A–D. Com quatro executores, após M0 ele assume temporariamente o primeiro incremento de D (fixtures e runner gravado), enquanto os outros três iniciam A, B e C. Entregue esse incremento, passa diretamente à integração de M1. Os demais casos de D entram quando houver vaga. Com cinco executores, D pode ter um dono dedicado desde o início.

## M0 · instrução para o agente de fundação

**Branch sugerida:** `m0/fundacao`. Criar o workspace com web e legado iniciáveis, contratos em `packages/shared`, CI, lint de fronteiras e ambiente de exemplo. Entregar o Compose com PostgreSQL, volume, verificação de prontidão, `pnpm db:setup`, `.env.example` com as conexões e o serviço PostgreSQL do CI. Preparar `nexo_atendimento` e `nexo_chamados` com papéis exclusivos e migrações independentes. Em checkout limpo, repetir a preparação e reiniciar o banco, conferir persistência e testar que cada credencial conecta apenas ao seu banco de aplicação. Registrar no documento de decisões o resultado real do spike Mastra + Haiku, com modelo, saída validada, duração e custo ou dados de uso disponíveis. Se Mastra for inviável, testar a alternativa LangGraph.js com o mesmo contrato.

Entregar schemas e exemplos versionados que as quatro trilhas possam importar. Incluir entradas com `clienteId`, rascunho e revisão, estado da conversa, proposta, decisão, evento com cursor, operação, recibo, dados de replay, projeções de UI e requisições/respostas do legado. Exercitar estes exemplos antes de congelar v1:

1. Bruno confirma a revisão exibida; duas entradas distintas para a mesma revisão referenciam uma operação.
2. O legado aceita a operação; a resposta se perde. Uma repetição com a mesma chave devolve o mesmo INC.
3. Um funcionário pede uma pessoa antes da abertura de chamado. A conversa entra na fila, com resumo e agent pausado; o vínculo com chamado é opcional.

4. Dois analistas tentam assumir com a mesma `versaoEsperada`. O contrato expressa um único `analistaResponsavel` e um 409 com o estado atualizado.
5. Uma proposta de confirmação referencia a mensagem, seu autor e a revisão vista. Incluir exemplos afirmativo, negado, citado, nota de analista e consentimento condicionado a edição.
6. O legado recebe status de sequência 2 antes do status de sequência 1. O contrato expressa o resultado `superada` e a repetição do recibo.

No spike real, comparar ação esperada e obtida para VPN 809 em Windows 10 e em Windows 11, confirmação negada e pedido humano sem chamado. O [roteiro e seus resultados esperados](plano-tecnico.md#spike-do-modelo-no-m0) orientam a execução. Entregar a D as entradas, propostas observadas e medidas por caso.

O teste de M0 valida os formatos e as transições esperadas com exemplos. A prova do efeito em banco e da recuperação após reiniciar processos pertence ao M1. O agente de fundação entrega o commit de base, a lista dos contratos e os comandos de verificação efetivamente executados.

## Trilhas liberadas após M0

Cada linha pode ser entregue como atribuição independente. Criar branch ou worktree a partir do commit de M0. Fazer entregas pequenas identificadas pelo marco que as consome.

| Agente e branch sugerida | Pastas sob sua responsabilidade | Primeira entrega para M1 | Incrementos seguintes e aceite |
|---|---|---|---|
| **A · Domínio** · `trilha/dominio` | `apps/web/server/domain/` | Regras citáveis, validação dos seis campos, prioridade e calendário, candidatos do dono e decisão de pedir esclarecimento. Testar sexta-feira no fim do expediente, caso incompleto e mesmo problema aberto. | M2 motivos e contrafactuais; M4 vencimento e previsão da transferência; M5 motivos e nível; M6 reabertura nos dois lados do limite de sete dias, escopo e confiança. Entregar funções puras com teste por regra. |
| **B · Serviço de chamados** · `trilha/chamados` | `services/tickets/` | Hono, migrações PostgreSQL de `nexo_chamados`, dados relativos de Bruno, leitura por dono e criação idempotente. Forçar perda da resposta após commit, repetir e verificar uma linha e o mesmo recibo. | Incluir atualização de duplicado quando exigida por M1; Ana e falhas de leitura em M4; sincronização em M5 com sequência por vínculo e recibo estável para operação superada; reabertura e demais seeds em M6. Testar no PostgreSQL do CI a chave concorrente em duas conexões, o isolamento por dono e a falha configurável. O seed de usuários da web fica com o integrador; usar os ids de exemplo de M0 nos dois processos. |
| **C · Interface** · `trilha/interface` | Telas em `apps/web/app/`, exceto `api/`, e `apps/web/components/` | Chat e rascunho com fixtures compartilhadas, clique de confirmação com revisão, estados “verificando o envio” e recibo com número. Entregar os componentes usados pelo fluxo real. | M2 etiquetas e painel; M3 login, edição, perfil e comparação com o protótipo; M4 seletor, vencido e aviso de N2; M5 fila e console com versão esperada e recuperação de conflito 409. Exercitar vazio, carregamento, erro, reconexão e conflito. A UI exibe os prazos que recebe. |
| **D · Avaliações** · `trilha/evals` | `apps/web/server/evals/` | Runner gravado e cenários de VPN 809 nos dois sistemas, confirmação repetida, dado obrigatório ausente e isolamento por dono. Incluir afirmação direta, negação, citação, nota de analista e edição no mesmo pedido. Cada cenário declara ação esperada, efeitos permitidos e resposta proibida quando aplicável. | M2 replay com relógio fixo e evidência negada; M4 vencido; M5 pausa, pedido sem chamado, disputa de atribuição e entrega invertida de status; M6 completar cerca de 30 cenários, modo real e relatório separado de falhas críticas. Entregar fixtures reproduzíveis e contagens por grupo. |

## Instrução para o integrador

O responsável pelo M0 integra e responde pelo kernel, turno, adaptador do modelo, infraestrutura e persistência da web, `apps/web/app/api/`, testes ponta a ponta e arquivos compartilhados da raiz. Ele conecta as telas da trilha C aos dados reais. Se a conexão exigir alteração nos arquivos de C, combinar o ponto de passagem com C e atribuir a edição a um único dono. O integrador mantém as migrações de `nexo_atendimento`, o pool da web, o Compose, scripts de raiz, lockfile, CI, README e decisões a partir do M1. B cuida do pool e das migrações do legado. A e D podem executar regras puras e cenários gravados sem iniciar o banco; os testes de persistência e os E2E usam PostgreSQL real.

| Marco | Receber das trilhas | Entrega demonstrável e condição de integração |
|---|---|---|
| M1 · abertura | A regras de abertura; B leitura e escrita; C chat e rascunho; D casos críticos iniciais | Amarrar sessão, turno, SSE, kernel e legado. Demonstrar o INC único depois de duplo clique e reinício com recibo perdido. Verificar autoria e sentido do consentimento atual, edição, revisão antiga, duplicidade e isolamento. Primeiro Playwright verde. |
| M2 · decisão explicável | A motivos, C painel, D replay | Conectar painel e registro persistido. Reproduzir ação e regras de um turno antigo com relógio congelado e comparar com o recibo exibido. |
| M3 · fidelidade visual | C telas 1–2 e perfil | Verificar login, edição, limite, teclado e estados de erro no navegador. Comparar as telas com as imagens de referência e conferir a revisão do rascunho enviada. |
| M4 · consulta e vencido | A prazo, B seed de Ana e leitura degradada, C seletor, D cenário | Selecionar o chamado, explicar atraso, gravar o encaminhamento a N2 e pausar o agent. Preservar prazo original e calcular nova previsão. Segundo Playwright verde. |
| M5 · atendimento humano | A motivos, B sincronização, C console, D casos de pausa | Rodar funcionário e analista em duas abas. Testar pedido sem chamado, falha na sincronização, disputa entre analistas (um vencedor e um 409), devolução e encerramento. Entregar status nas sequências 2, 1 e 1, conferir estado final e recibos. Terceiro Playwright verde. |
| M6 · regras e avaliação real | A regras restantes, B reabertura, C estados associados, D suíte completa | Exercitar artigo que resolve, complemento, reabertura, escopo e confiança. Registrar ≥ 90% global e zero falhas críticas para aprovar; se falhar, corrigir e repetir. |
| M7 · entrega | Incrementos integrados M1–M6 | Repetir instalação e os três fluxos em checkout limpo. Publicar comandos e métricas reais no README. Se houver deploy, verificar backup e restauração dos dois bancos. Presença, digitação e deploy são os primeiros itens adiáveis. |

### Distribuição concluída: M3

| Responsável | Entrega delimitada | Aceite antes da integração |
|---|---|---|
| C · interface | Ajustar login, chat, edição de rascunho e perfil ao protótipo; opções rápidas, limite de 30 e estados vazio, carregando, erro e reconexão. Trabalhar em `apps/web/app/` (exceto `api/`) e `apps/web/components/`. | Capturas desktop e mobile comparadas às telas de referência; navegação por teclado; testes dos estados reais da tela. |
| D · avaliações | Criar cenários de regressão da edição, confirmação obsoleta, limite e opções rápidas em `apps/web/server/evals/`, com resultado observado e efeitos proibidos. | Runner gravado e gate verde; se o prompt ou contexto mudar, produzir nova avaliação real versionada. |
| Integrador | Ligar as interações de C às APIs e ao estado persistido em `server/turno/`, `app/api/` e E2E; garantir que editar invalide a revisão vista e que o limite conte só mensagens digitadas. | E2E em build de produção com PostgreSQL real, incluindo recarga, revisão antiga e erro; lint, tipos, testes e CI verdes. |
| A e B | Sem mudança planejada em M3; apoiar apenas se surgir um caso reproduzível que exija regra de domínio ou contrato do legado. | Teste da regra ou do contrato no mesmo commit, sem alterar pastas de outra trilha. |

O integrador parte do M2 já integrado em `main`, distribui branches independentes e recebe C e D por commits pequenos. Mantém `packages/shared`, CI, README e decisões sob um único dono. Uma necessidade de novo contrato é proposta com exemplo mínimo e integrada separadamente antes do trabalho dependente, conforme as regras do paralelo.

### Distribuição executada: M4

| Responsável | Entrega delimitada | Aceite antes da integração |
|---|---|---|
| A · domínio | Vencimento do chamado, preservação do prazo original e previsão desde a transferência, com calendário e relógio injetados em `apps/web/server/domain/`. | Testes de sexta 17h50, fim de semana, feriado, prioridade e compromisso antes do prazo. |
| B · chamados | Seed relativo de Ana, leitura por dono e falha configurável da API em `services/tickets/`. | Contrato e isolamento no PostgreSQL; leitura degradada reproduzível, sem escrita indevida. |
| C · interface | Seletor de chamados, estado vencido, aviso de N2 e data recebida do servidor nas telas. | Comparação com `docs/prototipo/03-consulta-chamado.png` em desktop/mobile; vazio, erro e cache com data visível. |
| D · avaliações | Cenários de chamado vencido, consulta degradada, prioridade e pausa, em `apps/web/server/evals/`. | Efeitos proibidos explícitos e observações equivalentes, sem aprovar cenário pendente por suposição. |
| Integrador | Conectar consulta, cache identificado, transferência persistida, pausa imediata do agent, previsão e segundo E2E em `server/turno/`, `server/kernel/`, `app/api/` e `e2e/`. | E2E de Ana no build de produção e PostgreSQL, incluindo dado antigo sinalizado e previsão não vencida; CI verde. |

O integrador usa o commit M3 de `main` como base comum. A, B, C e D trabalham em branches com pastas exclusivas; qualquer mudança necessária em `packages/shared` é discutida e integrada antes dos consumidores.

### Distribuição da sprint M5

| Responsável | Entrega delimitada | Aceite antes da integração |
|---|---|---|
| Contrato, antes do paralelo | Validar `SincronizarStatusRequestSchema`, resposta de operação superada e projeção de console com exemplos de sequência 2, 1 e repetição de 1. | Mudança de `packages/shared` em commit separado, compatível com M1–M4. |
| A · domínio | Motivos de transferência, nível N1/N2 e estado da conversa com testes puros em `apps/web/server/domain/`. | Pedido sem chamado e devolução com nota não acionam escrita não autorizada. |
| B · chamados | `sincronizar_status` idempotente por vínculo e sequência, teste de entrega invertida e falha configurável em `services/tickets/`. | PostgreSQL: aplicar 2, receber 1 como superada, repetir 1 com o mesmo recibo e manter estado final. |
| C · interface | Console de Rafael, fila, filtros, histórico, Raio-X, assumir/devolver/encerrar e conflito 409 nas telas de `apps/web/app/` e `apps/web/components/`. | Duas abas, estado vazio, carregamento, falha, reconexão e disputa visíveis; versão esperada enviada. |
| D · avaliações | Cenários de pausa, pedido sem chamado, disputa e status invertido em `apps/web/server/evals/`. | Observações equivalentes e efeitos proibidos explícitos; zero falha crítica nova. |
| Integrador | Persistência do atendimento, rotas de console, sincronização opcional com o legado e terceiro E2E em duas abas. | Um vencedor e um 409 na tomada; fila e pausa sobrevivem a reinício e falha do legado; CI verde no PR antes do merge. |

O M5 demonstrou a disputa 409, retomada da operação e entrega 2→1→1 com o serviço real. O M6 consumiu entregas isoladas de A–D e passou o cenário de reabertura com recibo no legado. O M7 começou após merge e CI verde do M6; a worktree nova reproduziu setup e os quatro fluxos com navegador e bancos reais.

### Entrega da distribuição M6

| Responsável | Próxima entrega | Dependência e aceite |
|---|---|---|
| A · domínio | Reabertura dentro e fora de sete dias, compromisso antes do prazo, escopo e política de baixa confiança. | Cada regra do Anexo A em `regras.ts` com teste puro; nenhuma escrita por inferência isolada do modelo. |
| B · chamados | Reabertura idempotente e dados de demonstração para Carla. | Recibo estável, dono validado e teste em PostgreSQL. |
| C · interface | Estados de complemento e reabertura e explicação do encaminhamento. | UI exibe decisão e prazos recebidos, sem duplicar regra. |
| D · avaliações | Completar o corpus e o modo real por grupo. | Publicar acerto, custo e latência; ≥ 90% global e zero falhas críticas para aprovação. |
| Integrador | Integrar contratos, turnos, rotas e E2E de Carla; fechar M6 em sequência. | CI e cenários críticos verdes no PR de integração. |

## Passagem entre agentes

- Cada entrega informa **marco, branch e commit**, arquivos sob responsabilidade, cenário demonstrado, comandos e resultados, além de pendências com o agente que deve recebê-las. Antes do merge, rodar tipos, lint, testes da trilha e CI da branch de integração. Evals gravados rodam no CI, e o modo real produz as métricas da avaliação.
- Se uma trilha descobrir um contrato insuficiente, enviar ao integrador um exemplo mínimo de entrada, resultado esperado e consumidores afetados. Uma mudança isolada em `packages/shared` entra primeiro em `main`, com compatibilidade ou migração explícita. Só o trabalho dependente aguarda a nova base.
- O integrador recebe commits aprovados na branch do marco e executa o fluxo completo. Atualiza README e decisões quando mudarem. Ao integrar o marco em `main`, divulga o commit para as outras trilhas atualizarem suas bases.
- São bloqueios de entrega: dados de outro funcionário visíveis, mutação de rascunho sem confirmação vigente, chamado duplicado e resposta do agent enquanto a conversa aguarda ou recebe atendimento humano. O percentual agregado dos evals é acompanhado separadamente.
