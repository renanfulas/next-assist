# Decisões

A [linha de pensamento](linha-de-pensamento.md) narra como conduzi o desenho com o Claude Code em
30/11: as simulações que pedi, o que elas revelaram, os remendos que recusei. Este arquivo pega o fio
a partir daí e segue até hoje, decisão por decisão, enquanto esse desenho virou código em trilhas de
Codex coordenadas pelo [AGENTS.md](../AGENTS.md) que escrevi. Uso os mesmos três marcadores: 🧭
direção, 🔍 cobrança de qualidade, 🧪 aceite por evidência.

Cada decisão registra o que escolhi, por que, e o que descartei no debate — a alternativa descartada
não é formalidade, é o outro lado da conversa que tive com os agents antes de decidir. O arquivo nunca
reescreve uma decisão passada: quando uma muda, entra uma nova, e a seção final marca a antiga.

## As bases do desenho (30/11)

Estes são os pilares que saíram da sessão de arquitetura — o "quê" das decisões que a linha de
pensamento explica em detalhe o "como".

- 🧭 **IA interpreta, kernel decide.** O modelo nunca chama ferramenta de escrita; ele só propõe. Um
  kernel em código decide e executa, o que mantém a decisão testável sem modelo e alinhada ao Anexo
  A. Descartei deixar o modelo chamar as ferramentas de escrita diretamente.
- 🧭 **A resposta nasce depois da decisão, nunca antes.** Descartei fazer streaming do texto do
  modelo antes do kernel decidir — o agent nunca pode anunciar uma ação que a regra impediu.
- 🧭 **Uma chamada ao modelo por turno**, com o contexto inteiro montado em código. Descartei
  ferramentas de leitura com vários passos: custa mais, demora mais, e a central de ajuda cabe
  inteira numa única chamada.
- 🧭 **Estado da conversa com versão + linha do tempo de eventos**, em vez de event sourcing
  completo com `reduce` ou estado sem versão. Protege contra o analista assumir no meio do turno sem
  a complexidade de reconstruir tudo a partir de eventos.
- 🧭 **Dois processos**, web (com os turnos) e serviço de chamados — não três. Um `runtime` separado
  só para os turnos não trazia ganho com uma instância.
- 🧭 **Registro de Decisão por turno como fonte única da transparência.** Descartei um painel montado
  à parte a partir do texto do modelo: a tela nunca pode descrever algo que não aconteceu, e essa é a
  parte que o PRD chama de mais importante.
- 🧭 **Evidência por dado extraído, verificada no código**, não a autoavaliação do modelo. Combate
  dados inventados e torna o "entendeu" do modelo verificável.
- 🧭 **Desenvolvimento em fatias verticais, M0 a M7**, em vez de fases por camada. Algo demonstrável
  a cada marco, riscos aparecem cedo.
- 🔍 **Verificar o `supportfaqagent` antes de descartá-lo.** Escrevi do zero em TypeScript — o PRD
  exige TypeScript e Mastra/LangGraph.js, e o projeto anterior era Python, um RAG de FAQ, não um agent
  com ações — mas, em vez de descartar de cara, mandei conferir a ponte de WhatsApp e o console do
  time. O console (`ask-host-genius`, rotas `/team`) é TypeScript e já resolve fila, filtros,
  transições com conflito e cliente HTTP validado com Zod. Virou referência de padrões para o
  console do analista (M5), sem copiar código nem backend Python — ele não cobre as histórias 2–4 do
  funcionário e segue outro protótipo visual.
- 🧭 **Claude Haiku como modelo padrão**, não um modelo maior. As decisões críticas são regras do
  kernel, não do modelo, então não preciso pagar pelo mais capaz.
- 🧭 **Separar autorização, operação durável e recibo do legado** em três conceitos, para que uma
  resposta perdida depois do commit admita recuperação com a mesma chave e número, em vez de anunciar
  sucesso ao autorizar ou declarar falha definitiva no timeout.
