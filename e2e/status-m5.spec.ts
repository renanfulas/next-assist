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
test.use({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.15" } });

const web = new pg.Client({ connectionString: process.env.WEB_DATABASE_URL });
const tickets = new pg.Client({ connectionString: process.env.TICKETS_DATABASE_URL });
const sufixo = randomUUID();
const dono = `m5-status-${sufixo}`;
const analista = `m5-status-analista-${sufixo}`;
const conversa = `m5-status-conversa-${sufixo}`;
const numero = `INC-M5-${sufixo.slice(0, 8)}`;
const primeira = randomUUID();
const segunda = randomUUID();
const email = `${analista}@nexo.local`;

test.beforeAll(async () => {
  await web.connect();
  await tickets.connect();
  await web.query(
    "INSERT INTO usuarios(id,nome,email,area,papel) VALUES($1,'Teste status',$2,'Teste','funcionario'),($3,'Analista status',$4,'Suporte','analista')",
    [dono, `${dono}@nexo.local`, analista, email],
  );
  await web.query(
    "INSERT INTO conversas(id,funcionario_id,versao,estado,chamado_foco) VALUES($1,$2,2,$3,$4)",
    [
      conversa,
      dono,
      {
        conversaId: conversa,
        versao: 2,
        estado: "analista_atendendo",
        funcionarioId: dono,
        analistaResponsavel: analista,
        rascunho: null,
      },
      numero,
    ],
  );
  await tickets.query(
    "INSERT INTO chamados(numero,tipo,dono_id,titulo,descricao,categoria,prioridade,afetados,status,aberto_em,atualizado_em) VALUES($1,'INC',$2,'Teste status M5','Sequência da outbox','Acesso','media','pessoa','aberto',now(),now())",
    [numero, dono],
  );
  for (const [id, sequencia, statusDesejado] of [
    [primeira, 1, "aguardando_analista"],
    [segunda, 2, "em_andamento"],
  ] as const) {
    await web.query(
      "INSERT INTO operacoes(id,conversa_id,tipo,dono_id,payload,status,sequencia) VALUES($1,$2,'sincronizar_status',$3,$4,'pendente',$5)",
      [
        id,
        conversa,
        dono,
        { conversaId: conversa, numeroChamado: numero, sequencia, statusDesejado },
        sequencia,
      ],
    );
  }
});

test.afterAll(async () => {
  await web.query("DELETE FROM eventos WHERE conversa_id=$1", [conversa]);
  await web.query("DELETE FROM operacoes WHERE conversa_id=$1", [conversa]);
  await web.query("DELETE FROM conversas WHERE id=$1", [conversa]);
  await web.query("DELETE FROM sessoes WHERE usuario_id=ANY($1::text[])", [[dono, analista]]);
  await web.query("DELETE FROM usuarios WHERE id=ANY($1::text[])", [[dono, analista]]);
  await tickets.query("DELETE FROM idempotencia WHERE chave=ANY($1::uuid[])", [
    [primeira, segunda],
  ]);
  await tickets.query("DELETE FROM sincronizacoes_status WHERE conversa_id=$1 AND numero=$2", [
    conversa,
    numero,
  ]);
  await tickets.query("DELETE FROM chamados WHERE numero=$1", [numero]);
  await web.end();
  await tickets.end();
});

test("entrega 2 antes de 1, recupera recibo superado e não regride o chamado", async ({
  request,
}) => {
  const token = process.env.TICKETS_SERVICE_TOKEN;
  expect(token).toBeTruthy();
  const aplicada = await request.post(
    `http://localhost:4000/chamados/${numero}/transferir?dono=${dono}`,
    {
      headers: { "X-Service-Token": token ?? "", "Idempotency-Key": segunda },
      data: {
        conversaId: conversa,
        numeroChamado: numero,
        sequencia: 2,
        statusDesejado: "em_andamento",
      },
    },
  );
  expect(aplicada.status()).toBe(200);
  expect((await aplicada.json()).recibo).toMatchObject({
    operacaoId: segunda,
    resultado: "aplicada",
  });
  const login = await request.post("/api/sessao", { data: { email, senha: "demo" } });
  expect(login.status()).toBe(200);
  const detalhe = await request.get(`/api/console/conversas/${conversa}`);
  expect(detalhe.status()).toBe(200);
  const operacoes = await web.query(
    "SELECT id,status,recibo FROM operacoes WHERE conversa_id=$1 ORDER BY sequencia",
    [conversa],
  );
  expect(operacoes.rows).toMatchObject([
    { id: primeira, status: "aplicada", recibo: { resultado: "superada", numeroChamado: numero } },
    { id: segunda, status: "aplicada", recibo: { resultado: "aplicada", numeroChamado: numero } },
  ]);
  const eventos = await web.query(
    "SELECT tipo,dados FROM eventos WHERE conversa_id=$1 AND tipo IN ('ReciboRecebido','StatusChamadoSincronizado')",
    [conversa],
  );
  expect(eventos.rows).toHaveLength(4);
  expect(
    eventos.rows.filter(
      (row: { tipo: string; dados: { recibo?: { resultado?: string } } }) =>
        row.tipo === "StatusChamadoSincronizado" && row.dados.recibo?.resultado === "superada",
    ),
  ).toHaveLength(1);
  await request.get(`/api/console/conversas/${conversa}`);
  expect(
    (
      await web.query(
        "SELECT count(*)::int AS total FROM eventos WHERE conversa_id=$1 AND tipo IN ('ReciboRecebido','StatusChamadoSincronizado')",
        [conversa],
      )
    ).rows[0]?.total,
  ).toBe(4);
  expect(
    (await tickets.query("SELECT status FROM chamados WHERE numero=$1", [numero])).rows[0]?.status,
  ).toBe("em_andamento");
  expect(
    (
      await tickets.query(
        "SELECT ultima_sequencia FROM sincronizacoes_status WHERE conversa_id=$1 AND numero=$2",
        [conversa, numero],
      )
    ).rows[0]?.ultima_sequencia,
  ).toBe(2);
});
