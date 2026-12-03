import type { Chamado } from "@nexo/shared";
import { POLITICA, type RegraId } from "./regras";

export type ChamadoCandidato = Pick<
  Chamado,
  "numero" | "donoId" | "titulo" | "categoria" | "status" | "resolvidoEm"
>;
const JANELA_REABERTURA_MS = POLITICA.janelaReaberturaDias * 24 * 60 * 60_000;

export type AvaliacaoDuplicidade =
  | { acao: "criar"; regraIds: RegraId[] }
  | { acao: "atualizar" | "reabrir"; numeroChamado: string; regraIds: RegraId[] }
  | { acao: "esclarecer"; numerosPossiveis: string[]; regraIds: RegraId[] };

export type ContextoDuplicidade = {
  donoId: string;
  titulo: string;
  categoria: Chamado["categoria"];
  chamados: readonly ChamadoCandidato[];
  agora: Date;
  numeroSelecionado?: string;
  outroProblemaConfirmado?: boolean;
};

function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function estaElegivel(chamado: ChamadoCandidato, agora: Date): boolean {
  if (chamado.status !== "resolvido") return true;
  if (!chamado.resolvidoEm) return false;
  const resolvido = new Date(chamado.resolvidoEm).getTime();
  const idade = agora.getTime() - resolvido;
  return Number.isFinite(resolvido) && idade >= 0 && idade <= JANELA_REABERTURA_MS;
}

function destino(chamado: ChamadoCandidato): AvaliacaoDuplicidade {
  if (chamado.status === "resolvido") {
    return {
      acao: "reabrir",
      numeroChamado: chamado.numero,
      regraIds: ["privacidade.dono", "reabertura.7-dias"],
    };
  }
  return {
    acao: "atualizar",
    numeroChamado: chamado.numero,
    regraIds: ["privacidade.dono", "duplicidade.aberto"],
  };
}

export function avaliarDuplicidade(contexto: ContextoDuplicidade): AvaliacaoDuplicidade {
  if (!Number.isFinite(contexto.agora.getTime())) throw new Error("Instante inválido.");
  const resolvidosForaJanela = contexto.chamados.filter((chamado) => {
    if (
      chamado.donoId !== contexto.donoId ||
      chamado.categoria !== contexto.categoria ||
      chamado.status !== "resolvido" ||
      !chamado.resolvidoEm
    )
      return false;
    const resolvidoEm = new Date(chamado.resolvidoEm).getTime();
    return (
      Number.isFinite(resolvidoEm) &&
      contexto.agora.getTime() - resolvidoEm > JANELA_REABERTURA_MS &&
      normalizar(chamado.titulo) === normalizar(contexto.titulo)
    );
  });
  const candidatos = contexto.chamados.filter(
    (chamado) =>
      chamado.donoId === contexto.donoId &&
      chamado.categoria === contexto.categoria &&
      estaElegivel(chamado, contexto.agora),
  );

  if (contexto.numeroSelecionado) {
    const escolhido = candidatos.find((chamado) => chamado.numero === contexto.numeroSelecionado);
    if (escolhido) return destino(escolhido);
    if (resolvidosForaJanela.some((chamado) => chamado.numero === contexto.numeroSelecionado)) {
      if (candidatos.length > 0) {
        return {
          acao: "esclarecer",
          numerosPossiveis: candidatos.map((chamado) => chamado.numero),
          regraIds: ["privacidade.dono", "duplicidade.ambigua"],
        };
      }
      return { acao: "criar", regraIds: ["privacidade.dono", "reabertura.fora-janela"] };
    }
    return {
      acao: "esclarecer",
      numerosPossiveis: candidatos.map((c) => c.numero),
      regraIds: ["privacidade.dono", "duplicidade.ambigua"],
    };
  }

  const exatos = candidatos.filter(
    (chamado) => normalizar(chamado.titulo) === normalizar(contexto.titulo),
  );
  if (exatos.length === 1) return destino(exatos[0]!);
  if (exatos.length > 1) {
    return {
      acao: "esclarecer",
      numerosPossiveis: exatos.map((c) => c.numero),
      regraIds: ["privacidade.dono", "duplicidade.ambigua"],
    };
  }
  if (contexto.outroProblemaConfirmado || candidatos.length === 0) {
    return {
      acao: "criar",
      regraIds:
        resolvidosForaJanela.length > 0
          ? ["privacidade.dono", "reabertura.fora-janela"]
          : ["privacidade.dono"],
    };
  }
  return {
    acao: "esclarecer",
    numerosPossiveis: candidatos.map((c) => c.numero),
    regraIds: ["privacidade.dono", "duplicidade.ambigua"],
  };
}