- 🧭 **Confirmar por rascunho e revisão**, com uma operação por revisão confirmada, em vez de usar só
  o id do rascunho ou o id do clique: edição invalida consentimento antigo, e duplo clique converge
  para o mesmo efeito.
- 🧭 **Campos obrigatórios e ambiguidade continuam impedindo a escrita.** Descartei liberar a criação
  por justificativa do modelo ou por esgotar três perguntas — o mesmo problema em aberto exige
  atualização confirmada, e lacuna precisa de esclarecimento ou ajuda humana.
- 🧭 **Consentimento por texto vinculado à mensagem atual, autor autenticado e revisão exibida**, não
  à presença do trecho ou à proposta isolada do modelo: negação, citação ou pedido de edição podem
  conter uma frase que parece afirmativa.
- 🧭 **Vencido em foco segue o Anexo A, e a fila conta a previsão a partir do encaminhamento.**
  Preserva o prazo vencido, encaminha a N2 e explica o que ocorre na Tela 3, em vez de só oferecer
  transferência ou usar o tempo restante negativo como previsão.
- 🧭 **Replay reproduz a decisão com entrada, contexto, relógio, calendário e regras versionados**,
  não com dados e regras atuais — só assim comparo a ação original mesmo depois de a política mudar.
- 🧭 **Contabilizar só as chamadas efetivas ao modelo por turno**: clique estruturado usa zero,
  texto em geral uma. Planejei uma segunda tentativa para a rejeição, mas ela nunca saiu do código —
  hoje uma falha de interpretação vira direto "interpretação indisponível", sem retentar.
- 🧭 **Versão esperada nos comandos do console, com analista responsável guardado.** Duas abas
  disputando a mesma conversa produzem uma atribuição e um conflito observável, não "última escrita
  vence".
- 🧭 **Sincronização de status ordenada por vínculo, com recibo de operação superada registrado.**
  Uma transferência atrasada pode chegar depois de o analista já ter assumido; descartei confiar
  apenas na idempotência de cada operação isolada.

## Banco, modelo e processo de trabalho (30/11)

- 🧭 **Congelei os contratos em M0 com um único agent responsável**, e deixei as trilhas A–D
  integrarem incrementos por cenário a partir daí — em vez de quatro implementações independentes dos
  mesmos contratos. Reduz a espera pelo fim de uma camada inteira e evita disputa por arquivo.
- 🧭 **Designei o integrador na própria fundação** e pedi quatro interpretações reais no spike do
  M0, antes de liberar qualquer trilha — em vez de escolher o integrador pela ordem de conclusão e
  medir só se o schema validava. Isso preservou o conhecimento dos contratos num único lugar e expôs
  divergências de sentido do modelo antes de distribuir trabalho.
- 🧭 **Comecei com SQLite em WAL**, aceitando reavaliar o PostgreSQL só se a contenção medida ou
  múltiplas máquinas exigissem — depois **adotei PostgreSQL desde o M0**, substituindo essa escolha:
  o projeto precisava validar o mesmo banco com escritas concorrentes no desenvolvimento, CI e deploy,
  com um servidor hospedando os dois bancos lógicos do produto. A intenção inicial de usar Drizzle
  nas consultas não foi implementada; a escolha vigente é SQL parametrizado direto pelo `pg`, com
  migrações SQL versionadas por serviço. Esta escolha reduz abstrações e preserva controle explícito
  sobre consultas, locks e transações. O custo aceito é manter SQL e mapeamentos tipados manualmente.
  Drizzle permaneceu como dependência sem uso em `apps/web` e `services/tickets` até 02/12, quando foi
  removida dos `package.json`; sua adoção será reconsiderada se boilerplate ou divergências entre
  esquema e consultas virarem custo recorrente (ver abaixo).
