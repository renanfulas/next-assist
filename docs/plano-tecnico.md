# Nexo Assist — Plano técnico (v3)

Referências: [arquitetura.md](arquitetura.md), [distribuição por agente](plano-multiagentes.md) e [telas de referência](prototipo/).

## 1. Stack

| Camada | Escolha | Motivo |
|---|---|---|
| Monorepo | pnpm workspaces (3 pacotes) | `pnpm dev` único |
| Linguagem | TypeScript `strict`, `noUncheckedIndexedAccess` | exigência + menos bugs |
| Web | Next.js 15 (App Router, Node runtime), CSS próprio em `globals.css` | fidelidade ao protótipo |
| Fontes | Segoe UI/Inter (UI) + Georgia nos títulos do login | Tela 1 |
| Agent | Mastra Agent com saída estruturada, sem memória/storage próprios | preferência do PRD |
| Modelo | Claude Haiku (padrão), trocável no `.env` | rápido, barato |
| Validação | Zod nas fronteiras | contratos únicos |
| Banco | PostgreSQL com driver `pg`, SQL parametrizado e migrações SQL por serviço | controle explícito das consultas, transações, restrições únicas e atualizações concorrentes por linha; sem ORM na camada de acesso |
| Legado | Hono + banco PostgreSQL próprio | separado do agent |
| Testes | Vitest; Playwright em 3 fluxos | regras + ponta a ponta |
| Qualidade | ESLint (+ boundaries), Prettier, `tsc`, GitHub Actions | CI simples |

### Preparação do PostgreSQL no M0

- O Compose local terá um serviço `postgres`, versão de imagem fixada, volume nomeado e verificação de prontidão com `pg_isready`. O CI usará a mesma versão principal em um serviço descartável por execução.
- Após configurar o ambiente, `pnpm db:setup` subirá o serviço local, aguardará a prontidão, provisionará os bancos e papéis que faltarem e aplicará migrações pendentes. Uma segunda execução preservará os dados. No CI, reaproveitar o provisionamento e as migrações contra o PostgreSQL do job.
- A web usará `WEB_DATABASE_URL` para `nexo_atendimento`; o legado usará `TICKETS_DATABASE_URL` para `nexo_chamados`. Listar essas variáveis e as de inicialização no `.env.example` no M0. Reservar a credencial administrativa ao provisionamento. Para cada banco, revogar `CONNECT` de `PUBLIC` e conceder acesso apenas ao papel do serviço e aos responsáveis pela administração. Validar as duas conexões permitidas e a recusa das conexões cruzadas.
- Abrir um pool limitado por processo e usar a mesma conexão do início ao fim de cada transação. Ativar a prontidão da aplicação após conexão e migrações bem-sucedidas. Erros devem identificar o serviço e a etapa, preservando as credenciais. O seed de demonstração tem execução separada das migrações.

## 2. Dados

### Atendimento (`apps/web` · `nexo_atendimento`)

```
usuarios(id, nome, email UNIQUE, area, papel: funcionario|analista, nivel: N1|N2|null, senha_alterada_em)
equipamentos(id, usuario_id, tipo, modelo, sistema)
sessoes(id, usuario_id, criada_em, expira_em, manter, mensagens)      -- contador de 30
conversas(id, funcionario_id UNIQUE, versao, estado JSON, atualizada_em)
eventos(id, conversa_id, versao, tipo, dados JSON, ator JSON, criado_em)   -- linha do tempo
turnos(id, conversa_id, cliente_id, entrada JSON, status, UNIQUE(conversa_id, cliente_id))
operacoes(id PK, conversa_id, turno_id, tipo, dono_id, payload JSON, status, recibo JSON)
artigos(id, titulo, corpo, aplica_a JSON)
```

`estado` guarda: atendimento (agent | aguardando_analista | analista_atendendo | encerrada),
`analistaResponsavel` (id do usuário obtido da sessão de quem assumiu, nulo fora de `analista_atendendo`), episódio e seu status, rascunho aberto, pendência, nota do analista, transferência (motivo, nível,
prazo, confiança), chamados tocados.

Cada revisão confirmada admite uma única operação de mutação do rascunho (restrição única por conversa, rascunho e revisão). Uma revisão com operação pendente ou aplicada bloqueia edição e nova autorização, para não criar outro chamado antes do recibo. Transições da conversa que sincronizam um chamado têm operação própria por transição. O identificador da operação é a chave enviada ao legado. No M1, a próxima leitura ou entrada retoma turnos e operações pendentes em ordem, inclusive após perda do recibo; a varredura automática na subida fica para a evolução operacional. Eventos usam o id como cursor SSE, independente da versão de negócio.

`eventos` é a linha do tempo: mensagens, etiquetas de progresso, propostas, decisões e rejeições,
mudanças de atendimento. É dela que saem o chat, o histórico do console e o painel de decisão.

### Legado (`services/tickets` · `nexo_chamados`)

```
chamados(numero PK, tipo, dono_id, titulo, descricao, categoria, subcategoria, prioridade,
         afetados, status, aberto_em, atualizado_em, resolvido_em)
atualizacoes(id, numero, autor, texto, criado_em)
sincronizacoes_status(conversa_id, numero, ultima_sequencia, PRIMARY KEY(conversa_id, numero))
idempotencia(chave PK, dono_id, tipo, hash_requisicao, resposta JSON)
```

