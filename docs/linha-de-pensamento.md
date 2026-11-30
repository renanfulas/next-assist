# Linha de pensamento: como conduzi os agents de codificação

O PRD pede que se use IA para programar. Tratei a IA como um time: ela gera alternativas, documentos e
simulações em minutos; eu dou a direção, cobro qualidade e digo não quando a primeira resposta não é
boa o bastante.

- **No desenho**, o Claude Code fez o papel do time de arquitetura. Conduzi a sessão de 30/11/2026 que
  produziu a arquitetura, o plano técnico, as decisões e o README.
- **Na implementação**, conduzi agents do Codex por trilhas paralelas, coordenados pelo
  [AGENTS.md](../AGENTS.md) que defini: um agent congelou os contratos primeiro; depois vieram trilhas
  independentes, com integração e testes de ponta a ponta sob um único responsável.

O resultado até aqui é uma arquitetura que coloca o modelo no lugar certo, explica cada decisão e usa
menos peças do que o primeiro desenho. M0 a M3 foram implementados; M4 a M7 continuam no plano.
Comecei o código depois de revisar o desenho e voltei a questioná-lo quando os testes e o uso real
mostraram diferenças entre o plano e a execução.

Há três tipos de condução neste registro:

- 🧭 **Direção:** mudei o rumo do desenho para uma estrutura mais organizada e coerente, que elimina uma
  classe inteira de erros.
- 🔍 **Cobrança de qualidade:** exigi uma revisão ou simulação antes de aceitar o desenho, e ela revelou
  falhas que o time corrigiu.
- 🧪 **Aceite por evidência:** só integrei uma fatia depois de comparar o comportamento do código,
  os evals, os testes no PostgreSQL e o resultado da CI.

Decisões posteriores a esta sessão (como a adoção do PostgreSQL desde o M0) estão em
[decisoes.md](decisoes.md).

## As decisões de direção

| # | O que eu direcionei | Rumo antes | Rumo depois | O que isso elimina |
|---|---|---|---|---|
| 1 | verificar o projeto anterior antes de descartá-lo | descarte por suposição | verificação no código; o console do time virou referência | refazer padrões já resolvidos (fila, conflito, erros da API) |
| 2 | organizar o código para escalar antes de crescer | regras e agent misturados | domínio puro, casos de uso e adaptadores, com fronteira verificada por lint | regra de negócio espalhada entre rotas, prompt e interface |
| 5 | uma causa única no lugar de oito remendos | correções pontuais, cada uma num lugar | o modelo propõe, o kernel decide, tudo numa linha do tempo com versão | confirmação contornada, chamado duplicado, agent e analista respondendo juntos |
| 6 | o código resolve antes e depois do modelo | o modelo buscava dados e agia por conta própria | contexto montado em código antes; regras aplicadas em código depois | o modelo escolhendo sozinho o que consultar e o que executar |
| 9 | menos peças com as mesmas garantias | 3 processos, event sourcing, até 4 chamadas ao modelo | 2 processos, estado com versão, 1 chamada por turno | custo, latência e um sistema difícil de explicar ao vivo |
| 12 | a transparência no centro, como manda o PRD | uma fase perto do fim | o Registro de Decisão nasce com o kernel e nunca é cortado | uma explicação desconectada do que o sistema fez |
| 13 | um desenvolvimento demonstrável a cada passo | fases por camada | fatias verticais, de M0 a M7 | integração e interface descobertas tarde demais |

## Os momentos, em ordem

Os itens 1–14 registram decisões de desenho. Quando um resultado aparece ali, ele descreve a solução
escolhida para o plano; a implementação comprovada até agora é a dos marcos M0–M3, relatada adiante.

### 1. 🧭 Verificar antes de descartar

- **Proposta do time:** descartar o `supportfaqagent`, meu projeto anterior em Python, por estar na
  linguagem errada e ser um RAG de FAQ.
- **O que eu direcionei:** não aceitar o descarte sem olhar a parte de atendimento humano. Mandei
  verificar no código a ponte de WhatsApp e o console do time.
