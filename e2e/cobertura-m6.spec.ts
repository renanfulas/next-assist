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
test.use({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.11" } });

const web = new pg.Client({ connectionString: process.env.WEB_DATABASE_URL });
const tickets = new pg.Client({ connectionString: process.env.TICKETS_DATABASE_URL });
const casos = [
  {
    id: "complemento",
    status: "aberto",
    dias: 0,
    acaoAlvo: "atualizar_chamado",
    tipo: "Atualização",
    resultado: "atualizado",
  },
  {
    id: "reabertura",
    status: "resolvido",
    dias: 4,
    acaoAlvo: "reabrir_chamado",
    tipo: "Reabertura",
    resultado: "reaberto",
  },
  {
    id: "fora-janela",
    status: "resolvido",
    dias: 9,
    acaoAlvo: "criar_chamado",
    tipo: "Novo chamado",
    resultado: "criado",
  },
] as const;
const sufixo = randomUUID();
const dados = casos.map((caso) => ({
  ...caso,
  dono: `m6-${caso.id}-${sufixo}`,
  conversa: `m6-conversa-${caso.id}-${sufixo}`,
  numero: `INC-M6-${caso.id}-${sufixo.slice(0, 8)}`,
  rascunho: randomUUID(),
  email: `m6-${caso.id}-${sufixo}@nexo.local`,
}));

test.beforeAll(async () => {
  await web.connect();
  await tickets.connect();
  for (const caso of dados) {
    await web.query(
      "INSERT INTO usuarios(id,nome,email,area,papel) VALUES($1,'Carla M6',$2,'Teste','funcionario')",
      [caso.dono, caso.email],
    );
    const campos = {
      tipo: "INC",
      titulo: "Acesso ao SAP bloqueado",
      descricao: `O problema voltou; ${caso.id}`,
      categoria: "Acesso",
      afetados: "pessoa",
      prioridade: "media",
      acaoAlvo: caso.acaoAlvo,
      numeroChamadoAlvo: caso.numero,
      criadoEm: new Date().toISOString(),
    };
    const estado = {
      conversaId: caso.conversa,
      versao: 0,
      estado: "agent",
      funcionarioId: caso.dono,
      analistaResponsavel: null,
      rascunho: { id: caso.rascunho, revisao: 1, campos },
    };
    await web.query(
      "INSERT INTO conversas(id,funcionario_id,estado,chamado_foco) VALUES($1,$2,$3,$4)",
      [caso.conversa, caso.dono, estado, caso.numero],
    );
    await tickets.query(
      "INSERT INTO chamados(numero,tipo,dono_id,titulo,descricao,categoria,prioridade,afetados,status,aberto_em,atualizado_em,resolvido_em,prazo_resposta_em) VALUES($1,'INC',$2,'Acesso ao SAP bloqueado','Não consigo acessar o SAP','Acesso','media','pessoa',$3,now()-interval '14 days',now()-($4::int * interval '1 day'),CASE WHEN $3='resolvido' THEN now()-($4::int * interval '1 day') ELSE NULL END,now()+interval '2 days')",
      [caso.numero, caso.dono, caso.status, caso.dias],
    );
  }
});

test.afterAll(async () => {
  for (const caso of dados) {
    await web.query("DELETE FROM eventos WHERE conversa_id=$1", [caso.conversa]);
    await web.query("DELETE FROM operacoes WHERE conversa_id=$1", [caso.conversa]);
    await web.query("DELETE FROM turnos WHERE conversa_id=$1", [caso.conversa]);
    await web.query("DELETE FROM conversas WHERE id=$1", [caso.conversa]);
    await web.query("DELETE FROM sessoes WHERE usuario_id=$1", [caso.dono]);
    await web.query("DELETE FROM usuarios WHERE id=$1", [caso.dono]);
    const numeros = (
      await tickets.query("SELECT numero FROM chamados WHERE dono_id=$1", [caso.dono])
    ).rows;
    await tickets.query("DELETE FROM idempotencia WHERE dono_id=$1", [caso.dono]);
    for (const row of numeros) {
      await tickets.query("DELETE FROM atualizacoes WHERE numero=$1", [row.numero]);
      await tickets.query("DELETE FROM sincronizacoes_status WHERE numero=$1", [row.numero]);
      await tickets.query("DELETE FROM chamados WHERE numero=$1", [row.numero]);
    }
  }
  await web.end();
  await tickets.end();
});

for (const caso of dados) {
  test(`${caso.id}: revisão visível, recibo e efeito único no legado`, async ({ page }) => {
    await page.goto("/");
    await page.getByLabel("E-mail corporativo").fill(caso.email);
    await page.getByLabel("Senha", { exact: true }).fill("demo");
    await page.getByRole("button", { name: "Entrar", exact: false }).click();
    const cartao = page.getByRole("region", {
      name:
        caso.tipo === "Atualização"
          ? "Rascunho de atualização"
          : caso.tipo === "Reabertura"
            ? "Rascunho de reabertura"
            : "Rascunho de chamado",
    });
    await expect(cartao).toBeVisible();
    await expect(cartao).toContainText(caso.tipo);
    await cartao.getByRole("button", { name: "Confirmar" }).click();
    await expect(cartao.getByRole("status")).toContainText(
      new RegExp(`Chamado INC-.* ${caso.resultado}`),
    );
    await page.reload();
    await expect(
      page
        .getByRole("region", {
          name:
            caso.tipo === "Atualização"
              ? "Rascunho de atualização"
              : caso.tipo === "Reabertura"
                ? "Rascunho de reabertura"
                : "Rascunho de chamado",
        })
        .getByRole("status"),
    ).toContainText(caso.resultado);
    const operacoes = await web.query(
      "SELECT tipo,status,recibo FROM operacoes WHERE conversa_id=$1",
      [caso.conversa],
    );
    expect(operacoes.rows).toHaveLength(1);
    expect(operacoes.rows[0]).toMatchObject({
      tipo: caso.acaoAlvo,
      status: "aplicada",
      recibo: { numeroChamado: expect.any(String) },
    });
    const linhas = await tickets.query("SELECT numero,status FROM chamados WHERE dono_id=$1", [
      caso.dono,
    ]);
    expect(linhas.rowCount).toBe(caso.id === "fora-janela" ? 2 : 1);
    if (caso.id === "reabertura")
      expect(linhas.rows[0]).toMatchObject({ numero: caso.numero, status: "aberto" });
    if (caso.id === "complemento")
      expect(
        (
          await tickets.query("SELECT count(*)::int AS total FROM atualizacoes WHERE numero=$1", [
            caso.numero,
          ])
        ).rows[0]?.total,
      ).toBe(1);
    if (caso.id === "fora-janela")
      expect(
        (await tickets.query("SELECT status FROM chamados WHERE numero=$1", [caso.numero])).rows[0]
          ?.status,
      ).toBe("resolvido");
    const registro = await web.query(
      "SELECT dados->'registro'->>'turnoId' AS turno_id FROM eventos WHERE conversa_id=$1 AND tipo='DecisaoRegistrada' AND dados->'registro'->'decidiu'->>'acao'='confirmar' LIMIT 1",
      [caso.conversa],
    );
    expect(registro.rowCount).toBe(1);
    const replay = await page.request.get(
      `/api/decisoes/${encodeURIComponent(registro.rows[0]?.turno_id)}/replay`,
    );
    expect(replay.status()).toBe(200);
    expect((await replay.json()).status).toBe("igual");
  });
}
