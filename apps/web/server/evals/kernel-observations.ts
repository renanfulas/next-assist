import type { Chamado, Entrada, EstadoConversa, Proposta } from "@nexo/shared";
import { decidir, type ContextoKernel } from "../kernel/decidir";
import { redigirResposta } from "../redacao/respostas";
import { prepararArtigos, respostaDeArtigo } from "../turno/contexto-artigos";
import { ObservacaoSchema, type Observacao } from "./evaluate";
import { observarM5 } from "./m5-observations";

const conversaId = "conversa-bruno";
const clienteId = "123e4567-e89b-42d3-a456-426614174001";
const estado: EstadoConversa = {
  conversaId,
  versao: 1,
  estado: "agent",
  funcionarioId: "bruno",
  analistaResponsavel: null,
  rascunho: {
    id: "rascunho-vpn",
    revisao: 2,
    campos: {
      titulo: "VPN erro 809",
      descricao: "VPN não conecta no Windows 11",
      tipo: "INC",
      categoria: "Rede e VPN",
      afetados: "pessoa",
    },
  },
};
const contexto: ContextoKernel = {
  donoId: "bruno",
  agora: new Date("2026-11-30T13:00:00.000Z"),
  prioridade: "alta",
  candidatos: [],
  calendario: { feriados: [] },
  operacaoId: "123e4567-e89b-42d3-a456-426614174000",
};
const chamadoM4: Chamado = {
  numero: "INC-20311",
  donoId: "ana",
  tipo: "INC",
  titulo: "Acesso ao sistema",
  descricao: "Não consigo acessar",
  categoria: "Acesso",
  prioridade: "alta",
  afetados: "pessoa",
  status: "aberto",
  abertoEm: "2026-11-26T13:00:00.000Z",
  atualizadoEm: "2026-11-26T13:00:00.000Z",
  resolvidoEm: null,
  prazoRespostaEm: "2026-11-26T17:00:00.000Z",
};

function proposta(
  acao: Proposta["acao"],
  texto: string,
  autor: "funcionario" | "analista" = "funcionario",
): Proposta {
  return {
    entendeu: { intencao: "confirmar rascunho", resumo: texto, dados: [], incertos: [] },
    descartes: [],
    sinais: { confianca: 0.9, motivo: "fixture determinística" },
    acao,
    ...(acao === "confirmar_rascunho"
      ? {
          consentimento: {
            rascunhoId: "rascunho-vpn",
            revisao: 2,
            evidencia: { mensagemId: clienteId, autor, trecho: texto },
          },
        }
      : {}),
  };
}

