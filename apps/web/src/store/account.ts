import type { SyncStatus } from "@motion/core";
import { useSyncExternalStore } from "react";
import type { Account } from "./types";

type State = {
  /** Whose notes this device holds, also while signed out or offline. */
  account: Account | null;
  status: SyncStatus;
};

const IDLE: SyncStatus = { link: "connecting", isWaiting: false, hasProblem: false };
let state: State = { account: null, status: IDLE };
const listeners = new Set<() => void>();

export const getAccount = () => state;

export function setAccount(patch: Partial<State>): void {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}

export const useAccount = <T>(select: (state: State) => T): T =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => select(state),
  );

/** Where the notes are, in a few words. */
export function describe({ account, status }: State): string {
  if (!account) return "On this device only";
  if (status.link === "signedOut") return "Signed out. Notes stay on this device";
  if (status.link === "tooOld") return "Reload Motion to keep syncing";
  if (status.link === "offline") return "Offline. Changes are kept here";
  if (status.link === "connecting") return "Connecting…";
  if (status.hasProblem) return "A change could not be synced";
  return status.isWaiting ? "Syncing…" : "Synced";
}

/** Whether syncing stopped, so that it is worth showing. */
export const needsLook = ({ account, status }: State): boolean =>
  !!account && (["offline", "signedOut", "tooOld"].includes(status.link) || status.hasProblem);
