export class PrazoDoModeloExcedido extends Error {
  constructor() {
    super("A interpretação excedeu o tempo limite.");
    this.name = "PrazoDoModeloExcedido";
  }
}

/** Impõe um limite local e sinaliza cancelamento ao provider quando o prazo termina. */
export async function executarComPrazo<T>(
  iniciar: (signal: AbortSignal) => Promise<T>,
  prazoMs: number,
): Promise<T> {
  if (!Number.isFinite(prazoMs) || prazoMs <= 0)
    throw new RangeError("O prazo do modelo deve ser positivo.");

  const controller = new AbortController();
  let temporizador: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<never>((_, rejeitar) => {
    temporizador = setTimeout(() => {
      rejeitar(new PrazoDoModeloExcedido());
      controller.abort();
    }, prazoMs);
  });

  try {
    return await Promise.race([iniciar(controller.signal), limite]);
  } finally {
    if (temporizador) clearTimeout(temporizador);
  }
}
