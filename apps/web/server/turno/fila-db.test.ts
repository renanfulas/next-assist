import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import type { EstadoConversa, Entrada } from "@nexo/shared";
import { getWebPool } from "../infra/db";
import type { UsuarioSessao } from "../infra/sessoes";
import { reservarTurno } from "./fila";

try {
  process.loadEnvFile("../../.env");
} catch (error) {
  if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
}

const id = randomUUID();
const userId = `teste-${id}`;
const conversaId = `conversa-${id}`;
const sessaoId = randomUUID();
const usuario: UsuarioSessao = {
  id: userId,
  nome: "Teste",
  email: `${id}@nexo.local`,
  area: "Teste",
  papel: "funcionario",
  nivel: null,
};
const estado: EstadoConversa = {
  conversaId,
  versao: 0,
  estado: "agent",
  funcionarioId: userId,
  analistaResponsavel: null,
  rascunho: null,
};

describe.skipIf(!process.env.WEB_DATABASE_URL)("fila de turnos no PostgreSQL", () => {
  afterAll(async () => {
    const db = getWebPool();
    await db.query("DELETE FROM eventos WHERE conversa_id=$1", [conversaId]);
    await db.query("DELETE FROM operacoes WHERE conversa_id=$1", [conversaId]);
    await db.query("DELETE FROM turnos WHERE conversa_id=$1", [conversaId]);
    await db.query("DELETE FROM conversas WHERE id=$1", [conversaId]);
    await db.query("DELETE FROM sessoes WHERE id=$1", [sessaoId]);
    await db.query("DELETE FROM usuarios WHERE id=$1", [userId]);
  });

  it("deduplica clienteId e conta uma única mensagem", async () => {
    const db = getWebPool();
    await db.query(
      "INSERT INTO usuarios(id,nome,email,area,papel) VALUES($1,$2,$3,$4,'funcionario')",
      [userId, usuario.nome, usuario.email, usuario.area],
    );
    await db.query("INSERT INTO conversas(id,funcionario_id,estado) VALUES($1,$2,$3)", [
      conversaId,
      userId,
      estado,
    ]);
    await db.query(
      "INSERT INTO sessoes(id,usuario_id,criada_em,expira_em) VALUES($1,$2,now(),now()+interval '8 hours')",
      [sessaoId, userId],
    );
    const entrada: Entrada = {
      tipo: "mensagem",
      conversaId,
      clienteId: randomUUID(),
      texto: "VPN falhou",
    };
    const first = await reservarTurno(entrada, usuario, sessaoId);
    const again = await reservarTurno(entrada, usuario, sessaoId);
    expect(first).toMatchObject({ novo: true });
    expect(again).toMatchObject({
      novo: false,
      turnoId: typeof first === "object" ? first.turnoId : "",
    });
    const count = await db.query("SELECT mensagens FROM sessoes WHERE id=$1", [sessaoId]);
    expect(count.rows[0]?.mensagens).toBe(1);
    const outroDono = await reservarTurno(
      { ...entrada, clienteId: randomUUID() },
      { ...usuario, id: "outro" },
      sessaoId,
    );
    expect(outroDono).toBe("nao_encontrada");
  });
});