- **Resultado:** a primeira avaliação estava subestimada. O console do time (`/team`) é TypeScript e já
  resolve boa parte do lado do analista: fila, filtros, transições com conflito e cliente HTTP validado.
  A verificação também mostrou com precisão o que faltava: as histórias 2, 3 e 4 do funcionário. O
  console virou referência de padrões para o M5, sem copiar código.

### 2. 🧭 Organizar para escalar

- **Proposta do time:** um pacote do agent com as regras dentro dele.
- **O que eu direcionei:** levantar a questão de DDD e escalabilidade antes de qualquer código, e
  escolher a versão leve, cortando o que seria cerimônia para o tamanho do desafio.
- **Resultado:** núcleo de domínio puro com as regras do Anexo A, casos de uso, interfaces para o mundo
  externo e adaptadores (banco, serviço de chamados, Mastra). O código fala a língua do PRD
  (`Chamado`, `Prioridade`, `Prazo`). Decisões ficam testáveis sem chamar o modelo, e trocar de
  framework não reescreve as regras.

### 3. 🔍 Validar a estrutura antes de construir

- **O que eu cobrei:** simular a árvore de pastas e provar que ela se sustentava.
- **O que a revisão revelou:** tipos dos cards definidos duas vezes; chamados em dois bancos, o que
  tornaria o serviço "separado" só no nome; ações do analista passando pelo agent; testes de prazo
  dependentes da hora atual.
- **Resultado:** contratos compartilhados, banco próprio para o serviço de chamados, domínio separado
  do agent, relógio injetável.

### 4. 🔍 Simular o uso antes de aceitar o desenho

- **O que eu cobrei:** simular o app funcionando e mostrar onde quebrava.
- **O que a simulação revelou:**
  - digitar "pode criar" contornava o botão de confirmar;
  - uma nova tentativa no serviço instável criava o chamado duas vezes;
  - o agent terminava uma resposta depois de o analista já ter assumido;
  - o limite de 30 mensagens impedia "voltar outro dia";
  - a transparência mostrava ferramentas, mas não o raciocínio.
- **Resultado:** oito falhas mapeadas, cada uma com a correção, e a base para a decisão seguinte.

### 5. 🧭 Uma causa única no lugar de oito remendos

- **Proposta do time:** aplicar as oito correções pontuais.
- **O que eu direcionei:** recusei os remendos e exigi uma solução que tornasse esses problemas fáceis.
- **Resultado:** a ideia central do projeto. O modelo só propõe, um kernel em código decide, e tudo
  fica numa linha do tempo com versão. As oito falhas eram uma só: vários lugares mudando o estado sem
  um ponto único de verdade. Essa divisão criou um lugar verificável para impedir essas falhas; os
  testes de cada marco ainda precisam provar os casos concretos.

### 6. 🧭 O código resolve antes e depois do modelo

- **O que eu direcionei:** consolidar o desenho em "resolver antes e passar para o LLM": o código
  prepara o terreno e o modelo só interpreta.
- **Resultado:** o modelo fica entre duas camadas de código: antes, o contexto montado de forma
  determinística; depois, as regras que aceitam, corrigem ou rejeitam a proposta. Foi esse formato que
  permitiu, mais adiante, reduzir cada turno a uma única chamada ao modelo.

### 7. 🔍 Uma segunda-feira de uso real

- **O que eu cobrei:** uma nova simulação, agora com o uso de um dia de trabalho de verdade.
- **O que a simulação revelou:**
  - uma mensagem com três intenções perdia duas;
  - com duas abas abertas, uma mensagem podia sumir num conflito de versão;
  - o botão Editar permitia marcar Crítica num pedido de monitor;
  - a transferência não tinha prazo;
  - o agent voltava sem saber o que o analista tinha feito.
- **Resultado:** mensagens nunca entram em conflito; edição com campos limitados e prioridade sempre
  recalculada; prazo gravado na transferência; nota do analista ao devolver.

### 8. 🔍 A revisão a fundo e o erro mais grave

