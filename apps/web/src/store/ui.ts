import { useSyncExternalStore } from "react";
import { addressOf, pageIn } from "./address";
import * as tabs from "./tabs";
import type { PageId } from "./types";

export type Theme = "system" | "light" | "dark";
export type Section = "recents" | "favourites" | "pages";
export type Panel = "comments" | "updates" | "trash" | "search" | "shortcuts" | "sections" | "ai";

/** What the account window shows first. */
export type AccountView = {
  view: "signIn" | "signUp" | "reset" | "account";
  token?: string;
  problem?: string;
};

export type Ui = {
  tabs: tabs.Tabs;
  isSidebarOpen: boolean;
  /** The sidebar on a phone, which slides over the page. */
  isDrawerOpen: boolean;
  sidebarWidth: number;
  theme: Theme;
  /** What `theme` comes down to now. */
  isDark: boolean;
  workspaceName: string;
  hidden: Section[];
  folded: Section[];
  expanded: PageId[];
  panel: Panel | null;
  /** The block a new comment is about, while it is being written. */
  newComment: { pageId: PageId; blockId: string; about: string } | null;
  isAiSetUpOpen: boolean;
  account: AccountView | null;
};

const KEY = "motion.ui.v1";
const TABS_KEY = "motion.tabs.v1";

const DEFAULTS: Ui = {
  tabs: tabs.first(tabs.HOME),
  isSidebarOpen: true,
  isDrawerOpen: false,
  sidebarWidth: 270,
  theme: "system",
  isDark: false,
  workspaceName: "My Motion",
  hidden: [],
  folded: [],
  expanded: [],
  panel: null,
  newComment: null,
  isAiSetUpOpen: false,
  account: null,
};

function read<T>(storage: () => Storage, key: string): T | null {
  try {
    return JSON.parse(storage().getItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
}

function write(storage: () => Storage, key: string, value: unknown) {
  try {
    storage().setItem(key, JSON.stringify(value));
  } catch {
    // Blocked or full. The choice then lasts until the app closes.
  }
}

/** Not remembered for next time. */
const PASSING: (keyof Ui)[] = [
  "tabs",
  "isDrawerOpen",
  "panel",
  "isDark",
  "newComment",
  "isAiSetUpOpen",
  "account",
];

const local = () => window.localStorage;
const session = () => window.sessionStorage;

let state: Ui = {
  ...DEFAULTS,
  ...read<Partial<Ui>>(local, KEY),
  // Each browser window has its own tabs. A new window starts with the last ones used.
  tabs: read<tabs.Tabs>(session, TABS_KEY) ?? read<tabs.Tabs>(local, TABS_KEY) ?? DEFAULTS.tabs,
};
if (!state.tabs.list?.length) state = { ...state, tabs: DEFAULTS.tabs };

const listeners = new Set<() => void>();

export const getUi = () => state;

export function setUi(patch: Partial<Ui>): void {
  const before = state;
  state = { ...state, ...patch };
  if (state.tabs !== before.tabs) {
    write(session, TABS_KEY, state.tabs);
    write(local, TABS_KEY, state.tabs);
  }
  const lasting = Object.fromEntries(
    Object.entries(state).filter(([key]) => !PASSING.includes(key as keyof Ui)),
  );
  if (Object.keys(patch).some((key) => key in lasting)) write(local, KEY, lasting);
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** `select` must return the same thing again when nothing changed. */
export const useUi = <T>(select: (ui: Ui) => T): T =>
  useSyncExternalStore(subscribe, () => select(state));

// --- Moving between pages ---

export const currentPage = () => tabs.current(state.tabs);

let titleOf: (id: PageId) => string | undefined = () => undefined;

function showAddress(isNew: boolean) {
  const page = currentPage();
  const address = page === tabs.HOME ? "/" : addressOf(page, titleOf(page) ?? "");
  const isSame = window.location.pathname === address;
  if (isSame && isNew) return;
  const url = address + window.location.search;
  if (isNew) history.pushState({ page }, "", url);
  else history.replaceState({ ...(history.state as object | null), page }, "", url);
}

function setTabs(next: tabs.Tabs, isNew = true) {
  if (next === state.tabs) {
    if (state.isDrawerOpen) setUi({ isDrawerOpen: false });
    return;
  }
  setUi({ tabs: next, isDrawerOpen: false });
  showAddress(isNew);
}

export const openPage = (id: PageId) => setTabs(tabs.open(state.tabs, id));
/** Without a step for the Back button. */
export const startOn = (id: PageId) => setTabs(tabs.open(state.tabs, id), false);
export const openInNewTab = (id: PageId, inBackground = false) =>
  setTabs(tabs.add(state.tabs, id, inBackground));
export const closeTab = (id: string) => setTabs(tabs.close(state.tabs, id), false);
export const activateTab = (id: string) => setTabs(tabs.activate(state.tabs, id), false);
export const moveTab = (id: string, target: string) =>
  setUi({ tabs: tabs.move(state.tabs, id, target) });
export const goInTab = (by: 1 | -1) => setTabs(tabs.go(state.tabs, by), false);
export const dropMissing = (exists: (id: PageId) => boolean) =>
  setTabs(tabs.keepOnly(state.tabs, exists), false);
/** Updates the words in the address after a rename. */
export const refreshAddress = () => showAddress(false);

/** Opens what the address says, and follows the browser's own Back and Forward. */
export function startNavigation(title: (id: PageId) => string | undefined): void {
  titleOf = title;
  const wanted = pageIn(window.location.pathname);
  if (wanted && titleOf(wanted) !== undefined) {
    setUi({ tabs: tabs.open(state.tabs, wanted) });
  }
  dropMissing((id) => titleOf(id) !== undefined);
  showAddress(false);
  window.addEventListener("popstate", () => {
    const page = pageIn(window.location.pathname) ?? tabs.HOME;
    if (page === currentPage()) return;
    if (page !== tabs.HOME && titleOf(page) === undefined) return showAddress(false);
    const now = state.tabs;
    const isAt = (next: tabs.Tabs) => next !== now && tabs.current(next) === page;
    const [back, forward] = [tabs.go(now, -1), tabs.go(now, 1)];
    setUi({ tabs: isAt(back) ? back : isAt(forward) ? forward : tabs.open(now, page) });
  });
}

// --- Theme ---

/** No room for tabs or a sidebar that stays open. */
export const isPhone = () => matchMedia("(max-width: 767px)").matches;

const prefersDark = window.matchMedia?.("(prefers-color-scheme: dark)");

export function applyTheme(): void {
  const { theme } = state;
  const isDark = theme === "dark" || (theme === "system" && prefersDark?.matches === true);
  document.documentElement.dataset.theme = isDark ? "dark" : "light";
  if (state.isDark !== isDark) setUi({ isDark });
}

prefersDark?.addEventListener("change", applyTheme);

export function setTheme(theme: Theme): void {
  setUi({ theme });
  applyTheme();
}
