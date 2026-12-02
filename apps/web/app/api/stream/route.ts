import { NextRequest, NextResponse } from "next/server";
import { lerSessao } from "../../../server/infra/sessoes";
import { idSessao } from "../auth";
import { snapshotDoDono } from "../../../server/turno/projecao";
import { recuperarSincronizacoesPendentes } from "../../../server/turno/processar";
import { ouvirConversa } from "../../../server/turno/sinais";
import { registrarFalhaOperacional } from "../../../server/infra/log-operacional";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const sessaoId = idSessao(request, "funcionario");
  const usuario = await lerSessao(sessaoId);
  if (!usuario)
    return NextResponse.json(
      { erro: { codigo: "SESSAO_INVALIDA", mensagem: "Entre novamente." } },
      { status: 401 },
    );
  if (usuario.papel !== "funcionario")
    return NextResponse.json(
      { erro: { codigo: "ACESSO_NEGADO", mensagem: "Stream indisponível." } },
      { status: 403 },
    );
  const initial = await snapshotDoDono(usuario, sessaoId);
  const encoder = new TextEncoder();
  let stopped = false;
  let unsubscribe: () => void = () => undefined;
  let poll: ReturnType<typeof setInterval> | undefined;
  let sending = false;
  let sentInitial = false;
  let ultimaRecuperacao = 0;
  let lastCursor = Number(request.nextUrl.searchParams.get("desde") ?? 0);
  if (!Number.isSafeInteger(lastCursor) || lastCursor < 0) lastCursor = 0;
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = async () => {
        if (stopped || sending) return;
        sending = true;
        try {
          if (Date.now() - ultimaRecuperacao >= 10_000) {
            ultimaRecuperacao = Date.now();
            await recuperarSincronizacoesPendentes(initial.conversaId);
          }
          const snapshot = await snapshotDoDono(usuario, sessaoId);
          if (sentInitial && snapshot.proximoCursor <= lastCursor) return;
          lastCursor = snapshot.proximoCursor;
          sentInitial = true;
          controller.enqueue(
            encoder.encode(
              `id: ${lastCursor}\nevent: snapshot\ndata: ${JSON.stringify(snapshot)}\n\n`,
            ),
          );
        } catch (error: unknown) {
          registrarFalhaOperacional(
            { etapa: "stream_atualizacao", conversaId: initial.conversaId },
            error,
          );
          if (!stopped) controller.enqueue(encoder.encode(": indisponível\n\n"));
        } finally {
          sending = false;
        }
      };
      unsubscribe = ouvirConversa(initial.conversaId, () => {
        void send();
      });
      await send();
      poll = setInterval(() => {
        void send();
      }, 1000);
      request.signal.addEventListener(
        "abort",
        () => {
          stopped = true;
          unsubscribe();
          if (poll) clearInterval(poll);
          try {
            controller.close();
          } catch {
            /* já fechado */
          }
        },
        { once: true },
      );
    },
    cancel() {
      stopped = true;
      unsubscribe();
      if (poll) clearInterval(poll);
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
