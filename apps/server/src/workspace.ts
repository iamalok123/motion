import { DurableObject } from "cloudflare:workers";
import {
  CLOSED,
  LIMITS,
  PING,
  PONG,
  PROTOCOL,
  type FromDevice,
  type FromServer,
} from "@motion/core";
import type { Env } from "./env";
import { WorkspaceLog } from "./log";

/** One workspace: its history, and the devices that are connected to it. */
export class WorkspaceObject extends DurableObject<Env> {
  private log: WorkspaceLog;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.log = this.open();
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
  }

  private open(): WorkspaceLog {
    const { storage } = this.ctx;
    return new WorkspaceLog({
      all: <Row>(query: string, ...values: (string | number | null | ArrayBuffer)[]) =>
        storage.sql.exec(query, ...values).toArray() as Row[],
      atOnce: (run) => storage.transactionSync(run),
    });
  }

  /** The Worker has checked who this is. */
  override fetch(): Response {
    const { 0: device, 1: socket } = new WebSocketPair();
    // The object can sleep while devices stay connected, which costs nothing.
    this.ctx.acceptWebSocket(socket);
    return new Response(null, { status: 101, webSocket: device });
  }

  private isReady = (socket: WebSocket) => socket.deserializeAttachment() === "ready";

  private send(socket: WebSocket, message: FromServer) {
    socket.send(JSON.stringify(message));
  }

  private tellOthers(from: WebSocket | null, message: FromServer) {
    const text = JSON.stringify(message);
    for (const socket of this.ctx.getWebSockets()) {
      if (socket === from || !this.isReady(socket)) continue;
      try {
        socket.send(text);
      } catch {
        // It is closing. It asks for what it missed when it is back.
      }
    }
  }

  private countDevices(leaving?: WebSocket) {
    const ready = this.ctx
      .getWebSockets()
      .filter((socket) => socket !== leaving && this.isReady(socket));
    this.tellOthers(leaving ?? null, { type: "devices", count: ready.length });
  }

  override webSocketMessage(socket: WebSocket, data: string | ArrayBuffer): void {
    let message: FromDevice;
    try {
      if (typeof data !== "string") throw new Error("Not text");
      message = JSON.parse(data) as FromDevice;
    } catch {
      return socket.close(CLOSED.wrong, "Not a message");
    }
    try {
      this.answer(socket, message);
    } catch (error) {
      // Such as a daily limit. The device keeps its changes and tries again later.
      console.error("A message could not be handled", error);
      socket.close(1013, "Try again later");
    }
  }

  private answer(socket: WebSocket, message: FromDevice) {
    if (message.type === "hello") {
      if (message.protocol !== PROTOCOL) return socket.close(CLOSED.tooOld, "Reload Motion");
      const since = Number.isSafeInteger(message.since) ? message.since : 0;
      // A number this history never reached belongs to another one, so everything is sent.
      for (const each of this.log.missed(since > this.log.seq() ? 0 : since)) {
        this.send(socket, each);
      }
      socket.serializeAttachment("ready");
      return this.countDevices();
    }
    if (!this.isReady(socket)) return socket.close(CLOSED.wrong, "Say hello first");
    if (typeof message.tx !== "string" || message.tx.length > 100) {
      return socket.close(CLOSED.wrong, "Unknown message");
    }
    const { tx } = message;
    if (message.type === "change" && Array.isArray(message.changes)) {
      if (message.changes.length > LIMITS.changes) {
        return this.send(socket, { type: "refused", tx, why: "tooLarge" });
      }
      const { answer, tell } = this.log.change(tx, message.changes);
      this.send(socket, answer);
      if (tell) this.tellOthers(socket, tell);
      return;
    }
    if (
      message.type === "text" &&
      typeof message.page === "string" &&
      typeof message.data === "string"
    ) {
      const { page, data } = message;
      if (data.length > LIMITS.text) {
        return this.send(socket, { type: "refused", tx, why: "tooLarge" });
      }
      const result = this.log.text(page, data);
      if ("why" in result) return this.send(socket, { type: "refused", tx, why: result.why });
      this.send(socket, { type: "ack", tx, seq: result.seq });
      return this.tellOthers(socket, { type: "text", seq: result.seq, page, data });
    }
    socket.close(CLOSED.wrong, "Unknown message");
  }

  override webSocketClose(socket: WebSocket): void {
    this.countDevices(socket);
  }

  override webSocketError(socket: WebSocket): void {
    this.countDevices(socket);
  }

  /** Every device connects again, and those that were signed out are turned away. */
  disconnect(): void {
    for (const socket of this.ctx.getWebSockets()) socket.close(1012, "Connect again");
  }

  async deleteAll(): Promise<void> {
    this.disconnect();
    await this.ctx.storage.deleteAll();
    this.log = this.open();
  }
}
