import { createSync, PING, PONG, type Connect, type FromServer, type Sync } from "@motion/core";
import { wordsOf } from "../page/words";
import { getAccount, setAccount } from "./account";
import { announce, onMessage, repo, showDoc, workspace } from "./app";
import type { Arrived } from "./repo";
import { dropMissing } from "./ui";

/*
 * Keeps this device and the server equal while Motion is open. Of several tabs, one does it for
 * all, and another takes over when it closes.
 */

const HEARTBEAT = 30_000;

const connect: Connect = ({ onOpen, onMessage, onClose }) => {
  const url = new URL("/api/v1/live", window.location.href);
  url.protocol = url.protocol.replace("http", "ws");
  // The server refuses when someone else is signed in, so two accounts can never mix.
  url.searchParams.set("account", getAccount().account?.id ?? "");
  const socket = new WebSocket(url);
  let heardAt = Date.now();
  // A connection can be gone for minutes before the browser notices.
  const heartbeat = setInterval(() => {
    if (Date.now() - heardAt > HEARTBEAT * 2.5) return leave();
    if (socket.readyState === WebSocket.OPEN) socket.send(PING);
  }, HEARTBEAT);
  function leave(code?: number) {
    clearInterval(heartbeat);
    socket.close();
    onClose(code);
  }
  socket.onopen = onOpen;
  socket.onmessage = ({ data }: MessageEvent<string>) => {
    heardAt = Date.now();
    if (data !== PONG) onMessage(JSON.parse(data) as FromServer);
  };
  socket.onclose = ({ code }) => leave(code);
  return {
    send: (message) => socket.send(JSON.stringify(message)),
    close: () => {
      clearInterval(heartbeat);
      socket.close();
    },
  };
};

let showing: Promise<void> = Promise.resolve();

/** Shows what other devices changed, here and in the other tabs. */
function show({ pages = [], gone = [], comments = [], docs = [] }: Partial<Arrived>) {
  showing = showing
    .then(async () => {
      if (gone.length) {
        workspace.dropped(gone);
        dropMissing((id) => workspace.get(id) !== undefined);
      }
      if (pages.length) await workspace.reload(pages);
      if (comments.length) await workspace.reloadComments(comments);
      announce({ pages, gone, comments });
      for (const { id, version, blocks } of docs) {
        workspace.setText(id, wordsOf(blocks));
        showDoc(id, version);
        announce({ doc: { id, version } });
      }
    })
    .catch((error: unknown) => console.error("A change could not be shown", error));
}

let sync: Sync | null = null;
/** Ends the work of this tab, so that another one can take over. */
let leaveWork: (() => void) | null = null;
let isWanted = false;

async function work(): Promise<void> {
  if (!isWanted) return;
  const own = createSync({
    store: await repo.syncStore(show),
    connect,
    onStatus: (status) => {
      setAccount({ status });
      announce({ status });
    },
    onRefused: (keys) => console.error("The server did not accept", keys),
  });
  sync = own;
  own.start();
  await new Promise<void>((resolve) => (leaveWork = resolve));
  sync = null;
  own.stop();
  await own.settled();
}

export function startLive(): void {
  if (isWanted) return;
  isWanted = true;
  if ("locks" in navigator) void navigator.locks.request("motion.sync", work);
  // Only at a plain http address. Every tab then syncs, which does no harm.
  else void work();
  announce({ isAsking: true });
}

/** Stops syncing in this tab, once what is under way is stored. */
export async function stopLive(): Promise<void> {
  isWanted = false;
  const own = sync;
  leaveWork?.();
  leaveWork = null;
  own?.stop();
  await own?.settled();
}

/** After signing in again, in whichever tab does the work. */
export function connectAgain(): void {
  if (sync) {
    sync.stop();
    sync.start();
  } else announce({ isSignedIn: true });
}

/** Something on this device waits to be sent. */
export const changed = () => sync?.changed();

onMessage((message) => {
  if (message.status) setAccount({ status: message.status });
  if (!sync) return;
  if (message.isQueued) sync.changed();
  if (message.isAsking) announce({ status: sync.status() });
  if (message.isSignedIn) connectAgain();
});

window.addEventListener("online", () => sync?.retry());
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") sync?.retry();
  // Text is stored first, a moment after the app is hidden.
  else setTimeout(() => sync?.flush(), 100);
});
