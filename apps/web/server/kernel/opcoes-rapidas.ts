import { AfetadosSchema as AfetadosContratoSchema, type EstadoConversa } from "@nexo/shared";
import { z } from "zod";

/** Os afetados do contrato mais "Não sei", que só existe como resposta rápida. */
const AfetadosSchema = z.enum([...AfetadosContratoSchema.options, "nao_sei"]);
export type OpcaoAfetados = z.infer<typeof AfetadosSchema>;

const textos: Record<OpcaoAfetados, string> = {
  pessoa: "Só eu",
  equipe: "Minha equipe",
  empresa: "Toda a empresa",
  nao_sei: "Não sei",
};

export function opcoesDeAfetados(
  rascunho: NonNullable<EstadoConversa["rascunho"]>,
): Array<{ id: string; texto: string }> {
  return AfetadosSchema.options.map((valor) => ({
    id: `afetados:${rascunho.id}:${rascunho.revisao}:${valor}`,
    texto: textos[valor],
  }));
}

export function lerOpcaoDeAfetados(
  opcaoId: string,
): { rascunhoId: string; revisao: number; valor: OpcaoAfetados; texto: string } | null {
  const partes = /^afetados:(.+):(\d+):(pessoa|equipe|empresa|nao_sei)$/u.exec(opcaoId);
  if (!partes) return null;
  const revisao = Number(partes[2]);
  const valor = AfetadosSchema.safeParse(partes[3]);
  if (!partes[1] || !Number.isSafeInteger(revisao) || revisao < 1 || !valor.success) return null;
  return { rascunhoId: partes[1], revisao, valor: valor.data, texto: textos[valor.data] };
}
