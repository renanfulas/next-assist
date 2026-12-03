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
  atualizacao: render(fixtureDeChat("atualizacao")),
  atualizacaoVerificando: render(fixtureDeChat("atualizacao_verificando")),
  atualizacaoRecibo: render(fixtureDeChat("atualizacao_recibo")),
  reabertura: render(fixtureDeChat("reabertura")),
  reaberturaRecibo: render(fixtureDeChat("reabertura_recibo")),
}));
`;
const pastaWeb = fileURLToPath(new URL("../", import.meta.url));

it("renderiza o cartão de confirmação recuperado mesmo sem mensagens", () => {
  const stdout = execFileSync(
    process.execPath,
    ["--import", "tsx", "--input-type=module", "-e", renderizar],
    { cwd: pastaWeb, encoding: "utf8" },
  );
  const resultado: unknown = JSON.parse(stdout);
  expect(resultado).toMatchObject({
    comRascunho: expect.stringContaining("Rascunho de chamado"),
    vazio: expect.stringContaining("Como posso ajudar?"),
  });
  if (
    !resultado ||
    typeof resultado !== "object" ||
    !("comRascunho" in resultado) ||
    !("vazio" in resultado)
  )
    return;
  expect(String(resultado.comRascunho)).toContain("VPN não conecta no notebook");
  expect(String(resultado.comRascunho)).toContain("Confirmar");
  expect(String(resultado.comRascunho)).not.toContain("Como posso ajudar?");
  expect(String(resultado.vazio)).not.toContain("Rascunho de chamado");
});

it("mostra a consulta, o prazo decidido pelo servidor e a origem dos dados", () => {
  const stdout = execFileSync(
    process.execPath,
    ["--import", "tsx", "--input-type=module", "-e", renderizar],
    { cwd: pastaWeb, encoding: "utf8" },
  );
  const resultado: unknown = JSON.parse(stdout);
  expect(resultado).toMatchObject({
    consulta: expect.stringContaining("Escolha um chamado para consultar"),
    selecionado: expect.stringContaining("Encaminhado à equipe N2"),
    cache: expect.stringContaining("O status pode ter mudado"),
    erroConsulta: expect.stringContaining("Serviço de chamados indisponível"),
    semChamados: expect.stringContaining("Você não tem chamados"),
    carregandoChamados: expect.stringContaining("Carregando chamados"),
  });
  if (
    !resultado ||
    typeof resultado !== "object" ||
    !("selecionado" in resultado) ||
    !("consulta" in resultado)
  )
    return;
  expect(String(resultado.selecionado)).toContain("19 out, 14:20");
  expect(String(resultado.selecionado)).toContain("Vencido");
  expect(String(resultado.selecionado)).toContain("Nova previsão de atendimento");
  expect(String(resultado.consulta)).not.toContain("Vencido");
});

it("preserva os limites acessíveis do rascunho e do painel de chamados", () => {
  const stdout = execFileSync(
    process.execPath,
    ["--import", "tsx", "--input-type=module", "-e", renderizar],
    { cwd: pastaWeb, encoding: "utf8" },
  );
  const resultado: unknown = JSON.parse(stdout);
  if (
    !resultado ||
    typeof resultado !== "object" ||
    !("selecionado" in resultado) ||
    !("comRascunho" in resultado)
  )
    return;
  expect(String(resultado.comRascunho)).toContain('aria-label="Rascunho de chamado"');
  expect(String(resultado.comRascunho)).toContain('class="draft-actions"');
  expect(String(resultado.selecionado)).toContain('aria-label="Seus chamados"');
  expect(String(resultado.selecionado)).toContain('aria-label="Escolha um chamado para consultar"');
  expect(String(resultado.selecionado)).toContain('aria-label="Detalhes do chamado INC-20311"');
  expect(String(resultado.selecionado)).toContain('aria-pressed="true"');
  expect(String(resultado.selecionado)).toContain("Solicitar reabertura");
  expect(String(resultado.selecionado)).toContain("Adicionar informação");
  expect(String(resultado.comRascunho)).toContain("Confirmar");
  expect(String(resultado.comRascunho)).toContain("Editar");
  expect(String(resultado.comRascunho)).toContain("Cancelar");
});

it("distingue complemento e reabertura em confirmação, espera e recibo", () => {
  const stdout = execFileSync(
    process.execPath,
    ["--import", "tsx", "--input-type=module", "-e", renderizar],
    { cwd: pastaWeb, encoding: "utf8" },
  );
  const resultado: unknown = JSON.parse(stdout);
  expect(resultado).toMatchObject({
    atualizacao: expect.stringContaining("As informações serão adicionadas ao chamado vinculado"),
    atualizacaoVerificando: expect.stringContaining("Aguardando o recibo do serviço de chamados"),
    atualizacaoRecibo: expect.stringContaining("Chamado INC-20311 atualizado"),
    reabertura: expect.stringContaining("A solicitação de reabertura será enviada"),
    reaberturaRecibo: expect.stringContaining("Chamado INC-20311 reaberto"),
    selecionado: expect.stringContaining("Solicitar reabertura"),
  });
  if (
    !resultado ||
    typeof resultado !== "object" ||
    !("atualizacaoRecibo" in resultado) ||
    !("reaberturaRecibo" in resultado) ||
    !("atualizacao" in resultado)
  )
    return;
  expect(String(resultado.atualizacaoRecibo)).not.toContain("Chamado INC-20311 criado");
  expect(String(resultado.reaberturaRecibo)).not.toContain("Chamado INC-20311 criado");
  expect(String(resultado.atualizacao)).toContain('aria-label="Rascunho de atualização"');
  expect(String(resultado.atualizacao)).toContain("Chamado INC-20311");
});
