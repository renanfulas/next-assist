ALTER TABLE operacoes ADD COLUMN sequencia integer;
CREATE UNIQUE INDEX operacoes_conversa_sequencia ON operacoes(conversa_id, sequencia) WHERE sequencia IS NOT NULL;