- 🧪 **Validei o Mastra com um spike real antes de prosseguir**, em vez de declarar o framework
  aprovado por decreto. O resultado: 4 de 4 JSONs válidos, mas só 2 de 4 ações esperadas, durações de
  2,8 a 9,2 segundos, e uma orientação ("desinstale o cliente VPN") que não estava no artigo da base
  de conhecimento. Decidi prosseguir mesmo assim — a falha era de qualidade semântica do prompt, não
  do framework — e deixei para a trilha de avaliações medir regressão, com o kernel bloqueando
  qualquer efeito indevido independentemente do que o modelo dissesse.
- 🧭 **O eval entrou gravado na CI desde o início**, mostrando as divergências em vez de escondê-las:
  os quatro resultados reais do spike tinham três desvios de qualidade por conteúdo não fundamentado,
  e até o M1 a suíte ainda não observava efeitos do kernel. Decidi falhar por schema, regressão ou
  efeito proibido, com modo estrito na validação final, em vez de mascarar as divergências como
  aprovação ou travar a CI antes mesmo de existir kernel.
- 🧭 **Separei o seed idempotente da web das migrações**, para que reinstalar preservasse conversas e
  repusesse contas e artigos de demonstração sem recriar o esquema inteiro.

## M1 — Confirmar uma vez, recuperar o recibo, isolar por dono

- 🧭 **Reservei o turno no PostgreSQL antes de processar**, retomando operações pendentes com a
  mesma chave em vez de processar só em memória ou anunciar sucesso na autorização: a resposta 202
  não implica efeito no legado, e a linha do tempo precisa sobreviver a um reinício.
- 🧪 **Exercitei o M1 no navegador e no PostgreSQL real**, com contas temporárias, em vez de aprovar
  só com testes puros dos contratos. O E2E prova que o recibo chega ao chat, permanece após recarregar
  a página, e que outra sessão não lê nem confirma a conversa de alguém; o smoke HTTP confere uma
  única operação e um único chamado depois de um duplo clique.
- 🔍 **O teste real revelou o Haiku sugerindo resposta e transferência ao mesmo tempo**, mesmo diante
  de um pedido explícito de abrir incidente. Corrigi no kernel: a intenção autenticada e os dados
  verificados apresentam o rascunho, nunca escrevem antes da confirmação — o modelo não decide esse
  fluxo sozinho.
- 🔍 **600 tokens de saída truncavam uma proposta real.** Subi o limite para 1.600 e versionei o
  prompt de abertura (v2), que passou a distinguir pedido de abertura de pedido de atendimento humano
  depois de eu criar o cenário de eval correspondente.
- 🧪 **Complementei o E2E do M1** com revisão antiga, campos faltantes e isolamento da idempotência —
  os testes no navegador, no HTTP e nos dois bancos observam efeitos que um runner puro de contratos
  não consegue provar.
- 🔍 **O teste de concorrência revelou que cinco conversas simultâneas podiam esgotar o pool de
  conexões** enquanto esperavam o modelo responder. Separei as conexões de advisory lock do pool de
  consultas, para que um turno lento numa conversa não travasse as outras.
- 🧭 **Bloqueei edição e nova autorização enquanto a operação do rascunho está pendente ou aplicada.**
  Uma segunda revisão antes do recibo chegar podia criar outro INC; agora o turno repetido ganha
  registro, sem uma segunda mensagem de sucesso.
- 🧭 **A operação persistida, e não um payload recém-calculado, é a que entra na linha do tempo** em
  caso de colisão — e uma recusa definitiva do legado também fica registrada, nunca some em silêncio.
- 🧪 **Simulei o legado indisponível em portas isoladas no E2E de envio pendente**, em vez de depender
  de um mock de função ou de indisponibilidade casual. O caso confirmou a falha de duas revisões antes
  da guarda, e que a retomada usa a mesma chave.
- 🧭 **A linha do tempo também é conferida por polling no SSE**, a cada segundo, além do sinal local em
  memória: o Next pode carregar a rota de entrada e a de stream em módulos separados, perdendo
  notificações entre eles; o polling garante que o recibo persistido chegue ao chat mesmo numa subida
  fria.
