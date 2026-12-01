import { expect, it } from "vitest";
import { EntradaSchema } from "@nexo/shared";
import { fixtureDeChat } from "./chat-fixtures.js";
import { entradaDeConfirmacao } from "./chat-types.js";

it("confirma exatamente o id e a revisão exibidos, com clienteId próprio", () => {
  const tela = fixtureDeChat();
  const rascunho = tela.rascunho;
  expect(rascunho).not.toBeNull();
  if (!rascunho) return;
  const entrada = entradaDeConfirmacao(
    tela.conversaId,
    rascunho,
    "123e4567-e89b-42d3-a456-426614174000",
  );
  expect(EntradaSchema.parse(entrada)).toMatchObject({
    tipo: "confirmar_rascunho",
    rascunhoId: "D-381",
    revisao: 2,
  });
});
