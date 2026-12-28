import { X } from "lucide-react";
import { useEffect, useId, useState, type ComponentProps, type ReactNode } from "react";
import { Dialog } from "../shell/Panel";
import { say } from "../shell/toast";
import { useAccount } from "../store/account";
import { AccountError, ask, connectDevice } from "../store/signIn";
import { setUi, type AccountView } from "../store/ui";
import { RemoveNotes, Settings } from "./Settings";
import "./account.css";

const close = () => setUi({ account: null });

/** Runs one request at a time, and says what went wrong. */
export function useAsk(first?: string) {
  const [state, setState] = useState<{ isBusy: boolean; problem?: string; code?: string }>({
    isBusy: false,
    problem: first,
  });
  const run = async (task: () => Promise<unknown>) => {
    if (state.isBusy) return;
    setState({ isBusy: true });
    try {
      await task();
      setState({ isBusy: false });
    } catch (error) {
      if (!(error instanceof AccountError)) console.error("Something in the account failed", error);
      const problem = error instanceof AccountError ? error.message : "This did not work.";
      setState({ isBusy: false, problem, code: (error as AccountError).code });
    }
  };
  return { ...state, run };
}

export function Problem({ children }: { children?: string }) {
  return children ? (
    <p role="alert" className="account-problem">
      {children}
    </p>
  ) : null;
}

export function Field({
  label,
  hint,
  ...input
}: { label: string; hint?: string } & ComponentProps<"input">) {
  const id = useId();
  return (
    <div className="account-field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        className="field"
        required
        spellCheck={false}
        autoCapitalize="none"
        aria-describedby={hint ? `${id}-hint` : undefined}
        {...input}
      />
      {hint && <small id={`${id}-hint`}>{hint}</small>}
    </div>
  );
}

export function Form({
  onSubmit,
  children,
}: {
  onSubmit: (values: Record<string, string>) => void;
  children: ReactNode;
}) {
  return (
    <form
      className="account-form"
      onSubmit={(event) => {
        event.preventDefault();
        const values = [...new FormData(event.currentTarget)];
        onSubmit(Object.fromEntries(values.map(([name, value]) => [name, String(value)])));
      }}
    >
      {children}
    </form>
  );
}

const Email = (props: ComponentProps<"input">) => (
  <Field label="Email" name="email" type="email" autoComplete="username" {...props} />
);

function GoogleMark() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 48 48">
      <path
        fill="#4285f4"
        d="M45.1 24.5c0-1.6-.1-3.1-.4-4.5H24v8.5h11.8a10.1 10.1 0 0 1-4.4 6.6v5.5h7.1c4.2-3.8 6.6-9.5 6.6-16.1Z"
      />
      <path
        fill="#34a853"
        d="M24 46c5.9 0 10.9-2 14.5-5.3l-7.1-5.5a13.4 13.4 0 0 1-20-7H4.1v5.7A22 22 0 0 0 24 46Z"
      />
      <path fill="#fbbc05" d="M11.4 28.2a13.2 13.2 0 0 1 0-8.4v-5.7H4.1a22 22 0 0 0 0 19.8Z" />
      <path
        fill="#ea4335"
        d="M24 10.8c3.2 0 6.1 1.1 8.4 3.3l6.3-6.3A22 22 0 0 0 4.1 14.1l7.3 5.7A13.1 13.1 0 0 1 24 10.8Z"
      />
    </svg>
  );
}

type Step =
  | { name: "signIn" | "signUp" | "code" | "forgot"; problem?: string }
  | { name: "sent"; about: "confirm" | "reset"; email: string }
  | { name: "reset"; token: string };

const TITLES: Record<Step["name"], string> = {
  signIn: "Sign in to Motion",
  signUp: "Create your account",
  code: "Two-step sign-in",
  forgot: "Forgot your password?",
  sent: "Check your email",
  reset: "Choose a new password",
};

const AFTER_LINK = "/?signed-in=1";

async function finish() {
  await connectDevice();
  close();
  say("You are signed in. Your notes are syncing.");
}

