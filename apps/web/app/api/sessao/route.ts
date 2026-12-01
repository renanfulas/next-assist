import { NextRequest, NextResponse } from "next/server";
import { criarSessao, encerrarSessao, lerSessao, LoginSchema } from "../../../server/infra/sessoes";
import { idSessao, nomeCookie, type PapelSessao } from "../auth";

export const runtime = "nodejs";
function papelSolicitado(request: NextRequest): PapelSessao | null {
  const papel = request.nextUrl.searchParams.get("papel");
  return papel === "funcionario" || papel === "analista" ? papel : null;
}

export async function POST(request: NextRequest) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json(
      { erro: { codigo: "ENTRADA_INVALIDA", mensagem: "Informe e-mail e senha." } },
      { status: 400 },
    );
  }
  const parsed = LoginSchema.safeParse(raw);
  if (!parsed.success)
    return NextResponse.json(
      { erro: { codigo: "ENTRADA_INVALIDA", mensagem: "Informe e-mail e senha." } },
      { status: 400 },
    );
  const sessao = await criarSessao(parsed.data.email);
  if (!sessao)
    return NextResponse.json(
      {
        erro: {
          codigo: "CREDENCIAIS_INVALIDAS",
          mensagem: "Conta de demonstração não encontrada.",
        },
      },
      { status: 401 },
    );
  const response = NextResponse.json({ usuario: sessao.usuario });
  response.cookies.set(nomeCookie(sessao.usuario.papel), sessao.sessaoId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 8 * 60 * 60,
  });
  return response;
}

export async function GET(request: NextRequest) {
  const papel = papelSolicitado(request);
  const usuario = papel
    ? await lerSessao(idSessao(request, papel))
    : ((await lerSessao(idSessao(request, "funcionario"))) ??
      (await lerSessao(idSessao(request, "analista"))));
  if (!usuario)
    return NextResponse.json(
      { erro: { codigo: "SESSAO_INVALIDA", mensagem: "Entre novamente." } },
      { status: 401 },
    );
  return NextResponse.json({ usuario });
}

export async function DELETE(request: NextRequest) {
  const papel =
    papelSolicitado(request) ?? (idSessao(request, "funcionario") ? "funcionario" : "analista");
  await encerrarSessao(idSessao(request, papel));
  const response = NextResponse.json({ ok: true });
  response.cookies.delete(nomeCookie(papel));
  return response;
}
