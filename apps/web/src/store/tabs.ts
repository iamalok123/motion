import type { PageId } from "./types";

/** Stands for the start screen, which is not a page. */
export const HOME = "";

export type Tab = { id: string; stack: PageId[]; at: number };
export type Tabs = { list: Tab[]; active: string };

const newTab = (page: PageId): Tab => ({ id: crypto.randomUUID(), stack: [page], at: 0 });

export function first(page: PageId): Tabs {
  const tab = newTab(page);
  return { list: [tab], active: tab.id };
}

const activeTab = (tabs: Tabs) => tabs.list.find((tab) => tab.id === tabs.active) ?? tabs.list[0];

export const pageOf = (tab: Tab): PageId => tab.stack[tab.at] ?? HOME;

export function current(tabs: Tabs): PageId {
  const tab = activeTab(tabs);
  return tab ? pageOf(tab) : HOME;
}

function change(tabs: Tabs, next: Tab): Tabs {
  return { ...tabs, list: tabs.list.map((tab) => (tab.id === next.id ? next : tab)) };
}

export function open(tabs: Tabs, page: PageId): Tabs {
  const tab = activeTab(tabs);
  if (!tab || pageOf(tab) === page) return tabs;
  const stack = [...tab.stack.slice(0, tab.at + 1), page].slice(-50);
  return change(tabs, { ...tab, stack, at: stack.length - 1 });
}

export function canGo(tabs: Tabs, by: 1 | -1): boolean {
  const tab = activeTab(tabs);
  return tab !== undefined && tab.stack[tab.at + by] !== undefined;
}

export function go(tabs: Tabs, by: 1 | -1): Tabs {
  const tab = activeTab(tabs);
  return tab && canGo(tabs, by) ? change(tabs, { ...tab, at: tab.at + by }) : tabs;
}

export function add(tabs: Tabs, page: PageId, inBackground = false): Tabs {
  const tab = newTab(page);
  const at = tabs.list.findIndex((each) => each.id === tabs.active) + 1;
  return {
    list: [...tabs.list.slice(0, at), tab, ...tabs.list.slice(at)],
    active: inBackground ? tabs.active : tab.id,
  };
}

export const activate = (tabs: Tabs, id: string): Tabs => ({ ...tabs, active: id });

export function close(tabs: Tabs, id: string): Tabs {
  const at = tabs.list.findIndex((tab) => tab.id === id);
  const list = tabs.list.filter((tab) => tab.id !== id);
  if (list.length === 0) return first(HOME);
  const neighbour = list[Math.min(at, list.length - 1)]?.id ?? "";
  return { list, active: tabs.active === id ? neighbour : tabs.active };
}

/** Puts one tab in another's place. */
export function move(tabs: Tabs, id: string, target: string): Tabs {
  const from = tabs.list.findIndex((tab) => tab.id === id);
  const to = tabs.list.findIndex((tab) => tab.id === target);
  const tab = tabs.list[from];
  if (!tab || to === -1 || from === to) return tabs;
  const list = tabs.list.filter((each) => each !== tab);
  list.splice(to, 0, tab);
  return { ...tabs, list };
}

/** Takes out pages that are gone, such as deleted ones. */
export function keepOnly(tabs: Tabs, exists: (page: PageId) => boolean): Tabs {
  const list = tabs.list.map((tab) => {
    if (tab.stack.every((page) => page === HOME || exists(page))) return tab;
    const kept = tab.stack
      .map((page, i) => ({ page, isBefore: i <= tab.at }))
      .filter(({ page }) => page === HOME || exists(page))
      .filter(({ page }, i, all) => page !== all[i - 1]?.page);
    if (kept.length === 0) return { ...tab, stack: [HOME], at: 0 };
    const at = Math.max(0, kept.filter(({ isBefore }) => isBefore).length - 1);
    return { ...tab, stack: kept.map(({ page }) => page), at };
  });
  return list.every((tab, i) => tab === tabs.list[i]) ? tabs : { ...tabs, list };
}
