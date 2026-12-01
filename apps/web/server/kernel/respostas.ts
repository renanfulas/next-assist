import type { CampoObrigatorio } from "../domain/rascunho";

type Destino = "criar_chamado" | "atualizar_chamado" | "reabrir_chamado";

/**
 * O que o kernel quer dizer ao funcionário, como código e dados. A redação em português fica em
 * `server/redacao/respostas.ts`; o kernel não escreve texto de interface.
 */
export type RespostaKernel =
  // Guardas de acesso e de estado
  | { codigo: "conversa_nao_encontrada" }
  | { codigo: "atendimento_humano" }
  | { codigo: "chamado_indisponivel" }
  | { codigo: "consulta_desatualizada" }
  | { codigo: "revisao_ja_enviada" }
  | { codigo: "revisao_enviada_sem_edicao" }
  | { codigo: "envio_em_verificacao" }
  | { codigo: "revisao_recusada" }
  | { codigo: "rascunho_desatualizado" }
  // Seleção de chamado
  | { codigo: "chamado_selecionado"; numeroChamado: string }
  | { codigo: "chamado_vencido"; numeroChamado: string }
  // Transferência
  | { codigo: "transferido" }
  | { codigo: "baixa_confianca" }
  | { codigo: "compromisso_antes_do_prazo" }
  // Rascunho
  | { codigo: "sem_rascunho" }
  | { codigo: "nenhum_campo_editavel" }
  | { codigo: "rascunho_atualizado" }
  | { codigo: "rascunho_cancelado" }
  | { codigo: "rascunho_mantido" }
  | { codigo: "rascunho_pronto" }
  | { codigo: "campos_faltando"; faltando: CampoObrigatorio[] }
  | { codigo: "duplicidade_ambigua_rascunho" }
  | { codigo: "opcao_indisponivel" }
  | { codigo: "afetados_nao_sei" }
  | { codigo: "afetados_registrados"; faltando: CampoObrigatorio[] }
  | { codigo: "orcamento_perguntas_esgotado"; faltando: CampoObrigatorio[] }
  // Confirmação
  | { codigo: "campos_faltando_envio"; faltando: CampoObrigatorio[] }
  | { codigo: "duplicidade_ambigua" }
  | { codigo: "destino_alterado"; destino: Destino }
  | { codigo: "sincronizacao_pendente" }
  | { codigo: "envio_autorizado" }
  | { codigo: "confirmacao_textual_recusada" }
  | { codigo: "chamado_anterior_enviado" }
  // Complemento e reabertura
  | { codigo: "escolher_chamado" }
  | { codigo: "destino_nao_confirmado" }
  | { codigo: "chamado_ja_resolvido" }
  | { codigo: "chamado_ainda_aberto" }
  | {
      codigo: "atualizacao_preparada";
      destino: Destino;
      numeroChamado: string;
      janelaReaberturaDias: number;
    }
  // Escopo e orientação
  | { codigo: "fora_de_ti"; setor: "rh" | "financeiro" | "facilities" }
  | { codigo: "esclarecer_escopo" }
  | { codigo: "artigo"; texto: string }
  | { codigo: "artigo_com_pedido_abertura"; texto: string }
  | { codigo: "pedir_detalhes" };

export type CodigoResposta = RespostaKernel["codigo"];
