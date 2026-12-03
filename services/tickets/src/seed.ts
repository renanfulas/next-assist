import type { Pool } from "pg";

async function seedResolvidoCarla(
  pool: Pool,
  preferred: string,
  fallback: string,
  titulo: string,
  descricao: string,
  diasResolvido: number,
): Promise<void> {
  const existing = await pool.query<{ numero: string; dono_id: string; titulo: string }>(
    "SELECT numero,dono_id,titulo FROM chamados WHERE numero IN ($1,$2)",
    [preferred, fallback],
  );
  const seeded = existing.rows.find((row) => row.dono_id === "carla" && row.titulo === titulo);
  const numero =
    seeded?.numero ??
    [preferred, fallback].find(
      (candidate) => !existing.rows.some((row) => row.numero === candidate),
    );
  if (!numero)
    throw new Error(
      `Números reservados para o seed de Carla (${preferred}, ${fallback}) estão ocupados.`,
    );
  const result = await pool.query(
    `INSERT INTO chamados
      (numero,tipo,dono_id,titulo,descricao,categoria,prioridade,afetados,status,aberto_em,atualizado_em,resolvido_em,prazo_resposta_em)
     VALUES
      ($1,'INC','carla',$2,$3,'Software','media','pessoa','resolvido',
       now() - (($4::int + 5) * interval '1 day'),
       now() - ($4::int * interval '1 day'),
       now() - ($4::int * interval '1 day'),NULL)
     ON CONFLICT(numero) DO UPDATE SET
       atualizado_em=EXCLUDED.atualizado_em,
       resolvido_em=EXCLUDED.resolvido_em
     WHERE chamados.dono_id='carla' AND chamados.titulo=EXCLUDED.titulo AND chamados.status='resolvido'`,
    [numero, titulo, descricao, diasResolvido],
  );
  if (result.rowCount !== 1 && !seeded)
    throw new Error(`Seed de Carla não pôde reservar ${numero}.`);
}

// O seed é reancorado a cada execução. Bruno começa sem incidente de VPN aberto.
// O prazo original de Ana fica no passado mesmo após nova atualização do chamado.
export async function seedChamados(pool: Pool): Promise<void> {
  const existing = await pool.query<{ numero: string; dono_id: string }>(
    "SELECT numero, dono_id FROM chamados WHERE numero IN ('INC-20311', 'INC-30311')",
  );
  const preferred = existing.rows.find((ticket) => ticket.numero === "INC-20311");
  const fallback = existing.rows.find((ticket) => ticket.numero === "INC-30311");
  // Um banco usado antes do seed pode ter dado INC-20311 a Bruno. Nunca mudar o dono desse chamado.
  const numeroAna =
    fallback?.dono_id === "ana"
      ? "INC-30311"
      : !preferred || preferred.dono_id === "ana"
        ? "INC-20311"
        : !fallback
          ? "INC-30311"
          : null;
  if (!numeroAna)
    throw new Error("Números reservados para o seed de Ana pertencem a outros donos.");
  await pool.query(
    `INSERT INTO chamados
      (numero, tipo, dono_id, titulo, descricao, categoria, prioridade, afetados, status, aberto_em, atualizado_em, resolvido_em, prazo_resposta_em)
     VALUES
      ('INC-20290', 'INC', 'bruno', 'Acesso ao portal interno', 'Acesso ao portal interno já normalizado.', 'Acesso', 'baixa', 'pessoa', 'resolvido', now() - interval '10 days', now() - interval '9 days', now() - interval '9 days', now() - interval '5 days')
     ON CONFLICT (numero) DO UPDATE SET
       titulo = EXCLUDED.titulo,
       descricao = EXCLUDED.descricao,
       categoria = EXCLUDED.categoria,
       prioridade = EXCLUDED.prioridade,
       afetados = EXCLUDED.afetados,
       status = EXCLUDED.status,
       aberto_em = EXCLUDED.aberto_em,
       atualizado_em = EXCLUDED.atualizado_em,
       resolvido_em = EXCLUDED.resolvido_em,
       prazo_resposta_em = EXCLUDED.prazo_resposta_em
     WHERE chamados.dono_id = EXCLUDED.dono_id`,
  );
  const anaSeed = await pool.query(
    `INSERT INTO chamados
      (numero, tipo, dono_id, titulo, descricao, categoria, prioridade, afetados, status, aberto_em, atualizado_em, resolvido_em, prazo_resposta_em)
     VALUES
      ($1, 'INC', 'ana', 'Notebook lento após atualização do Windows',
       'Lentidão geral desde a atualização. Reiniciar e rodar o diagnóstico da central não resolveu.',
       'Hardware', 'media', 'pessoa', 'aberto', now() - interval '14 days', now() - interval '7 days', NULL, now() - interval '1 day'),
      ('INC-20298', 'INC', 'ana', 'Acesso à pasta Financeiro no SharePoint',
       'Acesso à pasta Financeiro não funciona para a conta de Ana.',
       'Acesso', 'baixa', 'pessoa', 'em_andamento', now() - interval '12 days', now() - interval '2 days', NULL, now() + interval '2 days'),
      ('REQ-10442', 'REQ', 'ana', 'Segundo monitor para home office',
       'Solicitação de segundo monitor para o posto de trabalho remoto.',
       'Hardware', 'baixa', 'pessoa', 'aberto', now() - interval '9 days', now() - interval '1 day', NULL, NULL)
     ON CONFLICT (numero) DO UPDATE SET
       titulo = EXCLUDED.titulo,
       descricao = EXCLUDED.descricao,
       categoria = EXCLUDED.categoria,
       prioridade = EXCLUDED.prioridade,
       afetados = EXCLUDED.afetados,
       status = EXCLUDED.status,
       aberto_em = EXCLUDED.aberto_em,
       atualizado_em = EXCLUDED.atualizado_em,
       resolvido_em = EXCLUDED.resolvido_em,
       prazo_resposta_em = EXCLUDED.prazo_resposta_em
     WHERE chamados.dono_id = EXCLUDED.dono_id`,
    [numeroAna],
  );
  if (anaSeed.rowCount !== 3)
    throw new Error("Seed de Ana encontrou número pertencente a outro dono.");
  await seedResolvidoCarla(
    pool,
    "INC-40301",
    "INC-50301",
    "Erro no SAP voltou após atualização",
    "Erro no SAP ao acessar relatório financeiro.",
    4,
  );
  await seedResolvidoCarla(
    pool,
    "INC-40302",
    "INC-50302",
    "Erro antigo no SAP",
    "Erro no SAP resolvido há mais de sete dias.",
    9,
  );
  await pool.query(
    "SELECT setval('chamados_numero_seq', GREATEST((SELECT last_value FROM chamados_numero_seq), 20311), true)",
  );
}
