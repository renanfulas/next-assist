import { expect, test } from "@playwright/test";

test("ação de saída do analista fica visível em celular sem rolagem horizontal", async ({
  page,
}) => {
  await page.goto("/console?preview=1");

  const sair = page.getByRole("button", { name: "Sair do console" });
  await expect(sair).toBeVisible();
  await expect(page.getByRole("heading", { name: "Conversas" })).toBeVisible();
  const alvoDeToque = await sair.boundingBox();
  expect(alvoDeToque?.width).toBeGreaterThanOrEqual(44);
  expect(alvoDeToque?.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.setViewportSize({ width: 360, height: 800 });
  await expect(sair).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