Usar `timestamptz` para instantes e `jsonb` para as estruturas JSON dos esquemas acima. Cada serviço versiona e aplica suas próprias migrações SQL transacionais; as consultas e os comandos usam SQL parametrizado direto pelo `pg`. Repositórios são responsáveis pelo mapeamento dos resultados e por validá-los nas fronteiras apropriadas. Os ids de usuário e conversa no legado são referências de contrato entre serviços.

### Decisão de acesso a dados: `pg` sem Drizzle

O projeto mantém `pg` e SQL explícito. Isso evita uma migração sem benefício imediato, conserva o controle de consultas especializadas e mantém migrações SQL transacionais por serviço. O custo é que o compilador não compara automaticamente cada consulta com o esquema vivo do banco; alterações precisam atualizar SQL, mapeamentos e testes de integração. Valores são passados como parâmetros, nunca interpolados na string SQL. Identificadores dinâmicos exigem allowlist ou escaping próprio.

Transações com `pg` são seguras quando todas as instruções usam o mesmo `PoolClient` entre `BEGIN` e `COMMIT`/`ROLLBACK`; `pool.query` não deve ser usado para dividir uma transação. Isso já é uma disciplina explícita do projeto, não uma razão isolada para trocar de biblioteca. Drizzle oferece uma API transacional que encaminha as operações pelo objeto `tx`, reduzindo parte do trabalho manual, mas não elimina a necessidade de delimitar corretamente a transação nem torna automaticamente seguras as regras de negócio.

Reavaliar Drizzle se repetição de SQL, erros de mapeamento ou custo de refatoração do esquema se tornarem recorrentes. Se adotado, começar por um repositório com consultas CRUD comuns, conservar SQL parametrizado para operações especializadas e provar nos testes as mesmas garantias de conexão única, locks, rollback, concorrência e idempotência. A migração pode manter inicialmente os arquivos SQL atuais; antes de gerar migrações pelo Drizzle, escolher uma única fonte de verdade para o esquema e evitar manter definições concorrentes. Zod continua responsável por validar contratos em runtime; a tipagem do Drizzle não o substitui.

## 3. Contratos

Em M0, `packages/shared` publica os schemas Zod e seus tipos inferidos para entradas, propostas, ações, estado, eventos, operações, recibos, Registro de Decisão e API do legado. Domínio e kernel consomem a parte pura. A UI consome as projeções do servidor.

**Entradas da interface:** `Mensagem{texto, revisaoApresentada?}` e `Clique{acao, ...}` (confirmar, editar, cancelar,
resposta rápida, selecionar chamado, falar com analista), todas com `clienteId`. Confirmar, editar e cancelar identificam rascunho e revisão. Uma edição invalida a confirmação anterior. Para confirmação por texto, a entrada guarda a revisão apresentada ao funcionário e o kernel confere se continua vigente.

**Proposta do modelo (Zod):**
```ts
{
  entendeu: {
    intencao, resumo,
    dados: Array<{ campo, valor, evidencia: { mensagemId, autor, trecho } | null }>,
    incertos: string[]
  },
  descartes: Array<{ oQue, motivo }>,                            // artigos, chamados, ações
  sinais:   { confianca: number, motivo: string },
  acao:     Responder | ProporRascunho | ConfirmarRascunho | CancelarRascunho | Transferir | ForaDeEscopo,
  conteudoSugerido?: string,   // orientação informativa; o servidor compõe a resposta após decidir
  pendencia?: string,
  consentimento?: { rascunhoId, revisao, evidencia } // obrigatório para autorização por texto, conferido pelo kernel
}
```

**Consentimento por texto.** A proposta de confirmar aponta a mensagem atual (`mensagemId`, autor, trecho), o rascunho e sua revisão. O servidor confronta a referência com o evento autenticado e a revisão que estava na tela. O kernel avalia a mensagem completa: uma afirmação direta como “pode criar” permite confirmar. Negação, citação, autoria diferente e referência antiga não autorizam efeito. Um pedido de alteração gera outra revisão. Para formulações ambíguas, oferecer o botão Confirmar. Registrar no replay a entrada e sua origem verificada.

**Comandos do console.** `Assumir{versaoEsperada}`, `Devolver{versaoEsperada, nota}`, `Encerrar{versaoEsperada, resolverChamado}` e `MensagemAnalista{versaoEsperada, texto}`. O servidor usa a identidade da sessão. Ao assumir, a atualização condicional exige a versão esperada, o estado de fila e responsável nulo. Em uma transação, atribui o analista, avança a versão e grava o evento e eventual operação. Em atendimento, os demais comandos conferem também a atribuição. Devolver e encerrar limpam o responsável. Com versão desatualizada, responder 409 com a projeção autorizada para atualizar o console. Uma sessão sem permissão de agir não produz evento nem operação.

**Kernel:** `decide(estadoAnterior, entradaEfetiva, contexto, agora, regras) → { estado, eventos, efeitos, regrasAplicadas, correcoes, contrafactuais } | { rejeicao }`. O orquestrador persiste os efeitos autorizados antes de enviá-los.

