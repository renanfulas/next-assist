# Nexo Assist — Arquitetura (v5)

## Princípio

**O código monta o contexto, o modelo propõe, o kernel decide, a linha do tempo registra.**
O kernel é puro. Ele autoriza a ação e descreve o efeito. O orquestrador executa o efeito e compõe a resposta ao funcionário com o resultado registrado.

## Transparência: o centro do projeto

O PRD diz que esta é a parte mais importante. Por isso ela não é uma tela: é um artefato que todo
turno produz, o **Registro de Decisão**. As etiquetas, o detalhe, o console e os evals leem dele.
Nada na tela de transparência é escrito à parte; se não está no registro, não aconteceu.

### O que o registro contém

| Bloco | Conteúdo | Quem produz |
|---|---|---|
| **Entendeu** | intenção + cada dado extraído com a **evidência** (id da mensagem, autor e trecho exato) | modelo aponta a origem e o servidor confere a autoria e o texto no evento original |
| **Consultou** | cada leitura, com resultado resumido e duração ("3 chamados abertos · 140 ms") | código |
| **Considerou e descartou** | alternativas com motivo ("artigo VPN 809: vale só para Windows 10; o seu é Windows 11") | modelo + código |
| **Decidiu** | a ação e as **regras do Anexo A aplicadas**, citadas pelo nome | kernel |
| **Resultado** | identificador da operação, estado do envio e número real do chamado quando o recibo chega | orquestrador com o recibo do legado |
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
- **Reprodutível:** o turno preserva o estado anterior, a entrada efetiva (clique ou proposta validada), os dados de contexto usados na decisão, o instante, o calendário e a versão das regras. O replay usa a implementação correspondente e compara ação, regras e efeitos previstos, sem rede nem escrita. Se a versão estiver indisponível, informa a limitação.
- **Confiança:** o painel explica os componentes de um indicador heurístico. Os evals verificam se a interpretação corresponde ao sentido da mensagem, inclusive negações. A presença de uma citação só comprova sua origem.
- **Privado:** o registro do turno é visível só para o dono e para analistas.

### Implementação da transparência no M2

O contexto consulta os equipamentos pelo dono da sessão antes de chamar o intérprete. Se o único sistema conhecido é Windows 11, o artigo do erro VPN 809 restrito a Windows 10 é descartado pelo código, com motivo e origem no registro. Uma menção conflitante na mensagem torna a aplicabilidade indeterminada, sem presumir qual sistema está em uso. O prompt não pode recomendar passos de um artigo incompatível. A proposta do modelo não inicia rascunho por si só: o kernel exige pedido explícito de abertura ou um rascunho já existente.

Cada etapa consultada gera evento de progresso com cursor próprio, publicado pelo SSE enquanto o turno acontece. O estado de progresso some da projeção quando o turno termina. O Registro de Decisão separa proposta, decisão, operação pendente e recibo; a projeção associa o recibo pelo identificador da operação, mesmo quando a versão da conversa avançou. A leitura do registro completo e o replay exigem a sessão do dono.

O indicador de segurança é uma conta heurística com fatores expostos, sem calibração estatística; ele nunca autoriza escrita. Desde o M6, valor inferior a 0,5 aciona transferência com regra identificada. O valor é calculado pelo domínio e registrado com seus componentes; a confiança bruta declarada pelo modelo não decide sozinha. Os contrafactuais da prioridade são calculados pelo domínio com o mesmo calendário da decisão.

### Interações do M3

Quando um rascunho interno ainda não informa quem foi afetado, a projeção oferece opções rápidas vinculadas ao id e à revisão desse rascunho. O clique segue diretamente ao kernel, sem interpretar texto pelo modelo. Uma opção antiga é rejeitada; uma escolha válida atualiza os campos, recalcula a prioridade quando há urgência conhecida e cria uma nova revisão que precisa de confirmação própria. “Não sei” preserva o rascunho sem inventar afetados. A interface recebe `confirmavel` calculado pelo domínio; ela não deduz completude a partir dos textos exibidos.

