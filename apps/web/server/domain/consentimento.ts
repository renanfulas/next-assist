import type { RegraId } from "./regras";

/** Acima disto a mensagem quase sempre carrega outro assunto além de autorizar. */
const MAXIMO_PALAVRAS = 12;

const BLOQUEIOS: ReadonlyArray<{ motivo: string; padrao: RegExp }> = [
  { motivo: "negação", padrao: /\b(?:nao|nunca|jamais|nem)\b/u },
  { motivo: "adiamento", padrao: /\b(?:espera|espere|aguarda|aguarde|calma|pera|depois)\b/u },
  {
    motivo: "condição ou pedido de edição",
    padrao:
      /\b(?:mas|porem|so que|se|caso|desde que|antes|troca|troque|trocar|muda|mude|mudar|altera|altere|alterar|corrige|corrija|ajusta|ajuste|edita|edite)\b/u,
  },
  {
    motivo: "fala atribuída a outra pessoa",
    padrao: /\b(?:disse|disseram|falou|falaram|pediu|pediram|escreveu|segundo)\b/u,
  },
];

function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR");
}

export type TriagemConsentimento =
  | { bloqueado: false; regraIds: RegraId[] }
  | { bloqueado: true; motivo: string; regraIds: RegraId[] };

/**
 * Rede de segurança do consentimento por texto. Quem classifica a intenção de confirmar é o
 * modelo, com a evidência literal; isto só barra frases que nunca são autorização direta
 * (negação, adiamento, condição, edição, pergunta, citação ou mensagem longa). Na dúvida, o
 * funcionário confirma pelo botão.
 */
export function triarConsentimentoPorTexto(texto: string): TriagemConsentimento {
  const regraIds: RegraId[] = ["consentimento.texto"];
  if (/[?"'“”‘’«»`]/u.test(texto)) {
    return { bloqueado: true, motivo: "pergunta ou citação", regraIds };
  }
  const normalizado = normalizar(texto);
  if (normalizado.split(/\s+/u).filter(Boolean).length > MAXIMO_PALAVRAS) {
    return { bloqueado: true, motivo: "mensagem longa demais para autorizar", regraIds };
  }
  const bloqueio = BLOQUEIOS.find((item) => item.padrao.test(normalizado));
  return bloqueio
    ? { bloqueado: true, motivo: bloqueio.motivo, regraIds }
    : { bloqueado: false, regraIds };
}
