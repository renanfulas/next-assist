import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { _reiniciarParaTeste, permitir } from "./limitador";

describe("limitador de taxa", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    _reiniciarParaTeste();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("permite até o máximo e bloqueia o excedente na mesma janela", () => {
    expect(permitir("a", 3, 60_000)).toBe(true);
    expect(permitir("a", 3, 60_000)).toBe(true);
    expect(permitir("a", 3, 60_000)).toBe(true);
    expect(permitir("a", 3, 60_000)).toBe(false);
    expect(permitir("a", 3, 60_000)).toBe(false);
  });

  it("renova os créditos depois que a janela expira", () => {
    expect(permitir("b", 1, 60_000)).toBe(true);
    expect(permitir("b", 1, 60_000)).toBe(false);
    vi.advanceTimersByTime(60_001);
    expect(permitir("b", 1, 60_000)).toBe(true);
  });

  it("mantém chaves diferentes isoladas", () => {
    expect(permitir("c1", 1, 60_000)).toBe(true);
    expect(permitir("c2", 1, 60_000)).toBe(true);
    expect(permitir("c1", 1, 60_000)).toBe(false);
    expect(permitir("c2", 1, 60_000)).toBe(false);
  });
});
