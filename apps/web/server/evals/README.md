# E2E de limites do M1

Execute na raiz do repositório, com PostgreSQL preparado e as variáveis `WEB_DATABASE_URL`,
`TICKETS_DATABASE_URL` e `TICKETS_SERVICE_TOKEN` no `.env` local:

```powershell
pnpm exec playwright test --config apps/web/server/evals/playwright-m1.config.ts
```

A suíte inicia ou reutiliza os processos web e chamados. Ela cria contas e conversas com IDs
aleatórios para testar revisão obsoleta, rascunho incompleto e isolamento entre donos no
navegador, nas rotas HTTP e nos dois bancos. A limpeza usa apenas esses IDs. O teste do
legado aceita a primeira resposta `503` da simulação de recibo perdido e repete a mesma chave.

Este conjunto complementa `e2e/abertura.spec.ts`; não substitui o teste de duplo clique e
recuperação do recibo.
