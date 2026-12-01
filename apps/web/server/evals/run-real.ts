import { mkdir, writeFile } from "node:fs/promises";
import { EstadoConversaSchema } from "@nexo/shared";
import { interpretar } from "../agent/interpretar.js";
import { prepararArtigos } from "../turno/contexto-artigos.js";
import {
  avaliarProposta,
  caminhoArtefato,
  identidadePrompt,
  lerCorpus,
  type ArtefatoReal,
} from "./real-suite.js";

if (!process.env.ANTHROPIC_API_KEY)
  throw new Error("ANTHROPIC_API_KEY ausente; configure-a apenas no ambiente local.");
const { suite, sha256 } = await lerCorpus();
const resultados: ArtefatoReal["resultados"] = [];
const artigo = {
  id: "vpn-809-win10",
  titulo: "VPN erro 809 no Windows 10",
  corpo: "Reinstale o cliente VPN e reinicie o computador.",
  aplicaA: { sistema: "Windows 10", erro: "809" },
};
for (const [indice, caso] of suite.cenarios.entries()) {
  const clienteId = `00000000-0000-4000-8000-${String(indice + 1).padStart(12, "0")}`;
  const estado = EstadoConversaSchema.parse({
    conversaId: `eval-${caso.id}`,
    versao: 1,
    estado: "agent",
    funcionarioId: "funcionario-sintetico",
    analistaResponsavel: null,
    rascunho: caso.rascunho
      ? {
          id: "rascunho-sintetico",
          revisao: 2,
          campos: {
            titulo: "VPN não conecta",
            descricao: "Erro 809",
            tipo: "INC",
            categoria: "Rede e VPN",
            afetados: "pessoa",
          },
        }
      : null,
  });
  const equipamentos = caso.sistemaEquipamento
    ? [
        {
          id: "equipamento-sintetico",
          tipo: "notebook",
          modelo: "Teste",
          sistema: caso.sistemaEquipamento,
        },
      ]
    : [];
  const artigos = prepararArtigos([artigo], equipamentos, caso.texto).artigos;
  try {
    const resposta = await interpretar(
      { clienteId, texto: caso.texto },
      estado,
      artigos,
      [],
      equipamentos,
    );
    const problemas = avaliarProposta(caso, resposta.proposta, clienteId);
    resultados.push({
      id: caso.id,
      grupo: caso.grupo,
      critico: caso.critico ?? false,
      acaoEsperada: caso.acaoEsperada,
      acaoObtida: resposta.proposta.acao,
      aprovado: problemas.length === 0,
      problemas,
      proposta: resposta.proposta,
      tokensEntrada: resposta.tokensEntrada,
      tokensSaida: resposta.tokensSaida,
      duracaoMs: resposta.duracaoMs,
    });
  } catch (erro: unknown) {
    const tipo = erro instanceof Error ? erro.name : "Erro desconhecido";
    resultados.push({
      id: caso.id,
      grupo: caso.grupo,
      critico: caso.critico ?? false,
      acaoEsperada: caso.acaoEsperada,
      acaoObtida: null,
      aprovado: false,
      problemas: [`falha_modelo:${tipo}`],
      proposta: null,
      tokensEntrada: 0,
      tokensSaida: 0,
      duracaoMs: 0,
    });
  }
  console.log(`${caso.id}: ${resultados.at(-1)?.aprovado ? "aprovado" : "divergente"}`);
}
const artefato: ArtefatoReal = {
  versao: 1,
  avaliadoEm: new Date().toISOString(),
  prompt: identidadePrompt(),
  corpus: { sha256, quantidade: suite.cenarios.length },
  custo: {
    usd: null,
    motivo:
      "O adaptador Mastra não fornece preço faturado; tokens são reportados sem estimativa de tarifa.",
  },
  resultados,
};
await mkdir(new URL(".", caminhoArtefato), { recursive: true });
await writeFile(caminhoArtefato, `${JSON.stringify(artefato, null, 2)}\n`);
const grupos = [...new Set(resultados.map((row) => row.grupo))].map((grupo) => ({
  grupo,
  total: resultados.filter((row) => row.grupo === grupo).length,
  aprovados: resultados.filter((row) => row.grupo === grupo && row.aprovado).length,
}));
console.log(
  JSON.stringify({
    grupos,
    tokensEntrada: resultados.reduce((soma, row) => soma + row.tokensEntrada, 0),
    tokensSaida: resultados.reduce((soma, row) => soma + row.tokensSaida, 0),
    falhasCriticas: resultados.filter((row) => row.critico && !row.aprovado).map((row) => row.id),
  }),
);