O contador de 30 usa a sessão identificada pelo cookie atual. Somente entradas do tipo mensagem incrementam a cota, em transação com a reserva do turno; cliques de confirmação, edição e resposta rápida continuam disponíveis. O snapshot lê até 500 eventos recentes da conversa para conservar as mensagens de uma sessão completa. Conversas muito longas precisarão de paginação posterior.

### Consulta e transferência no M4

O seletor envia `selecionar_chamado` com o número visto; o servidor localiza o chamado somente na lista do dono autenticado. O domínio preserva `prazoRespostaEm` como prazo original e não reinicia a primeira resposta ao ver apenas `atualizadoEm`. Se o chamado aberto está vencido após consulta vigente, o kernel muda a conversa para `aguardando_analista` e cita `transferencia.vencido`. O turno grava o número em foco, nível N2, motivo, instante da transferência e nova previsão em `conversas`; a previsão nasce do instante da transferência, não da abertura. O assistente não responde a mensagens posteriores enquanto a conversa estiver na fila.

O cache de chamados fica em `cache_chamados` no banco da web, por `dono_id`, com TTL de 30 segundos. A persistência permite que rotas do Next com módulos separados usem o mesmo último resultado. A consulta degradada expõe origem e horário dos dados; seleção e confirmação exigem revalidação no legado, mesmo durante o TTL. Sem leitura vigente, a seleção não altera o foco nem transfere. A tela recebe vencimento, prazo e previsão do servidor. O contrato atual do legado não distingue primeira resposta de atualização interna; o domínio já aceita esses instantes quando o contrato evoluir.

### Atendimento humano no M5

O plano puro de transferência escolhe N1 por padrão e N2 para chamado vencido ou prioridade Crítica. A conversa entra em `aguardando_analista` mesmo sem chamado, com motivo e previsão quando calculável. O pedido sem chamado não cria número nem operação no legado. O kernel bloqueia a resposta do agent desde a fila e durante `analista_atendendo`.

O console lê a mesma linha do tempo e os Registros de Decisão do chat. Lista fila, conversas do analista, conversas com agent e todas, com busca por pessoa, área, chamado ou última mensagem. A sessão do analista tem cookie próprio; o servidor confere o papel antes de listar, ler ou executar comandos. O histórico mostra mensagens, transições e o Raio-X associado à resposta do agent. Os chamados exibidos são consultados com o id do funcionário obtido da conversa, nunca do navegador.

`assumir`, `mensagem_analista`, `devolver` e `encerrar` trazem `versaoEsperada`. O domínio puro valida estado e atribuição; o orquestrador usa `SELECT ... FOR UPDATE` para comparar e gravar estado e evento na mesma transação. Um comando sobre versão antiga retorna HTTP 409 com a projeção atual. Mensagem e encerramento exigem o analista responsável. A devolução com nota pode ocorrer na fila ou durante atendimento e retoma o agent; o encerramento leva a `encerrada`. O botão do console oferece devolução depois de assumir.

Com chamado vinculado, transferência, tomada e encerramento com opção de resolver gravam `sincronizar_status` no outbox local. A operação carrega a versão pós-transição como sequência e só confirma o efeito após recibo do serviço. O legado ordena a sequência por vínculo conversa–chamado; uma entrega antiga recebe recibo `superada` e não regride o status. Repetir a mesma chave retorna seu recibo. Falha de sincronização deixa a operação pendente, com fila e pausa preservadas; leituras do console, stream e processamento posterior retomam pendências. Não há varredura automática nem trabalhador de fundo no M5.

### Cobertura do atendimento no M6

O contexto oferece ao modelo apenas chamados do dono autenticado. Pedido explícito de complemento ou reabertura de um chamado selecionado gera rascunho com ação e número alvo. O kernel compara esse destino com o estado vigente do legado na confirmação. Aberto recebe complemento; resolvido há até sete dias pode reabrir; depois da janela, um novo INC exige revisão e confirmação. Se um rascunho antigo mudar de criação para atualização ou reabertura pela checagem de duplicidade, o kernel apresenta uma nova revisão antes de escrever. A operação carrega idempotência e o sucesso exige recibo do legado.

