import {
  ArrowUpRight,
  Copy,
  CornerUpRight,
  Download,
  Link,
  PencilLine,
  Star,
  StarOff,
  Trash2,
} from "lucide-react";
import { titleOf, workspace } from "../store/app";
import { addressOf } from "../store/address";
import type { PageId } from "../store/types";
import { currentPage, openInNewTab, openPage, isPhone } from "../store/ui";
import { exportPage } from "./exportPage";
import type { MenuEntry } from "./Popup";
import { say } from "./toast";

const icon = (Icon: typeof Copy) => <Icon aria-hidden="true" size={18} />;

export function newPage(parentId: PageId | null = null): PageId {
  const id = workspace.create({ parentId });
  openPage(id);
  return id;
}

export async function copyLink(id: PageId): Promise<void> {
  const address = addressOf(id, workspace.get(id)?.title ?? "");
  try {
    await navigator.clipboard.writeText(window.location.origin + address);
    say("Copied link to clipboard");
  } catch {
    say("The browser did not allow copying");
  }
}

export function trashPage(id: PageId): void {
  const parentId = workspace.get(id)?.parentId ?? null;
  const isShown = currentPage() !== "" && workspace.isInside(currentPage(), id);
  workspace.trash(id);
  if (isShown) openPage(parentId ?? "");
  say("Moved to Trash", {
    label: "Undo",
    run: () => {
      workspace.restore(id);
      if (isShown) openPage(id);
    },
  });
}

/** What can be done with a page, wherever it is listed. */
export function pageEntries(
  id: PageId,
  ask: { rename?: () => void; moveTo: () => void },
): MenuEntry[] {
  const isFavourite = workspace.get(id)?.favourite != null;
  return [
    {
      label: isFavourite ? "Remove from Favorites" : "Add to Favorites",
      icon: icon(isFavourite ? StarOff : Star),
      run: () => workspace.setFavourite(id, !isFavourite),
    },
    "line",
    { label: "Copy link", icon: icon(Link), run: () => void copyLink(id) },
    {
      label: "Duplicate",
      icon: icon(Copy),
      run: () => void workspace.duplicate(id).then(openPage),
    },
    ...(ask.rename ? [{ label: "Rename", icon: icon(PencilLine), run: ask.rename }] : []),
    { label: "Move to", icon: icon(CornerUpRight), run: ask.moveTo },
    { label: "Move to Trash", icon: icon(Trash2), isDanger: true, run: () => trashPage(id) },
    "line",
    ...(isPhone()
      ? []
      : [{ label: "Open in new tab", icon: icon(ArrowUpRight), run: () => openInNewTab(id) }]),
    {
      label: "Export as Markdown",
      icon: icon(Download),
      run: () => void exportPage(id).catch(() => say(`${titleOf("")} could not be exported`)),
    },
  ];
}
