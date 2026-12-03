import { NextRequest, NextResponse } from "next/server";
import { lerSessao } from "../../../server/infra/sessoes";
import { snapshotDoDono } from "../../../server/turno/projecao";
import { processarConversa } from "../../../server/turno/processar";
import { registrarFalhaOperacional } from "../../../server/infra/log-operacional";
import { idSessao } from "../auth";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const sessaoId = idSessao(request, "funcionario");
  const usuario = await lerSessao(sessaoId);
  if (!usuario)
    return NextResponse.json(
      { erro: { codigo: "SESSAO_INVALIDA", mensagem: "Entre novamente." } },
      { status: 401 },
    );
  if (usuario.papel !== "funcionario")
    return NextResponse.json(
      { erro: { codigo: "ACESSO_NEGADO", mensagem: "Esta conversa pertence a um funcionário." } },
      { status: 403 },
    );
  const snapshot = await snapshotDoDono(usuario, sessaoId);
  void processarConversa(snapshot.conversaId).catch((erro: unknown) =>
    registrarFalhaOperacional(
      { etapa: "processamento_background_leitura", conversaId: snapshot.conversaId },
      erro,
    ),
  );
  return NextResponse.json(snapshot, { headers: { "Cache-Control": "no-store" } });
}
