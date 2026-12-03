import type { ChatSnapshot, DraftView } from "@/components/chat-types";
import { POLITICA } from "../server/domain/regras";

// A prévia imita a projeção do servidor, que lê o limite da mesma política.
const limite = POLITICA.limiteMensagensSessao;

export type PreviewState =
  | "rascunho"
  | "verificando"
  | "recibo"
  | "vazio"
  | "carregando"
  | "erro"
  | "atualizacao"
  | "atualizacao_verificando"
  | "atualizacao_recibo"
  | "reabertura"
  | "reabertura_recibo";

const rascunho: DraftView = {
  id: "D-381",
  revisao: 2,
  tipo: "Novo chamado",
  titulo: "VPN não conecta no notebook — erro 809",
  descricao:
    "Desde 20/10 o notebook (Windows 11) não conecta na VPN e mostra o erro 809. Precisa dela para a reunião das 14h.",
  categoria: "Rede e VPN",
  prioridade: "Alta",
  prazoResposta: "resposta até 13:43",
  afetados: "Somente você",
  confirmavel: true,
  estado: "aguardando_confirmacao",
};

const base: ChatSnapshot = {
  conversaId: "conversa-bruno",
  funcionario: { nome: "Bruno Lima", email: "bruno.lima@nexo.com.br", iniciais: "BL" },
  contagem: { usadas: 2, limite },
  assistenteOnline: true,
  rascunho,
  mensagens: [
    {
      id: "m1",
      autor: "funcionario",
      texto: "Meu notebook não conecta na VPN desde ontem. Aparece o erro 809.",
    },
    {
      id: "m2",
      autor: "assistente",
      progresso: ["consultou seus chamados", "buscou na central de ajuda"],
      texto:
        "Não há chamado aberto sobre VPN, e o artigo do erro 809 vale só para Windows 10 — o seu é Windows 11. Vou abrir um chamado.",
      pergunta: "Quem está sendo afetado?",
      respostaSelecionada: "pessoa",
      respostasRapidas: [
        { id: "pessoa", texto: "Só eu" },
        { id: "equipe", texto: "Minha equipe" },
        { id: "empresa", texto: "Toda a empresa" },
        { id: "incerto", texto: "Não sei" },
      ],
    },
    {
      id: "m3",
      autor: "funcionario",
      clienteId: "preview-m3",
      texto: "Só eu. Tenho reunião com um cliente às 14h e preciso da VPN funcionando.",
    },
    {
      id: "m4",
      autor: "assistente",
      progresso: ["classificou a prioridade", "consultou o SLA", "montou o rascunho"],
      texto:
        "Coloquei prioridade alta por causa da reunião — a resposta chega antes das 14h. Confira antes de eu criar:",
      decisao: {
        turnoId: "preview-m2",
        resumo: "Uma pessoa sem VPN precisa trabalhar antes da reunião das 14h.",
        consultou: ["1 chamado encontrado", "artigo de VPN consultado"],
        descartes: [
          {
            oQue: "Artigo do erro 809 para Windows 10",
            motivo: "O equipamento cadastrado usa Windows 11.",
          },
        ],
        proposta: "propor_rascunho",
        autorizacao: "rascunho",
        regras: [
          {
            id: "prioridade.alta",
            nome: "Prioridade alta",
            texto: "Uma pessoa impedida de trabalhar recebe prioridade Alta.",
          },
        ],
        correcoes: [],
        confianca: 0.86,
        operacoes: [],
        recibos: [],
        versoes: { contrato: "1", regras: "prévia", prompt: "prévia", modelo: "prévia" },
        seguranca: { valor: 0.8, componentes: [{ rotulo: "Urgência a confirmar", delta: -0.06 }] },
        contrafactuais: [
          { se: "a equipe inteira estivesse parada", entao: "a prioridade seria Crítica" },
        ],
        evidencias: [
          { mensagemId: "preview-m3", campo: "afetados", trecho: "Só eu", verificada: true },
        ],
      },
    },
  ],
};

