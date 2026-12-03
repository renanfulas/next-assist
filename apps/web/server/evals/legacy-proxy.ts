import { createServer } from "node:http";

const port = Number(process.env.PROXY_PORT ?? 4102);
const target = process.env.LEGACY_TARGET ?? "http://127.0.0.1:4101";
let offline = true;
let readsOffline = false;

createServer(async (request, response) => {
  const path = request.url ?? "/";
  if (path === "/__health") {
    response.writeHead(200).end("ok");
    return;
  }
  if (path === "/__control/online" && request.method === "POST") {
    offline = false;
    response.writeHead(200).end("online");
    return;
  }
  if (path === "/__control/offline" && request.method === "POST") {
    offline = true;
    response.writeHead(200).end("offline");
    return;
  }
  if (path === "/__control/reads-offline" && request.method === "POST") {
    readsOffline = true;
    response.writeHead(200).end("reads-offline");
    return;
  }
  if (path === "/__control/reads-online" && request.method === "POST") {
    readsOffline = false;
    response.writeHead(200).end("reads-online");
    return;
  }
  if (readsOffline && request.method === "GET" && /^\/chamados(?:\/|\?|$)/u.test(path)) {
    response.writeHead(503, { "Content-Type": "application/json" }).end(
      JSON.stringify({
        erro: {
          codigo: "TESTE_LEITURA_INDISPONIVEL",
          mensagem: "Leitura do legado indisponível no teste.",
        },
      }),
    );
    return;
  }
  if (offline && (request.method === "POST" || request.method === "PATCH")) {
    response.writeHead(503, { "Content-Type": "application/json" }).end(
      JSON.stringify({
        erro: { codigo: "TESTE_INDISPONIVEL", mensagem: "Legado indisponível no teste." },
      }),
    );
    return;
  }
  try {
    const headers = new Headers();
    for (const [key, value] of Object.entries(request.headers)) {
      if (
        ["host", "connection", "content-length", "transfer-encoding"].includes(key) ||
        value === undefined
      )
        continue;
      headers.set(key, Array.isArray(value) ? value.join(", ") : value);
    }
    const chunks: Buffer[] = [];
    for await (const chunk of request)
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    const body = chunks.length > 0 ? Buffer.concat(chunks) : undefined;
    const upstream = await fetch(new URL(path, target), {
      method: request.method ?? "GET",
      headers,
      ...(body ? { body } : {}),
      signal: AbortSignal.timeout(3000),
    });
    response.writeHead(upstream.status, {
      "Content-Type": upstream.headers.get("content-type") ?? "application/json",
    });
    response.end(Buffer.from(await upstream.arrayBuffer()));
  } catch {
    response.writeHead(503, { "Content-Type": "application/json" }).end(
      JSON.stringify({
        erro: { codigo: "TESTE_PROXY", mensagem: "Proxy de teste indisponível." },
      }),
    );
  }
}).listen(port, "127.0.0.1");
