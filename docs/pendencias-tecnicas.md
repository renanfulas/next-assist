# Pendências técnicas

Pontos de acabamento encontrados na revisão de código de 30/11/2026. Nenhum bloqueia o
funcionamento; todos melhoram leitura, tipagem e experiência. Resolver antes da entrega (M7), de
preferência junto com o marco que já mexe no arquivo.

| # | Onde | Problema | Correção proposta | Prioridade |
|---|---|---|---|---|
| 1 | `apps/web/server/kernel/decidir.ts` | funções em uma linha só, muito longas; difícil de ler e de mudar ao vivo na entrevista | quebrar `decidir` em um tratador por tipo de entrada (`aoEditar`, `aoCancelar`, `aoConfirmar`, `aoMensagem`) e formatar com quebras de linha; manter os testes como estão para provar que nada mudou | alta |
| 2 | `apps/web/server/kernel/decidir.ts` (`textoConfirma`) | consentimento por texto depende de uma expressão regular: aceita "pode criar" e "confirmo", recusa "manda ver" e "sim, pode" | o modelo classifica a intenção de confirmar (com a evidência), e o kernel continua exigindo autor, mensagem e revisão exibida; a expressão regular vira só uma rede de segurança para negações ("não pode criar"). Adicionar cenários de eval com variações | média |
| 3 | `apps/web/server/kernel/decidir.ts` | textos de interface embutidos no kernel | o kernel devolve códigos (`rascunho_desatualizado`, `campos_faltando`, `duplicidade_ambigua`…) com os dados necessários; a redação dos textos fica numa camada própria | média |
| 4 | `apps/web/server/kernel/decidir.ts`, `packages/shared` | campos do rascunho tipados como `Record<string, unknown>` | schema Zod do rascunho em `packages/shared` (título, descrição, tipo, categoria, afetados) e tipo derivado dele no kernel; a lista de campos editáveis sai do próprio schema | alta |
| 5 | `apps/web/server/domain/calendario.ts` | o prazo útil avança minuto a minuto e formata a data dezenas de milhares de vezes para 5 dias úteis | avançar por blocos: do instante atual até o fim do expediente, depois pular para a próxima abertura útil (pulando fim de semana e feriado). Manter os testes de borda (sexta 17h50, sábado, feriado) e acrescentar um de desempenho | baixa |
| 6 | `apps/web/server/**` | imports com e sem extensão `.js` misturados | escolher um padrão (o que o `moduleResolution` atual exige) e aplicar no projeto todo; o lint passa a cobrar | baixa |
| 7 | histórico de commits, `AGENTS.md` | commits em "Implemente…" enquanto o AGENTS.md pede "Implementa…" | alinhar o AGENTS.md ao padrão que o time já usa, ou o contrário, e seguir dali em diante (não reescrever o histórico já publicado) | baixa |

### Facilidade de mudança (revisão de 01/12/2026, sobre a `main`)

Medição: ~6.100 linhas de produção e ~3.100 de testes. A separação é boa; o que pesa é a ergonomia
de mexer no código, especialmente ao vivo na entrevista.

| # | Onde | Problema | Correção proposta | Prioridade |
|---|---|---|---|---|
| 8 | projeto todo (sem formatador configurado) | linhas enormes: `turno/processar.ts` tem 43 linhas acima de 160 caracteres (a maior com 753), `kernel/decidir.ts` tem 35 (a maior com 346) e `components/attendance-chat.tsx` tem 37 | configurar Prettier (largura de 100) e aplicar no projeto inteiro num commit só, sem mudança de comportamento; o CI passa a checar a formatação. Os testes provam que nada mudou | alta |
| 9 | `domain/calendario.ts`, `domain/seguranca.ts`, rota de entradas, componentes da interface | os ajustes de política estão espalhados: prazo de cada prioridade fixo no calendário (e o texto dele em `regras.ts`), limiar de confiança 0,5 fixo em `seguranca.ts`, limite de 30 mensagens decidido no servidor e repetido fixo na interface (login, fixtures, estado inicial) | um objeto único de política em `regras.ts` (prazos, limiar de confiança, limite de mensagens, janela de reabertura), lido pelo calendário, pela segurança, pelo servidor e enviado para a interface; o texto de cada regra é montado a partir dos mesmos números | alta |
| 10 | `apps/web/server/turno/processar.ts` | orquestrador central com 276 linhas e 22 imports; quase toda funcionalidade nova passa por ele | quebrar em etapas nomeadas (montar contexto, interpretar, decidir, gravar, executar efeito), cada uma numa função própria; o orquestrador só chama as etapas na ordem | média |
| 11 | `README.md`, `AGENTS.md` | prometem que "Alta passa a 2 horas" é uma linha em `regras.ts`, mas hoje são pelo menos dois arquivos e o principal é `calendario.ts` | resolver junto com o #9; até lá, corrigir a frase para não prometer o que o código não faz | alta |

