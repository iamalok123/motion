import { useEffect, useState } from "react";
import { encode } from "uqr";
import { say } from "../shell/toast";
import { describe, useAccount } from "../store/account";
import { repo } from "../store/app";
import { ask, deleteAccount, removeNotes, session, signOut } from "../store/signIn";
import { setUi } from "../store/ui";
import { Field, Form, Problem, useAsk } from "./Account";

/** What is asked of the person before something happens. */
type Part = "code" | "noCode" | "signOut" | "delete";

function Square({ text }: { text: string }) {
  const { data, size } = encode(text, { border: 2 });
  const path = data
    .flatMap((row, y) => row.map((isDark, x) => (isDark ? `M${x} ${y}h1v1h-1z` : "")))
    .join("");
  return (
    <svg className="account-square" role="img" aria-label="QR code" viewBox={`0 0 ${size} ${size}`}>
      <path d={path} />
    </svg>
  );
}

function PasswordForm({
  action,
  isDanger,
  onDone,
}: {
  action: string;
  isDanger?: boolean;
  onDone: (password: string) => Promise<unknown>;
}) {
  const { run, isBusy, problem } = useAsk();
  return (
    <Form onSubmit={({ password = "" }) => void run(() => onDone(password))}>
      <Field
        label="Your password"
        name="password"
        type="password"
        autoComplete="current-password"
        autoFocus
      />
      <Problem>{problem}</Problem>
      <button
        type="submit"
        className={isDanger ? "danger-button" : "main-button"}
        disabled={isBusy}
      >
        {action}
      </button>
    </Form>
  );
}

