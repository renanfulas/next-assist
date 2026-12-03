import { randomUUID } from "node:crypto";
import { ComandoConsoleSchema, EstadoConversaSchema, type ComandoConsole } from "@nexo/shared";
import { z } from "zod";
import { transicionarAtendimento } from "../domain/atendimento-humano";
import { getWebPool } from "../infra/db";
import type { UsuarioSessao } from "../infra/sessoes";
import { recuperarSincronizacoesPendentes } from "../turno/processar";
import { notificarConversa } from "../turno/sinais";
import { detalheConversaConsole } from "./projecao";

const ConversaRowSchema = z.object({
  estado: EstadoConversaSchema,
  chamado_foco: z.string().nullable(),
});
type Resultado =
  | {
      resultado: "aplicada";
      conversa: NonNullable<Awaited<ReturnType<typeof detalheConversaConsole>>>["conversa"];
    }
  | {
      resultado: "conflito";
      conversa: NonNullable<Awaited<ReturnType<typeof detalheConversaConsole>>>["conversa"];
    }
  | { resultado: "negada"; motivo: string }
  | { resultado: "nao_encontrada" };

function textoEvento(comando: ComandoConsole, nome: string): string {
  if (comando.tipo === "assumir") return `${nome} assumiu o atendimento.`;
  if (comando.tipo === "devolver")
    return `Atendimento devolvido ao assistente. Nota do analista: ${comando.nota.trim()}`;
  if (comando.tipo === "encerrar") return `${nome} encerrou o atendimento.`;
  return comando.texto.trim();
}

/** Versão e atribuição são verificadas na mesma transação que grava o evento. */
export async function aplicarComandoConsole(
  conversaId: string,
  comando: ComandoConsole,
  analista: UsuarioSessao,
): Promise<Resultado> {
  const validado = ComandoConsoleSchema.parse(comando);
  const client = await getWebPool().connect();
  let resultado: "aplicada" | "conflito" | "negada" | "nao_encontrada" = "nao_encontrada";
  let motivo = "Ação não autorizada.";
  let operacaoId: string | null = null;
  try {
    await client.query("BEGIN");
    const result = await client.query(
      "SELECT estado,chamado_foco FROM conversas WHERE id=$1 FOR UPDATE",
      [conversaId],
    );
    const row = ConversaRowSchema.safeParse(result.rows[0]);
    if (!row.success) {
      await client.query("ROLLBACK");
    } else {
      const transicao = transicionarAtendimento(row.data.estado, validado, analista.id);
      resultado = transicao.resultado;
      if (transicao.resultado !== "aplicada") {
        if (transicao.resultado === "negada") motivo = transicao.motivo;
        await client.query("ROLLBACK");
      } else {
        const estado = transicao.estado;
        await client.query(
          "UPDATE conversas SET estado=$2,versao=$3,transferencia=CASE WHEN $4 THEN NULL ELSE transferencia END,atualizada_em=now() WHERE id=$1",
          [
            conversaId,
            estado,
            estado.versao,
            estado.estado === "agent" || estado.estado === "encerrada",
          ],
        );
        const texto = textoEvento(validado, analista.nome);
        await client.query(
          "INSERT INTO eventos(conversa_id,versao,tipo,dados,ator) VALUES($1,$2,$3,$4,$5)",
          [
            conversaId,
            estado.versao,
            transicao.evento,
            {
              texto,
              analistaId: analista.id,
              ...(validado.tipo === "devolver" ? { nota: validado.nota.trim() } : {}),
            },
            { papel: "analista", id: analista.id },
          ],
        );
        if (transicao.statusChamado && row.data.chamado_foco) {
          operacaoId = randomUUID();
          const payload = {
            conversaId,
            numeroChamado: row.data.chamado_foco,
            sequencia: estado.versao,
            statusDesejado: transicao.statusChamado,
          };
          await client.query(
            "INSERT INTO operacoes(id,conversa_id,tipo,dono_id,payload,status,sequencia) VALUES($1,$2,'sincronizar_status',$3,$4,'pendente',$5)",
            [operacaoId, conversaId, estado.funcionarioId, payload, estado.versao],
          );
          await client.query(
            "INSERT INTO eventos(conversa_id,versao,tipo,dados,ator) VALUES($1,$2,'OperacaoPendente',$3,$4)",
            [
              conversaId,
              estado.versao,
              { operacaoId, tipo: "sincronizar_status", payload },
              { papel: "sistema" },
            ],
          );
        }
        await client.query("COMMIT");
      }
    }
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  if (resultado === "nao_encontrada") return { resultado };
  if (resultado === "negada") return { resultado, motivo };
  if (resultado === "aplicada") {
    notificarConversa(conversaId);
    if (operacaoId) void recuperarSincronizacoesPendentes(conversaId).catch(() => undefined);
  }
  const detalhe = await detalheConversaConsole(conversaId);
  if (!detalhe) return { resultado: "nao_encontrada" };
  return { resultado, conversa: detalhe.conversa };
}
