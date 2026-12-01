# M7 · Entrega reproduzível

O M7 foi validado em uma worktree nova do commit M6 mesclado em `main`, com dependências instaladas pelo lockfile e um volume PostgreSQL novo. Para executar junto da cópia original, a worktree usou `POSTGRES_PORT=55433` e as duas `DATABASE_URL` apontaram para `localhost:55433`. O Compose criou outro projeto e outro volume. O primeiro ensaio revelou uma corrida: `pg_isready` aceitava conexões antes de os bancos da aplicação terminarem a inicialização. `db:setup` agora espera conexão aos dois bancos antes das migrações.

## Reprodução

1. Copiar `.env.example` para `.env` e preencher segredos locais. Se já houver outra cópia na porta 5432, escolher outra `POSTGRES_PORT` e alterar a porta nas duas URLs.
2. Executar `pnpm install --frozen-lockfile`, `pnpm db:setup`, `pnpm db:isolation`, `pnpm db:seed:web` e `pnpm --filter @nexo/tickets seed`.
3. Executar `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm eval` e, dentro de `apps/web`, `node --import tsx server/evals/m6-runner.ts --mode=gravado --gate=release`.
4. Executar `pnpm --filter @nexo/web exec next build`, instalar Chromium do Playwright e rodar `pnpm e2e` com `CI=1` para usar o build de produção.

## Resultado observado

- Instalação de 526 pacotes pelo lockfile. Setup em volume novo e segunda execução idempotente concluídos. O isolamento permitiu apenas web→atendimento e tickets→chamados.
- Seed da web e do serviço concluídos. Carla recebeu `INC-40301` resolvido há quatro dias e `INC-40302` resolvido há nove dias, com datas relativas à execução.
- Lint, typecheck, build e gate real M6 gravado passaram. Testes: 9 dos contratos, 213 da web e 30 do serviço, **252/252** no total.
- **13/13 E2E** passaram contra o build de produção e o PostgreSQL novo. Cobrem abertura com recibo perdido e isolamento, consulta e transferência N2, console com disputa 409, complemento, reabertura e novo INC após a janela de sete dias.
- Revisão visual das capturas do chamado vencido em desktop e viewport de 390 px: conteúdo, prazo, encaminhamento, estado pausado e navegação legíveis, sem corte horizontal observado.

O deploy permanece opcional e não foi executado. A autenticação, o envio de e-mail e a operação em múltiplas instâncias seguem fora do escopo definido no plano técnico. O relatório de eval mede uma execução por caso, não estabilidade estatística.
