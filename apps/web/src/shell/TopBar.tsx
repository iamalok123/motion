import {
  ArrowDownToLine,
  ClipboardCopy,
  CloudOff,
  Ellipsis,
  Link,
  Lock,
  Menu as MenuIcon,
  MessageSquareText,
  PanelLeft,
  Share2,
  Sparkles,
  Star,
  WandSparkles,
} from "lucide-react";
import { useEffect, useState } from "react";
import { AiError } from "../ai/client";
import { isReady } from "../ai/settings";
import { describe, needsLook, useAccount } from "../store/account";
import { titleOf, usePage, useTopic, workspace } from "../store/app";
import { HOME } from "../store/tabs";
import type { PageFont, PageId } from "../store/types";
import { currentPage, setUi, useUi, isPhone } from "../store/ui";
import { exportPage, toMarkdown } from "./exportPage";
import { PageIcon } from "./PageIcon";
import { copyLink, pageEntries } from "./pageMenu";
import { MoveTo } from "./PagePicker";
import { followLink } from "./PageRow";
import { MenuList, Popup, type Anchor } from "./Popup";
import { ago } from "./time";
import { say } from "./toast";

function Step({ id, isLast }: { id: PageId; isLast: boolean }) {
  const title = usePage(id, (page) => page.title);
  const icon = usePage(id, (page) => page.icon);
  return (
    <a
      className="path-step"
      href="/"
      aria-current={isLast ? "page" : undefined}
      onClick={(event) => followLink(event, id)}
    >
      {icon && <PageIcon id={id} size={18} />}
      <span>{titleOf(title)}</span>
    </a>
  );
}

function Path({ id }: { id: PageId }) {
  // The path changes when a page moves. Titles redraw by themselves.
  const key = useTopic("tree", () => workspace.path(id).join(" "));
  const steps = key.split(" ");
  const short = steps.length > 4 ? [...steps.slice(0, 1), "…", ...steps.slice(-2)] : steps;
  return (
    <div className="path" role="navigation" aria-label="Path">
      {short.map((step, i) => (
        <span key={step} className="path-part">
          {i > 0 && <span className="path-line">/</span>}
          {step === "…" ? (
            <span className="path-line">…</span>
          ) : (
            <Step id={step} isLast={i === short.length - 1} />
          )}
        </span>
      ))}
    </div>
  );
}

function Edited({ id }: { id: PageId }) {
  const at = usePage(id, (page) => page.updatedAt);
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((count) => count + 1), 60_000);
    return () => clearInterval(timer);
  }, []);
  return at === undefined ? null : (
    <time className="edited" title={new Date(at).toLocaleString()}>
      Edited {ago(at)}
    </time>
  );
}

function Share({ id, anchor, onClose }: { id: PageId; anchor: Anchor; onClose: () => void }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(await toMarkdown(id));
      say("Copied the page as Markdown");
    } catch {
      say("The browser did not allow copying");
    }
  };
  const send = async () => {
    const title = titleOf(workspace.get(id)?.title);
    try {
      await navigator.share({ title, text: await toMarkdown(id) });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError"))
        say("Sharing did not work");
    }
  };
  return (
    <Popup anchor={anchor} label="Share" className="share" onClose={onClose}>
      <p className="popup-note">
        Only you can see this page. Send a copy of it, or keep one as a file.
      </p>
      <MenuList
        onClose={onClose}
        entries={[
          ...("share" in navigator
            ? [
                {
                  label: "Send a copy…",
                  icon: <Share2 aria-hidden="true" size={18} />,
                  run: () => void send(),
                },
              ]
            : []),
          {
            label: "Copy as Markdown",
            icon: <ClipboardCopy aria-hidden="true" size={18} />,
            run: () => void copy(),
          },
          {
            label: "Export as Markdown",
            icon: <ArrowDownToLine aria-hidden="true" size={18} />,
            run: () => void exportPage(id).catch(() => say("The export did not work")),
          },
        ]}
      />
    </Popup>
  );
}

const FONTS: { font: PageFont; label: string }[] = [
  { font: "default", label: "Default" },
  { font: "serif", label: "Serif" },
  { font: "mono", label: "Mono" },
];

async function nameByAi(id: PageId) {
  if (!isReady()) return setUi({ isAiSetUpOpen: true });
  say("Finding a title…");
  try {
    const { suggestTitle } = await import("../ai/ideas");
    const undo = await suggestTitle(id, new AbortController().signal);
    say(`Renamed to “${titleOf(workspace.get(id)?.title)}”`, { label: "Undo", run: undo });
  } catch (error) {
    say(error instanceof AiError ? error.message : "This did not work. Try again.");
  }
}