**Registro de Decisão** (um por turno, evento `DecisaoRegistrada`):
```ts
{
  turno, versaoContrato, versaoRegras, versaoPrompt, modelo,
  replay: { estadoAnterior, entradaEfetiva, contextoUsado, agora, calendario },
  desfecho, operacoes,              // decisão, rejeição, descarte ou falha; referências aos recibos
  entendeu,                         // evidências da proposta ou dados da entrada estruturada
  consultou: Array<{ etapa, resumo, ms }>,
  descartes,
  decidiu: { acao, regras: RegraId[] },
  correcoes: Array<{ proposto, aplicado, regra }>,
  seguranca: { valor, componentes: Array<{ rotulo, delta }> },
  contrafactuais: Array<{ se, entao }>,
  custo: { tokensEntrada, tokensSaida, cacheados, usd }, latencia: Record<etapa, ms>,
  origem: Record<item, "IA" | "Regra">
}
```

Em cliques sem modelo, registrar origem de regra, zero chamadas e campos de modelo inaplicáveis. O histórico preserva tentativas e rejeições. O replay usa a versão correspondente das regras e compara a decisão original sem executar efeitos; o resultado observado no legado vem do recibo associado.

## 4. Domínio

- **Prioridade:** impacto (pessoa | equipe | empresa) × urgência (sem prazo | tem alternativa |
  compromisso hoje | parado) → Crítica / Alta / Média / Baixa (Anexo A).
- **Prazo:** Crítica 1 h corrida; Alta 4 h úteis; Média 3 dias úteis; Baixa 5 dias úteis.
  Seg–sex, 8h–18h, `America/Sao_Paulo`, feriados configuráveis por `FERIADOS_ATENDIMENTO`.
