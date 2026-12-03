import {
  CamposEditaveisRascunhoSchema,
  type CamposRascunho,
  type Entrada,
  type EstadoConversa,
  type Operacao,
  type Rascunho,
} from "@nexo/shared";
import { avaliarDuplicidade } from "../domain/duplicidade";
import type { ChamadoCandidato } from "../domain/duplicidade";
import { classificarPrioridade } from "../domain/prioridade";
import { contarPergunta } from "../domain/orcamento-perguntas";
import { validarRascunho } from "../domain/rascunho";
import { avaliarCompromisso, avaliarVencimento } from "../domain/vencimento";
import { lerOpcaoDeAfetados } from "./opcoes-rapidas";
import { comRascunho, paraAnalista, resultado, tipoDaOperacao } from "./decidir-comum";
import { decidirMensagem } from "./decidir-mensagem";
import type { RespostaKernel } from "./respostas";
import type { ContextoKernel, Decisao } from "./decidir-tipos";
export type { ContextoKernel, Decisao } from "./decidir-tipos";
function revisaoMudou(estado: EstadoConversa): Decisao {
  return resultado(estado, "rejeitar", { codigo: "rascunho_desatualizado" });
}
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
    calendario: contexto.calendario,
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
      return decidirMensagem(estado, entrada, contexto, confirmar);
  }
}
