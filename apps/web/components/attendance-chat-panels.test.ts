import React, { isValidElement, type ReactElement, type ReactNode } from "react";
import { describe, expect, it } from "vitest";
import type { DraftView } from "./chat-types";
import { fixtureDeChat, fixtureDeConsulta } from "./chat-fixtures";
import { DraftCard, dataVisivel, TicketDetail, TicketSelector } from "./attendance-chat-panels";

type ElementProps = { children?: ReactNode; role?: string };
type ButtonProps = {
  children?: ReactNode;
  disabled?: boolean;
  onClick?: React.MouseEventHandler<HTMLButtonElement>;
  "aria-pressed"?: boolean;
};

function elementos(no: ReactNode): ReactElement<ElementProps>[] {
  if (Array.isArray(no)) return no.flatMap(elementos);
  if (!isValidElement(no)) return [];
  const elemento = no as ReactElement<ElementProps>;
  return [elemento, ...elementos(elemento.props.children)];
}

function botoes(no: ReactNode): ReactElement<ButtonProps>[] {
  return elementos(no)
    .filter((elemento) => elemento.type === "button")
    .map((elemento) => elemento as ReactElement<ButtonProps>);
}

function texto(no: ReactNode): string {
  if (typeof no === "string" || typeof no === "number") return String(no);
  if (Array.isArray(no)) return no.map(texto).join(" ");
  if (!isValidElement(no)) return "";
  return texto((no as ReactElement<ElementProps>).props.children);
}

function rascunhoFixture(): DraftView {
  const draft = fixtureDeChat().rascunho;
  if (!draft) throw new Error("Fixture sem rascunho");
  return draft;
}

function chamadoFixture() {
  const chamado = fixtureDeConsulta("selecionado").chamadoSelecionado;
  if (!chamado) throw new Error("Fixture sem chamado selecionado");
  return chamado;
}

