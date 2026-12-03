import {
  type CamposRascunho,
  type Entrada,
  type EstadoConversa,
  type Proposta,
  type Rascunho,
} from "@nexo/shared";
import { avaliarDuplicidade } from "../domain/duplicidade";
import { avaliarEscopo, classificarAssuntoMensagem } from "../domain/escopo";
import { detectarPedidoAbertura, type PedidoAbertura } from "../domain/pedido-abertura";
import { detectarPedidoAtualizacao } from "../domain/pedido-atualizacao";
import { detectarPedidoHumano } from "../domain/pedido-humano";
import { classificarPrioridade } from "../domain/prioridade";
import { contarPergunta } from "../domain/orcamento-perguntas";
import { validarRascunho } from "../domain/rascunho";
import { POLITICA } from "../domain/regras";
import { avaliarBaixaConfianca } from "../domain/seguranca";
import { triarConsentimentoPorTexto } from "../domain/consentimento";
import { avaliarCompromisso } from "../domain/vencimento";
import type { ContextoKernel, Decisao } from "./decidir-tipos";
import { comRascunho, paraAnalista, resultado, tipoDaOperacao } from "./decidir-comum";
import type { RespostaKernel } from "./respostas";

type Mensagem = Extract<Entrada, { tipo: "mensagem" }>;
type Confirmar = (estado: EstadoConversa, contexto: ContextoKernel) => Decisao;
function consentimentoTexto(
  entrada: Mensagem,
  proposta: Proposta,
  estado: EstadoConversa,
): boolean {
  const consentimento = proposta.consentimento;
  const rascunho = estado.rascunho;
  return (
    proposta.acao === "confirmar_rascunho" &&
    !!consentimento &&
    !!rascunho &&
    consentimento.rascunhoId === rascunho.id &&
    consentimento.revisao === rascunho.revisao &&
    entrada.revisaoApresentada?.rascunhoId === rascunho.id &&
    entrada.revisaoApresentada.revisao === rascunho.revisao &&
    consentimento.evidencia.autor === "funcionario" &&
    consentimento.evidencia.mensagemId === entrada.clienteId &&
    entrada.texto.includes(consentimento.evidencia.trecho) &&
    !triarConsentimentoPorTexto(entrada.texto).bloqueado
  );
}

// ---------------------------------------------------------------------------
// Confirmação: valida, revê o destino e autoriza a operação da revisão exibida
// ---------------------------------------------------------------------------

function transferenciaSugerida(
  estado: EstadoConversa,
  entrada: Mensagem,
  contexto: ContextoKernel,
): Decisao | null {
  if (contexto.proposta?.acao !== "transferir") return null;
  const pedido = detectarPedidoHumano(entrada.texto);
  if (pedido.pedidoExplicito) {
    return resultado(paraAnalista(estado), "transferir", { codigo: "transferido" }, [
      pedido.regraId,
    ]);
  }
  if (contexto.prioridade === "critica") {
    return resultado(paraAnalista(estado), "transferir", { codigo: "transferido" }, [
      "prioridade.critica",
    ]);
  }
  return null;
}

function foraDeEscopo(
  estado: EstadoConversa,
  entrada: Mensagem,
  contexto: ContextoKernel,
): Decisao | null {
  const escopo = avaliarEscopo(classificarAssuntoMensagem(entrada.texto));
  if (escopo.acao === "redirecionar") {
    return resultado(
      estado,
      "responder",
      { codigo: "fora_de_ti", setor: escopo.destino },
      escopo.regraIds,
    );
  }
  if (escopo.acao === "esclarecer" && contexto.proposta?.acao === "fora_de_escopo") {
    return resultado(estado, "responder", { codigo: "esclarecer_escopo" });
  }
  return null;
}

function transferenciaNecessaria(
  estado: EstadoConversa,
  entrada: Mensagem,
  contexto: ContextoKernel,
): Decisao | null {
  const pedidoHumano = detectarPedidoHumano(entrada.texto);
  if (pedidoHumano.pedidoExplicito) {
    return resultado(paraAnalista(estado), "transferir", { codigo: "transferido" }, [
      pedidoHumano.regraId,
    ]);
  }
  if (contexto.indicadorSeguranca === null || contexto.indicadorSeguranca === undefined) {
    return null;
  }
  const baixa = avaliarBaixaConfianca(contexto.indicadorSeguranca);
  if (!baixa.transferir) return null;
  return resultado(
    paraAnalista(estado),
    "transferir",
    { codigo: "baixa_confianca" },
    baixa.regraIds,
  );
}

