import { DurableObject } from "cloudflare:workers";
import { betterAuth } from "better-auth";
import { hasEmail, hasGoogle, isLocal, originOf, type Env } from "./env";
import { brevo, Mailer, printMail } from "./mailer";
import { authOptions } from "./options";

const AUTH = "/api/v1/auth";
/** After these, devices that are connected have to show again who they are. */
const ENDS_SESSIONS = new Set(
  ["/sign-out", "/revoke-session", "/revoke-sessions", "/revoke-other-sessions"].map(
    (path) => AUTH + path,
  ),
);

/**
 * Everything about accounts runs in this one object. Checking a password takes more computing time
 * than the 10 ms a normal request has on the free plan.
 */
export class Accounts extends DurableObject<Env> {
  private mailer: Mailer;
  private made = new Map<string, ReturnType<typeof this.make>>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const { BREVO_API_KEY: key, EMAIL_FROM: from } = env;
    this.mailer = new Mailer(
      ctx.storage,
      !isLocal(env) && key && from ? brevo(key, from) : printMail,
    );
  }

  /** Made once and kept here, so there is no secret to set up or to leak. */
  private secret(): string {
    const { sql } = this.ctx.storage;
    sql.exec("CREATE TABLE IF NOT EXISTS secrets (name TEXT PRIMARY KEY, value TEXT NOT NULL)");
    const fresh = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
    sql.exec("INSERT OR IGNORE INTO secrets (name, value) VALUES ('auth', ?)", fresh);
    return sql.exec<{ value: string }>("SELECT value FROM secrets WHERE name = 'auth'").one().value;
  }

  private make(origin: string) {
    const { env } = this;
    const options = authOptions({
      origin,
      secret: this.secret(),
      hasEmail: hasEmail(env),
      send: (mail) => this.mailer.add(mail),
      ...(hasGoogle(env) && {
        google: {
          clientId: env.GOOGLE_CLIENT_ID ?? "",
          clientSecret: env.GOOGLE_CLIENT_SECRET ?? "",
        },
      }),
    });
    return betterAuth({
      ...options,
      database: env.DB,
      emailAndPassword: {
        ...options.emailAndPassword,
        onPasswordReset: ({ user }) => this.disconnect(user.id),
      },
      user: {
        deleteUser: {
          enabled: true,
          beforeDelete: (user) => this.deleteWorkspace(user.id),
        },
      },
    });
  }

  private authFor(request: Request) {
    const origin = originOf(request, this.env);
    if (!origin) return null;
    const auth = this.made.get(origin) ?? this.make(origin);
    this.made.set(origin, auth);
    return auth;
  }

  override async fetch(request: Request): Promise<Response> {
    const auth = this.authFor(request);
    if (!auth) return Response.json({ message: "APP_URL is not set" }, { status: 503 });
    const isEnding = ENDS_SESSIONS.has(new URL(request.url).pathname);
    const session = isEnding && (await auth.api.getSession({ headers: request.headers }));
    const response = await auth.handler(request);
    if (session && response.ok) await this.disconnect(session.user.id);
    return response;
  }

  override alarm(): Promise<void> {
    return this.mailer.sendDue();
  }

  /** The workspace of this account, or null when someone else, or nobody, is signed in. */
  async workspaceFor(request: Request, account: string | null): Promise<string | null> {
    const session = await this.authFor(request)?.api.getSession({ headers: request.headers });
    if (session?.user.id !== account) return null;
    const { id } = session.user;
    await this.env.DB.prepare("INSERT OR IGNORE INTO workspace (id, ownerId) VALUES (?, ?)")
      .bind(crypto.randomUUID(), id)
      .run();
    return this.workspaceOf(id);
  }

  private workspaceOf(ownerId: string): Promise<string | null> {
    return this.env.DB.prepare("SELECT id FROM workspace WHERE ownerId = ?")
      .bind(ownerId)
      .first<string>("id");
  }

  private async disconnect(userId: string) {
    const id = await this.workspaceOf(userId);
    if (id) await this.env.WORKSPACES.getByName(id).disconnect();
  }

  private async deleteWorkspace(userId: string) {
    const id = await this.workspaceOf(userId);
    if (!id) return;
    await this.env.WORKSPACES.getByName(id).deleteAll();
    await this.env.DB.prepare("DELETE FROM workspace WHERE id = ?").bind(id).run();
  }
}
