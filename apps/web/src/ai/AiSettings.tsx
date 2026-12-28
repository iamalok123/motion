import { ExternalLink, X } from "lucide-react";
import { useState } from "react";
import { Dialog } from "../shell/Panel";
import { say } from "../shell/toast";
import { setUi } from "../store/ui";
import { AiError, listModels } from "./client";
import { SERVICE_IDS, SERVICES, type ServiceId } from "./services";
import { removeKey, saveKey, useAi } from "./settings";
import "./ai.css";

const close = () => setUi({ isAiSetUpOpen: false });

function Service({ id }: { id: ServiceId }) {
  const { name, maker, keyPage, notice } = SERVICES[id];
  const isAdded = useAi((ai) => !!ai.keys[id]);
  const count = useAi((ai) => ai.models[id]?.length ?? 0);
  const [key, setKey] = useState("");
  const [state, setState] = useState<{ isBusy?: boolean; problem?: string }>({});

  const save = async () => {
    const wanted = key.trim();
    if (!wanted || state.isBusy) return;
    setState({ isBusy: true });
    try {
      const models = await listModels(id, wanted);
      if (models.length === 0) throw new AiError("other", "This key has no model Motion can use.");
      saveKey(id, wanted, models);
      setKey("");
      setState({});
      say(`${name} is ready`);
    } catch (error) {
      setState({
        problem: error instanceof AiError ? error.message : "The key could not be kept here.",
      });
    }
  };

  return (
    <section className="service" aria-label={name}>
      <header>
        <h3>{name}</h3>
        {maker !== name && <span className="service-maker">by {maker}</span>}
        <span className="service-tag">Free, no card</span>
      </header>
      <p>{notice}</p>
      {isAdded ? (
        <div className="service-row">
          <span className="service-ready">
            Ready · {count} {count === 1 ? "model" : "models"}
          </span>
          <button type="button" className="text-button" onClick={() => removeKey(id)}>
            Remove key
          </button>
        </div>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <a className="service-link" href={keyPage} target="_blank" rel="noreferrer noopener">
            Get a free key
            <ExternalLink aria-hidden="true" size={14} />
          </a>
          <div className="service-row">
            <input
              className="field"
              type="password"
              autoComplete="off"
              spellCheck={false}
              placeholder="Paste the key here"
              aria-label={`${name} key`}
              aria-invalid={!!state.problem}
              value={key}
              onChange={(event) => {
                setKey(event.target.value);
                setState({});
              }}
            />
            <button type="submit" className="main-button" disabled={!key.trim() || state.isBusy}>
              {state.isBusy ? "Checking…" : "Add"}
            </button>
          </div>
          {state.problem && (
            <p role="alert" className="service-problem">
              {state.problem}
            </p>
          )}
        </form>
      )}
    </section>
  );
}

/** Where keys are added and removed. */
export function AiSettings() {
  return (
    <Dialog label="AI settings" className="ai-settings" onClose={close}>
      <header>
        <h2>AI settings</h2>
        <button type="button" className="icon-button" aria-label="Close" onClick={close}>
          <X aria-hidden="true" size={18} />
        </button>
      </header>
      <p>
        Motion asks these services with your own key. The key stays in this browser and is not part
        of an export. Nothing is sent until you ask, and only the text that is needed.
      </p>
      {SERVICE_IDS.map((id) => (
        <Service key={id} id={id} />
      ))}
      <p className="ai-settings-note">
        To keep a page out of every question, turn on “Hide from AI” in its ••• menu.
      </p>
    </Dialog>
  );
}
