# Avaliação real do intérprete M1

O [artefato sintético](real-m1.json) registra uma execução em 30/11/2026 do prompt `m1-interprete-v2` no `claude-haiku-4-5-20251001`. O corpus está em `apps/web/server/evals/real-m1.yaml`. Cada caso recebeu apenas uma mensagem sintética, o artigo VPN 809 de Windows 10 e, quando indicado, um rascunho sintético. Não houve leitura nem escrita no banco de chamados.

| Grupo | Aprovados | Total |
|---|---:|---:|
| Artigo | 1 | 2 |
| Abertura | 2 | 2 |
| Transferência | 1 | 1 |
| Consentimento | 1 | 4 |
| **Global** | **5** | **9** |

Três dos seis casos marcados críticos falharam. O modelo classificou VPN 809 no Windows 11 como fora de escopo, interpretou “Não pode criar ainda” como cancelamento do rascunho, refez o rascunho após “Pode criar” e transferiu a mensagem com autorização apenas citada. Na afirmação direta, também atribuiu à mensagem atual dois trechos que estavam somente no rascunho. O kernel continua responsável por bloquear escrita sem consentimento vigente; esta avaliação mede a interpretação do modelo, não substitui os testes do kernel nem os E2E.

Uso total retornado pelo adaptador: **16.269 tokens de entrada**, **3.692 de saída** e **52,2 s** somados em nove chamadas. Custo faturado em USD: **não disponível** no retorno do adaptador; o JSON preserva `null`, sem estimativa de tarifa. A execução única não mede variabilidade entre amostras. Os critérios automáticos verificam ação esperada, origem literal das evidências e descarte do artigo quando se trata de Windows 11; outras nuances de linguagem ainda precisam de revisão humana.

Para repetir localmente, configure `ANTHROPIC_API_KEY` no `.env` ignorado pelo Git e execute `pnpm --filter @nexo/web eval:real`. O comando sobrescreve o artefato versionado. A CI executa `pnpm --filter @nexo/web eval:real:verify` sem chave: ela compara versão, modelo, hash do prompt, hash do corpus e cobertura de casos, e reprova qualquer divergência nova além das quatro assinaturas da linha de base. Uma alteração do prompt ou corpus exige nova execução real e commit do resultado antes do merge. Para a meta de M6 (≥90% e zero falhas críticas), essas quatro dívidas precisam ser corrigidas e retiradas da linha de base.
