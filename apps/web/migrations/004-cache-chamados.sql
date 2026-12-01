CREATE TABLE cache_chamados (
  dono_id text PRIMARY KEY REFERENCES usuarios(id) ON DELETE CASCADE,
  dados jsonb NOT NULL,
  consultado_em timestamptz NOT NULL
);
