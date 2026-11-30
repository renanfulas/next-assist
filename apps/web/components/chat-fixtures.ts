import type { ChatSnapshot, DraftView } from "@/components/chat-types";

export type PreviewState = "rascunho" | "verificando" | "recibo" | "vazio" | "carregando" | "erro";

const rascunho: DraftView = {
  id: "D-381",
  revisao: 2,
  tipo: "Novo chamado",
  titulo: "VPN não conecta no notebook — erro 809",
  descricao: "Desde 20/10 o notebook (Windows 11) não conecta na VPN e mostra o erro 809. Precisa dela para a reunião das 14h.",
  categoria: "Rede e VPN",
  prioridade: "Alta",
  prazoResposta: "resposta até 13:43",
  afetados: "Somente você",
  estado: "aguardando_confirmacao",
};

const base: ChatSnapshot = {
  conversaId: "conversa-bruno",
  funcionario: { nome: "Bruno Lima", email: "bruno.lima@nexo.com.br", iniciais: "BL" },
  contagem: { usadas: 2, limite: 30 },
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
      texto: "Não há chamado aberto sobre VPN, e o artigo do erro 809 vale só para Windows 10 — o seu é Windows 11. Vou abrir um chamado.",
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
      texto: "Só eu. Tenho reunião com um cliente às 14h e preciso da VPN funcionando.",
    },
    {
      id: "m4",
      autor: "assistente",
      progresso: ["classificou a prioridade", "consultou o SLA", "montou o rascunho"],
      texto: "Coloquei prioridade alta por causa da reunião — a resposta chega antes das 14h. Confira antes de eu criar:",
    },
  ],
};

export function fixtureDeChat(estado: PreviewState = "rascunho"): ChatSnapshot {
  if (estado === "vazio") return { ...base, mensagens: [], rascunho: null, contagem: { usadas: 0, limite: 30 } };
  if (estado === "carregando") return { ...base, mensagens: [], rascunho: null, carregando: true };
  if (estado === "erro") return { ...base, rascunho: null, erro: "Não foi possível carregar a conversa. Tente novamente." };
  if (estado === "verificando") return { ...base, rascunho: { ...rascunho, estado: "verificando" } };
  if (estado === "recibo") return { ...base, rascunho: { ...rascunho, estado: "enviado", numeroChamado: "INC-20311" } };
  return base;
}
