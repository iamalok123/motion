import {
  ArrowDownUp,
  ArrowUpRight,
  Copy,
  Kanban,
  List,
  ListFilter,
  Maximize2,
  PencilLine,
  Plus,
  Search,
  Settings2,
  Table2,
  Trash2,
} from "lucide-react";
import {
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent,
  type PointerEvent,
} from "react";
import { preloadPage } from "../page/preload";
import { pageEntries } from "../shell/pageMenu";
import { PageIcon } from "../shell/PageIcon";
import { MoveTo } from "../shell/PagePicker";
import { Menu, Popup, type Anchor, type MenuEntry } from "../shell/Popup";
import { titleOf, usePage, useTopic, workspace } from "../store/app";
import type { PageId, PageRecord, Property, View } from "../store/types";
import { openInNewTab, openPage } from "../store/ui";
import {
  addProperty,
  addRow,
  changeDatabase,
  changeView,
  databaseOf,
  newView,
  setValue,
} from "./change";
import { FilterMenu, SortMenu } from "./FilterMenu";
import { NewProperty, PropertyMenu } from "./PropertyMenu";
import { groupRows, matches, sortRows, TITLE } from "./rows";
import { Chip, TYPE_ICONS, ValueCell, ValueText } from "./Value";

const VIEW_ICONS = { table: Table2, board: Kanban, list: List };
const isTouch = () => matchMedia("(pointer: coarse)").matches;
/** More rows are drawn when asked for, so that opening stays fast. */
const STEP = 100;

const open = (id: PageId, event?: { ctrlKey: boolean; metaKey: boolean }) =>
  event?.ctrlKey || event?.metaKey ? openInNewTab(id) : openPage(id);

function RowMenu({ id, anchor, onClose }: { id: PageId; anchor: Anchor; onClose: () => void }) {
  const [isMoving, setIsMoving] = useState(false);
  if (isMoving) return <MoveTo id={id} anchor={anchor} onClose={onClose} />;
  return (
    <Menu
      anchor={anchor}
      label="Row actions"
      onClose={onClose}
      entries={pageEntries(id, { moveTo: () => setTimeout(() => setIsMoving(true)) })}
    />
  );
}

/** Opens a row's menu with the right mouse button or a long press. */
function useRowMenu(id: PageId) {
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  return {
    onContextMenu: (event: MouseEvent) => {
      if ((event.target as Element).closest("input, textarea")) return;
      event.preventDefault();
      event.stopPropagation();
      setAnchor({ x: event.clientX, y: event.clientY });
    },
    menu: anchor && <RowMenu id={id} anchor={anchor} onClose={() => setAnchor(null)} />,
  };
}

function TitleCell({
  id,
  canEdit,
  onEnter,
}: {
  id: PageId;
  canEdit: boolean;
  onEnter: () => void;
}) {
  const title = usePage(id, (page) => page.title) ?? "";
  const hasIcon = usePage(id, (page) => !!page.icon || !!page.text);
  const [isTyping, setIsTyping] = useState(false);
  return (
    <div className="title-cell">
      {isTyping ? (
        <input
          className="value value-field"
          aria-label="Name"
          autoFocus
          value={title}
          onChange={(event) => workspace.update(id, { title: event.target.value })}
          onBlur={() => setIsTyping(false)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Escape") setIsTyping(false);
            else if (event.key === "Enter") {
              setIsTyping(false);
              onEnter();
            }
          }}
        />
      ) : (
        <div
          className="value"
          role="button"
          tabIndex={0}
          data-title={id}
          aria-label={titleOf(title)}
          onClick={(event) => {
            if (!canEdit || isTouch() || event.ctrlKey || event.metaKey) open(id, event);
            else setIsTyping(true);
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.target !== event.currentTarget) return;
            event.preventDefault();
            if (canEdit) setIsTyping(true);
            else open(id);
          }}
        >
          {hasIcon && <PageIcon id={id} size={18} />}
          <span className="title-text">{title}</span>
        </div>
      )}
      {!isTyping && (
        <button
          type="button"
          className="open-row"
          onPointerEnter={() => preloadPage(id)}
          onClick={(event) => open(id, event)}
        >
          <Maximize2 aria-hidden="true" size={12} />
          Open
        </button>
      )}
    </div>
  );
}

