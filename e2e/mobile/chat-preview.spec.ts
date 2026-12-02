import { expect, test } from "@playwright/test";

async function verificarSemOverflow(page: import("@playwright/test").Page, largura: number) {
  const larguras = await page.evaluate(() => ({
    documento: document.documentElement.scrollWidth,
    corpo: document.body.scrollWidth,
  }));
  expect(larguras.documento).toBeLessThanOrEqual(largura);
  expect(larguras.corpo).toBeLessThanOrEqual(largura);
}

test("prévia do chat não transborda em 390/360 px e confirmação entra em verificação", async ({ page }) => {
  const diagnostico = {
    pageErrors: [] as string[],
    consoleErrors: [] as string[],
    nextScripts: [] as Array<{ url: string; status: number }>,
    nextScriptFailures: [] as string[],
  };
  page.on("pageerror", (erro) => diagnostico.pageErrors.push(erro.message));
  page.on("console", (mensagem) => {
    if (mensagem.type() === "error") diagnostico.consoleErrors.push(mensagem.text());
  });
  page.on("response", (resposta) => {
    if (
      resposta.url().includes("/_next/") &&
      resposta.request().resourceType() === "script"
    ) {
      diagnostico.nextScripts.push({ url: resposta.url(), status: resposta.status() });
    }
  });
  page.on("requestfailed", (requisicao) => {
    if (requisicao.url().includes("/_next/") && requisicao.resourceType() === "script") {
      diagnostico.nextScriptFailures.push(
        `${requisicao.url()}: ${requisicao.failure()?.errorText ?? "falha sem detalhe"}`,
      );
    }
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?preview=1");

  const rascunho = page.getByRole("region", { name: "Rascunho de chamado" });
  const confirmar = page.getByRole("button", { name: "Confirmar" });
  await expect(rascunho).toBeVisible();
  await expect(confirmar).toBeVisible();
  await verificarSemOverflow(page, 390);

  const scriptsNoDocumento = await page.locator('script[src*="/_next/"]').evaluateAll((scripts) =>
    scripts.map((script) => (script as HTMLScriptElement).src),
  );
  const hidratou = await page
    .waitForFunction(
      () => {
        const editar = [...document.querySelectorAll("button")].find(
          (button) => button.textContent?.trim() === "Editar",
        );
        return Boolean(editar && Object.keys(editar).some((chave) => chave.startsWith("__reactProps$")));
      },
      null,
      { timeout: 5_000 },
    )
    .then(() => true)
    .catch(() => false);
  expect(
    hidratou,
    JSON.stringify({ ...diagnostico, scriptsNoDocumento }, null, 2),
  ).toBe(true);

  await page.setViewportSize({ width: 360, height: 800 });
  await expect(rascunho).toBeVisible();
  await verificarSemOverflow(page, 360);

  await page.getByRole("button", { name: "Editar" }).click();
  const abriuEdicao = await page
    .getByRole("heading", { name: "Editar rascunho" })
    .waitFor({ state: "visible", timeout: 5_000 })
    .then(() => true)
    .catch(() => false);
  expect(
    abriuEdicao,
    JSON.stringify({ hidratou, ...diagnostico, scriptsNoDocumento }, null, 2),
  ).toBe(true);
  await page.getByRole("button", { name: "Voltar" }).click();
  await expect(page.getByRole("button", { name: "Confirmar" })).toBeVisible();

  await confirmar.click();
  await expect(page.locator(".draft-status-verificando")).toHaveText("Verificando o envio");
  await expect(
    page.getByRole("status").filter({ hasText: "Aguardando o recibo do serviço de chamados." }),
  ).toBeVisible();
  await expect(confirmar).toHaveCount(0);
  await verificarSemOverflow(page, 360);
});

test("ações do rascunho têm alvo de toque de 44 por 44 px", async ({ page }) => {
  const tamanhosInsuficientes: Array<{ larguraTela: number; botao: string; caixa: unknown }> = [];
  await page.goto("/?preview=1");
  const acoes = page.getByRole("region", { name: "Rascunho de chamado" }).getByRole("button");

  for (const viewport of [
    { width: 390, height: 844 },
    { width: 360, height: 800 },
  ]) {
    await page.setViewportSize(viewport);
    await expect(acoes.first()).toBeVisible();
    for (const botao of await acoes.all()) {
      const caixa = await botao.boundingBox();
      if (!caixa || caixa.width < 44 || caixa.height < 44) {
        tamanhosInsuficientes.push({
          larguraTela: viewport.width,
          botao: (await botao.textContent())?.trim() ?? "sem nome",
          caixa,
        });
      }
    }
  }

  expect(tamanhosInsuficientes).toEqual([]);
});
