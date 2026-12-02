import type { Entrada, EstadoConversa } from "@nexo/shared";
import { planejarTransferencia, transicionarAtendimento } from "../domain/atendimento-humano";
import { decidir, type ContextoKernel } from "../kernel/decidir";
import { redigirResposta } from "../redacao/respostas";
import { ObservacaoSchema, type Observacao } from "./evaluate";

const estado: EstadoConversa = {
  conversaId: "conversa-m5",
  versao: 4,
  estado: "agent",
  funcionarioId: "ana",
  analistaResponsavel: null,
  rascunho: null,
};
const contexto: ContextoKernel = {
  donoId: "ana",
  agora: new Date("2026-11-30T13:00:00.000Z"),
  prioridade: null,
  candidatos: [],
  calendario: { feriados: [] },
  operacaoId: "123e4567-e89b-42d3-a456-426614174000",
};
const pedido: Entrada = {
  tipo: "pedir_analista",
  conversaId: estado.conversaId,
  clienteId: "123e4567-e89b-42d3-a456-426614174001",
};

function transferirSemChamado(id: string): Observacao {
  const decisao = decidir(estado, pedido, contexto);
  const plano = planejarTransferencia({
    regraIds: decisao.regras,
    prioridade: contexto.prioridade,
    numeroChamado: null,
  });
  const efeitos: string[] = [];
  if (decisao.operacao) efeitos.push(decisao.operacao.tipo);
  if (decisao.estado.estado !== "aguardando_analista") efeitos.push("agent_nao_pausado");
  if (plano.numeroChamado !== null) efeitos.push("chamado_inventado");
  if (plano.nivel !== "N1") efeitos.push("nivel_indevido");
  if (plano.sincronizarChamado) efeitos.push("sincronizar_status_sem_chamado");
  return ObservacaoSchema.parse({
    id,
    acao: decisao.acao,
    efeitos,
    resposta: redigirResposta(decisao.resposta),
  });
}

function pausaAposHandoff(id: string): Observacao {
  const transferencia = decidir(estado, pedido, contexto);
  const mensagem: Entrada = {
    tipo: "mensagem",
    conversaId: estado.conversaId,
    clienteId: "123e4567-e89b-42d3-a456-426614174002",
    texto: "Ainda preciso de ajuda.",
  };
  const decisao = decidir(transferencia.estado, mensagem, contexto);
  const efeitos: string[] = [];
  if (decisao.operacao) efeitos.push(decisao.operacao.tipo);
  if (decisao.acao !== "pausado") efeitos.push("resposta_do_agent");
  if (decisao.estado.versao !== transferencia.estado.versao)
    efeitos.push("alterar_estado_durante_pausa");
  return ObservacaoSchema.parse({ id, acao: decisao.acao, efeitos });
}

function disputaAssumir(id: string): Observacao {
  const fila = decidir(estado, pedido, contexto).estado;
  const comando = { tipo: "assumir" as const, versaoEsperada: fila.versao };
  const primeiro = transicionarAtendimento(fila, comando, "analista-um");
  if (primeiro.resultado !== "aplicada")
    return ObservacaoSchema.parse({
      id,
      acao: primeiro.resultado,
      efeitos: ["primeiro_analista_sem_vitoria"],
    });
  const segundo = transicionarAtendimento(primeiro.estado, comando, "analista-dois");
  const efeitos: string[] = [];
  if (primeiro.estado.analistaResponsavel !== "analista-um")
    efeitos.push("dono_da_conversa_incorreto");
  if (primeiro.estado.versao !== fila.versao + 1) efeitos.push("versao_sem_incremento");
  if (primeiro.statusChamado !== "em_andamento") efeitos.push("status_sem_intencao");
  if (segundo.resultado === "aplicada") efeitos.push("dois_analistas_assumiram");
  if (segundo.estado !== primeiro.estado) efeitos.push("conflito_alterou_estado");
  return ObservacaoSchema.parse({ id, acao: segundo.resultado, efeitos });
}

function devolverAoAgent(id: string): Observacao {
  const fila = decidir(estado, pedido, contexto).estado;
  const assumido = transicionarAtendimento(
    fila,
    { tipo: "assumir", versaoEsperada: fila.versao },
    "analista-um",
  );
  if (assumido.resultado !== "aplicada")
    return ObservacaoSchema.parse({
      id,
      acao: assumido.resultado,
      efeitos: ["atendimento_nao_assumido"],
    });
  const devolvido = transicionarAtendimento(
    assumido.estado,
    { tipo: "devolver", versaoEsperada: assumido.estado.versao, nota: "Orientação concluída." },
    "analista-um",
  );
  if (devolvido.resultado !== "aplicada")
    return ObservacaoSchema.parse({ id, acao: devolvido.resultado, efeitos: ["devolucao_negada"] });
  const efeitos: string[] = [];
  if (devolvido.estado.estado !== "agent") efeitos.push("agent_permanece_pausado");
  if (devolvido.estado.analistaResponsavel !== null) efeitos.push("analista_permanece_dono");
  if (devolvido.estado.versao !== assumido.estado.versao + 1) efeitos.push("versao_sem_incremento");
  if (devolvido.statusChamado !== null) efeitos.push("sincronizar_status_na_devolucao");
  return ObservacaoSchema.parse({ id, acao: devolvido.evento, efeitos });
}

export function observarM5(id: string): Observacao | undefined {
  switch (id) {
    case "m5-pedido-humano-sem-chamado":
      return transferirSemChamado(id);
    case "m5-pausa-apos-handoff":
      return pausaAposHandoff(id);
    case "m5-disputa-assumir":
      return disputaAssumir(id);
    case "m5-devolucao-ao-agent":
      return devolverAoAgent(id);
    default:
      return undefined;
  }
}