const TableRow = memo(function TableRow({
  id,
  databaseId,
  properties,
  canEdit,
  onEnter,
}: {
  id: PageId;
  databaseId: PageId;
  properties: Property[];
  canEdit: boolean;
  onEnter: (id: PageId) => void;
}) {
  const { onContextMenu, menu } = useRowMenu(id);
  return (
    <div className="table-row" role="row" data-row-id={id} onContextMenu={onContextMenu}>
      <div className="cell" role="cell">
        <TitleCell id={id} canEdit={canEdit} onEnter={() => onEnter(id)} />
      </div>
      {properties.map((property) => (
        <div key={property.id} className="cell" role="cell">
          <ValueCell rowId={id} databaseId={databaseId} property={property} canEdit={canEdit} />
        </div>
      ))}
      <div className="cell" />
      {menu}
    </div>
  );
});

function ColumnHead({
  databaseId,
  view,
  property,
  canEdit,
  onResize,
}: {
  databaseId: PageId;
  view: View;
  property: Property;
  canEdit: boolean;
  onResize: (id: string, width: number | null) => void;
}) {
  const [menu, setMenu] = useState<Element | null>(null);
  const drag = useRef<{ x: number; width: number } | null>(null);
  const Icon = property.id === TITLE.id ? null : TYPE_ICONS[property.type];
  const widthAt = (event: PointerEvent) =>
    drag.current && Math.max(80, Math.round(drag.current.width + event.clientX - drag.current.x));
  return (
    <div className="column-head" role="columnheader">
      <button type="button" disabled={!canEdit} onClick={(event) => setMenu(event.currentTarget)}>
        {Icon ? <Icon aria-hidden="true" size={16} /> : <b className="aa">Aa</b>}
        <span>{property.name}</span>
      </button>
      {canEdit && (
        <span
          className="column-edge"
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            const width = event.currentTarget.parentElement?.offsetWidth ?? 200;
            drag.current = { x: event.clientX, width };
          }}
          onPointerMove={(event) => drag.current && onResize(property.id, widthAt(event))}
          onPointerUp={(event) => {
            const width = widthAt(event);
            drag.current = null;
            onResize(property.id, null);
            if (width) {
              changeView(databaseId, view.id, { widths: { ...view.widths, [property.id]: width } });
            }
          }}
        />
      )}
      {menu && (
        <PropertyMenu
          databaseId={databaseId}
          property={property}
          view={view}
          anchor={menu}
          onClose={() => setMenu(null)}
        />
      )}
    </div>
  );
}

type LookProps = {
  databaseId: PageId;
  view: View;
  rows: PageRecord[];
  properties: Property[];
  canEdit: boolean;
  /** Adds a row that the view's filters let through. */
  onNew: (values?: PageRecord["values"], before?: PageId) => PageId;
};

const focusTitle = (id: PageId) =>
  requestAnimationFrame(() =>
    document.querySelector<HTMLElement>(`.page-view:not([hidden]) [data-title="${id}"]`)?.click(),
  );

function More({ left, onMore }: { left: number; onMore: () => void }) {
  return (
    left > 0 && (
      <button type="button" className="table-more" onClick={onMore}>
        Load {Math.min(left, STEP)} more
      </button>
    )
  );
}

function Table({ databaseId, view, rows, properties, canEdit, onNew }: LookProps) {
  const [resizing, setResizing] = useState<Record<string, number>>({});
  const [shown, setShown] = useState(STEP);
  const [adding, setAdding] = useState<Element | null>(null);
  const width = (id: string, usual: number) => resizing[id] ?? view.widths[id] ?? usual;
  const columns = [
    `${width(TITLE.id, 280)}px`,
    ...properties.map((property) => `${width(property.id, 200)}px`),
    "minmax(64px, 1fr)",
  ].join(" ");
  const ids = useRef(rows);
  useEffect(() => {
    ids.current = rows;
  });
  // Always the same function, so that rows are not drawn again.
  const [onEnter] = useState(() => (id: PageId) => {
    const at = ids.current.findIndex((page) => page.id === id);
    const next = ids.current[at + 1];
    if (next) focusTitle(next.id);
  });
  return (
    <div className="table-scroll">
      <div className="table" role="table" style={{ "--columns": columns } as React.CSSProperties}>
        <div className="table-row table-head" role="row">
          {[TITLE, ...properties].map((property) => (
            <ColumnHead
              key={property.id}
              databaseId={databaseId}
              view={view}
              property={property}
              canEdit={canEdit}
              onResize={(id, next) => setResizing(next === null ? {} : { [id]: next })}
            />
          ))}
          <div className="column-head">
            {canEdit && (
              <button
                type="button"
                className="column-add"
                aria-label="Add property"
                title="Add property"
                onClick={(event) => setAdding(event.currentTarget)}
              >
                <Plus aria-hidden="true" size={16} />
              </button>
            )}
          </div>
        </div>
        {rows.slice(0, shown).map((page) => (
          <TableRow
            key={page.id}
            id={page.id}
            databaseId={databaseId}
            properties={properties}
            canEdit={canEdit}
            onEnter={onEnter}
          />
        ))}
        <More left={rows.length - shown} onMore={() => setShown(shown + STEP)} />
        {canEdit && (
          <button
            type="button"
            className="table-new"
            onClick={() => {
              setShown(Math.max(shown, rows.length + 1));
              focusTitle(onNew());
            }}
          >
            <Plus aria-hidden="true" size={16} />
            New page
          </button>
        )}
        <div className="table-foot">
          <span>Count</span> {rows.length}
        </div>
      </div>
      {adding && (
        <NewProperty databaseId={databaseId} anchor={adding} onClose={() => setAdding(null)} />
      )}
    </div>
  );
}

