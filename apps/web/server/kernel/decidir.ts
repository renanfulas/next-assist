import {
  CamposEditaveisRascunhoSchema,
  type CamposRascunho,
  type Chamado,
  type Entrada,
  type EstadoConversa,
  type Operacao,
  type Proposta,
  type Rascunho,
} from "@nexo/shared";
import { avaliarDuplicidade, type AvaliacaoDuplicidade } from "../domain/duplicidade";
import type { ChamadoCandidato } from "../domain/duplicidade";
import { avaliarEscopo, classificarAssuntoMensagem } from "../domain/escopo";
import { detectarPedidoAbertura, type PedidoAbertura } from "../domain/pedido-abertura";
import { detectarPedidoAtualizacao } from "../domain/pedido-atualizacao";
import { detectarPedidoHumano } from "../domain/pedido-humano";
import { classificarPrioridade, type Prioridade } from "../domain/prioridade";
import { contarPergunta } from "../domain/orcamento-perguntas";
import { validarRascunho } from "../domain/rascunho";
import { POLITICA, type RegraId } from "../domain/regras";
import { avaliarBaixaConfianca } from "../domain/seguranca";
import { triarConsentimentoPorTexto } from "../domain/consentimento";
import { avaliarCompromisso, avaliarVencimento } from "../domain/vencimento";
import { lerOpcaoDeAfetados } from "./opcoes-rapidas";
import type { RespostaKernel } from "./respostas";

export type ContextoKernel = {
  donoId: string;
  agora: Date;
  prioridade: Prioridade | null;
  candidatos: readonly ChamadoCandidato[];
  operacaoId: string;
  proposta?: Proposta;
  camposPropostos?: CamposRascunho;
  operacaoDoRascunho?: { status: "pendente" | "aplicada" | "recusada"; revisao: number } | null;
  chamadoSelecionado?: Chamado | null;
  consultaAtual?: boolean;
  respostaArtigo?: { artigoId: string; texto: string } | null;
  statusPendente?: boolean;
  indicadorSeguranca?: number | null;
  compromissoEm?: Date | null;
  prazoPrevistoEm?: Date | null;
};

export type Decisao = {
  estado: EstadoConversa;
  acao: "responder" | "rascunho" | "transferir" | "confirmar" | "rejeitar" | "pausado";
  /** Código e dados da resposta; o texto é redigido em `server/redacao/respostas.ts`. */
  resposta: RespostaKernel;
  regras: RegraId[];
  operacao: Operacao | null;
};

type Mensagem = Extract<Entrada, { tipo: "mensagem" }>;
type TipoOperacaoRascunho = "criar_chamado" | "atualizar_chamado" | "reabrir_chamado";

function resultado(
  estado: EstadoConversa,
  acao: Decisao["acao"],
  resposta: RespostaKernel,
  regras: RegraId[] = [],
  operacao: Operacao | null = null,
): Decisao {
  return { estado, acao, resposta, regras, operacao };
}

function comRascunho(estado: EstadoConversa, rascunho: Rascunho | null): EstadoConversa {
  return { ...estado, versao: estado.versao + 1, rascunho };
}

function paraAnalista(estado: EstadoConversa): EstadoConversa {
  return { ...estado, estado: "aguardando_analista", versao: estado.versao + 1 };
}

function revisaoMudou(estado: EstadoConversa): Decisao {
  return resultado(estado, "rejeitar", { codigo: "rascunho_desatualizado" });
}

function tipoDaOperacao(duplicidade: AvaliacaoDuplicidade): TipoOperacaoRascunho {
  if (duplicidade.acao === "atualizar") return "atualizar_chamado";
  if (duplicidade.acao === "reabrir") return "reabrir_chamado";
  return "criar_chamado";
}

// ---------------------------------------------------------------------------
// Consentimento por texto
// ---------------------------------------------------------------------------

/**
 * A intenção de confirmar vem do modelo, com evidência literal da mensagem atual. O kernel exige
 * autor, mensagem e revisão exibida, e a triagem do domínio barra o que nunca é autorização.
 */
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

