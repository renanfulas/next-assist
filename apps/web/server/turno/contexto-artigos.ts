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

function palavras(texto: string): string[] {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").split(/[^a-z0-9]+/u).filter(Boolean);
}

const termosGenericos = new Set(["acesso", "conta", "corporativa", "falha", "erro", "windows", "service", "desk"]);

/** Só oferece conteúdo literal quando um único artigo é relevante e aplicável. */
export function respostaDeArtigo(artigos: readonly ArtigoDoTurno[], texto: string): { artigoId: string; texto: string } | null {
  const termosMensagem = new Set(palavras(texto));
  const relacionados = artigos.filter((artigo) => {
    const termosTitulo = palavras(artigo.titulo).filter((termo) => (termo.length >= 3 || /^\d+$/u.test(termo)) && !termosGenericos.has(termo));
    return termosTitulo.some((termo) => termosMensagem.has(termo));
  });
  const especificos = relacionados.filter((artigo) => {
    const alvo = AlvoSchema.safeParse(artigo.aplicaA);
    return alvo.success && !!alvo.data.erro && termosMensagem.has(alvo.data.erro);
  });
  // Um erro específico conhecido prevalece sobre orientações genéricas do mesmo tema.
  const candidatos = (especificos.length ? especificos : relacionados).filter((artigo) => {
    const alvo = AlvoSchema.safeParse(artigo.aplicaA);
    return !alvo.success || artigo.aplicabilidade === "compativel";
  });
  const artigo = candidatos.length === 1 ? candidatos[0] : undefined;
  return artigo ? { artigoId: artigo.id, texto: artigo.corpo } : null;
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
