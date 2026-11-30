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
