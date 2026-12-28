import type {
  Database,
  FilterRule,
  Option,
  PageRecord,
  Property,
  SortRule,
  Value,
} from "../store/types";

export const OPTION_COLORS = [
  "gray",
  "brown",
  "orange",
  "yellow",
  "green",
  "blue",
  "purple",
  "pink",
  "red",
];

export const TITLE: Property = { id: "title", name: "Name", type: "text" };

export const propertyOf = (database: Database, id: string): Property | undefined =>
  id === TITLE.id ? TITLE : database.properties.find((property) => property.id === id);

export function valueOf(page: PageRecord, property: Property): Value {
  if (property.id === TITLE.id) return page.title;
  if (property.type === "created") return page.createdAt;
  if (property.type === "edited") return page.updatedAt;
  return page.values?.[property.id] ?? null;
}

const isEmpty = (value: Value) =>
  value === null || value === "" || (Array.isArray(value) && value.length === 0);

const optionOf = (property: Property, id: unknown) =>
  property.options?.find((option) => option.id === id);

/** The value as a person would read it. */
export function toText(value: Value, property: Property): string {
  if (isEmpty(value)) return "";
  if (property.type === "checkbox") return value ? "Yes" : "No";
  if (property.type === "created" || property.type === "edited") {
    return new Date(Number(value)).toLocaleString("en-US", {
      dateStyle: "medium",
      timeStyle: "short",
    });
  }
  if (property.type === "date") {
    const date = new Date(`${String(value)}T12:00:00`);
    if (Number.isNaN(date.getTime())) return String(value);
    return date.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
  }
  if (property.options) {
    const ids = Array.isArray(value) ? value : [value];
    return ids.flatMap((id) => optionOf(property, id)?.name ?? []).join(", ");
  }
  return String(value);
}

const dayOf = (value: Value) =>
  typeof value === "number" ? new Date(value).toISOString().slice(0, 10) : String(value);

/** Whether a row passes one filter. A filter that is not finished lets everything pass. */
export function matches(page: PageRecord, rule: FilterRule, database: Database): boolean {
  const property = propertyOf(database, rule.by);
  if (!property) return true;
  const value = valueOf(page, property);
  if (rule.test === "isEmpty") return isEmpty(value);
  if (rule.test === "isNotEmpty") return !isEmpty(value);
  if (isEmpty(rule.value)) return true;
  switch (rule.test) {
    case "contains":
      return Array.isArray(value)
        ? value.includes(String(rule.value))
        : toText(value, property).toLowerCase().includes(String(rule.value).toLowerCase());
    case "is":
      if (property.type === "checkbox") return !!value === rule.value;
      if (typeof value === "string")
        return value.toLowerCase() === String(rule.value).toLowerCase();
      return value === rule.value;
    case "isNot":
      return !matches(page, { ...rule, test: "is" }, database);
    case "before":
      return !isEmpty(value) && dayOf(value) < String(rule.value);
    case "after":
      return !isEmpty(value) && dayOf(value) > String(rule.value);
    case "more":
      return !isEmpty(value) && Number(value) > Number(rule.value);
    case "less":
      return !isEmpty(value) && Number(value) < Number(rule.value);
  }
}

const words = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

function compare(a: Value, b: Value, property: Property): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "boolean" || typeof b === "boolean") return Number(!!a) - Number(!!b);
  if (property.options) {
    const place = (value: Value) =>
      property.options?.findIndex(({ id }) => id === (Array.isArray(value) ? value[0] : value)) ??
      0;
    return place(a) - place(b);
  }
  return words.compare(String(a), String(b));
}

export function sortRows(pages: PageRecord[], sorts: SortRule[], database: Database): PageRecord[] {
  const rules = sorts.flatMap(({ by, descending }) => {
    const property = propertyOf(database, by);
    return property ? [{ property, descending }] : [];
  });
  if (rules.length === 0) return pages;
  return [...pages].sort((a, b) => {
    for (const { property, descending } of rules) {
      const [first, second] = [valueOf(a, property), valueOf(b, property)];
      const isCheckbox = property.type === "checkbox";
      const empties = isCheckbox ? 0 : Number(isEmpty(first)) - Number(isEmpty(second));
      // Rows without a value stay at the end, whichever way the rest is sorted.
      if (empties !== 0) return empties;
      if (!isCheckbox && isEmpty(first)) continue;
      const order = compare(first, second, property);
      if (order !== 0) return descending ? -order : order;
    }
    return 0;
  });
}

export type Group = { option: Option | null; rows: PageRecord[] };

export function groupRows(pages: PageRecord[], property: Property | undefined): Group[] {
  const options = property?.options ?? [];
  const first = (page: PageRecord) => {
    const value = property && valueOf(page, property);
    return Array.isArray(value) ? value[0] : value;
  };
  const known = new Set<unknown>(options.map((option) => option.id));
  return [
    { option: null, rows: pages.filter((page) => !known.has(first(page))) },
    ...options.map((option) => ({
      option,
      rows: pages.filter((page) => first(page) === option.id),
    })),
  ];
}

export function newOption(name: string, others: readonly Option[]): Option {
  const color = OPTION_COLORS[(others.length + 5) % OPTION_COLORS.length] ?? "gray";
  return { id: crypto.randomUUID(), name, color };
}

/** The value after its property changed type. Adds choices to `to` when they are missing. */
export function convertValue(value: Value, from: Property, to: Property): Value {
  if (isEmpty(value)) return null;
  const text = toText(value, from);
  switch (to.type) {
    case "text":
    case "url":
    case "email":
    case "phone":
      return text;
    case "number": {
      const number = Number(typeof value === "boolean" ? value : text.replace(/[,\s]/g, ""));
      return Number.isFinite(number) ? number : null;
    }
    case "checkbox":
      return value === true || /^(yes|true|1|done)$/i.test(text);
    case "date": {
      if (from.type === "date") return value;
      const date = new Date(text);
      return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString("en-CA");
    }
    case "select":
    case "status":
    case "multiSelect": {
      const names = from.type === "multiSelect" ? text.split(", ") : [text];
      const wanted = to.type === "multiSelect" ? names : names.slice(0, 1);
      const ids = wanted.map((name) => {
        const known = to.options?.find(
          (option) => option.name.toLowerCase() === name.toLowerCase(),
        );
        if (known) return known.id;
        const option = newOption(name, to.options ?? []);
        (to.options ??= []).push(option);
        return option.id;
      });
      return to.type === "multiSelect" ? ids : (ids[0] ?? null);
    }
    default:
      return null;
  }
}