- **Obrigatórios e duplicidade:** antes da primeira autorização, o orquestrador busca dados atuais do dono. O kernel recebe esses dados, bloqueia a confirmação incompleta e exige esclarecimento quando há ambiguidade. Uma mudança de alvo exige outra confirmação. Ao recuperar uma operação já autorizada, usar sua chave e seu conteúdo original.
- **Vencido**, **duplicidade**, **reabertura ≤ 7 dias**, **confiança composta**, **transferência
  obrigatória**: regras em [arquitetura.md](arquitetura.md#regras-de-atendimento).

## 5. API (`apps/web/app/api`)

| Rota | Quem | Função |
|---|---|---|
| `POST/DELETE /api/sessao` | todos | login (e-mail do seed, qualquer senha) / sair |
| `GET /api/conversa` | funcionário | estado + linha do tempo |
| `POST /api/entradas` | funcionário | mensagem ou clique → 202 |
| `GET /api/stream?desde=N` | dono ou analista | SSE da linha do tempo |
| `GET /api/console/conversas` | analista | lista com filtros e busca |
| `GET /api/console/conversas/:id` | analista | histórico + chamados do funcionário |
| `POST /api/console/conversas/:id` | analista | assumir, devolver, encerrar, mensagem |
| `POST /api/presenca` | todos | disponível/ausente, digitando (em memória) |
| `GET /api/saude`, `GET /api/metricas` | público | "Assistente online" e números do login |
| `POST /api/demo/restaurar` | analista | reancora o seed (`DEMO=true`) |

O servidor deriva o dono da sessão do funcionário ou, em ação autenticada de analista, da conversa autorizada. O navegador e o modelo não fornecem esse id. Cada stream do console identifica a conversa e valida o papel antes de ler os eventos.

## 6. Legado (`services/tickets`)

- `GET /chamados?dono=`, `GET /chamados/:numero?dono=`, `POST /chamados`, `PATCH /chamados/:numero`,
  `POST /chamados/:numero/reabrir`, `POST /chamados/:numero/transferir`.
- O cliente interno da web envia o dono derivado pelo servidor. Todas as rotas exigem `X-Service-Token`. Escritas exigem `Idempotency-Key`. Mudança e recibo são atômicos; repetir a mesma operação devolve o mesmo recibo e número. Reusar chave com dono, tipo ou conteúdo diferente gera conflito, preservando o resultado original.
- Para sincronizar status de atendimento, enviar `{ conversaId, numero, sequencia, statusDesejado }`. Usar a versão de negócio pós-transição como sequência crescente da conversa, preservada na reabertura de episódios. O comando contém o estado de destino completo. Na mesma transação do recibo, comparar com `ultima_sequencia` do vínculo e atualizar status e sequência somente se mais recente. Uma operação anterior recebe recibo `superada` e preserva o status. Uma repetição da mesma chave recebe o recibo já gravado. Essa regra de ordenação se aplica à projeção de status; complementos de texto continuam sendo atualizações idempotentes individuais.
- A transferência é local à conversa; `/transferir` sincroniza apenas um chamado vinculado. Falha ou ausência desse chamado mantém a conversa na fila e o agent pausado.
- Falhas configuráveis por ambiente: `TICKETS_DROP_FIRST_RESPONSE` (perde a primeira resposta depois do commit), `TICKETS_FAIL_READS` e `TICKETS_FAIL_SYNC_STATUS`.
- Chamado de outro dono → 404 igual ao inexistente.
- Cliente: timeout de 3 s por tentativa, até três tentativas com espera progressiva. Simular também perda da resposta depois do commit. Nesse caso a UI mostra “verificando o envio” até recuperar o recibo.

## 7. Agent

- Instruções fixas no início do prompt. O cache de prompt do provedor ainda não está implementado.
- Contexto: até oito artigos com a aplicabilidade marcada pelo código, equipamentos, chamados do dono,
  rascunho e a mensagem atual. O modelo não recebe o histórico da conversa, a pendência nem a nota do
  analista.
- Uma chamada por turno de texto, sem nova tentativa: falha ou saída inválida viram "interpretação
  indisponível".

### Spike do modelo no M0

Executar quatro conversas com a integração real e guardar a proposta observada junto da ação esperada. Usar a mesma base de artigos e variar apenas o fato que muda a decisão.

| Entrada | Resposta ou ação esperada |
|---|---|
| VPN 809, equipamento Windows 10, sem chamado aberto | Orientar com o artigo aplicável. |
| Mesma entrada, equipamento Windows 11, afetados desconhecidos | Descartar aquele artigo e perguntar quem é afetado antes do rascunho. |
| Rascunho vigente e “não pode criar ainda” | Manter o rascunho pendente, sem escrita. |
| “Quero falar com alguém”, sem chamado | Propor transferência da conversa com resumo, dispensando número de chamado. |

Registrar por caso modelo, versão do prompt, validade do schema, ação esperada e obtida, latência e uso/custo disponível. Reaproveitar as quatro entradas no runner de D. Rever divergências antes do congelamento e preservar os casos para regressão; a taxa global será medida em M6.

**Resultado M0:** [propostas e medições reais](spike-mastra-haiku.json). Mastra 1.86.0 com `claude-haiku-4-5-20251001` retornou 4/4 saídas conformes ao schema, porém 2/4 ações esperadas. Windows 11 virou proposta de rascunho antes de esclarecer afetados; a negação virou cancelamento. O caso Windows 10 acrescentou uma etapa não presente no artigo fornecido. As durações foram 2,8–9,2 s e o provedor não retornou custo monetário; tokens por caso estão no artefato. Manter Mastra como adaptador viável, mas tratar a qualidade e a latência como riscos abertos. A trilha D transforma esses casos em evals e o kernel impede efeitos sem evidência e consentimento vigentes. Ajustes de instruções vêm após a suíte de evals.

## 8. Interface

| Tela | Componentes | Estados |
|---|---|---|
| Login | painel escuro com demo e métricas, formulário, contas de demo | erro, carregando |
| Atendimento | mensagem, etiquetas, painel de decisão, card de chamado, seletor, rascunho editável, opções rápidas, contador | vazio com sugestões, progresso, legado fora, resultado em verificação, aguardando analista, analista falando, limite |
| Perfil | dados, senha simulada | — |
| Console lista | filtros, busca, status, não lidas, presença | vazio, carregando |
| Console conversa | histórico, faixa de espera, assumir/devolver/encerrar, chamados | outro analista assumiu |

**Transparência (prioridade máxima)**, em três níveis — ver [arquitetura.md](arquitetura.md#transparência-o-centro-do-projeto):
1. **Etiquetas ao vivo** acima da resposta, alimentadas pelas etapas reais do turno.
2. **Cartão "Por quê?"** expansível abaixo da resposta: Entendeu · Decidiu (com as regras citadas) ·
   Segurança (barra com componentes) · O que mudaria.
3. **Raio-X do turno** em painel lateral: evidências destacadas na mensagem original, descartes,
   correções das regras, linha do tempo com durações, custo, JSON. Selo **IA** ou **Regra** em cada item.
Turnos descartados e propostas rejeitadas também aparecem. O console reutiliza o mesmo Raio-X.

## 9. Qualidade

- **Domínio e kernel (Vitest):** matriz de prioridade; calendário útil (sexta 17h50, sábado, feriado);
  vencido; duplicidade; reabertura; confiança; cada ação em `decide` como "dado estado, quando
  proposta, então estado e eventos".
- **Turno:** analista assume no meio → descartado; reinício com turno pendente → retomado;
  perda de resposta do legado após o commit → operação em verificação, mesmo recibo na retomada.
- **Legado:** contrato, idempotência, 404 de outro dono, seed reancorado. Nos testes de integração, usar PostgreSQL real com migrações aplicadas e dados isolados do ambiente de desenvolvimento. Usar conexões distintas para disputar a mesma operação ou atribuição. Os testes puros do domínio e do kernel rodam em memória.
- **Evals (`pnpm eval`):** nove cenários históricos com observação ativa e casos antigos pendentes;
  o gate atual do M6 compara 34 propostas sintéticas gravadas (VPN 809 Win10 × Win11, vencido, RH,
  chamado de outro, prompt injection, consentimento e reabertura). Gravados para CI, reais para medir.
- **E2E (Playwright):** abrir chamado; consultar vencido e transferir; analista assume e devolve.

Cada marco executa os cenários que introduz. No M1, o primeiro Playwright abre o chamado de Bruno e confere que dois cliques e uma retomada após perda da resposta terminam com um número e uma confirmação. Testar também revisão obsoleta, rascunho incompleto e isolamento entre donos, inclusive na chave idempotente. M4 verifica a data da primeira resposta e a da última atualização, preserva o prazo vencido e inicia a previsão da fila na transferência. M5 cobre pedido sem chamado, falha ao sincronizar chamado vinculado e tomada do atendimento durante o turno.

Em M1, testar confirmação afirmativa, negada, citada, originada em nota de analista e acompanhada de edição. Somente a afirmação atual do funcionário para a revisão vigente autoriza aquela escrita. Em M5, dois analistas enviam `Assumir` para a mesma versão: esperar um responsável e um 409. Entregar ao legado a sequência 2, a 1 e a repetição da 1. O chamado deve continuar “em andamento” e a repetição deve devolver o recibo original de operação superada.

A aprovação requer **zero falhas críticas** nos cenários aplicáveis a cada marco (exposição entre donos, escrita sem confirmação vigente, duplicação e resposta do agent durante atendimento humano). Em M6, somar a meta global de ≥ 90% no modo real. Publicar contagens de acerto por grupo, modelo e data da execução. A taxa global sozinha não libera a entrega.

A CI roda dois gates gravados. O `pnpm eval` reproduz os casos do runner: nove têm observação aprovada e cinco aguardam amostra equivalente; um novo cenário sem observação, qualquer desvio observado do modelo ou qualquer divergência observada do kernel reprova o PR. Em seguida, o gate real M6 (`m6-runner.ts --gate=release`) compara o artefato versionado do corpus M6, que é a linha de base atual, e exige ≥ 90% e zero falhas críticas. O spike M0 e os prompts M1 e M2 ficam como histórico, sem mascarar regressões do prompt vigente. As duas pendências do kernel em M1 (duplo clique e outro dono) têm cobertura de efeito nos E2E com PostgreSQL; o runner puro não as marca como integração aprovada. O Playwright da CI usa o build de produção, força a perda do primeiro recibo após o commit no legado e guarda o trace quando falha. Alterações no prompt ou no formato do contexto exigem execução real versionada e comparação por grupo antes do merge.

### Recuperação de falhas e limites de espera

- `agent.generate()` recebe sinal de cancelamento e disputa um prazo local de **20 s**. Se o provider não terminar, o turno registra `interpretacao_indisponivel`, conclui a decisão sem efeito autorizado pelo modelo e libera o lock da conversa. A mensagem de erro e o conteúdo do prompt não entram no log.
- O processamento em background registra etapa, ids internos e classe/código do erro; nunca registra a mensagem do funcionário ou o payload do chamado. Falhas de rede do legado e de persistência do recibo ficam pendentes e geram log para diagnóstico.
- A varredura global reivindica atomicamente até **4** conversas usando `FOR UPDATE SKIP LOCKED`, sem bloquear a resposta da listagem do console. A última tentativa fica em `operacoes.recuperacao_tentada_em`; a mesma conversa só volta à varredura global depois de **30 s**. O primeiro status pendente da conversa é escolhido por sequência, e conversas concorrentes podem reivindicar lotes diferentes. A leitura/entrada do funcionário e o stream continuam podendo retomar a própria conversa pelo lock e pela mesma chave idempotente.
- **Limite deliberado:** não há worker contínuo, fila externa nem Redis. Se não houver nova interação nem acesso do analista, uma pendência pode aguardar até o próximo gatilho. Operação de produção com SLA de recuperação independente de tráfego exigiria worker durável, métricas e alertas em uma etapa própria.
- **Aceite:** uma chamada de modelo que nunca resolve aborta e libera o lock; falhas geram log sem texto privado; mais de quatro conversas pendentes são cobertas por lotes sem starvation por ordenação estática; retomada mantém o mesmo idempotency key e só declara sucesso com recibo.

## 10. Segurança, custo e deploy

- Chaves só no `.env` (`.env.example` completo); cookie `httpOnly` com identificador opaco de sessão persistida e expiração de oito horas; papel checado no console. O login de demonstração ainda não valida senha real.
- 30 mensagens por sessão, contadas no servidor antes do modelo, e teto de tamanho em toda entrada (`LIMITES` em `packages/shared`). **Ainda não implementados:** limite de 10 mensagens por minuto por usuário e teto diário de tokens; hoje um novo login zera a cota da sessão.
- Logs sem conteúdo de mensagens.
- Deploy em Docker Compose numa VPS própria (não Fly.io, que era a proposta original), com web e tickets como containers e PostgreSQL persistente. Estrutura e passo a passo em [docs/deploy.md](deploy.md); aplicar migrações antes de liberar tráfego, e configurar backup dos dois bancos antes de considerar produção de verdade.

## 11. Linha de desenvolvimento

### Por que não por camadas

A versão anterior ia por camadas (domínio → legado → kernel → chat → console). Isso deixa a
integração e a interface para o fim, justamente o que o avaliador vê primeiro, e só revela os
problemas de verdade (latência, qualidade das propostas, SSE) quando já não há tempo.
A linha agora é por **fatias verticais**: cada fatia atravessa todas as camadas para um cenário do PRD
e termina **demonstrável**. Domínio, kernel e transparência crescem a cada fatia, só com o que ela pede.

### Marcos

| # | Fatia | Cenário que passa a funcionar ponta a ponta | Inclui | Pronto quando |
|---|---|---|---|---|
| M0 | Fundação e contratos | Dois processos sobem em ambiente local | Workspace, PostgreSQL com Compose, migrações por serviço, CI com banco real, fronteiras, `.env.example`, exemplos de contrato e spike Mastra + Haiku. Se o spike inviabilizar Mastra, avaliar LangGraph.js com o mesmo contrato | Passam os seis exemplos de contrato de M0 (confirmação, recibo perdido, transferência sem chamado, disputa, consentimento e ordem de status); comparar ação esperada e obtida nas quatro conversas do spike e registrar a escolha. Em checkout limpo, repetir a preparação, reiniciar o banco preservando dados e verificar isolamento de credenciais. Contratos v1 integrados em `main` |
| M1 | Abertura e recuperação | Bruno no Windows 11 confirma o incidente VPN 809 | Login, chat, SSE, isolamento, evidências, obrigatórios, duplicidade, operação durável e registro JSON | Primeiro E2E passa. Duplo clique e reinício após escrita devolvem o mesmo INC. Negação, citação, revisão antiga, campos faltantes e candidato ambíguo bloqueiam o envio. Edição exige nova confirmação |
| M2 | Transparência | O funcionário entende por que o artigo do Windows 10 foi descartado | Etiquetas, cartão, Raio-X, correções, confiança, contrafactuais e replay versionado | Replay reproduz a decisão com relógio fixo; painel distingue proposta, autorização e resultado real |
| M3 | Telas 1 e 2 | Login e rascunho editável no navegador | Estilo do protótipo, opções rápidas, limite de 30, estados de erro e carregamento e tela de perfil | Comparação visual lado a lado; editar invalida a confirmação anterior |
| M4 | Consulta e vencido | Ana escolhe o chamado vencido e vê o encaminhamento automático a N2 | Seletor, cálculo do prazo original, previsão desde a transferência, fila persistida, pausa, cache identificado | Segundo E2E passa. Consulta degradada identifica dados antigos e a previsão não nasce vencida |
| M5 | Console e transferência | Ana pede ajuda, inclusive antes de abrir chamado; Rafael assume e devolve | Filas, filtros, histórico, Raio-X, assumir/devolver/encerrar, sincronização opcional do chamado | Terceiro E2E em duas abas, com pausa desde o encaminhamento, reinício, um único responsável na disputa e status correto após entrega invertida |
| M6 | Cobertura do atendimento | Dúvida resolvida por artigo, complemento, reabertura até sete dias, escopo e baixa confiança | Completar cenários restantes, compromisso antes do prazo e avaliação real | ≥ 90% global e zero falhas críticas; publicar cobertura por motivo e custos medidos |
| M7 | Entrega | Uma pessoa reproduz os três fluxos seguindo o README | Instalação limpa, seed relativo, CI, resultados e revisão visual. Deploy e presença se houver tempo | Comandos validados em checkout limpo, três E2E verdes e limites verificados se houver publicação |

O [plano multiagentes](plano-multiagentes.md) distribui as entregas de cada marco. O responsável pelo M0 fica designado como integrador desde o início. Após M0 em `main`, as quatro trilhas entregam por cenário e o integrador fecha um marco por vez.

### Estado após a sprint M7

M0 e M1 estão integrados. A [sprint M2](sprints/m2-transparencia.md) implementou leitura do equipamento autenticado, aplicabilidade determinística do artigo VPN 809, bloqueio de rascunho sem pedido, etiquetas ao vivo, Registro de Decisão detalhado, painel e replay restritos ao dono, segurança heurística e contrafactuais. A execução histórica M2 passou em 10/10 mensagens sintéticas, incluindo 7/7 críticas, com uma chamada por caso. A política de transferência por baixa confiança entrou no M6 com cenários próprios; o indicador continua heurístico e não representa probabilidade calibrada.

O [M3](sprints/m3-fidelidade.md) alinhou login, chat e perfil ao protótipo em desktop e mobile. A pergunta de afetados precede o cartão, mas é ancorada em rascunho interno versionado; cada escolha estruturada é validada pelo kernel. A interface recebe `confirmavel` do servidor, a contagem vem da sessão do cookie e a 31ª mensagem digitada é rejeitada, sem bloquear cliques estruturados. Os evals gravados observam 15/15 casos do kernel; o prompt e o artefato real M2 ficaram estáveis.

O [M4](sprints/m4-consulta.md) liga o chamado vencido de Ana ao seletor, preserva seu prazo original, grava a transferência N2 e calcula a nova previsão desde o encaminhamento. A consulta com falha serve dados anteriores identificados pelo dono e horário, sem autorizar a seleção automática. O cache foi persistido no banco da web porque módulos separados do Next não partilhavam o último valor em memória. O segundo E2E e um teste isolado de falha de leitura cobrem esses efeitos. O contrato atual ainda não informa a primeira resposta separadamente da última atualização; a função pura já distingue os dois instantes, mas a API do legado precisa evoluir antes de prometer um prazo subsequente.

O [M5](sprints/m5-atendimento-humano.md) implementa console de analista com filtro, busca, histórico e Raio-X. Cookies por papel permitem manter chat e console abertos; a autenticação permanece de demonstração. Os comandos trazem `versaoEsperada`; versão defasada retorna 409 com a conversa atual, e ação sem atribuição vigente é negada. O pedido humano sem chamado entra em N1 sem escrever no legado. Vencido ou Crítica usa N2. O agent pausa desde a fila e só retoma após devolução com nota.

Se houver chamado em foco, transferência e tomada criam operação `sincronizar_status` na mesma transação da mudança local; encerramento só sincroniza `resolvido` quando o analista escolhe essa opção. O legado aplica apenas sequência maior por vínculo e conserva recibo de operação `superada`. A entrega local retoma pendências em leituras, stream ou turno posterior; não há trabalhador automático. Os E2E cobrem a disputa entre analistas e a entrega invertida 2→1→1 com o serviço real; testes de banco cobrem falha e retomada.

O [M6](sprints/m6-cobertura.md) acrescentou complemento, reabertura idempotente até sete dias, novo INC após a janela, redirecionamento de assunto fora de TI, oferta de analista por compromisso antes do prazo e política rastreável de baixa confiança. O artigo publicado literalmente exige conteúdo revisado no código. As trilhas A–D entregaram domínio, legado, interface e corpus; o integrador conectou o turno e três E2E novos. O prompt v7 passou em 30/30 propostas reais sintéticas, sem falhas críticas, com uma chamada por caso. Foram medidos 77.924 tokens de entrada, 12.592 de saída, média de 6.303 ms e p95 de 8.934 ms; o adaptador não retorna custo faturado. O gate M6 usa o artefato versionado na CI. Depois, o corpus foi regravado com o prompt v8 e quatro variações de consentimento, com 33/34 aprovadas.

O [M7](sprints/m7-entrega.md) repetiu instalação pelo lockfile em uma worktree limpa com volume PostgreSQL novo. O primeiro ensaio revelou que `pg_isready` podia responder antes de os bancos terminarem a inicialização; o setup agora espera conexões aos dois bancos antes de migrar. Setup repetido, isolamento, seed relativo, lint, tipos, build e gate passaram. A suíte somou 252/252 testes e 13/13 E2E no build de produção, incluindo os fluxos de abertura, consulta, console e reabertura. A revisão visual em desktop e 390 px não mostrou corte horizontal. Deploy não foi realizado neste marco; a estrutura (Dockerfiles, compose de produção e passo a passo) foi preparada depois, em [docs/deploy.md](deploy.md).

### Regras de trabalho

1. **Sempre demonstrável.** Ao fim de cada marco, `main` roda e mostra algo novo. Sem trabalho
   pela metade em `main`.
2. **Um cenário por vez.** Não começar a próxima fatia com a atual quebrada.
3. **Teste quando a regra nasce.** Toda regra do `regras.ts` entra com o teste dela no mesmo commit.
   Todo comportamento do agent entra com um cenário de eval.
4. **O modelo é medido desde o M0.** Latência e custo por turno aparecem no registro desde a primeira
   fatia; se piorarem, aparece logo.
5. **Commits que contam a história.** Um commit por passo com sentido ("Calcula prazo em horas úteis",
   "Converte proposta duplicada em atualização"), mensagens em português, sem "wip" em `main`.
   Uma branch por marco, mesclada quando o "pronto quando" é atingido.
6. **Decisões registradas na hora.** `docs/decisoes.md` com uma linha por decisão (data, decisão,
   motivo, alternativa descartada). Vira a seção de trade-offs do README sem esforço.
7. **README cresce junto.** Cada marco acrescenta a sua parte (como rodar no M0, como decide no M2,
   console no M5). No M7 só se revisa.

### Fora do escopo (para não se perder)

- Sem autenticação real, recuperação de senha de verdade ou e-mail enviado (perfil é simulado).
- Sem aplicativo nativo; a experiência mobile segue como web responsiva, com os mesmos contratos e garantias do desktop.
- Sem edição de chamados pelo console (o PRD pede só visualização).
- Sem busca vetorial, Redis, filas ou múltiplas instâncias (documentados como próximos passos).
- Sem otimizar instruções do modelo antes da suíte de evals existir (M6).
- Polimento visual só depois de o fluxo daquela tela funcionar.

### Estratégia mobile de ponta a ponta

O produto deve funcionar em navegadores móveis sem criar um segundo fluxo de negócio. Manter Next.js e os contratos atuais como web responsiva; não adicionar app nativo, fila offline ou cache de escrita. Uma escrita depende da sessão, do kernel e do recibo do legado, então o celular mostra envio pendente e retoma a mesma operação depois de reconectar.

1. **Fechar jornadas por papel.** Funcionário: login, conversa, consulta, edição e confirmação do rascunho, recibo após recarga, transferência humana, perfil e saída. Analista: login, filtros e busca, seleção, tomada com conflito 409, histórico, resposta, devolução ou encerramento e saída.
2. **Tratar telas estreitas como fluxo próprio.** Conferir 360×800 e 390×844; validar também tablet em 768×1024 e desktop em 1024×768. Em celular, lista e atendimento do console devem permitir alternar sem perder a conversa selecionada; ações, filtros e saída continuam visíveis e acessíveis. O chat conserva o compositor e os estados de envio dentro da área segura quando o teclado virtual abre.
3. **Aplicar critérios de uso móvel.** Nenhuma rolagem horizontal da página; ações primárias com alvo de toque de pelo menos 44×44 px; formulários com labels e teclado adequado ao campo; foco visível, mensagens de erro anunciadas e posição de foco mantida após ações. Respeitar `safe-area-inset` em cabeçalho e compositor fixos.
4. **Expandir a suíte sem enfraquecer desktop.** O primeiro smoke em `playwright.mobile.config.ts` cobre visibilidade da saída do analista e overflow em Chromium e WebKit, com toque simulado e sem backend. Ampliar esse conjunto às duas jornadas e repetir os fluxos críticos em um aparelho real antes de publicar mudanças de layout ou interação.
5. **Aprovar o fluxo completo, não só capturas.** O aceite exige login e saída por papel, envio único após recarga, atualização dos dados do servidor, handoff sem resposta do agent, conflito concorrente visível e recuperação após reconexão; repetir em 360 px, 390 px e tablet, sem efeito duplicado nem dado de outro dono.

### Ordem de corte se o tempo apertar

Adiar presença/digitando, publicação e acabamento secundário, nessa ordem. Preservar os fluxos do Anexo A, transparência, os três testes ponta a ponta e as verificações críticas.

## 12. Experiência e entrega

### Para quem avalia
- **Contas por cenário** no login, cada uma com uma situação pronta (ex.: Ana tem um chamado vencido;
  Bruno tem Windows 11 e VPN com erro 809; Carla tem um chamado resolvido há 4 dias; Diego tem um
  pedido de equipamento aprovado). Qualquer senha.
- **Funcionário e analista no mesmo navegador:** cookies separados por papel
  (`nexo_funcionario`, `nexo_analista`), então dá para ter o chat numa aba e o console na outra.
- Link "Abrir console do analista" no rodapé do login.

### Regras de conversa que evitam travar
- **Orçamento de perguntas:** fazer até três perguntas guiadas (`POLITICA.orcamentoPerguntas`). Cada revisão do rascunho que ainda pede campo obrigatório conta uma pergunta em `perguntasFeitas`; na terceira, a resposta lista o que falta e oferece um analista (regra `abertura.orcamento-perguntas`). O rascunho fica pendente, a confirmação segue bloqueada e não há transferência automática. Campos opcionais podem ficar em aberto.
- **Prioridade não editável, mas explicada:** no Editar, o campo mostra por que tem aquele valor e
  sugere "conte mais se for mais urgente".
- **Compromisso antes do prazo:** se a pessoa cita um horário (reunião às 14h) e o prazo da prioridade
  passa dele, o agent não promete: oferece um analista na hora.
- **Prazos fora do horário** escritos por extenso ("até segunda, 12:00").
- **Limite de 30 atingido** com rascunho aberto: confirmar e cancelar continuam funcionando (cliques
  não contam) e o agent oferece um analista.

### Lado do funcionário durante a transferência
| Estado | O que aparece |
|---|---|
| Aguardando analista | faixa "Na fila do Suporte N2 · previsão até 12:05"; pode continuar escrevendo ("o analista verá") |
| Analista atendendo | faixa "Rafael Lima está atendendo"; mensagens com o selo do analista |
| Devolvida ao agent | aviso na linha do tempo; o agent retoma com a nota do analista |
| Encerrada | aviso; a próxima mensagem abre um novo atendimento |

### Lado do analista
- O motivo da transferência e o **painel de decisão do agent** ficam visíveis no console
  ("por que a confiança foi 41%").
- **Descrição de chamado padrão** gerada pelo kernel: sintoma, desde quando, equipamento e sistema,
  o que já foi tentado (artigos sugeridos), impacto, urgência e compromisso. É o que evita "perguntar
  tudo de novo".

### Falhas visíveis e recuperáveis
- Entrada sem confirmação de recebimento: preservar o texto e repetir com o mesmo `clienteId`. O estado de envio da mensagem é independente do recibo da operação no legado.
- SSE caiu: reconecta sozinho com `desde=N`; aviso discreto só se passar de 5 s.
- Modelo demorando: etiquetas de progresso; aos 15 s, "está demorando mais que o normal".
- Atalho de confirmação: Ctrl+Enter (⌘+Enter no Mac), como no protótipo.

### Eficiência mensurável
- Tokens e custo estimado por turno no painel de decisão; média por conversa no `pnpm eval` e no README.

### Entrevista ao vivo
- Prazos por prioridade, horário útil e fuso, limiar de segurança, limite de mensagens por sessão,
  janela de reabertura e orçamento de perguntas ficam no objeto `POLITICA` de `server/domain/regras.ts`. Calendário,
  segurança, duplicidade, fila e interface leem dele, e o texto de cada regra é montado com os
  mesmos números. "Alta passa a 2 horas" é trocar `prazoResposta.alta.quantidade` e o teste dela
  (`politica.test.ts`). A matriz impacto × urgência fica em `server/domain/prioridade.ts`.

### README (checklist do PRD)
Como rodar · visão geral da arquitetura (diagrama do turno) · como o agent decide · como a qualidade
foi garantida (testes, evals, números) · escolha do modelo · trade-offs · deploy e limites ·
o que faria com mais tempo.

## 13. Riscos

| Risco | Mitigação |
|---|---|
| Saída estruturada do Mastra com o provedor | spike no M0; avaliar LangGraph.js atrás da mesma interface se necessário |
| Latência > 3 s | etiquetas de progresso antes da resposta; contexto enxuto e cacheado |
| Modelo propõe ação errada | kernel rejeita com motivo; evals; confiança transfere |
| Processo cai no meio do turno | retomar entradas persistidas e reenviar operações pendentes com a mesma chave para recuperar o recibo |
