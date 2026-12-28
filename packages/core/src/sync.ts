import {
  CLOSED,
  PROTOCOL,
  type Change,
  type FromDevice,
  type FromServer,
  type Key,
  type SharedRecord,
} from "./protocol";

export type Batch = { tx: string; changes: Change[] };
/** `upTo` marks the last stored piece it holds, so that newer pieces stay in line. */
export type TextPiece = { page: string; upTo: number; data: string };

/**
 * What a device keeps. Each call is one transaction: all of it is stored, or none.
 * With `seq`, the device then has everything up to that number.
 */
export type SyncStore = {
  since(): Promise<number>;
  /** The batch that was not confirmed yet, or else a new one with every waiting change. */
  nextBatch(): Promise<Batch | null>;
  confirmBatch(tx: string): Promise<void>;
  /** Waiting text, at most one piece per page. */
  nextTexts(limit: number, except: ReadonlySet<string>): Promise<TextPiece[]>;
  confirmText(piece: TextPiece): Promise<void>;
  takeRecords(records: SharedRecord[], seq?: number): Promise<void>;
  takeText(page: string, data: string, seq?: number): Promise<void>;
  reached(seq: number): Promise<void>;
  hasWaiting(): Promise<boolean>;
};

export type Link = { send(message: FromDevice): void; close(): void };
export type Connect = (events: {
  onOpen(): void;
  onMessage(message: FromServer): void;
  /** `code` is one of `CLOSED` when the server had a reason. */
  onClose(code?: number): void;
}) => Link;

export type SyncStatus = {
  link: "offline" | "connecting" | "live" | "signedOut" | "tooOld";
  /** Changes on this device that the server has not confirmed. */
  isWaiting: boolean;
  /** Something the server did not accept. */
  hasProblem: boolean;
};

const TEXTS_AT_ONCE = 8;
/** Waiting a little puts more letters in one message, which saves the free daily allowance. */
const WAIT = { alone: 10_000, together: 500 };
const RETRY = { first: 1000, last: 60_000 };

