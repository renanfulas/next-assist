# Instruções para agents (Codex e outros)

## Leia antes de qualquer mudança

1. `README.md` — o que o produto faz e como roda.
2. `docs/arquitetura.md` — princípio, fluxo do turno, transparência, regras de atendimento.
3. `docs/plano-tecnico.md` — stack, dados, contratos, marcos (M0–M7), regras de trabalho, fora do escopo.
4. `docs/decisoes.md` — decisões já tomadas. Não reabra sem motivo novo; se mudar algo, acrescente uma linha.
5. `docs/prototipo/` — referência visual das telas. Siga layout e estilo.
6. O PRD original (`Desafio_Tecnico_Nexo_Assist_PRD_v5.pdf`) fica só na máquina local, fora do Git.

## Princípio que não se negocia

O código monta o contexto, o modelo interpreta e propõe, o kernel decide e executa, a linha do tempo
registra. O modelo **nunca** chama escrita no serviço de chamados. A resposta ao funcionário é escrita
depois da decisão do kernel. Todo turno produz um Registro de Decisão completo.

## Regras de código

- TypeScript `strict` e `noUncheckedIndexedAccess`. Sem `any`; use `unknown` + Zod nas fronteiras.
- `apps/web/server/domain` e `apps/web/server/kernel` são puros: não importam banco, rede, modelo,
  Next nem Mastra. O lint (`eslint-plugin-boundaries`) bloqueia.
- Regras do Anexo A só em `apps/web/server/domain/regras.ts`, cada uma com id e texto legível.
- O dono de um chamado vem sempre da sessão. Nenhuma rota ou ferramenta aceita id de funcionário vindo
  do cliente ou do modelo.
- Nada de chaves no código. Toda variável nova entra no `.env.example`.
- Toda regra nova entra com o teste dela no mesmo commit. Todo comportamento do agent entra com um
  cenário de eval.
- A interface não recalcula regra de negócio (prazo, prioridade, vencido): ela exibe o que o servidor manda.

## Commits

- Mensagens em português, no imperativo, um passo com sentido por commit
  ("Calcula prazo em horas úteis", "Converte proposta duplicada em atualização").
- Sem "wip", "fix" solto ou mudanças sem relação no mesmo commit.
- Uma branch por trilha ou marco (`m1/esqueleto`, `trilha/dominio`); `main` sempre roda.
- Atualize o README e `docs/decisoes.md` na mesma branch quando a mudança afetar o que eles dizem.

## Trabalho em paralelo (vários agents)

**Primeiro, sozinho: o M0.** Ele cria a fundação e os contratos que as trilhas compartilham.
Nenhuma trilha paralela começa antes de o M0 estar em `main`:
- monorepo (`apps/web`, `services/tickets`, `packages/shared`), tsconfig, lint com fronteiras, CI, `.env.example`;
- **contratos congelados:** tipos e schemas Zod de `Proposta`, ações, eventos, estado da conversa,
  `RegistroDeDecisao` e a API do serviço de chamados (`packages/shared`);
- spike do Mastra com o resultado registrado em `docs/decisoes.md`.

**Depois do M0, trilhas independentes** (cada uma só mexe nas suas pastas):

| Trilha | Pastas | Entrega | Depende de |
|---|---|---|---|
| A. Domínio | `apps/web/server/domain/` | prioridade, prazo útil, vencido, duplicidade, reabertura, confiança, `regras.ts` + testes | contratos |
| B. Serviço de chamados | `services/tickets/` | Hono, SQLite próprio, idempotência, falhas configuráveis, seed relativo com as contas por cenário + testes de contrato | contratos |
| C. Interface estática | `apps/web/app/`, `apps/web/components/` | Telas 1–5 e perfil fiéis ao protótipo, com dados de exemplo locais e todos os estados (vazio, carregando, erro) | contratos |
| D. Evals | `apps/web/server/evals/` | ~30 cenários YAML e o runner (modo gravado e real) | contratos |

**Integração, em sequência e por um agent só:** kernel e turno (`server/kernel/`, `server/turno/`,
`server/agent/`, `server/infra/`) ligando A, B, C e D — marcos M1 e M2 do plano. Depois M4, M5, M6, M7
na ordem do plano.

Regras do paralelo:
- Não altere os contratos de `packages/shared` numa trilha. Se precisar, pare e proponha a mudança à
  parte; ela entra em `main` antes de as trilhas seguirem.
- Não edite pastas de outra trilha.
- Cada trilha termina com testes verdes, lint limpo e uma descrição curta do que ficou pronto e do que falta.

## Fora do escopo

Autenticação real, recuperação de senha de verdade, e-mail enviado, app mobile além de responsivo,
edição de chamados pelo console, busca vetorial, Redis, filas, múltiplas instâncias. Ajustar as
instruções do modelo só depois de a suíte de evals existir.

## Referências externas

O console do time em `D:\Octobox\ask-host-genius` (rotas `/team`) e a ponte WhatsApp do
`D:\Octobox\supportfaqagent` servem só de referência de padrões para o console do analista
(cliente HTTP com Zod, tipos de erro, filtros, transições com conflito). Não copie arquivos: são de
outro projeto e outra marca.
