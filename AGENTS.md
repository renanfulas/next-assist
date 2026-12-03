# Instruções para agents (Codex e outros)

## Leia antes de qualquer mudança

1. `README.md` — o que o produto faz e como roda.
2. `docs/arquitetura.md` — princípio, fluxo do turno, transparência, regras de atendimento.
3. `docs/plano-tecnico.md` — stack, dados, contratos, marcos (M0–M7), regras de trabalho, fora do escopo.
4. `docs/decisoes.md` — decisões já tomadas. Não reabra sem motivo novo; se mudar algo, acrescente uma linha.
5. `docs/prototipo/` — referência visual das telas. Siga layout e estilo.
6. `docs/plano-multiagentes.md` — atribuições por agente, dependências, entrega por marco e integração.
7. O PRD original (`Desafio_Tecnico_Nexo_Assist_PRD_v5.pdf`) fica só na máquina local, fora do Git.

## Princípio que não se negocia

O código monta o contexto, o modelo interpreta e propõe, o kernel decide e executa, a linha do tempo
registra. O modelo **nunca** chama escrita no serviço de chamados. A resposta ao funcionário é escrita
depois da decisão do kernel. O orquestrador executa o efeito autorizado. Uma confirmação de sucesso depende do recibo do legado. Todo turno produz um Registro de Decisão completo.

## Regras de código

- TypeScript `strict` e `noUncheckedIndexedAccess`. Sem `any`; use `unknown` + Zod nas fronteiras.
- `apps/web/server/domain`, `apps/web/server/kernel` e `apps/web/server/redacao` são puros: não importam banco, rede, modelo,
  Next nem Mastra. O lint (`eslint-plugin-boundaries`) bloqueia.
- Regras do Anexo A só em `apps/web/server/domain/regras.ts`, cada uma com id e texto legível. Os
  números de política (prazos, expediente, limiar, limite de mensagens, janela de reabertura) ficam
  no objeto `POLITICA` do mesmo arquivo; ninguém repete esses números em outro lugar.
- O dono de um chamado vem sempre da sessão. Nenhuma rota ou ferramenta aceita id de funcionário vindo
  do cliente ou do modelo.
- Nada de chaves no código. Toda variável nova entra no `.env.example`.
- Toda regra nova entra com o teste dela no mesmo commit. Todo comportamento do agent entra com um
  cenário de eval.
- A interface não recalcula regra de negócio (prazo, prioridade, vencido): ela exibe o que o servidor manda.

## Commits

- Mensagens em português, com o verbo na 3ª pessoa do presente, como quem completa "este commit…",
  e um passo com sentido por commit ("Calcula prazo em horas úteis", "Converte proposta duplicada
  em atualização"). Não use "Implemente", "Crie" ou "Atualize"; os commits antigos nessa forma
  ficam como estão, sem reescrever o histórico publicado.
- Sem "wip", "fix" solto ou mudanças sem relação no mesmo commit.
- Uma branch por trilha ou marco (`m1/esqueleto`, `trilha/dominio`); `main` sempre roda.
- Atualize o README e `docs/decisoes.md` na mesma branch quando a mudança afetar o que eles dizem.

## Trabalho em paralelo

A distribuição completa por agente e por marco está no [plano multiagentes](docs/plano-multiagentes.md). Comece pelo M0 com um agente. Libere A–D quando a fundação, o spike e os contratos v1 de `packages/shared` estiverem integrados em `main`.

- A responde por `apps/web/server/domain/`. B responde por `services/tickets/`. C responde pelas telas em `apps/web/app/` e por `apps/web/components/`; as rotas em `apps/web/app/api/` pertencem ao integrador. D responde por `apps/web/server/evals/`.
- Entregue incrementos consumíveis por cenário. O integrador monta o M1 com as primeiras entregas de A–D e fecha M2, M3, M4, M5, M6 e M7 em sequência. Código de kernel, turno, agent, infra, rotas e E2E tem um único responsável pela integração.
- Mudança necessária em `packages/shared` entra à parte em `main`, com exemplo e impacto nos consumidores. Cada agente respeita as pastas atribuídas e entrega branch, commit, testes, lint e pendências.
- O fluxo crítico de M1 é confirmar a revisão exibida, recuperar o recibo perdido e exibir um único INC. Testar isolamento por dono e consentimento vigente desde a primeira escrita. Cada marco exige zero falhas nos cenários críticos aplicáveis.

## Fora do escopo

Autenticação real, recuperação de senha de verdade, e-mail enviado, app mobile além de responsivo,
edição de chamados pelo console, busca vetorial, Redis, filas, múltiplas instâncias. Ajustar as
instruções do modelo só depois de a suíte de evals existir.

## Referências externas

O console do time do projeto `ask-host-genius` (rotas `/team`) e a ponte WhatsApp do projeto
`supportfaqagent` servem só de referência de padrões para o console do analista (cliente HTTP com
Zod, tipos de erro, filtros, transições com conflito). Ambos ficam fora deste repositório, em
checkouts locais à parte; peça o caminho a quem estiver orientando a tarefa se precisar abri-los.
Não copie arquivos: são de outro projeto e outra marca.