- 🧭 **O gate do eval passou a reprovar qualquer desvio novo ou pendência não observada**, inclusive
  divergência do kernel — o runner anterior deixava passar uma ação errada do kernel sem efeito
  proibido, e as dívidas do M0 ficaram nomeadas explicitamente até o M6.
- 🧪 **O E2E da CI roda contra o build de produção**, e um dos casos força a perda do primeiro recibo
  depois do commit no legado — o servidor de desenvolvimento não comprova o runtime publicado, e a
  recuperação após perda precisa ser exercitada em todo PR, não só localmente.
- 🧭 **Protegi `main` com PR e o check `verify` atualizado, inclusive para administradores.** CI verde
  só impede regressão se a regra de branch bloquear merge e push sem passar pelo check; mantive zero
  aprovações obrigatórias para não travar o fluxo de um único mantenedor.

## M2 — Transparência, replay e evidência

- 🧭 **O Registro de Decisão persiste os próprios argumentos do kernel**, e o replay oferece leitura
  somente ao dono. Isso permite comparar ação, regras, estado e operação com o relógio congelado no
  momento da decisão, em vez de inferir contexto a partir de dados atuais ou chamar o modelo de novo.
  Versões ou registros antigos sem contexto completo ficam marcados como indisponíveis.
- 🧪 **A primeira avaliação real do prompt M1 (nove chamadas Haiku) aprovou só 5 de 9 ações**, com
  três falhas críticas de interpretação. Mantive esse resultado ruim no histórico em vez de escondê-lo,
  e exigi que a CI passasse a reprovar qualquer desvio além dessa linha de base — não bastava supor
  que o spike M0 representasse o prompt em produção.
- 🔍 **O seed registrava Windows 11 no equipamento, mas o turno não usava esse dado.** Corrigi para
  consultar o equipamento pelo dono autenticado e descartar o artigo do Windows 10 como incompatível
  antes mesmo de chegar ao modelo, com origem e motivo auditáveis — em vez de confiar na menção
  eventual do sistema dentro da mensagem.
- 🧭 **Uma sugestão isolada do modelo não inicia um rascunho.** Exigi pedido explícito do funcionário
  ou rascunho já existente; o kernel bloqueia a ação `propor_rascunho` quando ela tenta começar o
  fluxo por conta própria.
- 🧭 **O progresso é persistido por etapa, e o recibo associado pela operação**, não pela versão da
  conversa — as etiquetas devem refletir consultas reais durante o turno, e o recibo precisa continuar
  ligado à decisão certa mesmo depois de a versão avançar.
- 🧭 **A segurança aparece como heurística explicada, nunca como autorização.** Os componentes são
  auditáveis, mas dez casos sintéticos não calibram uma probabilidade nem validam um limiar de
  transferência por conta própria — descartei apresentar a pontuação como chance estatística. (Essa
  decisão foi substituída em parte depois; ver a seção final.)
- 🧪 **A execução v4 do prompt observou 10 de 10 casos sintéticos e 7 de 7 críticos**, uma chamada por
  caso. Substituí a linha de base ativa pelo prompt M2, conservando M0 e M1 como histórico — o gate
  passou a rejeitar qualquer desvio observado a partir daí. (Substituída depois pelo corpus M6; ver a
  seção final.)

## M3 — Telas fiéis ao protótipo

- 🧭 **Cada opção rápida fica vinculada ao id e à revisão do rascunho.** O clique precisa ser validado
  pelo kernel sem passar pelo modelo, e uma opção antiga não pode alterar uma revisão nova — descartei
  enviar o texto do botão como mensagem para o modelo interpretar.
- 🧭 **A projeção do rascunho devolve `confirmavel` pronto.** A interface não deve recalcular
  completude por sentinelas de apresentação; só o domínio conhece os campos obrigatórios e a
  prioridade.
