"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ComandoConsole } from "@nexo/shared";
import { LoginDemo } from "./login-demo";
import { entrar, HttpError, lerSessao, sair, type UsuarioSessao } from "./live-client";
import {
  enviarComandoConsole,
  lerConversaConsole,
  listarConsole,
  type ConsoleConversa,
  type ConsoleItem,
  type FiltroConsole,
} from "./console-client";
import { conversaExemplo, listaExemplo } from "./console-fixtures";
import { ConsoleWorkspace } from "./console-workspace";

const intervaloAtualizacao = 3000;
const usuarioPrevia: UsuarioSessao = {
  id: "rafael",
  nome: "Rafael Costa",
  email: "rafael@nexo.local",
  area: "Suporte",
  papel: "analista",
  nivel: "N2",
};

export function ConsoleApp({
  modoPrevia = false,
  limiteMensagens,
}: {
  modoPrevia?: boolean;
  limiteMensagens: number;
}) {
  const [usuario, setUsuario] = useState<UsuarioSessao | null>(modoPrevia ? usuarioPrevia : null);
  const [checando, setChecando] = useState(!modoPrevia);
  const [lista, setLista] = useState<ConsoleItem[]>(modoPrevia ? listaExemplo : []);
  const [conversa, setConversa] = useState<ConsoleConversa | null>(
    modoPrevia ? conversaExemplo : null,
  );
  const [selecionadaId, setSelecionadaId] = useState<string | null>(
    modoPrevia ? conversaExemplo.id : null,
  );
  const [filtro, setFiltro] = useState<FiltroConsole>("todas");
  const [busca, setBusca] = useState("");
  const [carregandoLista, setCarregandoLista] = useState(!modoPrevia);
  const [carregandoDetalhe, setCarregandoDetalhe] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [conflito, setConflito] = useState<string | null>(null);
  const [reconectando, setReconectando] = useState(false);
  const selecaoRef = useRef(selecionadaId);
  const requisicaoLista = useRef(0);
  const requisicaoDetalhe = useRef(0);
  const comandoPendente = useRef(false);

  const expirar = useCallback((causa: unknown) => {
    if (causa instanceof HttpError && causa.status === 401) {
      setUsuario(null);
      setErro("Sua sessão terminou. Entre novamente.");
      return true;
    }
    return false;
  }, []);

  useEffect(() => {
    if (modoPrevia) return;
    let ativo = true;
    lerSessao("analista")
      .then((sessao) => {
        if (ativo) setUsuario(sessao?.papel === "analista" ? sessao : null);
      })
      .catch((causa: unknown) => {
        if (ativo)
          setErro(
            causa instanceof Error ? causa.message : "Não foi possível verificar sua sessão.",
          );
      })
      .finally(() => {
        if (ativo) setChecando(false);
      });
    return () => {
      ativo = false;
    };
  }, [modoPrevia]);

  const atualizar = useCallback(
    async (silencioso = false) => {
      if (modoPrevia || !usuario) return;
      const numeroLista = ++requisicaoLista.current;
      if (!silencioso) setCarregandoLista(true);
      try {
        const proximas = await listarConsole(filtro, busca);
        if (numeroLista !== requisicaoLista.current) return;
        setLista(proximas);
        setErro(null);
        setReconectando(false);
        const id = selecaoRef.current;
        if (id && !comandoPendente.current) {
          const detalheRequisicao = ++requisicaoDetalhe.current;
          const proximaConversa = await lerConversaConsole(id);
          if (detalheRequisicao === requisicaoDetalhe.current && selecaoRef.current === id)
            setConversa(proximaConversa);
        }
      } catch (causa) {
        if (numeroLista !== requisicaoLista.current) return;
        if (!expirar(causa)) {
          setErro(causa instanceof Error ? causa.message : "Não foi possível atualizar o console.");
          setReconectando(silencioso);
        }
      } finally {
        if (numeroLista === requisicaoLista.current) setCarregandoLista(false);
      }
    },
    [modoPrevia, usuario, filtro, busca, expirar],
  );

  useEffect(() => {
    if (!usuario || modoPrevia) return;
    void atualizar();
    const timer = window.setInterval(() => {
      void atualizar(true);
    }, intervaloAtualizacao);
    return () => window.clearInterval(timer);
  }, [usuario, modoPrevia, atualizar]);

  async function selecionar(id: string) {
    selecaoRef.current = id;
    setSelecionadaId(id);
    setConversa(null);
    setConflito(null);
    if (modoPrevia) {
      setConversa(conversaExemplo);
      return;
    }
    setCarregandoDetalhe(true);
    const numero = ++requisicaoDetalhe.current;
    try {
      const detalhe = await lerConversaConsole(id);
      if (numero === requisicaoDetalhe.current && selecaoRef.current === id) setConversa(detalhe);
      setErro(null);
    } catch (causa) {
      if (!expirar(causa))
        setErro(causa instanceof Error ? causa.message : "Não foi possível abrir a conversa.");
    } finally {
      setCarregandoDetalhe(false);
    }
  }

  async function comando(comandoAtual: ComandoConsole) {
    const id = selecaoRef.current;
    if (!id || ocupado || modoPrevia) return false;
    comandoPendente.current = true;
    requisicaoDetalhe.current += 1;
    setOcupado(true);
    setErro(null);
    setConflito(null);
    try {
      const resultado = await enviarComandoConsole(id, comandoAtual);
      if (selecaoRef.current === id) setConversa(resultado.conversa);
      if (!resultado.ok) setConflito(resultado.mensagem);
      await atualizar(true);
      return resultado.ok;
    } catch (causa) {
      if (!expirar(causa))
        setErro(causa instanceof Error ? causa.message : "Não foi possível executar a ação.");
      return false;
    } finally {
      comandoPendente.current = false;
      setOcupado(false);
    }
  }

  async function fazerLogin(email: string, senha: string) {
    const pessoa = await entrar(email, senha);
    if (pessoa.papel !== "analista") {
      window.location.assign("/");
      return;
    }
    setErro(null);
    setUsuario(pessoa);
  }

  async function fazerLogout() {
    try {
      await sair("analista");
      setUsuario(null);
      setLista([]);
      setConversa(null);
      setErro(null);
    } catch (causa) {
      setErro(causa instanceof Error ? causa.message : "Não foi possível sair.");
    }
  }

  if (checando)
    return (
      <div className="app-initial-loading" role="status">
        <span className="spinner" />
        Verificando sua sessão…
      </div>
    );
  if (!usuario)
    return (
      <>
        <LoginDemo
          onLogin={fazerLogin}
          limiteMensagens={limiteMensagens}
          initialEmail="rafael@nexo.local"
        />
        {erro && (
          <div className="app-global-error" role="alert">
            {erro}
          </div>
        )}
      </>
    );
  return (
    <ConsoleWorkspace
      usuario={usuario}
      lista={lista}
      conversa={conversa}
      selecionadaId={selecionadaId}
      filtro={filtro}
      busca={busca}
      carregandoLista={carregandoLista}
      carregandoDetalhe={carregandoDetalhe}
      ocupado={ocupado}
      erro={erro}
      conflito={conflito}
      reconectando={reconectando}
      onFiltro={setFiltro}
      onBusca={setBusca}
      onSelecionar={(id) => {
        void selecionar(id);
      }}
      onComando={comando}
      onAtualizar={() => {
        void atualizar();
      }}
      onSair={() => {
        void fazerLogout();
      }}
    />
  );
}
