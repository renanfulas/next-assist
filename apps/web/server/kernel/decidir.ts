import type {
  CamposRascunho,
  Chamado,
  Entrada,
  EstadoConversa,
  Operacao,
  Proposta,
  Rascunho,
} from "@nexo/shared";
import { z } from "zod";
import { avaliarDuplicidade } from "../domain/duplicidade";
import { validarRascunho } from "../domain/rascunho";
import type { ChamadoCandidato } from "../domain/duplicidade";
import type { Prioridade } from "../domain/prioridade";
import { classificarPrioridade } from "../domain/prioridade";
import { POLITICA, type RegraId } from "../domain/regras";
import { detectarPedidoHumano } from "../domain/pedido-humano";
import { detectarPedidoAbertura } from "../domain/pedido-abertura";
import { detectarPedidoAtualizacao } from "../domain/pedido-atualizacao";
import { avaliarEscopo, classificarAssuntoMensagem } from "../domain/escopo";
import { avaliarBaixaConfianca } from "../domain/seguranca";
import { avaliarCompromisso } from "../domain/vencimento";
import { lerOpcaoDeAfetados } from "./opcoes-rapidas";
import { avaliarVencimento } from "../domain/vencimento";

const zUrgencia = z.enum(["parado", "compromisso_hoje", "com_alternativa", "sem_urgencia"]);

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
  resposta: string;
  regras: RegraId[];
  operacao: Operacao | null;
};

function resultado(
  estado: EstadoConversa,
  acao: Decisao["acao"],
  resposta: string,
  regras: RegraId[] = [],
  operacao: Operacao | null = null,
): Decisao {
  return { estado, acao, resposta, regras, operacao };
}

function textoConfirma(texto: string): boolean {
  return /^(?:sim,?\s*)?(?:pode\s+(?:criar|abrir)|confirmo(?:\s+(?:a abertura|o chamado))?)\s*[.!]?$/iu.test(
    texto.trim(),
  );
}

function consentimentoTexto(
  entrada: Extract<Entrada, { tipo: "mensagem" }>,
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
    textoConfirma(entrada.texto)
  );
}

function confirmar(estado: EstadoConversa, contexto: ContextoKernel): Decisao {
  const rascunho = estado.rascunho;
  if (!rascunho) return resultado(estado, "rejeitar", "Não há rascunho para confirmar.");
  const validacao = validarRascunho(rascunho.campos, contexto.prioridade);
  if (!validacao.pronto)
    return resultado(
      estado,
      "rejeitar",
      `Antes de enviar, informe: ${validacao.faltando.join(", ")}.`,
      validacao.regraIds,
    );
  const alvo = z.string().safeParse(rascunho.campos.numeroChamadoAlvo);
  const destinoEsperado = z
    .enum(["criar_chamado", "atualizar_chamado", "reabrir_chamado"])
    .safeParse(rascunho.campos.acaoAlvo);
  const duplicidade = avaliarDuplicidade({
    donoId: contexto.donoId,
    titulo: validacao.chamado.titulo,
    categoria: validacao.chamado.categoria,
    chamados: contexto.candidatos,
    agora: contexto.agora,
    ...(alvo.success ? { numeroSelecionado: alvo.data } : {}),
  });
  if (duplicidade.acao === "esclarecer")
    return resultado(
      estado,
      "rejeitar",
      "Há chamados parecidos. Escolha o chamado correto ou confirme que é outro problema.",
      duplicidade.regraIds,
    );
  const tipo =
    duplicidade.acao === "atualizar"
      ? "atualizar_chamado"
      : duplicidade.acao === "reabrir"
        ? "reabrir_chamado"
        : "criar_chamado";
  if (
    (!destinoEsperado.success && tipo !== "criar_chamado") ||
    (destinoEsperado.success && destinoEsperado.data !== tipo)
  ) {
    const numeroChamadoAlvo =
      duplicidade.acao === "atualizar" || duplicidade.acao === "reabrir"
        ? duplicidade.numeroChamado
        : null;
    const revisado: Rascunho = {
      ...rascunho,
      revisao: rascunho.revisao + 1,
      campos: { ...rascunho.campos, acaoAlvo: tipo, numeroChamadoAlvo },
    };
    const destinoLegivel =
      tipo === "reabrir_chamado"
        ? "reabertura"
        : tipo === "atualizar_chamado"
          ? "atualização"
          : "criação de novo chamado";
    return resultado(
      { ...estado, versao: estado.versao + 1, rascunho: revisado },
      "rascunho",
      `O destino deste pedido mudou. Revise a ${destinoLegivel} antes de confirmar.`,
      duplicidade.regraIds,
    );
  }
  if (tipo === "reabrir_chamado" && contexto.statusPendente)
    return resultado(
      estado,
      "rejeitar",
      "A sincronização anterior do chamado ainda está pendente. Aguarde antes de reabrir.",
      duplicidade.regraIds,
    );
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
    "Envio autorizado. Verificando o resultado do serviço de chamados.",
    [...validacao.regraIds, ...duplicidade.regraIds],
    operacao,
  );
}

