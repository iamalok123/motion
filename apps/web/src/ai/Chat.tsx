import {
  ArrowUp,
  Copy,
  FilePlus2,
  Files,
  FileText,
  History,
  MessageCircle,
  RotateCcw,
  SquarePen,
  TextCursorInput,
  Trash2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { closePanel, Panel } from "../shell/Panel";
import { Menu } from "../shell/Popup";
import { ago } from "../shell/time";
import { say } from "../shell/toast";
import { titleOf, usePage, workspace } from "../store/app";
import { HOME } from "../store/tabs";
import type { ChatMessage, PageId } from "../store/types";
import { currentPage, isPhone, openPage, setUi, useUi } from "../store/ui";
import { Answer, Sources } from "./Answer";
import { again, deleteChat, loadChats, openChat, send, stop, useChats } from "./chats";
import { isHidden, type Look } from "./context";
import { addToPage, canAddTo, saveAsPage } from "./keep";
import { ModelPicker } from "./ModelPicker";
import { withoutSources } from "./prompts";
import { setLook, useAi, useChoice } from "./settings";
import "./ai.css";

const LOOKS: Record<Look, { label: string; detail: string; icon: typeof Files }> = {
  all: { label: "All pages", detail: "This page, and pages that match", icon: Files },
  page: { label: "This page", detail: "Nothing else", icon: FileText },
  none: { label: "No pages", detail: "Only what the model knows", icon: MessageCircle },
};

function LookPicker() {
  const look = useAi((ai) => ai.look);
  const [anchor, setAnchor] = useState<Element | null>(null);
  const { label, icon: Icon } = LOOKS[look];
  return (
    <>
      <button
        type="button"
        className="ai-choice"
        aria-label={`Looks in: ${label}`}
        aria-haspopup="menu"
        onClick={(event) => setAnchor(event.currentTarget)}
      >
        <Icon aria-hidden="true" size={15} />
        <span>{label}</span>
      </button>
      {anchor && (
        <Menu
          anchor={anchor}
          side="above"
          label="Where to look"
          className="model-menu"
          onClose={() => setAnchor(null)}
          entries={(Object.keys(LOOKS) as Look[]).map((each) => {
            const { label, detail, icon: Icon } = LOOKS[each];
            return {
              label,
              detail,
              icon: <Icon aria-hidden="true" size={18} />,
              isOn: each === look,
              run: () => setLook(each),
            };
          })}
        />
      )}
    </>
  );
}

export function goTo(id: PageId): void {
  if (!workspace.get(id)) return say("This page was deleted");
  openPage(id);
  if (isPhone()) closePanel();
}

function Message({
  message,
  question,
  onAgain,
}: {
  message: ChatMessage;
  question: string;
  /** Only for the last one. */
  onAgain?: () => void;
}) {
  const page = useUi(() => currentPage());
  if (message.role === "user") return <p className="chat-question">{message.text}</p>;
  const button = (label: string, Icon: typeof Copy, run: () => void) => (
    <button type="button" className="icon-button" aria-label={label} title={label} onClick={run}>
      <Icon aria-hidden="true" size={16} />
    </button>
  );
  return (
    <div className="chat-answer">
      {message.text && <Answer text={message.text} sources={message.sources} onOpen={goTo} />}
      {message.problem && (
        <p role="alert" className="chat-problem">
          {message.problem}
        </p>
      )}
      {message.text && <Sources message={message} onOpen={goTo} />}
      <div className="chat-buttons">
        {message.text && (
          <>
            {button(
              "Copy",
              Copy,
              () =>
                void navigator.clipboard.writeText(withoutSources(message.text)).then(
                  () => say("Copied the answer"),
                  () => say("The browser did not allow copying"),
                ),
            )}
            {canAddTo(page) &&
              button("Add to this page", TextCursorInput, () => {
                if (!addToPage(page, message.text)) return say("The answer could not be added");
                say("Added to the end of this page");
                if (isPhone()) closePanel();
              })}
            {button(
              "Save as a new page",
              FilePlus2,
              () =>
                void saveAsPage(question, message.text).then(goTo, () =>
                  say("The page could not be saved"),
                ),
            )}
          </>
        )}
        {onAgain && button("Try again", RotateCcw, onAgain)}
        {message.model && message.text && <small>{message.model}</small>}
      </div>
    </div>
  );
}

function PastChats({ onOpen }: { onOpen: () => void }) {
  const list = useChats((chats) => chats.list);
  return (
    <>
      {list.map((chat) => (
        <div key={chat.id} className="trash-row">
          <button
            type="button"
            className="update"
            onClick={() => {
              openChat(chat.id);
              onOpen();
            }}
          >
            <span className="menu-label">{chat.title}</span>
            <small>{ago(chat.updatedAt)}</small>
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label={`Delete chat: ${chat.title}`}
            title="Delete"
            onClick={() => deleteChat(chat.id)}
          >
            <Trash2 aria-hidden="true" size={16} />
          </button>
        </div>
      ))}
      {list.length === 0 && <p className="panel-empty">Your chats appear here</p>}
    </>
  );
}

function SetUp() {
  return (
    <div className="chat-start">
      <h3>Ask about your notes</h3>
      <p>
        AI can answer from your pages, summarize them and write new ones. It needs a key first: a
        free one from Google takes about two minutes and no card.
      </p>
      <button type="button" className="main-button" onClick={() => setUi({ isAiSetUpOpen: true })}>
        Set up AI
      </button>
    </div>
  );
}

const FOR_PAGE = [
  "Summarize this page",
  "What still has to be done on this page?",
  "Make study questions from this page",
];
const FOR_ALL = ["What did I work on lately?", "Which of my tasks are still open?"];

/** The conversation beside the page. */
export function Chat() {
  const page = useUi(() => currentPage());
  const title = usePage(page, (record) => record.title);
  const isPageHidden = usePage(page, () => isHidden(workspace, page)) ?? false;
  const isReady = useChoice() !== null;
  const look = useAi((ai) => ai.look);
  const id = useChats((chats) => chats.openId);
  const chat = useChats((chats) => chats.list.find((each) => each.id === id));
  const answering = useChats((chats) => (id ? chats.answering[id] : undefined));
  const [isPast, setIsPast] = useState(false);
  const [words, setWords] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const isAnswering = answering !== undefined;
  const messages = chat?.messages ?? [];

  useEffect(() => {
    void loadChats();
  }, []);
  useEffect(() => {
    const list = end.current?.parentElement;
    if (!list) return;
    // Someone who scrolled up to read is left alone.
    const isNear = list.scrollHeight - list.scrollTop - list.clientHeight < 160;
    if (isNear || !answering) list.scrollTop = list.scrollHeight;
  }, [answering, messages.length, id]);

  const ask = (text: string) => {
    if (!text.trim() || isAnswering) return;
    setWords("");
    openChat(send(text.trim(), { chatId: chat?.id, pageId: page === HOME ? null : page }).id);
  };

  const suggestions = [...(page === HOME || isPageHidden ? [] : FOR_PAGE), ...FOR_ALL];
  return (
    <Panel
      title={isPast ? "Past chats" : "AI chat"}
      buttons={
        <span className="chat-tools">
          <button
            type="button"
            className="icon-button"
            aria-label="Past chats"
            aria-pressed={isPast}
            title="Past chats"
            onClick={() => setIsPast(!isPast)}
          >
            <History aria-hidden="true" size={18} />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label="New chat"
            title="New chat"
            onClick={() => {
              openChat(null);
              setIsPast(false);
            }}
          >
            <SquarePen aria-hidden="true" size={18} />
          </button>
        </span>
      }
      foot={
        isReady &&
        !isPast && (
          <form
            className="chat-field"
            onSubmit={(event) => {
              event.preventDefault();
              ask(words);
            }}
          >
            {page !== HOME && look !== "none" && (
              <p className="chat-about">
                {isPageHidden
                  ? "This page is hidden from AI"
                  : `Reads “${titleOf(title)}”${look === "all" ? " and matching pages" : ""}`}
              </p>
            )}
            <textarea
              rows={1}
              autoFocus={!isPhone()}
              aria-label="Ask AI"
              placeholder="Ask anything…"
              value={words}
              onChange={(event) => setWords(event.target.value)}
              onKeyDown={(event) => {
                // On a phone, Enter makes a new line.
                const isTouch = matchMedia("(pointer: coarse)").matches;
                if (event.key !== "Enter" || event.shiftKey || isTouch) return;
                if (event.nativeEvent.isComposing) return;
                event.preventDefault();
                ask(words);
              }}
            />
            <div className="chat-choices">
              <LookPicker />
              <ModelPicker />
              <span className="space" />
              {isAnswering && id ? (
                <button
                  type="button"
                  className="send-button"
                  aria-label="Stop"
                  onClick={() => stop(id)}
                >
                  <span className="stop-shape" />
                </button>
              ) : (
                <button
                  type="submit"
                  className="send-button"
                  aria-label="Send"
                  disabled={!words.trim()}
                >
                  <ArrowUp aria-hidden="true" size={16} />
                </button>
              )}
            </div>
          </form>
        )
      }
    >
      {isPast ? (
        <PastChats onOpen={() => setIsPast(false)} />
      ) : (
        <>
          {messages.map((message, i) => (
            <Message
              key={i}
              message={message}
              question={messages[i - 1]?.text ?? ""}
              onAgain={
                i === messages.length - 1 && !isAnswering && id ? () => void again(id) : undefined
              }
            />
          ))}
          {isAnswering && (
            <div className="chat-answer" aria-live="polite" aria-busy="true">
              {answering ? (
                <Answer text={answering} onOpen={goTo} />
              ) : (
                <p className="ask-ai-wait">Thinking…</p>
              )}
            </div>
          )}
          {/* The app was closed before the answer came. */}
          {!isAnswering && id && messages.at(-1)?.role === "user" && (
            <button type="button" className="suggestion" onClick={() => void again(id)}>
              Answer this now
            </button>
          )}
          {messages.length === 0 &&
            (isReady ? (
              <div className="chat-start">
                <h3>Ask about your notes</h3>
                {suggestions.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    className="suggestion"
                    onClick={() => ask(suggestion)}
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            ) : (
              <SetUp />
            ))}
          <div ref={end} />
        </>
      )}
    </Panel>
  );
}