export function fixtureDeChat(estado: PreviewState = "rascunho"): ChatSnapshot {
  if (estado.startsWith("atualizacao") || estado.startsWith("reabertura")) {
    const atualizacao = estado.startsWith("atualizacao");
    const titulo = atualizacao
      ? "Informações adicionais sobre a VPN"
      : "VPN voltou a falhar após o encerramento";
    const mutacao: DraftView = {
      ...rascunho,
      id: atualizacao ? "D-382" : "D-383",
      tipo: atualizacao ? "Atualização" : "Reabertura",
      titulo,
      descricao: atualizacao
        ? "A VPN também falha na rede do escritório, com erro 809."
        : "O mesmo erro 809 voltou a impedir o acesso à VPN.",
      numeroChamado: "INC-20311",
      estado: estado.endsWith("_recibo")
        ? "enviado"
        : estado.endsWith("_verificando")
          ? "verificando"
          : "aguardando_confirmacao",
    };
    return {
      ...base,
      rascunho: mutacao,
      mensagens: [
        {
          id: "m1",
          autor: "funcionario",
          texto: atualizacao
            ? "Quero acrescentar informações ao INC-20311."
            : "O problema do INC-20311 voltou. Posso reabrir?",
        },
        {
          id: "m2",
          autor: "assistente",
          texto: atualizacao
            ? "Encontrei o INC-20311 e preparei um complemento. Confira o que será enviado."
            : "Preparei um pedido de reabertura do INC-20311. Confira antes de enviar.",
        },
      ],
    };
  }
  if (estado === "vazio")
    return { ...base, mensagens: [], rascunho: null, contagem: { usadas: 0, limite } };
  if (estado === "carregando") return { ...base, mensagens: [], rascunho: null, carregando: true };
  if (estado === "erro")
    return {
      ...base,
      rascunho: null,
      erro: "Não foi possível carregar a conversa. Tente novamente.",
    };
  if (estado === "verificando")
    return { ...base, rascunho: { ...rascunho, estado: "verificando" } };
  if (estado === "recibo")
    return { ...base, rascunho: { ...rascunho, estado: "enviado", numeroChamado: "INC-20311" } };
  return base;
}

export function fixtureDeConsulta(
  estado: "lista" | "selecionado" | "cache" | "erro" | "vazio" | "carregando" = "lista",
): ChatSnapshot {
  const chamado = {
    numero: "INC-20311",
    titulo: "Notebook lento após atualização",
    status: "Aguardando analista",
    statusCor: "amarelo" as const,
    dataResumo: "16 out",
  };
  const semDados = estado === "erro" || estado === "vazio" || estado === "carregando";
  return {
    ...fixtureDeChat("vazio"),
    funcionario: { nome: "Ana Souza", email: "ana.souza@nexo.com.br", iniciais: "AS" },
    mensagens: [
      {
        id: "consulta-1",
        autor: "assistente",
        texto: "Sobre qual chamado você quer saber?",
        progresso: ["consultou seus chamados"],
      },
    ],
    consulta: {
      estado: estado === "erro" ? "erro" : estado === "carregando" ? "carregando" : "pronto",
      chamados: semDados ? [] : [chamado],
      atualizadoEm:
        estado === "erro" || estado === "carregando" ? null : "2026-10-21T15:00:00.000Z",
      origem:
        estado === "cache"
          ? "cache"
          : estado === "erro" || estado === "carregando"
            ? null
            : "atual",
      ...(estado === "erro" ? { mensagem: "Serviço de chamados indisponível." } : {}),
    },
    ...(estado === "selecionado"
      ? {
          chamadoSelecionado: {
            ...chamado,
            descricao: "Lentidão geral desde a atualização.",
            categoria: "Hardware › Notebook",
            prioridade: "Média",
            abertoEm: "2026-10-16T17:20:00.000Z",
            ultimaAtualizacaoEm: "2026-10-16T17:20:00.000Z",
            prazoOriginalEm: "2026-10-19T17:20:00.000Z",
            prazoOriginalTexto: "19 out, 14:20",
            vencido: true,
            explicacaoAtraso: "Está sem atualização há 5 dias, acima do prazo de 3 dias úteis.",
            previsaoAtendimentoEm: "2026-10-22T18:00:00.000Z",
            encaminhadoN2: true,
          },
          transferencia: {
            nivel: "N2" as const,
            previsaoEm: "2026-10-22T18:00:00.000Z",
            motivo: "Prazo original vencido",
          },
        }
      : {}),
  };
}