/** The card on its way to another column. */
const dragged: { id: PageId | null } = { id: null };
const drag = (id: PageId | null) => {
  dragged.id = id;
};

const Card = memo(function Card({
  id,
  properties,
  canEdit,
  onDrop,
}: {
  id: PageId;
  properties: Property[];
  canEdit: boolean;
  onDrop: (before: PageId) => void;
}) {
  const title = usePage(id, (page) => page.title);
  const values = usePage(id, (page) => page.values);
  const hasIcon = usePage(id, (page) => !!page.icon);
  const [isOver, setIsOver] = useState(false);
  const { onContextMenu, menu } = useRowMenu(id);
  return (
    <>
      <div
        className="board-card"
        role="button"
        tabIndex={0}
        data-over={isOver}
        draggable={canEdit}
        onPointerEnter={() => preloadPage(id)}
        onClick={(event) => open(id, event)}
        onKeyDown={(event) => event.key === "Enter" && open(id)}
        onContextMenu={onContextMenu}
        onDragStart={(event) => {
          drag(id);
          event.dataTransfer.effectAllowed = "move";
        }}
        onDragEnd={() => {
          drag(null);
        }}
        onDragOver={(event) => {
          if (!dragged.id || dragged.id === id) return;
          event.preventDefault();
          setIsOver(true);
        }}
        onDragLeave={() => setIsOver(false)}
        onDrop={(event) => {
          event.stopPropagation();
          setIsOver(false);
          onDrop(id);
        }}
      >
        <b>
          {hasIcon && <PageIcon id={id} size={18} />}
          {titleOf(title)}
        </b>
        {properties.map((property) => {
          const value = values?.[property.id] ?? null;
          if (value === null || value === "" || (Array.isArray(value) && !value.length))
            return null;
          return (
            <div key={property.id} className="board-value">
              <ValueText value={value} property={property} />
            </div>
          );
        })}
      </div>
      {menu}
    </>
  );
});

function Board({ databaseId, view, rows, properties, canEdit, onNew }: LookProps) {
  const [shown, setShown] = useState(STEP);
  const { properties: all } = databaseOf(databaseId);
  const property =
    all.find(({ id }) => id === view.groupBy) ??
    all.find(({ type }) => type === "status" || type === "select");
  if (!property) {
    return (
      <p className="menu-empty">
        A board needs a property to group by.{" "}
        <button
          type="button"
          className="text-button"
          onClick={() =>
            changeView(databaseId, view.id, { groupBy: addProperty(databaseId, "status") })
          }
        >
          Add Status
        </button>
      </p>
    );
  }
  const visible = properties.filter(({ id }) => id !== property.id);
  const groups = groupRows(rows, property);
  const drop = (optionId: string | null, before?: PageId) => {
    if (!dragged.id) return;
    setValue(dragged.id, property.id, optionId);
    if (before !== dragged.id) workspace.move(dragged.id, databaseId, before);
    drag(null);
  };
  return (
    <div className="board">
      {groups.map(({ option, rows: cards }) => {
        // Nobody needs an empty column for cards without a choice.
        if (!option && cards.length === 0) return null;
        const color = option?.color ?? "gray";
        return (
          <section
            key={option?.id ?? "none"}
            className="board-column"
            data-color={color}
            aria-label={option?.name ?? `No ${property.name}`}
            onDragOver={(event: DragEvent) => dragged.id && event.preventDefault()}
            onDrop={() => drop(option?.id ?? null)}
          >
            <header>
              {option ? (
                <Chip option={option} isStatus={property.type === "status"} />
              ) : (
                <span>No {property.name}</span>
              )}
              <small>{cards.length}</small>
            </header>
            {cards.slice(0, shown).map((page) => (
              <Card
                key={page.id}
                id={page.id}
                properties={visible}
                canEdit={canEdit}
                onDrop={(before) => drop(option?.id ?? null, before)}
              />
            ))}
            <More left={cards.length - shown} onMore={() => setShown(shown + STEP)} />
            {canEdit && (
              <button
                type="button"
                className="board-new"
                onClick={() => open(onNew(option ? { [property.id]: option.id } : {}))}
              >
                <Plus aria-hidden="true" size={16} />
                New page
              </button>
            )}
          </section>
        );
      })}
    </div>
  );
}