- 🧭 **A cota de mensagens vem da sessão do cookie, lida no momento**, não da sessão mais recente do
  usuário, que podia mostrar outra contagem; os controles estruturados continuam disponíveis depois de
  30 mensagens digitadas, porque a reserva do turno só incrementa texto, em transação.
- 🧭 **A projeção do chat preserva 500 eventos**, não 100: 100 não cobriam uma sessão de 30 turnos com
  progresso e decisões. 500 atendem o cenário do M3, mas não resolvem histórico ilimitado — isso
  continua esperando paginação.
- 🧭 **O perfil mostra dados da sessão e diz que redefinir senha está indisponível**, em vez de
  simular um e-mail enviado ou aceitar qualquer senha sem efeito: autenticação real e envio de e-mail
  estão fora do escopo do desafio, e a tela não deve prometer uma ação que não existe.

## M4 — Consulta e chamado vencido

- 🧭 **O cache de chamados por dono foi persistido no banco da web**, não guardado num `Map` do
  módulo: leitura e processamento do Next podem carregar módulos separados, e o último valor em
  memória simplesmente não chegava ao turno. O PostgreSQL guarda origem e horário para a consulta
  degradada.
- 🧭 **Seleção e confirmação revalidam no legado mesmo dentro do TTL de 30 segundos do cache.** Um
  chamado pode ter mudado nesse intervalo; falha de leitura mostra dados anteriores identificados, mas
  isso nunca autoriza transferência automática nem escrita.
- 🧭 **`prazoRespostaEm` fica como está até o legado distinguir primeira resposta de atualização
  interna.** `atualizadoEm` também muda numa atualização interna; recalcular o prazo a partir dele
  inventaria uma garantia que não existe para o funcionário.

## M5 — Atendimento humano e console do analista

- 🧭 **A transferência para um analista grava numa transação local, com o chamado vinculado opcional.**
  Pedido de ajuda humana precisa funcionar antes mesmo de existir um chamado, e durante
  indisponibilidade do legado — descartei condicionar a fila e a pausa a uma escrita bem-sucedida no
  chamado.
- 🧭 **Funcionário e analista usam cookies de sessão separados por papel**, porque os dois precisam de
  chat e console em abas simultâneas; cada rota valida a sessão e o papel correspondentes, sem um
  cookie compartilhado trocando a identidade da outra aba.
- 🧭 **Mensagens e transições do analista também são versionadas na mesma conversa.** Tomada,
  resposta, devolução e encerramento precisam observar a atribuição atual; um comando com versão
  antiga recebe 409 com o estado atualizado, nunca "última gravação vence".
- 🧭 **A transferência local continua independente do status do chamado.** Pedido sem chamado e falha
  no legado não podem impedir a fila nem reativar o agent — o vínculo com o chamado gera uma operação
  opcional no outbox, não uma condição bloqueante.
- 🧭 **Sincronização de status pendente é retomada nas leituras e no stream do M5**, sem um
  trabalhador de fundo dedicado — operação e recibo duráveis bastam para recuperar sem um novo turno,
  e isso atende o cenário demonstrado com uma única instância.

## M6 — Cobertura, confiança e qualidade do modelo

- 🧭 **Uma checagem de duplicidade que muda o destino da confirmação exige nova revisão.** A
  confirmação precisa autorizar exatamente a operação exibida, mesmo quando o servidor migra uma
  criação para complemento ou reabertura — nunca converter o tipo em silêncio no clique.
- 🧭 **A sincronização de status pendente é serializada com o turno de reabertura da mesma conversa**,
  em vez de correr em paralelo: um status atrasado não pode sobrescrever uma reabertura recém-aplicada.
- 🧭 **Um artigo só é publicado literalmente depois de eu revisar título, corpo e aplicabilidade no
  código.** Conteúdo alterado no banco pode conter instrução maliciosa relevante, que o kernel
  repetiria sem perceber — não bastava confiar na seleção por título e na resistência do modelo a
  prompt injection.
