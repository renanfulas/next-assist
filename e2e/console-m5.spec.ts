import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext, type BrowserContext } from "@playwright/test";
import pg from "pg";
import { z } from "zod";

try {
  process.loadEnvFile(".env");
} catch (error) {
  if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
}

// IP simulado só para não cair no fallback "ip-desconhecido" de ipDoCliente: sem ele, o limite de
// 10 logins/min soma com o de todo outro arquivo e2e rodando na mesma janela de 60s.
const ipSimulado = { "x-forwarded-for": "198.51.100.12" };
test.use({ extraHTTPHeaders: ipSimulado });

const db = new pg.Client({ connectionString: process.env.WEB_DATABASE_URL });
const sufixo = randomUUID();
const funcionarioId = `m5-funcionario-${sufixo}`;
const analistaAId = `m5-analista-a-${sufixo}`;
const analistaBId = `m5-analista-b-${sufixo}`;
const conversaId = `m5-conversa-${sufixo}`;
const emailFuncionario = `m5-funcionario-${sufixo}@nexo.local`;
const emailA = `m5-analista-a-${sufixo}@nexo.local`;
const emailB = `m5-analista-b-${sufixo}@nexo.local`;
const nomeFuncionario = "Pessoa em atendimento M5";
const versaoInicial = 4;

const SessaoSchema = z.object({
  usuario: z.object({ id: z.string(), papel: z.enum(["funcionario", "analista"]) }),
});
const ListaSchema = z.object({
  conversas: z.array(z.object({ id: z.string(), versao: z.number(), estado: z.string() })),
});
const DetalheSchema = z.object({
  conversa: z.object({
    id: z.string(),
    versao: z.number(),
    estado: z.string(),
    analistaResponsavel: z.string().nullable(),
  }),
});
const ConflitoSchema = DetalheSchema.extend({
  erro: z.object({ codigo: z.literal("VERSAO_CONFLITANTE"), mensagem: z.string() }),
});

async function entrar(
  request: APIRequestContext,
  email: string,
  papel: "funcionario" | "analista",
  id: string,
) {
  const response = await request.post("/api/sessao", { data: { email, senha: "demo" } });
  expect(response.status()).toBe(200);
  expect(SessaoSchema.parse(await response.json()).usuario).toMatchObject({ id, papel });
}

test.beforeAll(async () => {
  await db.connect();
  await db.query(
    `INSERT INTO usuarios(id,nome,email,area,papel,nivel) VALUES
    ($1,$2,$3,'Teste','funcionario',NULL),
    ($4,'Analista A M5',$5,'Suporte','analista','N2'),
    ($6,'Analista B M5',$7,'Suporte','analista','N2')`,
    [funcionarioId, nomeFuncionario, emailFuncionario, analistaAId, emailA, analistaBId, emailB],
  );
  const estado = {
    conversaId,
    versao: versaoInicial,
    estado: "aguardando_analista",
    funcionarioId,
    analistaResponsavel: null,
    rascunho: null,
  };
  const agora = new Date();
  const transferencia = {
    nivel: "N2",
    motivo: "Pedido de atendimento humano",
    numeroChamado: null,
    transferidoEm: agora.toISOString(),
    previsaoEm: new Date(agora.getTime() + 2 * 60 * 60 * 1000).toISOString(),
  };
  await db.query(
    "INSERT INTO conversas(id,funcionario_id,versao,estado,transferencia) VALUES($1,$2,$3,$4,$5)",
    [conversaId, funcionarioId, versaoInicial, estado, transferencia],
  );
  await db.query(
    "INSERT INTO eventos(conversa_id,versao,tipo,dados,ator) VALUES($1,$2,'MensagemRecebida',$3,$4)",
    [
      conversaId,
      versaoInicial,
      { texto: "Preciso falar com alguém.", clienteId: randomUUID() },
      { papel: "funcionario", id: funcionarioId },
    ],
  );
});