const ListRow = memo(function ListRow({ id, properties }: { id: PageId; properties: Property[] }) {
  const title = usePage(id, (page) => page.title);
  const { onContextMenu, menu } = useRowMenu(id);
  const page = usePage(id, (record) => record);
  return (
    <div
      className="list-row"
      role="button"
      tabIndex={0}
      onPointerEnter={() => preloadPage(id)}
      onClick={(event) => open(id, event)}
      onKeyDown={(event) => event.key === "Enter" && open(id)}
      onContextMenu={onContextMenu}
    >
      <PageIcon id={id} size={18} />
      <span className="list-title">{titleOf(title)}</span>
      {page &&
        properties.map((property) => (
          <span key={property.id} className="list-value">
            <ValueText
              value={
                property.type === "created"
                  ? page.createdAt
                  : property.type === "edited"
                    ? page.updatedAt
                    : (page.values?.[property.id] ?? null)
              }
              property={property}
            />
          </span>
        ))}
      {menu}
    </div>
  );
});

function ListLook({ rows, properties, canEdit, onNew }: LookProps) {
  const [shown, setShown] = useState(STEP);
  return (
    <div className="list">
      {rows.slice(0, shown).map((page) => (
        <ListRow key={page.id} id={page.id} properties={properties} />
      ))}
      <More left={rows.length - shown} onMore={() => setShown(shown + STEP)} />
      {canEdit && (
        <button type="button" className="table-new" onClick={() => open(onNew())}>
          <Plus aria-hidden="true" size={16} />
          New page
        </button>
      )}
    </div>
  );
}

const LOOKS = { table: Table, board: Board, list: ListLook };

function ViewSettings({
  databaseId,
  view,
  anchor,
  onClose,
}: {
  databaseId: PageId;
  view: View;
  anchor: Element;
  onClose: () => void;
}) {
  const { properties } = databaseOf(databaseId);
  const change = (patch: Partial<View>) => changeView(databaseId, view.id, patch);
  const groups = properties.filter(({ type }) => type === "status" || type === "select");
  const entries: MenuEntry[] = [
    { title: "Layout" },
    ...(["table", "board", "list"] as const).map((type) => {
      const Icon = VIEW_ICONS[type];
      return {
        label: { table: "Table", board: "Board", list: "List" }[type],
        icon: <Icon aria-hidden="true" size={18} />,
        isOn: view.type === type,
        run: () => change({ type }),
      };
    }),
    ...(view.type === "board" && groups.length > 1
      ? [
          "line" as const,
          { title: "Group by" },
          ...groups.map((property) => ({
            label: `By ${property.name}`,
            isOn: (view.groupBy ?? groups[0]?.id) === property.id,
            run: () => change({ groupBy: property.id }),
          })),
        ]
      : []),
    ...(properties.length > 0 ? ["line" as const, { title: "Properties" }] : []),
    ...properties.map((property) => {
      const Icon = TYPE_ICONS[property.type];
      const isHidden = view.hidden.includes(property.id);
      return {
        label: property.name,
        icon: <Icon aria-hidden="true" size={18} />,
        isOn: !isHidden,
        isSwitch: true,
        run: () =>
          change({
            hidden: isHidden
              ? view.hidden.filter((id) => id !== property.id)
              : [...view.hidden, property.id],
          }),
      };
    }),
  ];
  return (
    <Menu anchor={anchor} align="end" label="View settings" entries={entries} onClose={onClose} />
  );
}

