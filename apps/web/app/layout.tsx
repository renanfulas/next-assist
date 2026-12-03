import type { ReactNode } from "react";
import "./globals.css";

export const metadata = {
  title: "Atendimento | Nexo Assist",
  description: "Assistente de service desk de TI",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
