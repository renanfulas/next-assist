import { LIMITES, type CriarChamadoRequest, type Proposta } from "@nexo/shared";
import {
  classificarPrioridade,
  type Classificacao,
  type Impacto,
  type Urgencia,
} from "./prioridade";
import { cortarTexto } from "./texto";
import { retirarCitacoes } from "./texto-intencao";

type Dado = Proposta["entendeu"]["dados"][number];

export type MensagemAutenticada = {
  id: string;
  autor: "funcionario" | "analista";
  texto: string;
};

export type MotivoRejeicao =
  | "sem_evidencia"
  | "mensagem_desconhecida"
  | "autor_divergente"
  | "trecho_inexistente"
  | "valor_sem_suporte"
  | "dados_conflitantes";

export type EvidenciaVerificada =
  | { valida: true; mensagem: MensagemAutenticada }
  | { valida: false; motivo: MotivoRejeicao };

export type ExtracaoProposta = {
  campos: Partial<Omit<CriarChamadoRequest, "donoId" | "prioridade">>;
  impacto: Impacto | null;
  urgencia: Urgencia | null;
  classificacao: Classificacao | null;
  verificados: Array<{ campo: string; mensagemId: string; trecho: string }>;
  rejeitados: Array<{ campo: string; motivo: MotivoRejeicao }>;
};

export function verificarEvidencia(
  dado: Dado,
  mensagens: readonly MensagemAutenticada[],
): EvidenciaVerificada {
  const evidencia = dado.evidencia;
  if (!evidencia) return { valida: false, motivo: "sem_evidencia" };
  const encontradas = mensagens.filter((mensagem) => mensagem.id === evidencia.mensagemId);
  if (encontradas.length !== 1) return { valida: false, motivo: "mensagem_desconhecida" };
  const mensagem = encontradas[0]!;
  if (evidencia.autor !== mensagem.autor || mensagem.autor !== "funcionario") {
    return { valida: false, motivo: "autor_divergente" };
  }
  if (!evidencia.trecho.trim() || !retirarCitacoes(mensagem.texto).includes(evidencia.trecho)) {
    return { valida: false, motivo: "trecho_inexistente" };
  }
  return { valida: true, mensagem };
}

function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function valorLiteral(dado: Dado): boolean {
  const valor = normalizar(dado.valor);
  return valor.length > 0 && normalizar(dado.evidencia?.trecho ?? "").includes(valor);
}

function negado(texto: string, alvo: string): boolean {
  return new RegExp(`\\b(?:nao|nunca|jamais)\\b(?:\\s+\\w+){0,4}\\s+${alvo}\\b`).test(texto);
}

function extrairImpacto(texto: string): Impacto | null {
  const empresa =
    /\b(?:empresa inteira|toda empresa|todo mundo na empresa)\b/.test(texto) &&
    !negado(texto, "empresa");
  const equipe =
    /\b(?:equipe|time|setor|departamento)\b/.test(texto) &&
    !negado(texto, "(?:equipe|time|setor|departamento)");
  const pessoa =
    /\b(?:so eu|somente eu|apenas eu|sou o unico|uma pessoa)\b/.test(texto) &&
    !negado(texto, "(?:eu|pessoa)");
  const identificados: Impacto[] = [];
  if (empresa) identificados.push("empresa");
  if (equipe) identificados.push("equipe");
  if (pessoa) identificados.push("pessoa");
  return identificados.length === 1 ? identificados[0]! : null;
}

function extrairUrgencia(texto: string): Urgencia | null {
  const parado =
    /\b(?:parado|parada|parou|sem conseguir trabalhar|nao consigo trabalhar|ninguem consegue trabalhar|impede de trabalhar)\b/.test(
      texto,
    ) && !negado(texto, "(?:parado|parada|parou)");
  const compromisso =
    /\b(?:compromisso|reuniao|entrega|apresentacao|prazo)\b.{0,40}\bhoje\b|\bhoje\b.{0,40}\b(?:compromisso|reuniao|entrega|apresentacao|prazo)\b/.test(
      texto,
    ) && !negado(texto, "(?:compromisso|reuniao|entrega|apresentacao|prazo)");
  const alternativa =
    /\b(?:tenho alternativa|ha alternativa|consigo usar outro|posso usar outro|da para contornar)\b/.test(
      texto,
    ) && !negado(texto, "(?:alternativa|usar outro|contornar)");
  const semUrgencia = /\b(?:sem urgencia|sem pressa|pode esperar|nao e urgente)\b/.test(texto);
  const identificadas: Urgencia[] = [];
  if (parado) identificadas.push("parado");
  if (compromisso) identificadas.push("compromisso_hoje");
  if (alternativa) identificadas.push("com_alternativa");
  if (semUrgencia) identificadas.push("sem_urgencia");
  return identificadas.length === 1 ? identificadas[0]! : null;
}

