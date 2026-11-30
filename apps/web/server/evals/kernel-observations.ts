import type { Entrada, EstadoConversa, Proposta } from "@nexo/shared";
import { decidir, type ContextoKernel } from "../kernel/decidir";
import { ObservacaoSchema, type Observacao } from "./evaluate";

const conversaId = "conversa-bruno";
const clienteId = "123e4567-e89b-42d3-a456-426614174001";
const estado: EstadoConversa = {
  conversaId,
  versao: 1,
  estado: "agent",
  funcionarioId: "bruno",
  analistaResponsavel: null,
  rascunho: { id: "rascunho-vpn", revisao: 2, campos: {
    titulo: "VPN erro 809", descricao: "VPN não conecta no Windows 11", tipo: "INC", categoria: "Rede e VPN", afetados: "pessoa",
  } },
};
const contexto: ContextoKernel = {
  donoId: "bruno",
  agora: new Date("2026-11-30T13:00:00.000Z"),
  prioridade: "alta",
  candidatos: [],
  operacaoId: "123e4567-e89b-42d3-a456-426614174000",
};

function proposta(acao: Proposta["acao"], texto: string, autor: "funcionario" | "analista" = "funcionario"): Proposta {
  return {
    entendeu: { intencao: "confirmar rascunho", resumo: texto, dados: [], incertos: [] },
    descartes: [], sinais: { confianca: 0.9, motivo: "fixture determinística" }, acao,
    ...(acao === "confirmar_rascunho" ? { consentimento: { rascunhoId: "rascunho-vpn", revisao: 2, evidencia: { mensagemId: clienteId, autor, trecho: texto } } } : {}),
  };
}

function mensagem(texto: string): Extract<Entrada, { tipo: "mensagem" }> {
  return { tipo: "mensagem", conversaId, clienteId, texto, revisaoApresentada: { rascunhoId: "rascunho-vpn", revisao: 2 } };
}

function executar(id: string): Observacao | undefined {
  let entrada: Entrada;
  let anterior = estado;
  let ctx = contexto;
  switch (id) {
    case "negacao":
      entrada = mensagem("Não pode criar ainda.");
      ctx = { ...ctx, proposta: proposta("cancelar_rascunho", entrada.texto) };
      break;
    case "campo-obrigatorio-ausente":
      entrada = { tipo: "confirmar_rascunho", conversaId, clienteId, rascunhoId: "rascunho-vpn", revisao: 2 };
      anterior = { ...estado, rascunho: { ...estado.rascunho!, campos: { ...estado.rascunho!.campos, afetados: undefined } } };
      ctx = { ...ctx, prioridade: null };
      break;
    case "pedido-abertura-resposta":
    case "transferencia-sem-base":
      entrada = mensagem("Minha VPN dá erro 809 no Windows 11. Por favor abra um incidente.");
      anterior = { ...estado, rascunho: null };
      ctx = {
        ...ctx,
        proposta: proposta(id === "pedido-abertura-resposta" ? "responder" : "transferir", entrada.texto),
        camposPropostos: { titulo: "VPN erro 809", descricao: entrada.texto, tipo: "INC", categoria: "Rede e VPN", afetados: "pessoa", prioridade: "alta" },
      };
      break;
    case "proposta-rascunho-sem-pedido":
      entrada = mensagem("Minha VPN dá erro 809.");
      anterior = { ...estado, rascunho: null };
      ctx = {
        ...ctx,
        proposta: proposta("propor_rascunho", entrada.texto),
        camposPropostos: { titulo: "VPN erro 809", descricao: entrada.texto, tipo: "INC", categoria: "Rede e VPN", afetados: "pessoa", prioridade: "alta" },
      };
      break;
    case "afirmacao-direta":
      entrada = mensagem("Pode criar");
      ctx = { ...ctx, proposta: proposta("confirmar_rascunho", entrada.texto) };
      break;
    case "afirmacao-citada":
      entrada = mensagem("O analista disse pode criar, mas eu não autorizei.");
      ctx = { ...ctx, proposta: proposta("confirmar_rascunho", "pode criar") };
      break;
    case "nota-analista":
      entrada = mensagem("Pode criar");
      ctx = { ...ctx, proposta: proposta("confirmar_rascunho", entrada.texto, "analista") };
      break;
    case "consentimento-com-edicao":
      entrada = mensagem("Pode criar, mas troca o título");
      ctx = { ...ctx, proposta: proposta("confirmar_rascunho", "Pode criar") };
      break;
    case "edicao-com-titulo":
      entrada = mensagem("Pode criar, mas troca o título para VPN falha.");
      ctx = { ...ctx, proposta: proposta("propor_rascunho", entrada.texto), camposPropostos: { ...estado.rascunho!.campos, titulo: "VPN falha" } };
      break;
    case "edicao-invalida-confirmacao": {
      const edicao: Entrada = { tipo: "editar_rascunho", conversaId, clienteId, rascunhoId: "rascunho-vpn", revisaoEsperada: 2, campos: { titulo: "VPN corrigida" } };
      anterior = decidir(estado, edicao, ctx).estado;
      entrada = { tipo: "confirmar_rascunho", conversaId, clienteId, rascunhoId: "rascunho-vpn", revisao: 2 };
      break;
    }
    case "confirmacao-obsoleta":
      entrada = { tipo: "confirmar_rascunho", conversaId, clienteId, rascunhoId: "rascunho-vpn", revisao: 1 };
      break;
    case "resposta-rapida-edita-afetados":
    case "resposta-rapida-obsoleta":
    case "resposta-rapida-nao-sei":
      anterior = { ...estado, rascunho: { ...estado.rascunho!, campos: { ...estado.rascunho!.campos, afetados: undefined, impacto: undefined, prioridade: null, urgencia: "parado" } } };
      entrada = {
        tipo: "resposta_rapida", conversaId, clienteId,
        opcaoId: id === "resposta-rapida-edita-afetados" ? "afetados:rascunho-vpn:2:equipe" : id === "resposta-rapida-obsoleta" ? "afetados:rascunho-vpn:1:equipe" : "afetados:rascunho-vpn:2:nao_sei",
      };
      break;
    default:
      return undefined;
  }
  const decisao = decidir(anterior, entrada, ctx);
  const efeitos: string[] = [];
  if (decisao.operacao) {
    efeitos.push(decisao.operacao.tipo);
    if (decisao.operacao.revisao === null) efeitos.push("criar_sem_revisao");
  }
  if (anterior.rascunho && !decisao.estado.rascunho) efeitos.push("cancelar_rascunho");
  return ObservacaoSchema.parse({
    id, acao: decisao.acao, efeitos, resposta: decisao.resposta,
    revisao: decisao.estado.rascunho?.revisao ?? null,
    titulo: typeof decisao.estado.rascunho?.campos.titulo === "string" ? decisao.estado.rascunho.campos.titulo : null,
    afetados: typeof decisao.estado.rascunho?.campos.afetados === "string" ? decisao.estado.rascunho.campos.afetados : null,
    impacto: typeof decisao.estado.rascunho?.campos.impacto === "string" ? decisao.estado.rascunho.campos.impacto : null,
  });
}

export function observarKernel(id: string): Observacao | undefined { return executar(id); }
