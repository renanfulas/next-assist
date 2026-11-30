import { Hono } from "hono";
import type { CriarChamadoRequest, SincronizarStatusRequest } from "@nexo/shared";
import { CriarChamadoRequestSchema, SincronizarStatusRequestSchema } from "@nexo/shared";

const app = new Hono();
app.get("/saude", (context) => context.json({ estado: "online" }));
app.post("/chamados", async (context) => {
  const body: unknown = await context.req.json();
  const result = CriarChamadoRequestSchema.safeParse(body);
  if (!result.success) return context.json({ erro: { codigo: "ENTRADA_INVALIDA", mensagem: "Revise os campos do chamado." } }, 400);
  const request: CriarChamadoRequest = result.data;
  return context.json({ aceito: true, donoId: request.donoId }, 202);
});
app.post("/chamados/sincronizar-status", async (context) => {
  const body: unknown = await context.req.json();
  const result = SincronizarStatusRequestSchema.safeParse(body);
  if (!result.success) return context.json({ erro: { codigo: "ENTRADA_INVALIDA", mensagem: "Revise a transição do chamado." } }, 400);
  const request: SincronizarStatusRequest = result.data;
  return context.json({ aceito: true, sequencia: request.sequencia }, 202);
});

export default app;
