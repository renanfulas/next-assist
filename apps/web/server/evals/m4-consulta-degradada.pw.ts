import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import pg from "pg";

try {
  process.loadEnvFile(".env");
} catch (error) {
  if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
}

const web = new pg.Client({ connectionString: process.env.WEB_DATABASE_URL });
const tickets = new pg.Client({ connectionString: process.env.TICKETS_DATABASE_URL });
const suffix = randomUUID();
const dono = `m4-cache-${suffix}`;
const conversa = `conversa-${suffix}`;
const numero = `INC-CACHE-${suffix.slice(0, 8)}`;
const email = `${suffix}@nexo.local`;

test.beforeAll(async () => {
  await web.connect();
  await tickets.connect();
  await web.query(
    "INSERT INTO usuarios(id,nome,email,area,papel) VALUES($1,'Ana Cache',$2,'Teste','funcionario')",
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
    "INSERT INTO chamados(numero,tipo,dono_id,titulo,descricao,categoria,prioridade,afetados,status,aberto_em,atualizado_em,prazo_resposta_em) VALUES($1,'INC',$2,'Acesso lento','Consulta degradada','Acesso','alta','pessoa','aberto',now()-interval '5 days',now()-interval '1 day',now()-interval '1 day')",
    [numero, dono],
  );
});

test.afterAll(async () => {
  await web.query("DELETE FROM eventos WHERE conversa_id=$1", [conversa]);
  await web.query("DELETE FROM turnos WHERE conversa_id=$1", [conversa]);
  await web.query("DELETE FROM conversas WHERE id=$1", [conversa]);
  await web.query("DELETE FROM sessoes WHERE usuario_id=$1", [dono]);
  await web.query("DELETE FROM usuarios WHERE id=$1", [dono]);
  await tickets.query("DELETE FROM chamados WHERE numero=$1", [numero]);
  await web.end();
  await tickets.end();
});

test("identifica dados anteriores e impede encaminhamento automático sem leitura atual", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("E-mail corporativo").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill("demo");
  await page.getByRole("button", { name: "Entrar", exact: false }).click();
  await expect(
    page.getByRole("group", { name: "Escolha um chamado para consultar" }),
  ).toBeVisible();
  const primeira = await page.request.get("/api/conversa");
  expect(primeira.status()).toBe(200);
  const atual = await primeira.json();
  expect(atual.consulta.origem).toBe("atual");
  expect(atual.consulta.chamados.map((item: { numero: string }) => item.numero)).toContain(numero);
  expect((await page.request.post("http://127.0.0.1:4104/__control/reads-offline")).ok()).toBe(
    true,
  );
  await page.waitForTimeout(1200);
  const segunda = await page.request.get("/api/conversa");
  const antiga = await segunda.json();
  expect(antiga.consulta.origem).toBe("cache");
  expect(new Date(antiga.consulta.atualizadoEm).getTime()).toBeLessThan(Date.now() - 1000);
  await page.reload();
  await expect(page.getByText(/O status pode ter mudado/)).toBeVisible();
  await page.getByRole("button", { name: new RegExp(numero) }).click();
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
    .toBe(1);
  const estado = await web.query(
    "SELECT estado,chamado_foco,transferencia FROM conversas WHERE id=$1",
    [conversa],
  );
  expect(estado.rows[0]?.estado.estado).toBe("agent");
  expect(estado.rows[0]?.transferencia).toBeNull();
  expect(estado.rows[0]?.chamado_foco).toBeNull();
  await expect(page.getByText(/Aguarde a confirmação do serviço/)).toBeVisible();
});
