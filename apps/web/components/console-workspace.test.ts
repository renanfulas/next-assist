import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const renderizar = `
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConsoleWorkspace } from "./components/console-workspace.tsx";
import { conversaExemplo, listaExemplo } from "./components/console-fixtures.ts";
const usuario = { id: "rafael", nome: "Rafael Costa", email: "rafael@nexo.local", area: "Suporte", papel: "analista", nivel: "N2" };
const base = { usuario, lista: listaExemplo, conversa: conversaExemplo, selecionadaId: conversaExemplo.id, filtro: "todas", busca: "", carregandoLista: false, carregandoDetalhe: false, ocupado: false, erro: null, conflito: null, reconectando: false, onFiltro: () => {}, onBusca: () => {}, onSelecionar: () => {}, onComando: async () => true, onAtualizar: () => {}, onSair: () => {} };
const render = props => renderToStaticMarkup(createElement(ConsoleWorkspace, { ...base, ...props }));
process.stdout.write(JSON.stringify({
  fila: render({}),
  conflito: render({ conflito: "A conversa mudou.", conversa: { ...conversaExemplo, versao: 5, estado: "analista_atendendo", analistaResponsavel: "outro" } }),
  minha: render({ conversa: { ...conversaExemplo, estado: "analista_atendendo", analistaResponsavel: "rafael" } }),
  vazio: render({ lista: [], conversa: null, selecionadaId: null }),
}));
`;

it("mostra ações somente quando Rafael pode atuar e apresenta conflito atualizado", () => {
  const pastaWeb = fileURLToPath(new URL("../", import.meta.url));
  const resultado: unknown = JSON.parse(
    execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", renderizar], {
      cwd: pastaWeb,
      encoding: "utf8",
    }),
  );
  expect(resultado).toMatchObject({
    fila: expect.stringContaining("Assumir atendimento"),
    conflito: expect.stringContaining("A conversa mudou."),
    minha: expect.stringContaining("Encerrar atendimento"),
    vazio: expect.stringContaining("Nenhuma conversa neste filtro."),
  });
  if (
    !resultado ||
    typeof resultado !== "object" ||
    !("conflito" in resultado) ||
    !("minha" in resultado)
  )
    return;
  expect(String(resultado.conflito)).not.toContain("Encerrar atendimento");
  expect(String(resultado.minha)).toContain("Mensagem para o funcionário");
});
