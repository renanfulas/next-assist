import { NextRequest, NextResponse } from "next/server";
import { LIMITES } from "@nexo/shared";
import { z } from "zod";
import { lerSessao } from "../../../../server/infra/sessoes";
import { idSessao } from "../../auth";
import {
  buscarRegistroDoAnalista,
  buscarRegistroDoDono,
} from "../../../../server/turno/consultar-decisao";
import { projetarRegistroParaInterface } from "../../../../server/turno/projecao-registro";

export const runtime = "nodejs";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ turnoId: string }> },
) {
  const papel =
    request.nextUrl.searchParams.get("papel") === "analista" ? "analista" : "funcionario";
  const usuario = await lerSessao(idSessao(request, papel));
  if (!usuario) return NextResponse.json({ erro: "SESSAO_INVALIDA" }, { status: 401 });
  if (usuario.papel !== papel) return NextResponse.json({ erro: "ACESSO_NEGADO" }, { status: 403 });
  const turnoId = z
    .string()
    .min(1)
    .max(LIMITES.identificador)
    .safeParse((await params).turnoId);
  if (!turnoId.success) return NextResponse.json({ erro: "NAO_ENCONTRADO" }, { status: 404 });
  const registro =
    papel === "analista"
      ? await buscarRegistroDoAnalista(turnoId.data)
      : await buscarRegistroDoDono(usuario.id, turnoId.data);
  if (!registro) return NextResponse.json({ erro: "NAO_ENCONTRADO" }, { status: 404 });
  return NextResponse.json(
    { registro: projetarRegistroParaInterface(registro) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
