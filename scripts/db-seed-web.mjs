import pg from "pg";

try {
  process.loadEnvFile(".env");
} catch (error) {
  if (error?.code !== "ENOENT") throw error;
}

const url = process.env.WEB_DATABASE_URL;
if (!url) throw new Error("WEB_DATABASE_URL é obrigatória para o seed.");
const client = new pg.Client({ connectionString: url });

const users = [
  ["bruno", "Bruno", "bruno@nexo.local", "Tecnologia", "funcionario", null],
  ["ana", "Ana", "ana@nexo.local", "Operações", "funcionario", null],
  ["carla", "Carla", "carla@nexo.local", "Financeiro", "funcionario", null],
  ["diego", "Diego", "diego@nexo.local", "Comercial", "funcionario", null],
  ["rafael", "Rafael Lima", "rafael@nexo.local", "Service Desk", "analista", "N2"],
];

const articles = [
  [
    "vpn-809-win10",
    "VPN erro 809 no Windows 10",
    "Reinstale o cliente VPN e reinicie o computador.",
    { sistema: "Windows 10", erro: "809" },
  ],
  [
    "vpn-acesso",
    "Acesso à VPN",
    "Confirme se a conta corporativa está ativa e conecte-se pela rede autorizada.",
    { tema: "VPN" },
  ],
  [
    "senha",
    "Senha da conta corporativa",
    "Use o portal interno de redefinição de senha.",
    { tema: "Acesso" },
  ],
  [
    "email",
    "Falha no e-mail",
    "Confira a conexão e reinicie o aplicativo de e-mail.",
    { tema: "E-mail" },
  ],
  [
    "impressora",
    "Impressora indisponível",
    "Confira a fila de impressão e o estado da impressora.",
    { tema: "Hardware" },
  ],
  [
    "sap",
    "Acesso ao SAP",
    "Confira a mensagem de erro e informe o módulo afetado.",
    { tema: "Software" },
  ],
  [
    "equipamento",
    "Solicitação de equipamento",
    "Informe o tipo de equipamento e a justificativa de uso.",
    { tema: "Hardware" },
  ],
  [
    "rede",
    "Conexão de rede",
    "Confira se a rede corporativa aparece e informe o local afetado.",
    { tema: "Rede" },
  ],
];

await client.connect();
try {
  await client.query("BEGIN");
  for (const [id, nome, email, area, papel, nivel] of users) {
    await client.query(
      "INSERT INTO usuarios(id,nome,email,area,papel,nivel) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT(id) DO NOTHING",
      [id, nome, email, area, papel, nivel],
    );
    if (papel === "funcionario") {
      const conversaId = `conversa-${id}`;
      const estado = {
        conversaId,
        versao: 0,
        estado: "agent",
        funcionarioId: id,
        analistaResponsavel: null,
        rascunho: null,
      };
      await client.query(
        "INSERT INTO conversas(id,funcionario_id,estado) VALUES ($1,$2,$3) ON CONFLICT(funcionario_id) DO NOTHING",
        [conversaId, id, estado],
      );
    }
  }
  await client.query(
    "INSERT INTO equipamentos(id,usuario_id,tipo,modelo,sistema) VALUES ($1,$2,$3,$4,$5) ON CONFLICT(id) DO NOTHING",
    ["equip-bruno", "bruno", "notebook", "NexoBook", "Windows 11"],
  );
  for (const [id, titulo, corpo, aplicaA] of articles) {
    await client.query(
      "INSERT INTO artigos(id,titulo,corpo,aplica_a) VALUES ($1,$2,$3,$4) ON CONFLICT(id) DO NOTHING",
      [id, titulo, corpo, aplicaA],
    );
  }
  await client.query("COMMIT");
  console.log("Seed web aplicado sem alterar conversas existentes.");
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  await client.end();
}
