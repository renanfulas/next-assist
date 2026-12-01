import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Chamado } from "@nexo/shared";
import { ChamadoSchema } from "@nexo/shared";
import { z } from "zod";

const mocks = vi.hoisted(() => ({ listar: vi.fn(), query: vi.fn() }));
vi.mock("./tickets", () => ({ listarChamadosDoDono: mocks.listar }));
vi.mock("./db", () => ({ getWebPool: () => ({ query: mocks.query }) }));
import { consultarChamados, invalidarCacheChamados } from "./cache-chamados";

const chamado: Chamado = {
  numero: "INC-1",
  donoId: "ana",
  tipo: "INC",
  titulo: "VPN",
  descricao: "VPN falha",
  categoria: "Rede e VPN",
  prioridade: "alta",
  afetados: "pessoa",
  status: "aberto",
  abertoEm: "2026-11-20T13:00:00.000Z",
  atualizadoEm: "2026-11-20T13:00:00.000Z",
  resolvidoEm: null,
  prazoRespostaEm: "2026-11-20T17:00:00.000Z",
};
const banco = new Map<string, { dados: Chamado[]; consultado_em: Date }>();

describe("cache identificado de chamados", () => {
  beforeEach(() => {
    banco.clear();
    mocks.listar.mockReset();
    mocks.query.mockReset();
    mocks.query.mockImplementation(async (sql: string, values: unknown[]) => {
      const dono = String(values[0]);
      if (sql.startsWith("SELECT")) return { rows: banco.has(dono) ? [banco.get(dono)] : [] };
      if (sql.startsWith("INSERT")) {
        banco.set(dono, {
          dados: z.array(ChamadoSchema).parse(JSON.parse(z.string().parse(values[1]))),
          consultado_em: z.date().parse(values[2]),
        });
        return { rows: [] };
      }
      if (sql.startsWith("DELETE")) {
        banco.delete(dono);
        return { rows: [] };
      }
      throw new Error("Query não simulada.");
    });
  });

  it("devolve dados antigos com origem e horário quando o legado falha", async () => {
    mocks.listar.mockResolvedValueOnce([chamado]).mockRejectedValueOnce(new Error("503"));
    const primeira = await consultarChamados("ana", new Date("2026-11-30T13:00:00Z"));
    const antiga = await consultarChamados("ana", new Date("2026-11-30T13:00:31Z"));
    expect(primeira).toMatchObject({ origem: "atual", consultadoEm: "2026-11-30T13:00:00.000Z" });
    expect(antiga).toMatchObject({
      origem: "cache",
      consultadoEm: primeira.consultadoEm,
      chamados: [chamado],
    });
  });

  it("não empresta o cache de um funcionário a outro", async () => {
    mocks.listar.mockResolvedValueOnce([chamado]).mockRejectedValueOnce(new Error("503"));
    await consultarChamados("ana", new Date("2026-11-30T13:00:00Z"));
    const outro = await consultarChamados("bruno", new Date("2026-11-30T13:00:31Z"));
    expect(outro).toEqual({ origem: "indisponivel", consultadoEm: null, chamados: [] });
  });

  it("invalida o dado conhecido após uma escrita", async () => {
    mocks.listar.mockResolvedValueOnce([chamado]);
    await consultarChamados("ana", new Date("2026-11-30T13:00:00Z"));
    await invalidarCacheChamados("ana");
    expect(banco.has("ana")).toBe(false);
  });

  it("revalida a seleção mesmo durante o TTL e sinaliza falha", async () => {
    mocks.listar.mockResolvedValueOnce([chamado]).mockRejectedValueOnce(new Error("503"));
    await consultarChamados("ana", new Date("2026-11-30T13:00:00Z"));
    const selecionado = await consultarChamados("ana", new Date("2026-11-30T13:00:01Z"), true);
    expect(selecionado.origem).toBe("cache");
    expect(mocks.listar).toHaveBeenCalledTimes(2);
  });
});
