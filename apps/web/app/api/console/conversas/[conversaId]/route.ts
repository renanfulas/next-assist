import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { idSessao } from "../../../auth";
import { lerSessao } from "../../../../../server/infra/sessoes";
import { detalheConversaConsole } from "../../../../../server/console/projecao";
import { aplicarComandoConsole } from "../../../../../server/console/comandos";
import { recuperarSincronizacoesPendentes } from "../../../../../server/turno/processar";
import { ComandoConsoleSchema, LIMITES } from "@nexo/shared";
import { permitir } from "../../../../../server/infra/limitador";
import { lerCorpoJson } from "../../../corpo";
import { origemPermitida } from "../../../origem";

export const runtime = "nodejs";
const COMANDOS_POR_MINUTO = 30;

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
    .max(LIMITES.identificador)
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
  const bloqueio = origemPermitida(request);
  if (bloqueio) return bloqueio;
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
  if (!permitir(`comando-console:${usuario.id}`, COMANDOS_POR_MINUTO, 60_000))
    return NextResponse.json(
      {
        erro: {
          codigo: "LIMITE",
          mensagem: "Muitos comandos em pouco tempo. Aguarde um instante.",
        },
      },
      { status: 429 },
    );
  const conversaId = z
    .string()
    .min(1)
    .max(LIMITES.identificador)
    .safeParse((await params).conversaId);
  if (!conversaId.success)
    return NextResponse.json(
      { erro: { codigo: "NAO_ENCONTRADA", mensagem: "Conversa não encontrada." } },
      { status: 404 },
    );
  const corpo = await lerCorpoJson(request);
  if (!corpo.ok) return corpo.resposta;
  const comando = ComandoConsoleSchema.safeParse(corpo.valor);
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
