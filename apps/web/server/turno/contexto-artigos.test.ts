import { describe, expect, it } from "vitest";
import { prepararArtigos } from "./contexto-artigos";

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
});