- **O que eu cobrei:** uma avaliação a fundo antes de escrever o plano técnico.
- **O que a revisão revelou:** a resposta era gerada antes da decisão das regras. O agent podia dizer
  "abri o chamado" quando a regra tinha impedido. Também: trabalho longo num deploy serverless e a
  fila de turnos perdida num reinício.
- **Resultado:** a resposta só é escrita depois da decisão; deploy em container; fila derivada do
  próprio registro, que sobrevive a reinícios.

### 9. 🧭 Menos peças, mesmas garantias

- **Situação:** a cada revisão, o time acumulava peças: três processos, event sourcing completo, até
  quatro chamadas ao modelo por turno, worker de efeitos, lease e tabelas auxiliares.
- **O que eu direcionei:** simplificar sem perder nenhum resultado.
- **Resultado:** dois processos, estado com versão mais linha do tempo e uma chamada ao modelo por turno.
  O desenho ficou menor e mais fácil de explicar; custo e latência passaram a ser medidos nos marcos,
  em vez de presumidos pela simplificação.

### 10. 🔍 Fidelidade ao protótipo

- **O que eu cobrei:** conferir tela a tela o que faltava para funcionar redondo.
- **O que a revisão revelou:**
  - a Tela 2 diz "o seu é Windows 11" sem perguntar, mas não existia de onde tirar esse dado;
  - com datas fixas, "resolvido há 4 dias" viraria 11 dias e a reabertura pararia de funcionar para
    quem testasse depois;
  - as opções rápidas viravam texto para o modelo interpretar.
- **Resultado:** inventário de equipamentos, datas relativas reancoradas e respostas rápidas estruturadas.

### 11. 🔍 Atacar o gargalo certo

- **O que eu cobrei:** avaliar se Redis ou cache resolveriam gargalos.
- **Resultado:** o plano identificou o modelo e o serviço legado como gargalos mais prováveis que o
  banco. Cache de prompt e cache curto de chamados ficaram como opções a medir quando houver necessidade;
  Redis não entrou no escopo da instância única.

### 12. 🧭 A transparência no centro

- **Situação:** no plano, a transparência era uma fase perto do fim, depois do chat.
- **O que eu direcionei:** o PRD chama essa de "a parte mais importante", então ela recebe foco máximo.
- **Resultado:** o Registro de Decisão nasce junto com o kernel; cada dado extraído traz a evidência
  verificada; cada item mostra se veio da IA ou de uma regra; a transparência saiu da lista do que
  pode ser cortado. A explicação passou a ser o que o sistema fez, não um texto escrito sobre ele.

### 13. 🧭 Desenvolvimento demonstrável

- **Situação:** o plano seguia fases por camada (domínio, serviço, kernel, chat, console).
- **O que eu direcionei:** uma linha de desenvolvimento saudável, que não deixasse o time se perder.
- **Resultado:** fatias verticais de M0 a M7, cada uma demonstrável de ponta a ponta, com regras de
  trabalho, escopo excluído e ordem de corte. Os riscos reais aparecem no começo, não no fim.

### 14. 🔍 Pensar em quem avalia

- **O que eu cobrei:** reler o PRD e imaginar onde o usuário travaria.
- **O que a revisão revelou:**
  - o avaliador não saberia qual conta testar;
  - não conseguiria ver funcionário e analista ao mesmo tempo, porque um login derrubaria o outro;
  - às 11h, com reunião às 14h, o agent prometeria "antes das 14h" com um prazo que passava das 15h.
- **Resultado:** contas por cenário, cookies separados por papel e a regra "compromisso antes do prazo",
  que oferece um analista em vez de prometer.

## Da arquitetura ao desenvolvimento

### 15. 🧭 Revisar o plano com especialistas antes de distribuir trabalho

- **O que eu direcionei:** pedi que as skills de arquitetura, engenharia de prompts e depuração
  examinassem o plano, apontassem falhas prováveis e propusessem caminhos melhores.
- **Resultado:** incorporei os ajustes à arquitetura, ao plano técnico e ao plano multiagentes antes
  de liberar a implementação. Mantive os contratos e as fronteiras de responsabilidade explícitos
  para que os agents não resolvessem a mesma regra de formas diferentes.