function confirmar(estado: EstadoConversa, contexto: ContextoKernel): Decisao {
  const rascunho = estado.rascunho;
  if (!rascunho) return resultado(estado, "rejeitar", { codigo: "sem_rascunho" });

  const validacao = validarRascunho(rascunho.campos, contexto.prioridade);
  if (!validacao.pronto) {
    return resultado(
      estado,
      "rejeitar",
      { codigo: "campos_faltando_envio", faltando: validacao.faltando },
      validacao.regraIds,
    );
  }

  const alvo = rascunho.campos.numeroChamadoAlvo;
  const duplicidade = avaliarDuplicidade({
    donoId: contexto.donoId,
    titulo: validacao.chamado.titulo,
    categoria: validacao.chamado.categoria,
    chamados: contexto.candidatos,
    agora: contexto.agora,
    ...(alvo ? { numeroSelecionado: alvo } : {}),
  });
  if (duplicidade.acao === "esclarecer") {
    return resultado(estado, "rejeitar", { codigo: "duplicidade_ambigua" }, duplicidade.regraIds);
  }

  // A confirmação só autoriza o destino exibido; se ele mudou, apresenta nova revisão.
  const tipo = tipoDaOperacao(duplicidade);
  const destinoExibido = rascunho.campos.acaoAlvo ?? "criar_chamado";
  if (destinoExibido !== tipo) {
    const numeroChamadoAlvo = duplicidade.acao === "criar" ? null : duplicidade.numeroChamado;
    const revisado: Rascunho = {
      ...rascunho,
      revisao: rascunho.revisao + 1,
      campos: { ...rascunho.campos, acaoAlvo: tipo, numeroChamadoAlvo },
    };
    return resultado(
      comRascunho(estado, revisado),
      "rascunho",
      { codigo: "destino_alterado", destino: tipo },
      duplicidade.regraIds,
    );
  }

  if (tipo === "reabrir_chamado" && contexto.statusPendente) {
    return resultado(
      estado,
      "rejeitar",
      { codigo: "sincronizacao_pendente" },
      duplicidade.regraIds,
    );
  }

  const payload =
    duplicidade.acao === "criar"
      ? { ...validacao.chamado, donoId: contexto.donoId }
      : duplicidade.acao === "reabrir"
        ? { numeroChamado: duplicidade.numeroChamado, motivo: validacao.chamado.descricao }
        : { numeroChamado: duplicidade.numeroChamado, texto: validacao.chamado.descricao };
  const operacao: Operacao = {
    operacaoId: contexto.operacaoId,
    conversaId: estado.conversaId,
    rascunhoId: rascunho.id,
    revisao: rascunho.revisao,
    sequencia: null,
    tipo,
    donoId: contexto.donoId,
    payload,
  };
  return resultado(
    estado,
    "confirmar",
    { codigo: "envio_autorizado" },
    [...validacao.regraIds, ...duplicidade.regraIds],
    operacao,
  );
}

// ---------------------------------------------------------------------------
// Tratadores por tipo de entrada
// ---------------------------------------------------------------------------

function aoSelecionarChamado(
  estado: EstadoConversa,
  entrada: Extract<Entrada, { tipo: "selecionar_chamado" }>,
  contexto: ContextoKernel,
): Decisao {
  const chamado = contexto.chamadoSelecionado;
  if (!chamado || chamado.numero !== entrada.numeroChamado || chamado.donoId !== contexto.donoId) {
    return resultado(estado, "rejeitar", { codigo: "chamado_indisponivel" }, ["privacidade.dono"]);
  }
  if (!contexto.consultaAtual) {
    return resultado(estado, "rejeitar", { codigo: "consulta_desatualizada" }, [
      "privacidade.dono",
    ]);
  }
  const vencimento = avaliarVencimento({
    chamado,
    agora: contexto.agora,
    calendario: { feriados: [] },
  });
  if (vencimento.vencido) {
    return resultado(
      paraAnalista(estado),
      "transferir",
      { codigo: "chamado_vencido", numeroChamado: chamado.numero },
      ["privacidade.dono", ...vencimento.regraIds],
    );
  }
  return resultado(
    estado,
    "responder",
    { codigo: "chamado_selecionado", numeroChamado: chamado.numero },
    ["privacidade.dono"],
  );
}

