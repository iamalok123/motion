import type { Json } from "./fields";
import { LIMITS, type Change } from "./protocol";

const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const KEY = /^(page|comment):/;
/** Such as "title" or "database/views/<id>/name". */
const ADDRESS = /^[\w.#-]{1,64}(\/[\w.#-]{1,64}){0,8}$/;
const RESERVED = /(^|\/)(__proto__|constructor|prototype)(\/|$)/;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: Json) => typeof value === "string";
const isTextOrNull = (value: Json) => value === null || isText(value);
const isNumber = (value: Json) => typeof value === "number";
const isNumberOrNull = (value: Json) => value === null || isNumber(value);
const isIdOrNull = (value: Json) => value === null || isId(value);

/** Values every device relies on. The app fills in what is missing, but not what is wrong. */
const KINDS: Record<string, (value: Json) => boolean> = {
  parentId: isIdOrNull,
  pageId: (value) => isId(value),
  position: isText,
  title: isText,
  body: isText,
  icon: isTextOrNull,
  cover: isTextOrNull,
  favourite: isTextOrNull,
  createdAt: isNumber,
  updatedAt: isNumber,
  trashedAt: isNumberOrNull,
};

export const isId = (value: unknown): value is string =>
  typeof value === "string" && ID.test(value);

const isAddress = (value: unknown): value is string =>
  typeof value === "string" && ADDRESS.test(value) && !RESERVED.test(value);

export function isGoodChange(change: unknown): change is Change {
  if (!isObject(change) || typeof change.key !== "string") return false;
  const { key, patch } = change;
  if (!KEY.test(key) || !isId(key.slice(key.indexOf(":") + 1))) return false;
  if (change.isGone === true) return true;
  if (!isObject(patch) || !isObject(patch.set) || !Array.isArray(patch.unset)) return false;
  const values = Object.entries(patch.set as Record<string, Json>);
  return (
    patch.unset.every((address) => isAddress(address) && !(address in KINDS)) &&
    values.every(
      ([address, value]) =>
        isAddress(address) &&
        (KINDS[address]?.(value) ?? true) &&
        (JSON.stringify(value) ?? "").length <= LIMITS.value,
    )
  );
}
