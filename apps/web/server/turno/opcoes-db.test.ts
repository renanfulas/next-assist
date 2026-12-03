import { randomUUID } from "node:crypto";
import { RegistroDeDecisaoSchema, type EstadoConversa, type Rascunho } from "@nexo/shared";
import { afterAll, describe, expect, it } from "vitest";
import { getWebPool } from "../infra/db";
import type { UsuarioSessao } from "../infra/sessoes";
import { opcoesDeAfetados } from "../kernel/opcoes-rapidas";
import { snapshotDoDono } from "./projecao";

try {
  process.loadEnvFile("../../.env");
} catch (error) {
  if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
}

const id = randomUUID();
const dono = `m3-opcoes-${id}`;
const conversaId = `m3-conversa-${id}`;
const sessao1 = randomUUID();
const sessao2 = randomUUID();
const usuario: UsuarioSessao = {
  id: dono,
  nome: "Teste M3",
  email: `${id}@nexo.local`,
  area: "Teste",
  papel: "funcionario",
  nivel: null,
};
const anterior: EstadoConversa = {
  conversaId,
  versao: 0,
  estado: "agent",
  funcionarioId: dono,
  analistaResponsavel: null,
  rascunho: null,
};
const rascunho: Rascunho = {
  id: `rascunho-${id}`,
  revisao: 1,
  campos: {
    tipo: "INC",
    titulo: "VPN 809",
    descricao: "VPN falha",
    categoria: "Rede e VPN",
    urgencia: "parado",
  },
};
const estado: EstadoConversa = { ...anterior, versao: 1, rascunho };
const entrada = {
  tipo: "mensagem" as const,
  conversaId,
  clienteId: randomUUID(),
  texto: "Abra um chamado para VPN",
};
const opcaoId = opcoesDeAfetados(rascunho)[0]?.id;

describe.skipIf(!process.env.WEB_DATABASE_URL)("projeção das opções e da sessão M3", () => {
  afterAll(async () => {
    const db = getWebPool();
    await db.query("DELETE FROM eventos WHERE conversa_id=$1", [conversaId]);
    await db.query("DELETE FROM conversas WHERE id=$1", [conversaId]);
    await db.query("DELETE FROM sessoes WHERE usuario_id=$1", [dono]);
    await db.query("DELETE FROM usuarios WHERE id=$1", [dono]);
  });

  it("oferece escolhas do rascunho e usa a contagem da sessão do cookie", async () => {
    const db = getWebPool();
    await db.query(
      "INSERT INTO usuarios(id,nome,email,area,papel) VALUES($1,$2,$3,$4,'funcionario')",
      [dono, usuario.nome, usuario.email, usuario.area],
    );
    await db.query("INSERT INTO conversas(id,funcionario_id,versao,estado) VALUES($1,$2,1,$3)", [
      conversaId,
      dono,
      estado,
    ]);
    await db.query(
      "INSERT INTO sessoes(id,usuario_id,criada_em,expira_em,mensagens) VALUES($1,$3,now(),now()+interval '8 hours',3),($2,$3,now(),now()+interval '8 hours',7)",
      [sessao1, sessao2, dono],
    );
    const registro = RegistroDeDecisaoSchema.parse({
      turnoId: `turno-${id}`,
      versaoContrato: "1",
      versaoRegras: "m1-dominio-v1",
      versaoPrompt: null,
      modelo: null,
      estadoAnterior: anterior,
      entradaEfetiva: entrada,
      agora: "2026-11-30T13:00:00.000Z",
      calendario: { fuso: "America/Sao_Paulo", feriados: [] },
      contextoUsado: { kernel: { estadoResultante: estado } },
      desfecho: "decidido",
      entendeu: null,
      consultou: [],
      descartes: [],
      decidiu: { acao: "rascunho", regras: [] },
      correcoes: [],
      seguranca: null,
      contrafactuais: [],
      custo: { tokensEntrada: 0, tokensSaida: 0, cacheados: 0, usd: null },
      latencia: { total: 0 },
      origem: { acao: "Regra" },
      operacoes: [],
      recibos: [],
    });
    await db.query(
      "INSERT INTO eventos(conversa_id,versao,tipo,dados,ator) VALUES($1,1,'DecisaoRegistrada',$2,$3),($1,1,'RespostaPublicada',$4,$5)",
      [
        conversaId,
        { registro },
        { papel: "sistema" },
        { texto: "Preciso esclarecer: afetados." },
        { papel: "assistente" },
      ],
    );
    const primeira = await snapshotDoDono(usuario, sessao1);
    expect(primeira.contagem.usadas).toBe(3);
    expect((await snapshotDoDono(usuario, sessao2)).contagem.usadas).toBe(7);
    expect(primeira.mensagens[0]?.pergunta).toBe("Quem está sendo afetado?");
    expect(primeira.mensagens[0]?.respostasRapidas?.map((opcao) => opcao.texto)).toEqual([
      "Só eu",
      "Minha equipe",
      "Toda a empresa",
      "Não sei",
    ]);

    await db.query("UPDATE conversas SET versao=2,estado=$2 WHERE id=$1", [
      conversaId,
      {
        ...estado,
        versao: 2,
        rascunho: { ...rascunho, revisao: 2, campos: { ...rascunho.campos, afetados: "pessoa" } },
      },
    ]);
    await db.query(
      "INSERT INTO eventos(conversa_id,versao,tipo,dados,ator) VALUES($1,2,'RespostaRapidaSelecionada',$2,$3)",
      [conversaId, { texto: "Só eu", opcaoId }, { papel: "funcionario", id: dono }],
    );
    const depois = await snapshotDoDono(usuario, sessao1);
    expect(depois.mensagens[0]?.respostaSelecionada).toBe(opcaoId);
    expect(depois.mensagens[1]).toMatchObject({ autor: "funcionario", texto: "Só eu" });
    await db.query(
      "INSERT INTO eventos(conversa_id,versao,tipo,dados,ator) SELECT $1,2,'ProgressoRegistrado',$2,$3 FROM generate_series(1,110)",
      [
        conversaId,
        { turnoId: "histórico", etapa: "consulta", resumo: "Concluída" },
        { papel: "sistema" },
      ],
    );
    expect((await snapshotDoDono(usuario, sessao1)).mensagens[0]?.respostaSelecionada).toBe(
      opcaoId,
    );
  });
});
