import { createHash } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import type {
  AtualizarChamadoRequest,
  Chamado,
  CriarChamadoRequest,
  ReabrirChamadoRequest,
  Recibo,
  SincronizarStatusRequest,
} from "@nexo/shared";
import { EscritaChamadoRespostaSchema } from "@nexo/shared";

type EscritaChamadoResposta = { recibo: Recibo; chamado: Chamado };

type ChamadoRow = {
  numero: string;
  tipo: "INC" | "REQ";
  dono_id: string;
  titulo: string;
  descricao: string;
  categoria: Chamado["categoria"];
  prioridade: Chamado["prioridade"];
  afetados: Chamado["afetados"];
  status: Chamado["status"];
  aberto_em: Date;
  atualizado_em: Date;
  resolvido_em: Date | null;
  prazo_resposta_em: Date | null;
};

type IdempotenciaRow = {
  dono_id: string;
  tipo: string;
  hash_requisicao: string;
  resposta: unknown;
};

export class ChaveEmConflito extends Error {
  constructor() {
    super("A chave de idempotência já representa outra operação.");
  }
}

export class ChamadoNaoEncontrado extends Error {
  constructor() {
    super("Chamado não encontrado.");
  }
}

export class ReaberturaRecusada extends Error {
  constructor(
    public readonly codigo:
      | "CHAMADO_NAO_RESOLVIDO"
      | "PRAZO_REABERTURA_ENCERRADO"
      | "DATA_RESOLUCAO_INVALIDA",
    mensagem: string,
  ) {
    super(mensagem);
  }
}

function toChamado(row: ChamadoRow): Chamado {
  return {
    numero: row.numero,
    tipo: row.tipo,
    donoId: row.dono_id,
    titulo: row.titulo,
    descricao: row.descricao,
    categoria: row.categoria,
    prioridade: row.prioridade,
    afetados: row.afetados,
    status: row.status,
    abertoEm: row.aberto_em.toISOString(),
    atualizadoEm: row.atualizado_em.toISOString(),
    resolvidoEm: row.resolvido_em?.toISOString() ?? null,
    prazoRespostaEm: row.prazo_resposta_em?.toISOString() ?? null,
  };
}

const ticketColumns =
  "numero, tipo, dono_id, titulo, descricao, categoria, prioridade, afetados, status, aberto_em, atualizado_em, resolvido_em, prazo_resposta_em";

export async function verificarBanco(pool: Pool): Promise<void> {
  await pool.query("SELECT prazo_resposta_em FROM chamados LIMIT 0");
  await pool.query("SELECT ultima_sequencia FROM sincronizacoes_status LIMIT 0");
  await pool.query("SELECT last_value FROM chamados_numero_seq");
}

export async function listarChamados(pool: Pool, donoId: string): Promise<Chamado[]> {
  const result = await pool.query<ChamadoRow>(
    `SELECT ${ticketColumns} FROM chamados WHERE dono_id = $1 ORDER BY atualizado_em DESC, numero DESC`,
    [donoId],
  );
  return result.rows.map(toChamado);
}

export async function obterChamado(
  pool: Pool,
  numero: string,
  donoId: string,
): Promise<Chamado | null> {
  const result = await pool.query<ChamadoRow>(
    `SELECT ${ticketColumns} FROM chamados WHERE numero = $1 AND dono_id = $2`,
    [numero, donoId],
  );
  const row = result.rows[0];
  return row ? toChamado(row) : null;
}

async function inserirChamado(client: PoolClient, request: CriarChamadoRequest): Promise<Chamado> {
  const result = await client.query<ChamadoRow>(
    `INSERT INTO chamados (numero, tipo, dono_id, titulo, descricao, categoria, prioridade, afetados, status, aberto_em, atualizado_em, prazo_resposta_em)
     VALUES ($1 || '-' || lpad(nextval('chamados_numero_seq')::text, 5, '0'), $1, $2, $3, $4, $5, $6, $7, 'aberto', now(), now(), NULL)
     RETURNING ${ticketColumns}`,
    [
      request.tipo,
      request.donoId,
      request.titulo,
      request.descricao,
      request.categoria,
      request.prioridade,
      request.afetados,
    ],
  );
  const row = result.rows[0];
  if (!row) throw new Error("PostgreSQL não retornou o chamado criado.");
  return toChamado(row);
}

