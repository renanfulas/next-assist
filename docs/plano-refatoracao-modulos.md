# Plano técnico — divisão de módulos de manutenção

## Objetivo e limite

Reduzir o tamanho de arquivos que misturavam responsabilidades sem alterar contratos, interface,
ordem de decisão, acesso ao PostgreSQL ou efeitos observáveis. O critério de sucesso é facilitar a
localização de mudanças mantendo as garantias existentes.

## Estratégia segura

1. Registrar o comportamento público com testes antes de mover código.
2. Extrair por responsabilidade coesa, preservando os contratos de entrada existentes.
3. Manter fachadas nos caminhos de importação usados pelos consumidores.
4. Rodar os testes de caracterização antes e depois, além de tipos e lint.
5. Só aceitar mudanças que alteram persistência depois de validar os cenários no PostgreSQL real.

## Divisões realizadas

### Chat do funcionário

`apps/web/components/attendance-chat.tsx` mantém coordenação, estado e envio da conversa. Os painéis
do rascunho e de consulta/detalhe de chamado, ícones e formatação visual de data foram para
`attendance-chat-panels.tsx`. A caracterização adicionada verifica labels acessíveis e as ações
apresentadas.

**Aceite executado:** o teste passou com 4/4 casos antes e depois da extração; typecheck da web e
ESLint direcionado passaram. O arquivo de coordenação caiu de 865 para 494 linhas.

### Repositório do serviço de chamados

`services/tickets/src/repository.ts` continua como barrel dos exports públicos. A implementação foi
separada em consultas, criação, atualização, reabertura, sincronização de status e helpers comuns.
Cada operação mantém SQL parametrizado, validação de dono, chave idempotente, advisory lock e o
mesmo `PoolClient` entre `BEGIN` e `COMMIT` ou `ROLLBACK`.

Antes da extração foi acrescentado um caso que provoca falha ao gravar o histórico e espera rollback
da alteração do chamado e da chave idempotente. Os cenários de replay, conflito, isolamento,
concorrência, reabertura e ordenação de status existentes continuam como contrato.

**Aceite pendente:** typecheck, lint e testes de health passaram. Os 30 testes que precisam de
PostgreSQL foram ignorados sem `TICKETS_DATABASE_URL`. A tentativa com o ambiente configurado não
conectou: Docker Desktop/PostgreSQL local não iniciou. O novo caso de rollback precisa passar contra
PostgreSQL antes do merge.

A suíte completa da web também foi executada: 255 testes passaram e 7 falharam por timeout de conexão
nos cenários PostgreSQL; 4 foram ignorados. Os testes de kernel e UI passaram isoladamente, então a
falha da suíte completa ficou nos testes que dependem do banco indisponível.

### Kernel

`decidir.ts` conserva a API pública, validação global, bloqueios e despacho. O pipeline de mensagens
foi extraído para `decidir-mensagem.ts`; os tipos e helpers compartilhados ficaram em
`decidir-tipos.ts` e `decidir-comum.ts`. O pipeline continua sequencial e conserva a ordem explícita
das prioridades. O kernel permanece puro: sem banco, rede, modelo, Next ou Mastra.

Antes da extração foi acrescentado um teste para a precedência das guardas de privacidade e do
redirecionamento fora de escopo em relação à baixa confiança.

**Aceite inicial:** os testes de kernel e replay passaram (30/30); typecheck da web e ESLint dos
arquivos do kernel passaram.

## Revisão, correções e avanço do plano (02/12)

As três extrações já estavam presentes no workspace quando esta etapa começou. A revisão registrou
testes para os contratos, corrigiu duas regressões e retomou os gates de integração. Não houve mudança
de dependências.

### UI

- Os testes de SSR existentes cobrem presença do cartão e estados de consulta, cache, erro, atualização
  e recibo. Cinco testes dos painéis agora verificam callbacks, estados desabilitados, acessibilidade,
  seleção, comandos de atualização/reabertura e formatação de data; junto com os quatro de SSR, passam
  9/9.
- O novo smoke Playwright usa `/?preview=1` para evitar dependência de banco e exercita 390 e 360 px
  em Chromium e WebKit. Em Next com Turbopack, hidratação, edição, confirmação, saída do analista e
  overflow passam nos dois browsers. A primeira medição encontrou botões de 35 px; a regra mobile
  passou a exigir 44 px nas ações do rascunho, no botão de retry e no envio da conversa. O smoke
  agora mede todos os botões do rascunho em 390 e 360 px; 6/6 testes passam nos dois browsers.