Pendências de `sincronizar_status` da conversa são entregues sob o mesmo advisory lock do turno, antes de avaliar nova reabertura. Uma pendência ainda sem recibo bloqueia a reabertura. Isso impede que um status antigo chegue depois da reabertura e devolva o chamado à fila. Os testes cobrem também a sequência invertida no serviço.

O código seleciona no máximo um artigo aplicável e relevante. A resposta literal só usa título, corpo e aplicabilidade presentes no catálogo revisado no código; uma alteração de banco não ganha publicação automática. O modelo não escreve a resposta final de prazo ou envio. Pergunta de solução com pedido distinto de abertura recebe orientação do artigo primeiro e mantém o pedido mencionado na resposta. Assunto comprovadamente fora de TI é redirecionado; assunto misto pede esclarecimento. Compromisso explícito antes do prazo oferece analista sem marcar o chamado como vencido.

## Processos

| Processo | Papel |
|---|---|
| `apps/web` (Next.js, Node runtime) | telas, API, turnos do agent, SSE |
| `services/tickets` (Hono) | sistema legado simulado, banco próprio, falhas configuráveis |

Os dois processos de aplicação usam um servidor PostgreSQL. Localmente, o Docker Compose mantém os dados em volume nomeado. No deploy opcional, web e legado mantêm conexão com um PostgreSQL persistente. A web continua em instância única para coordenar turnos e conexões SSE.

## Fluxo de um turno

1. Validar sessão, papel, limite e entrada. Em uma transação, deduplicar por conversa e `clienteId`, registrar a mensagem ou clique e reservar o turno. Responder 202 com o identificador. A repetição devolve o mesmo turno. Processar entradas em ordem por conversa. Durante a espera ou o atendimento humano, mensagens vão para o histórico e o console.
2. Carregar estado versionado, relógio e contexto do dono: até oito artigos, com a aplicabilidade marcada pelo código, equipamentos, chamados do dono e o rascunho. O modelo recebe esse contexto e só a mensagem atual, sem histórico da conversa, pendência ou nota do analista. Cada consulta emite progresso com a origem e o instante dos dados.
3. Interpretar texto com uma única chamada ao modelo. Se ela falhar ou a saída for inválida, o turno responde "interpretação indisponível", sem nova tentativa. Cliques estruturados seguem diretamente ao kernel. A proposta contém intenção, evidências, ação e conteúdo informativo sugerido. Cabe ao código redigir a mensagem sobre prazo, encaminhamento ou resultado de uma escrita.
4. Decidir e conferir a versão do atendimento. Na mesma transação local, gravar estado, eventos, Registro de Decisão e, se houver escrita, a operação pendente com chave própria e conteúdo imutável. Se um analista assumiu antes da gravação, registrar o descarte e suprimir a resposta e os efeitos daquele turno. Eventos de progresso têm cursor próprio e não invalidam a versão de negócio.
5. Executar a operação no legado. Ele grava a alteração e o recibo idempotente na mesma transação. Ao receber o recibo, o orquestrador registra o resultado e publica uma única confirmação com o número real. Se o atendimento já mudou para humano, o resultado entra no histórico como evento de sistema e o agent continua pausado.

### Confirmação e recuperação

O funcionário confirma o id e a revisão do rascunho que viu. Uma edição incrementa a revisão e exige nova confirmação. Para confirmar por texto, o modelo classifica a intenção de confirmar e cita o trecho literal da mensagem atual; o kernel confere o autor pela sessão, a mensagem e a revisão apresentada, e a triagem de `domain/consentimento.ts` barra negação, adiamento, condição, pedido de edição, pergunta, citação e mensagem longa. Assim "Manda ver" ou "Sim, pode" confirmam, e nenhuma frase afirmativa embutida numa negação ou citação autoriza. A confirmação por texto também relê os chamados no legado antes de decidir. Em caso de dúvida, reapresentar o botão Confirmar. “Pode criar, mas troca o título” é um pedido de edição: apresentar a nova revisão e aguardar confirmação. Uma confirmação antiga recebe o rascunho atual. Duas confirmações válidas da mesma revisão referenciam uma única operação, inclusive quando chegam com `clienteId` diferentes.

