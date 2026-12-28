import { MessageCircle, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { PageId } from "../store/types";
import { setUi } from "../store/ui";
import { Answer, Sources } from "./Answer";
import { again, openChat, send, stop, useChats } from "./chats";
import { ModelPicker } from "./ModelPicker";
import "./ai.css";

/** Answers what was typed into the search from the person's pages. */
export function SearchAnswer({
  question,
  onOpen,
}: {
  question: string;
  onOpen: (id: PageId) => void;
}) {
  const [id, setId] = useState<string | null>(null);
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    setId(send(question, { pageId: null, look: "all" }).id);
  }, [question]);
  const answering = useChats((chats) => (id ? chats.answering[id] : undefined));
  const message = useChats((chats) => {
    const last = chats.list.find((chat) => chat.id === id)?.messages.at(-1);
    return last?.role === "assistant" ? last : undefined;
  });
  const isAnswering = answering !== undefined;
  const text = answering ?? message?.text ?? "";
  return (
    <div className="search-answer">
      <h3>{question}</h3>
      <div aria-live="polite" aria-busy={isAnswering}>
        {text ? (
          <Answer text={text} sources={message?.sources} onOpen={onOpen} />
        ) : (
          isAnswering && <p className="ask-ai-wait">Looking through your pages…</p>
        )}
      </div>
      {message?.problem && !isAnswering && (
        <p role="alert" className="chat-problem">
          {message.problem}
        </p>
      )}
      {message && !isAnswering && <Sources message={message} onOpen={onOpen} />}
      <div className="search-answer-foot">
        <ModelPicker onChoose={() => id && !isAnswering && void again(id)} />
        <span className="space" />
        {isAnswering && id ? (
          <button type="button" className="text-button" onClick={() => stop(id)}>
            Stop
          </button>
        ) : (
          id && (
            <>
              <button type="button" className="text-button" onClick={() => void again(id)}>
                <RotateCcw aria-hidden="true" size={15} />
                Try again
              </button>
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  openChat(id);
                  setUi({ panel: "ai" });
                }}
              >
                <MessageCircle aria-hidden="true" size={15} />
                Continue in chat
              </button>
            </>
          )
        )}
      </div>
    </div>
  );
}
