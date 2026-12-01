import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const renderizar = `
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AttendanceChat } from "./components/attendance-chat.tsx";
import { fixtureDeChat, fixtureDeConsulta } from "./components/chat-fixtures.ts";
const render = (snapshot) => renderToStaticMarkup(createElement(AttendanceChat, { snapshot, onEntry: () => undefined }));
process.stdout.write(JSON.stringify({
  comRascunho: render({ ...fixtureDeChat(), mensagens: [] }),
  vazio: render(fixtureDeChat("vazio")),
  consulta: render(fixtureDeConsulta("lista")),
  selecionado: render(fixtureDeConsulta("selecionado")),
  cache: render(fixtureDeConsulta("cache")),
  erroConsulta: render(fixtureDeConsulta("erro")),
  semChamados: render(fixtureDeConsulta("vazio")),
  carregandoChamados: render(fixtureDeConsulta("carregando")),
}));
`;
const pastaWeb = fileURLToPath(new URL("../", import.meta.url));

it("renderiza o cartão de confirmação recuperado mesmo sem mensagens", () => {
  const stdout = execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", renderizar], { cwd: pastaWeb, encoding: "utf8" });
  const resultado: unknown = JSON.parse(stdout);
  expect(resultado).toMatchObject({
    comRascunho: expect.stringContaining("Rascunho de chamado"),
    vazio: expect.stringContaining("Como posso ajudar?"),
  });
  if (!resultado || typeof resultado !== "object" || !("comRascunho" in resultado) || !("vazio" in resultado)) return;
  expect(String(resultado.comRascunho)).toContain("VPN não conecta no notebook");
  expect(String(resultado.comRascunho)).toContain("Confirmar");
  expect(String(resultado.comRascunho)).not.toContain("Como posso ajudar?");
  expect(String(resultado.vazio)).not.toContain("Rascunho de chamado");
});

it("mostra a consulta, o prazo decidido pelo servidor e a origem dos dados", () => {
  const stdout = execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", renderizar], { cwd: pastaWeb, encoding: "utf8" });
  const resultado: unknown = JSON.parse(stdout);
  expect(resultado).toMatchObject({
    consulta: expect.stringContaining("Escolha um chamado para consultar"),
    selecionado: expect.stringContaining("Encaminhado à equipe N2"),
    cache: expect.stringContaining("O status pode ter mudado"),
    erroConsulta: expect.stringContaining("Serviço de chamados indisponível"),
    semChamados: expect.stringContaining("Você não tem chamados"),
    carregandoChamados: expect.stringContaining("Carregando chamados"),
  });
  if (!resultado || typeof resultado !== "object" || !("selecionado" in resultado) || !("consulta" in resultado)) return;
  expect(String(resultado.selecionado)).toContain("19 out, 14:20");
  expect(String(resultado.selecionado)).toContain("Vencido");
  expect(String(resultado.selecionado)).toContain("Nova previsão de atendimento");
  expect(String(resultado.consulta)).not.toContain("Vencido");
});
