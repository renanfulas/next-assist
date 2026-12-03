import type { ComandoConsole, EstadoConversa } from "@nexo/shared";
import type { Prioridade } from "./prioridade";
import type { RegraId } from "./regras";

export type NivelAtendimento = "N1" | "N2";
export type PlanoTransferencia = {
  nivel: NivelAtendimento;
  motivo: string;
  numeroChamado: string | null;
  sincronizarChamado: boolean;
};

/** O vínculo com chamado é opcional; a conversa entra na fila em qualquer caso. */
export function planejarTransferencia({
  regraIds,
  prioridade,
  numeroChamado,
}: {
  regraIds: readonly RegraId[];
  prioridade: Prioridade | null;
  numeroChamado: string | null;
}): PlanoTransferencia {
  const vencido = regraIds.includes("transferencia.vencido");
  const critica = prioridade === "critica" || regraIds.includes("prioridade.critica");
  const nivel: NivelAtendimento = vencido || critica ? "N2" : "N1";
  const motivo = vencido
    ? "Chamado vencido"
    : critica
      ? "Prioridade crítica"
      : regraIds.includes("transferencia.pedido-explicito")
        ? "Pedido de atendimento humano"
        : regraIds.includes("transferencia.baixa-confianca")
          ? "Decisão sem segurança suficiente"
          : regraIds.includes("transferencia.compromisso")
            ? "Compromisso antes da resposta prevista"
            : "Encaminhamento para atendimento humano";
  return { nivel, motivo, numeroChamado, sincronizarChamado: numeroChamado !== null };
}

export type ResultadoTransicao =
  | {
      resultado: "aplicada";
      estado: EstadoConversa;
      evento:
        | "AtendimentoAssumido"
        | "AtendimentoDevolvido"
        | "AtendimentoEncerrado"
        | "MensagemAnalista";
      statusChamado: "em_andamento" | "resolvido" | null;
    }
  | { resultado: "conflito"; estado: EstadoConversa }
  | { resultado: "negada"; estado: EstadoConversa; motivo: string };

/** Aplica apenas a transição de negócio. O orquestrador persiste evento e sincronização. */
export function transicionarAtendimento(
  estado: EstadoConversa,
  comando: ComandoConsole,
  analistaId: string,
): ResultadoTransicao {
  if (!analistaId.trim())
    return { resultado: "negada", estado, motivo: "Analista não identificado." };
  if (comando.versaoEsperada !== estado.versao) return { resultado: "conflito", estado };
  if (comando.tipo === "assumir") {
    if (estado.estado !== "aguardando_analista" || estado.analistaResponsavel !== null) {
      return { resultado: "negada", estado, motivo: "A conversa não está disponível na fila." };
    }
    return {
      resultado: "aplicada",
      estado: {
        ...estado,
        estado: "analista_atendendo",
        analistaResponsavel: analistaId,
        versao: estado.versao + 1,
      },
      evento: "AtendimentoAssumido",
      statusChamado: "em_andamento",
    };
  }
  if (
    comando.tipo === "devolver" &&
    estado.estado === "aguardando_analista" &&
    estado.analistaResponsavel === null
  ) {
    if (!comando.nota.trim())
      return {
        resultado: "negada",
        estado,
        motivo: "Informe uma nota para devolver ao assistente.",
      };
    return {
      resultado: "aplicada",
      estado: { ...estado, estado: "agent", versao: estado.versao + 1 },
      evento: "AtendimentoDevolvido",
      statusChamado: null,
    };
  }
  if (estado.estado !== "analista_atendendo" || estado.analistaResponsavel !== analistaId) {
    return {
      resultado: "negada",
      estado,
      motivo: "Somente o analista responsável pode agir nesta conversa.",
    };
  }
  if (comando.tipo === "devolver") {
    if (!comando.nota.trim())
      return {
        resultado: "negada",
        estado,
        motivo: "Informe uma nota para devolver ao assistente.",
      };
    return {
      resultado: "aplicada",
      estado: { ...estado, estado: "agent", analistaResponsavel: null, versao: estado.versao + 1 },
      evento: "AtendimentoDevolvido",
      statusChamado: null,
    };
  }
  if (comando.tipo === "encerrar") {
    return {
      resultado: "aplicada",
      estado: {
        ...estado,
        estado: "encerrada",
        analistaResponsavel: null,
        versao: estado.versao + 1,
      },
      evento: "AtendimentoEncerrado",
      statusChamado: comando.resolverChamado ? "resolvido" : null,
    };
  }
  if (!comando.texto.trim())
    return { resultado: "negada", estado, motivo: "Escreva a mensagem antes de enviar." };
  return {
    resultado: "aplicada",
    estado: { ...estado, versao: estado.versao + 1 },
    evento: "MensagemAnalista",
    statusChamado: null,
  };
}
