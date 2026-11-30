import { NextRequest, NextResponse } from "next/server";
import { RegistroDeDecisaoSchema } from "@nexo/shared";
import { z } from "zod";
import { getWebPool } from "../../../../../server/infra/db";
import { lerSessao } from "../../../../../server/infra/sessoes";
import { reproduzirDecisao } from "../../../../../server/kernel/replay";

export const runtime = "nodejs";

export async function GET(request: NextRequest, { params }: { params: Promise<{ turnoId: string }> }) {
  const usuario = await lerSessao(request.cookies.get("nexo_session")?.value);
  if (!usuario) return NextResponse.json({ erro: "SESSAO_INVALIDA" }, { status: 401 });
  if (usuario.papel !== "funcionario") return NextResponse.json({ erro: "ACESSO_NEGADO" }, { status: 403 });
  const turnoId = z.string().min(1).max(100).safeParse((await params).turnoId);
  if (!turnoId.success) return NextResponse.json({ erro: "NAO_ENCONTRADO" }, { status: 404 });
  const result = await getWebPool().query(`
    SELECT e.dados->'registro' AS registro FROM eventos e
    JOIN conversas c ON c.id=e.conversa_id
    WHERE c.funcionario_id=$1 AND e.tipo='DecisaoRegistrada'
      AND e.dados->'registro'->>'turnoId'=$2
    ORDER BY e.id DESC LIMIT 1
  `, [usuario.id, turnoId.data]);
  const registro = RegistroDeDecisaoSchema.safeParse(result.rows[0]?.registro);
  if (!registro.success) return NextResponse.json({ erro: "NAO_ENCONTRADO" }, { status: 404 });
  return NextResponse.json(reproduzirDecisao(registro.data), { headers: { "Cache-Control": "no-store" } });
}
