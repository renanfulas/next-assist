import { NextRequest, NextResponse } from "next/server";
import { criarSessao, encerrarSessao, lerSessao, LoginSchema } from "../../../server/infra/sessoes";

export const runtime = "nodejs";
const cookieName = "nexo_session";

export async function POST(request: NextRequest) {
  let raw: unknown;
  try { raw = await request.json(); } catch { return NextResponse.json({ erro: { codigo: "ENTRADA_INVALIDA", mensagem: "Informe e-mail e senha." } }, { status: 400 }); }
  const parsed = LoginSchema.safeParse(raw);
  if (!parsed.success) return NextResponse.json({ erro: { codigo: "ENTRADA_INVALIDA", mensagem: "Informe e-mail e senha." } }, { status: 400 });
  const sessao = await criarSessao(parsed.data.email);
  if (!sessao) return NextResponse.json({ erro: { codigo: "CREDENCIAIS_INVALIDAS", mensagem: "Conta de demonstração não encontrada." } }, { status: 401 });
  const response = NextResponse.json({ usuario: sessao.usuario });
  response.cookies.set(cookieName, sessao.sessaoId, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 8 * 60 * 60 });
  return response;
}

export async function GET(request: NextRequest) {
  const usuario = await lerSessao(request.cookies.get(cookieName)?.value);
  if (!usuario) return NextResponse.json({ erro: { codigo: "SESSAO_INVALIDA", mensagem: "Entre novamente." } }, { status: 401 });
  return NextResponse.json({ usuario });
}

export async function DELETE(request: NextRequest) {
  await encerrarSessao(request.cookies.get(cookieName)?.value);
  const response = NextResponse.json({ ok: true });
  response.cookies.delete(cookieName);
  return response;
}