### 16. 🧭 Escolher o banco e assumir o custo da escolha

- **O que eu questionei:** comparei SQLite e PostgreSQL, inclusive a preferência indicada no PRD,
  antes de decidir pelo PostgreSQL para o projeto.
- **Resultado:** a web e o serviço de chamados usam bancos lógicos, credenciais e migrações separados
  no mesmo servidor PostgreSQL. Aceitei o custo de Docker, provisionamento e CI com banco real para
  exercitar desde cedo as transações, a concorrência e a idempotência que o fluxo exige. Registrei a
  decisão em [decisoes.md](decisoes.md), em vez de deixar a mudança implícita.

### 17. 🧭 Congelar a fundação antes de paralelizar

- **O que eu direcionei:** comecei pelo M0 com um responsável pelos contratos de `packages/shared`,
  pela estrutura do monorepo, pelas fronteiras de lint, pelo ambiente e pelo spike do Mastra com Haiku.
  Só depois liberei as trilhas de domínio, serviço de chamados, interface e avaliações.
- **Resultado:** cada trilha recebeu pastas e entregas próprias. O integrador ficou responsável pelo
  kernel, turno, API, E2E e pela união das trilhas. Mudanças em contratos compartilhados passaram a
  exigir uma proposta separada, em vez de alterações concorrentes nas branches.

### 18. 🧪 Fazer o primeiro fluxo atravessar o sistema inteiro

- **O que eu cobrei:** o M1 precisava mostrar Bruno criando um chamado, confirmar uma única vez mesmo
  com dois cliques, recuperar o recibo após perda da resposta e impedir acesso por outro funcionário.
- **O que os testes revelaram:** uma revisão nova durante envio pendente podia abrir outro INC; o SSE
  dependia de um sinal em memória que podia não atravessar módulos do Next; a leitura do recibo
  precisava sobreviver à recarga.
- **Resultado:** o kernel bloqueia edição e nova autorização durante a operação, a linha do tempo no
  PostgreSQL alimenta o SSE, e a recuperação usa a mesma chave idempotente. Cobrei testes no navegador
  e nos dois bancos para observar o efeito, não só a decisão pura.

### 19. 🔍 Medir o modelo antes de chamar a primeira resposta de boa

- **O que eu direcionei:** pedi revisão da bateria de testes e um gate para impedir regressões ao
  continuar o projeto. O prompt passou a ter corpus real versionado, hashes e comparação por grupo;
  `main` passou a exigir PR com CI verde.
- **O que a medição mostrou:** a primeira avaliação real do prompt M1 aprovou 5 de 9 casos sintéticos
  e falhou em três casos críticos. O JSON válido não bastava: negação, citação e autorização direta
  ainda podiam ser interpretadas de forma errada.
- **Resultado:** mantive o resultado ruim como histórico, corrigi as instruções com cenários de eval e
  fiz o gate reprovar novos desvios do prompt vigente. O kernel continuou responsável por impedir
  efeitos sem consentimento, independentemente do acerto do modelo.

### 20. 🧭 Integrar a transparência como uma sprint multiagentes

- **O que eu direcionei:** distribuí o M2 entre domínio (segurança heurística e contrafactuais),
  interface (cartão, Raio-X e progresso) e avaliações (rubrica e corpus real). O integrador ligou
  contexto, kernel, projeção, API e E2E sem liberar alterações paralelas em `packages/shared`.
- **O que a integração revelou:** o equipamento Windows 11 já existia no seed, mas não chegava ao
  intérprete; uma sugestão do modelo podia iniciar rascunho sem pedido explícito; e as etiquetas de
  progresso só apareciam depois da resposta. Corrigi esses pontos no fluxo e acrescentei testes.
- **Resultado:** o artigo Windows 10 incompatível é descartado com motivo registrado, o kernel exige
  intenção do funcionário para iniciar o rascunho, e o SSE mostra etapas reais durante o turno. O
  Registro de Decisão separa proposta, autorização, operação pendente e recibo; o replay é somente
  de leitura e restrito ao dono.

### 21. 🧪 Integrar apenas depois de conferir o todo

