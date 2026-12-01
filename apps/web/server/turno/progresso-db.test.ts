import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { RegistroDeDecisaoSchema } from "@nexo/shared";
import { getWebPool } from "../infra/db";
import type { UsuarioSessao } from "../infra/sessoes";
import { snapshotDoDono } from "./projecao";

try {
  process.loadEnvFile("../../.env");
} catch (error) {
  if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
}

const id = randomUUID();
const dono = `progresso-${id}`;
const conversa = `conversa-${id}`;
const turno = `turno-${id}`;
const clienteId = randomUUID();
const usuario: UsuarioSessao = {
  id: dono,
  nome: "Teste M2",
  email: `${id}@nexo.local`,
  area: "Teste",
  papel: "funcionario",
  nivel: null,
};
const estado = {
  conversaId: conversa,
  versao: 0,
  estado: "agent",
  funcionarioId: dono,
  analistaResponsavel: null,
  rascunho: null,
};

describe.skipIf(!process.env.WEB_DATABASE_URL)("projeção de progresso do turno", () => {
  afterAll(async () => {
    const db = getWebPool();
    await db.query("DELETE FROM eventos WHERE conversa_id=$1", [conversa]);
    await db.query("DELETE FROM turnos WHERE conversa_id=$1", [conversa]);
    await db.query("DELETE FROM conversas WHERE id=$1", [conversa]);
    await db.query("DELETE FROM usuarios WHERE id=$1", [dono]);
  });

  it("mostra apenas etapas realmente registradas enquanto o turno está pendente", async () => {
    const db = getWebPool();
    await db.query(
      "INSERT INTO usuarios(id,nome,email,area,papel) VALUES($1,$2,$3,$4,'funcionario')",
      [dono, usuario.nome, usuario.email, usuario.area],
    );
    await db.query("INSERT INTO conversas(id,funcionario_id,estado) VALUES($1,$2,$3)", [
      conversa,
      dono,
      estado,
    ]);
    await db.query(
      "INSERT INTO turnos(id,conversa_id,cliente_id,entrada,status) VALUES($1,$2,$3,$4,'pendente')",
      [
        turno,
        conversa,
        clienteId,
        { tipo: "mensagem", conversaId: conversa, clienteId, texto: "VPN 809" },
      ],
    );
    await db.query(
      "INSERT INTO eventos(conversa_id,versao,tipo,dados,ator) VALUES($1,0,'ProgressoRegistrado',$2,$3)",
      [
        conversa,
        { turnoId: turno, etapa: "chamados", resumo: "Consultou 2 chamados seus" },
        { papel: "sistema" },
      ],
    );
    expect((await snapshotDoDono(usuario)).progressoAtual).toEqual(["Consultou 2 chamados seus"]);
    await db.query("UPDATE turnos SET status='concluido' WHERE id=$1", [turno]);
    expect((await snapshotDoDono(usuario)).progressoAtual).toEqual([]);
  });

  it("liga o recibo à operação original mesmo após a conversa avançar de versão", async () => {
    const db = getWebPool();
    const operacaoId = randomUUID();
    const registro = RegistroDeDecisaoSchema.parse({
      turnoId: `confirmacao-${id}`,
      versaoContrato: "1",
      versaoRegras: "m1-dominio-v1",
      versaoPrompt: null,
      modelo: null,
      estadoAnterior: { ...estado, rascunho: { id: "rascunho", revisao: 1, campos: {} } },
      entradaEfetiva: {
        tipo: "confirmar_rascunho",
        conversaId: conversa,
        clienteId: randomUUID(),
        rascunhoId: "rascunho",
        revisao: 1,
      },
      agora: "2026-11-30T13:00:00.000Z",
      calendario: { fuso: "America/Sao_Paulo", feriados: [] },
      contextoUsado: {},
      desfecho: "decidido",
      entendeu: null,
      consultou: [],
      descartes: [],
      decidiu: { acao: "confirmar", regras: [] },
      correcoes: [],
      seguranca: null,
      contrafactuais: [],
      custo: { tokensEntrada: 0, tokensSaida: 0, cacheados: 0, usd: null },
      latencia: { total: 0 },
      origem: { acao: "Regra" },
      operacoes: [
        {
          operacaoId,
          conversaId: conversa,
          rascunhoId: "rascunho",
          revisao: 1,
          sequencia: null,
          tipo: "criar_chamado",
          donoId: dono,
          payload: {},
        },
      ],
      recibos: [],
    });
    await db.query(
      "INSERT INTO eventos(conversa_id,versao,tipo,dados,ator) VALUES($1,1,'DecisaoRegistrada',$2,$3),($1,1,'RespostaPublicada',$4,$5),($1,2,'ReciboRecebido',$6,$7)",
      [
        conversa,
        { registro },
        { papel: "sistema" },
        { texto: "Envio autorizado." },
        { papel: "assistente" },
        { recibo: { operacaoId, resultado: "aplicada", numeroChamado: "INC-55001" } },
        { papel: "sistema" },
      ],
    );
    const mensagem = (await snapshotDoDono(usuario)).mensagens.find(
      (item) => item.autor === "assistente",
    );
    expect(mensagem?.decisao?.recibos).toEqual([
      { numeroChamado: "INC-55001", resultado: "aplicada" },
    ]);
  });

  it("projeta a finalidade e o alvo de um rascunho de reabertura", async () => {
    const db = getWebPool();
    await db.query("UPDATE conversas SET estado=$2 WHERE id=$1", [
      conversa,
      {
        ...estado,
        rascunho: {
          id: `reabrir-${id}`,
          revisao: 1,
          campos: {
            acaoAlvo: "reabrir_chamado",
            numeroChamadoAlvo: "INC-20150",
            titulo: "Acesso SAP",
            descricao: "O acesso voltou a falhar",
            tipo: "INC",
            categoria: "Acesso",
            afetados: "pessoa",
            prioridade: "media",
          },
        },
      },
    ]);
    const rascunho = (await snapshotDoDono(usuario)).rascunho;
    expect(rascunho).toMatchObject({
      tipo: "Reabertura",
      numeroChamado: "INC-20150",
      estado: "aguardando_confirmacao",
    });
  });
});
