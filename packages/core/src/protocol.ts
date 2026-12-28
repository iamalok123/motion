import type { Fields, Patch } from "./fields";

/** Raised when an older app could misread what the server sends. */
export const PROTOCOL = 1;

/** "page:<id>" or "comment:<id>". */
export type Key = `page:${string}` | `comment:${string}`;
export const keyOf = (kind: "page" | "comment", id: string): Key => `${kind}:${id}`;
export const idOf = (key: Key) => key.slice(key.indexOf(":") + 1);
export const isPageKey = (key: Key) => key.startsWith("page:");

/** Deleting for good cannot be undone by a later change from another device. */
export type Change = { key: Key; patch: Patch } | { key: Key; isGone: true };
export type SharedRecord = { key: Key; fields: Fields } | { key: Key; isGone: true };

export type FromDevice =
  /** `since` is the last change this device has. */
  | { type: "hello"; protocol: number; since: number }
  /** `tx` lets the server see that a change was already applied when it is sent again. */
  | { type: "change"; tx: string; changes: Change[] }
  /** Part of a page's text, as a Yjs update in Base64. Applying it twice does nothing. */
  | { type: "text"; tx: string; page: string; data: string };

export type Refusal = "invalid" | "tooLarge" | "missing";
export type FromServer =
  /** Without `seq`: part of what was missed. The device has all of it once "ready" comes. */
  | { type: "records"; seq?: number; records: SharedRecord[] }
  | { type: "text"; seq?: number; page: string; data: string }
  | { type: "ready"; seq: number }
  /** `records` holds what the server made of the changes where it differs. */
  | { type: "ack"; tx: string; seq: number; records?: SharedRecord[]; refused?: Key[] }
  | { type: "refused"; tx: string; why: Refusal }
  /** How many devices are connected, this one included. */
  | { type: "devices"; count: number };

/** Why the server closed a connection. */
export const CLOSED = { signedOut: 4001, tooOld: 4002, wrong: 4003 } as const;

/** Answered without waking the server, so it costs nothing. */
export const PING = "ping";
export const PONG = "pong";

export const LIMITS = {
  /** Values changed together in one message. */
  changes: 500,
  /** The JSON of them all, about. One large record can be more. */
  batch: 1_000_000,
  /** The JSON of one value. */
  value: 100_000,
  /** One piece of text in Base64, before the page is divided. */
  text: 8_000_000,
};

export function toBase64(bytes: Uint8Array): string {
  let text = "";
  for (let i = 0; i < bytes.length; i += 8192) {
    text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(text);
}

export function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