/** Uma revisão já enviada (ou recusada) não aceita nova escrita sobre ela. */
function bloqueioPorEnvio(
  estado: EstadoConversa,
  entrada: Entrada,
  contexto: ContextoKernel,
): Decisao | null {
  const operacao = contexto.operacaoDoRascunho;
  if (operacao?.status === "pendente" || operacao?.status === "aplicada") {
    if (entrada.tipo === "confirmar_rascunho") {
      return resultado(estado, "pausado", { codigo: "revisao_ja_enviada" });
    }
    if (
      entrada.tipo === "editar_rascunho" ||
      entrada.tipo === "cancelar_rascunho" ||
      entrada.tipo === "resposta_rapida"
    ) {
      return resultado(estado, "rejeitar", { codigo: "revisao_enviada_sem_edicao" });
    }
    if (entrada.tipo === "mensagem" && operacao.status === "pendente") {
      return resultado(estado, "rejeitar", { codigo: "envio_em_verificacao" });
    }
  }
  const tentaConfirmar =
    entrada.tipo === "confirmar_rascunho" ||
    (entrada.tipo === "mensagem" && contexto.proposta?.acao === "confirmar_rascunho");
  if (
    operacao?.status === "recusada" &&
    operacao.revisao === estado.rascunho?.revisao &&
    tentaConfirmar
  ) {
    return resultado(estado, "rejeitar", { codigo: "revisao_recusada" });
  }
  return null;
}

function aoEditar(
  estado: EstadoConversa,
  entrada: Extract<Entrada, { tipo: "editar_rascunho" }>,
): Decisao {
  const atual = estado.rascunho;
  if (!atual || atual.id !== entrada.rascunhoId || atual.revisao !== entrada.revisaoEsperada) {
    return revisaoMudou(estado);
  }
  // O contrato já descarta campos calculados; repetir aqui mantém o kernel seguro sozinho.
  const campos = CamposEditaveisRascunhoSchema.parse(entrada.campos);
  if (Object.keys(campos).length === 0) {
    return resultado(estado, "rejeitar", { codigo: "nenhum_campo_editavel" });
  }
  // Mudar quem é afetado invalida a prioridade calculada.
  const novo: Rascunho = {
    ...atual,
    revisao: atual.revisao + 1,
    campos: { ...atual.campos, ...campos, ...(campos.afetados ? { prioridade: null } : {}) },
  };
  return resultado(comRascunho(estado, novo), "rascunho", { codigo: "rascunho_atualizado" });
}

function aoCancelar(
  estado: EstadoConversa,
  entrada: Extract<Entrada, { tipo: "cancelar_rascunho" }>,
): Decisao {
  const atual = estado.rascunho;
  if (!atual || atual.id !== entrada.rascunhoId || atual.revisao !== entrada.revisao) {
    return revisaoMudou(estado);
  }
  return resultado(comRascunho(estado, null), "responder", { codigo: "rascunho_cancelado" });
}

function aoConfirmar(
  estado: EstadoConversa,
  entrada: Extract<Entrada, { tipo: "confirmar_rascunho" }>,
  contexto: ContextoKernel,
): Decisao {
  const atual = estado.rascunho;
  if (!atual || atual.id !== entrada.rascunhoId || atual.revisao !== entrada.revisao) {
    return revisaoMudou(estado);
  }
  return confirmar(estado, contexto);
}

