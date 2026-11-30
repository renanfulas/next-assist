# Sprint M2 · decisão explicável

## Resultado esperado

Bruno relata VPN 809 sem informar o sistema. O servidor lê o Windows 11 do equipamento autenticado, identifica que o artigo Windows 10 não se aplica, registra essa decisão e a explica no chat. O funcionário distingue proposta do modelo, autorização do kernel e recibo do serviço. O Raio-X reproduz a decisão sem rede nem escrita.

## Divisão entre agents

| Responsável | Pasta | Entrega e dependência |
|---|---|---|
| A · domínio | `apps/web/server/domain/` | Segurança heurística explicável e contrafactuais puros com calendário fixo. Consome os tipos existentes. |
| C · interface | `apps/web/components/`, `apps/web/app/globals.css` | Etiquetas, cartão, painel lateral, evidência conferida e estados de progresso. Consome a projeção do integrador. |
| D · avaliações | `apps/web/server/evals/`, `docs/evals/` | Rubrica de artigo/consentimento, corpus real versionado e comparação com o prompt atual. Depende da versão do adaptador. |
| Integrador | `server/turno/`, `server/kernel/`, `server/agent/`, `app/api/`, E2E e docs | Monta contexto com equipamento do dono, aplica a decisão, persiste progresso/registro, protege leitura e integra A, C e D em sequência. |

O serviço de chamados permanece na trilha B, sem mudança necessária nesta sprint. `packages/shared` fica estável. Cada trilha entrega commit, testes, lint e interface de integração antes do merge do marco.

## Ajustes encontrados na revisão

1. O equipamento Windows 11 do seed não entrava no contexto do modelo. A consulta agora parte do dono da sessão; a aplicabilidade do artigo é marcada pelo código e a origem fica no Registro de Decisão.
2. O chat tratava `propor_rascunho` do modelo e `rascunho` do kernel como uma correção, embora fossem o mesmo passo. A comparação usa equivalência semântica.
3. Uma proposta de rascunho do modelo podia iniciar rascunho sem pedido do funcionário. O kernel exige pedido explícito ou rascunho já existente.
4. Etiquetas eram exibidas só depois da resposta. Eventos de progresso persistidos passam pelo SSE durante o turno; a interface não inventa uma consulta antes de ela ocorrer.
5. O artefato M1 de 5/9 expôs falhas críticas de consentimento. O prompt e o corpus real precisam avançar juntos; a CI verifica versão, hash e casos, preservando o spike M0 como histórico.

## Critérios de aceite

- O cartão e o Raio-X mostram dado entendido, evidência verificada ou rejeitada, artigo descartado, regra aplicada, segurança com componentes, contrafactuais, custo disponível, latências, versões e JSON.
- A interface separa proposta, autorização, operação pendente e recibo real. Uma operação sem recibo não aparece como sucesso.
- Replay com relógio e contexto gravados compara ação, regras, estado e operação, sem criar evento, operação ou chamado. Outro funcionário recebe 404 para detalhe e replay.
- Progresso visível vem de eventos reais e desaparece ao concluir o turno. As consultas aparecem no registro com duração.
- Evals reais atuais e casos críticos são publicados por grupo; nenhuma divergência nova entra como linha de base silenciosa. CI, lint, tipos, testes de domínio e E2E de produção ficam verdes.

## Limites desta sprint

O indicador de segurança é uma heurística transparente, não uma probabilidade calibrada. A execução real do modelo mede uma amostra por caso e não prova estabilidade entre chamadas. M3 permanece o próximo marco: perfil, opções rápidas, comparação visual final e estados de erro; M4 e M5 mantêm seus fluxos e E2E próprios.

## Verificação local

- `pnpm typecheck`, `pnpm lint` e `pnpm test`: verdes; 9 testes em `shared`, 115 na web e 10 no serviço de chamados.
- `pnpm eval`: 9/9 casos gravados observados do intérprete e 10/10 do kernel aprovados; cinco casos do intérprete aguardam amostra equivalente e dois efeitos do kernel dependem dos E2E.
- `pnpm --filter @nexo/web eval:real:verify`: artefato v4, dez casos, hashes e cobertura aceitos.
- Build de produção com `CI=true`: Playwright principal 4/4, limites M1 3/3 e legado pendente 1/1.

O corpus real atual registra 10/10 casos sintéticos aprovados, sendo 7/7 críticos, em uma execução por caso. O tempo somado foi 48,7 s e o custo monetário não foi informado pelo adaptador. Esses números não substituem a meta global de M6.
