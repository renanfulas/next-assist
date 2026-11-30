import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { lerSessao } from "../../../../../server/infra/sessoes";
import { reproduzirDecisao } from "../../../../../server/kernel/replay";
import { buscarRegistroDoDono } from "../../../../../server/turno/consultar-decisao";

export const runtime = "nodejs";

export async function GET(request: NextRequest, { params }: { params: Promise<{ turnoId: string }> }) {
  const usuario = await lerSessao(request.cookies.get("nexo_session")?.value);
  if (!usuario) return NextResponse.json({ erro: "SESSAO_INVALIDA" }, { status: 401 });
  if (usuario.papel !== "funcionario") return NextResponse.json({ erro: "ACESSO_NEGADO" }, { status: 403 });
  const turnoId = z.string().min(1).max(100).safeParse((await params).turnoId);
  if (!turnoId.success) return NextResponse.json({ erro: "NAO_ENCONTRADO" }, { status: 404 });
  const registro = await buscarRegistroDoDono(usuario.id, turnoId.data);
  if (!registro) return NextResponse.json({ erro: "NAO_ENCONTRADO" }, { status: 404 });
  return NextResponse.json(reproduzirDecisao(registro), { headers: { "Cache-Control": "no-store" } });
}