test.afterAll(async () => {
  await db.query("DELETE FROM eventos WHERE conversa_id=$1", [conversaId]);
  await db.query("DELETE FROM operacoes WHERE conversa_id=$1", [conversaId]);
  await db.query("DELETE FROM turnos WHERE conversa_id=$1", [conversaId]);
  await db.query("DELETE FROM conversas WHERE id=$1", [conversaId]);
  await db.query("DELETE FROM sessoes WHERE usuario_id=ANY($1::text[])", [
    [funcionarioId, analistaAId, analistaBId],
  ]);
  await db.query("DELETE FROM usuarios WHERE id=ANY($1::text[])", [
    [funcionarioId, analistaAId, analistaBId],
  ]);
  await db.end();
});

test("sessões por papel coexistem e duas tentativas da mesma versão geram um 200 e um 409", async ({
  browser,
}) => {
  const a = await browser.newContext({ extraHTTPHeaders: ipSimulado });
  const b = await browser.newContext({ extraHTTPHeaders: ipSimulado });
  const somenteFuncionario = await browser.newContext({ extraHTTPHeaders: ipSimulado });
  try {
    await entrar(a.request, emailFuncionario, "funcionario", funcionarioId);
    await entrar(a.request, emailA, "analista", analistaAId);
    await entrar(b.request, emailB, "analista", analistaBId);
    await entrar(somenteFuncionario.request, emailFuncionario, "funcionario", funcionarioId);

    expect(
      SessaoSchema.parse(await (await a.request.get("/api/sessao?papel=funcionario")).json())
        .usuario.id,
    ).toBe(funcionarioId);
    expect(
      SessaoSchema.parse(await (await a.request.get("/api/sessao?papel=analista")).json()).usuario
        .id,
    ).toBe(analistaAId);
    expect((await a.request.get("/api/conversa")).status()).toBe(200);
    expect((await b.request.get("/api/conversa")).status()).toBe(401);
    expect((await somenteFuncionario.request.get("/api/console/conversas")).status()).toBe(401);

    const fila = await a.request.get("/api/console/conversas?filtro=fila");
    expect(fila.status()).toBe(200);
    expect(ListaSchema.parse(await fila.json()).conversas).toContainEqual(
      expect.objectContaining({ id: conversaId, versao: versaoInicial }),
    );
    const detalheA = await a.request.get(`/api/console/conversas/${conversaId}`);
    const detalheB = await b.request.get(`/api/console/conversas/${conversaId}`);
    expect(detalheA.status()).toBe(200);
    expect(detalheB.status()).toBe(200);
    expect(DetalheSchema.parse(await detalheA.json()).conversa.versao).toBe(versaoInicial);
    expect(DetalheSchema.parse(await detalheB.json()).conversa.versao).toBe(versaoInicial);

    const assumir = (request: typeof a.request) =>
      request.post(`/api/console/conversas/${conversaId}`, {
        data: { tipo: "assumir", versaoEsperada: versaoInicial },
      });
    const [respostaA, respostaB] = await Promise.all([assumir(a.request), assumir(b.request)]);
    expect([respostaA.status(), respostaB.status()].sort()).toEqual([200, 409]);
    const vencedorId = respostaA.status() === 200 ? analistaAId : analistaBId;
    const vencedor: BrowserContext = respostaA.status() === 200 ? a : b;
    const perdedor: BrowserContext = respostaA.status() === 409 ? a : b;
    const sucesso = DetalheSchema.parse(
      await (respostaA.status() === 200 ? respostaA : respostaB).json(),
    );
    const conflito = ConflitoSchema.parse(
      await (respostaA.status() === 409 ? respostaA : respostaB).json(),
    );
    expect(sucesso.conversa).toMatchObject({
      versao: versaoInicial + 1,
      estado: "analista_atendendo",
      analistaResponsavel: vencedorId,
    });
    expect(conflito.conversa).toMatchObject({
      versao: versaoInicial + 1,
      estado: "analista_atendendo",
      analistaResponsavel: vencedorId,
    });

    const estado = await db.query(
      "SELECT versao,estado->>'analistaResponsavel' AS responsavel FROM conversas WHERE id=$1",
      [conversaId],
    );
    expect(estado.rows[0]).toMatchObject({ versao: versaoInicial + 1, responsavel: vencedorId });
    const eventos = await db.query(
      "SELECT count(*)::int AS total FROM eventos WHERE conversa_id=$1 AND tipo='AtendimentoAssumido'",
      [conversaId],
    );
    expect(eventos.rows[0]?.total).toBe(1);

    const paginaVencedor = await vencedor.newPage();
    await paginaVencedor.goto("/console");
    await paginaVencedor.getByRole("listitem").filter({ hasText: nomeFuncionario }).click();
    await expect(
      paginaVencedor.getByRole("button", { name: "Encerrar atendimento" }),
    ).toBeVisible();
    const paginaPerdedor = await perdedor.newPage();
    await paginaPerdedor.goto("/console");
    await paginaPerdedor.getByRole("listitem").filter({ hasText: nomeFuncionario }).click();
    await expect(
      paginaPerdedor.getByText("Outro analista está atendendo esta conversa."),
    ).toBeVisible();

    const negada = await perdedor.request.post(`/api/console/conversas/${conversaId}`, {
      data: {
        tipo: "mensagem_analista",
        versaoEsperada: versaoInicial + 1,
        texto: "Não sou responsável.",
      },
    });
    expect(negada.status()).toBe(403);
    const mensagem = await vencedor.request.post(`/api/console/conversas/${conversaId}`, {
      data: {
        tipo: "mensagem_analista",
        versaoEsperada: versaoInicial + 1,
        texto: "Vou acompanhar seu caso.",
      },
    });
    expect(mensagem.status()).toBe(200);
    expect(DetalheSchema.parse(await mensagem.json()).conversa.versao).toBe(versaoInicial + 2);
    const visaoFuncionario = await somenteFuncionario.request.get("/api/conversa");
    expect(visaoFuncionario.status()).toBe(200);
    expect(await visaoFuncionario.json()).toMatchObject({
      assistenteOnline: false,
      mensagens: expect.arrayContaining([
        expect.objectContaining({ autor: "analista", texto: "Vou acompanhar seu caso." }),
      ]),
    });

    const devolucao = await vencedor.request.post(`/api/console/conversas/${conversaId}`, {
      data: {
        tipo: "devolver",
        versaoEsperada: versaoInicial + 2,
        nota: "Diagnóstico concluído; o assistente pode continuar.",
      },
    });
    expect(devolucao.status()).toBe(200);
    expect(DetalheSchema.parse(await devolucao.json()).conversa).toMatchObject({
      versao: versaoInicial + 3,
      estado: "agent",
      analistaResponsavel: null,
    });
    expect(await (await somenteFuncionario.request.get("/api/conversa")).json()).toMatchObject({
      assistenteOnline: true,
      mensagens: expect.arrayContaining([
        expect.objectContaining({
          autor: "sistema",
          texto: expect.stringContaining("Diagnóstico concluído"),
        }),
      ]),
    });

    const saidaFuncionario = await a.request.delete("/api/sessao?papel=funcionario");
    expect(saidaFuncionario.status()).toBe(200);
    expect((await a.request.get("/api/sessao?papel=funcionario")).status()).toBe(401);
    expect(
      SessaoSchema.parse(await (await a.request.get("/api/sessao?papel=analista")).json()).usuario
        .id,
    ).toBe(analistaAId);
    expect((await a.request.get("/api/console/conversas?filtro=minhas")).status()).toBe(200);
  } finally {
    await Promise.all([a.close(), b.close(), somenteFuncionario.close()]);
  }
});