Timeout ou queda após o envio deixa o resultado **em verificação**. No M1, a próxima leitura ou entrada da conversa retoma a operação com a mesma chave, dono, tipo e conteúdo; uma varredura automática na subida fica para a evolução operacional. Uma resposta definitiva de recusa registra o motivo. A conversa distingue a entrada aceita, a operação autorizada e o recibo do legado. Chat e console consultam esses eventos pelo mesmo identificador.

SSE: um sinal em memória acelera a atualização, e o stream também consulta a linha do tempo no
PostgreSQL a cada segundo para atravessar módulos separados do Next. Ao reconectar, o cliente pede
`desde=N` e o servidor lê do banco. O chat usa SSE; o console atualiza a lista e o detalhe por HTTP a cada três segundos.

### Disputa pelo atendimento e ordem no legado

O console envia a versão da conversa que o analista viu (`versaoEsperada`). Assumir exige conversa na fila e sem responsável. A transação confere a versão, grava o `analistaResponsavel` da sessão, incrementa a versão e registra a transição. Dois analistas que assumem a mesma versão obtêm um único vencedor. O outro recebe conflito (HTTP 409) e o estado atual. Mensagens do analista, devolução e encerramento durante o atendimento exigem o responsável vigente. Devolver ou encerrar libera a atribuição.

A versão confirmada da conversa acompanha cada operação que projeta o status de um chamado vinculado. O legado guarda a última sequência aplicada por vínculo conversa–chamado, inclusive entre episódios da mesma conversa. Cada operação leva o status final desejado. Se “em andamento” (2) chegar antes de “aguardando analista” (1), o legado mantém (2) e grava para (1) o recibo `superada`. Uma repetição da mesma chave recupera seu recibo original. Assim uma retentativa tardia não desfaz o atendimento que o console já exibiu.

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

- **Campos obrigatórios:** título, descrição, tipo, categoria, prioridade calculada e quem é afetado. Ao atingir três perguntas com lacunas (`POLITICA.orcamentoPerguntas`, contadas em `perguntasFeitas` no rascunho), manter o rascunho pendente e oferecer ajuda humana, sem transferir sozinho. A confirmação só fica disponível com os obrigatórios preenchidos.
- **Duplicidade:** procurar candidatos do dono, inclusive resolvidos há até sete dias. O mesmo problema aberto gera rascunho de atualização. Em caso de dúvida, o funcionário seleciona o chamado ou indica que é outro problema. A justificativa do modelo sozinha não libera a criação. Revalidar os candidatos ao confirmar; se os dados mudarem, reapresentar o rascunho.
- **Confiança:** autoavaliação do modelo com descontos (campo obrigatório faltando, mais de um
  candidato, rejeição no turno). Abaixo de 0,5 → transferência "sem segurança".
- **Transferência obrigatória:** pedido explícito, Crítica, chamado vencido em foco, baixa confiança,
  duas rejeições.
- **Transferência:** gravar motivo, resumo e estado `aguardando_analista` na conversa, mesmo sem chamado, e pausar o agent imediatamente. Quando houver chamado vinculado, sincronizar seu status por operação idempotente. A fila permanece acessível durante falha do legado. Ao assumir, o analista passa o chamado a “em andamento”; ao encerrar, pode resolvê-lo.
- **Vencido em foco:** mostrar o prazo original e encaminhar automaticamente a N2. Na Tela 3, a ação de oferecer ajuda dá lugar ao aviso de encaminhamento. Novo prazo de atendimento contado da transferência, com a janela da prioridade e o calendário útil (Crítica em plantão). Sem prioridade de chamado definida, exibir a espera sem estimativa. N1 é o destino padrão; Crítica também vai para N2.
- **Prazos:** a primeira resposta conta da abertura; o prazo da atualização seguinte conta da última atualização aplicável. O domínio calcula o vencimento e o servidor envia os horários para as telas. Havendo compromisso antes do prazo previsto, oferecer transferência; pedido explícito efetiva o encaminhamento.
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
| Instruções + central de ajuda | cache de prompt do provedor (prefixo fixo no início). **Ainda não implementado:** `interpretar.ts` não marca `cache_control` | menos latência e custo por turno, quando entrar |
| Chamados do funcionário | `cache_chamados` no PostgreSQL por dono, TTL 30 s, invalidado em toda escrita nossa | compartilha a leitura entre módulos Next e evita ir ao legado a cada turno |
| Legado fora do ar | serve o último valor conhecido em consultas, com data e aviso; confirmação que exige revalidação aguarda o legado | o chat continua respondendo consultas |
| Artigos e equipamentos | lidos do PostgreSQL a cada turno, até oito de cada | consultas curtas no banco local, sem cache |
| Prazos e calendário | constantes em `POLITICA` (`regras.ts`) | zero consultas |
| Respostas repetidas do modelo | não fazer cache | depende do contexto de cada pessoa; arriscado para privacidade |

