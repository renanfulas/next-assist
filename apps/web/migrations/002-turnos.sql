ALTER TABLE turnos ADD COLUMN criado_em timestamptz NOT NULL DEFAULT now();
CREATE INDEX turnos_pendentes_conversa ON turnos(conversa_id, criado_em) WHERE status = 'pendente';
