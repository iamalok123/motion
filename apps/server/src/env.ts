import type { Accounts } from "./accounts";
import type { WorkspaceObject } from "./workspace";

export type Env = {
  DB: D1Database;
  ACCOUNTS: DurableObjectNamespace<Accounts>;
  WORKSPACES: DurableObjectNamespace<WorkspaceObject>;
  /** Where Motion is opened. Without it, the server only answers on this computer or network. */
  APP_URL?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  BREVO_API_KEY?: string;
  EMAIL_FROM?: string;
};

const LOCAL =
  /^(localhost|127\.0\.0\.1|10(\.\d+){3}|192\.168(\.\d+){2}|172\.(1[6-9]|2\d|3[01])(\.\d+){2})(:\d+)?$/;

/** The address people use, or null when this server is online but was not told its address. */
export function originOf(request: Request, env: Env): string | null {
  if (env.APP_URL) return new URL(env.APP_URL).origin;
  const { host } = new URL(request.url);
  return LOCAL.test(host) ? `http://${host}` : null;
}

export const isLocal = (env: Env) => !env.APP_URL;
export const hasGoogle = (env: Env) => !!env.GOOGLE_CLIENT_ID && !!env.GOOGLE_CLIENT_SECRET;
export const hasEmail = (env: Env) => isLocal(env) || (!!env.BREVO_API_KEY && !!env.EMAIL_FROM);