- Com o servidor dev webpack padrão, a CSP bloqueia `unsafe-eval` e o cliente não hidrata. O harness
  usa Turbopack para exercitar interações sem enfraquecer a CSP; o build de produção não pôde ser
  gerado neste Windows porque `output: standalone` falhou ao criar symlinks (`EPERM`).
- Os E2E existentes continuam cobrindo confirmação/replay, edição e seleção de chamado, mas dependem
  de PostgreSQL e não substituem o smoke móvel sem backend.

### Serviço de chamados

- Doze testes de contrato sem PostgreSQL cobrem replays, conflitos de idempotência, isolamento,
  sequência superada, uso de um cliente e protocolo de rollback para falhas após começar criação,
  atualização, reabertura e sincronização. Todos passam. Esses testes verificam a sequência de comandos
  emitida pela aplicação; não simulam atomicidade nem locks do servidor PostgreSQL.
- Os 30 testes de integração existentes continuam exigindo PostgreSQL. A conexão local não iniciou;
  os testes reais de concorrência, locks e rollback seguem pendentes. Na execução ampla, 14 testes
  passaram, 30 foram ignorados e os hooks de três arquivos estouraram o timeout ao tentar conexão.
  Docker Desktop está instalado, mas seu serviço está parado e esta sessão não tem acesso para iniciá-lo;
  `localhost:5432` recusa conexões.

### Kernel

- As novas regressões exercitam guardas globais, precedência do pipeline, imutabilidade e chamada do
  callback de confirmação. Um caso combina pedido de complemento com compromisso antes do prazo e
  passou a reproduzir a regra documentada de oferecer atendimento humano. A causa era a preparação de
  atualização antes da avaliação do compromisso; a ordem foi invertida mantendo as guardas anteriores.
  Os 31 testes de `decidir.test.ts` passam.
- Não é necessário testar o produto cartesiano de todas as etapas do pipeline. Quando uma regra nova
  puder competir com outra e alterar o efeito, deve entrar um caso de precedência explícito.

### Varredura ampla

- `pnpm --filter @nexo/web test`, após as correções: 49 arquivos passaram; 7 falharam (265 testes
  passaram, 4 foram ignorados). As sete falhas são conexões recusadas em testes de integração com o
  PostgreSQL local, que não está em execução; kernel e UI estão verdes.
- `pnpm --filter @nexo/tickets test`: 14 testes passaram e 30 foram ignorados; hooks de inicialização
  de três arquivos de integração falharam por timeout de conexão com PostgreSQL. Os 12 novos testes
  de contrato passaram isoladamente.
- Typechecks de web e serviço, `git diff --check` e os 9 testes isolados de UI passaram.

### Correções aplicadas e aceite local

- O kernel agora avalia compromisso antes da preparação de complemento; o teste de precedência que
  expunha a divergência passou. Guardas de privacidade, escopo e transferência explícita continuam
  antes dessa regra.
- Em telas de até 640 px, botões do rascunho, retry e envio têm altura mínima de 44 px. Os testes
  medem todos os botões do cartão em 360 e 390 px.
- Comparação com `HEAD` confirmou os exports públicos existentes de `repository.ts`, `decidir.ts` e
  `attendance-chat.tsx`; o repositório segue como barrel e não houve alteração em package manifests
  ou lockfile.
- Aceite local executado: kernel, replay e UI 44/44; contratos e health do serviço 14/14; smoke
  mobile 6/6 em Chromium e WebKit; typechecks e lint completo da web passaram. A suíte ampla da web
  ainda tem sete falhas exclusivamente por ausência de PostgreSQL (265 testes passam e 4 são
  ignorados). Os gates de integração do repositório continuam abertos até rodar contra PostgreSQL real.

## Gate final antes do merge

- Executar `pnpm --filter @nexo/web test` com PostgreSQL disponível e sem timeouts de conexão.
- Executar `pnpm --filter @nexo/tickets test` com PostgreSQL disponível; exigir 30/30 testes,
  incluindo o rollback recém-adicionado.
- Executar typecheck e lint das duas aplicações e revisar `git diff --check`.
- Confirmar que lockfile e dependências não mudaram por causa desta refatoração.
- Comparar os contratos exportados de `repository.ts`, `decidir.ts` e os estados renderizados do chat.

Enquanto o PostgreSQL estiver indisponível, a extração do repositório de chamados permanece sem
aceite de integração, mesmo que tipos, lint e health passem.
