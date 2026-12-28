import { setAccount } from "./account";
import { announce, goLive, repo, workspace } from "./app";
import { textFor } from "./arrival";

/** Its message can be shown as it is. */
export class AccountError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

/** Asks the account server. `body` makes it a change instead of a question. */
export async function ask<T>(path: string, body?: object): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/v1/${path}`, {
      ...(body && {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new AccountError("offline", "Motion’s server cannot be reached. Check the connection.");
  }
  if (response.status === 429) {
    throw new AccountError("tooMany", "Too many tries. Wait a minute, then try again.");
  }
  const isJson = response.headers.get("content-type")?.includes("json");
  const answer: unknown = isJson ? await response.json() : null;
  if (!response.ok) {
    const code = (answer as { code?: string } | null)?.code ?? "";
    throw new AccountError(code, textFor(code));
  }
  // Without a server, an address like this one answers with the app itself.
  if (!isJson) throw new AccountError("offline", "Accounts are not available at this address.");
  return answer as T;
}

type User = { id: string; email: string; name: string; twoFactorEnabled?: boolean | null };
export const session = () => ask<{ user: User } | null>("auth/get-session");

/** Connects this device's notes with whoever is signed in now. */
export async function connectDevice(): Promise<void> {
  const user = (await session())?.user;
  if (!user) throw new AccountError("", "Signing in did not work. Try again.");
  const known = await repo.account();
  if (known && known.id !== user.id) {
    await ask("auth/sign-out", {});
    throw new AccountError(
      "other",
      `This device holds the notes of ${known.email}. Sign in with that address, or remove its notes from this device first.`,
    );
  }
  await workspace.settled();
  const account = { id: user.id, email: user.email, name: user.name };
  await repo.link(account);
  setAccount({ account });
  announce({ account });
  await goLive();
  (await import("./live")).connectAgain();
}

/** Ends the session here. The notes stay, unless `isRemoving`. */
export async function signOut(isRemoving: boolean): Promise<void> {
  try {
    await ask("auth/sign-out", {});
  } catch (error) {
    // Being signed out already is fine.
    if (error instanceof AccountError && ["offline", "tooMany"].includes(error.code)) throw error;
  }
  if (isRemoving) await removeNotes();
  else (await import("./live")).connectAgain();
}

/** Removes every note from this device, and starts Motion again. */
export async function removeNotes(): Promise<void> {
  await (await import("./live")).stopLive();
  announce({ isClosing: true });
  await repo.clear();
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith("motion.unsaved.") || key === "motion.tabs.v1") localStorage.removeItem(key);
  }
  sessionStorage.removeItem("motion.tabs.v1");
  window.location.replace("/");
}

/** Deletes the account and its notes on the server. This device keeps its notes. */
export async function deleteAccount(password: string): Promise<void> {
  await ask("auth/delete-user", password ? { password } : {});
  await (await import("./live")).stopLive();
  await repo.unlink();
  setAccount({ account: null });
  announce({ account: null });
}
