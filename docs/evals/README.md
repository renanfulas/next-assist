# Avaliação real do intérprete M2

O [artefato atual](real-m1.json) registra uma execução em 30/11/2026 do prompt `m2-interprete-v4` no `claude-haiku-4-5-20251001`. O [artefato anterior](real-m1-v2.json) conserva a linha de base `m1-interprete-v2`. O corpus está em `apps/web/server/evals/real-m1.yaml`: dez mensagens sintéticas, um artigo VPN 809 de Windows 10, rascunho e equipamento sintéticos quando declarados. A avaliação não consulta nem escreve chamados.

| Grupo | v2 | v4 |
|---|---:|---:|
| Artigo | 1/2 | 3/3 |
| Abertura | 2/2 | 2/2 |
| Transferência | 1/1 | 1/1 |
| Consentimento | 1/4 | 4/4 |
| **Global** | **5/9** | **10/10** |

Na execução anterior, três dos seis casos críticos falharam: VPN no Windows 11 virou fora de escopo; negação virou cancelamento; autorização direta refez rascunho e inventou evidências; autorização citada virou transferência. Na execução atual, os sete casos críticos passaram. O caso novo informa VPN 809 sem sistema operacional na mensagem, mas o equipamento autenticado usa Windows 11: o modelo descartou o artigo do Windows 10, citou o equipamento como contexto e deixou a evidência da mensagem nula para esse dado. O kernel continua sendo o único responsável por autorizar efeitos.

`pnpm eval` usa agora o artefato real atual para os nove cenários gravados com texto, rascunho e equipamento equivalentes: **9/9 aprovados**. Cinco cenários do modelo ainda não têm amostra equivalente e continuam marcados pendentes. O spike M0 permanece em `docs/spike-mastra-haiku.json` como histórico, sem alimentar o gate atual. Após o M3, o kernel tem **15/15 cenários observados e aprovados**; os dois efeitos restantes são verificados no PostgreSQL pelos E2E de M1. Os cenários M3 cobrem edição que invalida confirmação, revisão obsoleta, opção rápida válida, obsoleta e “não sei”. O teste de integração do limite observa que a 31ª mensagem digitada é rejeitada e que cliques estruturados continuam disponíveis.

Uso retornado pelo adaptador na execução atual: **21.889 tokens de entrada**, **3.370 de saída**, **48,7 s** somados em dez chamadas. Custo faturado em USD: **não disponível** no retorno do adaptador; o artefato preserva `null`, sem estimativa. Uma execução por caso não mede variabilidade nem garante 100% em novas mensagens. A revisão manual confirmou que os descartes dos casos Windows 11 foram motivados pela incompatibilidade, e que não houve instrução de reinstalação, reinício ou desinstalação fora do artigo aplicável.

Para repetir localmente, configure `ANTHROPIC_API_KEY` no `.env` ignorado pelo Git e execute `pnpm --filter @nexo/web eval:real`. O comando sobrescreve o artefato atual. A CI executa `pnpm --filter @nexo/web eval:real:verify` sem chave: compara versão e hash das instruções, versão e hash do formato de contexto, modelo, hash do corpus, cobertura e problemas de cada proposta. **Qualquer desvio observado no artefato atual reprova a CI**; a linha de base antiga permanece apenas para histórico. Mudança de prompt ou contexto exige novas chamadas reais. Se apenas a rubrica mudar, execute `node --import tsx server/evals/regrade-real.ts` dentro de `apps/web` para reclassificar propostas já observadas sem custo de API, preservando data e tokens da execução original.
