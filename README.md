# Nexo Assist

[![CI](https://github.com/renanfulas/next-assist/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/renanfulas/next-assist/actions/workflows/ci.yml)

Projeto de um assistente de service desk de TI. Pelo chat, o funcionário poderá tirar dúvidas, consultar seus chamados, conferir um rascunho antes de enviá-lo e pedir ajuda humana. O analista terá acesso ao histórico da conversa e ao motivo do encaminhamento.

**Estado atual — M0 a M4 integrados; M5 em integração.** Domínio, serviço de chamados, chat, kernel, turnos duráveis e evals estão integrados. M2 acrescentou o Raio-X da decisão; M3 alinhou login, chat e perfil ao protótipo. M4 permite a Ana escolher um chamado vencido, ver o prazo original e a nova previsão desde a transferência, e entrar na fila N2 com o assistente pausado. A consulta degradada mostra a origem e o horário dos dados salvos. O M5 acrescenta o console do analista, comandos versionados e sincronização opcional do status de um chamado vinculado. O [spike inicial](docs/spike-mastra-haiku.json) permanece como histórico; a [avaliação real atual](docs/evals/README.md) mede o prompt M2, que não mudou no M5.

| Para quem quer… | Onde começar |
|---|---|
| Entender como uma mensagem vira uma decisão | [Arquitetura e fluxo do turno](docs/arquitetura.md) |
| Implementar ou revisar um marco | [Plano técnico M0–M7](docs/plano-tecnico.md) |
| Distribuir o trabalho entre agentes | [Plano multiagentes](docs/plano-multiagentes.md) e [instruções do repositório](AGENTS.md) |
| Entender por que uma escolha foi feita | [Registro de decisões](docs/decisoes.md) |
| Conferir o fluxo esperado | [Login, chat, console e perfil](docs/prototipo/) |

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

O seed da web cria Bruno, Ana, Carla e Diego como funcionários, Rafael como analista, oito artigos e o equipamento Windows 11 de Bruno. O seed do serviço cria seus chamados de demonstração, inclusive três de Ana e um vencido. Podem ser repetidos sem redefinir conversas existentes. Se `INC-20311` já pertencer a outro dono num banco usado, o seed reserva `INC-30311` para Ana; escolha o chamado pela lista, sem fixar o número. Use os e-mails `nome@nexo.local` com qualquer senha não vazia no login de demonstração.

As rotas `/api/sessao`, `/api/conversa`, `/api/entradas` e `/api/stream` estão conectadas ao chat. Cada entrada recebe um `turnoId`; a linha do tempo e as operações pendentes ficam no PostgreSQL. O chat mostra “verificando o envio” até o recibo do serviço confirmar o número. `/api/decisoes/{turnoId}` lê o registro completo e `/api/decisoes/{turnoId}/replay` compara a decisão registrada ao kernel atual. Ambas são somente de leitura e restritas ao dono autenticado. O navegador nunca envia o id do dono do chamado. O M5 usa cookies separados para funcionário e analista, permitindo chat e console em abas simultâneas. O login continua sendo de demonstração, sem autenticação real.

Com os servidores em execução, `pnpm smoke:m1` confirma pelo HTTP que dois cliques da mesma revisão geram uma operação e um INC. `pnpm e2e` executa os fluxos no Chrome, incluindo recibo após recarregar, isolamento entre funcionários, transparência, o chamado vencido de Ana e a disputa de atendimento no console. `pnpm exec playwright test --config apps/web/server/evals/playwright-m1.config.ts` cobre limites de M1; `pnpm exec playwright test --config apps/web/server/evals/playwright-pendente.config.ts` cobre envio pendente; `pnpm exec playwright test --config apps/web/server/evals/playwright-m4.config.ts` desliga a leitura do legado e verifica o cache identificado sem transferência automática. As suítes criam contas temporárias e as removem ao terminar. `TICKETS_DROP_FIRST_RESPONSE=true` e `TICKETS_FAIL_READS=true` simulam falhas distintas no processo do legado.

O [M3](docs/sprints/m3-fidelidade.md) acrescenta escolha rápida de afetados, edição que invalida confirmação anterior, contador de 30 mensagens e perfil. O [M4](docs/sprints/m4-consulta.md) acrescenta o seletor, a transferência N2 persistida e a leitura anterior com data. O cache de chamados fica no banco da web, identificado pelo dono, com TTL de 30 segundos (`TICKETS_CACHE_TTL_MS`). A seleção e a confirmação exigem consulta vigente; se o legado falhar, a tela pode mostrar dados antigos sem autorizar escrita ou encaminhamento automático.

No [M5](docs/sprints/m5-atendimento-humano.md), Rafael usa `/console` para filtrar a fila, buscar conversas, consultar histórico e Raio-X, assumir, responder, devolver com nota ou encerrar. Cada comando envia `versaoEsperada`: uma disputa retorna HTTP 409 com a conversa atual, sem substituir silenciosamente o responsável. Um pedido humano sem chamado entra na fila N1; vencido ou prioridade Crítica vai a N2. O agent permanece pausado na fila e enquanto o analista atende. Se houver chamado vinculado, a mudança de status segue por operação durável e idempotente; a fila não depende da disponibilidade do legado.

Na integração do M5, typecheck e lint passaram, os testes unitários somaram 180 aprovações, o conjunto E2E passou em 9/9 e a retomada da operação no PostgreSQL da web passou em 2/2. A validação final da CI e o merge do marco ainda estão em andamento.

`pnpm eval` executa os cenários gravados sem chamar o modelo. Os nove cenários do intérprete com contexto equivalente ao corpus real atual foram aprovados; cinco ainda aguardam amostra equivalente. No kernel, 21 cenários têm observação aprovada, inclusive seis novos de M4; dois efeitos de integração antigos são verificados nos E2E com PostgreSQL. A CI reprova novo cenário sem observação, divergência do kernel ou desvio observado no artefato real atual. `pnpm eval -- --strict` exige todos os cenários aprovados para a validação global prevista em M6. A CI roda o build de produção nos testes de navegador, força a perda do primeiro recibo e simula leitura degradada.

O [relatório da avaliação real do prompt M2](docs/evals/README.md) registra **10/10 casos sintéticos aprovados, incluindo 7/7 críticos**, em uma chamada por caso. O resultado anterior, 5/9, permanece disponível para comparação. `pnpm --filter @nexo/web eval:real` refaz as chamadas com a chave local; a CI confere hashes do prompt e do corpus, cobertura e ausência de desvios no artefato versionado. Uma amostra por caso não mede variabilidade entre chamadas.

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

- **Abrir ou complementar.** O funcionário confere título, descrição, tipo, categoria, prioridade e afetados. O mesmo problema em aberto gera rascunho de atualização. Se houver dúvida entre chamados, o funcionário identifica o correto. Editar o rascunho exige confirmar a nova revisão.
- **Recuperar um envio.** Se o serviço criar o chamado e a resposta se perder, o chat mostrará “verificando o envio”. Ao reabrir a conversa, o servidor retoma a mesma operação, recupera o número e publica uma única confirmação.
- **Consultar e transferir.** Ao selecionar um chamado vencido, o funcionário vê o prazo original e o encaminhamento automático a N2. A previsão de atendimento conta do encaminhamento. Um pedido explícito também transfere a conversa, mesmo antes de existir chamado. O agent pausa desde a entrada na fila até a devolução pelo analista.
- **Voltar outro dia.** A conversa, o rascunho, as operações pendentes e o estado de atendimento são persistidos. O analista pode assumir, devolver com nota ou encerrar o atendimento. Uma sincronização de status pendente é retomada em leituras e streams posteriores.

## O que o funcionário poderá conferir

No cenário de Bruno, o artigo do erro 809 se aplica ao Windows 10, mas o equipamento cadastrado usa Windows 11. A etiqueta mostrará qual fonte foi consultada. O cartão “Por quê?” explicará o descarte e a regra de prioridade. O Raio-X mostrará a evidência, o que foi interpretação do modelo, o que o kernel decidiu e, depois da confirmação, o resultado do serviço de chamados.

O cartão e o Raio-X mostram a proposta, a ação do kernel, regras, descartes, correções, evidências verificadas, consultas com duração e o recibo quando recebido. O painel apresenta um **indicador heurístico** de segurança com seus componentes e contrafactuais determinísticos da prioridade; esse indicador ainda não é uma probabilidade calibrada nem substitui as regras do kernel. O replay usa dados e relógio registrados para comparar ação, regras, estado e operação prevista sem rede nem escrita; registros antigos sem contexto completo ou de outra versão são indicados como indisponíveis. O [relato da sprint M2](docs/sprints/m2-transparencia.md) descreve entregas e limites.

## Roteiro de demonstração previsto

| Marco | Conta ou situação | Resultado que será verificado |
|---|---|---|
| M1 | Bruno relata VPN 809 no Windows 11 e confirma duas vezes | Um único INC, inclusive após reinício com recibo perdido |
| M2–M3 | Bruno abre o detalhe da decisão e edita o rascunho antes de confirmar | Artigo descartado e prazo explicados; confirmação anterior à edição perde validade |
| M4 | Ana consulta o próprio chamado vencido | Seletor, atraso explicado, encaminhamento a N2 e agent pausado |
| M5 | Rafael assume pelo console; outro funcionário pede ajuda sem ter chamado | Conversas chegam à fila com resumo; o agent só retoma após devolução |
| M6 | Carla relata que o problema do SAP voltou quatro dias após a resolução | Rascunho de reabertura e confirmação antes da escrita |

## Qualidade, custo e escolhas técnicas

Cada regra terá um teste determinístico e cada comportamento do agent terá um cenário de avaliação. Os testes de navegador serão introduzidos com os fluxos de abertura, consulta de vencido e atendimento humano. A suíte combinará propostas gravadas no CI com execuções reais para medir acerto, custo por conversa e latência da primeira etiqueta e da resposta final.

**Critério de entrega:** meta global de pelo menos 90% nos cenários reais e zero falhas críticas nos cenários de privacidade entre donos, confirmação vigente, duplicação e pausa do agent. Os resultados medidos serão publicados por grupo a partir das execuções.

No GitHub, `main` exige PR atualizado com o check `verify` verde. Push direto, force push e exclusão da branch estão bloqueados, inclusive para administradores. O check roda testes, evals, build e os E2E contra o PostgreSQL real.

| Escolha planejada | Motivo e custo |
|---|---|
| TypeScript estrito e schemas Zod em `packages/shared` | UI, turno e legado partilham contratos verificáveis. Mudanças exigem coordenar os consumidores. |
| Mastra com Claude Haiku | O spike M0 retornou 4/4 propostas válidas, mas só 2/4 ações esperadas. O prompt M2 atingiu 10/10 em casos sintéticos, uma chamada por caso. O kernel continua a bloquear efeitos sem autorização; são necessárias mais amostras e cenários para medir estabilidade. |
| Um servidor PostgreSQL com dois bancos | A web e o legado têm acessos e migrações independentes. A configuração local e o CI passam a precisar de um serviço de banco. |
| Oito artigos no contexto | Facilita explicar qual artigo se aplica ao equipamento. Uma central maior justificaria busca dedicada. |

O deploy é opcional no M7. A proposta é usar PostgreSQL persistente, credenciais por serviço, backup dos dois bancos, limite por sessão e orçamento diário do modelo. Com mais tempo, as prioridades são calibrar a confiança com decisões de analistas e medir quantos atendimentos terminam no chat.

## Ordem de desenvolvimento

M0 estabelece contratos e CI com um responsável. Depois entram quatro trilhas paralelas de domínio, serviço de chamados, interface e avaliações. O responsável pelo M0 segue como integrador e fecha os marcos na ordem M1–M7. A distribuição inclui pastas, primeira entrega e critérios de aceite para cada responsável. [Plano de trabalho multiagentes](docs/plano-multiagentes.md)
