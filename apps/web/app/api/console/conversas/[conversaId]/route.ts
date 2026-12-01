import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { idSessao } from "../../../auth";
import { lerSessao } from "../../../../../server/infra/sessoes";
import { detalheConversaConsole } from "../../../../../server/console/projecao";
import { aplicarComandoConsole } from "../../../../../server/console/comandos";
import { recuperarSincronizacoesPendentes } from "../../../../../server/turno/processar";
import { ComandoConsoleSchema } from "@nexo/shared";

export const runtime = "nodejs";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ conversaId: string }> },
) {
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
  const conversaId = z
    .string()
    .min(1)
    .max(120)
    .safeParse((await params).conversaId);
  if (!conversaId.success)
    return NextResponse.json(
      { erro: { codigo: "NAO_ENCONTRADA", mensagem: "Conversa não encontrada." } },
      { status: 404 },
    );
  await recuperarSincronizacoesPendentes(conversaId.data);
  const detalhe = await detalheConversaConsole(conversaId.data);
  if (!detalhe)
    return NextResponse.json(
      { erro: { codigo: "NAO_ENCONTRADA", mensagem: "Conversa não encontrada." } },
      { status: 404 },
    );
  return NextResponse.json(detalhe, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ conversaId: string }> },
) {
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
  const conversaId = z
    .string()
    .min(1)
    .max(120)
    .safeParse((await params).conversaId);
  if (!conversaId.success)
    return NextResponse.json(
      { erro: { codigo: "NAO_ENCONTRADA", mensagem: "Conversa não encontrada." } },
      { status: 404 },
    );
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json(
      { erro: { codigo: "ENTRADA_INVALIDA", mensagem: "JSON inválido." } },
      { status: 400 },
    );
  }
  const comando = ComandoConsoleSchema.safeParse(raw);
  if (!comando.success)
    return NextResponse.json(
      { erro: { codigo: "ENTRADA_INVALIDA", mensagem: "Revise o comando." } },
      { status: 400 },
    );
  const resultado = await aplicarComandoConsole(conversaId.data, comando.data, usuario);
  if (resultado.resultado === "nao_encontrada")
    return NextResponse.json(
      { erro: { codigo: "NAO_ENCONTRADA", mensagem: "Conversa não encontrada." } },
      { status: 404 },
    );
  if (resultado.resultado === "negada")
    return NextResponse.json(
      { erro: { codigo: "ACESSO_NEGADO", mensagem: resultado.motivo } },
      { status: 403 },
    );
  if (resultado.resultado === "conflito")
    return NextResponse.json(
      {
        erro: {
          codigo: "VERSAO_CONFLITANTE",
          mensagem: "A conversa mudou. Revise o estado atual.",
        },
        conversa: resultado.conversa,
      },
      { status: 409 },
    );
  return NextResponse.json(
    { conversa: resultado.conversa },
    { headers: { "Cache-Control": "no-store" } },
  );
}