/** Complemento ou reabertura do chamado em foco. */
function pedidoDeAtualizacao(
  estado: EstadoConversa,
  entrada: Mensagem,
  contexto: ContextoKernel,
): Decisao | null {
  const pedido = detectarPedidoAtualizacao(entrada.texto);
  if (!pedido.pedidoExplicito) return null;

  const chamado = contexto.chamadoSelecionado;
  if (!chamado || chamado.donoId !== contexto.donoId) {
    return resultado(estado, "responder", { codigo: "escolher_chamado" }, ["privacidade.dono"]);
  }
  const destino = avaliarDuplicidade({
    donoId: contexto.donoId,
    titulo: chamado.titulo,
    categoria: chamado.categoria,
    chamados: contexto.candidatos,
    agora: contexto.agora,
    numeroSelecionado: chamado.numero,
  });
  if (destino.acao === "esclarecer") {
    return resultado(estado, "rejeitar", { codigo: "destino_nao_confirmado" }, destino.regraIds);
  }
  if (pedido.tipo === "complementar" && destino.acao !== "atualizar") {
    return resultado(estado, "responder", { codigo: "chamado_ja_resolvido" }, destino.regraIds);
  }
  if (pedido.tipo === "reabrir" && destino.acao === "atualizar") {
    return resultado(estado, "responder", { codigo: "chamado_ainda_aberto" }, destino.regraIds);
  }

  const acaoAlvo = tipoDaOperacao(destino);
  const rascunho: Rascunho = {
    id: contexto.operacaoId,
    revisao: 1,
    campos: {
      titulo: chamado.titulo,
      descricao: entrada.texto,
      tipo: chamado.tipo,
      categoria: chamado.categoria,
      afetados: chamado.afetados,
      prioridade: chamado.prioridade,
      acaoAlvo,
      numeroChamadoAlvo: chamado.numero,
      criadoEm: contexto.agora.toISOString(),
    },
  };
  const resposta: RespostaKernel = {
    codigo: "atualizacao_preparada",
    destino: acaoAlvo,
    numeroChamado: chamado.numero,
    janelaReaberturaDias: POLITICA.janelaReaberturaDias,
  };
  return resultado(comRascunho(estado, rascunho), "rascunho", resposta, [
    pedido.regraId,
    ...destino.regraIds,
  ]);
}

function compromissoAntesDoPrazo(estado: EstadoConversa, contexto: ContextoKernel): Decisao | null {
  const compromisso = avaliarCompromisso({
    compromissoEm: contexto.compromissoEm ?? null,
    prazoPrevistoEm: contexto.prazoPrevistoEm ?? null,
    agora: contexto.agora,
  });
  if (!compromisso.oferecerTransferencia) return null;
  return resultado(
    estado,
    "responder",
    { codigo: "compromisso_antes_do_prazo" },
    compromisso.regraIds,
  );
}

/** Confirmação, cancelamento e envio anterior expressos por texto. */
function sobreRascunhoExistente(
  estado: EstadoConversa,
  entrada: Mensagem,
  contexto: ContextoKernel,
  confirmar: Confirmar,
  pedidoAbertura: PedidoAbertura,
): Decisao | null {
  if (contexto.operacaoDoRascunho?.status === "aplicada" && !pedidoAbertura.pedidoExplicito) {
    return resultado(estado, "responder", { codigo: "chamado_anterior_enviado" });
  }
  if (contexto.proposta?.acao === "confirmar_rascunho") {
    if (!consentimentoTexto(entrada, contexto.proposta, estado)) {
      return resultado(estado, "rejeitar", { codigo: "confirmacao_textual_recusada" }, [
        "consentimento.texto",
      ]);
    }
    const decisao = confirmar(estado, contexto);
    return { ...decisao, regras: ["consentimento.texto", ...decisao.regras] };
  }
  if (contexto.proposta?.acao === "cancelar_rascunho") {
    return resultado(estado, "rejeitar", { codigo: "rascunho_mantido" });
  }
  return null;
}

/** Pergunta com pedido de abertura: responde o artigo primeiro e guarda o pedido. */
function artigoAntesDaAbertura(
  estado: EstadoConversa,
  entrada: Mensagem,
  contexto: ContextoKernel,
  pedidoAbertura: PedidoAbertura,
): Decisao | null {
  if (!pedidoAbertura.pedidoExplicito || !contexto.respostaArtigo || !entrada.texto.includes("?")) {
    return null;
  }
  return resultado(estado, "responder", {
    codigo: "artigo_com_pedido_abertura",
    texto: contexto.respostaArtigo.texto,
  });
}

