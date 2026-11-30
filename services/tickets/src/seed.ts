import type { Pool } from "pg";

// O seed é reancorado a cada execução. Bruno começa sem incidente de VPN aberto.
export async function seedChamados(pool: Pool): Promise<void> {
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
       prazo_resposta_em = EXCLUDED.prazo_resposta_em`,
  );
}
