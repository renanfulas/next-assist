# Deploy na VPS

Este guia cobre a estrutura de deploy em Docker para uma VPS própria (o cenário atual: uma VPS na
Hostgator que já serve o resto do seu site). Ele não inclui dados reais nem foi executado contra
produção — é a estrutura e a documentação, para rodar quando você decidir ir ao ar.

## Decisão sobre acesso público

O login aceita qualquer senha para qualquer e-mail do seed (`bruno@nexo.local`,
`ana@nexo.local`, `carla@nexo.local`, `diego@nexo.local`, `rafael@nexo.local` — o analista). Não há
autenticação real, porque está fora do escopo do desafio. Você decidiu deixar assim por enquanto: o
risco concreto é que qualquer pessoa que descubra a URL pode "entrar" como qualquer uma dessas
contas e conversar com o agent, o que consome a sua `ANTHROPIC_API_KEY`. Há limite de 10 logins por
minuto por IP e de 20 entradas por minuto por usuário (além da cota de 30 mensagens por sessão), mas
isso não impede alguém de entrar — só de inundar.

Enquanto isso não muda, vale:

- Não divulgar a URL amplamente.
- Acompanhar o uso/cobrança da Anthropic de vez em quando.
- Lembrar que uma trava simples (usuário/senha único no reverse proxy, antes mesmo de chegar à
  aplicação) é reversível e pode entrar depois, sem mudar nada da estrutura abaixo.

## O que existe

| Arquivo | Para quê |
|---|---|
| `apps/web/Dockerfile` | Imagem de produção da web (Next.js, `output: "standalone"`) |
| `services/tickets/Dockerfile` | Imagem de produção do serviço de chamados |
| `infra/Dockerfile.tasks` | Imagem avulsa para migração e seed (não fica no ar) |
| `docker-compose.prod.yml` | Orquestra os três, mais o Postgres, para a VPS |
| `.env.production.example` | Modelo das variáveis de produção — copie para `.env.production` |
| `docker-compose.yml` | **Não mudou.** Continua só o Postgres, para desenvolvimento local |

`apps/web/Dockerfile` foi buildado e testado nesta máquina (build completo, container rodando,
`/api/saude` respondendo com os cabeçalhos de segurança). `services/tickets/Dockerfile` segue o
mesmo padrão comprovado, mas o build travou o Docker Desktop local num bug conhecido do
containerd com hardlinks do pnpm — já corrigido no Dockerfile (trocado `RUN chown -R` por
`COPY --chown`), mas ainda não revalidei depois da correção. Rode `docker compose -f
docker-compose.prod.yml build` você mesmo assim que puder, ou me avise para eu validar.

## Rede: o que fica exposto

- **`postgres` e `tickets` não publicam porta nenhuma no host.** Só se enxergam pela rede interna
  do Compose, pelo nome do serviço (`postgres`, `tickets`).
- **`web` publica só em `127.0.0.1:${WEB_PORT}`** (padrão 3000), não em `0.0.0.0`. Quem expõe à
  internet é o reverse proxy que já roda na sua VPS para o resto do site — este compose não toca
  nas portas 80/443.

## Passo a passo

