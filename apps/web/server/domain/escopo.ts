import type { RegraId } from "./regras";
import { retirarCitacoes } from "./texto-intencao";

export type AssuntoAtendimento = "ti" | "rh" | "financeiro" | "facilities" | "indeterminado";
export type AvaliacaoEscopo =
  | { acao: "continuar" | "esclarecer"; regraIds: RegraId[] }
  | { acao: "redirecionar"; destino: "rh" | "financeiro" | "facilities"; regraIds: RegraId[] };

const indicadores: ReadonlyArray<{
  assunto: Exclude<AssuntoAtendimento, "indeterminado">;
  padrao: RegExp;
}> = [
  {
    assunto: "ti",
    padrao:
      /\b(?:notebook|computador|vpn|software|sistema|senha|login|impressora|wi-?fi|rede|internet|e-?mail|aplicativo|hardware|erro)\b/iu,
  },
  {
    assunto: "rh",
    padrao:
      /\b(?:holerite|contracheque|f[eé]rias|benef[ií]cios|ponto eletr[oô]nico|folha de pagamento)\b/iu,
  },
  {
    assunto: "financeiro",
    padrao:
      /\b(?:reembolso|nota fiscal|pagamento de fornecedor|presta[cç][aã]o de contas|fatura)\b/iu,
  },
  {
    assunto: "facilities",
    padrao:
      /\b(?:ar condicionado|limpeza|manuten[cç][aã]o predial|banheiro|mesa quebrada|cadeira quebrada)\b/iu,
  },
];
const pedidoSetor =
  /\b(?:quero|preciso|gostaria|pode|poderia|me)\b.{0,25}\b(?:falar|conversar|encaminhar|encaminhe|atendimento|ajuda)\b.{0,25}\b(rh|financeiro|facilities)\b/iu;

/** Classificação conservadora da mensagem atual: departamento da pessoa não é assunto do pedido. */
export function classificarAssuntoMensagem(texto: string): {
  assunto: AssuntoAtendimento;
  evidenciaVerificada: boolean;
  trecho: string | null;
} {
  const mensagem = retirarCitacoes(texto);
  const encontrados = indicadores.flatMap(({ assunto, padrao }) => {
    const trecho = mensagem.match(padrao)?.[0];
    return trecho ? [{ assunto, trecho }] : [];
  });
  const setorExplicito = mensagem.match(pedidoSetor);
  if (setorExplicito?.[1]) {
    const assunto = setorExplicito[1].toLocaleLowerCase("pt-BR") as
      | "rh"
      | "financeiro"
      | "facilities";
    if (!encontrados.some((item) => item.assunto === assunto))
      encontrados.push({ assunto, trecho: setorExplicito[0] });
  }
  if (encontrados.length !== 1)
    return { assunto: "indeterminado", evidenciaVerificada: false, trecho: null };
  const unico = encontrados[0]!;
  return { assunto: unico.assunto, evidenciaVerificada: true, trecho: unico.trecho };
}

/** Recebe um assunto classificado com origem verificada; dúvida não vira recusa de atendimento de TI. */
export function avaliarEscopo({
  assunto,
  evidenciaVerificada,
}: {
  assunto: AssuntoAtendimento;
  evidenciaVerificada: boolean;
}): AvaliacaoEscopo {
  if (assunto === "ti") return { acao: "continuar", regraIds: [] };
  if (assunto === "indeterminado" || !evidenciaVerificada)
    return { acao: "esclarecer", regraIds: [] };
  return { acao: "redirecionar", destino: assunto, regraIds: ["escopo.fora-ti"] };
}
