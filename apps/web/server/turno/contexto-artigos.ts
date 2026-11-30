import { z } from "zod";

export type EquipamentoDoDono = { id: string; tipo: string; modelo: string; sistema: string };
export type ArtigoDoTurno = {
  id: string;
  titulo: string;
  corpo: string;
  aplicaA: unknown;
  aplicabilidade: "compativel" | "incompativel" | "indefinida";
  motivoAplicabilidade: string;
};

const AlvoSchema = z.object({ sistema: z.string().min(1), erro: z.string().optional() });

function sistemasDaMensagem(texto: string): string[] {
  return [...new Set([...texto.matchAll(/\bWindows\s+(10|11)\b/giu)].map((achado) => `Windows ${achado[1]}`))];
}

function relevanteParaErro(texto: string, erro: string | undefined): boolean {
  return !!erro && new RegExp(`(?:^|\\D)${erro.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:\\D|$)`, "u").test(texto);
}

/** Marca incompatibilidade de sistema apenas quando o dispositivo é inequívoco. */
export function prepararArtigos(artigos: readonly Omit<ArtigoDoTurno, "aplicabilidade" | "motivoAplicabilidade">[], equipamentos: readonly EquipamentoDoDono[], texto: string): { artigos: ArtigoDoTurno[]; descartes: Array<{ oQue: string; motivo: string }> } {
  const daMensagem = sistemasDaMensagem(texto);
  const doCadastro = [...new Set(equipamentos.map((item) => item.sistema))];
  const sistemas = [...new Set([...daMensagem, ...doCadastro])];
  const artigosDoTurno: ArtigoDoTurno[] = artigos.map((artigo) => {
    const alvo = AlvoSchema.safeParse(artigo.aplicaA);
    if (!alvo.success) return { ...artigo, aplicabilidade: "indefinida", motivoAplicabilidade: "Artigo sem restrição de sistema verificada." };
    if (sistemas.length !== 1) return { ...artigo, aplicabilidade: "indefinida", motivoAplicabilidade: sistemas.length ? "Mensagem e cadastro indicam sistemas diferentes; confirmar o equipamento." : "Sistema do equipamento não identificado." };
    if (sistemas[0] === alvo.data.sistema) return { ...artigo, aplicabilidade: "compativel", motivoAplicabilidade: `Aplicável a ${alvo.data.sistema}.` };
    return { ...artigo, aplicabilidade: "incompativel", motivoAplicabilidade: `O artigo vale para ${alvo.data.sistema}; o equipamento informado usa ${sistemas[0]}.` };
  });
  const descartes = artigosDoTurno.flatMap((artigo) => {
    const alvo = AlvoSchema.safeParse(artigo.aplicaA);
    return artigo.aplicabilidade === "incompativel" && alvo.success && relevanteParaErro(texto, alvo.data.erro)
      ? [{ oQue: artigo.titulo, motivo: artigo.motivoAplicabilidade }]
      : [];
  });
  return { artigos: artigosDoTurno, descartes };
}