## Situação em 01/12/2026 (branch `trilha/pendencias-tecnicas`)

Todas as onze pendências foram resolvidas, uma por commit. Testes, lint, formatação, `pnpm eval`,
gate real M6 gravado e as quatro suítes de navegador da CI passaram ao fim.

| # | Commit | Como ficou |
|---|---|---|
| 8 | Formata o projeto com Prettier e cobra a formatação na CI | Prettier com largura 100; `pnpm format:check` na CI. Corpora e artefatos gravados ficam fora para preservar o hash do gate. Sobram linhas longas só em strings (SQL e textos) |
| 9, 11 | Centraliza os números de política em regras.ts | objeto `POLITICA` com prazos, expediente, limiar, limite de mensagens e janela de reabertura; o texto das regras é montado com eles; a interface recebe o limite por props do servidor; `politica.test.ts` prova "Alta passa a 2 horas" |
| 4 | Tipa o rascunho no contrato compartilhado | `CamposRascunhoSchema` e `CamposEditaveisRascunhoSchema` em `packages/shared`, com exemplo; a edição aceita só os campos editáveis |
| 1 | Quebra o kernel em um tratador por tipo de entrada | `aoSelecionarChamado`, `aoEditar`, `aoCancelar`, `aoConfirmar`, `aoResponderRapido`, `aoMensagem`; a mensagem livre é uma sequência de etapas nomeadas; testes do kernel inalterados |
| 3 | Devolve códigos de resposta no kernel e redige os textos à parte | o kernel devolve `RespostaKernel` (código e dados); `server/redacao/respostas.ts` redige, camada pura no lint |
| 10 | Quebra o turno em etapas nomeadas | `etapa-contexto`, `etapa-interpretar`, `etapa-decidir`, `etapa-gravar`, `etapa-efeito`; `processar.ts` caiu para 63 linhas |
| 2 | Confirma por texto pela intenção do modelo com triagem no kernel | vale a autorização classificada pelo modelo com evidência, autor e revisão; `domain/consentimento.ts` barra negação, adiamento, condição, edição, pergunta, citação e mensagem longa; cinco cenários novos no `m1.yaml` |
| 5 | Calcula prazo útil por blocos de expediente | equivalência com o algoritmo antigo em 180 casos e teste de desempenho |
| 6 | Padroniza imports relativos sem extensão no app web | `apps/web` sem `.js` (Bundler) e cobrado no lint; `packages/shared` e `services/tickets` seguem com `.js` (NodeNext) |
| 7 | Explicita a forma verbal das mensagens de commit | AGENTS.md pede a 3ª pessoa do presente, como os commits desde M2; histórico não reescrito |

### Encontrado durante a correção

| # | Onde | Problema | Correção proposta | Prioridade |
|---|---|---|---|---|
| 12 | `e2e/` | os specs de navegador não passam por typecheck; uma mudança de tipo no kernel quebrou um seed só visível no E2E | tsconfig na raiz para `e2e/` com `@types/node`, `zod` e `@nexo/shared` acessíveis, corrigir os erros antigos e incluir no `pnpm typecheck` | média |
| 13 | `agent/interpretar.ts`, `services/tickets/src/repository.ts` | o prompt cita "sete dias" e o legado usa `interval '7 days'`; nenhum dos dois lê `POLITICA` | o legado é outro serviço e pode manter a própria regra; o prompt só muda com nova gravação do corpus M6 (o hash do prompt faz parte do gate) | baixa |
| 14 | `evals/m6.yaml`, `m6-real.json` | as variações de consentimento ("manda ver", "sim, pode") só têm cenários de kernel; falta medir se o modelo as classifica | acrescentar os casos ao corpus real e regravar com a chave | média |
| 15 | `domain/regras.ts` | o orçamento de três perguntas citado no plano técnico não é um número de `POLITICA` nem está implementado | implementar junto com a regra, se entrar no escopo | baixa |
| 16 | `domain/regras.ts` | os ids `reabertura.7-dias` citam o número da janela; mudar `janelaReaberturaDias` deixaria o id desatualizado | manter o id estável (vai para registros antigos) e documentar, ou migrar para `reabertura.janela` com alias no replay | baixa |

## Ordem sugerida

1. **#8** primeiro: é mecânico e deixa todo o resto mais fácil de ler e de revisar.
2. **#9 e #11** juntos: centralizar a política e tornar verdadeira a promessa do README. É a mudança
   ao vivo mais provável da entrevista.
3. **#4 e #1** juntos: tipar o rascunho e quebrar o kernel.
4. **#10 e #3** em seguida: etapas do orquestrador e textos fora do kernel.
5. **#2** quando a suíte de evals cobrir as variações de confirmação (M6).
6. **#5, #6 e #7** no polimento final (M7).