function WithGoogle({ run, isBusy }: Pick<ReturnType<typeof useAsk>, "run" | "isBusy">) {
  const go = async () => {
    const { url } = await ask<{ url: string }>("auth/sign-in/social", {
      provider: "google",
      callbackURL: AFTER_LINK,
      errorCallbackURL: "/",
    });
    window.location.assign(url);
  };
  return (
    <button type="button" className="google-button" disabled={isBusy} onClick={() => void run(go)}>
      <GoogleMark />
      Continue with Google
    </button>
  );
}

function SignIn({ step, go }: { step: Step & { problem?: string }; go: (step: Step) => void }) {
  const isNew = step.name === "signUp";
  const { run, isBusy, problem, code } = useAsk(step.problem);
  const [offers, setOffers] = useState<{ google: boolean; email: boolean } | string>();
  useEffect(() => {
    ask<{ google: boolean; email: boolean }>("config").then(setOffers, (error: Error) =>
      setOffers(error.message),
    );
  }, []);

  const submit = async ({ email = "", password = "" }: Record<string, string>) => {
    if (isNew) {
      const name = email.split("@")[0] ?? "";
      await ask("auth/sign-up/email", { name, email, password, callbackURL: AFTER_LINK });
      return go({ name: "sent", about: "confirm", email });
    }
    try {
      const answer = await ask<{ twoFactorRedirect?: boolean }>("auth/sign-in/email", {
        email,
        password,
        callbackURL: AFTER_LINK,
      });
      if (answer.twoFactorRedirect) return go({ name: "code" });
    } catch (error) {
      if ((error as AccountError).code !== "EMAIL_NOT_VERIFIED") throw error;
      return go({ name: "sent", about: "confirm", email });
    }
    await finish();
  };

  if (typeof offers === "string") return <Problem>{offers}</Problem>;
  return (
    <>
      <p>
        {isNew
          ? "Your notes then appear on every device where you sign in. The notes on this device come along."
          : "The notes on this device are added to your account."}
      </p>
      {offers?.google && <WithGoogle run={run} isBusy={isBusy} />}
      {offers?.google && offers.email && <div className="account-or">or</div>}
      {offers?.email !== false && (
        <Form onSubmit={(values) => void run(() => submit(values))}>
          <Email autoFocus />
          <Field
            key={step.name}
            label="Password"
            name="password"
            type="password"
            hint={isNew ? "At least 10 characters" : undefined}
            minLength={isNew ? 10 : undefined}
            maxLength={128}
            autoComplete={isNew ? "new-password" : "current-password"}
          />
          <Problem>{problem}</Problem>
          {code === "other" && <RemoveNotes />}
          <button type="submit" className="main-button" disabled={isBusy || !offers}>
            {isBusy ? "One moment…" : isNew ? "Create account" : "Sign in"}
          </button>
        </Form>
      )}
      {offers?.email === false && <Problem>{problem}</Problem>}
      {offers?.email !== false && (
        <div className="account-links">
          <button
            type="button"
            className="text-button"
            onClick={() => go({ name: isNew ? "signIn" : "signUp" })}
          >
            {isNew ? "I have an account" : "Create an account"}
          </button>
          {!isNew && (
            <button type="button" className="text-button" onClick={() => go({ name: "forgot" })}>
              Forgot password
            </button>
          )}
        </div>
      )}
    </>
  );
}

function Code() {
  const [isBackup, setIsBackup] = useState(false);
  const { run, isBusy, problem } = useAsk();
  const submit = async ({ code = "", trust }: Record<string, string>) => {
    const path = isBackup ? "verify-backup-code" : "verify-totp";
    const trustDevice = trust === "on";
    await ask(`auth/two-factor/${path}`, { code: code.replaceAll(" ", ""), trustDevice });
    await finish();
  };
  return (
    <>
      <p>
        {isBackup
          ? "Enter one of the codes you kept when you turned this on. Each works once."
          : "Enter the 6-digit code from your authenticator app."}
      </p>
      <Form onSubmit={(values) => void run(() => submit(values))}>
        <Field
          key={String(isBackup)}
          label={isBackup ? "Backup code" : "Code"}
          name="code"
          autoComplete="one-time-code"
          inputMode={isBackup ? "text" : "numeric"}
          autoFocus
        />
        <label className="account-check">
          <input type="checkbox" name="trust" />
          Do not ask again on this device for 30 days
        </label>
        <Problem>{problem}</Problem>
        <button type="submit" className="main-button" disabled={isBusy}>
          Sign in
        </button>
      </Form>
      <div className="account-links">
        <button type="button" className="text-button" onClick={() => setIsBackup(!isBackup)}>
          {isBackup ? "Use my authenticator app" : "Use a backup code"}
        </button>
      </div>
    </>
  );
}

