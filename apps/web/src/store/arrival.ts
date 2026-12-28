const TEXTS: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "This email and password do not match.",
  INVALID_EMAIL: "This is not a complete email address.",
  INVALID_PASSWORD: "This password is not right.",
  PASSWORD_TOO_SHORT: "Use at least 10 characters.",
  PASSWORD_TOO_LONG: "This password is too long. Use up to 128 characters.",
  INVALID_CODE: "This code is not right. Codes change every 30 seconds.",
  INVALID_BACKUP_CODE: "This backup code is not right, or was used before.",
  INVALID_TWO_FACTOR_COOKIE: "This took too long. Sign in again.",
  ACCOUNT_TEMPORARILY_LOCKED: "Too many wrong codes. Try again in 15 minutes.",
  INVALID_TOKEN: "This link does not work anymore. Ask for a new one.",
  TOKEN_EXPIRED: "This link does not work anymore. Ask for a new one.",
  SESSION_EXPIRED: "Sign out and in again first, to show it is you.",
  SESSION_NOT_FRESH: "Sign out and in again first, to show it is you.",
  account_not_linked: "This email already has a password here. Sign in with it instead.",
  access_denied: "Google sign-in was cancelled.",
};
/** Says in plain words what the account server reports by a name. */
export const textFor = (code: string) => TEXTS[code] ?? "This did not work. Try again.";

export type Arrival = { isSignedIn: boolean; resetToken: string | null; problem: string | null };

/** What a link from an email or from Google says. It is taken out of the address. */
export function takeArrival(): Arrival {
  const url = new URL(window.location.href);
  const { searchParams: said } = url;
  const problem = said.get("error");
  const arrival = {
    isSignedIn: said.has("signed-in") && !problem,
    resetToken: said.get("reset"),
    problem: problem && textFor(problem),
  };
  for (const name of ["signed-in", "reset", "error", "error_description", "state"]) {
    said.delete(name);
  }
  if (url.href !== window.location.href) history.replaceState(history.state, "", url);
  return arrival;
}
