import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import pg from "pg";

try {
  process.loadEnvFile(".env");
} catch (error) {
  if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
}

// IP simulado só para não cair no fallback "ip-desconhecido" de ipDoCliente: sem ele, o limite de
// 10 logins/min soma com o de todo outro arquivo e2e rodando na mesma janela de 60s.
test.use({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.10" } });

const web = new pg.Client({ connectionString: process.env.WEB_DATABASE_URL });
const tickets = new pg.Client({ connectionString: process.env.TICKETS_DATABASE_URL });
const suffix = randomUUID();
const dono = `e2e-${suffix}`;
const outro = `e2e-outro-${suffix}`;
const conversa = `conversa-${suffix}`;
const conversaOutro = `conversa-outro-${suffix}`;
const rascunho = `rascunho-${suffix}`;
const email = `${suffix}@nexo.local`;
const outroEmail = `outro-${suffix}@nexo.local`;

test.beforeAll(async () => {
  await web.connect();
  await tickets.connect();
  await web.query(
    "INSERT INTO usuarios(id,nome,email,area,papel) VALUES ($1,'Teste M1',$2,'Teste','funcionario'),($3,'Outro dono',$4,'Teste','funcionario')",
    [dono, email, outro, outroEmail],
  );
  const estado = {
    conversaId: conversa,
    versao: 0,
    estado: "agent",
    funcionarioId: dono,
    analistaResponsavel: null,
    rascunho: {
      id: rascunho,
      revisao: 1,
      campos: {
        tipo: "INC",
        titulo: "VPN smoke",
        descricao: "Erro 809 em teste",
        categoria: "Rede e VPN",
        afetados: "pessoa",
        prioridade: "alta",
        criadoEm: new Date().toISOString(),
      },
    },
  };
  const estadoOutro = {
    conversaId: conversaOutro,
    versao: 0,
    estado: "agent",
    funcionarioId: outro,
    analistaResponsavel: null,
    rascunho: null,
  };
  await web.query("INSERT INTO conversas(id,funcionario_id,estado) VALUES ($1,$2,$3),($4,$5,$6)", [
    conversa,
    dono,
    estado,
    conversaOutro,
    outro,
    estadoOutro,
  ]);
});

test.afterAll(async () => {
  for (const id of [conversa, conversaOutro]) {
    await web.query("DELETE FROM eventos WHERE conversa_id=$1", [id]);
    await web.query("DELETE FROM operacoes WHERE conversa_id=$1", [id]);
    await web.query("DELETE FROM turnos WHERE conversa_id=$1", [id]);
    await web.query("DELETE FROM conversas WHERE id=$1", [id]);
  }
  await web.query("DELETE FROM sessoes WHERE usuario_id IN ($1,$2)", [dono, outro]);
  await web.query("DELETE FROM usuarios WHERE id IN ($1,$2)", [dono, outro]);
  const rows = await tickets.query("SELECT numero FROM chamados WHERE dono_id=$1", [dono]);
  await tickets.query("DELETE FROM idempotencia WHERE dono_id=$1", [dono]);
  for (const row of rows.rows) {
    await tickets.query("DELETE FROM atualizacoes WHERE numero=$1", [row.numero]);
    await tickets.query("DELETE FROM chamados WHERE numero=$1", [row.numero]);
  }
  await web.end();
  await tickets.end();
});

test("confirmação duplicada produz um INC e recupera o recibo após reload", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("E-mail corporativo").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill("demo");
  await page.getByRole("button", { name: "Entrar", exact: false }).click();
  await expect(page.getByText(email)).toBeVisible();
  await expect(page.getByRole("heading", { name: "VPN smoke" })).toBeVisible();
  await page.getByRole("button", { name: /^Confirmar/ }).click();
  const second = await page.request.post("/api/entradas", {
    data: {
      tipo: "confirmar_rascunho",
      conversaId: conversa,
      clienteId: randomUUID(),
      rascunhoId: rascunho,
      revisao: 1,
    },
  });
  expect(second.status()).toBe(202);
  await expect(page.getByText(/Chamado INC-\d+ criado/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Chamado INC-\d+ criado/)).toBeVisible();
  const operations = await web.query("SELECT recibo FROM operacoes WHERE conversa_id=$1", [
    conversa,
  ]);
  expect(operations.rowCount).toBe(1);
  const registros = await web.query(
    "SELECT count(*)::int AS total FROM eventos WHERE conversa_id=$1 AND tipo='DecisaoRegistrada'",
    [conversa],
  );
  expect(registros.rows[0]?.total).toBe(2);
  const sucessos = await web.query(
    "SELECT count(*)::int AS total FROM eventos WHERE conversa_id=$1 AND tipo='RespostaPublicada' AND dados->>'texto' LIKE 'Chamado INC-% confirmado pelo serviço%'",
    [conversa],
  );
  expect(sucessos.rows[0]?.total).toBe(1);
  const chamados = await tickets.query("SELECT numero FROM chamados WHERE dono_id=$1", [dono]);
  expect(chamados.rowCount).toBe(1);
  expect(operations.rows[0]?.recibo?.numeroChamado).toBe(chamados.rows[0]?.numero);
  const decisao = await web.query(
    "SELECT dados->'registro'->>'turnoId' AS turno_id FROM eventos WHERE conversa_id=$1 AND tipo='DecisaoRegistrada' AND dados->'registro'->'decidiu'->>'acao'='confirmar' LIMIT 1",
    [conversa],
  );
  expect(decisao.rowCount).toBe(1);
  const replay = await page.request.get(
    `/api/decisoes/${encodeURIComponent(decisao.rows[0]?.turno_id)}/replay`,
  );
  expect(replay.status()).toBe(200);
  expect((await replay.json()).status).toBe("igual");
  await page.getByRole("button", { name: "Por quê?" }).first().click();
  await page.getByRole("button", { name: "Raio-X" }).click();
  await expect(page.getByRole("region", { name: "Resultado do serviço" })).toContainText(
    chamados.rows[0]?.numero,
  );
});

test("outra sessão não lê nem confirma a conversa", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("E-mail corporativo").fill(outroEmail);
  await page.getByLabel("Senha", { exact: true }).fill("demo");
  await page.getByRole("button", { name: "Entrar", exact: false }).click();
  await expect(page.getByText(outroEmail)).toBeVisible();
  const leitura = await page.request.get(
    `/api/conversa?conversaId=${encodeURIComponent(conversa)}`,
  );
  expect(leitura.status()).toBe(200);
  expect((await leitura.json()).conversaId).toBe(conversaOutro);
  const escrita = await page.request.post("/api/entradas", {
    data: {
      tipo: "confirmar_rascunho",
      conversaId: conversa,
      clienteId: randomUUID(),
      rascunhoId: rascunho,
      revisao: 1,
    },
  });
  expect(escrita.status()).toBe(404);
});
