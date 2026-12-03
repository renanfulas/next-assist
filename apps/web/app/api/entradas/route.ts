import { EntradaSchema } from "@nexo/shared";
import { NextRequest, NextResponse } from "next/server";
import { lerSessao } from "../../../server/infra/sessoes";
import { permitir } from "../../../server/infra/limitador";
import { reservarTurno } from "../../../server/turno/fila";
import { processarConversa } from "../../../server/turno/processar";
import { registrarFalhaOperacional } from "../../../server/infra/log-operacional";
import { idSessao } from "../auth";
import { lerCorpoJson } from "../corpo";
import { origemPermitida } from "../origem";

export const runtime = "nodejs";

/** Cobre mensagem e clique: a cota de 30/sessão (fila.ts) não pega quem faz login de novo. */
const ENTRADAS_POR_MINUTO = 20;

export async function POST(request: NextRequest) {
  const bloqueio = origemPermitida(request);
  if (bloqueio) return bloqueio;
  const sessaoId = idSessao(request, "funcionario");
  const usuario = await lerSessao(sessaoId);
  if (!usuario || !sessaoId)
    return NextResponse.json(
      { erro: { codigo: "SESSAO_INVALIDA", mensagem: "Entre novamente." } },
      { status: 401 },
    );
  if (usuario.papel !== "funcionario")
    return NextResponse.json(
      { erro: { codigo: "ACESSO_NEGADO", mensagem: "Ação indisponível para analistas." } },
      { status: 403 },
    );
  if (!permitir(`entradas:${usuario.id}`, ENTRADAS_POR_MINUTO, 60_000))
    return NextResponse.json(
      {
        erro: {
          codigo: "LIMITE",
          mensagem: "Muitas mensagens em pouco tempo. Aguarde um instante.",
        },
      },
      { status: 429 },
    );
  const corpo = await lerCorpoJson(request);
  if (!corpo.ok) return corpo.resposta;
  const entrada = EntradaSchema.safeParse(corpo.valor);
  if (!entrada.success)
    return NextResponse.json(
      { erro: { codigo: "ENTRADA_INVALIDA", mensagem: "Revise a entrada." } },
      { status: 400 },
    );
  const reserva = await reservarTurno(entrada.data, usuario, sessaoId);
  if (reserva === "nao_encontrada")
    return NextResponse.json(
      { erro: { codigo: "NAO_ENCONTRADA", mensagem: "Conversa não encontrada." } },
      { status: 404 },
    );
  if (reserva === "limite")
    return NextResponse.json(
      { erro: { codigo: "LIMITE", mensagem: "Limite de mensagens da sessão alcançado." } },
      { status: 429 },
    );
  void processarConversa(entrada.data.conversaId).catch((erro: unknown) =>
    registrarFalhaOperacional(
      { etapa: "processamento_background_entrada", conversaId: entrada.data.conversaId },
      erro,
    ),
  );
  return NextResponse.json({ turnoId: reserva.turnoId }, { status: 202 });
}