function ViewTab({
  databaseId,
  view,
  isActive,
  canEdit,
  onSelect,
}: {
  databaseId: PageId;
  view: View;
  isActive: boolean;
  canEdit: boolean;
  onSelect: (id: string) => void;
}) {
  const [menu, setMenu] = useState<Element | null>(null);
  const [name, setName] = useState<{ anchor: Element; text: string } | null>(null);
  const Icon = VIEW_ICONS[view.type];
  const { views } = databaseOf(databaseId);
  const rename = () => {
    if (name?.text.trim()) changeView(databaseId, view.id, { name: name.text.trim() });
    setName(null);
  };
  return (
    <>
      <button
        type="button"
        role="tab"
        aria-selected={isActive}
        onClick={(event) =>
          isActive && canEdit ? setMenu(event.currentTarget) : onSelect(view.id)
        }
      >
        <Icon aria-hidden="true" size={16} />
        {view.name}
      </button>
      {menu && (
        <Menu
          anchor={menu}
          label={view.name}
          onClose={() => setMenu(null)}
          entries={[
            {
              label: "Rename",
              icon: <PencilLine aria-hidden="true" size={18} />,
              run: () => setTimeout(() => setName({ anchor: menu, text: view.name })),
            },
            {
              label: "Duplicate view",
              icon: <Copy aria-hidden="true" size={18} />,
              run: () => {
                const copy = { ...view, id: crypto.randomUUID(), name: `${view.name} (1)` };
                changeDatabase(databaseId, { views: [...views, copy] });
                onSelect(copy.id);
              },
            },
            ...(views.length > 1
              ? [
                  {
                    label: "Delete view",
                    icon: <Trash2 aria-hidden="true" size={18} />,
                    isDanger: true,
                    run: () =>
                      changeDatabase(databaseId, {
                        views: views.filter((other) => other.id !== view.id),
                      }),
                  },
                ]
              : []),
          ]}
        />
      )}
      {name && (
        <Popup anchor={name.anchor} label="View name" className="rename" onClose={rename}>
          <input
            data-autofocus
            className="field"
            aria-label="View name"
            value={name.text}
            onFocus={(event) => event.target.select()}
            onChange={(event) => setName({ ...name, text: event.target.value })}
            onKeyDown={(event) => event.key === "Enter" && rename()}
          />
        </Popup>
      )}
    </>
  );
}

const NO_PROPERTIES: Property[] = [];
const NO_VIEWS: View[] = [];

