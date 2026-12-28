import { ChevronDown, Plus } from "lucide-react";
import { useState } from "react";
import { Menu, type MenuEntry } from "../shell/Popup";
import { setUi } from "../store/ui";
import { modelOf, SERVICES } from "./services";
import { allChoices, choose, useChoice } from "./settings";

/** Shows the model that answers, and lets the person take another one. */
export function ModelPicker({ onChoose }: { onChoose?: () => void }) {
  const choice = useChoice();
  const [anchor, setAnchor] = useState<Element | null>(null);
  if (!choice) return null;
  const all = allChoices();
  const entries: MenuEntry[] = all.flatMap((each, i) => {
    const { name } = SERVICES[each.service];
    const row: MenuEntry = {
      label: each.name,
      detail: each.note,
      isOn: each.choice === choice,
      run: () => {
        if (each.choice === choice) return;
        choose(each.choice);
        onChoose?.();
      },
    };
    const isFirst = all[i - 1]?.service !== each.service;
    return isFirst ? [{ title: `${name} · free plan` }, row] : [row];
  });
  return (
    <>
      <button
        type="button"
        className="ai-choice"
        aria-label={`Model: ${modelOf(choice).name}`}
        aria-haspopup="menu"
        onClick={(event) => setAnchor(event.currentTarget)}
      >
        <span>{modelOf(choice).name}</span>
        <ChevronDown aria-hidden="true" size={14} />
      </button>
      {anchor && (
        <Menu
          anchor={anchor}
          side="above"
          label="Model"
          className="model-menu"
          onClose={() => setAnchor(null)}
          entries={[
            ...entries,
            "line",
            {
              label: "Add or remove services",
              icon: <Plus aria-hidden="true" size={16} />,
              run: () => setUi({ isAiSetUpOpen: true }),
            },
          ]}
        />
      )}
    </>
  );
}