function TurnOnCodes({ onDone }: { onDone: () => void }) {
  const [made, setMade] = useState<{ totpURI: string; backupCodes: string[] }>();
  const [isOn, setIsOn] = useState(false);
  const { run, isBusy, problem } = useAsk();
  if (!made) {
    return (
      <PasswordForm
        action="Continue"
        onDone={async (password) => setMade(await ask("auth/two-factor/enable", { password }))}
      />
    );
  }
  if (!isOn) {
    const secret = new URL(made.totpURI).searchParams.get("secret") ?? "";
    const submit = async ({ code = "" }: Record<string, string>) => {
      await ask("auth/two-factor/verify-totp", { code: code.replaceAll(" ", "") });
      setIsOn(true);
    };
    return (
      <>
        <p>Scan this with an authenticator app, or type the key into it.</p>
        <Square text={made.totpURI} />
        <code className="account-key">{secret}</code>
        <Form onSubmit={(values) => void run(() => submit(values))}>
          <Field
            label="Code from the app"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
          />
          <Problem>{problem}</Problem>
          <button type="submit" className="main-button" disabled={isBusy}>
            Turn on
          </button>
        </Form>
      </>
    );
  }
  const copy = () =>
    navigator.clipboard.writeText(made.backupCodes.join("\n")).then(
      () => say("Copied"),
      () => say("The browser did not allow copying"),
    );
  return (
    <>
      <p>
        Two-step sign-in is on. Keep these codes somewhere safe. If you lose your phone, each one
        lets you in once. They are not shown again.
      </p>
      <ul className="account-codes">
        {made.backupCodes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className="account-links">
        <button type="button" className="text-button" onClick={() => void copy()}>
          Copy codes
        </button>
        <button type="button" className="main-button" onClick={onDone}>
          I kept them
        </button>
      </div>
    </>
  );
}

function SignOut({ onBack }: { onBack: () => void }) {
  const isWaiting = useAccount(({ status }) => status.isWaiting || status.link !== "live");
  const [images, setImages] = useState(0);
  const { run, isBusy, problem } = useAsk();
  useEffect(() => void repo.countFiles().then(setImages), []);
  const leave = (isRemoving: boolean) =>
    run(async () => {
      await signOut(isRemoving);
      setUi({ account: null });
    });
  return (
    <>
      <p>Keep the notes on this device if it is yours. Remove them if others use it too.</p>
      {isWaiting && (
        <Problem>
          Some changes may not have reached your account yet. Removing the notes now would lose
          them.
        </Problem>
      )}
      {images > 0 && (
        <Problem>
          {`${images === 1 ? "1 image is" : `${images} images are`} stored on this device only. Removing the notes deletes ${images === 1 ? "it" : "them"}.`}
        </Problem>
      )}
      <Problem>{problem}</Problem>
      <div className="account-choices">
        <button
          type="button"
          className="main-button"
          disabled={isBusy}
          onClick={() => void leave(false)}
        >
          Sign out and keep notes here
        </button>
        <button
          type="button"
          className="danger-button"
          disabled={isBusy}
          onClick={() => void leave(true)}
        >
          Sign out and remove notes from this device
        </button>
        <button type="button" className="text-button" onClick={onBack}>
          Cancel
        </button>
      </div>
    </>
  );
}

function Row({
  title,
  text,
  action,
  isOff,
  onClick,
}: {
  title: string;
  text: string;
  action: string;
  isOff?: boolean;
  onClick: () => void;
}) {
  return (
    <div className="account-row">
      <div>
        <b>{title}</b>
        <small>{text}</small>
      </div>
      <button type="button" className="text-button" disabled={isOff} onClick={onClick}>
        {action}
      </button>
    </div>
  );
}

/** The account of someone who is signed in. */
export function Settings() {
  const account = useAccount(({ account }) => account);
  const status = useAccount(describe);
  const [part, setPart] = useState<Part | null>(null);
  const [user, setUser] = useState<{ hasPassword: boolean; hasCodes: boolean }>();
  const { run, isBusy, problem } = useAsk();

  const load = async () => {
    const [now, ways] = await Promise.all([
      session(),
      ask<{ providerId: string }[]>("auth/list-accounts"),
    ]);
    setUser({
      hasPassword: ways.some(({ providerId }) => providerId === "credential"),
      hasCodes: now?.user.twoFactorEnabled === true,
    });
  };
  useEffect(() => {
    void run(load);
    // Only once, when the window opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const back = () => {
    setPart(null);
    void run(load);
  };
  if (part === "signOut") return <SignOut onBack={back} />;
  if (part === "code") return <TurnOnCodes onDone={back} />;
  if (part === "noCode") {
    return (
      <PasswordForm
        action="Turn off two-step sign-in"
        isDanger
        onDone={async (password) => {
          await ask("auth/two-factor/disable", { password });
          back();
        }}
      />
    );
  }
  if (part === "delete") {
    const remove = async (password: string) => {
      await deleteAccount(password);
      setUi({ account: null });
      say("Your account is deleted. Your notes are still on this device.");
    };
    return (
      <>
        <p>
          This deletes your account and all notes in it from the server, and cannot be undone. The
          copy on this device stays.
        </p>
        {user?.hasPassword ? (
          <PasswordForm action="Delete my account" isDanger onDone={remove} />
        ) : (
          <>
            <Problem>{problem}</Problem>
            <button
              type="button"
              className="danger-button"
              disabled={isBusy}
              onClick={() => void run(() => remove(""))}
            >
              Delete my account
            </button>
          </>
        )}
      </>
    );
  }

  return (
    <>
      <p>
        <b>{account?.email}</b>
        <br />
        {status}
      </p>
      <Problem>{problem}</Problem>
      <Row
        title="Two-step sign-in"
        text={
          user && !user.hasPassword
            ? "Your Google account takes care of this"
            : "Asks for a code from your phone as well"
        }
        action={user?.hasCodes ? "Turn off" : "Turn on"}
        isOff={!user?.hasPassword}
        onClick={() => setPart(user?.hasCodes ? "noCode" : "code")}
      />
      <Row
        title="Password"
        text="We send you a link to choose a new one"
        action="Change"
        isOff={isBusy || !user?.hasPassword}
        onClick={() =>
          void run(async () => {
            await ask("auth/request-password-reset", { email: account?.email });
            say(`A link is on its way to ${account?.email}`);
          })
        }
      />
      <Row
        title="Other devices"
        text="Use this when a device is lost"
        action="Sign them out"
        isOff={isBusy}
        onClick={() =>
          void run(async () => {
            await ask("auth/revoke-other-sessions", {});
            say("All other devices are signed out");
          })
        }
      />
      <Row
        title="Delete account"
        text="Removes your account and its notes for good"
        action="Delete"
        onClick={() => setPart("delete")}
      />
      <div className="account-choices">
        <button type="button" className="account-out" onClick={() => setPart("signOut")}>
          Sign out
        </button>
      </div>
    </>
  );
}

/** For a device that holds the notes of an account that nobody here can sign in to anymore. */
export function RemoveNotes() {
  const { run, isBusy } = useAsk();
  return (
    <button
      type="button"
      className="danger-button"
      disabled={isBusy}
      onClick={() => void run(removeNotes)}
    >
      Remove notes from this device
    </button>
  );
}
