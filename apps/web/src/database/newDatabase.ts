import { workspace } from "../store/app";
import type { PageId, View } from "../store/types";
import { addRow, newProperty, newView } from "./change";

/** Makes a small database to start from: a few empty rows and the properties its view needs. */
export function newDatabase(parentId: PageId | null, look: View["type"] = "table"): PageId {
  const properties =
    look === "board"
      ? [newProperty("status", "Status")]
      : look === "list"
        ? [newProperty("created", "Created time")]
        : [newProperty("multiSelect", "Tags"), newProperty("date", "Date")];
  const database = { properties, views: [] };
  const id = workspace.create({
    parentId,
    database: { ...database, views: [newView(look, database)] },
  });
  const status = properties[0]?.options;
  for (let i = 0; i < 3; i++) {
    const option = look === "board" ? status?.[i] : undefined;
    const property = properties[0];
    addRow(id, option && property ? { values: { [property.id]: option.id } } : {});
  }
  return id;
}
