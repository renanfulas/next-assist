import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { RegistroDeDecisaoSchema, type CamposRascunho, type Proposta } from "@nexo/shared";
import pg from "pg";
import { decidir } from "../apps/web/server/kernel/decidir";
import { VERSAO_REGRAS } from "../apps/web/server/domain/regras";
import { redigirResposta } from "../apps/web/server/redacao/respostas";

try {
  process.loadEnvFile(".env");
} catch (error) {
  if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
}

// IP simulado só para não cair no fallback "ip-desconhecido" de ipDoCliente: sem ele, o limite de
// 10 logins/min soma com o de todo outro arquivo e2e rodando na mesma janela de 60s.
test.use({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.16" } });

const db = new pg.Client({ connectionString: process.env.WEB_DATABASE_URL });
const suffix = randomUUID();
const dono = `m2-${suffix}`;
const outro = `m2-outro-${suffix}`;
const conversaId = `m2-conversa-${suffix}`;
const conversaOutro = `m2-outra-${suffix}`;
const turnoId = `m2-turno-${suffix}`;
const email = `m2-${suffix}@nexo.local`;
const outroEmail = `m2-outro-${suffix}@nexo.local`;
const agora = "2026-11-30T13:00:00.000Z";
const operacaoId = randomUUID();
const estado = {
  conversaId,
  versao: 0,
  estado: "agent" as const,
  funcionarioId: dono,
  analistaResponsavel: null,
  rascunho: null,
};
const entrada = {
  tipo: "mensagem" as const,
  conversaId,
  clienteId: randomUUID(),
  texto: "Abra um chamado: minha VPN no Windows 11 não conecta",
};
const proposta: Proposta = {
  entendeu: {
    intencao: "abrir chamado",
    resumo: "VPN indisponível no Windows 11",
    dados: [
      {
        campo: "Problema",
        valor: "VPN",
        evidencia: { mensagemId: entrada.clienteId, autor: "funcionario", trecho: "VPN" },
      },
    ],
    incertos: [],
  },
  descartes: [
    { oQue: "Artigo de VPN para Windows 10", motivo: "O computador informado usa Windows 11." },
  ],
  sinais: { confianca: 0.79, motivo: "Pedido explícito" },
  acao: "responder",
};
const camposPropostos: CamposRascunho = {
  tipo: "INC",
  titulo: "VPN indisponível",
  descricao: "VPN não conecta no Windows 11",
  categoria: "Rede e VPN",
  afetados: "pessoa",
  criadoEm: agora,
};
const decisao = decidir(estado, entrada, {
  donoId: dono,
  agora: new Date(agora),
  prioridade: "alta",
  candidatos: [],
  calendario: { feriados: [] },
  operacaoId,
  proposta,
  camposPropostos,
});
const estadoFinal = { ...decisao.estado, versao: 1 };
const registro = RegistroDeDecisaoSchema.parse({
  turnoId,
  versaoContrato: "1",
  versaoRegras: VERSAO_REGRAS,
  versaoPrompt: "fixture-m2",
  modelo: "fixture",
  estadoAnterior: estado,
  entradaEfetiva: entrada,
  agora,
  calendario: { fuso: "America/Sao_Paulo", feriados: [] },
  contextoUsado: {
    chamados: [],
    propostaObservada: proposta,
    evidencias: {
      verificados: [{ campo: "Problema", mensagemId: entrada.clienteId, trecho: "VPN" }],
      rejeitados: [],
    },
    operacaoDoRascunho: null,
    kernel: { operacaoId, prioridade: "alta", camposPropostos, estadoResultante: estadoFinal },
  },
  desfecho: "decidido",
  entendeu: proposta.entendeu,
  consultou: [{ etapa: "artigos", resumo: "Artigos consultados", ms: 1 }],
  descartes: proposta.descartes,
  decidiu: { acao: decisao.acao, regras: decisao.regras },
  correcoes: [{ proposto: "responder", aplicado: decisao.acao, regra: "kernel.guardas" }],
  seguranca: { valor: 0.79, componentes: [] },
  contrafactuais: [],
  custo: { tokensEntrada: 0, tokensSaida: 0, cacheados: 0, usd: null },
  latencia: { total: 1 },
  origem: { acao: "Regra" },
  operacoes: [],
  recibos: [],
});

test.beforeAll(async () => {
  await db.connect();
  await db.query(
    "INSERT INTO usuarios(id,nome,email,area,papel) VALUES ($1,'Ana M2',$2,'Teste','funcionario'),($3,'Outra pessoa',$4,'Teste','funcionario')",
    [dono, email, outro, outroEmail],
  );
  await db.query(
    "INSERT INTO conversas(id,funcionario_id,versao,estado) VALUES ($1,$2,1,$3),($4,$5,0,$6)",
    [
      conversaId,
      dono,
      estadoFinal,
      conversaOutro,
      outro,
      { ...estado, conversaId: conversaOutro, funcionarioId: outro },
    ],
  );
  await db.query(
    "INSERT INTO eventos(conversa_id,versao,tipo,dados,ator) VALUES ($1,1,'MensagemRecebida',$2,$3),($1,1,'DecisaoRegistrada',$4,$5),($1,1,'RespostaPublicada',$6,$7)",
    [
      conversaId,
      { texto: entrada.texto, clienteId: entrada.clienteId },
      { papel: "funcionario", id: dono },
      { registro },
      { papel: "sistema" },
      { texto: redigirResposta(decisao.resposta) },
      { papel: "assistente" },
    ],
  );
});

test.afterAll(async () => {
  for (const id of [conversaId, conversaOutro]) {
    await db.query("DELETE FROM eventos WHERE conversa_id=$1", [id]);
    await db.query("DELETE FROM conversas WHERE id=$1", [id]);
  }
  await db.query("DELETE FROM sessoes WHERE usuario_id IN ($1,$2)", [dono, outro]);
  await db.query("DELETE FROM usuarios WHERE id IN ($1,$2)", [dono, outro]);
  await db.end();
});

test("mostra descarte e separa proposta, decisão e replay sem escrita", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("E-mail corporativo").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill("demo");
  await page.getByRole("button", { name: "Entrar", exact: false }).click();
  await expect(page.getByText(email)).toBeVisible();
  await expect(page.getByRole("button", { name: "Por quê?" })).toBeVisible();
  await expect(page.locator("mark.evidence-mark")).toContainText("VPN");
  await page.getByRole("button", { name: "Por quê?" }).click();
  await expect(page.getByText("Artigo de VPN para Windows 10:")).toBeVisible();
  await expect(page.getByText("O computador informado usa Windows 11.")).toBeVisible();
  await expect(
    page.locator(".decision-card p").filter({ hasText: "Proposta do modelo" }),
  ).toContainText("responder");
  await expect(
    page.locator(".decision-card p").filter({ hasText: "Decisão do kernel" }),
  ).toContainText("rascunho");
  const antes = await db.query(
    "SELECT (SELECT count(*) FROM eventos WHERE conversa_id=$1)::int AS eventos, (SELECT count(*) FROM operacoes WHERE conversa_id=$1)::int AS operacoes",
    [conversaId],
  );
  const detalhe = await page.request.get(`/api/decisoes/${encodeURIComponent(turnoId)}`);
  expect(detalhe.status()).toBe(200);
  expect((await detalhe.json()).registro.turnoId).toBe(turnoId);
  await page.getByRole("button", { name: "Raio-X" }).click();
  await expect(page.getByText("Decisão reproduzida")).toBeVisible();
  const depois = await db.query(
    "SELECT (SELECT count(*) FROM eventos WHERE conversa_id=$1)::int AS eventos, (SELECT count(*) FROM operacoes WHERE conversa_id=$1)::int AS operacoes",
    [conversaId],
  );
  expect(depois.rows[0]).toEqual(antes.rows[0]);
});

test("outro funcionário não acessa replay da decisão", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("E-mail corporativo").fill(outroEmail);
  await page.getByLabel("Senha", { exact: true }).fill("demo");
  await page.getByRole("button", { name: "Entrar", exact: false }).click();
  await expect(page.getByText(outroEmail)).toBeVisible();
  const resposta = await page.request.get(`/api/decisoes/${encodeURIComponent(turnoId)}/replay`);
  expect(resposta.status()).toBe(404);
  const detalhe = await page.request.get(`/api/decisoes/${encodeURIComponent(turnoId)}`);
  expect(detalhe.status()).toBe(404);
});