export async function criarChamadoIdempotente(
  pool: Pool,
  chave: string,
  request: CriarChamadoRequest,
): Promise<{ resposta: EscritaChamadoResposta; nova: boolean }> {
  const hash = createHash("sha256").update(JSON.stringify(request)).digest("hex");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Serializa somente concorrentes da mesma chave, inclusive em conexões distintas.
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [chave]);
    const previous = await client.query<IdempotenciaRow>(
      "SELECT dono_id, tipo, hash_requisicao, resposta FROM idempotencia WHERE chave = $1 FOR UPDATE",
      [chave],
    );
    const existing = previous.rows[0];
    if (existing) {
      if (
        existing.dono_id !== request.donoId ||
        existing.tipo !== "criar_chamado" ||
        existing.hash_requisicao !== hash
      ) {
        throw new ChaveEmConflito();
      }
      const resposta = EscritaChamadoRespostaSchema.parse(existing.resposta);
      await client.query("COMMIT");
      return { resposta, nova: false };
    }

    const chamado = await inserirChamado(client, request);
    const resposta: EscritaChamadoResposta = {
      recibo: { operacaoId: chave, resultado: "aplicada", numeroChamado: chamado.numero },
      chamado,
    };
    EscritaChamadoRespostaSchema.parse(resposta);
    await client.query(
      "INSERT INTO idempotencia(chave, dono_id, tipo, hash_requisicao, resposta) VALUES ($1, $2, $3, $4, $5::jsonb)",
      [chave, request.donoId, "criar_chamado", hash, JSON.stringify(resposta)],
    );
    await client.query("COMMIT");
    return { resposta, nova: true };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function atualizarChamadoIdempotente(
  pool: Pool,
  chave: string,
  numero: string,
  donoId: string,
  request: AtualizarChamadoRequest,
): Promise<EscritaChamadoResposta> {
  const hash = createHash("sha256")
    .update(JSON.stringify({ numero, texto: request.texto }))
    .digest("hex");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [chave]);
    const owned = await client.query("SELECT 1 FROM chamados WHERE numero = $1 AND dono_id = $2", [
      numero,
      donoId,
    ]);
    if (owned.rowCount === 0) throw new ChamadoNaoEncontrado();
    const previous = await client.query<IdempotenciaRow>(
      "SELECT dono_id, tipo, hash_requisicao, resposta FROM idempotencia WHERE chave = $1 FOR UPDATE",
      [chave],
    );
    const existing = previous.rows[0];
    if (existing) {
      if (
        existing.dono_id !== donoId ||
        existing.tipo !== "atualizar_chamado" ||
        existing.hash_requisicao !== hash
      ) {
        throw new ChaveEmConflito();
      }
      const resposta = EscritaChamadoRespostaSchema.parse(existing.resposta);
      await client.query("COMMIT");
      return resposta;
    }

    const updated = await client.query<ChamadoRow>(
      `UPDATE chamados SET atualizado_em = now()
       WHERE numero = $1 AND dono_id = $2
       RETURNING ${ticketColumns}`,
      [numero, donoId],
    );
    const row = updated.rows[0];
    if (!row) throw new ChamadoNaoEncontrado();
    await client.query("INSERT INTO atualizacoes(numero, autor, texto) VALUES ($1, $2, $3)", [
      numero,
      donoId,
      request.texto,
    ]);
    const chamado = toChamado(row);
    const resposta: EscritaChamadoResposta = {
      recibo: { operacaoId: chave, resultado: "aplicada", numeroChamado: numero },
      chamado,
    };
    EscritaChamadoRespostaSchema.parse(resposta);
    await client.query(
      "INSERT INTO idempotencia(chave, dono_id, tipo, hash_requisicao, resposta) VALUES ($1, $2, $3, $4, $5::jsonb)",
      [chave, donoId, "atualizar_chamado", hash, JSON.stringify(resposta)],
    );
    await client.query("COMMIT");
    return resposta;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

/** Reabre somente um chamado resolvido do dono dentro da janela de sete dias. */
export async function reabrirChamadoIdempotente(
  pool: Pool,
  chave: string,
  numero: string,
  donoId: string,
  request: ReabrirChamadoRequest,
): Promise<EscritaChamadoResposta> {
  const hash = createHash("sha256")
    .update(JSON.stringify({ numero, motivo: request.motivo }))
    .digest("hex");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [chave]);
    const owned = await client.query<ChamadoRow>(
      `SELECT ${ticketColumns} FROM chamados WHERE numero=$1 AND dono_id=$2 FOR UPDATE`,
      [numero, donoId],
    );
    const row = owned.rows[0];
    if (!row) throw new ChamadoNaoEncontrado();
    const previous = await client.query<IdempotenciaRow>(
      "SELECT dono_id,tipo,hash_requisicao,resposta FROM idempotencia WHERE chave=$1 FOR UPDATE",
      [chave],
    );
    const existing = previous.rows[0];
    if (existing) {
      if (
        existing.dono_id !== donoId ||
        existing.tipo !== "reabrir_chamado" ||
        existing.hash_requisicao !== hash
      )
        throw new ChaveEmConflito();
      const resposta = EscritaChamadoRespostaSchema.parse(existing.resposta);
      await client.query("COMMIT");
      return resposta;
    }
    if (row.status !== "resolvido" || !row.resolvido_em) {
      throw new ReaberturaRecusada(
        "CHAMADO_NAO_RESOLVIDO",
        "Somente chamados resolvidos podem ser reabertos.",
      );
    }
    // Mede o prazo depois da espera pelo bloqueio; now() manteria o início da transação.
    const janela = await client.query<{ dentro_da_janela: boolean; data_futura: boolean }>(
      `WITH instante AS (SELECT clock_timestamp() AS agora)
       SELECT $1::timestamptz >= agora - interval '7 days' AS dentro_da_janela,
              $1::timestamptz > agora AS data_futura FROM instante`,
      [row.resolvido_em],
    );
    if (janela.rows[0]?.data_futura) {
      throw new ReaberturaRecusada(
        "DATA_RESOLUCAO_INVALIDA",
        "A data de resolução do chamado é inválida.",
      );
    }
    if (!janela.rows[0]?.dentro_da_janela) {
      throw new ReaberturaRecusada(
        "PRAZO_REABERTURA_ENCERRADO",
        "O prazo de sete dias para reabrir este chamado terminou.",
      );
    }
    const updated = await client.query<ChamadoRow>(
      `UPDATE chamados SET status='aberto',resolvido_em=NULL,atualizado_em=now()
       WHERE numero=$1 AND dono_id=$2 RETURNING ${ticketColumns}`,
      [numero, donoId],
    );
    const reopened = updated.rows[0];
    if (!reopened) throw new ChamadoNaoEncontrado();
    await client.query("INSERT INTO atualizacoes(numero,autor,texto) VALUES($1,$2,$3)", [
      numero,
      donoId,
      request.motivo,
    ]);
    const resposta = EscritaChamadoRespostaSchema.parse({
      recibo: { operacaoId: chave, resultado: "aplicada", numeroChamado: numero },
      chamado: toChamado(reopened),
    });
    await client.query(
      "INSERT INTO idempotencia(chave,dono_id,tipo,hash_requisicao,resposta) VALUES($1,$2,'reabrir_chamado',$3,$4::jsonb)",
      [chave, donoId, hash, JSON.stringify(resposta)],
    );
    await client.query("COMMIT");
    return resposta;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

