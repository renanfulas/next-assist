# Sprint M3 · telas e interação do atendimento

## Resultado

As telas de login, atendimento e perfil seguem as referências do protótipo em desktop e mobile. O funcionário escolhe uma resposta rápida estruturada para informar quem foi afetado, vê o rascunho completo, edita título e descrição e precisa confirmar a nova revisão. O limite de 30 vale apenas para mensagens digitadas na sessão aberta.

## Trabalho multiagentes

| Responsável | Entrega |
|---|---|
| C · interface | Login, chat e perfil; estados vazio, carregando, erro e reconexão; teclado, mobile, opções vigentes e contador recebido do servidor. |
| D · avaliações | Cenários observados de edição, confirmação antiga, opções rápidas válidas/obsoletas e limite de mensagens no PostgreSQL. |
| Integrador | Opções vinculadas a rascunho e revisão no kernel, projeção de pergunta/seleção, contador pela sessão do cookie, E2E e documentação. |

`packages/shared` e o prompt do modelo ficaram estáveis. O serviço de chamados não precisou mudar.

## Ajustes encontrados na integração

1. Os chips existiam na interface, mas o servidor não oferecia a pergunta nem aplicava a escolha. Agora o código emite as opções a partir do rascunho incompleto e valida `opcaoId` contra seu id e revisão. O clique não chama o modelo e não consome a cota de mensagens digitadas.
2. A interface não podia decidir se o rascunho estava pronto comparando textos como “A esclarecer”. O servidor devolve `confirmavel`, calculado pela validação do domínio. A pergunta aparece antes do cartão; outros rascunhos incompletos continuam editáveis, com confirmação desabilitada.
3. O contador antes consultava a sessão mais recente do usuário. A rota e o SSE agora passam o id do cookie para a projeção, para mostrar a cota da sessão efetiva.
4. O recorte de 100 eventos podia apagar mensagens antigas ao recarregar uma sessão de 30 turnos. A projeção passou a ler até 500 eventos; a paginação para conversas muito longas permanece pendente.

## Comparação visual

As capturas abaixo são de **prévia com dados de exemplo**, usadas para comparar layout com `docs/prototipo/`. O E2E separado usa sessão e PostgreSQL reais.

| Referência | Captura M3 | Observação |
|---|---|---|
| [Login](../prototipo/01-login.png) | [Desktop](m3-qa/m3-login-desktop.png) | Composição em duas colunas, formulário e prévia da conversa preservados. As métricas ilustrativas foram substituídas por informações verificáveis da demonstração. |
| [Abertura](../prototipo/02-abertura-chamado.png) | [Desktop](m3-qa/m3-chat-desktop.png) · [Mobile](m3-qa/m3-chat-mobile.png) | Pergunta e chips antecedem o cartão; os elementos de transparência M2 acrescentam altura, e o contador pode ficar abaixo da primeira dobra. |
| [Perfil](../prototipo/06-meu-perfil.png) | [Desktop](m3-qa/m3-profile-desktop.png) · [Mobile](m3-qa/m3-profile-mobile.png) | Nome e e-mail vêm da sessão. Redefinição de senha aparece indisponível porque não faz parte da demonstração. |

## Verificação e limites

- Tipos, lint e testes passaram: 9 em `shared`, 122 na web e 10 no serviço de chamados.
- `pnpm eval`: 9/9 observações gravadas equivalentes do modelo e 15/15 do kernel aprovadas; cinco cenários do modelo e dois efeitos de integração seguem pendentes conforme o gate.
- E2E do M3 em build de produção: pergunta antes do cartão, escolha, edição, confirmação antiga sem operação, limite 30, perfil, mobile e recuperação de erro de carregamento. O conjunto principal passou em 7/7; os conjuntos anteriores de limites e envio pendente passaram em 3/3 e 1/1.
- O prompt e seu contexto não mudaram nesta sprint; a avaliação real M2 continua sendo a amostra vigente (10/10 casos sintéticos, uma chamada por caso).

M4 continua responsável por consulta de chamado vencido, previsão e transferência. M5 entrega o console. O indicador de segurança ainda é heurístico, e a meta real global de M6 permanece aberta.