1. **Na VPS:** confirme Docker e o plugin Compose (`docker compose version`). Se não tiver, instale
   pelo [guia oficial](https://docs.docker.com/engine/install/) para a distribuição da sua VPS.
2. **Clone o repositório** num diretório da VPS, por exemplo `/opt/nexo`.
3. **Copie o modelo de ambiente** e preencha com segredos reais:
   ```
   cp .env.production.example .env.production
   openssl rand -hex 32   # repita para cada senha/token abaixo
   ```
   Preencha no `.env.production`: `POSTGRES_PASSWORD`, `WEB_DB_PASSWORD`, `TICKETS_DB_PASSWORD`,
   `TICKETS_SERVICE_TOKEN`, `ANTHROPIC_API_KEY`, e `WEB_BASE_URL` com o domínio público real (ex.:
   `https://nexo.seudominio.com.br`). Nunca commite esse arquivo — o `.gitignore` já bloqueia
   qualquer `.env.*` exceto os dois `.example`.
4. **Suba o banco e rode as migrações primeiro:**
   ```
   docker compose -f docker-compose.prod.yml --env-file .env.production up -d postgres
   docker compose -f docker-compose.prod.yml --env-file .env.production run --rm migrate
   ```
   Isso cria os bancos `nexo_atendimento` e `nexo_chamados` (só na primeira subida do volume) e
   aplica as migrações SQL dos dois serviços.
5. **(Opcional, só para ver funcionando)** popule as contas e artigos de demonstração:
   ```
   docker compose -f docker-compose.prod.yml --env-file .env.production run --rm migrate \
     node scripts/db-seed-web.mjs
   docker compose -f docker-compose.prod.yml --env-file .env.production run --rm migrate \
     node --import tsx services/tickets/src/run-seed.ts
   ```
   São dados fictícios (Bruno, Ana, Carla, Diego, Rafael) para a demonstração, não para uso real.
   Pule este passo se for usar a ferramenta com funcionários de verdade.
6. **Builde e suba os serviços:**
   ```
   docker compose -f docker-compose.prod.yml --env-file .env.production build
   docker compose -f docker-compose.prod.yml --env-file .env.production up -d
   ```
7. **Confirme localmente na VPS**, antes de tocar no proxy:
   ```
   curl http://127.0.0.1:3000/api/saude
   curl http://127.0.0.1:3000/api/pronto
   ```

## Ligar ao seu domínio (o resto do seu site)

Como a VPS já serve outro site, este app entra como um **subdomínio** (ex.:
`nexo.seudominio.com.br`) apontado por DNS para a mesma VPS, com o proxy que já existe aí
encaminhando esse subdomínio para `127.0.0.1:${WEB_PORT}`. Adaptar para um caminho
(`seudominio.com.br/nexo`) exigiria configurar `basePath` no `next.config.ts`, que não é o que está
preparado aqui — avise se preferir esse caminho em vez de subdomínio.

Exemplo de bloco para **nginx** (adapte ao que já roda na sua VPS; se for outro proxy, me avise que
ajusto o exemplo):

```nginx
server {
  listen 443 ssl;
  server_name nexo.seudominio.com.br;

  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  }
}
```

Use `certbot --nginx -d nexo.seudominio.com.br` (ou equivalente) para o certificado. **Isso não é
opcional:** o cookie de sessão é marcado `secure` em produção, então sem HTTPS de verdade na frente
o navegador recusa o cookie e o login nunca persiste.

## Atualizar depois de uma mudança

```
git pull
docker compose -f docker-compose.prod.yml --env-file .env.production build
docker compose -f docker-compose.prod.yml --env-file .env.production run --rm migrate
docker compose -f docker-compose.prod.yml --env-file .env.production up -d
```

## Backup dos dois bancos

```
docker compose -f docker-compose.prod.yml --env-file .env.production exec postgres \
  pg_dump -U nexo_web nexo_atendimento > backup-atendimento-$(date +%F).sql
docker compose -f docker-compose.prod.yml --env-file .env.production exec postgres \
  pg_dump -U nexo_tickets nexo_chamados > backup-chamados-$(date +%F).sql
```

Guarde esses dois arquivos fora da VPS. Restaurar é `psql -U nexo_web nexo_atendimento < arquivo.sql`
(e o equivalente para chamados), contra um banco vazio.

## O que já tem alguma proteção

- **CSRF por `Origin`:** toda rota de escrita recusa pedido com `Origin` de outro host
  (`apps/web/app/api/origem.ts`). Sem o cabeçalho, deixa passar — é assim que ferramentas de linha
  de comando continuam funcionando.
- **Rate limit em memória** (`apps/web/server/infra/limitador.ts`, de processo único, sem Redis):
  10 logins/min por IP, 20 entradas/min por usuário (mensagem ou clique), 30 comandos/min por
  analista no console.

## O que ainda não está aqui

- Orçamento diário de tokens do modelo.
- Rotação de `TICKETS_SERVICE_TOKEN`/senhas sem downtime.
- CI/CD automático para a VPS (hoje o deploy é manual, pelos comandos acima).
