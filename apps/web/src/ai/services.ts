export type ServiceId = "gemini" | "groq";

export type Model = {
  id: string;
  name: string;
  note: string;
  /** How much the model should think before short writing tasks. Not every model takes it. */
  effort?: "minimal" | "low";
};

export type Service = {
  name: string;
  maker: string;
  url: string;
  keyPage: string;
  /** What a person should know before their text goes there. */
  notice: string;
  /** How many characters of notes fit in one question on the free plan. */
  room: number;
  canSee: boolean;
  models: Model[];
  /** Whether models the service adds later are offered too. */
  isOpen: boolean;
};

export const SERVICES: Record<ServiceId, Service> = {
  gemini: {
    name: "Gemini",
    maker: "Google",
    url: "https://generativelanguage.googleapis.com/v1beta/openai",
    keyPage: "https://aistudio.google.com/apikey",
    notice:
      "On the free plan, Google may use what you send to improve its products, and people may read it. Do not send anything secret. You must be 18 or older. In the EEA, Switzerland and the UK, Google asks apps to use its paid plan.",
    room: 60_000,
    canSee: true,
    // Only models of the free plan.
    models: [
      {
        id: "gemini-helium",
        name: "Gemini Helium",
        note: "Best for most things",
        effort: "minimal",
      },
      { id: "gemini-4-hydrogen", name: "Gemini 4 Hydrogen", note: "Long answers", effort: "low" },
      { id: "gemini-3.8-flash", name: "Gemini 3.8 Flash", note: "Careful", effort: "low" },
      {
        id: "gemini-3.5-flash-lite",
        name: "Gemini 3.5 Flash-Lite",
        note: "Light and quick",
        effort: "low",
      },
    ],
    isOpen: false,
  },
  groq: {
    name: "Groq",
    maker: "Groq",
    url: "https://api.groq.com/openai/v1",
    keyPage: "https://console.groq.com/keys",
    notice:
      "A second free choice for when Gemini’s limit is reached. It allows shorter questions and fewer of them. What you ask is sent to Groq.",
    room: 12_000,
    canSee: false,
    models: [
      { id: "openai/gpt-oss-120b", name: "GPT-OSS 120B", note: "Best on Groq", effort: "low" },
      { id: "openai/gpt-oss-20b", name: "GPT-OSS 20B", note: "Very fast", effort: "low" },
    ],
    isOpen: true,
  },
};

export const SERVICE_IDS = Object.keys(SERVICES) as ServiceId[];
export const DEFAULT_CHOICE = "gemini/gemini-helium";

/** "groq/openai/gpt-oss-20b" is Groq's model openai/gpt-oss-20b. */
export function splitChoice(choice: string): { service: ServiceId; model: string } {
  const at = choice.indexOf("/");
  const service = choice.slice(0, at) as ServiceId;
  return service in SERVICES
    ? { service, model: choice.slice(at + 1) }
    : splitChoice(DEFAULT_CHOICE);
}

export function modelOf(choice: string): Model {
  const { service, model } = splitChoice(choice);
  return (
    SERVICES[service].models.find(({ id }) => id === model) ?? {
      id: model,
      name: nameFrom(model),
      note: "",
    }
  );
}

/** "openai/gpt-oss-20b" becomes "Gpt Oss 20b". */
const nameFrom = (id: string) =>
  (id.split("/").at(-1) ?? id)
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
