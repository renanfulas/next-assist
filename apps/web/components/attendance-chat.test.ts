import { execFileSync } from "node:child_process";
import { expect, it } from "vitest";

const renderizar = `
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AttendanceChat } from "./components/attendance-chat.tsx";
import { fixtureDeChat } from "./components/chat-fixtures.ts";
const render = (snapshot) => renderToStaticMarkup(createElement(AttendanceChat, { snapshot, onEntry: () => undefined }));
process.stdout.write(JSON.stringify({
  comRascunho: render({ ...fixtureDeChat(), mensagens: [] }),
  vazio: render(fixtureDeChat("vazio")),
}));
`;

it("renderiza o cartão de confirmação recuperado mesmo sem mensagens", () => {
  const stdout = execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", renderizar], { cwd: process.cwd(), encoding: "utf8" });
  const resultado: unknown = JSON.parse(stdout);
  expect(resultado).toEqual({
    comRascunho: expect.stringContaining("Rascunho de chamado"),
    vazio: expect.stringContaining("Como posso ajudar?"),
  });
  if (!resultado || typeof resultado !== "object" || !("comRascunho" in resultado) || !("vazio" in resultado)) return;
  expect(String(resultado.comRascunho)).toContain("VPN não conecta no notebook");
  expect(String(resultado.comRascunho)).toContain("Confirmar");
  expect(String(resultado.comRascunho)).not.toContain("Como posso ajudar?");
  expect(String(resultado.vazio)).not.toContain("Rascunho de chamado");
});
