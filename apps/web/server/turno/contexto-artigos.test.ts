import { describe, expect, it } from "vitest";
import { prepararArtigos, respostaDeArtigo } from "./contexto-artigos";

const artigo = { id: "vpn-809-win10", titulo: "VPN erro 809 no Windows 10", corpo: "Reinstale o cliente VPN.", aplicaA: { sistema: "Windows 10", erro: "809" } };
const equipamento = { id: "equip-bruno", tipo: "notebook", modelo: "NexoBook", sistema: "Windows 11" };

describe("aplicabilidade de artigos no contexto autenticado", () => {
  it("descarta o artigo Windows 10 quando Bruno relata 809 sem dizer o sistema", () => {
    const resultado = prepararArtigos([artigo], [equipamento], "Minha VPN dá erro 809.");
    expect(resultado.artigos[0]?.aplicabilidade).toBe("incompativel");
    expect(resultado.descartes).toEqual([{ oQue: artigo.titulo, motivo: "O artigo vale para Windows 10; o equipamento informado usa Windows 11." }]);
  });

  it("não anuncia descarte quando o artigo não é relevante ou o sistema é ambíguo", () => {
    expect(prepararArtigos([artigo], [equipamento], "Meu e-mail falhou.").descartes).toEqual([]);
    const conflito = prepararArtigos([artigo], [equipamento], "VPN 809 no Windows 10.");
    expect(conflito.artigos[0]?.aplicabilidade).toBe("indefinida");
    expect(conflito.descartes).toEqual([]);
  });

  it("permite o artigo quando o sistema conhecido coincide", () => {
    expect(prepararArtigos([artigo], [{ ...equipamento, sistema: "Windows 10" }], "VPN 809").artigos[0]?.aplicabilidade).toBe("compativel");
  });

  it("responde com o texto literal de um único artigo aplicável", () => {
    const generico = { id: "vpn-acesso", titulo: "Acesso à VPN", corpo: "Confirme sua conta.", aplicaA: { tema: "VPN" } };
    const contexto = prepararArtigos([artigo, generico], [{ ...equipamento, sistema: "Windows 10" }], "Minha VPN dá erro 809.");
    expect(respostaDeArtigo(contexto.artigos, "Minha VPN dá erro 809.")).toEqual({ artigoId: artigo.id, texto: artigo.corpo });
  });

  it("não usa artigo incompatível, ambíguo nem sem relação com a pergunta", () => {
    const outro = { id: "senha", titulo: "Senha da conta corporativa", corpo: "Use o portal de redefinição.", aplicaA: { tema: "Acesso" } };
    const contexto = prepararArtigos([artigo, outro, { id: "vpn-acesso", titulo: "Acesso à VPN", corpo: "Confirme sua conta.", aplicaA: { tema: "VPN" } }], [equipamento], "Minha VPN dá erro 809.");
    expect(respostaDeArtigo(contexto.artigos, "Minha VPN dá erro 809.")).toBeNull();
    expect(respostaDeArtigo(contexto.artigos, "Como redefino minha senha?")).toEqual({ artigoId: outro.id, texto: outro.corpo });
    const ambiguos = prepararArtigos([outro, { ...outro, id: "senha-2" }], [], "Como redefino minha senha?");
    expect(respostaDeArtigo(ambiguos.artigos, "Como redefino minha senha?")).toBeNull();
  });
});
