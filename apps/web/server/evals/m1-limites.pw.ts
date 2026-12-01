import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";

try {
  process.loadEnvFile(".env");
} catch (error) {
  if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
}

const suffix = randomUUID();
const ids = {
  dono: `e2e-limites-dono-${suffix}`,
  outro: `e2e-limites-outro-${suffix}`,
  incompleto: `e2e-limites-incompleto-${suffix}`,
};
const conversas = Object.fromEntries(
  Object.entries(ids).map(([key, id]) => [key, `conversa-${id}`]),
) as Record<keyof typeof ids, string>;
const emails = Object.fromEntries(
  Object.entries(ids).map(([key]) => [key, `${key}-${suffix}@nexo.local`]),
) as Record<keyof typeof ids, string>;
const rascunhoDono = `rascunho-dono-${suffix}`;
const rascunhoIncompleto = `rascunho-incompleto-${suffix}`;
const web = new pg.Pool({ connectionString: process.env.WEB_DATABASE_URL, max: 2 });
const tickets = new pg.Pool({ connectionString: process.env.TICKETS_DATABASE_URL, max: 2 });
const serviceToken = process.env.TICKETS_SERVICE_TOKEN;

function estado(
  usuario: keyof typeof ids,
  rascunho: { id: string; revisao: number; campos: Record<string, unknown> } | null,
) {
  return {
    conversaId: conversas[usuario],
    versao: 0,
    estado: "agent",
    funcionarioId: ids[usuario],
    analistaResponsavel: null,
    rascunho,
  };
}

async function entrar(page: Page, email: string) {
  await page.goto("/");
  await page.getByLabel("E-mail corporativo").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill("demo");
  await page.getByRole("button", { name: "Entrar", exact: false }).click();
  await expect(page.getByText(email)).toBeVisible();
}

async function aguardarTurno(turnoId: string) {
  await expect
    .poll(
      async () => {
        const result = await web.query("SELECT status FROM turnos WHERE id=$1", [turnoId]);
        return result.rows[0]?.status;
      },
      { timeout: 15_000 },
    )
    .toBe("concluido");
}

test.beforeAll(async () => {
  if (!process.env.WEB_DATABASE_URL || !process.env.TICKETS_DATABASE_URL || !serviceToken)
    throw new Error("Configure os dois bancos e TICKETS_SERVICE_TOKEN antes do E2E.");
  for (const key of Object.keys(ids) as Array<keyof typeof ids>) {
    await web.query(
      "INSERT INTO usuarios(id,nome,email,area,papel) VALUES($1,$2,$3,'Teste','funcionario')",
      [ids[key], `Teste ${key}`, emails[key]],
    );
  }
  const completo = {
    id: rascunhoDono,
    revisao: 2,
    campos: {
      tipo: "INC",
      titulo: `VPN limite ${suffix}`,
      descricao: "VPN falha no Windows 11",
      categoria: "Rede e VPN",
      afetados: "pessoa",
      prioridade: "alta",
      impacto: "pessoa",
      urgencia: "parado",
      criadoEm: new Date().toISOString(),
    },
  };
  const incompleto = {
    id: rascunhoIncompleto,
    revisao: 1,
    campos: {
      tipo: "INC",
      titulo: `VPN sem afetados ${suffix}`,
      descricao: "VPN falha",
      categoria: "Rede e VPN",
      prioridade: null,
      criadoEm: new Date().toISOString(),
    },
  };
  for (const [key, draft] of [
    ["dono", completo],
    ["outro", null],
    ["incompleto", incompleto],
  ] as const) {
    await web.query("INSERT INTO conversas(id,funcionario_id,estado) VALUES($1,$2,$3)", [
      conversas[key],
      ids[key],
      estado(key, draft),
    ]);
  }
});

test.afterAll(async () => {
  try {
    for (const conversaId of Object.values(conversas)) {
      await web.query("DELETE FROM eventos WHERE conversa_id=$1", [conversaId]);
      await web.query("DELETE FROM operacoes WHERE conversa_id=$1", [conversaId]);
      await web.query("DELETE FROM turnos WHERE conversa_id=$1", [conversaId]);
      await web.query("DELETE FROM conversas WHERE id=$1", [conversaId]);
    }
    await web.query("DELETE FROM sessoes WHERE usuario_id = ANY($1::text[])", [Object.values(ids)]);
    await web.query("DELETE FROM usuarios WHERE id = ANY($1::text[])", [Object.values(ids)]);
    const created = await tickets.query("SELECT numero FROM chamados WHERE dono_id=$1", [ids.dono]);
    await tickets.query("DELETE FROM idempotencia WHERE dono_id=$1", [ids.dono]);
    for (const row of created.rows) {
      await tickets.query("DELETE FROM atualizacoes WHERE numero=$1", [row.numero]);
      await tickets.query("DELETE FROM chamados WHERE numero=$1 AND dono_id=$2", [
        row.numero,
        ids.dono,
      ]);
    }
  } finally {
    await web.end();
    await tickets.end();
  }
});

