import { convertValue, newOption, TITLE } from "../database/rows";
import { PROPERTY_TYPES, type Property, type PropertyType, type Value } from "../store/types";

/** The JSON in an answer, which may stand between other words. */
export function readJson(answer: string): unknown {
  const from = answer.search(/[[{]/);
  const to = Math.max(answer.lastIndexOf("}"), answer.lastIndexOf("]"));
  if (from === -1 || to < from) return null;
  try {
    return JSON.parse(answer.slice(from, to + 1));
  } catch {
    return null;
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const words = (value: unknown, most: number) =>
  typeof value === "string" ? value.trim().slice(0, most) : "";

const AS_TEXT: Property = { id: "", name: "", type: "text" };

/** An answer as a value of this property, or null. Adds choices that are missing. */
export function toValue(answer: unknown, to: Property): Value {
  const text = Array.isArray(answer)
    ? answer.map(String).join(", ")
    : ["string", "number", "boolean"].includes(typeof answer)
      ? String(answer).trim()
      : "";
  if (!text) return null;
  // Already a date; reading it as a moment could move it to the day before.
  if (to.type === "date" && /^\d{4}-\d\d-\d\d$/.test(text)) return text;
  return convertValue(
    text,
    to.type === "multiSelect" ? { ...AS_TEXT, type: "multiSelect" } : AS_TEXT,
    to,
  );
}

export type Plan = {
  title: string;
  icon: string | null;
  properties: Property[];
  rows: { title: string; values: Record<string, Value> }[];
};

export const readIcon = (value: unknown): string | null => {
  const icon = words(value, 16);
  return /^\p{Extended_Pictographic}/u.test(icon) && !/\s/.test(icon) ? icon : null;
};

/** The types a person or a model can fill in. */
export const FILLABLE = PROPERTY_TYPES.filter((type) => type !== "created" && type !== "edited");

/** What a model proposed as a database, checked, or null. */
export function readPlan(answer: string): Plan | null {
  const plan = readJson(answer);
  if (!isRecord(plan) || !Array.isArray(plan.properties)) return null;
  const names = new Set([TITLE.name.toLowerCase()]);
  const properties: Property[] = [];
  for (const each of plan.properties.slice(0, 12)) {
    const name = isRecord(each) ? words(each.name, 60) : "";
    if (!isRecord(each) || !name || names.has(name.toLowerCase())) continue;
    names.add(name.toLowerCase());
    const type = (FILLABLE as string[]).includes(String(each.type))
      ? (each.type as PropertyType)
      : "text";
    const property: Property = { id: crypto.randomUUID(), name, type };
    if (type === "select" || type === "multiSelect" || type === "status") {
      property.options = [];
      const options = Array.isArray(each.options) ? each.options : [];
      for (const option of new Set(options.map((option) => words(option, 60)).filter(Boolean))) {
        property.options.push(newOption(option, property.options));
      }
    }
    properties.push(property);
  }
  const rows = (Array.isArray(plan.rows) ? plan.rows : [])
    .filter(isRecord)
    .slice(0, 50)
    .flatMap((row) => {
      const title = words(row[TITLE.name], 200);
      const values: Record<string, Value> = {};
      for (const property of properties) {
        const value = toValue(row[property.name], property);
        if (value !== null) values[property.id] = value;
      }
      return title || Object.keys(values).length > 0 ? [{ title, values }] : [];
    });
  return { title: words(plan.title, 120), icon: readIcon(plan.icon), properties, rows };
}
