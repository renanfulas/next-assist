import { expect, it } from "vitest";
import { executarComPrazo, PrazoDoModeloExcedido } from "./com-prazo";

it("aborta o provider e libera o turno quando a geração não termina no prazo", async () => {
  const sinal: { atual: AbortSignal | undefined } = { atual: undefined };
  const chamada = executarComPrazo((signal) => {
    sinal.atual = signal;
    return new Promise<never>(() => undefined);
  }, 5);

  await expect(chamada).rejects.toBeInstanceOf(PrazoDoModeloExcedido);
  expect(sinal.atual?.aborted).toBe(true);
});

it("retorna resultado pronto antes do prazo", async () => {
  await expect(executarComPrazo(async () => "proposta pronta", 1000)).resolves.toBe(
    "proposta pronta",
  );
});