function Forgot({ go }: { go: (step: Step) => void }) {
  const { run, isBusy, problem } = useAsk();
  const submit = async ({ email = "" }: Record<string, string>) => {
    await ask("auth/request-password-reset", { email });
    go({ name: "sent", about: "reset", email });
  };
  return (
    <>
      <p>We send you a link to choose a new one.</p>
      <Form onSubmit={(values) => void run(() => submit(values))}>
        <Email autoFocus />
        <Problem>{problem}</Problem>
        <button type="submit" className="main-button" disabled={isBusy}>
          Send the link
        </button>
      </Form>
      <div className="account-links">
        <button type="button" className="text-button" onClick={() => go({ name: "signIn" })}>
          Back to sign in
        </button>
      </div>
    </>
  );
}

function Sent({
  about,
  email,
  go,
}: Extract<Step, { name: "sent" }> & { go: (step: Step) => void }) {
  const { run, isBusy, problem } = useAsk();
  const again = async () => {
    await (about === "reset"
      ? ask("auth/request-password-reset", { email })
      : ask("auth/send-verification-email", { email, callbackURL: AFTER_LINK }));
    say("Sent again");
  };
  return (
    <>
      <p>
        We sent a link to <b>{email}</b>.{" "}
        {about === "reset"
          ? "It opens a page where you choose a new password. If nothing comes, this address may have no account."
          : "Open it to finish. It signs you in on the device where you open it, so on another device, sign in here afterwards."}
      </p>
      <p>Nothing there? Look in the spam folder.</p>
      <Problem>{problem}</Problem>
      <div className="account-links">
        <button type="button" className="text-button" onClick={() => go({ name: "signIn" })}>
          Back to sign in
        </button>
        <button
          type="button"
          className="text-button"
          disabled={isBusy}
          onClick={() => void run(again)}
        >
          Send it again
        </button>
      </div>
    </>
  );
}

function Reset({ token, go }: { token: string; go: (step: Step) => void }) {
  const { run, isBusy, problem } = useAsk();
  const submit = async ({ password }: Record<string, string>) => {
    await ask("auth/reset-password", { newPassword: password, token });
    say("Your password is changed. Sign in with the new one.");
    go({ name: "signIn" });
  };
  return (
    <>
      <p>This signs you out on every device.</p>
      <Form onSubmit={(values) => void run(() => submit(values))}>
        <Field
          label="New password"
          name="password"
          type="password"
          hint="At least 10 characters"
          minLength={10}
          maxLength={128}
          autoComplete="new-password"
          autoFocus
        />
        <Problem>{problem}</Problem>
        <button type="submit" className="main-button" disabled={isBusy}>
          Save password
        </button>
      </Form>
    </>
  );
}

const firstStep = ({ view, token, problem }: AccountView): Step =>
  view === "reset" && token
    ? { name: "reset", token }
    : { name: view === "signUp" ? "signUp" : "signIn", problem };

/** Signing in, and once signed in, the account. */
export function Account({ first }: { first: AccountView }) {
  const [step, setStep] = useState(() => firstStep(first));
  const isIn = useAccount(({ account, status }) => !!account && status.link !== "signedOut");
  const title = first.view === "account" && isIn ? "Account" : TITLES[step.name];
  return (
    <Dialog label={title} className="account" onClose={close}>
      <header>
        <h2>{title}</h2>
        <button type="button" className="icon-button" aria-label="Close" onClick={close}>
          <X aria-hidden="true" size={18} />
        </button>
      </header>
      {first.view === "account" && isIn ? (
        <Settings />
      ) : step.name === "code" ? (
        <Code />
      ) : step.name === "forgot" ? (
        <Forgot go={setStep} />
      ) : step.name === "sent" ? (
        <Sent {...step} go={setStep} />
      ) : step.name === "reset" ? (
        <Reset token={step.token} go={setStep} />
      ) : (
        <SignIn step={step} go={setStep} />
      )}
    </Dialog>
  );
}
