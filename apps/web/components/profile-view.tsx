"use client";

import type { UsuarioSessao } from "@/components/live-client";

function iniciais(nome: string): string {
  return nome
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((parte) => parte[0] ?? "")
    .join("")
    .toUpperCase();
}

function ProfileIcon({ nome }: { nome: "chat" | "user" | "logout" }) {
  const common = {
    width: 18,
    height: 18,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
  };
  if (nome === "chat")
    return (
      <svg {...common}>
        <path d="M4 5.5h16v11H9l-5 3v-14Z" />
      </svg>
    );
  if (nome === "user")
    return (
      <svg {...common}>
        <circle cx="12" cy="8" r="3" />
        <path d="M5.5 20c.4-4 2.8-6 6.5-6s6.1 2 6.5 6" />
      </svg>
    );
  return (
    <svg {...common}>
      <path d="M10 4H5v16h5M14 7l5 5-5 5M8 12h11" />
    </svg>
  );
}

export function ProfileView({
  usuario,
  onLogout,
}: {
  usuario: UsuarioSessao;
  onLogout: () => void;
}) {
  return (
    <div className="app-shell profile-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            N
          </span>
          <strong>Nexo Assist</strong>
        </div>
        <nav className="sidebar-nav" aria-label="Navegação principal">
          <a href="/">
            <ProfileIcon nome="chat" />
            Atendimento
          </a>
          <a className="nav-active" href="/perfil" aria-current="page">
            <ProfileIcon nome="user" />
            Meu perfil
          </a>
        </nav>
        <button
          className="mobile-logout"
          type="button"
          onClick={onLogout}
          aria-label="Sair da sessão"
        >
          <ProfileIcon nome="logout" />
        </button>
        <div className="sidebar-account">
          <div className="account-main">
            <span className="avatar">{iniciais(usuario.nome)}</span>
            <span>
              <strong>{usuario.nome}</strong>
              <small>{usuario.email}</small>
            </span>
          </div>
          <button className="logout-button" type="button" onClick={onLogout}>
            <ProfileIcon nome="logout" />
            Sair
          </button>
        </div>
      </aside>
      <div className="app-main">
        <header className="topbar">
          <div className="breadcrumb">
            <span>Service desk de TI</span>
            <span aria-hidden="true">›</span>
            <strong>Meu perfil</strong>
          </div>
        </header>
        <main className="profile-main">
          <h1>Meu perfil</h1>
          <p className="profile-intro">Seus dados de acesso ao service desk de TI.</p>
          <section className="profile-card" aria-label="Dados de acesso">
            <div className="profile-row">
              <span>Nome</span>
              <strong>{usuario.nome}</strong>
            </div>
            <div className="profile-row">
              <span>E-mail corporativo</span>
              <strong>{usuario.email}</strong>
              <small>Gerenciado pela TI</small>
            </div>
          </section>
          <section className="profile-card profile-password" aria-label="Senha">
            <div className="profile-password-main">
              <span className="profile-password-icon" aria-hidden="true">
                ⌕
              </span>
              <div>
                <strong>Senha</strong>
                <p>Gerenciada pela TI da Nexo</p>
              </div>
              <button type="button" disabled aria-describedby="profile-password-note">
                Redefinir senha
              </button>
            </div>
            <p id="profile-password-note" className="profile-password-note">
              A redefinição de senha não está disponível nesta demonstração. Para acesso, ligue para
              o ramal 4000.
            </p>
          </section>
        </main>
      </div>
    </div>
  );
}