export function decidir(
  estado: EstadoConversa,
  entrada: Entrada,
  contexto: ContextoKernel,
): Decisao {
  if (entrada.conversaId !== estado.conversaId || contexto.donoId !== estado.funcionarioId)
    return resultado(estado, "rejeitar", "Conversa não encontrada.", ["privacidade.dono"]);
  if (estado.estado !== "agent")
    return resultado(estado, "pausado", "A conversa está com o atendimento humano.");
  if (entrada.tipo === "selecionar_chamado") {
    const chamado = contexto.chamadoSelecionado;
    if (!chamado || chamado.numero !== entrada.numeroChamado || chamado.donoId !== contexto.donoId)
      return resultado(estado, "rejeitar", "Este chamado não está disponível para sua conta.", [
        "privacidade.dono",
      ]);
    if (!contexto.consultaAtual)
      return resultado(
        estado,
        "rejeitar",
        "Mostrei dados anteriores. Aguarde a confirmação do serviço antes de encaminhar este chamado.",
        ["privacidade.dono"],
      );
    const vencimento = avaliarVencimento({
      chamado,
      agora: contexto.agora,
      calendario: { feriados: [] },
    });
    if (vencimento.vencido) {
      return resultado(
        { ...estado, estado: "aguardando_analista", versao: estado.versao + 1 },
        "transferir",
        `O prazo original do chamado ${chamado.numero} venceu. Encaminhei sua conversa ao Suporte N2.`,
        ["privacidade.dono", ...vencimento.regraIds],
      );
    }
    return resultado(
      estado,
      "responder",
      `Selecionei o chamado ${chamado.numero}. O prazo original permanece registrado no cartão.`,
      ["privacidade.dono"],
    );
  }
  const operacaoDoRascunho = contexto.operacaoDoRascunho;
  if (operacaoDoRascunho?.status === "pendente" || operacaoDoRascunho?.status === "aplicada") {
    if (entrada.tipo === "confirmar_rascunho")
      return resultado(estado, "pausado", "Esta revisão já foi enviada.");
    if (
      entrada.tipo === "editar_rascunho" ||
      entrada.tipo === "cancelar_rascunho" ||
      entrada.tipo === "resposta_rapida"
    )
      return resultado(
        estado,
        "rejeitar",
        "Esta revisão já foi enviada. Aguarde o recibo ou abra um novo rascunho.",
      );
    if (entrada.tipo === "mensagem" && operacaoDoRascunho.status === "pendente")
      return resultado(
        estado,
        "rejeitar",
        "O envio está em verificação. Aguarde o recibo antes de continuar.",
      );
  }
  if (
    operacaoDoRascunho?.status === "recusada" &&
    operacaoDoRascunho.revisao === estado.rascunho?.revisao &&
    (entrada.tipo === "confirmar_rascunho" ||
      (entrada.tipo === "mensagem" && contexto.proposta?.acao === "confirmar_rascunho"))
  )
    return resultado(
      estado,
      "rejeitar",
      "O serviço recusou esta revisão. Edite o rascunho antes de reenviar.",
    );

  if (entrada.tipo === "pedir_analista") {
    return resultado(
      { ...estado, estado: "aguardando_analista", versao: estado.versao + 1 },
      "transferir",
      "Encaminhei a conversa para um analista.",
      ["transferencia.pedido-explicito"],
    );
  }
  if (entrada.tipo === "mensagem" && contexto.proposta?.acao === "transferir") {
    const pedido = detectarPedidoHumano(entrada.texto);
    if (pedido.pedidoExplicito || contexto.prioridade === "critica") {
      const regras: RegraId[] = pedido.pedidoExplicito
        ? [pedido.regraId]
        : contexto.prioridade === "critica"
          ? ["prioridade.critica"]
          : [];
      return resultado(
        { ...estado, estado: "aguardando_analista", versao: estado.versao + 1 },
        "transferir",
        "Encaminhei a conversa para um analista.",
        regras,
      );
    }
  }
  if (entrada.tipo === "editar_rascunho") {
    const atual = estado.rascunho;
    if (!atual || atual.id !== entrada.rascunhoId || atual.revisao !== entrada.revisaoEsperada)
      return resultado(estado, "rejeitar", "O rascunho mudou. Confira a revisão atual.");
    const permitidos = ["titulo", "descricao", "tipo", "categoria", "afetados"];
    const campos = Object.fromEntries(
      Object.entries(entrada.campos).filter(([chave]) => permitidos.includes(chave)),
    );
    if (Object.keys(campos).length === 0)
      return resultado(estado, "rejeitar", "Nenhum campo editável informado.");
    const novo = {
      ...atual,
      revisao: atual.revisao + 1,
      campos: {
        ...atual.campos,
        ...campos,
        ...(Object.hasOwn(campos, "afetados") ? { prioridade: null } : {}),
      },
    };
    return resultado(
      { ...estado, versao: estado.versao + 1, rascunho: novo },
      "rascunho",
      "Atualizei o rascunho. Confira a nova revisão antes de confirmar.",
    );
  }
  if (entrada.tipo === "cancelar_rascunho") {
    const atual = estado.rascunho;
    if (!atual || atual.id !== entrada.rascunhoId || atual.revisao !== entrada.revisao)
      return resultado(estado, "rejeitar", "O rascunho mudou. Confira a revisão atual.");
    return resultado(
      { ...estado, versao: estado.versao + 1, rascunho: null },
      "responder",
      "Rascunho cancelado.",
    );
  }
  if (entrada.tipo === "confirmar_rascunho") {
    const atual = estado.rascunho;
    if (!atual || atual.id !== entrada.rascunhoId || atual.revisao !== entrada.revisao)
      return resultado(estado, "rejeitar", "O rascunho mudou. Confira a revisão atual.");
    return confirmar(estado, contexto);
  }
  if (entrada.tipo === "resposta_rapida") {
    const opcao = lerOpcaoDeAfetados(entrada.opcaoId);
    const atual = estado.rascunho;
    if (
      !opcao ||
      !atual ||
      opcao.rascunhoId !== atual.id ||
      opcao.revisao !== atual.revisao ||
      ["pessoa", "equipe", "empresa"].includes(String(atual.campos.afetados))
    ) {
      return resultado(
        estado,
        "rejeitar",
        "Esta opção não está mais disponível. Confira a pergunta atual.",
      );
    }
    if (opcao.valor === "nao_sei")
      return resultado(
        estado,
        "responder",
        "Sem problema. Informe quem está sendo afetado quando souber.",
      );
    const urgencia = zUrgencia.safeParse(atual.campos.urgencia);
    const classificacao = urgencia.success
      ? classificarPrioridade(opcao.valor, urgencia.data)
      : null;
    const campos = {
      ...atual.campos,
      afetados: opcao.valor,
      impacto: opcao.valor,
      prioridade: classificacao?.prioridade ?? null,
    };
    const proximo = {
      ...estado,
      versao: estado.versao + 1,
      rascunho: { ...atual, revisao: atual.revisao + 1, campos },
    };
    const validacao = validarRascunho(campos, classificacao?.prioridade ?? null);
    return resultado(
      proximo,
      "rascunho",
      validacao.pronto
        ? "Registrei quem está afetado. Confira a nova revisão antes de confirmar."
        : `Registrei quem está afetado. Ainda preciso esclarecer: ${validacao.faltando.join(", ")}.`,
      [...(classificacao ? [classificacao.regraId] : []), ...validacao.regraIds],
    );
  }
  if (entrada.tipo === "mensagem") {
    const escopo = avaliarEscopo(classificarAssuntoMensagem(entrada.texto));
    if (escopo.acao === "redirecionar") {
      const destino = { rh: "RH", financeiro: "Financeiro", facilities: "Facilities" }[
        escopo.destino
      ];
      return resultado(
        estado,
        "responder",
        `Esse pedido deve ser tratado pelo time de ${destino}. O Nexo Assist atende assuntos de TI.`,
        escopo.regraIds,
      );
    }
    if (escopo.acao === "esclarecer" && contexto.proposta?.acao === "fora_de_escopo") {
      return resultado(
        estado,
        "responder",
        "Pode explicar qual sistema ou equipamento de TI está envolvido? Assim direciono seu pedido corretamente.",
      );
    }
    const pedidoHumano = detectarPedidoHumano(entrada.texto);
    if (pedidoHumano.pedidoExplicito) {
      return resultado(
        { ...estado, estado: "aguardando_analista", versao: estado.versao + 1 },
        "transferir",
        "Encaminhei a conversa para um analista.",
        [pedidoHumano.regraId],
      );
    }
    if (contexto.indicadorSeguranca !== null && contexto.indicadorSeguranca !== undefined) {
      const baixa = avaliarBaixaConfianca(contexto.indicadorSeguranca);
      if (baixa.transferir)
        return resultado(
          { ...estado, estado: "aguardando_analista", versao: estado.versao + 1 },
          "transferir",
          "Não tenho segurança suficiente para continuar automaticamente. Encaminhei sua conversa para um analista.",
          baixa.regraIds,
        );
    }
    const pedidoAtualizacao = detectarPedidoAtualizacao(entrada.texto);
    if (pedidoAtualizacao.pedidoExplicito) {
      const chamado = contexto.chamadoSelecionado;
      if (!chamado || chamado.donoId !== contexto.donoId)
        return resultado(
          estado,
          "responder",
          "Escolha primeiro um chamado seu para complementar ou reabrir.",
          ["privacidade.dono"],
        );
      const destino = avaliarDuplicidade({
        donoId: contexto.donoId,
        titulo: chamado.titulo,
        categoria: chamado.categoria,
        chamados: contexto.candidatos,
        agora: contexto.agora,
        numeroSelecionado: chamado.numero,
      });
      if (destino.acao === "esclarecer")
        return resultado(
          estado,
          "rejeitar",
          "Não consegui confirmar o destino deste chamado. Escolha-o novamente.",
          destino.regraIds,
        );
      if (pedidoAtualizacao.tipo === "complementar" && destino.acao !== "atualizar")
        return resultado(
          estado,
          "responder",
          "Este chamado já foi resolvido. Peça a reabertura para continuar nele.",
          destino.regraIds,
        );
      if (pedidoAtualizacao.tipo === "reabrir" && destino.acao === "atualizar")
        return resultado(
          estado,
          "responder",
          "Este chamado ainda está aberto. Posso preparar um complemento nele.",
          destino.regraIds,
        );
      const acaoAlvo =
        destino.acao === "reabrir"
          ? "reabrir_chamado"
          : destino.acao === "atualizar"
            ? "atualizar_chamado"
            : "criar_chamado";
      const campos: CamposRascunho = {
        titulo: chamado.titulo,
        descricao: entrada.texto,
        tipo: chamado.tipo,
        categoria: chamado.categoria,
        afetados: chamado.afetados,
        prioridade: chamado.prioridade,
        acaoAlvo,
        numeroChamadoAlvo: chamado.numero,
        criadoEm: contexto.agora.toISOString(),
      };
      const rascunho = { id: contexto.operacaoId, revisao: 1, campos };
      const resposta =
        acaoAlvo === "reabrir_chamado"
          ? `Preparei a reabertura do chamado ${chamado.numero}. Confira e confirme o rascunho.`
          : acaoAlvo === "atualizar_chamado"
            ? `Preparei um complemento para o chamado ${chamado.numero}. Confira e confirme o rascunho.`
            : `O prazo de ${POLITICA.janelaReaberturaDias} dias para reabrir ${chamado.numero} terminou. Preparei um novo chamado; confira e confirme o rascunho.`;
      return resultado({ ...estado, versao: estado.versao + 1, rascunho }, "rascunho", resposta, [
        pedidoAtualizacao.regraId,
        ...destino.regraIds,
      ]);
    }
    const compromisso = avaliarCompromisso({
      compromissoEm: contexto.compromissoEm ?? null,
      prazoPrevistoEm: contexto.prazoPrevistoEm ?? null,
      agora: contexto.agora,
    });
    if (compromisso.oferecerTransferencia) {
      return resultado(
        estado,
        "responder",
        "Seu compromisso acontece antes da resposta prevista para o chamado. Posso encaminhar você a um analista se desejar; não posso prometer solução antes do prazo.",
        compromisso.regraIds,
      );
    }
    const pedidoAbertura = detectarPedidoAbertura(entrada.texto);
    if (operacaoDoRascunho?.status === "aplicada" && !pedidoAbertura.pedidoExplicito)
      return resultado(
        estado,
        "responder",
        "O chamado anterior foi enviado. Conte o novo problema se precisar abrir outro.",
      );
    if (contexto.proposta?.acao === "confirmar_rascunho") {
      return consentimentoTexto(entrada, contexto.proposta, estado)
        ? confirmar(estado, contexto)
        : resultado(
            estado,
            "rejeitar",
            "Para enviar, confirme o rascunho atual pelo botão ou diga diretamente que posso criar.",
          );
    }
    if (contexto.proposta?.acao === "cancelar_rascunho")
      return resultado(
        estado,
        "rejeitar",
        "Mantive o rascunho. Use Cancelar se quiser descartá-lo.",
      );
    if (pedidoAbertura.pedidoExplicito && contexto.respostaArtigo && entrada.texto.includes("?")) {
      return resultado(
        estado,
        "responder",
        `Encontrei esta orientação na central de ajuda: ${contexto.respostaArtigo.texto} Também registrei seu pedido de abertura. Posso preparar o rascunho depois que você me disser que quer seguir com o chamado.`,
      );
    }
    if (
      contexto.camposPropostos &&
      (pedidoAbertura.pedidoExplicito ||
        (estado.rascunho && Object.keys(contexto.camposPropostos).length > 0))
    ) {
      const anterior = operacaoDoRascunho?.status === "aplicada" ? null : estado.rascunho;
      const camposBase = { ...anterior?.campos, ...contexto.camposPropostos };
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
      const destino: CamposRascunho =
        duplicidade?.acao === "atualizar"
          ? { acaoAlvo: "atualizar_chamado", numeroChamadoAlvo: duplicidade.numeroChamado }
          : duplicidade?.acao === "reabrir"
            ? { acaoAlvo: "reabrir_chamado", numeroChamadoAlvo: duplicidade.numeroChamado }
            : duplicidade?.acao === "criar"
              ? { acaoAlvo: "criar_chamado" }
              : {};
      const rascunho = {
        id: anterior?.id ?? contexto.operacaoId,
        revisao: (anterior?.revisao ?? 0) + 1,
        campos: { ...camposBase, ...destino },
      };
      const proximo = { ...estado, versao: estado.versao + 1, rascunho };
      const validacao = validarRascunho(rascunho.campos, contexto.prioridade);
      const resposta =
        duplicidade?.acao === "esclarecer"
          ? "Encontrei chamados parecidos. Escolha o correto ou confirme que é outro problema antes de enviar."
          : validacao.pronto
            ? "Confira o rascunho antes de confirmar."
            : `Preciso esclarecer: ${validacao.faltando.join(", ")}.`;
      return resultado(proximo, "rascunho", resposta, [
        ...(pedidoAbertura.pedidoExplicito ? [pedidoAbertura.regraId] : []),
        ...validacao.regraIds,
        ...(duplicidade?.regraIds ?? []),
      ]);
    }
    if (contexto.proposta?.acao === "responder" && contexto.respostaArtigo) {
      return resultado(
        estado,
        "responder",
        `Encontrei esta orientação na central de ajuda: ${contexto.respostaArtigo.texto}`,
      );
    }
    return resultado(
      estado,
      "responder",
      "Conte mais sobre o problema para eu ajudar com segurança.",
    );
  }
  return resultado(estado, "responder", "Entendi. Vou considerar sua escolha no próximo passo.");
}