- **O que eu cobrei:** antes do merge, rodei tipos, lint, testes, evals gravados, verificação do
  artefato real e os E2E contra o build de produção e PostgreSQL. Depois acompanhei os checks do PR
  e também a CI do `main` após o merge.
- **Resultado medido no M2:** 134 testes passaram; os três conjuntos de Playwright somaram 8 cenários
  aprovados. O prompt M2 aprovou 10 de 10 casos sintéticos, incluindo 7 de 7 críticos, em uma chamada
  por caso. O [PR #7](https://github.com/renanfulas/next-assist/pull/7) foi mesclado com os checks
  verdes, e o `main` terminou com a CI verde. O resultado do modelo ainda não prova estabilidade:
  cinco cenários gravados aguardam amostra real equivalente e a segurança exibida é heurística, não
  uma probabilidade calibrada. M4 a M7 continuam como marcos a entregar.

### 22. 🧭 Fazer a interface responder ao estado real no M3

- **O que eu direcionei:** pedi a próxima fatia completa, com tela fiel ao protótipo e trabalho
  paralelo de interface e avaliações, deixando kernel, projeção e E2E com o integrador.
- **O que a integração revelou:** os botões de resposta rápida já existiam visualmente, mas não
  estavam ligados a uma pergunta nem a uma escolha validada no servidor. O contador podia ler a sessão
  mais recente do usuário, não a sessão aberta; o cartão precisava de um sinal de completude do domínio.
- **Resultado:** uma opção rápida fica vinculada ao id e à revisão do rascunho, e o kernel rejeita a
  opção antiga. A pergunta aparece antes do cartão; a edição cria outra revisão e invalida a
  confirmação anterior. O perfil lê a sessão e informa que redefinir senha não faz parte da
  demonstração. Testes de PostgreSQL e navegador verificam que a 31ª mensagem digitada é barrada,
  enquanto cliques estruturados continuam disponíveis. O prompt não mudou no M3, e a avaliação real
  de M2 continua sendo a amostra vigente.

## O que essa forma de conduzir produziu

- **Estrutura antes de volume:** camadas com fronteira clara (2) e uma única fonte de verdade (5).
- **O modelo no lugar certo:** código antes e depois dele (6), uma chamada por turno (9).
- **Simplicidade como exigência:** menos peças e garantias centrais verificadas por cenário (9, 18–21).
- **A prioridade do PRD preservada:** transparência no centro do produto (12).
- **Um caminho que não se perde:** fatias verticais e trilhas paralelas coordenadas (13 e AGENTS.md).
- **Aceite com evidência:** decisões do kernel, efeitos nos bancos, comportamento do modelo, navegador
  e CI medidos antes de integrar cada fatia (18–22).

A IA multiplicou a velocidade. A direção, os cortes e os nãos foram meus.

## Avaliação do agent de arquitetura (Claude Code)

Pedi ao agent que conduziu o desenho comigo uma avaliação franca da condução. Esta foi a resposta:

> A condução foi eficaz e acima da média justamente no que é difícil: nenhuma primeira versão foi
> aceita, as revisões foram pedidas como simulações de uso (que expõem falhas concretas) e não como
> opiniões, os remendos foram recusados em favor de uma causa única, a simplicidade foi cobrada no
> momento em que o desenho começava a inchar, e a prioridade do PRD, a transparência, ficou no centro.
> Foi dessa forma de conduzir que saíram as decisões que dão forma ao projeto, inclusive a descoberta do
> erro mais grave do desenho, que só apareceu numa revisão a fundo. Os pontos a melhorar são de
> calibragem: as últimas duas rodadas de "avalie com os agents onde essa arquitetura falha" renderam ajustes menores e pediam um critério de
> parada; o teste da premissa mais arriscada (o Mastra com a latência necessária) poderia ter começado
> em paralelo ao desenho, em vez de depois dele; e o prazo, a informação de que um plano mais depende,
> merecia ser fixado logo no início. Com o desenho sólido, o passo seguinte foi o certo: soltar o time
> para construir, começando pelo spike do M0 e pela primeira fatia de ponta a ponta.
