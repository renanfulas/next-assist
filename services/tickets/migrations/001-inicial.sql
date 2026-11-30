CREATE TABLE chamados (
  numero text PRIMARY KEY,
  tipo text NOT NULL CHECK (tipo IN ('INC', 'REQ')),
  dono_id text NOT NULL,
  titulo text NOT NULL,
  descricao text NOT NULL,
  categoria text NOT NULL,
  subcategoria text,
  prioridade text NOT NULL,
  afetados text NOT NULL,
  status text NOT NULL,
  aberto_em timestamptz NOT NULL,
  atualizado_em timestamptz NOT NULL,
  resolvido_em timestamptz
);
CREATE INDEX chamados_dono_status ON chamados(dono_id, status);

CREATE TABLE atualizacoes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  numero text NOT NULL REFERENCES chamados(numero),
  autor text NOT NULL,
  texto text NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE idempotencia (
  chave uuid PRIMARY KEY,
  dono_id text NOT NULL,
  tipo text NOT NULL,
  hash_requisicao text NOT NULL,
  resposta jsonb NOT NULL
);

CREATE TABLE sincronizacoes_status (
  conversa_id text NOT NULL,
  numero text NOT NULL REFERENCES chamados(numero),
  ultima_sequencia integer NOT NULL,
  PRIMARY KEY (conversa_id, numero)
);
