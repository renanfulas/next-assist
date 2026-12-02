import { NextRequest, NextResponse } from "next/server";
import { criarSessao, encerrarSessao, lerSessao, LoginSchema } from "../../../server/infra/sessoes";
import { permitir } from "../../../server/infra/limitador";
import { idSessao, nomeCookie, type PapelSessao } from "../auth";
import { lerCorpoJson } from "../corpo";
import { ipDoCliente } from "../ip";
import { origemPermitida } from "../origem";

export const runtime = "nodejs";
/** Login não tem senha real: sem isso, um script tenta e-mails do seed sem freio. */
const LOGINS_POR_MINUTO = 10;

function papelSolicitado(request: NextRequest): PapelSessao | null {
  const papel = request.nextUrl.searchParams.get("papel");
  return papel === "funcionario" || papel === "analista" ? papel : null;
}

export async function POST(request: NextRequest) {
  const bloqueio = origemPermitida(request);
  if (bloqueio) return bloqueio;
  if (!permitir(`login:${ipDoCliente(request)}`, LOGINS_POR_MINUTO, 60_000))
    return NextResponse.json(
      { erro: { codigo: "LIMITE", mensagem: "Muitas tentativas. Aguarde um instante." } },
      { status: 429 },
    );
  const corpo = await lerCorpoJson(request, "Informe e-mail e senha.");
  if (!corpo.ok) return corpo.resposta;
  const parsed = LoginSchema.safeParse(corpo.valor);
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
  const bloqueio = origemPermitida(request);
  if (bloqueio) return bloqueio;
  const papel =
    papelSolicitado(request) ?? (idSessao(request, "funcionario") ? "funcionario" : "analista");
  await encerrarSessao(idSessao(request, papel));
  const response = NextResponse.json({ ok: true });
  response.cookies.delete(nomeCookie(papel));
  return response;
}
