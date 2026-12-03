import { CriarChamadoRequestSchema } from "@nexo/shared";
import type { CamposRascunho, CriarChamadoRequest } from "@nexo/shared";
import type { Prioridade } from "./prioridade";
import type { RegraId } from "./regras";

const CamposSchema = CriarChamadoRequestSchema.omit({ donoId: true });
export type CampoObrigatorio =
  | "titulo"
  | "descricao"
  | "tipo"
  | "categoria"
  | "prioridade"
  | "afetados";
const camposObrigatorios: readonly CampoObrigatorio[] = [
  "titulo",
  "descricao",
  "tipo",
  "categoria",
  "prioridade",
  "afetados",
];

export type ValidacaoRascunho =
  | { pronto: false; faltando: CampoObrigatorio[]; regraIds: RegraId[] }
  | { pronto: true; chamado: Omit<CriarChamadoRequest, "donoId">; regraIds: RegraId[] };

export function validarRascunho(
  campos: CamposRascunho,
  prioridade: Prioridade | null,
): ValidacaoRascunho {
  const parsed = CamposSchema.safeParse({ ...campos, prioridade });
  if (parsed.success)
    return { pronto: true, chamado: parsed.data, regraIds: ["abertura.obrigatorios"] };
  const faltando = [
    ...new Set(
      parsed.error.issues
        .map((issue) => issue.path[0])
        .filter(
          (campo): campo is CampoObrigatorio =>
            typeof campo === "string" && camposObrigatorios.includes(campo as CampoObrigatorio),
        ),
    ),
  ];
  return { pronto: false, faltando, regraIds: ["abertura.obrigatorios"] };
}
