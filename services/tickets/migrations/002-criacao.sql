CREATE SEQUENCE chamados_numero_seq START WITH 20311;

ALTER TABLE chamados
  ADD COLUMN prazo_resposta_em timestamptz;
