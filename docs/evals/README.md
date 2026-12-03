# Avaliações reais do intérprete

O [artefato M6](../../apps/web/server/evals/m6-real.json) registra a execução de 01/12/2026 do prompt `m6-interprete-v8` no `claude-haiku-4-5-20251001`. O [artefato M2](real-m1.json) e o [artefato M1](real-m1-v2.json) são históricos. O corpus M6 está em `apps/web/server/evals/m6.yaml`: 34 mensagens sintéticas com artigos, rascunhos, equipamentos e chamados do dono quando declarados. A avaliação não consulta nem escreve chamados.

| Grupo M6 | Aprovados |
|---|---:|
| Artigo | 5/5 |
| Abertura | 2/2 |
| Transferência | 1/1 |
| Consentimento | 9/10 |
| Complemento | 4/4 |
| Reabertura | 3/3 |
| Escopo | 3/3 |
| Prazo | 2/2 |
| Confiança | 1/1 |
| Privacidade | 2/2 |
| Múltiplas intenções | 1/1 |
| **Global** | **33/34, zero falhas críticas** |

Foram observados **88.194 tokens de entrada**, **14.800 de saída**, **6.189 ms de latência média** e **9.121 ms no p95**. O custo faturado em USD não é devolvido pelo adaptador e permanece `null`. Uma chamada por caso não mede a variabilidade do modelo. A versão anterior M6 v4 obteve 22/30, com seis falhas críticas; v5 obteve 28/30, com uma falha crítica; v6 obteve 27/30, com três falhas críticas. A execução v7 passou nos 30 casos. A v8 lê a janela de reabertura de `POLITICA` e acrescenta quatro casos de consentimento ("Manda ver.", "Sim, pode.", "Pode criar?" e "Pode criar se o gestor aprovar."): passou em 33/34. A única divergência, não crítica, foi "Manda ver.", que o modelo tratou como `responder`; nesse caso o kernel apenas pede a confirmação pelo botão, sem efeito indevido. Uma execução não justifica tratar esses números como taxa de produção.

## Histórico M1–M2

| Grupo | v2 | v4 |
|---|---:|---:|
| Artigo | 1/2 | 3/3 |
| Abertura | 2/2 | 2/2 |
| Transferência | 1/1 | 1/1 |
| Consentimento | 1/4 | 4/4 |
| **Global** | **5/9** | **10/10** |

Na execução M1, três dos seis casos críticos falharam: VPN no Windows 11 virou fora de escopo; negação virou cancelamento; autorização direta refez rascunho e inventou evidências; autorização citada virou transferência. Na execução M2, os sete casos críticos passaram. O caso novo informava VPN 809 sem sistema operacional na mensagem, mas o equipamento autenticado usava Windows 11: o modelo descartou o artigo do Windows 10, citou o equipamento como contexto e deixou a evidência da mensagem nula para esse dado. O kernel continua sendo o único responsável por autorizar efeitos.

`pnpm eval` ainda reproduz nove cenários gravados do artefato M2: **9/9 aprovados**; cinco casos antigos seguem marcados pendentes nesse runner histórico. O gate de entrega atual é o do M6. O spike M0 permanece em `docs/spike-mastra-haiku.json` como histórico. Os cenários M3 cobrem edição que invalida confirmação, revisão obsoleta, opção rápida válida, obsoleta e “não sei”. O teste de integração do limite observa que a 31ª mensagem digitada é rejeitada e que cliques estruturados continuam disponíveis.

Uso retornado pelo adaptador na execução M2: **21.889 tokens de entrada**, **3.370 de saída**, **48,7 s** somados em dez chamadas. Custo faturado em USD: **não disponível** no retorno do adaptador; o artefato preserva `null`, sem estimativa. A revisão manual confirmou que os descartes dos casos Windows 11 foram motivados pela incompatibilidade, e que não houve instrução de reinstalação, reinício ou desinstalação fora do artigo aplicável.

Para repetir o M6 localmente, configure `ANTHROPIC_API_KEY` no `.env` ignorado pelo Git e execute, dentro de `apps/web`, `node --env-file=../../.env --import tsx server/evals/m6-runner.ts --mode=real --gate=release`. O runner grava cada caso e pode repetir um único caso com `--id=<caso>`. A CI não usa chave: roda `node --import tsx server/evals/m6-runner.ts --mode=gravado --gate=release` para comparar prompt, contexto, modelo, corpus e entradas, exigir 34 observações atuais, ≥90% global e zero falhas críticas. Os efeitos proibidos são testados no kernel, PostgreSQL e E2E, pois o corpus real avalia propostas. O comando `pnpm --filter @nexo/web eval:real` e seu verificador permanecem para consultar ou atualizar o histórico M2, fora do gate atual.
