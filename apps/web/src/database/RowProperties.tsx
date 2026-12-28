import { Plus } from "lucide-react";
import { useState } from "react";
import { usePage } from "../store/app";
import type { PageId, Property } from "../store/types";
import { NewProperty, PropertyMenu } from "./PropertyMenu";
import { TYPE_ICONS, ValueCell } from "./Value";

/** The values of a row, on the row's own page. */
export default function RowProperties({ id, canEdit }: { id: PageId; canEdit: boolean }) {
  const databaseId = usePage(id, (page) => page.parentId) ?? "";
  const properties = usePage(databaseId, (page) => page.database?.properties);
  const [adding, setAdding] = useState<Element | null>(null);
  const [menu, setMenu] = useState<{ property: Property; anchor: Element } | null>(null);
  if (!properties) return null;
  return (
    <div className="row-properties">
      {properties.map((property) => {
        const Icon = TYPE_ICONS[property.type];
        return (
          <div key={property.id} className="row-property">
            <button
              type="button"
              disabled={!canEdit}
              onClick={(event) => setMenu({ property, anchor: event.currentTarget })}
            >
              <Icon aria-hidden="true" size={16} />
              <span>{property.name}</span>
            </button>
            <ValueCell
              rowId={id}
              databaseId={databaseId}
              property={property}
              canEdit={canEdit}
              placeholder="Empty"
            />
          </div>
        );
      })}
      {canEdit && (
        <button
          type="button"
          className="row-property-add"
          onClick={(event) => setAdding(event.currentTarget)}
        >
          <Plus aria-hidden="true" size={16} />
          Add a property
        </button>
      )}
      {adding && (
        <NewProperty databaseId={databaseId} anchor={adding} onClose={() => setAdding(null)} />
      )}
      {menu && (
        <PropertyMenu
          databaseId={databaseId}
          property={menu.property}
          anchor={menu.anchor}
          onClose={() => setMenu(null)}
        />
      )}
    </div>
  );
}
