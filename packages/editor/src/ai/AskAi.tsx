import {
  ArrowUp,
  Check,
  ChevronLeft,
  Copy,
  CornerDownLeft,
  RotateCcw,
  Sparkles,
  Square,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { insertBlock, startUndoStep } from "../commands";
import type { AiRequest, EditorAi, EditorHost } from "../host";
import type { MotionEditorInstance, MotionPartialBlock } from "../schema";
import { MenuList, moveFocus, Popup, type MenuEntry } from "../ui/Popup";
import { applyAnswer, type Target } from "./apply";
import { BlocksText } from "./BlocksText";
import { commandsFor, type Command } from "./commands";
import { blocksForAi, markdownToBlocks } from "./markdown";

type Run = {
  request: AiRequest;
  text: string;
  state: "writing" | "done" | "problem";
  problem?: string;
  needsSetUp?: boolean;
};

const REDRAW = 60;
/** These say something about the text, so they should not take its place. */
const BESIDE: readonly string[] = ["explain", "summarize", "actions", "quiz", "explainCode"];

const icon = (Icon: typeof Copy) => <Icon aria-hidden="true" size={18} />;

const messageOf = (error: unknown) => {
  const { name, message, needsSetUp } = error as Error & { needsSetUp?: boolean };
  return name === "AiError"
    ? { problem: message, needsSetUp }
    : { problem: "This did not work. Try again." };
};

/** The window where a person asks AI to write, and decides what happens with the answer. */
export function AskAi({
  editor,
  host,
  ai,
  target,
  anchor,
  first,
  onClose,
}: {
  editor: MotionEditorInstance;
  host: EditorHost;
  ai: EditorAi;
  target: Target;
  anchor: DOMRect;
  /** A command that was already chosen in another menu. */
  first?: Command;
  onClose: () => void;
}) {
  const [words, setWords] = useState("");
  const [command, setCommand] = useState<Command | null>(
    first && (first.options || first.hint) ? first : null,
  );
  const [run, setRun] = useState<Run | null>(null);
  const [isLeaving, setIsLeaving] = useState(false);
  const stop = useRef<AbortController | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const answer = useRef<HTMLDivElement>(null);
  const [page] = useState(() => blocksForAi(editor.document, host.pageTitle));
  const isReady = ai.isReady();

  useEffect(() => () => stop.current?.abort(), []);
  const text = run?.text ?? "";
  const blocks = useMemo(() => markdownToBlocks(text), [text]);
  const isWriting = run?.state === "writing";
  useEffect(() => {
    // The newest words stay in view while they arrive.
    if (isWriting) answer.current?.scrollTo(0, answer.current.scrollHeight);
  }, [blocks, isWriting]);
  useEffect(() => {
    if (!isWriting && !isLeaving) field.current?.focus({ preventScroll: true });
  }, [isWriting, isLeaving, command]);

  const begin = () => {
    stop.current?.abort();
    stop.current = new AbortController();
    setWords("");
    setIsLeaving(false);
    return stop.current.signal;
  };

  const write = async (request: AiRequest) => {
    const signal = begin();
    let text = "";
    let shownAt = 0;
    setRun({ request, text, state: "writing" });
    try {
      for await (const piece of ai.write(request, signal)) {
        text += piece;
        if (Date.now() - shownAt < REDRAW) continue;
        shownAt = Date.now();
        setRun({ request, text, state: "writing" });
      }
      setRun({ request, text, state: "done" });
    } catch (error) {
      // Stopping keeps what is there; a new request or closing has its own signal.
      if (stop.current?.signal !== signal) return;
      if (signal.aborted) setRun(text ? { request, text, state: "done" } : null);
      else setRun({ request, text, state: "problem", ...messageOf(error) });
    }
  };

  const build = async (description: string) => {
    const signal = begin();
    const request: AiRequest = { task: "ask", ask: description };
    setRun({ request, text: "", state: "writing" });
    try {
      const id = await ai.createDatabase(description, signal);
      if (signal.aborted) return;
      startUndoStep(editor);
      const last = editor.getBlock(target.ids.at(-1) ?? "");
      if (last) editor.setTextCursorPosition(last, "end");
      insertBlock(editor, { type: "database", props: { database: id } } as MotionPartialBlock);
      onClose();
    } catch (error) {
      if (stop.current?.signal !== signal) return;
      if (signal.aborted) setRun(null);
      else setRun({ request, text: "", state: "problem", ...messageOf(error) });
    }
  };

  const start = (chosen: Command, ask?: string) => {
    if (chosen.task === "database") {
      if (ask) void build(ask);
      return;
    }
    const about = target.image
      ? { image: target.image }
      : target.text
        ? { text: target.text }
        : { page };
    void write({ task: chosen.task, ...(ask && { ask }), ...about });
  };

  const choose = (chosen: Command) => {
    if (chosen.options || chosen.hint) {
      setWords("");
      setCommand(chosen);
    } else start(chosen);
  };

  const [startFirst] = useState(() => () => {
    if (first && !first.options && !first.hint && isReady) start(first);
  });
  useEffect(() => startFirst(), [startFirst]);

  const put = (how: "replace" | "below") => {
    applyAnswer(editor, target, text, how);
    onClose();
  };

  const leave = () => {
    if (isWriting) stop.current?.abort();
    else if (text && !isLeaving) setIsLeaving(true);
    else onClose();
  };

  const wanted = words.trim();
  const isAnswered = run !== null && !isWriting && text !== "";

  const canReplace = target.canReplace && target.text !== "";
  const isBeside = run !== null && BESIDE.includes(run.request.task);
  const replace: MenuEntry[] = canReplace
    ? [{ label: "Replace", icon: icon(Check), run: () => put("replace") }]
    : [];
  const below: MenuEntry = {
    label: target.text || target.image ? "Insert below" : "Insert",
    icon: icon(CornerDownLeft),
    run: () => put("below"),
  };
  const copy = () =>
    void navigator.clipboard.writeText(text).then(
      () => host.say("Copied the answer"),
      () => host.say("The browser did not allow copying"),
    );
  const answers: MenuEntry[] = [
    ...(isBeside ? [below, ...replace] : [...replace, below]),
    { label: "Copy", icon: icon(Copy), run: copy },
    {
      label: "Try again",
      icon: icon(RotateCcw),
      run: () => run && void write(run.request),
    },
    { label: "Discard", icon: icon(X), isDanger: true, run: onClose },
  ];

  const options = (command?.options ?? []).filter((option) =>
    option.toLowerCase().includes(wanted.toLowerCase()),
  );
  const commands = commandsFor(target, page !== "").filter(({ label }) =>
    label.toLowerCase().includes(wanted.toLowerCase()),
  );
  const choices: MenuEntry[] = command
    ? options.map((option) => ({ label: option, run: () => start(command, option) }))
    : commands.map((each) => ({
        label: each.label,
        icon: icon(each.icon),
        opens: !!(each.options ?? each.hint),
        run: () => choose(each),
      }));

  const submit = () => {
    if (isAnswered) {
      if (wanted) void write({ task: "change", ask: wanted, text });
      else put(canReplace && !isBeside ? "replace" : "below");
    } else if (command) {
      if (command.options) start(command, options[0] ?? wanted);
      else if (wanted) start(command, wanted);
    } else if (wanted) {
      const [only] = commands;
      // The words of a command mean that command. Anything else is a request.
      if (only && commands.length === 1) choose(only);
      else start({ label: "", icon: Sparkles, task: "ask" }, wanted);
    }
  };

  const hint = isAnswered
    ? "Tell AI what to change…"
    : (command?.hint ??
      (command
        ? command.task === "tone"
          ? "Choose or type a tone…"
          : "Choose or type a language…"
        : target.kind === "image"
          ? "Ask about this image…"
          : target.text
            ? "Ask AI to change or explain this…"
            : "Ask AI to write anything…"));

  return (
    <Popup anchor={anchor} label="Ask AI" className="ask-ai" onClose={leave}>
      {/* What this is about stays marked, as the browser's own mark is gone by now. */}
      {target.text && (
        <style>
          {`${target.ids.map((id) => `.motion-editor .bn-block-outer[data-id="${CSS.escape(id)}"] > .bn-block`).join()} { background-color: var(--motion-selected); }`}
        </style>
      )}
      {!isReady ? (
        <div className="ask-ai-setup">
          <p>
            <b>AI needs a key first.</b> Getting one from Google is free, needs no card and takes
            about two minutes.
          </p>
          <button
            type="button"
            className="main-button"
            data-autofocus
            onClick={() => {
              onClose();
              ai.setUp();
            }}
          >
            Set up AI
          </button>
        </div>
      ) : (
        <div onKeyDown={moveFocus}>
          {run && (text || isWriting) && (
            <div
              ref={answer}
              className="ask-ai-answer"
              aria-live="polite"
              aria-busy={isWriting}
              tabIndex={0}
            >
              {text ? <BlocksText blocks={blocks} /> : <p className="ask-ai-wait">Thinking…</p>}
            </div>
          )}
          {run?.state === "problem" && (
            <div role="alert" className="ask-ai-problem">
              <p>{run.problem}</p>
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  if (run.needsSetUp) {
                    onClose();
                    ai.setUp();
                  } else if (command?.task === "database" && run.request.ask) {
                    void build(run.request.ask);
                  } else void write(run.request);
                }}
              >
                {run.needsSetUp ? "Open AI settings" : "Try again"}
              </button>
            </div>
          )}
          {isWriting ? (
            <div className="ask-ai-bar">
              <Sparkles aria-hidden="true" size={18} className="ask-ai-spark" />
              <span className="menu-label">AI is writing</span>
              <button
                type="button"
                className="text-button"
                autoFocus
                onClick={() => stop.current?.abort()}
              >
                <Square aria-hidden="true" size={12} fill="currentColor" />
                Stop
              </button>
            </div>
          ) : isLeaving ? (
            <div className="ask-ai-bar" role="alertdialog" aria-label="Discard the answer?">
              <span className="menu-label">Discard the answer?</span>
              <button type="button" className="text-button" onClick={() => setIsLeaving(false)}>
                Keep
              </button>
              <button type="button" className="danger-button" autoFocus onClick={onClose}>
                Discard
              </button>
            </div>
          ) : (
            <form
              className="ask-ai-bar"
              onSubmit={(event) => {
                event.preventDefault();
                submit();
              }}
            >
              {command && !run ? (
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Back"
                  onClick={() => setCommand(null)}
                >
                  <ChevronLeft aria-hidden="true" size={18} />
                </button>
              ) : (
                <Sparkles aria-hidden="true" size={18} className="ask-ai-spark" />
              )}
              <textarea
                ref={field}
                data-autofocus
                data-row
                rows={1}
                aria-label="Ask AI"
                placeholder={hint}
                value={words}
                onChange={(event) => setWords(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing)
                    return;
                  event.preventDefault();
                  submit();
                }}
              />
              <button
                type="submit"
                className="send-button"
                aria-label="Send"
                disabled={!wanted && !isAnswered}
              >
                <ArrowUp aria-hidden="true" size={16} />
              </button>
            </form>
          )}
          {!isWriting && !isLeaving && (isAnswered || !run) && (
            <div className="picker-list">
              {/* Rows that go on inside this window do not close it. */}
              <MenuList entries={isAnswered ? answers : choices} onClose={() => {}} />
            </div>
          )}
          {isAnswered && <p className="ask-ai-note">AI can be wrong. Check what matters.</p>}
        </div>
      )}
    </Popup>
  );
}