/** A database: its views as tabs, and the rows of the chosen one. */
export default function DatabaseView({ id, isInline }: { id: PageId; isInline?: boolean }) {
  const title = usePage(id, (page) => page.title);
  const properties = usePage(id, (page) => page.database?.properties) ?? NO_PROPERTIES;
  const views = usePage(id, (page) => page.database?.views) ?? NO_VIEWS;
  const isLocked = usePage(id, (page) => page.isLocked) ?? false;
  const isTrashed = useTopic("tree", () => workspace.isTrashed(id));
  const ids = useTopic(`rows:${id}`, () => workspace.rows(id));
  const [viewId, setViewId] = useState<string | null>(null);
  const [menu, setMenu] = useState<{
    what: "filter" | "sort" | "view" | "add";
    anchor: Element;
  } | null>(null);
  const [query, setQuery] = useState<string | null>(null);
  const view = views.find((each) => each.id === viewId) ?? views[0];
  const canEdit = !isLocked && !isTrashed;

  const rows = useMemo(() => {
    if (!view) return [];
    const database = { properties, views };
    const wanted = query?.trim().toLowerCase() ?? "";
    const pages = ids
      .map((row) => workspace.get(row))
      .filter((page) => page !== undefined)
      .filter((page) => view.filters.every((rule) => matches(page, rule, database)))
      .filter((page) => !wanted || page.title.toLowerCase().includes(wanted));
    return sortRows(pages, view.sorts, database);
  }, [ids, properties, views, view, query]);
  const visible = useMemo(
    () => properties.filter((property) => !view?.hidden.includes(property.id)),
    [properties, view?.hidden],
  );

  if (title === undefined || !view) {
    return <p className="menu-empty">This database was deleted.</p>;
  }

  const onNew: LookProps["onNew"] = (values = {}, before) => {
    const fromFilters: Record<string, never> | NonNullable<PageRecord["values"]> = {};
    for (const { by, test, value } of view.filters) {
      const property = properties.find((each) => each.id === by);
      if (!property || value === null) continue;
      if (test === "is") fromFilters[by] = value;
      else if (test === "contains" && property.options) fromFilters[by] = [String(value)];
    }
    return addRow(id, { values: { ...fromFilters, ...values } }, before);
  };
  const Look = LOOKS[view.type];
  const show = (what: "filter" | "sort" | "view" | "add") => (event: MouseEvent) =>
    setMenu({ what, anchor: event.currentTarget });
  const close = () => setMenu(null);

  return (
    <div className="database" data-inline={isInline} data-look={view.type}>
      {isInline && (
        <div className="database-title">
          <input
            aria-label="Database name"
            placeholder="New database"
            readOnly={!canEdit}
            value={title}
            onChange={(event) => workspace.update(id, { title: event.target.value })}
          />
          <button
            type="button"
            className="icon-button"
            aria-label="Open as full page"
            title="Open as full page"
            onClick={(event) => open(id, event)}
          >
            <ArrowUpRight aria-hidden="true" size={18} />
          </button>
        </div>
      )}
      <div className="database-bar">
        <div className="views" role="tablist" aria-label="Views">
          {views.map((each) => (
            <ViewTab
              key={each.id}
              databaseId={id}
              view={each}
              isActive={each === view}
              canEdit={canEdit}
              onSelect={setViewId}
            />
          ))}
          {canEdit && (
            <button
              type="button"
              className="icon-button"
              aria-label="Add view"
              onClick={show("add")}
            >
              <Plus aria-hidden="true" size={16} />
            </button>
          )}
        </div>
        <div className="database-tools">
          {canEdit && (
            <>
              <button
                type="button"
                className="icon-button"
                aria-label="Filter"
                title="Filter"
                data-on={view.filters.length > 0}
                onClick={show("filter")}
              >
                <ListFilter aria-hidden="true" size={16} />
              </button>
              <button
                type="button"
                className="icon-button"
                aria-label="Sort"
                title="Sort"
                data-on={view.sorts.length > 0}
                onClick={show("sort")}
              >
                <ArrowDownUp aria-hidden="true" size={16} />
              </button>
            </>
          )}
          {query === null ? (
            <button
              type="button"
              className="icon-button"
              aria-label="Search rows"
              title="Search"
              onClick={() => setQuery("")}
            >
              <Search aria-hidden="true" size={16} />
            </button>
          ) : (
            <input
              autoFocus
              className="row-search"
              placeholder="Type to search…"
              aria-label="Search rows"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onBlur={() => !query && setQuery(null)}
              onKeyDown={(event) => event.key === "Escape" && setQuery(null)}
            />
          )}
          {canEdit && (
            <>
              <button
                type="button"
                className="icon-button"
                aria-label="View settings"
                title="View settings"
                onClick={show("view")}
              >
                <Settings2 aria-hidden="true" size={16} />
              </button>
              <button
                type="button"
                className="new-button"
                onClick={() => {
                  const row = onNew({}, rows[0]?.id);
                  if (view.type === "table" && !isTouch()) focusTitle(row);
                  else open(row);
                }}
              >
                New
              </button>
            </>
          )}
        </div>
      </div>
      <Look
        key={view.id}
        databaseId={id}
        view={view}
        rows={rows}
        properties={visible}
        canEdit={canEdit}
        onNew={onNew}
      />
      {menu?.what === "filter" && (
        <FilterMenu databaseId={id} view={view} anchor={menu.anchor} onClose={close} />
      )}
      {menu?.what === "sort" && (
        <SortMenu databaseId={id} view={view} anchor={menu.anchor} onClose={close} />
      )}
      {menu?.what === "view" && (
        <ViewSettings databaseId={id} view={view} anchor={menu.anchor} onClose={close} />
      )}
      {menu?.what === "add" && (
        <Menu
          anchor={menu.anchor}
          label="New view"
          onClose={close}
          entries={(["table", "board", "list"] as const).map((type) => {
            const Icon = VIEW_ICONS[type];
            return {
              label: { table: "Table", board: "Board", list: "List" }[type],
              icon: <Icon aria-hidden="true" size={18} />,
              run: () => {
                const next = newView(type, databaseOf(id));
                changeDatabase(id, { views: [...views, next] });
                setViewId(next.id);
              },
            };
          })}
        />
      )}
    </div>
  );
}
