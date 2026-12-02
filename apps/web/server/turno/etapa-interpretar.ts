import { interpretar, type Interpretacao } from "../agent/interpretar";
import type { RespostaTurno } from "../redacao/respostas";
import type { ContextoTurno } from "./etapa-contexto";
import { registrarProgresso } from "./eventos";
import { registrarFalhaOperacional } from "../infra/log-operacional";

export type Falha = Extract<
  RespostaTurno,
  { codigo: "consulta_indisponivel" | "interpretacao_indisponivel" }
>;

/** `falha` aqui é só a do modelo; a da consulta é avaliada na decisão, após a revalidação. */
export type Interpretado = {
  interpretacao: Interpretacao | null;
  falha: Extract<Falha, { codigo: "interpretacao_indisponivel" }> | null;
};

/** Etapa 2: o modelo interpreta a mensagem e propõe. Só mensagens com o agent ativo. */
export async function interpretarTurno(contexto: ContextoTurno): Promise<Interpretado> {
  const { entrada, anterior, consulta } = contexto;
  let falha: Interpretado["falha"] = null;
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
  } catch (erro: unknown) {
    registrarFalhaOperacional(
      {
        etapa: "interpretacao_modelo",
        conversaId: contexto.conversaId,
        turnoId: contexto.turnoId,
      },
      erro,
    );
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
