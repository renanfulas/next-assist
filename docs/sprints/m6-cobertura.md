# M6 · Cobertura do atendimento

O M6 fecha os fluxos de dúvida por artigo, complemento, reabertura, escopo e segurança. A trilha A entregou regras puras para pedido de atualização, sete dias, escopo, compromisso e baixa confiança. B entregou `POST /chamados/:numero/reabrir` com dono, janela de sete dias, idempotência e recibo no PostgreSQL. C distinguiu criação, atualização e reabertura no rascunho e no recibo. D ampliou o corpus real para 30 casos e adicionou um gate de cobertura, qualidade e falhas críticas.

O integrador conectou essas entregas ao turno. O funcionário escolhe um chamado próprio; um pedido explícito de complemento ou reabertura produz rascunho versionado, sem escrita. A confirmação revalida o estado no legado. Chamado resolvido há mais de sete dias origina novo INC. Se a classificação de duplicidade mudar o destino de um rascunho antigo, o kernel apresenta uma nova revisão antes de aceitar confirmação. A entrega de status pendente é serializada com o turno para não regredir uma reabertura.

O servidor só publica literalmente artigos com título, corpo e aplicabilidade revisados no catálogo do código. Artigo alterado no banco fica sem resposta automática até revisão. Assuntos comprovadamente de RH, Financeiro ou Facilities são redirecionados; assunto misto pede esclarecimento. O indicador heurístico abaixo de 0,5 transfere com regra rastreável. Um compromisso explícito antes do prazo oferece ajuda humana, sem declarar vencimento ou prometer solução antecipada.

## Evidência de aceite

- Prompt `m6-interprete-v7`, Claude Haiku 4.5: **30/30** propostas aprovadas, **zero falhas críticas**, uma chamada por caso. A execução registrou 77.924 tokens de entrada, 12.592 de saída, média de 6.303 ms e p95 de 8.934 ms. O adaptador não devolve custo faturado em USD. Os resultados por grupo e a limitação da amostra estão em [evals](../evals/README.md).
- Testes de unidade e banco: 9 contratos, 212 testes web e 30 testes do serviço, com PostgreSQL local. Evals de efeitos cobrem isolamento, consentimento, artigo malicioso e pausa. O gate real M6 roda na CI sem chave usando o artefato versionado.
- Três E2E M6 passaram com web, PostgreSQL e legado reais: complemento de chamado aberto, reabertura após quatro dias e novo INC após nove dias. Cada fluxo confere rascunho, recibo, efeito único e replay. O restante da suíte E2E continua no gate do PR.

## Limites observados

Uma chamada por caso não mede variação entre execuções. O relatório real mede proposta, não os efeitos da outbox; testes de kernel, banco e navegador cobrem esses efeitos separadamente. O corpus usa mensagens e dados sintéticos. O catálogo de artigos exige atualização no código para publicar novo conteúdo. O M7 repetirá instalação e os fluxos em checkout limpo.