/** Ordena o status pelo vínculo conversa/chamado; cada chave conserva seu recibo original. */
export async function sincronizarStatusIdempotente(
  pool: Pool,
  chave: string,
  donoId: string,
  request: SincronizarStatusRequest,
): Promise<EscritaChamadoResposta> {
  const hash = createHash("sha256").update(JSON.stringify(request)).digest("hex");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [chave]);
    // A linha do chamado serializa sequências concorrentes inclusive antes da primeira linha do vínculo.
    const owned = await client.query<ChamadoRow>(
      `SELECT ${ticketColumns} FROM chamados WHERE numero=$1 AND dono_id=$2 FOR UPDATE`,
      [request.numeroChamado, donoId],
    );
    if (!owned.rows[0]) throw new ChamadoNaoEncontrado();
    const previous = await client.query<IdempotenciaRow>(
      "SELECT dono_id,tipo,hash_requisicao,resposta FROM idempotencia WHERE chave=$1 FOR UPDATE",
      [chave],
    );
    const existing = previous.rows[0];
    if (existing) {
      if (
        existing.dono_id !== donoId ||
        existing.tipo !== "sincronizar_status" ||
        existing.hash_requisicao !== hash
      )
        throw new ChaveEmConflito();
      const resposta = EscritaChamadoRespostaSchema.parse(existing.resposta);
      await client.query("COMMIT");
      return resposta;
    }
    const link = await client.query<{ ultima_sequencia: number }>(
      "SELECT ultima_sequencia FROM sincronizacoes_status WHERE conversa_id=$1 AND numero=$2 FOR UPDATE",
      [request.conversaId, request.numeroChamado],
    );
    const aplicar = request.sequencia > (link.rows[0]?.ultima_sequencia ?? 0);
    let chamado: Chamado;
    if (aplicar) {
      await client.query(
        `INSERT INTO sincronizacoes_status(conversa_id,numero,ultima_sequencia) VALUES($1,$2,$3)
         ON CONFLICT(conversa_id,numero) DO UPDATE SET ultima_sequencia=EXCLUDED.ultima_sequencia`,
        [request.conversaId, request.numeroChamado, request.sequencia],
      );
      const updated = await client.query<ChamadoRow>(
        `UPDATE chamados SET status=$3,atualizado_em=now(),resolvido_em=CASE WHEN $3='resolvido' THEN now() ELSE NULL END
         WHERE numero=$1 AND dono_id=$2 RETURNING ${ticketColumns}`,
        [request.numeroChamado, donoId, request.statusDesejado],
      );
      const row = updated.rows[0];
      if (!row) throw new ChamadoNaoEncontrado();
      chamado = toChamado(row);
    } else {
      chamado = toChamado(owned.rows[0]);
    }
    const resposta = EscritaChamadoRespostaSchema.parse({
      recibo: {
        operacaoId: chave,
        resultado: aplicar ? "aplicada" : "superada",
        numeroChamado: request.numeroChamado,
      },
      chamado,
    });
    await client.query(
      "INSERT INTO idempotencia(chave,dono_id,tipo,hash_requisicao,resposta) VALUES($1,$2,'sincronizar_status',$3,$4::jsonb)",
      [chave, donoId, hash, JSON.stringify(resposta)],
    );
    await client.query("COMMIT");
    return resposta;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
