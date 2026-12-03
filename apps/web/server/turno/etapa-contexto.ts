import {
  EntradaSchema,
  EstadoConversaSchema,
  type Entrada,
  type EstadoConversa,
} from "@nexo/shared";
import { z } from "zod";
import { getWebPool } from "../infra/db";
import { lerCalendarioAtendimento } from "../infra/calendario-atendimento";
import { consultarChamados, type ConsultaChamados } from "../infra/cache-chamados";
import type { CalendarioUtil } from "../domain/calendario";
import { prepararArtigos } from "./contexto-artigos";
import { registrarProgresso } from "./eventos";

const TurnoRowSchema = z.object({ id: z.string(), entrada: EntradaSchema, status: z.string() });
const ConversaRowSchema = z.object({
  estado: EstadoConversaSchema,
  chamado_foco: z.string().nullable().default(null),
  transferencia: z.unknown().nullable().default(null),
});
const ArtigoRowSchema = z.object({
  id: z.string(),
  titulo: z.string(),
  corpo: z.string(),
  aplica_a: z.unknown(),
});
const EquipamentoRowSchema = z.object({
  id: z.string(),
  tipo: z.string(),
  modelo: z.string(),
  sistema: z.string(),
});
const OperacaoDoRascunhoSchema = z.object({
  status: z.enum(["pendente", "aplicada", "recusada"]),
  revisao: z.number().int(),
});

type Artigos = ReturnType<typeof prepararArtigos>;

/** Tudo o que o código leu antes de chamar o modelo e o kernel. */
export type ContextoTurno = {
  conversaId: string;
  turnoId: string;
  inicio: number;
  agora: Date;
  entrada: Entrada;
  anterior: EstadoConversa;
  focoAnterior: string | null;
  transferenciaAnterior: unknown;
  calendario: CalendarioUtil;
  artigos: Artigos["artigos"];
  descartesDoCodigo: Artigos["descartes"];
  equipamentos: Array<z.infer<typeof EquipamentoRowSchema>>;
  operacaoDoRascunho: z.infer<typeof OperacaoDoRascunhoSchema> | null;
  consulta: ConsultaChamados;
  /** A consulta ignorou o cache e leu o legado neste turno. */
  leituraAtual: boolean;
  statusPendente: boolean;
  ms: { artigos: number; equipamentos: number; chamados: number };
};

function medir(inicio: number): number {
  return Math.round(performance.now() - inicio);
}

/**
 * Seleção e confirmação leem o legado agora, mesmo com cache dentro do TTL. Confirmação por texto
 * só é conhecida depois da interpretação: `revalidarChamados` cobre esse caso.
 */
function exigeLeituraAtual(entrada: Entrada): boolean {
  return entrada.tipo === "selecionar_chamado" || entrada.tipo === "confirmar_rascunho";
}

/** Etapa 1: o código monta o contexto. Devolve null se o turno já foi processado. */
export async function montarContexto(
  conversaId: string,
  turnoId: string,
): Promise<ContextoTurno | null> {
  const pool = getWebPool();
  const inicio = performance.now();
  const calendario = lerCalendarioAtendimento();
  const [turnoResult, conversaResult, artigosMedidos] = await Promise.all([
    pool.query("SELECT id,entrada,status FROM turnos WHERE id=$1 AND conversa_id=$2", [
      turnoId,
      conversaId,
    ]),
    pool.query("SELECT estado,chamado_foco,transferencia FROM conversas WHERE id=$1", [conversaId]),
    pool
      .query("SELECT id,titulo,corpo,aplica_a FROM artigos ORDER BY id LIMIT 8")
      .then((result) => ({ result, ms: medir(inicio) })),
  ]);
  const turno = TurnoRowSchema.parse(turnoResult.rows[0]);
  if (turno.status !== "pendente") return null;
  const conversa = ConversaRowSchema.parse(conversaResult.rows[0]);
  const anterior = conversa.estado;

  const inicioEquipamentos = performance.now();
  const equipamentosResult = await pool.query(
    "SELECT id,tipo,modelo,sistema FROM equipamentos WHERE usuario_id=$1 ORDER BY id LIMIT 8",
    [anterior.funcionarioId],
  );
  const msEquipamentos = medir(inicioEquipamentos);
  const equipamentos = equipamentosResult.rows.map((row: unknown) =>
    EquipamentoRowSchema.parse(row),
  );

  const operacaoResult = anterior.rascunho
    ? await pool.query(
        "SELECT status,revisao FROM operacoes WHERE conversa_id=$1 AND rascunho_id=$2 ORDER BY revisao DESC LIMIT 1",
        [conversaId, anterior.rascunho.id],
      )
    : null;
  const operacaoDoRascunho = operacaoResult?.rows[0]
    ? OperacaoDoRascunhoSchema.parse(operacaoResult.rows[0])
    : null;

  const artigosOriginais = artigosMedidos.result.rows
    .map((row: unknown) => ArtigoRowSchema.parse(row))
    .map((row) => ({ id: row.id, titulo: row.titulo, corpo: row.corpo, aplicaA: row.aplica_a }));
  const { artigos, descartes: descartesDoCodigo } = prepararArtigos(
    artigosOriginais,
    equipamentos,
    turno.entrada.tipo === "mensagem" ? turno.entrada.texto : "",
  );
  await registrarProgresso(
    conversaId,
    anterior.versao,
    turnoId,
    "contexto",
    `Consultou ${artigos.length} artigos e ${equipamentos.length} equipamentos`,
  );

  const agora = new Date();
  const inicioChamados = performance.now();
  const leituraAtual = exigeLeituraAtual(turno.entrada);
  const consulta = await consultarChamados(anterior.funcionarioId, agora, leituraAtual);
  const msChamados = medir(inicioChamados);
  await registrarProgresso(
    conversaId,
    anterior.versao,
    turnoId,
    "chamados",
    consulta.origem === "indisponivel"
      ? "Consulta de chamados indisponível"
      : `${consulta.chamados.length} chamados seus (${consulta.origem === "cache" ? "dados anteriores" : "consulta atual"})`,
  );

  const statusPendentes = await pool.query(
    "SELECT 1 FROM operacoes WHERE conversa_id=$1 AND tipo='sincronizar_status' AND status='pendente' LIMIT 1",
    [conversaId],
  );

  return {
    conversaId,
    turnoId,
    inicio,
    agora,
    entrada: turno.entrada,
    anterior,
    focoAnterior: conversa.chamado_foco,
    transferenciaAnterior: conversa.transferencia,
    calendario,
    artigos,
    descartesDoCodigo,
    equipamentos,
    operacaoDoRascunho,
    consulta,
    leituraAtual,
    statusPendente: (statusPendentes.rowCount ?? 0) > 0,
    ms: { artigos: artigosMedidos.ms, equipamentos: msEquipamentos, chamados: msChamados },
  };
}

/** Relê os chamados no legado, ignorando o cache, antes de o kernel decidir uma escrita. */
export async function revalidarChamados(contexto: ContextoTurno): Promise<ContextoTurno> {
  if (contexto.leituraAtual) return contexto;
  const inicio = performance.now();
  const consulta = await consultarChamados(contexto.anterior.funcionarioId, contexto.agora, true);
  return {
    ...contexto,
    consulta,
    leituraAtual: true,
    ms: { ...contexto.ms, chamados: contexto.ms.chamados + medir(inicio) },
  };
}
