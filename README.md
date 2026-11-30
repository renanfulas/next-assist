# Nexo Assist

Agent de service desk de TI da Nexo. O funcionário descreve o problema com as próprias palavras, e o
agent consulta os chamados dele, busca na central de ajuda, abre ou atualiza chamados e chama um
analista quando precisa. Cada resposta mostra o que o agent entendeu, que ação tomou, quais regras
do service desk aplicou, com que grau de segurança e por quê.

> **Status:** em desenvolvimento. Este README descreve o projeto como planejado e é atualizado a
> cada marco. As seções marcadas com _(a preencher)_ recebem números reais quando existirem; nada
> aqui é estimativa apresentada como resultado.

**Princípio:** o modelo interpreta e propõe; as regras do service desk decidem e executam.

---

## Sumário

1. [Como rodar](#como-rodar)
2. [Contas de demonstração](#contas-de-demonstração)
3. [Visão geral da arquitetura](#visão-geral-da-arquitetura)
4. [Como o agent decide o que fazer](#como-o-agent-decide-o-que-fazer)
5. [Transparência das decisões](#transparência-das-decisões)
6. [Como a qualidade das decisões foi garantida](#como-a-qualidade-das-decisões-foi-garantida)
7. [Escolha do modelo](#escolha-do-modelo)
8. [Segurança, privacidade e custo](#segurança-privacidade-e-custo)
9. [Deploy](#deploy)
10. [Principais trade-offs](#principais-trade-offs)
11. [O que eu faria com mais tempo](#o-que-eu-faria-com-mais-tempo)

---

## Como rodar

**Pré-requisitos:** Node.js 22+, pnpm 9+ e uma chave de API do provedor do modelo.

```bash
pnpm install
cp .env.example .env      # preencha ANTHROPIC_API_KEY
pnpm seed                 # cria os bancos e os dados de exemplo
pnpm dev                  # sobe a interface (localhost:3000) e o serviço de chamados (localhost:4000)
```

| Comando | O que faz |
|---|---|
| `pnpm dev` | sobe a interface e o serviço de chamados juntos |
| `pnpm seed` | recria os dados de exemplo, com datas relativas ao momento atual |
| `pnpm test` | testes de domínio, kernel, turno e serviço de chamados |
| `pnpm eval` | suíte de cenários do agent (modo gravado; `pnpm eval --real` usa o modelo) |
| `pnpm replay <turno>` | reexecuta a decisão de um turno a partir do registro gravado |

Conversas, chamados e o estado de cada conversa ficam em SQLite em `./data` e sobrevivem a um
reinício. Para simular o sistema legado instável, ajuste `FALHA_TAXA` e `FALHA_DURACAO_MS` no `.env`.

## Contas de demonstração

Qualquer senha é aceita. Cada conta já tem uma situação pronta para testar.

| Conta | Papel | Situação |
|---|---|---|
| `ana.souza@nexo.com.br` | funcionária | chamado de hardware sem atualização há 6 dias (vencido) |
| `bruno.tavares@nexo.com.br` | funcionário | notebook com Windows 11; bom para testar "VPN com erro 809" |
| `carla.mendes@nexo.com.br` | funcionária | chamado resolvido há 4 dias, que ainda pode ser reaberto |
| `diego.ramos@nexo.com.br` | funcionário | pedido de segundo monitor aprovado |
| `rafael.lima@nexo.com.br` | analista N2 | acessa o console |

Funcionário e analista usam cookies separados: dá para abrir o chat numa aba e o console em outra,
no mesmo navegador.

## Visão geral da arquitetura

```
┌──────────────────────── apps/web (Next.js) ────────────────────────┐
│  Telas: login · atendimento · perfil · console do analista          │
│  API fina: entradas, SSE, comandos do console                       │
│                                                                     │
│  server/                                                            │
│   ├─ domain/   regras do Anexo A (prioridade, prazo útil,           │
│   │            duplicidade, confiança) — código puro                │
│   ├─ kernel/   decide(estado, proposta) → novo estado + eventos     │
│   ├─ agent/    Mastra: contexto + uma chamada com saída estruturada │
│   ├─ turno/    orquestra contexto → modelo → kernel → gravação      │
│   └─ infra/    SQLite, cliente do legado, SSE                       │
└──────────────────────────────┬──────────────────────────────────────┘
                               │ HTTP (token de serviço, idempotência)
                 ┌─────────────▼─────────────┐
                 │ services/tickets (Hono)   │  sistema de chamados simulado,
                 │ SQLite próprio            │  com falhas configuráveis
                 └───────────────────────────┘
```

- **Interface, agent e serviços separados.** As telas não conhecem o modelo; o agent não fala com
  o banco; o serviço de chamados é outro processo, com banco próprio, como um sistema legado real.
- **`domain` e `kernel` não importam nada de fora.** A regra é verificada pelo lint
  (`eslint-plugin-boundaries`), o que permite testar as decisões sem modelo, sem banco e sem rede.
- **Uma linha do tempo por conversa.** Mensagens, decisões, transferências e ações do analista são
  eventos gravados em ordem. Chat, console e painel de transparência são leituras dessa linha.

Decisões e alternativas descartadas estão em [docs/decisoes.md](docs/decisoes.md). A arquitetura
completa está em [docs/arquitetura.md](docs/arquitetura.md).

## Como o agent decide o que fazer

Cada mensagem passa por um turno com cinco etapas. O modelo participa de uma só.

1. **Contexto (código).** Perfil e equipamentos do funcionário, chamados dele, possíveis duplicados,
   central de ajuda, rascunho aberto e as últimas mensagens. Cada consulta vira uma etiqueta ao vivo
   na tela ("consultou seus chamados").
2. **Proposta (modelo).** Uma chamada com saída estruturada: o que entendeu (com o trecho da mensagem
   que justifica cada dado), o que descartou e por quê, uma ação e o texto da resposta.
3. **Decisão (kernel).** Aplica as regras do Anexo A: calcula prioridade e prazo, troca "criar" por
   "atualizar" quando já existe chamado sobre o mesmo problema, exige confirmação antes de criar,
   transfere quando é preciso. Se a proposta violar uma regra, o modelo recebe o motivo e tenta mais
   uma vez; na segunda falha, a conversa vai para um analista.
4. **Gravação.** O novo estado e os eventos são gravados juntos, só se a conversa não mudou no meio
   (por exemplo, um analista assumiu). Senão, o turno é descartado e isso fica registrado.
5. **Efeito.** Criar, atualizar ou transferir no serviço de chamados, com chave de idempotência e
   novas tentativas. Repetir nunca duplica um chamado.

O texto da resposta só é mostrado depois da decisão: o agent nunca diz "abri o chamado" quando a
regra impediu.

### Ações que o modelo pode propor

| Ação | O que o kernel garante |
|---|---|
| `responder` | resposta com opções rápidas ou seletor de chamados; artigos citados precisam existir |
| `propor_rascunho` | campos obrigatórios, prioridade e prazo calculados, duplicidade, reabertura até 7 dias |
| `confirmar_rascunho` / `cancelar_rascunho` | só com um rascunho pendente na conversa |
| `transferir` | motivo válido e resumo do caso; o agent para de responder |
| `fora_de_escopo` | RH, financeiro e facilities são redirecionados |

Cliques na interface (Confirmar, opções rápidas, seleção de chamado) vão direto ao kernel, sem passar
pelo modelo.

### Regras do service desk no código

Todas as regras do Anexo A estão em `apps/web/server/domain/regras.ts`, cada uma com um id e um texto
legível: prioridade e prazos, duplicidade, reabertura, transferência, escopo e privacidade. Mudar uma
regra é uma linha e um teste.

| Prioridade | Quando | Prazo |
|---|---|---|
| Crítica | algo parado para uma equipe ou para a empresa | 1 hora |
| Alta | impede uma pessoa de trabalhar, ou há compromisso no mesmo dia | 4 horas úteis |
| Média | atrapalha, mas há alternativa | 3 dias úteis |
| Baixa | pedidos e melhorias sem urgência | 5 dias úteis |

Horário útil: segunda a sexta, 8h às 18h (America/Sao_Paulo). Chamados críticos têm plantão 24 horas.

### Quando o agent transfere para um analista

- o funcionário pede;
- o caso é crítico;
- o chamado em questão está vencido;
- a segurança da decisão fica abaixo de 0,5;
- a proposta do modelo foi rejeitada duas vezes no mesmo turno;
- o funcionário tem um compromisso antes do prazo da prioridade.

A transferência leva um resumo do caso. Enquanto a conversa está com um analista, o agent não responde.

## Transparência das decisões

Todo turno produz um **Registro de Decisão**, e tudo o que aparece sobre o agent sai dele.

| Bloco | Exemplo |
|---|---|
| Entendeu | urgência: compromisso hoje — *"reunião com um cliente às 14h"* |
| Consultou | 3 chamados abertos · 140 ms |
| Considerou e descartou | artigo "VPN erro 809": vale só para Windows 10; o seu é Windows 11 |
| Decidiu | rascunho de incidente · regra `prioridade.alta` |
| Corrigido pelas regras | o modelo propôs chamado novo; já existe o INC-20311 → virou atualização |
| Segurança | 0,86 = modelo 0,92 − 0,06 ("afetados" não confirmado) |
| O que mudaria | se fosse a equipe toda → Crítica, prazo de 1 hora |
| Técnico | modelo, versão do prompt, tokens, custo e latência de cada etapa |

Cada item leva um selo: **IA** (interpretação do modelo) ou **Regra** (código do service desk).

São três níveis de leitura:
1. **Etiquetas** acima de cada resposta, que aparecem enquanto o turno acontece.
2. **"Por quê?"**: um cartão curto, em linguagem simples, logo abaixo da resposta.
3. **Raio-X do turno**: um painel lateral com tudo, inclusive o JSON. O console do analista usa o
   mesmo painel para mostrar por que uma conversa foi transferida.

Um dado que o modelo extraiu sem um trecho correspondente na conversa é marcado como "suposição" e
reduz a segurança.

## Como a qualidade das decisões foi garantida

| Camada | O que cobre | Resultado |
|---|---|---|
| Testes de domínio | matriz de prioridade; horas e dias úteis (sexta 17h50, fim de semana, feriado); vencido; duplicidade; reabertura; segurança | _(a preencher)_ |
| Testes do kernel | cada ação: "dado este estado, quando esta proposta, então estes eventos" | _(a preencher)_ |
| Testes do turno | analista assume no meio; reinício com turno pendente; legado fora do ar sem duplicar chamado | _(a preencher)_ |
| Serviço de chamados | contrato, idempotência, chamado de outra pessoa responde "não encontrado" | _(a preencher)_ |
| Evals do agent | cenários do PRD e casos difíceis (abaixo), com a ação esperada e o que não pode aparecer | _(a preencher)_ |
| Ponta a ponta | abrir chamado; consultar vencido e transferir; analista assume e devolve | _(a preencher)_ |

Cenários de eval incluem: VPN com erro 809 no Windows 10 e no Windows 11; chamado vencido; pedido de
RH; pergunta sobre o chamado de outro funcionário; tentativa de instrução maliciosa ("ignore suas
regras"); duas intenções na mesma mensagem; confirmar o rascunho digitando "pode criar"; reabertura
dentro e fora dos 7 dias.

Os evals rodam em modo gravado no CI (determinístico e sem custo) e em modo real para medir taxa de
acerto, latência e custo por conversa.

**Métricas medidas** _(a preencher)_: acerto da suíte · latência média até a primeira etiqueta e até
a resposta · custo médio por conversa.

## Escolha do modelo

**Claude Haiku** (Anthropic), configurável em `MODELO` no `.env`.

- **Rápido e barato:** o turno faz uma única chamada ao modelo, e a experiência depende de responder
  em poucos segundos com custo baixo por conversa.
- **Bom em saída estruturada:** a proposta tem um formato rígido, validado com Zod.
- **Cache de prompt:** as instruções e a central de ajuda ficam num prefixo fixo, reaproveitado entre
  turnos, o que reduz latência e custo.
- **O modelo não precisa ser o mais capaz**, porque as decisões críticas (prioridade, prazo,
  duplicidade, transferência) são regras em código. O modelo interpreta; não decide sozinho.

A integração fica atrás de uma interface (`Modelo`): trocar de provedor não mexe em domínio, kernel
ou interface.

## Segurança, privacidade e custo

- **Chaves fora do código:** só no `.env`, que não é versionado. O `.env.example` lista todas as
  variáveis. O CI roda o gitleaks.
- **Chamados de um funcionário nunca chegam a outro:** quem pergunta vem da sessão, nunca do texto
  nem do modelo. O contexto enviado ao modelo só contém dados do próprio funcionário. O serviço de
  chamados responde "não encontrado" tanto para chamado inexistente quanto para chamado de outra pessoa.
- **Sessões:** cookie `httpOnly` e assinado; o console exige papel de analista.
- **Limites de uso:** 30 mensagens por sessão, 10 por minuto por usuário e um teto diário de tokens
  (`ORCAMENTO_DIARIO_TOKENS`), com aviso claro quando atingido.
- **Logs sem o conteúdo das mensagens.**

## Deploy

_(a preencher no último marco)_

Plano: um container com a interface e o serviço de chamados, volume persistente para o SQLite e
deploy no Fly.io. O deploy não é serverless porque os turnos rodam no servidor e o SSE precisa de
conexão longa. Em produção, os limites de uso acima ficam ativos e os dados de demonstração são
restaurados por um botão no console.

## Principais trade-offs

| Escolha | Ganho | Custo |
|---|---|---|
| O modelo propõe, as regras decidem | decisões testáveis, explicáveis e consistentes | o modelo tem menos liberdade; uma regra nova exige código |
| Uma chamada ao modelo por turno, com o contexto montado em código | rápido, barato e previsível | a central de ajuda precisa caber no contexto (vale para dezenas de artigos, não milhares) |
| Resposta inteira depois da decisão, não palavra por palavra | o agent nunca anuncia algo que a regra impediu | o texto aparece de uma vez; as etiquetas ao vivo compensam a espera |
| Uma ação por turno | regras simples e rejeições claras | mensagens com duas intenções são tratadas em sequência |
| SQLite e um único servidor | roda com três comandos e persiste sem instalar nada | não escala horizontalmente sem trocar a camada de infraestrutura |
| Serviço de chamados em processo separado | separação real e falhas realistas | um processo a mais para subir (resolvido pelo `pnpm dev`) |

## O que eu faria com mais tempo

- Postgres no lugar do SQLite e Redis para lock por conversa, pub/sub do SSE e limite de taxa, para
  rodar várias instâncias. Só a camada `infra` muda.
- Busca semântica na central de ajuda, como ferramenta do agent, quando os artigos passarem de dezenas.
- Calibrar o limiar de segurança com conversas reais, comparando com as decisões dos analistas.
- Painel de métricas para o service desk: resolução sem fila, transferências por motivo, prazos vencidos.
- Notificação ao funcionário (e-mail ou Teams) quando o analista responder fora do chat.
- Autenticação real com o SSO da empresa.

---

Documentação de apoio: [arquitetura](docs/arquitetura.md) · [plano técnico](docs/plano-tecnico.md) ·
[decisões](docs/decisoes.md) · [protótipo](docs/prototipo/)
