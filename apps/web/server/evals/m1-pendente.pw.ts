import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import pg from "pg";

try {
  process.loadEnvFile(".env");
} catch (error) {
  if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
}

test("confirmação pendente bloqueia edição e segunda criação até retomar o recibo", async ({
  page,
  request,
}) => {
  if (!process.env.WEB_DATABASE_URL || !process.env.TICKETS_DATABASE_URL)
    throw new Error("Configure os dois bancos para o E2E.");
  const web = new pg.Pool({ connectionString: process.env.WEB_DATABASE_URL, max: 2 });
  const tickets = new pg.Pool({ connectionString: process.env.TICKETS_DATABASE_URL, max: 2 });
  const suffix = randomUUID();
  const donoId = `e2e-pendente-${suffix}`;
  const conversaId = `conversa-${donoId}`;
  const rascunhoId = `rascunho-${donoId}`;
  const email = `${suffix}@nexo.local`;
  const titulo = `VPN pendente ${suffix}`;
  let criouUsuario = false;
  try {
    await web.query(
      "INSERT INTO usuarios(id,nome,email,area,papel) VALUES($1,'Teste pendente',$2,'Teste','funcionario')",
      [donoId, email],
    );
    criouUsuario = true;
    const estado = {
      conversaId,
      versao: 0,
      estado: "agent",
      funcionarioId: donoId,
      analistaResponsavel: null,
      rascunho: {
        id: rascunhoId,
        revisao: 1,
        campos: {
          tipo: "INC",
          titulo,
          descricao: "VPN erro 809 no Windows 11",
          categoria: "Rede e VPN",
          afetados: "pessoa",
          prioridade: "alta",
          impacto: "pessoa",
          urgencia: "parado",
          criadoEm: new Date().toISOString(),
        },
      },
    };
    await web.query("INSERT INTO conversas(id,funcionario_id,estado) VALUES($1,$2,$3)", [
      conversaId,
      donoId,
      estado,
    ]);

    await page.goto("/");
    await page.getByLabel("E-mail corporativo").fill(email);
    await page.getByLabel("Senha", { exact: true }).fill("demo");
    await page.getByRole("button", { name: "Entrar", exact: false }).click();
    await expect(page.getByRole("heading", { name: titulo })).toBeVisible();
    await page.getByRole("button", { name: /^Confirmar/ }).click();

    await expect
      .poll(async () => {
        const result = await web.query(
          "SELECT id,status,rascunho_id,revisao FROM operacoes WHERE conversa_id=$1",
          [conversaId],
        );
        return result.rows.length === 1 ? result.rows[0] : null;
      })
      .toMatchObject({ status: "pendente", rascunho_id: rascunhoId, revisao: 1 });
    const operacaoInicial = await web.query("SELECT id FROM operacoes WHERE conversa_id=$1", [
      conversaId,
    ]);
    const chaveInicial = operacaoInicial.rows[0]?.id as string;
    expect(chaveInicial).toMatch(/^[0-9a-f-]{36}$/);

    const editar = await page.request.post("/api/entradas", {
      data: {
        tipo: "editar_rascunho",
        conversaId,
        clienteId: randomUUID(),
        rascunhoId,
        revisaoEsperada: 1,
        campos: { titulo: `${titulo} editado` },
      },
    });
    expect([202, 409, 423]).toContain(editar.status());
    if (editar.status() === 202) {
      const turnoId = (await editar.json()).turnoId as string;
      await expect
        .poll(
          async () =>
            (await web.query("SELECT status FROM turnos WHERE id=$1", [turnoId])).rows[0]?.status,
        )
        .toBe("concluido");
    }
    const confirmarNova = await page.request.post("/api/entradas", {
      data: {
        tipo: "confirmar_rascunho",
        conversaId,
        clienteId: randomUUID(),
        rascunhoId,
        revisao: 2,
      },
    });
    expect([202, 409, 423]).toContain(confirmarNova.status());
    if (confirmarNova.status() === 202) {
      const turnoId = (await confirmarNova.json()).turnoId as string;
      await expect
        .poll(
          async () =>
            (await web.query("SELECT status FROM turnos WHERE id=$1", [turnoId])).rows[0]?.status,
        )
        .toBe("concluido");
    }
    const antesRetomada = await web.query("SELECT estado FROM conversas WHERE id=$1", [conversaId]);
    const revisaoAntes = antesRetomada.rows[0]?.estado?.rascunho?.revisao;
    const opAntes = await web.query("SELECT id FROM operacoes WHERE conversa_id=$1", [conversaId]);
    const operacoesAntes = opAntes.rows.map((row) => row.id);

    expect((await request.post("http://127.0.0.1:4102/__control/online")).status()).toBe(200);
    await expect
      .poll(
        async () => {
          await page.request.get("/api/conversa");
          const result = await web.query("SELECT status FROM operacoes WHERE id=$1", [
            chaveInicial,
          ]);
          return result.rows[0]?.status;
        },
        { timeout: 20_000 },
      )
      .toBe("aplicada");
    const ops = await web.query("SELECT id,recibo FROM operacoes WHERE conversa_id=$1", [
      conversaId,
    ]);
    expect(revisaoAntes).toBe(1);
    expect(operacoesAntes).toEqual([chaveInicial]);
    expect(ops.rowCount).toBe(1);
    const chamados = await tickets.query("SELECT numero FROM chamados WHERE dono_id=$1", [donoId]);
    expect(chamados.rowCount).toBe(1);
    expect(ops.rows[0]?.recibo?.numeroChamado).toBe(chamados.rows[0]?.numero);
  } finally {
    await request.post("http://127.0.0.1:4102/__control/online").catch(() => undefined);
    let reconciliado = !criouUsuario;
    if (criouUsuario) {
      try {
        await expect
          .poll(
            async () => {
              await page.request.get("/api/conversa").catch(() => undefined);
              const result = await web.query(
                "SELECT (SELECT count(*) FROM operacoes WHERE conversa_id=$1 AND status='pendente')::int + (SELECT count(*) FROM turnos WHERE conversa_id=$1 AND status='pendente')::int AS total",
                [conversaId],
              );
              return result.rows[0]?.total;
            },
            { timeout: 30_000 },
          )
          .toBe(0);
        reconciliado = true;
      } catch {
        // Preserva somente a fixture deste teste se um efeito ainda puder chegar do legado.
      }
    }
    if (criouUsuario && reconciliado) {
      await web.query("DELETE FROM eventos WHERE conversa_id=$1", [conversaId]);
      await web.query("DELETE FROM operacoes WHERE conversa_id=$1", [conversaId]);
      await web.query("DELETE FROM turnos WHERE conversa_id=$1", [conversaId]);
      await web.query("DELETE FROM conversas WHERE id=$1", [conversaId]);
      await web.query("DELETE FROM sessoes WHERE usuario_id=$1", [donoId]);
      await web.query("DELETE FROM usuarios WHERE id=$1", [donoId]);
    }
    if (reconciliado) {
      const chamados = await tickets.query("SELECT numero FROM chamados WHERE dono_id=$1", [
        donoId,
      ]);
      await tickets.query("DELETE FROM idempotencia WHERE dono_id=$1", [donoId]);
      for (const row of chamados.rows) {
        await tickets.query("DELETE FROM atualizacoes WHERE numero=$1", [row.numero]);
        await tickets.query("DELETE FROM chamados WHERE numero=$1 AND dono_id=$2", [
          row.numero,
          donoId,
        ]);
      }
    }
    await web.end();
    await tickets.end();
  }
});