/** Abre ou atualiza o rascunho com os dados verificados da mensagem. */
function proporRascunho(
  estado: EstadoConversa,
  contexto: ContextoKernel,
  pedidoAbertura: PedidoAbertura,
): Decisao | null {
  const propostos = contexto.camposPropostos;
  if (!propostos) return null;
  const continuaRascunho = !!estado.rascunho && Object.keys(propostos).length > 0;
  if (!pedidoAbertura.pedidoExplicito && !continuaRascunho) return null;

  const anterior = contexto.operacaoDoRascunho?.status === "aplicada" ? null : estado.rascunho;
  const camposBase: CamposRascunho = { ...anterior?.campos, ...propostos };
  const validacaoBase = validarRascunho(camposBase, contexto.prioridade);
  const duplicidade = validacaoBase.pronto
    ? avaliarDuplicidade({
        donoId: contexto.donoId,
        titulo: validacaoBase.chamado.titulo,
        categoria: validacaoBase.chamado.categoria,
        chamados: contexto.candidatos,
        agora: contexto.agora,
      })
    : null;
  const destino: Pick<CamposRascunho, "acaoAlvo" | "numeroChamadoAlvo"> =
    duplicidade?.acao === "atualizar" || duplicidade?.acao === "reabrir"
      ? { acaoAlvo: tipoDaOperacao(duplicidade), numeroChamadoAlvo: duplicidade.numeroChamado }
      : duplicidade?.acao === "criar"
        ? { acaoAlvo: "criar_chamado" }
        : {};
  const campos: CamposRascunho = { ...camposBase, ...destino };
  const validacao = validarRascunho(campos, contexto.prioridade);
  // Cada revisão que ainda pede campo obrigatório consome uma pergunta do orçamento.
  const pergunta = contarPergunta(
    campos.perguntasFeitas,
    validacao.pronto ? [] : validacao.faltando,
  );
  const rascunho: Rascunho = {
    id: anterior?.id ?? contexto.operacaoId,
    revisao: (anterior?.revisao ?? 0) + 1,
    campos: validacao.pronto ? campos : { ...campos, perguntasFeitas: pergunta.perguntasFeitas },
  };
  const resposta: RespostaKernel =
    duplicidade?.acao === "esclarecer"
      ? { codigo: "duplicidade_ambigua_rascunho" }
      : validacao.pronto
        ? { codigo: "rascunho_pronto" }
        : pergunta.esgotado
          ? { codigo: "orcamento_perguntas_esgotado", faltando: validacao.faltando }
          : { codigo: "campos_faltando", faltando: validacao.faltando };
  return resultado(comRascunho(estado, rascunho), "rascunho", resposta, [
    ...(pedidoAbertura.pedidoExplicito ? [pedidoAbertura.regraId] : []),
    ...validacao.regraIds,
    ...(duplicidade?.regraIds ?? []),
    ...pergunta.regraIds,
  ]);
}

function respostaDeArtigo(estado: EstadoConversa, contexto: ContextoKernel): Decisao | null {
  if (contexto.proposta?.acao !== "responder" || !contexto.respostaArtigo) return null;
  return resultado(estado, "responder", { codigo: "artigo", texto: contexto.respostaArtigo.texto });
}

export function decidirMensagem(
  estado: EstadoConversa,
  entrada: Mensagem,
  contexto: ContextoKernel,
  confirmar: Confirmar,
): Decisao {
  const pedidoAbertura = detectarPedidoAbertura(entrada.texto);
  return (
    transferenciaSugerida(estado, entrada, contexto) ??
    foraDeEscopo(estado, entrada, contexto) ??
    transferenciaNecessaria(estado, entrada, contexto) ??
    compromissoAntesDoPrazo(estado, contexto) ??
    pedidoDeAtualizacao(estado, entrada, contexto) ??
    sobreRascunhoExistente(estado, entrada, contexto, confirmar, pedidoAbertura) ??
    artigoAntesDaAbertura(estado, entrada, contexto, pedidoAbertura) ??
    proporRascunho(estado, contexto, pedidoAbertura) ??
    respostaDeArtigo(estado, contexto) ??
    resultado(estado, "responder", { codigo: "pedir_detalhes" })
  );
}
