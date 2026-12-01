import { interpretar, type Interpretacao } from "../agent/interpretar";
import type { RespostaTurno } from "../redacao/respostas";
import type { ContextoTurno } from "./etapa-contexto";
import { registrarProgresso } from "./eventos";

export type Falha = Extract<
  RespostaTurno,
  { codigo: "consulta_indisponivel" | "interpretacao_indisponivel" }
>;

export type Interpretado = { interpretacao: Interpretacao | null; falha: Falha | null };

/** Etapa 2: o modelo interpreta a mensagem e propõe. Só mensagens com o agent ativo. */
export async function interpretarTurno(contexto: ContextoTurno): Promise<Interpretado> {
  const { entrada, anterior, consulta } = contexto;
  let falha: Falha | null =
    consulta.origem === "indisponivel" ? { codigo: "consulta_indisponivel" } : null;
  if (entrada.tipo !== "mensagem" || anterior.estado !== "agent") {
    return { interpretacao: null, falha };
  }
  let interpretacao: Interpretacao | null = null;
  try {
    interpretacao = await interpretar(
      { clienteId: entrada.clienteId, texto: entrada.texto },
      anterior,
      contexto.artigos,
      consulta.chamados,
      contexto.equipamentos,
    );
  } catch {
    falha = { codigo: "interpretacao_indisponivel" };
  }
  await registrarProgresso(
    contexto.conversaId,
    anterior.versao,
    contexto.turnoId,
    "interprete",
    interpretacao ? "Interpretou a mensagem" : "Interpretação indisponível",
  );
  return { interpretacao, falha };
}
