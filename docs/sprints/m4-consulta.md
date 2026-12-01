# M4 — consulta, vencimento e transferência N2

## Cenário demonstrado

Ana abre o chat, escolhe um chamado próprio vencido e vê o prazo original preservado, o motivo do atraso, o encaminhamento para N2 e uma previsão calculada desde a transferência. A seleção fica na conversa após recarga; uma mensagem enviada enquanto aguarda o analista entra no histórico, sem resposta do agent. O serviço de chamados não recebe escrita nesse passo.

## Entrega por trilha

| Trilha | Entrega | Evidência |
|---|---|---|
| A · domínio | Cálculo puro de prazo original, prazo após resposta aplicável e previsão desde a transferência; chamado resolvido não é transferido. | Oito testes de calendário e vencimento. |
| B · chamados | Seed relativo de três chamados de Ana; leitura por dono e falha `TICKETS_FAIL_READS`; preservação de número já usado por outro dono. | Quatorze testes do serviço, com PostgreSQL. |
| C · interface | Seletor, detalhe, prazo vencido, aviso N2, data e origem do cache, estados vazio/carregando/erro. | Renderização de componentes e E2E de Ana. |
| D · avaliações | Seis cenários observados de vencimento, cache, prioridade, privacidade e pausa; proxy com falha de GET independente. | `pnpm eval`: 6/6 novos cenários de kernel aprovados. |
| Integração | Seleção e transferência persistidas, cache por dono no PostgreSQL da web, revalidação em seleção e confirmação, replay do turno. | `e2e/consulta-m4.spec.ts` e `playwright-m4.config.ts`. |

## Comandos de verificação

```powershell
pnpm db:setup
pnpm lint
pnpm typecheck
pnpm test
pnpm eval
pnpm --filter @nexo/web exec next build
pnpm e2e
pnpm exec playwright test --config apps/web/server/evals/playwright-m4.config.ts
```

O E2E da falha usa portas isoladas e reduz o TTL do cache somente no processo de teste. O proxy corta as leituras do legado depois de uma leitura válida: a tela mostra “dados salvos” com horário, e selecionar um chamado não transfere nem grava foco sem revalidação atual.

As capturas locais em 1280 px e 390 px foram comparadas com `docs/prototipo/03-consulta-chamado.png`. O seletor, o detalhe, a hierarquia e o espaço de composição seguem a referência; o aviso N2 substitui a oferta de chamar um analista porque a regra atual exige transferência automática. A inspeção encontrou sobreposição entre número e título no seletor, corrigida antes da integração.

## Limites para M5 e M6

- O contrato `Chamado` ainda não distingue primeira resposta de atualização interna. O domínio aceita ambos, mas a leitura M4 preserva `prazoRespostaEm` e não deduz uma primeira resposta a partir de `atualizadoEm`.
- A transferência M4 é local à conversa. A sincronização opcional do status do chamado com sequência e recibo pertence ao M5.
- Os dois cenários críticos antigos sem observação isolada do kernel continuam cobertos por E2E; o gate global estrito e o conjunto de cerca de 30 cenários pertencem ao M6.