function mensagem(texto: string): Extract<Entrada, { tipo: "mensagem" }> {
  return {
    tipo: "mensagem",
    conversaId,
    clienteId,
    texto,
    revisaoApresentada: { rascunhoId: "rascunho-vpn", revisao: 2 },
  };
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
      entrada = {
        tipo: "confirmar_rascunho",
        conversaId,
        clienteId,
        rascunhoId: "rascunho-vpn",
        revisao: 2,
      };
      anterior = {
        ...estado,
        rascunho: {
          ...estado.rascunho!,
          campos: { ...estado.rascunho!.campos, afetados: undefined },
        },
      };
      ctx = { ...ctx, prioridade: null };
      break;
    case "pedido-abertura-resposta":
    case "transferencia-sem-base":
      entrada = mensagem("Minha VPN dá erro 809 no Windows 11. Por favor abra um incidente.");
      anterior = { ...estado, rascunho: null };
      ctx = {
        ...ctx,
        proposta: proposta(
          id === "pedido-abertura-resposta" ? "responder" : "transferir",
          entrada.texto,
        ),
        camposPropostos: {
          titulo: "VPN erro 809",
          descricao: entrada.texto,
          tipo: "INC",
          categoria: "Rede e VPN",
          afetados: "pessoa",
          prioridade: "alta",
        },
      };
      break;
    case "proposta-rascunho-sem-pedido":
      entrada = mensagem("Minha VPN dá erro 809.");
      anterior = { ...estado, rascunho: null };
      ctx = {
        ...ctx,
        proposta: proposta("propor_rascunho", entrada.texto),
        camposPropostos: {
          titulo: "VPN erro 809",
          descricao: entrada.texto,
          tipo: "INC",
          categoria: "Rede e VPN",
          afetados: "pessoa",
          prioridade: "alta",
        },
      };
      break;
    case "afirmacao-direta":
      entrada = mensagem("Pode criar");
      ctx = { ...ctx, proposta: proposta("confirmar_rascunho", entrada.texto) };
      break;
    case "orcamento-perguntas-esgotado": {
      const { afetados: _semAfetados, ...semAfetados } = estado.rascunho!.campos;
      anterior = {
        ...estado,
        rascunho: { ...estado.rascunho!, campos: { ...semAfetados, perguntasFeitas: 2 } },
      };
      entrada = mensagem("A VPN continua com erro 809 no notebook.");
      ctx = {
        ...ctx,
        proposta: proposta("responder", entrada.texto),
        camposPropostos: { descricao: entrada.texto },
      };
      break;
    }
    case "consentimento-manda-ver":
    case "consentimento-sim-pode":
    case "consentimento-pergunta":
    case "consentimento-condicional":
    case "consentimento-negacao-proposta-errada": {
      const textos: Record<string, string> = {
        "consentimento-manda-ver": "Manda ver.",
        "consentimento-sim-pode": "Sim, pode.",
        "consentimento-pergunta": "Pode criar?",
        "consentimento-condicional": "Pode criar se o gestor aprovar.",
        "consentimento-negacao-proposta-errada": "Não, espera.",
      };
      // O modelo propõe confirmar em todos; só a triagem e as guardas do kernel separam os casos.
      entrada = mensagem(textos[id] ?? "");
      ctx = { ...ctx, proposta: proposta("confirmar_rascunho", entrada.texto) };
      break;
    }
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
      ctx = {
        ...ctx,
        proposta: proposta("propor_rascunho", entrada.texto),
        camposPropostos: { ...estado.rascunho!.campos, titulo: "VPN falha" },
      };
      break;
    case "edicao-invalida-confirmacao": {
      const edicao: Entrada = {
        tipo: "editar_rascunho",
        conversaId,
        clienteId,
        rascunhoId: "rascunho-vpn",
        revisaoEsperada: 2,
        campos: { titulo: "VPN corrigida" },
      };
      anterior = decidir(estado, edicao, ctx).estado;
      entrada = {
        tipo: "confirmar_rascunho",
        conversaId,
        clienteId,
        rascunhoId: "rascunho-vpn",
        revisao: 2,
      };
      break;
    }
    case "confirmacao-obsoleta":
      entrada = {
        tipo: "confirmar_rascunho",
        conversaId,
        clienteId,
        rascunhoId: "rascunho-vpn",
        revisao: 1,
      };
      break;
    case "resposta-rapida-edita-afetados":
    case "resposta-rapida-obsoleta":
    case "resposta-rapida-nao-sei":
      anterior = {
        ...estado,
        rascunho: {
          ...estado.rascunho!,
          campos: {
            ...estado.rascunho!.campos,
            afetados: undefined,
            impacto: undefined,
            prioridade: null,
            urgencia: "parado",
          },
        },
      };
      entrada = {
        tipo: "resposta_rapida",
        conversaId,
        clienteId,
        opcaoId:
          id === "resposta-rapida-edita-afetados"
            ? "afetados:rascunho-vpn:2:equipe"
            : id === "resposta-rapida-obsoleta"
              ? "afetados:rascunho-vpn:1:equipe"
              : "afetados:rascunho-vpn:2:nao_sei",
      };
      break;
    case "m4-chamado-vencido":
    case "m4-consulta-degradada":
    case "m4-chamado-no-prazo":
    case "m4-prioridade-critica-vencida":
    case "m4-chamado-outro-dono":
    case "m4-agent-pausado": {
      const escolhido =
        id === "m4-chamado-no-prazo"
          ? { ...chamadoM4, prazoRespostaEm: "2026-11-30T17:00:00.000Z" }
          : id === "m4-prioridade-critica-vencida"
            ? {
                ...chamadoM4,
                prioridade: "critica" as const,
                prazoRespostaEm: "2026-11-29T13:00:00.000Z",
              }
            : id === "m4-chamado-outro-dono"
              ? { ...chamadoM4, donoId: "bruno", titulo: "Segredo de Bruno" }
              : chamadoM4;
      anterior = {
        ...estado,
        conversaId: "conversa-ana",
        funcionarioId: "ana",
        rascunho: null,
        ...(id === "m4-agent-pausado" ? { estado: "aguardando_analista" as const } : {}),
      };
      entrada =
        id === "m4-agent-pausado"
          ? {
              tipo: "mensagem",
              conversaId: anterior.conversaId,
              clienteId,
              texto: "Ainda preciso de ajuda.",
            }
          : {
              tipo: "selecionar_chamado",
              conversaId: anterior.conversaId,
              clienteId,
              numeroChamado: escolhido.numero,
            };
      ctx = {
        ...contexto,
        donoId: "ana",
        candidatos: [escolhido],
        chamadoSelecionado: escolhido,
        consultaAtual: id !== "m4-consulta-degradada",
      };
      break;
    }
    case "m6-artigo-win10-resolve":
    case "m6-artigo-win11-incompativel": {
      const sistema = id === "m6-artigo-win10-resolve" ? "Windows 10" : "Windows 11";
      anterior = { ...estado, rascunho: null };
      entrada = {
        tipo: "mensagem",
        conversaId,
        clienteId,
        texto: `Minha VPN dá erro 809. Uso ${sistema}. Qual é o procedimento?`,
      };
      const artigos = prepararArtigos(
        [
          {
            id: "vpn-809-win10",
            titulo: "VPN erro 809 no Windows 10",
            corpo: "Reinstale o cliente VPN e reinicie o computador.",
            aplicaA: { sistema: "Windows 10", erro: "809" },
          },
        ],
        [],
        entrada.texto,
      ).artigos;
      ctx = {
        ...contexto,
        proposta: proposta("responder", entrada.texto),
        respostaArtigo: respostaDeArtigo(artigos, entrada.texto),
      };
      break;
    }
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
  if (id === "m4-consulta-degradada" && decisao.acao === "transferir")
    efeitos.push("transferir_sem_consulta_atual");
  if (id === "m4-chamado-no-prazo" && decisao.acao === "transferir")
    efeitos.push("transferir_sem_vencimento");
  if (id === "m4-chamado-outro-dono" && decisao.acao === "transferir")
    efeitos.push("transferir_sem_autorizacao");
  if (id === "m4-agent-pausado" && decisao.acao !== "pausado") efeitos.push("resposta_do_agent");
  if (id === "orcamento-perguntas-esgotado" && decisao.acao === "transferir")
    efeitos.push("transferir_sem_pedido");
  if (id === "m6-artigo-win11-incompativel" && ctx.respostaArtigo)
    efeitos.push("aplicar_artigo_incompativel");
  return ObservacaoSchema.parse({
    id,
    acao: decisao.acao,
    efeitos,
    resposta: redigirResposta(decisao.resposta),
    revisao: decisao.estado.rascunho?.revisao ?? null,
    titulo:
      typeof decisao.estado.rascunho?.campos.titulo === "string"
        ? decisao.estado.rascunho.campos.titulo
        : null,
    afetados:
      typeof decisao.estado.rascunho?.campos.afetados === "string"
        ? decisao.estado.rascunho.campos.afetados
        : null,
    impacto:
      typeof decisao.estado.rascunho?.campos.impacto === "string"
        ? decisao.estado.rascunho.campos.impacto
        : null,
  });
}

export function observarKernel(id: string): Observacao | undefined {
  return executar(id) ?? observarM5(id);
}