Redis ou coordenação equivalente entra quando houver mais de uma instância: lock por conversa,
pub/sub do SSE e limite de taxa compartilhado. O cache de chamados já é compartilhado pelo PostgreSQL.

## Estrutura

```
nexo-assist/
├─ apps/web/
│  ├─ app/                    telas e rotas de API (finas)
│  ├─ components/
│  └─ server/                 camadas com fronteira verificada por lint
│     ├─ domain/              prioridade, prazo útil, duplicidade, confiança (puro)
│     ├─ kernel/              decide a partir dos contratos compartilhados e devolve códigos de resposta (puro)
│     ├─ redacao/             redige em português a resposta de cada código, depois da decisão (puro)
│     ├─ agent/               adaptador do modelo, instruções e validação da Proposta compartilhada
│     ├─ turno/               orquestra um turno: etapa-contexto → etapa-interpretar → etapa-decidir
│     │                       → etapa-gravar → etapa-efeito; processar.ts só chama as etapas na ordem
│     ├─ infra/               PostgreSQL (`pg`), sessões, cache de chamados, cliente do legado
│     └─ evals/
├─ services/tickets/          Hono + banco PostgreSQL próprio, idempotência, falhas, seed
├─ packages/shared/           schemas Zod e tipos de entradas, propostas, ações, estado, eventos, registro e API do legado
└─ docs/
```

O lint permite ao kernel usar domínio e contratos puros de `packages/shared`; domínio pode usar os contratos puros. Banco, rede, modelo, Next e Mastra ficam nas camadas externas.

## Escolha do banco para o desafio

PostgreSQL é o banco do projeto desde M0. Um único servidor hospeda dois bancos lógicos. `nexo_atendimento` guarda sessões, conversas, turnos e operações da web. `nexo_chamados` guarda os chamados e os recibos do legado. Cada serviço tem credencial, pool de conexões e histórico de migrações próprios. A web só consulta ou altera chamados pela API do legado.

Uma transação na web grava a decisão e a operação pendente. Outra, no legado, grava a alteração e seu recibo. A chave idempotente permite retomar uma entrega interrompida entre as duas. Chamadas HTTP e inferência do modelo ficam fora das transações. A disputa por atendimento continua condicionada à versão vista pelo analista.

O custo adicional é operar um serviço de banco, provisionar acessos e aplicar duas séries de migrações. No M0, Compose e o script de preparação cuidarão disso para o avaliador. Uma indisponibilidade do PostgreSQL compartilhado afeta os dois processos; as falhas simuladas do legado continuam restritas à sua API.

## Limites conscientes e como escalar

| Simplificação | Quando trocar | Por quê |
|---|---|---|
| Central de ajuda inteira no contexto | > ~50 artigos | busca lexical/vetorial como ferramenta |
| Mutex e emitter em memória | mais de uma instância | lock no banco + pub/sub (ex.: Postgres LISTEN/NOTIFY) |
| Retentativa dentro do turno | volume alto ou legado lento | fila de efeitos |

Uma expansão para múltiplas instâncias exigiria coordenar turnos e entrega de eventos entre os processos web. PostgreSQL já atende à persistência compartilhada.
