import { CLOSED } from "@motion/core";
import { hasEmail, hasGoogle, originOf, type Env } from "./env";

export { Accounts } from "./accounts";
export { WorkspaceObject } from "./workspace";

/** A browser cannot read why a connection was refused, so it is opened and closed with a reason. */
function turnAway(code: number): Response {
  const { 0: device, 1: socket } = new WebSocketPair();
  socket.accept();
  socket.close(code);
  return new Response(null, { status: 101, webSocket: device });
}

async function connect(request: Request, env: Env): Promise<Response> {
  if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
    return new Response("Expected a WebSocket", { status: 426 });
  }
  // Another website must not connect with the cookies of someone who is signed in here.
  if (request.headers.get("origin") !== originOf(request, env)) {
    return new Response("Not allowed", { status: 403 });
  }
  const accounts = env.ACCOUNTS.getByName("accounts");
  const workspace = await accounts.workspaceFor(
    new Request(request.url, { headers: { cookie: request.headers.get("cookie") ?? "" } }),
    new URL(request.url).searchParams.get("account"),
  );
  if (!workspace) return turnAway(CLOSED.signedOut);
  return env.WORKSPACES.getByName(workspace).fetch(request);
}

export default {
  async fetch(request, env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/api/v1/auth/")) {
      return env.ACCOUNTS.getByName("accounts").fetch(request);
    }
    if (pathname === "/api/v1/live") return connect(request, env);
    if (pathname === "/api/v1/config") {
      return Response.json({ google: hasGoogle(env), email: hasEmail(env) });
    }
    return Response.json({ message: "Not found" }, { status: 404 });
  },
} satisfies ExportedHandler<Env>;