function aoResponderRapido(
  estado: EstadoConversa,
  entrada: Extract<Entrada, { tipo: "resposta_rapida" }>,
): Decisao {
  const opcao = lerOpcaoDeAfetados(entrada.opcaoId);
  const atual = estado.rascunho;
  if (
    !opcao ||
    !atual ||
    opcao.rascunhoId !== atual.id ||
    opcao.revisao !== atual.revisao ||
    atual.campos.afetados !== undefined
  ) {
    return resultado(estado, "rejeitar", { codigo: "opcao_indisponivel" });
  }
  if (opcao.valor === "nao_sei") {
    return resultado(estado, "responder", { codigo: "afetados_nao_sei" });
  }
  const urgencia = atual.campos.urgencia;
  const classificacao = urgencia ? classificarPrioridade(opcao.valor, urgencia) : null;
  const prioridade = classificacao?.prioridade ?? null;
  const campos: CamposRascunho = {
    ...atual.campos,
    afetados: opcao.valor,
    impacto: opcao.valor,
    prioridade,
  };
  const validacao = validarRascunho(campos, prioridade);
  const faltando = validacao.pronto ? [] : validacao.faltando;
  const pergunta = contarPergunta(campos.perguntasFeitas, faltando);
  const proximo = comRascunho(estado, {
    ...atual,
    revisao: atual.revisao + 1,
    campos:
      faltando.length === 0 ? campos : { ...campos, perguntasFeitas: pergunta.perguntasFeitas },
  });
  const resposta: RespostaKernel = pergunta.esgotado
    ? { codigo: "orcamento_perguntas_esgotado", faltando }
    : { codigo: "afetados_registrados", faltando };
  return resultado(proximo, "rascunho", resposta, [
    ...(classificacao ? [classificacao.regraId] : []),
    ...validacao.regraIds,
    ...pergunta.regraIds,
  ]);
}

// ---------------------------------------------------------------------------
// Mensagem livre: cada etapa decide ou passa adiante (null), nesta ordem
// ---------------------------------------------------------------------------

/** O modelo sugeriu transferir: só vale com pedido explícito ou prioridade Crítica. */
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

function aoMensagem(estado: EstadoConversa, entrada: Mensagem, contexto: ContextoKernel): Decisao {
  const pedidoAbertura = detectarPedidoAbertura(entrada.texto);
  return (
    transferenciaSugerida(estado, entrada, contexto) ??
    foraDeEscopo(estado, entrada, contexto) ??
    transferenciaNecessaria(estado, entrada, contexto) ??
    pedidoDeAtualizacao(estado, entrada, contexto) ??
    compromissoAntesDoPrazo(estado, contexto) ??
    sobreRascunhoExistente(estado, entrada, contexto, pedidoAbertura) ??
    artigoAntesDaAbertura(estado, entrada, contexto, pedidoAbertura) ??
    proporRascunho(estado, contexto, pedidoAbertura) ??
    respostaDeArtigo(estado, contexto) ??
    resultado(estado, "responder", { codigo: "pedir_detalhes" })
  );
}

// ---------------------------------------------------------------------------
// Entrada única do kernel
// ---------------------------------------------------------------------------

export function decidir(
  estado: EstadoConversa,
  entrada: Entrada,
  contexto: ContextoKernel,
): Decisao {
  if (entrada.conversaId !== estado.conversaId || contexto.donoId !== estado.funcionarioId) {
    return resultado(estado, "rejeitar", { codigo: "conversa_nao_encontrada" }, [
      "privacidade.dono",
    ]);
  }
  if (estado.estado !== "agent") {
    return resultado(estado, "pausado", { codigo: "atendimento_humano" });
  }
  if (entrada.tipo === "selecionar_chamado") return aoSelecionarChamado(estado, entrada, contexto);

  const bloqueio = bloqueioPorEnvio(estado, entrada, contexto);
  if (bloqueio) return bloqueio;

  switch (entrada.tipo) {
    case "pedir_analista":
      return resultado(paraAnalista(estado), "transferir", { codigo: "transferido" }, [
        "transferencia.pedido-explicito",
      ]);
    case "editar_rascunho":
      return aoEditar(estado, entrada);
    case "cancelar_rascunho":
      return aoCancelar(estado, entrada);
    case "confirmar_rascunho":
      return aoConfirmar(estado, entrada, contexto);
    case "resposta_rapida":
      return aoResponderRapido(estado, entrada);
    case "mensagem":
      return aoMensagem(estado, entrada, contexto);
  }
}
