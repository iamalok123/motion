import {
  AtSign,
  Calendar,
  CircleDashed,
  Clock,
  Hash,
  Link,
  List,
  Phone,
  SquareCheck,
  CircleChevronDown,
  Text,
  type LucideIcon,
  X,
} from "lucide-react";
import { useRef, useState } from "react";
import { usePage } from "../store/app";
import type { Option, PageId, Property, PropertyType, Value } from "../store/types";
import { MenuList, moveFocus, Popup } from "../shell/Popup";
import { addOption, changeProperty, databaseOf, setValue } from "./change";
import { OPTION_COLORS, toText, valueOf } from "./rows";

export const TYPE_ICONS: Record<PropertyType, LucideIcon> = {
  text: Text,
  number: Hash,
  select: CircleChevronDown,
  multiSelect: List,
  status: CircleDashed,
  date: Calendar,
  checkbox: SquareCheck,
  url: Link,
  email: AtSign,
  phone: Phone,
  created: Clock,
  edited: Clock,
};

export function Chip({ option, isStatus }: { option: Option; isStatus?: boolean }) {
  return (
    <span className="chip" data-status={isStatus} data-color={option.color}>
      {isStatus && <i />}
      {option.name}
    </span>
  );
}

const LINKS: Partial<Record<PropertyType, (value: string) => string | null>> = {
  url: (value) => {
    const url = URL.parse(/^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`);
    return url && /^https?:$/.test(url.protocol) ? url.href : null;
  },
  email: (value) => `mailto:${value}`,
  phone: (value) => `tel:${value.replace(/[^\d+]/g, "")}`,
};

/** A value to look at. */
export function ValueText({ value, property }: { value: Value; property: Property }) {
  const { type, options = [] } = property;
  if (value === null || value === "") return null;
  if (type === "checkbox") {
    return <input type="checkbox" className="check" checked={!!value} readOnly tabIndex={-1} />;
  }
  if (property.options) {
    const ids = Array.isArray(value) ? value : [value];
    return ids.map((id) => {
      const option = options.find((each) => each.id === id);
      return option && <Chip key={option.id} option={option} isStatus={type === "status"} />;
    });
  }
  const text = toText(value, property);
  const href = LINKS[type]?.(text);
  if (!href) return <span className="value-text">{text}</span>;
  return (
    <a
      className="value-link"
      href={href}
      target="_blank"
      rel="noreferrer"
      onClick={(event) => event.stopPropagation()}
    >
      {text}
    </a>
  );
}

/** Chooses, adds and changes the choices of a property. */
export function OptionPicker({
  databaseId,
  property,
  value,
  anchor,
  onChange,
  onClose,
}: {
  databaseId: PageId;
  property: Property;
  value: Value;
  anchor: Element;
  onChange: (value: Value) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<{ option: Option; anchor: Element } | null>(null);
  const isMany = property.type === "multiSelect";
  const options =
    databaseOf(databaseId).properties.find((each) => each.id === property.id)?.options ?? [];
  const chosen = (Array.isArray(value) ? value : value === null ? [] : [String(value)]).filter(
    (id) => options.some((option) => option.id === id),
  );
  const wanted = query.trim().toLowerCase();
  const found = options.filter((option) => option.name.toLowerCase().includes(wanted));
  const canCreate = wanted && !options.some((option) => option.name.toLowerCase() === wanted);

  const toggle = (id: string) => {
    if (isMany) {
      onChange(chosen.includes(id) ? chosen.filter((each) => each !== id) : [...chosen, id]);
      setQuery("");
    } else {
      onChange(chosen[0] === id ? null : id);
      onClose();
    }
  };
  const create = () => toggle(addOption(databaseId, property.id, query.trim()));
  const changeOption = (id: string, patch: Partial<Option>) =>
    changeProperty(databaseId, property.id, {
      options: options.map((option) => (option.id === id ? { ...option, ...patch } : option)),
    });

  return (
    <Popup anchor={anchor} label={property.name} className="picker options" onClose={onClose}>
      <div onKeyDown={moveFocus}>
        <div className="options-field">
          {chosen.map((id) => {
            const option = options.find((each) => each.id === id);
            return (
              option && (
                <button
                  key={id}
                  type="button"
                  className="options-chosen"
                  aria-label={`Remove ${option.name}`}
                  onClick={() => (isMany ? toggle(id) : onChange(null))}
                >
                  <Chip option={option} isStatus={property.type === "status"} />
                  <X aria-hidden="true" size={12} />
                </button>
              )
            );
          })}
          <input
            data-autofocus
            data-row
            aria-label="Search for an option"
            placeholder={chosen.length > 0 ? "" : "Search for an option…"}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Backspace" && !query && isMany) onChange(chosen.slice(0, -1));
              if (event.key !== "Enter") return;
              if (found[0] && wanted) toggle(found[0].id);
              else if (canCreate) create();
            }}
          />
        </div>
        <div className="menu picker-list">
          <p className="menu-title">Select an option{!options.length && " or create one"}</p>
          {found.map((option) => (
            <div key={option.id} className="option-row">
              <button type="button" className="menu-row" data-row onClick={() => toggle(option.id)}>
                <Chip option={option} isStatus={property.type === "status"} />
              </button>
              <button
                type="button"
                className="option-more"
                aria-label={`Change ${option.name}`}
                onClick={(event) => setEditing({ option, anchor: event.currentTarget })}
              >
                ⋯
              </button>
            </div>
          ))}
          {canCreate && (
            <button type="button" className="menu-row" data-row onClick={create}>
              Create <Chip option={{ id: "", name: query.trim(), color: "gray" }} />
            </button>
          )}
        </div>
      </div>
      {editing && (
        <Popup
          anchor={editing.anchor}
          label={editing.option.name}
          className="picker"
          onClose={() => setEditing(null)}
        >
          <input
            data-autofocus
            className="field"
            aria-label="Option name"
            defaultValue={editing.option.name}
            onChange={(event) => {
              const name = event.target.value.trim();
              if (name) changeOption(editing.option.id, { name });
            }}
            onKeyDown={(event) => event.key === "Enter" && setEditing(null)}
          />
          <MenuList
            onClose={() => setEditing(null)}
            entries={[
              {
                label: "Delete",
                isDanger: true,
                run: () =>
                  changeProperty(databaseId, property.id, {
                    options: options.filter((option) => option.id !== editing.option.id),
                  }),
              },
              "line",
              { title: "Colors" },
              ...OPTION_COLORS.map((color) => ({
                label: color.charAt(0).toUpperCase() + color.slice(1),
                icon: <span className="color-dot" data-color={color} />,
                isOn: editing.option.color === color,
                run: () => changeOption(editing.option.id, { color }),
              })),
            ]}
          />
        </Popup>
      )}
    </Popup>
  );
}

/** One value of one row, which can be changed where it stands. */
export function ValueCell({
  rowId,
  databaseId,
  property,
  canEdit = true,
  placeholder,
}: {
  rowId: PageId;
  databaseId: PageId;
  property: Property;
  canEdit?: boolean;
  placeholder?: string;
}) {
  const value = usePage(rowId, (page) => valueOf(page, property)) ?? null;
  const [open, setOpen] = useState<Element | null>(null);
  const [isTyping, setIsTyping] = useState(false);
  const isDone = useRef(false);
  const { type, name } = property;
  const isFixed = !canEdit || type === "created" || type === "edited";
  const change = (next: Value) => setValue(rowId, property.id, next);

  if (type === "checkbox") {
    return (
      <label className="value">
        <input
          type="checkbox"
          className="check"
          aria-label={name}
          checked={!!value}
          disabled={!canEdit}
          onChange={(event) => change(event.target.checked)}
        />
      </label>
    );
  }

  if (isTyping) {
    const finish = (text: string) => {
      if (isDone.current) return;
      isDone.current = true;
      setIsTyping(false);
      const trimmed = text.trim();
      if (type !== "number") change(trimmed || null);
      else {
        const number = Number(trimmed.replace(/,/g, ""));
        change(trimmed && Number.isFinite(number) ? number : null);
      }
    };
    const isLong = type === "text";
    const Field = isLong ? "textarea" : "input";
    return (
      <Field
        className="value value-field"
        aria-label={name}
        autoFocus
        rows={isLong ? 1 : undefined}
        inputMode={
          ({ number: "decimal", url: "url", email: "email", phone: "tel" } as const)[
            type as "number"
          ]
        }
        defaultValue={value === null ? "" : String(value)}
        onFocus={(event) => {
          const { length } = event.currentTarget.value;
          event.currentTarget.setSelectionRange(length, length);
        }}
        onBlur={(event) => finish(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Enter" && !event.shiftKey) finish(event.currentTarget.value);
          else if (event.key === "Escape") {
            isDone.current = true;
            setIsTyping(false);
          }
        }}
      />
    );
  }

  const isEmpty = value === null || value === "" || (Array.isArray(value) && !value.length);
  return (
    <>
      <div
        className="value"
        role={isFixed ? undefined : "button"}
        tabIndex={isFixed ? undefined : 0}
        aria-label={isFixed ? undefined : `${name}: ${toText(value, property) || "Empty"}`}
        onClick={(event) => {
          if (isFixed) return;
          isDone.current = false;
          if (property.options || type === "date") setOpen(event.currentTarget);
          else setIsTyping(true);
        }}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.target !== event.currentTarget) return;
          event.preventDefault();
          event.currentTarget.click();
        }}
      >
        {isEmpty ? (
          placeholder && <span className="value-empty">{placeholder}</span>
        ) : (
          <ValueText value={value} property={property} />
        )}
      </div>
      {open && property.options && (
        <OptionPicker
          databaseId={databaseId}
          property={property}
          value={value}
          anchor={open}
          onChange={change}
          onClose={() => setOpen(null)}
        />
      )}
      {open && type === "date" && (
        <Popup anchor={open} label={name} className="date-picker" onClose={() => setOpen(null)}>
          <input
            data-autofocus
            type="date"
            className="field"
            aria-label={name}
            defaultValue={typeof value === "string" ? value : ""}
            onChange={(event) => change(event.target.value || null)}
            onKeyDown={(event) => event.key === "Enter" && setOpen(null)}
          />
          <div className="menu">
            <button
              type="button"
              className="menu-row"
              onClick={() => {
                change(new Date().toLocaleDateString("en-CA"));
                setOpen(null);
              }}
            >
              Today
            </button>
            <button
              type="button"
              className="menu-row"
              onClick={() => {
                change(null);
                setOpen(null);
              }}
            >
              Clear
            </button>
          </div>
        </Popup>
      )}
    </>
  );
}
