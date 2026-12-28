import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  EyeOff,
  ListFilter,
  Repeat2,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { later } from "../later";
import { MenuList, moveFocus, Popup, type Anchor, type MenuEntry } from "../shell/Popup";
import {
  PROPERTY_TYPES,
  type PageId,
  type Property,
  type PropertyType,
  type View,
} from "../store/types";
import {
  addProperty,
  changeProperty,
  changeType,
  changeView,
  deleteProperty,
  moveProperty,
  TYPE_NAMES,
} from "./change";
import { newRule } from "./FilterMenu";
import { TITLE } from "./rows";
import { TYPE_ICONS } from "./Value";

const FillWithAi = later(() => import("../ai/FillWithAi").then((part) => part.FillWithAi));

const typeEntries = (run: (type: PropertyType) => void, current?: PropertyType): MenuEntry[] =>
  PROPERTY_TYPES.map((type) => {
    const Icon = TYPE_ICONS[type];
    return {
      label: TYPE_NAMES[type],
      icon: <Icon aria-hidden="true" size={18} />,
      isOn: current === undefined ? undefined : type === current,
      run: () => run(type),
    };
  });

/** Asks what kind of property to add. */
export function NewProperty({
  databaseId,
  anchor,
  onClose,
}: {
  databaseId: PageId;
  anchor: Anchor;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  return (
    <Popup anchor={anchor} align="end" label="New property" className="picker" onClose={onClose}>
      <div onKeyDown={moveFocus}>
        <input
          data-autofocus
          data-row
          className="field"
          placeholder="Property name"
          aria-label="Property name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            addProperty(databaseId, "text", name.trim() || undefined);
            onClose();
          }}
        />
        <div className="picker-list">
          <MenuList
            onClose={onClose}
            entries={[
              { title: "Type" },
              ...typeEntries((type) => {
                addProperty(databaseId, type, name.trim() || undefined);
              }),
            ]}
          />
        </div>
      </div>
    </Popup>
  );
}

export function PropertyMenu({
  databaseId,
  property,
  view,
  anchor,
  onClose,
}: {
  databaseId: PageId;
  property: Property;
  /** Absent on a row's own page, where nothing can be sorted. */
  view?: View;
  anchor: Element;
  onClose: () => void;
}) {
  const [name, setName] = useState(property.name);
  const [isChoosing, setIsChoosing] = useState(false);
  const [isFilling, setIsFilling] = useState(false);
  const canFill =
    view && !(property.id === TITLE.id) && !["created", "edited"].includes(property.type);
  const isTitle = property.id === TITLE.id;
  const done = () => {
    if (!isTitle && name.trim() && name !== property.name) {
      changeProperty(databaseId, property.id, { name: name.trim() });
    }
    onClose();
  };
  const sort = (descending: boolean) =>
    view &&
    changeView(databaseId, view.id, {
      sorts: [
        { by: property.id, descending },
        ...view.sorts.filter((rule) => rule.by !== property.id),
      ],
    });
  const icon = (Icon: typeof ArrowUp) => <Icon aria-hidden="true" size={18} />;

  const main: MenuEntry[] = [
    ...(isTitle
      ? []
      : [
          {
            label: "Change type",
            icon: icon(Repeat2),
            detail: TYPE_NAMES[property.type],
            opens: true,
            run: () => setIsChoosing(true),
          },
          ...(canFill
            ? [
                {
                  label: "Fill with AI",
                  icon: icon(Sparkles),
                  opens: true,
                  run: () => setIsFilling(true),
                },
              ]
            : []),
          "line" as const,
        ]),
    ...(view
      ? [
          {
            label: "Filter",
            icon: icon(ListFilter),
            run: () =>
              changeView(databaseId, view.id, { filters: [...view.filters, newRule(property)] }),
          },
          { label: "Sort ascending", icon: icon(ArrowUp), run: () => sort(false) },
          { label: "Sort descending", icon: icon(ArrowDown), run: () => sort(true) },
        ]
      : []),
    ...(isTitle
      ? []
      : [
          ...(view
            ? [
                "line" as const,
                {
                  label: "Hide in view",
                  icon: icon(EyeOff),
                  run: () =>
                    changeView(databaseId, view.id, { hidden: [...view.hidden, property.id] }),
                },
              ]
            : []),
          {
            label: view?.type === "table" ? "Move left" : "Move up",
            icon: icon(ArrowLeft),
            run: () => moveProperty(databaseId, property.id, -1),
          },
          {
            label: view?.type === "table" ? "Move right" : "Move down",
            icon: icon(ArrowRight),
            run: () => moveProperty(databaseId, property.id, 1),
          },
          "line" as const,
          {
            label: "Delete property",
            icon: icon(Trash2),
            isDanger: true,
            run: () => deleteProperty(databaseId, property.id),
          },
        ]),
  ];

  if (isFilling) {
    return (
      <Popup anchor={anchor} label="Fill with AI" className="fill-ai" onClose={done}>
        <FillWithAi databaseId={databaseId} property={property} onClose={onClose} />
      </Popup>
    );
  }
  return (
    <Popup anchor={anchor} label={property.name} className="property-menu" onClose={done}>
      {!isTitle && !isChoosing && (
        <input
          className="field"
          aria-label="Property name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => event.key === "Enter" && done()}
        />
      )}
      <MenuList
        onClose={done}
        entries={
          isChoosing
            ? [
                { title: "Change type" },
                ...typeEntries((type) => {
                  if (type !== property.type) changeType(databaseId, property, type);
                }, property.type),
              ]
            : main
        }
      />
    </Popup>
  );
}