test("revisão obsoleta não autoriza operação", async ({ page }) => {
  await entrar(page, emails.dono);
  await expect(page.getByRole("heading", { name: `VPN limite ${suffix}` })).toBeVisible();
  const accepted = await page.request.post("/api/entradas", {
    data: {
      tipo: "confirmar_rascunho",
      conversaId: conversas.dono,
      clienteId: randomUUID(),
      rascunhoId: rascunhoDono,
      revisao: 1,
    },
  });
  expect(accepted.status()).toBe(202);
  await aguardarTurno((await accepted.json()).turnoId);
  const count = await web.query(
    "SELECT count(*)::int AS total FROM operacoes WHERE conversa_id=$1",
    [conversas.dono],
  );
  expect(count.rows[0]?.total).toBe(0);
  const snapshot = await page.request.get("/api/conversa");
  expect((await snapshot.json()).rascunho.revisao).toBe(2);
});

test("rascunho incompleto não chega ao legado", async ({ page }) => {
  await entrar(page, emails.incompleto);
  const accepted = await page.request.post("/api/entradas", {
    data: {
      tipo: "confirmar_rascunho",
      conversaId: conversas.incompleto,
      clienteId: randomUUID(),
      rascunhoId: rascunhoIncompleto,
      revisao: 1,
    },
  });
  expect(accepted.status()).toBe(202);
  await aguardarTurno((await accepted.json()).turnoId);
  const count = await web.query(
    "SELECT count(*)::int AS total FROM operacoes WHERE conversa_id=$1",
    [conversas.incompleto],
  );
  expect(count.rows[0]?.total).toBe(0);
  const legacy = await tickets.query(
    "SELECT count(*)::int AS total FROM chamados WHERE dono_id=$1",
    [ids.incompleto],
  );
  expect(legacy.rows[0]?.total).toBe(0);
});

test("outro dono não acessa conversa nem reaproveita chave idempotente", async ({
  page,
  request,
}) => {
  await entrar(page, emails.outro);
  const leitura = await page.request.get(
    `/api/conversa?conversaId=${encodeURIComponent(conversas.dono)}`,
  );
  expect(leitura.status()).toBe(200);
  expect((await leitura.json()).conversaId).toBe(conversas.outro);
  const tentativa = await page.request.post("/api/entradas", {
    data: {
      tipo: "confirmar_rascunho",
      conversaId: conversas.dono,
      clienteId: randomUUID(),
      rascunhoId: rascunhoDono,
      revisao: 2,
    },
  });
  expect(tentativa.status()).toBe(404);

  const chave = randomUUID();
  const body = {
    tipo: "INC",
    donoId: ids.dono,
    titulo: `Isolamento ${suffix}`,
    descricao: "Teste de chave",
    categoria: "Rede e VPN",
    prioridade: "alta",
    afetados: "pessoa",
  };
  const serviceHeaders = { "X-Service-Token": serviceToken!, "Idempotency-Key": chave };
  let created = await request.post("http://localhost:4000/chamados", {
    headers: serviceHeaders,
    data: body,
  });
  if (created.status() === 503)
    created = await request.post("http://localhost:4000/chamados", {
      headers: serviceHeaders,
      data: body,
    });
  expect([200, 201]).toContain(created.status());
  const numero = (await created.json()).recibo.numeroChamado as string;
  expect(numero).toMatch(/^INC-/);

  const otherRead = await request.get(
    `http://localhost:4000/chamados/${numero}?dono=${encodeURIComponent(ids.outro)}`,
    { headers: { "X-Service-Token": serviceToken! } },
  );
  expect(otherRead.status()).toBe(404);
  const otherKey = await request.post("http://localhost:4000/chamados", {
    headers: serviceHeaders,
    data: { ...body, donoId: ids.outro },
  });
  expect(otherKey.status()).toBe(409);
  const otherPatch = await request.patch(
    `http://localhost:4000/chamados/${numero}?dono=${encodeURIComponent(ids.outro)}`,
    { headers: serviceHeaders, data: { texto: "Tentar alterar" } },
  );
  expect(otherPatch.status()).toBe(404);
  const rows = await tickets.query("SELECT dono_id FROM chamados WHERE numero=$1", [numero]);
  expect(rows.rows).toEqual([{ dono_id: ids.dono }]);
});
