CREATE TABLE usuarios (
  id text PRIMARY KEY,
  nome text NOT NULL,
  email text NOT NULL UNIQUE,
  area text NOT NULL,
  papel text NOT NULL CHECK (papel IN ('funcionario', 'analista')),
  nivel text CHECK (nivel IN ('N1', 'N2')),
  senha_alterada_em timestamptz
);

CREATE TABLE equipamentos (
  id text PRIMARY KEY,
  usuario_id text NOT NULL REFERENCES usuarios(id),
  tipo text NOT NULL,
  modelo text NOT NULL,
  sistema text NOT NULL
);

CREATE TABLE sessoes (
  id text PRIMARY KEY,
  usuario_id text NOT NULL REFERENCES usuarios(id),
  criada_em timestamptz NOT NULL,
  expira_em timestamptz NOT NULL,
  manter boolean NOT NULL DEFAULT false,
  mensagens integer NOT NULL DEFAULT 0
);

CREATE TABLE conversas (
  id text PRIMARY KEY,
  funcionario_id text NOT NULL UNIQUE REFERENCES usuarios(id),
  versao integer NOT NULL DEFAULT 0,
  estado jsonb NOT NULL,
  atualizada_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE eventos (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  conversa_id text NOT NULL REFERENCES conversas(id),
  versao integer NOT NULL,
  tipo text NOT NULL,
  dados jsonb NOT NULL,
  ator jsonb NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX eventos_conversa_cursor ON eventos(conversa_id, id);

CREATE TABLE turnos (
  id text PRIMARY KEY,
  conversa_id text NOT NULL REFERENCES conversas(id),
  cliente_id uuid NOT NULL,
  entrada jsonb NOT NULL,
  status text NOT NULL,
  UNIQUE (conversa_id, cliente_id)
);

CREATE TABLE operacoes (
  id uuid PRIMARY KEY,
  conversa_id text NOT NULL REFERENCES conversas(id),
  turno_id text REFERENCES turnos(id),
  tipo text NOT NULL,
  dono_id text NOT NULL,
  payload jsonb NOT NULL,
  status text NOT NULL,
  recibo jsonb,
  rascunho_id text,
  revisao integer,
  UNIQUE (conversa_id, rascunho_id, revisao)
);

CREATE TABLE artigos (
  id text PRIMARY KEY,
  titulo text NOT NULL,
  corpo text NOT NULL,
  aplica_a jsonb NOT NULL
);
