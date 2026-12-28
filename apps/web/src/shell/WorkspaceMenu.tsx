import { CircleUserRound, Download, Monitor, Moon, Sparkles, Sun, Upload } from "lucide-react";
import { useState } from "react";
import { describe, useAccount } from "../store/account";
import { pickFile } from "../store/files";
import { repo, titleOf, useTopic, workspace } from "../store/app";
import { setTheme, setUi, useUi, type Theme } from "../store/ui";
import { MenuList, Popup, type Anchor } from "./Popup";
import { say } from "./toast";

const THEMES: { theme: Theme; label: string; icon: typeof Sun }[] = [
  { theme: "system", label: "Use system setting", icon: Monitor },
  { theme: "light", label: "Light", icon: Sun },
  { theme: "dark", label: "Dark", icon: Moon },
];

const pages = (count: number) => `${count} ${count === 1 ? "page" : "pages"}`;

/** One file with every page, its text, comments and images. */
async function exportAll() {
  const { exportNotes } = await import("../store/transfer");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(await exportNotes(workspace, repo));
  link.download = `motion-${new Date().toISOString().slice(0, 10)}.jsonl`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

const LONG = 8000;
let isImporting = false;
async function importFrom(file: File) {
  if (isImporting) return;
  isImporting = true;
  say("Importing…", undefined, 600_000);
  const { importNotes, ImportProblem } = await import("../store/transfer");
  try {
    const { added, alreadyHere, hasMissingImages } = await importNotes(file, workspace, repo);
    const parts = [
      added ? `Added ${pages(added)}.` : "Nothing new in this file.",
      added && alreadyHere
        ? `${pages(alreadyHere)} ${alreadyHere === 1 ? "was" : "were"} already here.`
        : "",
      hasMissingImages ? "Some images are not in this file." : "",
    ];
    say(parts.filter(Boolean).join(" "), undefined, LONG);
  } catch (error) {
    console.error("The import did not work", error);
    say(
      error instanceof ImportProblem ? error.message : "The import did not work",
      undefined,
      LONG,
    );
  } finally {
    isImporting = false;
  }
}

export function WorkspaceMenu({ anchor, onClose }: { anchor: Anchor; onClose: () => void }) {
  const name = useUi((ui) => ui.workspaceName);
  const theme = useUi((ui) => ui.theme);
  const [draft, setDraft] = useState(name);
  const count = useTopic("tree", () => workspace.all().filter((page) => !page.trashedAt).length);
  const where = useAccount(describe);
  const isIn = useAccount(({ account, status }) => !!account && status.link !== "signedOut");
  const done = () => {
    setUi({ workspaceName: draft.trim() || titleOf("My Motion") });
    onClose();
  };
  return (
    <Popup anchor={anchor} side="above" label="Workspace" className="workspace-menu" onClose={done}>
      <div className="workspace-card">
        <span className="avatar is-large">{(draft || "M").charAt(0).toUpperCase()}</span>
        <div>
          <input
            className="plain-field"
            aria-label="Workspace name"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => event.key === "Enter" && done()}
          />
          <small>
            {pages(count)} · {where}
          </small>
        </div>
      </div>
      <MenuList
        onClose={onClose}
        entries={[
          "line",
          { title: "Theme" },
          ...THEMES.map(({ theme: each, label, icon: Icon }) => ({
            label,
            icon: <Icon aria-hidden="true" size={18} />,
            isOn: theme === each,
            run: () => setTheme(each),
          })),
          "line",
          {
            label: isIn ? "Account" : "Sign in to sync",
            icon: <CircleUserRound aria-hidden="true" size={18} />,
            run: () =>
              setUi({ account: { view: isIn ? "account" : "signIn" }, isDrawerOpen: false }),
          },
          {
            label: "AI settings",
            icon: <Sparkles aria-hidden="true" size={18} />,
            run: () => setUi({ isAiSetUpOpen: true, isDrawerOpen: false }),
          },
          {
            label: "Export everything",
            icon: <Download aria-hidden="true" size={18} />,
            run: () => void exportAll().catch(() => say("The export did not work")),
          },
          {
            label: "Import an export",
            icon: <Upload aria-hidden="true" size={18} />,
            run: () =>
              pickFile((file) => void importFrom(file).catch(() => say("The import did not work"))),
          },
        ]}
      />
    </Popup>
  );
}
