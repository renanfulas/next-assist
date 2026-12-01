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

## Avaliação M6 por grupo

O corpus [`m6.yaml`](m6.yaml) tem 30 mensagens sintéticas com contexto explícito para artigo,
rascunho, equipamento e chamados do próprio funcionário. O runner M6 roda em `apps/web`:

```powershell
node --import tsx server/evals/m6-runner.ts --mode=gravado
node --import tsx server/evals/m6-runner.ts --mode=gravado --group=complemento
node --env-file=../../.env --import tsx server/evals/m6-runner.ts --mode=real
node --env-file=../../.env --import tsx server/evals/m6-runner.ts --mode=real --group=reabertura
node --env-file=../../.env --import tsx server/evals/m6-runner.ts --mode=real --id=negacao-transferencia
node --import tsx server/evals/m6-runner.ts --mode=gravado --gate=release
```

`--mode=gravado` lê o [artefato M6](m6-real.json), quando vigente, e reaproveita apenas os dez
casos M2 com entrada e contexto idênticos. Casos sem observação aparecem como pendentes; a taxa
global fica `null` enquanto a cobertura estiver incompleta. `--mode=real` chama o modelo nos
casos escolhidos, grava cada resultado e permite repetir um grupo após ajuste do prompt. `--gate=release`
(ou `--strict`) exige execução real M6 atual de todos os 30 casos, taxa global de pelo menos 90%
e zero falhas críticas. Esse é o comando a acrescentar ao check `verify` da CI depois de atualizar
o prompt e regravar o artefato real.
`--id=...` repete somente um cenário; os demais resultados vigentes continuam no artefato.
O filtro por grupo limita a lista de grupos exibida; a taxa global continua referente aos 30 casos.

O relatório separa acerto observado, pendências, falhas críticas, tokens e latência média/P95 por
grupo. O custo em USD fica `null`, pois o adaptador não retorna preço faturado. As listas de
`efeitosProibidos` descrevem o contrato esperado para kernel, outbox e legado; propostas do modelo
não executam nem observam esses efeitos. A suíte `pnpm eval` e os testes de integração conferem
os efeitos onde há observação equivalente. Mudança de corpus, prompt ou modelo invalida o artefato
M6 até nova execução real.

Para simular uma operação pendente e tentar editar o mesmo rascunho antes da retomada:

```powershell
pnpm exec playwright test --config apps/web/server/evals/playwright-pendente.config.ts
```

Esta suíte usa portas isoladas (web 3101, serviço 4101, proxy 4102). O proxy mantém as escritas
indisponíveis até o teste tentar edição e segunda confirmação. Depois, o teste libera o serviço,
recupera o recibo e verifica que existe exatamente um INC. Use os mesmos bancos de teste e as
mesmas variáveis do comando anterior.
