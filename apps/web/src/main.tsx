import "./insecure";
import "@motion/editor/tokens.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { say } from "./shell/toast";
import { startApp, workspace } from "./store/app";
import { takeArrival, type Arrival } from "./store/arrival";
import { applyTheme, setUi } from "./store/ui";
import "./app.css";
import "./shell/shell.css";
import "./page/page.css";
import "./database/database.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");

applyTheme();
const arrival = takeArrival();

/** Goes on where a link from an email, or Google, ends. */
async function arrive({ isSignedIn, resetToken, problem }: Arrival) {
  if (resetToken) setUi({ account: { view: "reset", token: resetToken } });
  if (problem) setUi({ account: { view: "signIn", problem } });
  if (!isSignedIn) return;
  try {
    await (await import("./store/signIn")).connectDevice();
    say("You are signed in. Your notes are syncing.");
  } catch (error) {
    const { message } = error as Error;
    setUi({ account: { view: "signIn", problem: message } });
  }
}
// Fetched while the pages are being read, so the text can appear with the rest.
void import("./page/PageView");

startApp().then(
  ({ hasDamagedDraft }) => {
    if (hasDamagedDraft) say("Your earlier draft could not be read. It has not been deleted.");
    workspace.onProblem = (error) => {
      console.error("A change was not stored", error);
      say("This device’s storage is full or blocked. The last change was not saved.");
    };
    createRoot(root).render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
    void arrive(arrival);
  },
  (error: unknown) => {
    console.error("Motion could not start", error);
    root.innerHTML =
      '<p role="alert" class="status">This browser is blocking storage, so Motion has nowhere to keep your pages. Allow storage for this site, then reload.</p>';
  },
);
