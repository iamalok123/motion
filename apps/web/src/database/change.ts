import { say } from "../shell/toast";
import { workspace } from "../store/app";
import type { Database, PageId, Property, PropertyType, Value, View } from "../store/types";
import { convertValue, newOption } from "./rows";

export const databaseOf = (id: PageId): Database =>
  workspace.get(id)?.database ?? { properties: [], views: [] };

export const TYPE_NAMES: Record<PropertyType, string> = {
  text: "Text",
  number: "Number",
  select: "Select",
  multiSelect: "Multi-select",
  status: "Status",
  date: "Date",
  checkbox: "Checkbox",
  url: "URL",
  email: "Email",
  phone: "Phone",
  created: "Created time",
  edited: "Last edited time",
};

export const hasOptions = (type: PropertyType) =>
  type === "select" || type === "multiSelect" || type === "status";

export const statusOptions = () => [
  { id: crypto.randomUUID(), name: "Not started", color: "gray" },
  { id: crypto.randomUUID(), name: "In progress", color: "blue" },
  { id: crypto.randomUUID(), name: "Done", color: "green" },
];

export function newProperty(type: PropertyType, name: string): Property {
  const options = type === "status" ? statusOptions() : hasOptions(type) ? [] : undefined;
  return { id: crypto.randomUUID(), name, type, ...(options && { options }) };
}

export function newView(type: View["type"], database?: Database): View {
  const groupBy = database?.properties.find((property) =>
    ["status", "select"].includes(property.type),
  )?.id;
  return {
    id: crypto.randomUUID(),
    name: { table: "Table", board: "Board", list: "List" }[type],
    type,
    filters: [],
    sorts: [],
    hidden: [],
    widths: {},
    ...(groupBy && { groupBy }),
  };
}

export function changeDatabase(id: PageId, patch: Partial<Database>): void {
  workspace.update(id, { database: { ...databaseOf(id), ...patch } });
}

export function changeView(id: PageId, viewId: string, patch: Partial<View>): void {
  const { views } = databaseOf(id);
  changeDatabase(id, {
    views: views.map((view) => (view.id === viewId ? { ...view, ...patch } : view)),
  });
}

export function changeProperty(id: PageId, propertyId: string, patch: Partial<Property>): void {
  const { properties } = databaseOf(id);
  changeDatabase(id, {
    properties: properties.map((each) => (each.id === propertyId ? { ...each, ...patch } : each)),
  });
}

export function addProperty(id: PageId, type: PropertyType, name = TYPE_NAMES[type]): string {
  const { properties } = databaseOf(id);
  const names = new Set(properties.map((property) => property.name));
  let free = name;
  for (let number = 1; names.has(free); number++) free = `${name} ${number}`;
  const property = newProperty(type, free);
  changeDatabase(id, { properties: [...properties, property] });
  return property.id;
}

export function deleteProperty(id: PageId, propertyId: string): void {
  const before = databaseOf(id);
  const name = before.properties.find((property) => property.id === propertyId)?.name;
  changeDatabase(id, {
    properties: before.properties.filter((property) => property.id !== propertyId),
  });
  // The values stay in the rows, so undoing brings everything back.
  say(`Deleted “${name}”`, { label: "Undo", run: () => changeDatabase(id, before) });
}

export function moveProperty(id: PageId, propertyId: string, by: 1 | -1): void {
  const properties = [...databaseOf(id).properties];
  const from = properties.findIndex((property) => property.id === propertyId);
  const [property] = properties.splice(from, 1);
  if (!property || from + by < 0) return;
  properties.splice(from + by, 0, property);
  changeDatabase(id, { properties });
}

export function setValue(rowId: PageId, propertyId: string, value: Value): void {
  const values = workspace.get(rowId)?.values;
  workspace.update(rowId, { values: { ...values, [propertyId]: value } });
}

export function changeType(id: PageId, property: Property, type: PropertyType): void {
  const before = databaseOf(id);
  const rows = workspace.children(id);
  const old = rows.map((row) => [row, workspace.get(row)?.values?.[property.id] ?? null] as const);
  const kept = hasOptions(property.type) ? (property.options ?? []) : [];
  const next: Property = {
    id: property.id,
    name: property.name,
    type,
    ...(hasOptions(type) && {
      options: kept.length > 0 ? [...kept] : type === "status" ? statusOptions() : [],
    }),
  };
  const values = old.map(([row, value]) => [row, convertValue(value, property, next)] as const);
  changeProperty(id, property.id, { type, options: next.options });
  for (const [row, value] of values) setValue(row, property.id, value);
  const lost = old.some(([, value], i) => value !== null && values[i]?.[1] === null);
  if (!lost) return;
  say("Some values did not fit the new type", {
    label: "Undo",
    run: () => {
      changeDatabase(id, before);
      for (const [row, value] of old) setValue(row, property.id, value);
    },
  });
}

/** Adds a choice, and returns its id. */
export function addOption(id: PageId, propertyId: string, name: string): string {
  const options =
    databaseOf(id).properties.find((property) => property.id === propertyId)?.options ?? [];
  const option = newOption(name, options);
  changeProperty(id, propertyId, { options: [...options, option] });
  return option.id;
}

export function addRow(
  id: PageId,
  fields: { title?: string; values?: Record<string, Value> } = {},
  before?: PageId,
): PageId {
  return workspace.create({ parentId: id, values: {}, ...fields }, before);
}