describe("painéis do atendimento", () => {
  it("encaminha confirmar, editar e cancelar e respeita busy e confirmavel", () => {
    const acoes: string[] = [];
    const draft = rascunhoFixture();
    const arvore = DraftCard({
      draft,
      state: "aguardando_confirmacao",
      onConfirm: () => acoes.push("confirmar"),
      onEdit: () => acoes.push("editar"),
      onCancel: () => acoes.push("cancelar"),
      busy: false,
    });
    const botoesDraft = botoes(arvore);
    expect(botoesDraft).toHaveLength(3);
    expect(botoesDraft.map((button) => button.props.disabled)).toEqual([false, false, false]);
    for (const button of botoesDraft)
      button.props.onClick?.({} as React.MouseEvent<HTMLButtonElement>);
    expect(acoes).toEqual(["confirmar", "editar", "cancelar"]);

    const draftBusy = botoes(
      DraftCard({
        draft,
        state: "aguardando_confirmacao",
        onConfirm: () => undefined,
        onEdit: () => undefined,
        onCancel: () => undefined,
        busy: true,
      }),
    );
    expect(draftBusy.map((button) => button.props.disabled)).toEqual([true, true, true]);

    const incompleto = botoes(
      DraftCard({
        draft: { ...draft, confirmavel: false },
        state: "aguardando_confirmacao",
        onConfirm: () => undefined,
        onEdit: () => undefined,
        onCancel: () => undefined,
        busy: false,
      }),
    );
    expect(incompleto.map((button) => button.props.disabled)).toEqual([true, false, false]);
  });

  it("mantém estados de confirmação, verificação, recibo e falha acessíveis", () => {
    const draft = rascunhoFixture();
    const tentativas: string[] = [];
    const props = {
      draft,
      onConfirm: () => tentativas.push("retry"),
      onEdit: () => undefined,
      onCancel: () => undefined,
      busy: false,
    };
    const aguardando = DraftCard({ ...props, state: "aguardando_confirmacao" });
    const verificando = DraftCard({ ...props, state: "verificando" });
    const enviado = DraftCard({
      ...props,
      draft: { ...draft, numeroChamado: "INC-20311" },
      state: "enviado",
    });
    const erro = DraftCard({
      ...props,
      draft: { ...draft, erro: "Falha simulada" },
      state: "erro",
    });

    expect(elementos(aguardando).find((item) => item.type === "section")?.props).toMatchObject({
      "aria-label": "Rascunho de chamado",
    });
    expect(elementos(verificando).find((item) => item.props.role === "status")?.props.role).toBe(
      "status",
    );
    expect(botoes(verificando)).toHaveLength(0);
    expect(elementos(enviado).find((item) => item.props.role === "status")).toBeDefined();
    expect(
      elementos(enviado)
        .map((item) => item.props.children)
        .join(" "),
    ).toContain("Chamado INC-20311 criado");
    expect(elementos(erro).find((item) => item.props.role === "alert")).toBeDefined();
    const botoesErro = botoes(erro);
    expect(botoesErro).toHaveLength(1);
    expect(texto(erro)).toContain("Falha simulada");
    botoesErro[0]?.props.onClick?.({} as React.MouseEvent<HTMLButtonElement>);
    expect(tentativas).toEqual(["retry"]);

    const retryIndisponivel = botoes(
      DraftCard({
        ...props,
        draft: { ...draft, erro: "Falha simulada", confirmavel: false },
        state: "erro",
      }),
    );
    expect(retryIndisponivel[0]?.props.disabled).toBe(true);

    for (const [tipo, ariaLabel] of [
      ["Novo chamado", "Rascunho de chamado"],
      ["Atualização", "Rascunho de atualização"],
      ["Reabertura", "Rascunho de reabertura"],
    ] as const) {
      const card = elementos(
        DraftCard({
          ...props,
          draft: { ...draft, tipo },
          state: "aguardando_confirmacao",
        }),
      ).find((item) => item.type === "section");
      expect(card?.props).toMatchObject({ "aria-label": ariaLabel });
    }
  });

  it("passa o chamado escolhido e sinaliza seleção e indisponibilidade dos botões", () => {
    const consulta = fixtureDeConsulta("lista").consulta;
    if (!consulta) throw new Error("Fixture sem consulta");
    const escolhidos: string[] = [];
    const arvore = TicketSelector({
      consulta,
      selecionado: "INC-20311",
      busy: false,
      onSelect: (numero) => escolhidos.push(numero),
    });
    const botoesLista = botoes(arvore);
    expect(botoesLista).toHaveLength(1);
    expect(botoesLista[0]?.props["aria-pressed"]).toBe(true);
    expect(botoesLista[0]?.props.disabled).toBe(false);
    botoesLista[0]?.props.onClick?.({} as React.MouseEvent<HTMLButtonElement>);
    expect(escolhidos).toEqual(["INC-20311"]);

    const semSelecao = botoes(
      TicketSelector({ consulta, selecionado: null, busy: false, onSelect: () => undefined }),
    );
    expect(semSelecao[0]?.props["aria-pressed"]).toBe(false);

    const ocupado = botoes(
      TicketSelector({ consulta, selecionado: null, busy: true, onSelect: () => undefined }),
    );
    expect(ocupado[0]?.props.disabled).toBe(true);

    const carregando = fixtureDeConsulta("carregando").consulta;
    if (!carregando) throw new Error("Fixture sem consulta carregando");
    expect(
      elementos(
        TicketSelector({
          consulta: carregando,
          selecionado: null,
          busy: false,
          onSelect: () => undefined,
        }),
      ).find((item) => item.props.role === "status"),
    ).toBeDefined();

    const cache = fixtureDeConsulta("cache").consulta;
    if (!cache) throw new Error("Fixture sem consulta em cache");
    expect(
      texto(
        TicketSelector({
          consulta: cache,
          selecionado: null,
          busy: false,
          onSelect: () => undefined,
        }),
      ),
    ).toMatch(/Dados salvos de\s+21\/10\/2026, 12:00/);
  });

  it("envia textos distintos para complementar ou reabrir o chamado selecionado", () => {
    const acoes: string[] = [];
    const props = {
      chamado: chamadoFixture(),
      disabled: false,
      onAction: (texto: string) => acoes.push(texto),
    };
    const botoesDetalhe = botoes(TicketDetail(props));
    expect(botoesDetalhe).toHaveLength(2);
    for (const button of botoesDetalhe)
      button.props.onClick?.({} as React.MouseEvent<HTMLButtonElement>);
    expect(acoes).toEqual([
      "Quero adicionar informações ao chamado INC-20311: ",
      "Quero solicitar a reabertura do chamado INC-20311: ",
    ]);
    expect(
      botoes(TicketDetail({ ...props, disabled: true })).map((button) => button.props.disabled),
    ).toEqual([true, true]);
  });

  it("formata datas no fuso do produto e preserva datas nulas ou inválidas", () => {
    expect(dataVisivel("2026-10-21T15:00:00.000Z")).toBe("21/10/2026, 12:00");
    expect(dataVisivel(null)).toBeNull();
    expect(dataVisivel("data-inválida")).toBe("data-inválida");
  });
});