/** Keeps one device and the server equal. Knows nothing about browsers or how things are stored. */
export function createSync({
  store,
  connect,
  onStatus = () => {},
  onRefused = () => {},
  wait = WAIT,
  retry = RETRY,
}: {
  store: SyncStore;
  connect: Connect;
  onStatus?: (status: SyncStatus) => void;
  onRefused?: (keys: Key[]) => void;
  wait?: typeof WAIT;
  retry?: typeof RETRY;
}) {
  let status: SyncStatus = { link: "offline", isWaiting: false, hasProblem: false };
  let link: Link | null = null;
  let isStopped = true;
  let isReady = false;
  let devices = 1;
  let attempts = 0;
  let sendTimer: ReturnType<typeof setTimeout> | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  /** Sent and not answered yet, by transaction. */
  const sent = new Map<string, TextPiece | "batch">();
  /** Pages whose text was refused. They are not tried again until the app restarts. */
  const stuck = new Set<string>();
  let work: Promise<void> = Promise.resolve();

  function show(patch: Partial<SyncStatus>) {
    const next = { ...status, ...patch };
    if (JSON.stringify(next) === JSON.stringify(status)) return;
    status = next;
    onStatus(status);
  }

  /** One thing at a time, in the order it came. A failure means starting again from what is stored. */
  function run(task: () => Promise<void>) {
    const own = link;
    work = work.then(async () => {
      if (own !== link) return;
      try {
        await task();
      } catch (error) {
        console.error("Syncing stopped and will start again", error);
        own?.close();
        lost(own);
      }
    });
  }

  async function sendWaiting(): Promise<void> {
    if (!isReady || !link || sent.size > 0) return;
    const own = link;
    const batch = await store.nextBatch();
    if (own !== link) return;
    if (batch) {
      sent.set(batch.tx, "batch");
      own.send({ type: "change", ...batch });
      return;
    }
    // Only now: the server must know a page before its text.
    const pieces = await store.nextTexts(TEXTS_AT_ONCE, stuck);
    if (own !== link) return;
    for (const piece of pieces) {
      const tx = `${piece.page}:${piece.upTo}`;
      sent.set(tx, piece);
      own.send({ type: "text", tx, page: piece.page, data: piece.data });
    }
    if (pieces.length === 0) show({ isWaiting: await store.hasWaiting() });
  }

  async function receive(message: FromServer): Promise<void> {
    switch (message.type) {
      case "records":
        return store.takeRecords(message.records, message.seq);
      case "text":
        return store.takeText(message.page, message.data, message.seq);
      case "ready":
        await store.reached(message.seq);
        isReady = true;
        attempts = 0;
        show({ link: "live", isWaiting: await store.hasWaiting() });
        return sendWaiting();
      case "devices":
        devices = message.count;
        // Someone is there now, so what was waiting goes out at once.
        if (devices > 1 && sendTimer !== undefined) flush();
        return;
      case "ack": {
        const what = sent.get(message.tx);
        // Confirmed before the number moves on: after a crash in between, sending again is harmless.
        if (what === "batch") {
          await store.confirmBatch(message.tx);
          if (message.records) await store.takeRecords(message.records);
          if (message.refused?.length) {
            show({ hasProblem: true });
            onRefused(message.refused);
          }
        } else if (what) await store.confirmText(what);
        await store.reached(message.seq);
        sent.delete(message.tx);
        return sendWaiting();
      }
      case "refused": {
        const what = sent.get(message.tx);
        sent.delete(message.tx);
        if (what === "batch") await store.confirmBatch(message.tx);
        else if (what && message.why === "missing") await store.confirmText(what);
        else if (what) stuck.add(what.page);
        if (message.why !== "missing") show({ hasProblem: true });
        return sendWaiting();
      }
    }
  }

  function lost(own: Link | null, code?: number) {
    if (own !== link) return;
    link = null;
    isReady = false;
    devices = 1;
    sent.clear();
    clearTimeout(sendTimer);
    sendTimer = undefined;
    if (code === CLOSED.signedOut) return show({ link: "signedOut" });
    if (code === CLOSED.tooOld) return show({ link: "tooOld" });
    show({ link: "offline" });
    if (isStopped) return;
    const longest = Math.min(retry.last, retry.first * 2 ** attempts++);
    // Not all devices at the same moment after the server was away.
    retryTimer = setTimeout(open, longest * (0.5 + Math.random() / 2));
  }

  function open() {
    clearTimeout(retryTimer);
    if (isStopped || link) return;
    show({ link: "connecting" });
    const own: Link = connect({
      onOpen: () =>
        run(async () => {
          const since = await store.since();
          if (own === link) own.send({ type: "hello", protocol: PROTOCOL, since });
        }),
      onMessage: (message) => {
        if (own === link) run(() => receive(message));
      },
      onClose: (code) => lost(own, code),
    });
    link = own;
  }

  const flush = () => {
    clearTimeout(sendTimer);
    sendTimer = undefined;
    run(sendWaiting);
  };

  return {
    start() {
      isStopped = false;
      open();
    },
    stop() {
      isStopped = true;
      clearTimeout(retryTimer);
      const own = link;
      own?.close();
      lost(own);
    },
    /** Something changed on this device. */
    changed() {
      show({ isWaiting: true });
      sendTimer ??= setTimeout(flush, devices > 1 ? wait.together : wait.alone);
    },
    /** Sends now, for example because the app is about to be hidden. */
    flush,
    /** Tries now instead of waiting, for example because the internet is back. */
    retry() {
      if (link || isStopped) return;
      attempts = 0;
      open();
    },
    status: () => status,
    /** Resolves when what has arrived so far is stored. */
    settled: () => work,
  };
}
export type Sync = ReturnType<typeof createSync>;
