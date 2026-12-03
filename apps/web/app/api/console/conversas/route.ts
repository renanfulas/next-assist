import { NextRequest, NextResponse } from "next/server";
import { LIMITES } from "@nexo/shared";
import { z } from "zod";
import { idSessao } from "../../auth";
import { lerSessao } from "../../../../server/infra/sessoes";
import { listarConversasConsole } from "../../../../server/console/projecao";
import { recuperarSincronizacoesPendentes } from "../../../../server/turno/processar";
import { registrarFalhaOperacional } from "../../../../server/infra/log-operacional";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const usuario = await lerSessao(idSessao(request, "analista"));
  if (!usuario)
    return NextResponse.json(
      { erro: { codigo: "SESSAO_INVALIDA", mensagem: "Entre novamente." } },
      { status: 401 },
    );
  if (usuario.papel !== "analista")
    return NextResponse.json(
      { erro: { codigo: "ACESSO_NEGADO", mensagem: "Acesso restrito a analistas." } },
      { status: 403 },
    );
  const filtro = z
    .enum(["todas", "fila", "minhas", "agent"])
    .safeParse(request.nextUrl.searchParams.get("filtro") ?? "todas");
  const busca = z
    .string()
    .trim()
    .max(LIMITES.busca)
    .safeParse(request.nextUrl.searchParams.get("busca") ?? "");
  if (!filtro.success || !busca.success)
    return NextResponse.json(
      { erro: { codigo: "ENTRADA_INVALIDA", mensagem: "Revise os filtros." } },
      { status: 400 },
    );
  void recuperarSincronizacoesPendentes().catch((error: unknown) =>
    registrarFalhaOperacional({ etapa: "recuperacao_status_console" }, error),
  );
  return NextResponse.json(await listarConversasConsole(usuario, filtro.data, busca.data), {
    headers: { "Cache-Control": "no-store" },
  });
}
