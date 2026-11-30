import { NextRequest, NextResponse } from "next/server";
import { lerSessao } from "../../../server/infra/sessoes";
import { snapshotDoDono } from "../../../server/turno/projecao";
import { processarConversa } from "../../../server/turno/processar";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const usuario = await lerSessao(request.cookies.get("nexo_session")?.value);
  if (!usuario) return NextResponse.json({ erro: { codigo: "SESSAO_INVALIDA", mensagem: "Entre novamente." } }, { status: 401 });
  if (usuario.papel !== "funcionario") return NextResponse.json({ erro: { codigo: "ACESSO_NEGADO", mensagem: "Esta conversa pertence a um funcionário." } }, { status: 403 });
  const snapshot = await snapshotDoDono(usuario);
  void processarConversa(snapshot.conversaId).catch(() => undefined);
  return NextResponse.json(snapshot, { headers: { "Cache-Control": "no-store" } });
}
