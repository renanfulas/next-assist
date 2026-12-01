import { EntradaSchema } from "@nexo/shared";
import { NextRequest, NextResponse } from "next/server";
import { lerSessao } from "../../../server/infra/sessoes";
import { reservarTurno } from "../../../server/turno/fila";
import { processarConversa } from "../../../server/turno/processar";
import { idSessao } from "../auth";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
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
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { erro: { codigo: "ENTRADA_INVALIDA", mensagem: "JSON inválido." } },
      { status: 400 },
    );
  }
  const entrada = EntradaSchema.safeParse(body);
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
  void processarConversa(entrada.data.conversaId).catch(() => undefined);
  return NextResponse.json({ turnoId: reserva.turnoId }, { status: 202 });
}
