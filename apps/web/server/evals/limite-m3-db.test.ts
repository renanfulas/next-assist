import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { z } from "zod";
import type { Entrada, EstadoConversa } from "@nexo/shared";
import { POLITICA } from "../domain/regras";
import { getWebPool } from "../infra/db";
import type { UsuarioSessao } from "../infra/sessoes";
import { reservarTurno } from "../turno/fila";

try {
  process.loadEnvFile("../../.env");
} catch (error) {
  if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
}

const sufixo = randomUUID();
const usuarioId = `limite-m3-${sufixo}`;
const conversaId = `conversa-${sufixo}`;
const sessaoId = randomUUID();
const usuario: UsuarioSessao = {
  id: usuarioId,
  nome: "Teste M3",
  email: `${sufixo}@nexo.local`,
  area: "Teste",
  papel: "funcionario",
  nivel: null,
};
const estado: EstadoConversa = {
  conversaId,
  versao: 0,
  estado: "agent",
  funcionarioId: usuarioId,
  analistaResponsavel: null,
  rascunho: null,
};

describe.skipIf(!process.env.WEB_DATABASE_URL)("limite de mensagens no PostgreSQL", () => {
  afterAll(async () => {
    const db = getWebPool();
    await db.query("DELETE FROM eventos WHERE conversa_id=$1", [conversaId]);
    await db.query("DELETE FROM operacoes WHERE conversa_id=$1", [conversaId]);
    await db.query("DELETE FROM turnos WHERE conversa_id=$1", [conversaId]);
    await db.query("DELETE FROM conversas WHERE id=$1", [conversaId]);
    await db.query("DELETE FROM sessoes WHERE id=$1", [sessaoId]);
    await db.query("DELETE FROM usuarios WHERE id=$1", [usuarioId]);
  });

  it("conta somente texto digitado, deduplica o cliente e aceita controles após o limite", async () => {
    const db = getWebPool();
    await db.query(
      "INSERT INTO usuarios(id,nome,email,area,papel) VALUES($1,$2,$3,$4,'funcionario')",
      [usuarioId, usuario.nome, usuario.email, usuario.area],
    );
    await db.query("INSERT INTO conversas(id,funcionario_id,estado) VALUES($1,$2,$3)", [
      conversaId,
      usuarioId,
      estado,
    ]);
    await db.query(
      "INSERT INTO sessoes(id,usuario_id,criada_em,expira_em,mensagens) VALUES($1,$2,now(),now()+interval '8 hours',$3)",
      [sessaoId, usuarioId, POLITICA.limiteMensagensSessao - 1],
    );

    const opcao: Entrada = {
      tipo: "resposta_rapida",
      conversaId,
      clienteId: randomUUID(),
      opcaoId: "afetados:rascunho-vpn:2:pessoa",
    };
    const texto: Entrada = {
      tipo: "mensagem",
      conversaId,
      clienteId: randomUUID(),
      texto: "A VPN continua falhando.",
    };
    const confirmar: Entrada = {
      tipo: "confirmar_rascunho",
      conversaId,
      clienteId: randomUUID(),
      rascunhoId: "rascunho-vpn",
      revisao: 2,
    };
    expect(await reservarTurno(opcao, usuario, sessaoId)).toMatchObject({ novo: true });
    const primeiroTexto = await reservarTurno(texto, usuario, sessaoId);
    expect(primeiroTexto).toMatchObject({ novo: true });
    expect(await reservarTurno(texto, usuario, sessaoId)).toMatchObject({
      novo: false,
      turnoId: typeof primeiroTexto === "object" ? primeiroTexto.turnoId : "",
    });
    expect(await reservarTurno(confirmar, usuario, sessaoId)).toMatchObject({ novo: true });
    expect(await reservarTurno({ ...texto, clienteId: randomUUID() }, usuario, sessaoId)).toBe(
      "limite",
    );

    const contagem = await db.query("SELECT mensagens FROM sessoes WHERE id=$1", [sessaoId]);
    expect(z.number().int().parse(contagem.rows[0]?.mensagens)).toBe(
      POLITICA.limiteMensagensSessao,
    );
    const turnos = await db.query(
      "SELECT COUNT(*)::int AS total FROM turnos WHERE conversa_id=$1",
      [conversaId],
    );
    expect(z.number().int().parse(turnos.rows[0]?.total)).toBe(3);
  });
});
