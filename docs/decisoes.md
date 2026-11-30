# Decisões

Uma linha por decisão: o que foi decidido, por quê e o que ficou de fora.

| Data | Decisão | Motivo | Alternativa descartada |
|---|---|---|---|
| 2026-11-30 | Escrever do zero em TypeScript, sem reaproveitar o supportfaqagent | o PRD exige TypeScript e Mastra/LangGraph.js; o outro projeto é Python e um RAG de FAQ, não um agent com ações | portar o código Python |
| 2026-11-30 | O modelo propõe, um kernel em código decide e executa | decisões testáveis sem modelo, explicáveis e consistentes com o Anexo A | deixar o modelo chamar as ferramentas de escrita diretamente |
| 2026-11-30 | Resposta escrita só depois da decisão do kernel | o agent nunca anuncia uma ação que a regra impediu | streaming do texto do modelo antes da decisão |
| 2026-11-30 | Uma chamada ao modelo por turno, com o contexto montado em código | menos latência e custo; a central de ajuda cabe inteira e é cacheável | ferramentas de leitura com vários passos |
| 2026-11-30 | Estado da conversa com versão + linha do tempo de eventos | protege contra o analista assumir no meio do turno sem a complexidade de event sourcing completo | event sourcing com `reduce`; estado sem versão |
| 2026-11-30 | Dois processos: web (com os turnos) e serviço de chamados | o serviço precisa ser separado do agent; um terceiro processo não trazia ganho com uma instância | processo `runtime` separado para os turnos |
| 2026-11-30 | SQLite, sem Redis | roda sem instalar nada e persiste; os gargalos reais são o modelo e o legado | Postgres + Redis desde o início |
| 2026-11-30 | Cache de prompt e cache curto de chamados em memória | ataca a latência do modelo e do legado sem infraestrutura nova | cache de respostas do modelo (risco de privacidade) |
| 2026-11-30 | Registro de Decisão por turno como fonte única da transparência | é a parte mais importante do desafio; a tela nunca descreve algo que não aconteceu | painel montado à parte a partir do texto do modelo |
| 2026-11-30 | Evidência por dado extraído, verificada no código | combate dados inventados e torna o "entendeu" verificável | confiar na autoavaliação do modelo |
| 2026-11-30 | Desenvolvimento em fatias verticais (M0–M7) | algo demonstrável a cada marco; riscos aparecem cedo | fases por camada |
| 2026-11-30 | Usar o console do time (`ask-host-genius`, rotas `/team`) e a ponte WhatsApp do supportfaqagent só como referência para o console do analista (M5) | é TypeScript e já resolve fila, filtros, transições com conflito e cliente HTTP com Zod; mas não cobre as histórias 2–4 do funcionário e o visual segue outro protótipo | reaproveitar o console e o backend Python como base |
| 2026-11-30 | Claude Haiku como modelo padrão | rápido e barato; as decisões críticas são regras, então não precisa do modelo mais capaz | modelo maior por padrão |
| 2026-11-30 | Separar autorização, operação durável e recibo do legado | resposta perdida após commit admite recuperação com a mesma chave e número | anunciar sucesso ao autorizar ou declarar falha definitiva no timeout |
| 2026-11-30 | Confirmar por rascunho e revisão, com uma operação por revisão confirmada | edição invalida consentimento antigo e duplo clique converge para o mesmo efeito | usar somente id do rascunho ou do clique |
| 2026-11-30 | Manter campos obrigatórios e ambiguidade como impedimentos à escrita | mesmo problema em aberto exige atualização confirmada e lacunas precisam de esclarecimento ou ajuda humana | liberar criação por justificativa do modelo ou por esgotar três perguntas |
| 2026-11-30 | Transferir a conversa em transação local, com chamado vinculado opcional | pedido humano funciona antes de abrir chamado e durante indisponibilidade do legado | condicionar fila e pausa a uma escrita no chamado |
| 2026-11-30 | Aplicar o Anexo A ao vencido em foco e contar a previsão da fila a partir do encaminhamento | preserva o prazo vencido, encaminha a N2 e explica o que ocorre na Tela 3 | apenas oferecer transferência ou usar o tempo restante negativo como previsão |
| 2026-11-30 | Reproduzir a decisão com entrada, contexto, relógio, calendário e regras versionados | permite comparar a ação original mesmo após mudança de dia ou de política | replay com dados e regras atuais |
| 2026-11-30 | Congelar contratos em M0 com um agente e integrar incrementos A–D por cenário | reduz espera pelo fim de uma camada inteira e evita disputa por arquivos | quatro implementações independentes dos mesmos contratos |
| 2026-11-30 | Manter Mastra como primeira escolha e LangGraph.js como alternativa a testar | ambos atendem ao requisito de framework do PRD | SDK do provedor como substituto integral do framework |
| 2026-11-30 | Introduzir E2E desde M1 e separar zero falhas críticas da meta global de 90% | uma média alta ainda pode esconder quebra de privacidade, consentimento, unicidade ou pausa | postergar os três testes de navegador para M7 ou aprovar apenas por média |
| 2026-11-30 | Contabilizar chamadas efetivas por turno | clique estruturado usa zero, texto em geral uma, rejeição admite mais uma tentativa | tratar uma chamada como custo fixo de todos os turnos |
| 2026-11-30 | Exigir versão esperada nos comandos do console e guardar o analista responsável | duas abas disputando a conversa produzem uma atribuição e um conflito observável | última escrita vence |
| 2026-11-30 | Vincular consentimento por texto à mensagem atual, autor autenticado e revisão exibida | negação, citação ou pedido de edição podem conter uma frase afirmativa | autorizar pela presença do trecho ou pela proposta isolada |
| 2026-11-30 | Ordenar a sincronização de status por vínculo e registrar recibo de operação superada | uma transferência atrasada pode chegar depois de o analista assumir | usar apenas idempotência de cada operação |
| 2026-11-30 | Designar o integrador na fundação e medir quatro interpretações reais no spike | preserva conhecimento dos contratos e expõe divergências de sentido antes das trilhas | escolher o integrador pela ordem de conclusão e medir só o schema |
| 2026-11-30 | Manter SQLite em WAL para a demonstração local e reavaliar PostgreSQL diante de contenção medida ou múltiplas máquinas | um arquivo por serviço atende a instância única com instalação simples; as garantias de ordem e consentimento continuam no protocolo | trocar de banco como correção para operações fora de ordem |
| 2026-11-30 | Adotar PostgreSQL desde o M0, substituindo as decisões anteriores sobre SQLite | escolha do projeto para suportar escritas concorrentes e validar o mesmo banco no desenvolvimento, CI e deploy. Um servidor hospeda dois bancos com acessos e migrações separados | manter SQLite no desafio e migrar em uma fase futura |
| 2026-11-30 | Versionar migrações SQL transacionais por serviço e usar Drizzle nas consultas | SQL direto torna a separação e o provisionamento inicial inspecionáveis; testes de banco real validam o resultado | gerar migrações pelo Drizzle já no M0 |
| 2026-11-30 | Prosseguir com Mastra como adaptador do modelo, com qualidade semântica aberta | spike real com Haiku produziu 4/4 JSONs válidos, mas 2/4 ações esperadas, durações de 2,8–9,2 s e uma orientação não contida no artigo; D medirá regressão e o kernel bloqueia efeitos indevidos | trocar de framework por um erro de interpretação do modelo ou declarar o spike aprovado semanticamente |
