import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";

process.loadEnvFile(".env");
const web = new pg.Client({ connectionString: process.env.WEB_DATABASE_URL });
const tickets = new pg.Client({ connectionString: process.env.TICKETS_DATABASE_URL });
const suffix = randomUUID();
const userId = `smoke-${suffix}`;
const conversaId = `conversa-${suffix}`;
const rascunhoId = `rascunho-${suffix}`;
const email = `${suffix}@nexo.local`;
const api = process.env.WEB_BASE_URL ?? "http://localhost:3000";
let numero = null;

async function json(path, init = {}) {
  const response = await fetch(new URL(path, api), init);
  const body = await response.json();
  return { response, body };
}

await web.connect();
await tickets.connect();
try {
  await web.query(
    "INSERT INTO usuarios(id,nome,email,area,papel) VALUES ($1,'Teste M1',$2,'Teste','funcionario')",
    [userId, email],
  );
  const estado = {
    conversaId,
    versao: 0,
    estado: "agent",
    funcionarioId: userId,
    analistaResponsavel: null,
    rascunho: {
      id: rascunhoId,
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
  await web.query("INSERT INTO conversas(id,funcionario_id,estado) VALUES($1,$2,$3)", [
    conversaId,
    userId,
    estado,
  ]);
  const login = await json("/api/sessao", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, senha: "demo" }),
  });
  assert.equal(login.response.status, 200);
  const cookie = login.response.headers.get("set-cookie")?.split(";")[0];
  assert.ok(cookie);
  const headers = { Cookie: cookie, "Content-Type": "application/json" };
  const before = await json("/api/conversa", { headers });
  assert.equal(before.response.status, 200);
  assert.equal(before.body.rascunho.revisao, 1);
  const entradas = [randomUUID(), randomUUID()].map((clienteId) => ({
    tipo: "confirmar_rascunho",
    conversaId,
    clienteId,
    rascunhoId,
    revisao: 1,
  }));
  const accepted = await Promise.all(
    entradas.map((entrada) =>
      json("/api/entradas", { method: "POST", headers, body: JSON.stringify(entrada) }),
    ),
  );
  accepted.forEach((item) => assert.equal(item.response.status, 202));
  let snapshot;
  for (let attempt = 0; attempt < 40; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    snapshot = (await json("/api/conversa", { headers })).body;
    if (snapshot.rascunho?.estado === "enviado") break;
  }
  assert.equal(snapshot?.rascunho?.estado, "enviado", "Recibo não chegou à conversa.");
  numero = snapshot.rascunho.numeroChamado;
  assert.match(numero, /^INC-/);
  const operations = await web.query("SELECT id,recibo FROM operacoes WHERE conversa_id=$1", [
    conversaId,
  ]);
  assert.equal(operations.rowCount, 1, "Duas confirmações criaram mais de uma operação.");
  assert.equal(operations.rows[0]?.recibo?.numeroChamado, numero);
  const created = await tickets.query("SELECT numero FROM chamados WHERE dono_id=$1", [userId]);
  assert.deepEqual(
    created.rows.map((row) => row.numero),
    [numero],
  );
  console.log(
    JSON.stringify({
      resultado: "aprovado",
      turnos: accepted.map((item) => item.body.turnoId),
      operacoes: operations.rowCount,
      chamados: created.rowCount,
      numero,
    }),
  );
} finally {
  await web.query("DELETE FROM eventos WHERE conversa_id=$1", [conversaId]);
  await web.query("DELETE FROM operacoes WHERE conversa_id=$1", [conversaId]);
  await web.query("DELETE FROM turnos WHERE conversa_id=$1", [conversaId]);
  await web.query("DELETE FROM conversas WHERE id=$1", [conversaId]);
  await web.query("DELETE FROM sessoes WHERE usuario_id=$1", [userId]);
  await web.query("DELETE FROM usuarios WHERE id=$1", [userId]);
  const created = await tickets.query("SELECT numero FROM chamados WHERE dono_id=$1", [userId]);
  await tickets.query("DELETE FROM idempotencia WHERE dono_id=$1", [userId]);
  for (const row of created.rows) {
    await tickets.query("DELETE FROM atualizacoes WHERE numero=$1", [row.numero]);
    await tickets.query("DELETE FROM chamados WHERE numero=$1", [row.numero]);
  }
  await web.end();
  await tickets.end();
}
