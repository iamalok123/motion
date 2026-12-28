import { Plus, X } from "lucide-react";
import { Popup } from "../shell/Popup";
import type { FilterRule, PageId, Property, SortRule, View } from "../store/types";
import { changeView, databaseOf } from "./change";
import { propertyOf, TITLE } from "./rows";

type Test = FilterRule["test"];

const NAMES: Record<Test, string> = {
  contains: "contains",
  is: "is",
  isNot: "is not",
  isEmpty: "is empty",
  isNotEmpty: "is not empty",
  before: "is before",
  after: "is after",
  more: "is more than",
  less: "is less than",
};

function testsFor({ type }: Property): Test[] {
  switch (type) {
    case "checkbox":
      return ["is"];
    case "number":
      return ["is", "isNot", "more", "less", "isEmpty", "isNotEmpty"];
    case "date":
    case "created":
    case "edited":
      return ["is", "before", "after", "isEmpty", "isNotEmpty"];
    case "select":
    case "status":
      return ["is", "isNot", "isEmpty", "isNotEmpty"];
    case "multiSelect":
      return ["contains", "isEmpty", "isNotEmpty"];
    default:
      return ["contains", "is", "isNot", "isEmpty", "isNotEmpty"];
  }
}

export const newRule = (property: Property): FilterRule => ({
  id: crypto.randomUUID(),
  by: property.id,
  test: testsFor(property)[0] ?? "contains",
  value: property.type === "checkbox" ? true : null,
});

function ValueField({
  property,
  rule,
  onChange,
}: {
  property: Property;
  rule: FilterRule;
  onChange: (value: FilterRule["value"]) => void;
}) {
  if (rule.test === "isEmpty" || rule.test === "isNotEmpty") return null;
  if (property.type === "checkbox") {
    return (
      <select
        aria-label="Value"
        value={rule.value ? "yes" : "no"}
        onChange={(event) => onChange(event.target.value === "yes")}
      >
        <option value="yes">Checked</option>
        <option value="no">Unchecked</option>
      </select>
    );
  }
  if (property.options) {
    return (
      <select
        aria-label="Value"
        value={String(rule.value ?? "")}
        onChange={(event) => onChange(event.target.value || null)}
      >
        <option value="">Select…</option>
        {property.options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.name}
          </option>
        ))}
      </select>
    );
  }
  const type = ["date", "created", "edited"].includes(property.type) ? "date" : "text";
  return (
    <input
      type={type}
      aria-label="Value"
      placeholder="Value"
      inputMode={property.type === "number" ? "decimal" : undefined}
      value={String(rule.value ?? "")}
      onChange={(event) => {
        const { value } = event.target;
        const isNumber = property.type === "number" && value !== "" && !Number.isNaN(Number(value));
        onChange(isNumber ? Number(value) : value || null);
      }}
    />
  );
}

function PropertySelect({
  databaseId,
  value,
  onChange,
}: {
  databaseId: PageId;
  value: string;
  onChange: (property: Property) => void;
}) {
  const database = databaseOf(databaseId);
  return (
    <select
      aria-label="Property"
      value={value}
      onChange={(event) => {
        const property = propertyOf(database, event.target.value);
        if (property) onChange(property);
      }}
    >
      {[TITLE, ...database.properties].map((property) => (
        <option key={property.id} value={property.id}>
          {property.name}
        </option>
      ))}
    </select>
  );
}

type MenuProps = { databaseId: PageId; view: View; anchor: Element; onClose: () => void };

export function FilterMenu({ databaseId, view, anchor, onClose }: MenuProps) {
  const database = databaseOf(databaseId);
  const set = (filters: FilterRule[]) => changeView(databaseId, view.id, { filters });
  const change = (id: string, patch: Partial<FilterRule>) =>
    set(view.filters.map((rule) => (rule.id === id ? { ...rule, ...patch } : rule)));
  return (
    <Popup anchor={anchor} align="end" label="Filter" className="rules" onClose={onClose}>
      {view.filters.map((rule) => {
        const property = propertyOf(database, rule.by);
        return (
          property && (
            <div key={rule.id} className="rule">
              <PropertySelect
                databaseId={databaseId}
                value={rule.by}
                onChange={(next) => change(rule.id, { ...newRule(next), id: rule.id })}
              />
              <select
                aria-label="Test"
                value={rule.test}
                onChange={(event) => change(rule.id, { test: event.target.value as Test })}
              >
                {testsFor(property).map((test) => (
                  <option key={test} value={test}>
                    {NAMES[test]}
                  </option>
                ))}
              </select>
              <ValueField
                property={property}
                rule={rule}
                onChange={(value) => change(rule.id, { value })}
              />
              <button
                type="button"
                aria-label="Remove filter"
                onClick={() => set(view.filters.filter((other) => other !== rule))}
              >
                <X aria-hidden="true" size={16} />
              </button>
            </div>
          )
        );
      })}
      <button
        type="button"
        className="menu-row"
        onClick={() => set([...view.filters, newRule(database.properties[0] ?? TITLE)])}
      >
        <Plus aria-hidden="true" size={16} />
        Add filter
      </button>
    </Popup>
  );
}

export function SortMenu({ databaseId, view, anchor, onClose }: MenuProps) {
  const database = databaseOf(databaseId);
  const set = (sorts: SortRule[]) => changeView(databaseId, view.id, { sorts });
  const free = [TITLE, ...database.properties].find(
    ({ id }) => !view.sorts.some((rule) => rule.by === id),
  );
  return (
    <Popup anchor={anchor} align="end" label="Sort" className="rules" onClose={onClose}>
      {view.sorts.map((rule, i) => (
        <div key={rule.by} className="rule">
          <PropertySelect
            databaseId={databaseId}
            value={rule.by}
            onChange={(next) =>
              set(view.sorts.map((other, j) => (i === j ? { ...rule, by: next.id } : other)))
            }
          />
          <select
            aria-label="Order"
            value={rule.descending ? "down" : "up"}
            onChange={(event) =>
              set(
                view.sorts.map((other, j) =>
                  i === j ? { ...rule, descending: event.target.value === "down" } : other,
                ),
              )
            }
          >
            <option value="up">Ascending</option>
            <option value="down">Descending</option>
          </select>
          <button
            type="button"
            aria-label="Remove sort"
            onClick={() => set(view.sorts.filter((other) => other !== rule))}
          >
            <X aria-hidden="true" size={16} />
          </button>
        </div>
      ))}
      {free && (
        <button
          type="button"
          className="menu-row"
          onClick={() => set([...view.sorts, { by: free.id, descending: false }])}
        >
          <Plus aria-hidden="true" size={16} />
          Add sort
        </button>
      )}
    </Popup>
  );
}