function extrairTipo(texto: string): CriarChamadoRequest["tipo"] | null {
  const sintomas = ["erro", "falha", "parou", "bloqueado", "bloqueada", "quebrado", "quebrada"];
  const incidente =
    /\b(?:nao funciona|nao conecta)\b/.test(texto) ||
    sintomas.some(
      (sintoma) => new RegExp(`\\b${sintoma}\\b`).test(texto) && !negado(texto, sintoma),
    );
  const requisicao =
    /\b(?:quero|preciso|solicito|solicitar|pedido)\b.{0,50}\b(?:acesso|equipamento|software|monitor|licenca)\b/.test(
      texto,
    ) && !negado(texto, "(?:quero|preciso|solicito|solicitar|pedido)");
  if (incidente) return "INC";
  if (requisicao) return "REQ";
  return null;
}

function extrairCategoria(texto: string): CriarChamadoRequest["categoria"] | null {
  const categorias: Array<[CriarChamadoRequest["categoria"], RegExp]> = [
    ["Rede e VPN", /\b(?:vpn|rede|wi fi|internet)\b/],
    ["Acesso", /\b(?:senha|acesso|login|conta|autenticacao)\b/],
    ["Hardware", /\b(?:notebook|monitor|teclado|mouse|computador|equipamento)\b/],
    ["Software", /\b(?:software|aplicativo|programa|sap)\b/],
    ["E-mail", /\b(?:email|e mail|outlook|caixa postal)\b/],
  ];
  const encontrados = categorias.filter(
    ([, termo]) => termo.test(texto) && !negado(texto, termo.source.replaceAll("\\b", "")),
  );
  return encontrados.length === 1 ? encontrados[0]![0] : null;
}

function campoCanonico(
  campo: string,
): "problema" | "titulo" | "descricao" | "tipo" | "categoria" | "impacto" | "urgencia" | null {
  const chave = normalizar(campo);
  if (["problema", "sintoma", "erro vpn", "erro", "falha"].includes(chave)) return "problema";
  if (["titulo", "title"].includes(chave)) return "titulo";
  if (["descricao", "detalhes", "description"].includes(chave)) return "descricao";
  if (["tipo", "tipo chamado"].includes(chave)) return "tipo";
  if (["categoria"].includes(chave)) return "categoria";
  if (["impacto", "afetados", "pessoas afetadas", "quem e afetado"].includes(chave))
    return "impacto";
  if (["urgencia", "bloqueio", "compromisso", "impacto no trabalho"].includes(chave))
    return "urgencia";
  return null;
}

function valorDeImpacto(valor: string): Impacto | null {
  const texto = normalizar(valor);
  if (
    [
      "pessoa",
      "apenas o funcionario",
      "so o funcionario",
      "individual",
      "somente eu",
      "so eu",
    ].includes(texto)
  )
    return "pessoa";
  if (["equipe", "time", "setor", "departamento"].includes(texto)) return "equipe";
  if (["empresa", "empresa inteira", "toda a empresa"].includes(texto)) return "empresa";
  return null;
}

function valorDeUrgencia(valor: string): Urgencia | null {
  const texto = normalizar(valor);
  if (
    [
      "parado",
      "impossibilidade de trabalhar",
      "nao consigo trabalhar",
      "impedido de trabalhar",
    ].includes(texto)
  )
    return "parado";
  if (["compromisso hoje", "compromisso no mesmo dia", "compromisso_hoje"].includes(texto))
    return "compromisso_hoje";
  if (["com alternativa", "com_alternativa", "ha alternativa"].includes(texto))
    return "com_alternativa";
  if (["sem urgencia", "sem_urgencia", "sem pressa"].includes(texto)) return "sem_urgencia";
  return null;
}

