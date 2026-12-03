import type { RespostaKernel } from "../kernel/respostas";

/** Respostas que o orquestrador publica sem passar pelo kernel (falhas e recibos do legado). */
export type RespostaTurno =
  | { codigo: "consulta_indisponivel" }
  | { codigo: "interpretacao_indisponivel" }
  | { codigo: "contexto_indisponivel" }
  | { codigo: "chamado_ja_confirmado"; numeroChamado: string }
  | { codigo: "chamado_confirmado"; numeroChamado: string | null }
  | { codigo: "envio_recusado" }
  | { codigo: "status_sincronizado" }
  | { codigo: "status_superado" };

export type Resposta = RespostaKernel | RespostaTurno;

const SETORES = { rh: "RH", financeiro: "Financeiro", facilities: "Facilities" } as const;

const DESTINOS = {
  reabrir_chamado: "reabertura",
  atualizar_chamado: "atualização",
  criar_chamado: "criação de novo chamado",
} as const;

/** Única camada que escreve, em português, o que o funcionário lê depois da decisão. */
export function redigirResposta(resposta: Resposta): string {
  switch (resposta.codigo) {
    case "conversa_nao_encontrada":
      return "Conversa não encontrada.";
    case "atendimento_humano":
      return "A conversa está com o atendimento humano.";
    case "chamado_indisponivel":
      return "Este chamado não está disponível para sua conta.";
    case "consulta_desatualizada":
      return "Mostrei dados anteriores. Aguarde a confirmação do serviço antes de encaminhar este chamado.";
    case "revisao_ja_enviada":
      return "Esta revisão já foi enviada.";
    case "revisao_enviada_sem_edicao":
      return "Esta revisão já foi enviada. Aguarde o recibo ou abra um novo rascunho.";
    case "envio_em_verificacao":
      return "O envio está em verificação. Aguarde o recibo antes de continuar.";
    case "revisao_recusada":
      return "O serviço recusou esta revisão. Edite o rascunho antes de reenviar.";
    case "rascunho_desatualizado":
      return "O rascunho mudou. Confira a revisão atual.";
    case "chamado_selecionado":
      return `Selecionei o chamado ${resposta.numeroChamado}. O prazo original permanece registrado no cartão.`;
    case "chamado_vencido":
      return `O prazo original do chamado ${resposta.numeroChamado} venceu. Encaminhei sua conversa ao Suporte N2.`;
    case "transferido":
      return "Encaminhei a conversa para um analista.";
    case "baixa_confianca":
      return "Não tenho segurança suficiente para continuar automaticamente. Encaminhei sua conversa para um analista.";
    case "compromisso_antes_do_prazo":
      return "Seu compromisso acontece antes da resposta prevista para o chamado. Posso encaminhar você a um analista se desejar; não posso prometer solução antes do prazo.";
    case "sem_rascunho":
      return "Não há rascunho para confirmar.";
    case "nenhum_campo_editavel":
      return "Nenhum campo editável informado.";
    case "rascunho_atualizado":
      return "Atualizei o rascunho. Confira a nova revisão antes de confirmar.";
    case "rascunho_cancelado":
      return "Rascunho cancelado.";
    case "rascunho_mantido":
      return "Mantive o rascunho. Use Cancelar se quiser descartá-lo.";
    case "rascunho_pronto":
      return "Confira o rascunho antes de confirmar.";
    case "campos_faltando":
      return `Preciso esclarecer: ${resposta.faltando.join(", ")}.`;
    case "duplicidade_ambigua_rascunho":
      return "Encontrei chamados parecidos. Escolha o correto ou confirme que é outro problema antes de enviar.";
    case "opcao_indisponivel":
      return "Esta opção não está mais disponível. Confira a pergunta atual.";
    case "afetados_nao_sei":
      return "Sem problema. Informe quem está sendo afetado quando souber.";
    case "afetados_registrados":
      return resposta.faltando.length === 0
        ? "Registrei quem está afetado. Confira a nova revisão antes de confirmar."
        : `Registrei quem está afetado. Ainda preciso esclarecer: ${resposta.faltando.join(", ")}.`;
    case "orcamento_perguntas_esgotado":
      return `Ainda falta esclarecer: ${resposta.faltando.join(", ")}. O rascunho fica salvo e não será enviado assim. Se preferir, peça para falar com um analista e eu encaminho a conversa.`;
    case "campos_faltando_envio":
      return `Antes de enviar, informe: ${resposta.faltando.join(", ")}.`;
    case "duplicidade_ambigua":
      return "Há chamados parecidos. Escolha o chamado correto ou confirme que é outro problema.";
    case "destino_alterado":
      return `O destino deste pedido mudou. Revise a ${DESTINOS[resposta.destino]} antes de confirmar.`;
    case "sincronizacao_pendente":
      return "A sincronização anterior do chamado ainda está pendente. Aguarde antes de reabrir.";
    case "envio_autorizado":
      return "Envio autorizado. Verificando o resultado do serviço de chamados.";
    case "confirmacao_textual_recusada":
      return "Para enviar, confirme o rascunho atual pelo botão ou diga diretamente que posso criar.";
    case "chamado_anterior_enviado":
      return "O chamado anterior foi enviado. Conte o novo problema se precisar abrir outro.";
    case "escolher_chamado":
      return "Escolha primeiro um chamado seu para complementar ou reabrir.";
    case "destino_nao_confirmado":
      return "Não consegui confirmar o destino deste chamado. Escolha-o novamente.";
    case "chamado_ja_resolvido":
      return "Este chamado já foi resolvido. Peça a reabertura para continuar nele.";
    case "chamado_ainda_aberto":
      return "Este chamado ainda está aberto. Posso preparar um complemento nele.";
    case "atualizacao_preparada":
      if (resposta.destino === "reabrir_chamado") {
        return `Preparei a reabertura do chamado ${resposta.numeroChamado}. Confira e confirme o rascunho.`;
      }
      if (resposta.destino === "atualizar_chamado") {
        return `Preparei um complemento para o chamado ${resposta.numeroChamado}. Confira e confirme o rascunho.`;
      }
      return `O prazo de ${resposta.janelaReaberturaDias} dias para reabrir ${resposta.numeroChamado} terminou. Preparei um novo chamado; confira e confirme o rascunho.`;
    case "fora_de_ti":
      return `Esse pedido deve ser tratado pelo time de ${SETORES[resposta.setor]}. O Nexo Assist atende assuntos de TI.`;
    case "esclarecer_escopo":
      return "Pode explicar qual sistema ou equipamento de TI está envolvido? Assim direciono seu pedido corretamente.";
    case "artigo":
      return `Encontrei esta orientação na central de ajuda: ${resposta.texto}`;
    case "artigo_com_pedido_abertura":
      return `Encontrei esta orientação na central de ajuda: ${resposta.texto} Também registrei seu pedido de abertura. Posso preparar o rascunho depois que você me disser que quer seguir com o chamado.`;
    case "pedir_detalhes":
      return "Conte mais sobre o problema para eu ajudar com segurança.";
    case "consulta_indisponivel":
      return "Consulta de chamados indisponível.";
    case "interpretacao_indisponivel":
      return "O assistente não conseguiu interpretar a mensagem.";
    case "contexto_indisponivel":
      return "Contexto indisponível.";
    case "chamado_ja_confirmado":
      return `Chamado ${resposta.numeroChamado} já confirmado.`;
    case "chamado_confirmado":
      return `Chamado ${resposta.numeroChamado} confirmado pelo serviço de chamados.`;
    case "envio_recusado":
      return "O serviço de chamados recusou o envio. Revise o rascunho antes de tentar novamente.";
    case "status_sincronizado":
      return "Status do chamado sincronizado com o atendimento.";
    case "status_superado":
      return "Sincronização anterior superada; o status mais recente foi preservado.";
  }
}
