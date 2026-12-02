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
test.use({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.13" } });

const web = new pg.Client({ connectionString: process.env.WEB_DATABASE_URL });
const tickets = new pg.Client({ connectionString: process.env.TICKETS_DATABASE_URL });
const suffix = randomUUID();
const dono = `m4-${suffix}`;
const conversa = `conversa-${suffix}`;
const numero = `INC-M4-${suffix.slice(0, 8)}`;
const email = `${suffix}@nexo.local`;

test.beforeAll(async () => {
  await web.connect();
  await tickets.connect();
  await web.query(
    "INSERT INTO usuarios(id,nome,email,area,papel) VALUES($1,'Ana Teste',$2,'Teste','funcionario')",
    [dono, email],
  );
  await web.query("INSERT INTO conversas(id,funcionario_id,estado) VALUES($1,$2,$3)", [
    conversa,
    dono,
    {
      conversaId: conversa,
      versao: 0,
      estado: "agent",
      funcionarioId: dono,
      analistaResponsavel: null,
      rascunho: null,
    },
  ]);
  await web.query(
    "INSERT INTO eventos(conversa_id,versao,tipo,dados,ator) VALUES($1,0,'ConsultaSolicitada',$2,$3)",
    [conversa, { origem: "teste-e2e" }, { papel: "funcionario", id: dono }],
  );
  await tickets.query(
    "INSERT INTO chamados(numero,tipo,dono_id,titulo,descricao,categoria,prioridade,afetados,status,aberto_em,atualizado_em,prazo_resposta_em) VALUES($1,'INC',$2,'Notebook lento','Lentidão após atualização','Hardware','media','pessoa','aberto',now()-interval '14 days',now()-interval '7 days',now()-interval '1 day')",
    [numero, dono],
  );
});

test.afterAll(async () => {
  await web.query("DELETE FROM eventos WHERE conversa_id=$1", [conversa]);
  await web.query("DELETE FROM operacoes WHERE conversa_id=$1", [conversa]);
  await web.query("DELETE FROM turnos WHERE conversa_id=$1", [conversa]);
  await web.query("DELETE FROM conversas WHERE id=$1", [conversa]);
  await web.query("DELETE FROM sessoes WHERE usuario_id=$1", [dono]);
  await web.query("DELETE FROM usuarios WHERE id=$1", [dono]);
  await tickets.query("DELETE FROM atualizacoes WHERE numero=$1", [numero]);
  await tickets.query("DELETE FROM sincronizacoes_status WHERE numero=$1", [numero]);
  await tickets.query("DELETE FROM chamados WHERE numero=$1", [numero]);
  await web.end();
  await tickets.end();
});

test("Ana seleciona chamado vencido, vê N2 e o agent permanece pausado após recarga", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("E-mail corporativo").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill("demo");
  await page.getByRole("button", { name: "Entrar", exact: false }).click();
  await expect(
    page.getByRole("group", { name: "Escolha um chamado para consultar" }),
  ).toBeVisible();
  await page.getByRole("button", { name: new RegExp(numero) }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Atendimento encaminhado à equipe N2" }),
  ).toBeVisible();
  await expect(page.getByRole("region", { name: `Detalhes do chamado ${numero}` })).toContainText(
    "Vencido",
  );
  if (process.env.M4_CAPTURE === "1") {
    await page.screenshot({ path: "test-results/m4-desktop.png", fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: "test-results/m4-mobile.png", fullPage: true });
  }
  const leitura = await page.request.get("/api/conversa");
  expect(leitura.status()).toBe(200);
  const snapshot = await leitura.json();
  expect(snapshot.assistenteOnline).toBe(false);
  expect(snapshot.chamadoSelecionado.numero).toBe(numero);
  expect(snapshot.chamadoSelecionado.encaminhadoN2).toBe(true);
  expect(new Date(snapshot.transferencia.previsaoEm).getTime()).toBeGreaterThan(Date.now());
  expect(new Date(snapshot.chamadoSelecionado.prazoOriginalEm).getTime()).toBeLessThan(Date.now());
  const before = await web.query(
    "SELECT count(*)::int AS total FROM eventos WHERE conversa_id=$1 AND tipo='RespostaPublicada'",
    [conversa],
  );
  const entrada = await page.request.post("/api/entradas", {
    data: {
      tipo: "mensagem",
      conversaId: conversa,
      clienteId: randomUUID(),
      texto: "Ainda estou aguardando.",
    },
  });
  expect(entrada.status()).toBe(202);
  await expect
    .poll(async () =>
      Number(
        (
          await web.query(
            "SELECT count(*)::int AS total FROM turnos WHERE conversa_id=$1 AND status='concluido'",
            [conversa],
          )
        ).rows[0]?.total,
      ),
    )
    .toBe(2);
  const after = await web.query(
    "SELECT count(*)::int AS total FROM eventos WHERE conversa_id=$1 AND tipo='RespostaPublicada'",
    [conversa],
  );
  expect(after.rows[0]?.total).toBe(before.rows[0]?.total);
  const operacoes = await web.query(
    "SELECT tipo,status,sequencia FROM operacoes WHERE conversa_id=$1",
    [conversa],
  );
  expect(operacoes.rows).toMatchObject([
    { tipo: "sincronizar_status", status: "aplicada", sequencia: expect.any(Number) },
  ]);
  expect(
    (await tickets.query("SELECT status FROM chamados WHERE numero=$1", [numero])).rows[0]?.status,
  ).toBe("aguardando_analista");
  await page.reload();
  await expect(
    page.getByRole("status").filter({ hasText: "Atendimento encaminhado à equipe N2" }),
  ).toBeVisible();
});