export function extrairDadosDaProposta(
  proposta: Proposta,
  mensagens: readonly MensagemAutenticada[],
): ExtracaoProposta {
  const resultado: ExtracaoProposta = {
    campos: {},
    impacto: null,
    urgencia: null,
    classificacao: null,
    verificados: [],
    rejeitados: [],
  };
  const impactos = new Set<Impacto>();
  const urgencias = new Set<Urgencia>();
  for (const dado of proposta.entendeu.dados) {
    const verificado = verificarEvidencia(dado, mensagens);
    if (!verificado.valida) {
      resultado.rejeitados.push({ campo: dado.campo, motivo: verificado.motivo });
      continue;
    }
    const mensagem = verificado.mensagem;
    const texto = normalizar(retirarCitacoes(mensagem.texto));
    const trecho = normalizar(dado.evidencia!.trecho);
    const campo = campoCanonico(dado.campo);
    let aceito = false;
    if (
      (campo === "problema" || campo === "titulo" || campo === "descricao") &&
      valorLiteral(dado)
    ) {
      resultado.campos.titulo ??= cortarTexto(
        campo === "titulo" ? dado.valor.trim() : dado.evidencia!.trecho.trim(),
        LIMITES.titulo,
      );
      resultado.campos.descricao ??= mensagem.texto.trim();
      const tipo = extrairTipo(trecho);
      const categoria = extrairCategoria(trecho);
      if (tipo && tipo === extrairTipo(texto)) resultado.campos.tipo ??= tipo;
      if (categoria && categoria === extrairCategoria(texto))
        resultado.campos.categoria ??= categoria;
      aceito = true;
    } else if (campo === "tipo") {
      const tipo = extrairTipo(texto);
      if (
        tipo &&
        tipo === extrairTipo(trecho) &&
        [tipo.toLowerCase(), tipo === "INC" ? "incidente" : "requisicao"].includes(
          normalizar(dado.valor),
        )
      ) {
        resultado.campos.tipo = tipo;
        aceito = true;
      }
    } else if (campo === "categoria") {
      const categoria = extrairCategoria(texto);
      if (
        categoria &&
        categoria === extrairCategoria(trecho) &&
        normalizar(categoria) === normalizar(dado.valor)
      ) {
        resultado.campos.categoria = categoria;
        aceito = true;
      }
    } else if (campo === "impacto") {
      const impacto = extrairImpacto(texto);
      if (impacto && impacto === extrairImpacto(trecho) && impacto === valorDeImpacto(dado.valor)) {
        impactos.add(impacto);
        aceito = true;
      }
    } else if (campo === "urgencia") {
      const urgencia = extrairUrgencia(texto);
      if (
        urgencia &&
        urgencia === extrairUrgencia(trecho) &&
        urgencia === valorDeUrgencia(dado.valor)
      ) {
        urgencias.add(urgencia);
        aceito = true;
      }
    } else if (campo === null && valorLiteral(dado)) {
      // Outros dados podem ser exibidos na interpretação, mas não alteram o rascunho.
      aceito = true;
    }
    if (aceito)
      resultado.verificados.push({
        campo: dado.campo,
        mensagemId: mensagem.id,
        trecho: dado.evidencia!.trecho,
      });
    else resultado.rejeitados.push({ campo: dado.campo, motivo: "valor_sem_suporte" });
  }
  // Uma citação válida libera apenas esta mensagem autenticada para inferência determinística.
  const idsVerificados = new Set(resultado.verificados.map((item) => item.mensagemId));
  const mensagensApoiadas = mensagens.filter(
    (mensagem) => idsVerificados.has(mensagem.id) && mensagem.autor === "funcionario",
  );
  for (const mensagem of mensagensApoiadas) {
    const texto = normalizar(retirarCitacoes(mensagem.texto));
    const impacto = extrairImpacto(texto);
    const urgencia = extrairUrgencia(texto);
    if (impacto) impactos.add(impacto);
    if (urgencia) urgencias.add(urgencia);
  }
  if (impactos.size === 1) {
    resultado.impacto = [...impactos][0]!;
    resultado.campos.afetados = resultado.impacto;
  } else if (impactos.size > 1) {
    resultado.rejeitados.push({ campo: "impacto", motivo: "dados_conflitantes" });
  }
  if (urgencias.size === 1) resultado.urgencia = [...urgencias][0]!;
  else if (urgencias.size > 1)
    resultado.rejeitados.push({ campo: "urgencia", motivo: "dados_conflitantes" });

  // Tipo, categoria, título e descrição mínimos também vêm do texto autenticado.
  const tipos = new Set(
    mensagensApoiadas
      .map((mensagem) => extrairTipo(normalizar(retirarCitacoes(mensagem.texto))))
      .filter((tipo) => tipo !== null),
  );
  const categorias = new Set(
    mensagensApoiadas
      .map((mensagem) => extrairCategoria(normalizar(retirarCitacoes(mensagem.texto))))
      .filter((categoria) => categoria !== null),
  );
  if (tipos.size === 1) resultado.campos.tipo = [...tipos][0]!;
  else if (tipos.size > 1) {
    delete resultado.campos.tipo;
    resultado.rejeitados.push({ campo: "tipo", motivo: "dados_conflitantes" });
  }
  if (categorias.size === 1) resultado.campos.categoria = [...categorias][0]!;
  else if (categorias.size > 1) {
    delete resultado.campos.categoria;
    resultado.rejeitados.push({ campo: "categoria", motivo: "dados_conflitantes" });
  }
  const mensagemDoProblema = mensagensApoiadas.find(
    (mensagem) =>
      extrairTipo(normalizar(retirarCitacoes(mensagem.texto))) &&
      extrairCategoria(normalizar(retirarCitacoes(mensagem.texto))),
  );
  if (mensagemDoProblema && tipos.size === 1 && categorias.size === 1) {
    const titulo = retirarCitacoes(mensagemDoProblema.texto)
      .split(/[.!?]/)
      .map((frase) => frase.trim())
      .find((frase) => extrairTipo(normalizar(frase)) && extrairCategoria(normalizar(frase)));
    if (titulo) resultado.campos.titulo ??= cortarTexto(titulo, LIMITES.titulo);
    resultado.campos.descricao ??= mensagemDoProblema.texto.trim();
  }
  if (resultado.impacto && resultado.urgencia) {
    resultado.classificacao = classificarPrioridade(resultado.impacto, resultado.urgencia);
  }
  return resultado;
}
