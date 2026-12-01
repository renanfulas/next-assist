import { timingSafeEqual } from "node:crypto";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { Pool } from "pg";
import {
  AtualizarChamadoRequestSchema,
  CriarChamadoRequestSchema,
  LIMITE_CORPO_BYTES,
  ReabrirChamadoRequestSchema,
  SincronizarStatusRequestSchema,
} from "@nexo/shared";
import {
  ChamadoNaoEncontrado,
  ChaveEmConflito,
  ReaberturaRecusada,
  atualizarChamadoIdempotente,
  criarChamadoIdempotente,
  listarChamados,
  obterChamado,
  reabrirChamadoIdempotente,
  sincronizarStatusIdempotente,
  verificarBanco,
} from "./repository.js";

export type AppOptions = {
  pool: Pool;
  serviceToken: string;
  afterCreateCommit?: (chave: string) => Promise<void>;
  failReads?: boolean;
  failSyncStatus?: boolean;
  afterSyncCommit?: (chave: string) => Promise<void>;
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function tokenValido(recebido: string | undefined, esperado: string): boolean {
  if (!recebido || !esperado) return false;
  const left = Buffer.from(recebido);
  const right = Buffer.from(esperado);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function createApp({
  pool,
  serviceToken,
  afterCreateCommit,
  failReads = false,
  failSyncStatus = false,
  afterSyncCommit,
}: AppOptions): Hono {
  const app = new Hono();

  app.get("/saude", (context) => context.json({ estado: "online" }));
  app.get("/pronto", async (context) => {
    try {
      await verificarBanco(pool);
      return context.json({ estado: "pronto" });
    } catch {
      return context.json(
        { erro: { codigo: "BANCO_INDISPONIVEL", mensagem: "Serviço indisponível." } },
        503,
      );
    }
  });

  const limiteDeCorpo = bodyLimit({
    maxSize: LIMITE_CORPO_BYTES,
    onError: (context) =>
      context.json(
        { erro: { codigo: "ENTRADA_GRANDE", mensagem: "Corpo da requisição grande demais." } },
        413,
      ),
  });
  app.use("/chamados", limiteDeCorpo);
  app.use("/chamados/*", limiteDeCorpo);
  app.use("/chamados", async (context, next) => {
    if (!tokenValido(context.req.header("X-Service-Token"), serviceToken)) {
      return context.json(
        { erro: { codigo: "NAO_AUTORIZADO", mensagem: "Acesso não autorizado." } },
        401,
      );
    }
    await next();
  });
  app.use("/chamados/*", async (context, next) => {
    if (!tokenValido(context.req.header("X-Service-Token"), serviceToken)) {
      return context.json(
        { erro: { codigo: "NAO_AUTORIZADO", mensagem: "Acesso não autorizado." } },
        401,
      );
    }
    await next();
  });

  app.get("/chamados", async (context) => {
    const donoId = context.req.query("dono")?.trim();
    if (!donoId)
      return context.json(
        { erro: { codigo: "ENTRADA_INVALIDA", mensagem: "Dono obrigatório." } },
        400,
      );
    try {
      if (failReads) throw new Error("Falha de leitura configurada para demonstração.");
      return context.json({ chamados: await listarChamados(pool, donoId) });
    } catch {
      return context.json(
        { erro: { codigo: "BANCO_INDISPONIVEL", mensagem: "Consulta indisponível." } },
        503,
      );
    }
  });

  app.get("/chamados/:numero", async (context) => {
    const donoId = context.req.query("dono")?.trim();
    if (!donoId)
      return context.json(
        { erro: { codigo: "ENTRADA_INVALIDA", mensagem: "Dono obrigatório." } },
        400,
      );
    try {
      if (failReads) throw new Error("Falha de leitura configurada para demonstração.");
      const chamado = await obterChamado(pool, context.req.param("numero"), donoId);
      if (!chamado)
        return context.json(
          { erro: { codigo: "NAO_ENCONTRADO", mensagem: "Chamado não encontrado." } },
          404,
        );
      return context.json({ chamado });
    } catch {
      return context.json(
        { erro: { codigo: "BANCO_INDISPONIVEL", mensagem: "Consulta indisponível." } },
        503,
      );
    }
  });

  app.post("/chamados", async (context) => {
    const chave = context.req.header("Idempotency-Key");
    if (!chave || !uuid.test(chave)) {
      return context.json(
        { erro: { codigo: "CHAVE_INVALIDA", mensagem: "Idempotency-Key UUID obrigatória." } },
        400,
      );
    }
    let body: unknown;
    try {
      body = await context.req.json();
    } catch {
      return context.json(
        { erro: { codigo: "ENTRADA_INVALIDA", mensagem: "JSON inválido." } },
        400,
      );
    }
    const result = CriarChamadoRequestSchema.safeParse(body);
    if (!result.success)
      return context.json(
        { erro: { codigo: "ENTRADA_INVALIDA", mensagem: "Revise os campos do chamado." } },
        400,
      );
    try {
      const { resposta, nova } = await criarChamadoIdempotente(pool, chave, result.data);
      if (nova) await afterCreateCommit?.(chave);
      return context.json(resposta, nova ? 201 : 200);
    } catch (error) {
      if (error instanceof ChaveEmConflito) {
        return context.json(
          { erro: { codigo: "CHAVE_EM_CONFLITO", mensagem: error.message } },
          409,
        );
      }
      return context.json(
        {
          erro: {
            codigo: "ENVIO_EM_VERIFICACAO",
            mensagem: "Verifique o resultado com a mesma chave.",
          },
        },
        503,
      );
    }
  });

  app.patch("/chamados/:numero", async (context) => {
    const donoId = context.req.query("dono")?.trim();
    if (!donoId)
      return context.json(
        { erro: { codigo: "ENTRADA_INVALIDA", mensagem: "Dono obrigatório." } },
        400,
      );
    const chave = context.req.header("Idempotency-Key");
    if (!chave || !uuid.test(chave)) {
      return context.json(
        { erro: { codigo: "CHAVE_INVALIDA", mensagem: "Idempotency-Key UUID obrigatória." } },
        400,
      );
    }
    let body: unknown;
    try {
      body = await context.req.json();
    } catch {
      return context.json(
        { erro: { codigo: "ENTRADA_INVALIDA", mensagem: "JSON inválido." } },
        400,
      );
    }
    const result = AtualizarChamadoRequestSchema.safeParse(body);
    if (!result.success)
      return context.json(
        { erro: { codigo: "ENTRADA_INVALIDA", mensagem: "Revise o texto da atualização." } },
        400,
      );
    try {
      const resposta = await atualizarChamadoIdempotente(
        pool,
        chave,
        context.req.param("numero"),
        donoId,
        result.data,
      );
      return context.json(resposta);
    } catch (error) {
      if (error instanceof ChamadoNaoEncontrado) {
        return context.json(
          { erro: { codigo: "NAO_ENCONTRADO", mensagem: "Chamado não encontrado." } },
          404,
        );
      }
      if (error instanceof ChaveEmConflito) {
        return context.json(
          { erro: { codigo: "CHAVE_EM_CONFLITO", mensagem: error.message } },
          409,
        );
      }
      return context.json(
        {
          erro: {
            codigo: "ENVIO_EM_VERIFICACAO",
            mensagem: "Verifique o resultado com a mesma chave.",
          },
        },
        503,
      );
    }
  });

  app.post("/chamados/:numero/reabrir", async (context) => {
    const donoId = context.req.query("dono")?.trim();
    if (!donoId)
      return context.json(
        { erro: { codigo: "ENTRADA_INVALIDA", mensagem: "Dono obrigatório." } },
        400,
      );
    const chave = context.req.header("Idempotency-Key");
    if (!chave || !uuid.test(chave))
      return context.json(
        { erro: { codigo: "CHAVE_INVALIDA", mensagem: "Idempotency-Key UUID obrigatória." } },
        400,
      );
    let body: unknown;
    try {
      body = await context.req.json();
    } catch {
      return context.json(
        { erro: { codigo: "ENTRADA_INVALIDA", mensagem: "JSON inválido." } },
        400,
      );
    }
    const parsed = ReabrirChamadoRequestSchema.safeParse(body);
    if (!parsed.success)
      return context.json(
        { erro: { codigo: "ENTRADA_INVALIDA", mensagem: "Informe o motivo da reabertura." } },
        400,
      );
    try {
      return context.json(
        await reabrirChamadoIdempotente(
          pool,
          chave,
          context.req.param("numero"),
          donoId,
          parsed.data,
        ),
      );
    } catch (error) {
      if (error instanceof ChamadoNaoEncontrado)
        return context.json(
          { erro: { codigo: "NAO_ENCONTRADO", mensagem: "Chamado não encontrado." } },
          404,
        );
      if (error instanceof ChaveEmConflito)
        return context.json(
          { erro: { codigo: "CHAVE_EM_CONFLITO", mensagem: error.message } },
          409,
        );
      if (error instanceof ReaberturaRecusada)
        return context.json({ erro: { codigo: error.codigo, mensagem: error.message } }, 409);
      return context.json(
        {
          erro: {
            codigo: "ENVIO_EM_VERIFICACAO",
            mensagem: "Verifique o resultado com a mesma chave.",
          },
        },
        503,
      );
    }
  });

  app.post("/chamados/:numero/transferir", async (context) => {
    const donoId = context.req.query("dono")?.trim();
    if (!donoId)
      return context.json(
        { erro: { codigo: "ENTRADA_INVALIDA", mensagem: "Dono obrigatório." } },
        400,
      );
    const chave = context.req.header("Idempotency-Key");
    if (!chave || !uuid.test(chave))
      return context.json(
        { erro: { codigo: "CHAVE_INVALIDA", mensagem: "Idempotency-Key UUID obrigatória." } },
        400,
      );
    let body: unknown;
    try {
      body = await context.req.json();
    } catch {
      return context.json(
        { erro: { codigo: "ENTRADA_INVALIDA", mensagem: "JSON inválido." } },
        400,
      );
    }
    const parsed = SincronizarStatusRequestSchema.safeParse(body);
    if (!parsed.success || parsed.data.numeroChamado !== context.req.param("numero")) {
      return context.json(
        { erro: { codigo: "ENTRADA_INVALIDA", mensagem: "Revise a sincronização do chamado." } },
        400,
      );
    }
    try {
      if (failSyncStatus) throw new Error("Falha de sincronização configurada para demonstração.");
      const resposta = await sincronizarStatusIdempotente(pool, chave, donoId, parsed.data);
      await afterSyncCommit?.(chave);
      return context.json(resposta);
    } catch (error) {
      if (error instanceof ChamadoNaoEncontrado)
        return context.json(
          { erro: { codigo: "NAO_ENCONTRADO", mensagem: "Chamado não encontrado." } },
          404,
        );
      if (error instanceof ChaveEmConflito)
        return context.json(
          { erro: { codigo: "CHAVE_EM_CONFLITO", mensagem: error.message } },
          409,
        );
      return context.json(
        {
          erro: {
            codigo: "ENVIO_EM_VERIFICACAO",
            mensagem: "Verifique o resultado com a mesma chave.",
          },
        },
        503,
      );
    }
  });

  return app;
}