- 🧭 **Troquei a heurística só exibida por um indicador rastreável que transfere abaixo de 0,5.** A
  confiança bruta do modelo não justifica um efeito por conta própria; o registro preserva a regra e os
  componentes que levaram ao número.
- 🧪 **Substituí o gate real do M2 pelo corpus completo do M6 na CI**: 30 de 30 propostas sintéticas
  passaram, zero falhas críticas. O gate passou a comparar identidade do prompt e exigir ≥ 90%, com M1
  e M2 ficando como histórico.
- 🧭 **Consentimento vazio do provedor é tolerado só em proposta sem confirmação.** O JSON estruturado
  às vezes preenche um campo opcional vazio; a ação de confirmar continua sob contrato Zod estrito, com
  revisão e evidência exigidas.
- 🧪 **Regravei o corpus M6 com o prompt v8** (lendo a janela de reabertura de `POLITICA`) e quatro
  casos novos de consentimento ("Manda ver.", "Sim, pode.", "Pode criar?", "Pode criar se o gestor
  aprovar."), aceitando 33 de 34. A única divergência, "Manda ver.", não é um risco: o kernel só deixa
  de confirmar e reapresenta o botão. Ajustar o prompt para esse caso isolado seria sobreajuste, então
  deixei como está.

## M7 — Entrega

- 🔍 **Num volume de banco novo, `pg_isready` respondia antes de os scripts de inicialização
  terminarem**, e a primeira migração perdia a conexão. Corrigi o setup para esperar conexão aos dois
  bancos da aplicação antes de migrar, e validei a correção repetindo em outro volume novo e na
  reinstalação idempotente.

## Depois da entrega: pendências técnicas (01/12)

Com M0 a M7 integrados, voltei ao código para fechar o que tinha ficado como dívida explícita ou que
só aparece ao usar o sistema por mais tempo — a mesma cobrança de qualidade da linha de pensamento,
agora aplicada linha a linha.

- 🧭 **Concentrei os números de política em `POLITICA` (`regras.ts`)** e montei o texto de cada regra
  a partir deles. Prazo, limiar e limite estavam repetidos em calendário, segurança, fila e interface;
  uma mudança ao vivo tocava vários arquivos e podia deixar o texto da regra divergente do número
  real.
- 🧭 **Tipei o rascunho com `CamposRascunhoSchema` em `packages/shared`**, limitando a edição aos
  campos editáveis do próprio schema. Um `Record<string, unknown>` escondia campos inválidos até a
  confirmação e obrigava cada consumidor a reparsear; agora o contrato rejeita valor fora do domínio
  direto na borda.
- 🧭 **Separei o kernel (código e dados da resposta) da redação em português (`server/redacao`).**
  Texto embutido no kernel misturava política e apresentação, e travava testes por causa de uma frase
  — a resposta só é escrita depois da decisão, nunca antes.
- 🧭 **Quebrei o turno em etapas nomeadas** — contexto, interpretação, decisão, gravação, efeito — uma
  por arquivo. O orquestrador tinha 600 linhas e 22 imports; cada funcionalidade nova passa a tocar só
  a etapa dela, e a decisão fica testável sem banco.
- 🔍 **A lista fixa de frases de consentimento aceitava "pode criar" e recusava "manda ver" ou "sim,
  pode".** Troquei para confirmar pela intenção que o próprio modelo classifica, rebaixando a
  expressão regular a uma triagem de bloqueios — autor, mensagem, trecho literal e revisão exibida
  continuam obrigatórios, e negação, condição, pergunta ou citação continuam barradas no kernel.
- 🧭 **Padronizei as mensagens de commit na 3ª pessoa do presente** ("Calcula", "Documenta") — é a
  forma dos exemplos do `AGENTS.md` e de todos os commits desde o M2; a palavra "imperativo" tinha me
  levado a "Implemente" em alguns commits de 30/11, que ficam como estão, sem reescrever o histórico
  publicado.
- 🧭 **Mantive o id `reabertura.7-dias`** mesmo com a janela vindo de `POLITICA`. Esse id vai para
  Registros de Decisão já gravados e para o replay; renomear exigiria um alias na projeção e no
  replay, ou uma nova `VERSAO_REGRAS`, e o texto da regra já mostra o número vigente.
- 🧭 **O orçamento de perguntas é contado por revisão com lacuna**, e, ao esgotar, oferece um analista
  sem transferir de fato. A contagem (`perguntasFeitas`) fica no rascunho, calculada pelo servidor;
  transferir sozinho tiraria a escolha do funcionário, e liberar a criação contrariaria a regra de
  obrigatórios.
- 🔍 **Um emoji podia cair exatamente na posição 120 de um título cortado por `slice`**, partindo-o
  pela metade; o `jsonb` do Postgres recusava o registro, e o turno ficava pendente para sempre,
  travando os turnos seguintes da mesma conversa. Troquei o corte para respeitar grafemas, e o
  contrato passou a recusar NUL e emoji partido antes de chegar ao banco.
- 🧭 **Pus teto de tamanho em todo texto e corpo de requisição que entra pelas fronteiras**
  (`LIMITES` e `LIMITE_CORPO_BYTES` em `packages/shared`). Sem teto, uma mensagem de megabytes ia
  inteira ao modelo, ao banco e ao legado. Esses números são contrato de fronteira, não regra do
  Anexo A, por isso ficam fora de `POLITICA`; contam unidades UTF-16, como `maxLength` e `.max`, para
  que tela, rota e serviço meçam igual. Descartei cortar o texto em silêncio em vez de recusar.
- 🧭 **Carrego feriados por `FERIADOS_ATENDIMENTO` no orquestrador e gravo o calendário no turno.**
  A regra útil já aceitava feriados, mas os chamadores passavam uma lista vazia; isso podia antecipar
  vencimento e previsão e também deixava o replay sem a configuração real. O kernel continua puro,
  recebe o calendário como dado e o replay lê o calendário persistido. Escolhi configuração do
  ambiente para manter datas regionais fora do domínio e do código executável.
- 🧭 **Faço da web responsiva a estratégia mobile de ponta a ponta.** As sessões por papel, a linha
  do tempo e os recibos já são partilhados com desktop; um app nativo ou escrita offline duplicaria
  contratos e enfraqueceria confirmação e idempotência. Registrei jornadas móveis por funcionário e
  analista, breakpoints e critérios de toque, teclado, reconexão e aceite no plano técnico.
- 🧭 **Preparei o deploy para uma VPS própria com Docker Compose, não Fly.io** (a proposta original
  do plano técnico). Dockerfiles para web e tickets, um compose de produção que não publica Postgres
  nem tickets na internet — só a web, em loopback, atrás do reverse proxy que já serve o resto do
  site — e o passo a passo em `docs/deploy.md`. Validei o build e a execução da imagem da web de
  verdade; a do tickets segue o mesmo padrão comprovado, mas não revalidei depois de corrigir um
  travamento do Docker Desktop local durante o build. Decidi, a seu pedido, deixar o login sem trava
  de acesso por enquanto, mesmo aceitando qualquer senha — documentado como risco aberto, não como
  lacuna esquecida.
- 🧭 **Acrescentei checagem de Origin (CSRF) e rate limit em memória nas rotas de escrita**, a
  seu pedido, depois de deixar o login sem trava de acesso. `origemPermitida` recusa pedido cujo
  `Origin` aponta para outro host, comparando só o host — não o protocolo, que o reverse proxy da
  VPS pode trocar antes de chegar ao Next. Sem `Origin`, deixa passar: é assim que o smoke test e
  os testes de API do Playwright continuam funcionando sem precisar imitar um navegador. O
  limitador é por chave (IP no login, id do usuário em entradas e comandos do console), janela
  fixa de um minuto, sem Redis — mesma lógica de instância única já decidida para o projeto.
  Descartei exigir `Origin` sempre presente, que quebraria essas ferramentas sem fechar um ataque
  real: um formulário cross-site que finge JSON ainda envia `Origin`, só que errado.
- 🧭 **Limito a interpretação do modelo a 20 segundos, registro falhas sem dados privados e giro a
  varredura de status pendentes.** O signal aborta o provider e uma corrida com deadline garante que
  o lock do turno seja liberado mesmo se ele não obedecer ao cancelamento. A recuperação global usa
  uma coluna de última tentativa, lote atômico com `SKIP LOCKED` e intervalo de 30 segundos; mantém
  sequência por conversa e a chave idempotente do legado. Não introduzi worker ou Redis: a retomada
  global continua dependendo de tráfego no console e a retomada individual de nova leitura/entrada.

## Manutenção modular (02/12)

- 🧭 **Dividi os três módulos longos por responsabilidade e preservei suas fachadas e garantias.**
  O chat delega painéis visuais, o serviço de chamados separa consultas e operações de escrita, e o
  kernel mantém `decidir.ts` como entrada enquanto o pipeline de mensagem fica em módulo próprio.
  Testes de caracterização vieram antes das extrações. A camada de chamados só será aceita após os
  testes de rollback e idempotência executarem contra PostgreSQL real; a indisponibilidade local do
  banco está registrada em [plano-refatoracao-modulos.md](plano-refatoracao-modulos.md).

## Decisões substituídas ou ainda não implementadas

Debater de novo uma decisão à luz do código real é parte da mesma condução — esta lista é o
retrospecto desse debate, não uma correção silenciosa das seções acima.

- **SQLite, sem Redis** (30/11) — substituída por "Adotar PostgreSQL desde o M0" (30/11); a parte
  "sem Redis" continua valendo.
- **Cache de prompt e cache curto de chamados em memória** (30/11) — o cache de chamados foi
  substituído por "Persistir o cache de chamados por dono no banco da web" (30/11); o cache de prompt
  nunca saiu do plano: `interpretar.ts` não marca `cache_control`.
- **Manter Mastra como primeira escolha e LangGraph.js como alternativa a testar** (30/11) —
  substituída por "Prosseguir com Mastra como adaptador do modelo" (30/11).
- **Contabilizar chamadas efetivas por turno, com uma nova tentativa após rejeição** (30/11) — a
  nova tentativa nunca saiu do plano: hoje cada turno de texto faz uma única chamada, e falha vira
  "interpretação indisponível".
- **Manter SQLite em WAL para a demonstração local...** (30/11) — substituída por "Adotar PostgreSQL
  desde o M0" (30/11).
- **Versionar migrações SQL transacionais por serviço e usar Drizzle nas consultas** (30/11) — o uso
  do Drizzle nunca saiu do plano. Foi substituída pela decisão vigente: manter SQL parametrizado
  direto pelo `pg` nas consultas e migrações SQL por serviço. A dependência Drizzle sem uso foi
  removida dos `package.json` em 02/12. Reavaliar Drizzle se repetição de consultas, erros de
  mapeamento ou custo de refatorar esquema se tornarem recorrentes; uma futura adoção deve ser
  incremental por repositório e manter invariantes de transação, concorrência e idempotência.
- **Executar eval gravado na CI com divergências de base visíveis** (30/11) — substituída em parte
  por "Reprovar novos desvios ou pendências do eval" (30/11); o eval gravado continua rodando na CI.
- **Versionar uma avaliação real e sintética do prompt M1 com hashes de prompt e corpus** (30/11) —
  substituída por "Substituir a linha de base ativa pelo prompt M2" (30/11).
- **Exibir segurança como heurística explicada, sem usá-la como autorização** (30/11) — substituída
  em parte por "Usar indicador heurístico rastreável para transferência abaixo de 0,5" (01/12);
  continua sem autorizar escrita por conta própria.
- **Substituir a linha de base ativa pelo prompt M2 e conservar M0/M1 como histórico** (30/11) —
  substituída por "Substituir o gate real M2 pelo corpus completo M6 na CI" (01/12).
