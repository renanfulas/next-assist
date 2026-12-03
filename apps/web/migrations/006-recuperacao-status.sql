ALTER TABLE operacoes ADD COLUMN recuperacao_tentada_em timestamptz;

CREATE INDEX operacoes_status_pendentes_recuperacao
  ON operacoes (recuperacao_tentada_em, conversa_id, sequencia, id)
  WHERE tipo = 'sincronizar_status' AND status = 'pendente';
