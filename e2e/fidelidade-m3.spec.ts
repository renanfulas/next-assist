import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { RegistroDeDecisaoSchema, type EstadoConversa, type Rascunho } from "@nexo/shared";
import pg from "pg";
import { opcoesDeAfetados } from "../apps/web/server/kernel/opcoes-rapidas";

try {
  process.loadEnvFile(".env");
} catch (error) {
  if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
}

// IP simulado só para não cair no fallback "ip-desconhecido" de ipDoCliente: sem ele, o limite de
// 10 logins/min soma com o de todo outro arquivo e2e rodando na mesma janela de 60s.
test.use({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.14" } });

const db = new pg.Client({ connectionString: process.env.WEB_DATABASE_URL });
const suffix = randomUUID();
const dono = `m3-${suffix}`;
const conversaId = `m3-conversa-${suffix}`;
const email = `m3-${suffix}@nexo.local`;
const rascunho: Rascunho = {
  id: `m3-rascunho-${suffix}`,
  revisao: 1,
  campos: {
    tipo: "INC",
    titulo: "VPN M3",
    descricao: "VPN falha no Windows 11",
    categoria: "Rede e VPN",
    urgencia: "parado",
    criadoEm: new Date().toISOString(),
  },
};
const anterior: EstadoConversa = {
  conversaId,
  versao: 0,
  estado: "agent",
  funcionarioId: dono,
  analistaResponsavel: null,
  rascunho: null,
};
const estado: EstadoConversa = { ...anterior, versao: 1, rascunho };
const entrada = {
  tipo: "mensagem" as const,
  conversaId,
  clienteId: randomUUID(),
  texto: "Abra um chamado para minha VPN",
};
const escolha = opcoesDeAfetados(rascunho)[0]?.id;

test.beforeAll(async () => {
  await db.connect();
  await db.query(
    "INSERT INTO usuarios(id,nome,email,area,papel) VALUES($1,'Pessoa M3',$2,'Tecnologia','funcionario')",
    [dono, email],
  );
  await db.query("INSERT INTO conversas(id,funcionario_id,versao,estado) VALUES($1,$2,1,$3)", [
    conversaId,
    dono,
    estado,
  ]);
  const registro = RegistroDeDecisaoSchema.parse({
    turnoId: `turno-${suffix}`,
    versaoContrato: "1",
    versaoRegras: "m1-dominio-v1",
    versaoPrompt: null,
    modelo: null,
    estadoAnterior: anterior,
    entradaEfetiva: entrada,
    agora: new Date().toISOString(),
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
    "INSERT INTO eventos(conversa_id,versao,tipo,dados,ator) VALUES($1,1,'MensagemRecebida',$2,$3),($1,1,'DecisaoRegistrada',$4,$5),($1,1,'RespostaPublicada',$6,$7)",
    [
      conversaId,
      { texto: entrada.texto, clienteId: entrada.clienteId },
      { papel: "funcionario", id: dono },
      { registro },
      { papel: "sistema" },
      { texto: "Preciso esclarecer: afetados." },
      { papel: "assistente" },
    ],
  );
});

test.afterAll(async () => {
  await db.query("DELETE FROM eventos WHERE conversa_id=$1", [conversaId]);
  await db.query("DELETE FROM operacoes WHERE conversa_id=$1", [conversaId]);
  await db.query("DELETE FROM turnos WHERE conversa_id=$1", [conversaId]);
  await db.query("DELETE FROM conversas WHERE id=$1", [conversaId]);
  await db.query("DELETE FROM sessoes WHERE usuario_id=$1", [dono]);
  await db.query("DELETE FROM usuarios WHERE id=$1", [dono]);
  await db.end();
});

test("pergunta antes do cartão, edição invalida confirmação e clique não gasta mensagem", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("E-mail corporativo").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill("demo");
  await page.getByRole("button", { name: "Entrar", exact: false }).click();
  await expect(page.getByText("Quem está sendo afetado?")).toBeVisible();
  await expect(page.getByRole("heading", { name: "VPN M3" })).toHaveCount(0);
  await page.getByRole("button", { name: "Só eu" }).click();
  await expect(page.getByRole("heading", { name: "VPN M3" })).toBeVisible();
  await expect(page.getByText("0/30 mensagens nesta sessão")).toBeVisible();
  await page.getByRole("button", { name: "Editar" }).click();
  await page.getByLabel("Título").fill("VPN M3 alterado");
  await page.getByRole("button", { name: "Salvar alteração" }).click();
  await expect(page.getByRole("heading", { name: "VPN M3 alterado" })).toBeVisible();
  const snapshot = await page.request.get("/api/conversa");
  expect((await snapshot.json()).rascunho.revisao).toBe(3);
  const antiga = await page.request.post("/api/entradas", {
    data: {
      tipo: "confirmar_rascunho",
      conversaId,
      clienteId: randomUUID(),
      rascunhoId: rascunho.id,
      revisao: 2,
    },
  });
  expect(antiga.status()).toBe(202);
  await expect
    .poll(
      async () =>
        (
          await db.query(
            "SELECT count(*)::int AS total FROM turnos WHERE conversa_id=$1 AND status='concluido'",
            [conversaId],
          )
        ).rows[0]?.total,
    )
    .toBe(3);
  expect(
    (
      await db.query("SELECT count(*)::int AS total FROM operacoes WHERE conversa_id=$1", [
        conversaId,
      ])
    ).rows[0]?.total,
  ).toBe(0);
  const obsoleta = await page.request.post("/api/entradas", {
    data: { tipo: "resposta_rapida", conversaId, clienteId: randomUUID(), opcaoId: escolha },
  });
  expect(obsoleta.status()).toBe(202);
  await expect
    .poll(
      async () =>
        (
          await db.query(
            "SELECT count(*)::int AS total FROM turnos WHERE conversa_id=$1 AND status='concluido'",
            [conversaId],
          )
        ).rows[0]?.total,
    )
    .toBe(4);
  const final = await page.request.get("/api/conversa");
  expect((await final.json()).rascunho.revisao).toBe(3);
  await page.reload();
  await expect(page.getByRole("heading", { name: "VPN M3 alterado" })).toBeVisible();
  await expect(page.getByText("0/30 mensagens nesta sessão")).toBeVisible();
  await db.query("UPDATE sessoes SET mensagens=30 WHERE usuario_id=$1", [dono]);
  await page.reload();
  await expect(page.getByText(/30\/30 mensagens nesta sessão/)).toBeVisible();
  await expect(page.getByLabel("Mensagem para o Nexo")).toBeDisabled();
  const excedente = await page.request.post("/api/entradas", {
    data: { tipo: "mensagem", conversaId, clienteId: randomUUID(), texto: "Mais uma mensagem" },
  });
  expect(excedente.status()).toBe(429);
  const edicaoEstruturada = await page.request.post("/api/entradas", {
    data: {
      tipo: "editar_rascunho",
      conversaId,
      clienteId: randomUUID(),
      rascunhoId: rascunho.id,
      revisaoEsperada: 3,
      campos: { titulo: "VPN M3 após limite" },
    },
  });
  expect(edicaoEstruturada.status()).toBe(202);
  await expect
    .poll(
      async () =>
        (
          await db.query(
            "SELECT estado->'rascunho'->>'revisao' AS revisao FROM conversas WHERE id=$1",
            [conversaId],
          )
        ).rows[0]?.revisao,
    )
    .toBe("4");
  expect(
    (
      await db.query(
        "SELECT mensagens FROM sessoes WHERE usuario_id=$1 ORDER BY criada_em DESC LIMIT 1",
        [dono],
      )
    ).rows[0]?.mensagens,
  ).toBe(30);
});

test("perfil lê a sessão e navega de volta no desktop e no mobile", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("E-mail corporativo").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill("demo");
  await page.getByRole("button", { name: "Entrar", exact: false }).click();
  await page.getByRole("link", { name: "Meu perfil" }).click();
  await expect(page.getByRole("heading", { name: "Meu perfil" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Dados de acesso" })).toContainText(email);
  await expect(page.getByRole("button", { name: "Redefinir senha" })).toBeDisabled();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("heading", { name: "Meu perfil" })).toBeVisible();
  await page.getByRole("link", { name: "Atendimento" }).click();
  await expect(page.getByRole("link", { name: "Atendimento" })).toHaveAttribute(
    "aria-current",
    "page",
  );
});

test("erro de carregamento permite tentar novamente sem perder a sessão", async ({ page }) => {
  let falhar = true;
  await page.route("**/api/conversa", async (route) => {
    if (falhar) {
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          erro: { codigo: "INDISPONIVEL", mensagem: "Falha temporária de teste." },
        }),
      });
    } else await route.continue();
  });
  await page.goto("/");
  await page.getByLabel("E-mail corporativo").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill("demo");
  await page.getByRole("button", { name: "Entrar", exact: false }).click();
  await expect(page.locator(".error-banner[role='alert']")).toContainText(
    "Falha temporária de teste.",
  );
  falhar = false;
  await page.getByRole("button", { name: "Tentar novamente" }).click();
  await expect(page.locator(".error-banner[role='alert']")).toHaveCount(0);
  await expect(page.locator(".message-list")).toBeVisible();
});
