import { LIMITE_CORPO_BYTES } from "@nexo/shared";
import { NextResponse } from "next/server";

export type CorpoLido = { ok: true; valor: unknown } | { ok: false; resposta: NextResponse };

function recusa(status: 400 | 413, mensagem: string): CorpoLido {
  return {
    ok: false,
    resposta: NextResponse.json(
      { erro: { codigo: status === 413 ? "ENTRADA_GRANDE" : "ENTRADA_INVALIDA", mensagem } },
      { status },
    ),
  };
}

/**
 * Lê o corpo JSON com teto de bytes. Recusa pelo Content-Length declarado e, como ele pode faltar
 * ou mentir, conta também os bytes enquanto lê, sem guardar mais do que o teto.
 */
export async function lerCorpoJson(
  request: Request,
  mensagemInvalida = "JSON inválido.",
  limite = LIMITE_CORPO_BYTES,
): Promise<CorpoLido> {
  const grande = "Mensagem grande demais. Encurte o texto e tente de novo.";
  if (Number(request.headers.get("content-length") ?? 0) > limite) return recusa(413, grande);
  if (!request.body) return recusa(400, mensagemInvalida);
  const leitor = request.body.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    total += value.byteLength;
    if (total > limite) {
      await leitor.cancel();
      return recusa(413, grande);
    }
    partes.push(value);
  }
  try {
    const texto = new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(partes));
    return { ok: true, valor: JSON.parse(texto) as unknown };
  } catch {
    return recusa(400, mensagemInvalida);
  }
}