function PageMenu({
  id,
  anchor,
  onClose,
  onMove,
}: {
  id: PageId;
  anchor: Anchor;
  onClose: () => void;
  onMove: () => void;
}) {
  const font = usePage(id, (page) => page.font) ?? "default";
  const isSmall = usePage(id, (page) => page.isSmall) ?? false;
  const isWide = usePage(id, (page) => page.isWide) ?? false;
  const isLocked = usePage(id, (page) => page.isLocked) ?? false;
  const isHidden = usePage(id, (page) => page.isHiddenFromAi) ?? false;
  const words =
    usePage(id, (page) => page.text)
      ?.split(/\s+/)
      .filter(Boolean).length ?? 0;
  // Looks are not edits, so the date of the last edit stays.
  const look = (patch: Parameters<typeof workspace.update>[1]) =>
    workspace.update(id, { ...patch, updatedAt: workspace.get(id)?.updatedAt });
  return (
    <Popup anchor={anchor} label="Page actions" className="page-menu" onClose={onClose}>
      <div className="fonts" role="radiogroup" aria-label="Font">
        {FONTS.map(({ font: each, label }) => (
          <button
            key={each}
            type="button"
            role="radio"
            aria-checked={font === each}
            data-font={each}
            onClick={() => look({ font: each })}
          >
            <span>Ag</span>
            {label}
          </button>
        ))}
      </div>
      <MenuList
        onClose={onClose}
        entries={[
          "line",
          {
            label: "Small text",
            isSwitch: true,
            isOn: isSmall,
            run: () => look({ isSmall: !isSmall }),
          },
          ...(isPhone()
            ? []
            : [
                {
                  label: "Full width",
                  isSwitch: true,
                  isOn: isWide,
                  run: () => look({ isWide: !isWide }),
                },
              ]),
          {
            label: "Lock page",
            isSwitch: true,
            isOn: isLocked,
            run: () => look({ isLocked: !isLocked }),
          },
          {
            label: "Hide from AI",
            isSwitch: true,
            isOn: isHidden,
            run: () => look({ isHiddenFromAi: !isHidden }),
          },
          "line",
          {
            label: "Ask AI about this page",
            icon: <Sparkles aria-hidden="true" size={18} />,
            run: () => setUi({ panel: "ai" }),
          },
          {
            label: "Suggest a title and icon",
            icon: <WandSparkles aria-hidden="true" size={18} />,
            run: () => void nameByAi(id),
          },
          "line",
          ...pageEntries(id, { moveTo: onMove }),
          "line",
          { title: `${words} ${words === 1 ? "word" : "words"}` },
        ]}
      />
    </Popup>
  );
}

/** Shows only when syncing stopped. */
function SyncNote() {
  const isShown = useAccount(needsLook);
  const text = useAccount(describe);
  const link = useAccount(({ status }) => status.link);
  if (!isShown) return null;
  const act = () => {
    if (link === "tooOld") window.location.reload();
    else setUi({ account: { view: link === "signedOut" ? "signIn" : "account" } });
  };
  return (
    <button type="button" className="icon-button" aria-label={text} title={text} onClick={act}>
      <CloudOff aria-hidden="true" size={19} />
    </button>
  );
}

export function TopBar() {
  const id = useUi(() => currentPage());
  const isSidebarOpen = useUi((ui) => ui.isSidebarOpen);
  const isFavourite = usePage(id, (page) => page.favourite !== null) ?? false;
  const isLocked = usePage(id, (page) => page.isLocked) ?? false;
  const [open, setOpen] = useState<{ what: "share" | "menu" | "move"; anchor: Element } | null>(
    null,
  );
  const threads = useTopic(`comments:${id}`, () => workspace.threads(id).length);
  const close = () => setOpen(null);

  return (
    <header className="top-bar">
      <button
        type="button"
        className="icon-button phone-only"
        aria-label="Open menu"
        onClick={() => setUi({ isDrawerOpen: true })}
      >
        <MenuIcon aria-hidden="true" size={22} />
      </button>
      {!isSidebarOpen && (
        <button
          type="button"
          className="icon-button narrow-only"
          aria-label="Open sidebar"
          onClick={() => setUi({ isSidebarOpen: true })}
        >
          <PanelLeft aria-hidden="true" size={20} />
        </button>
      )}
      {id === HOME ? <div className="path">Home</div> : <Path id={id} />}
      {isLocked && (
        <button
          type="button"
          className="locked"
          title="Unlock this page"
          onClick={() => workspace.update(id, { isLocked: false })}
        >
          <Lock aria-hidden="true" size={14} />
          Locked
        </button>
      )}
      <span className="space" />
      <SyncNote />
      {id !== HOME && (
        <>
          <Edited id={id} />
          <button
            type="button"
            className="text-button"
            onClick={(event) => setOpen({ what: "share", anchor: event.currentTarget })}
          >
            <Share2 aria-hidden="true" size={17} className="phone-icon" />
            <span>Share</span>
          </button>
          {threads > 0 && (
            <button
              type="button"
              className="icon-button"
              aria-label="Comments on this page"
              title="Comments"
              onClick={() => setUi({ panel: "comments" })}
            >
              <MessageSquareText aria-hidden="true" size={19} />
            </button>
          )}
          <button
            type="button"
            className="icon-button wide-only"
            aria-label="Copy link"
            title="Copy link"
            onClick={() => void copyLink(id)}
          >
            <Link aria-hidden="true" size={19} />
          </button>
          <button
            type="button"
            className="icon-button star"
            aria-label="Favorite"
            aria-pressed={isFavourite}
            title={isFavourite ? "Remove from Favorites" : "Add to Favorites"}
            onClick={() => workspace.setFavourite(id, !isFavourite)}
          >
            <Star aria-hidden="true" size={19} />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label="Actions"
            title="Style, export, and more…"
            onClick={(event) => setOpen({ what: "menu", anchor: event.currentTarget })}
          >
            <Ellipsis aria-hidden="true" size={20} />
          </button>
        </>
      )}
      {open?.what === "share" && <Share id={id} anchor={open.anchor} onClose={close} />}
      {open?.what === "menu" && (
        <PageMenu
          id={id}
          anchor={open.anchor}
          onClose={close}
          onMove={() => setTimeout(() => setOpen({ what: "move", anchor: open.anchor }))}
        />
      )}
      {open?.what === "move" && <MoveTo id={id} anchor={open.anchor} onClose={close} />}
    </header>
  );
}
