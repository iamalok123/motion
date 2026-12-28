import type { ReactNode } from "react";

/** Filled icons drawn for Motion. Outlined ones come from Lucide. */
function Filled({ size = 20, children }: { size?: number; children: ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
      {children}
    </svg>
  );
}
type Props = { size?: number };

export const HomeFill = (props: Props) => (
  <Filled {...props}>
    <path d="M9.1 2.9 2.7 8.3c-.7.6-.3 1.7.6 1.7h.7v5.6c0 .8.6 1.4 1.4 1.4h2.4c.4 0 .7-.3.7-.7V13c0-.6.4-1 1-1h1c.6 0 1 .4 1 1v3.3c0 .4.3.7.7.7h2.4c.8 0 1.4-.6 1.4-1.4V10h.7c.9 0 1.3-1.1.6-1.7L10.9 2.9a1.4 1.4 0 0 0-1.8 0Z" />
  </Filled>
);
export const ChatFill = (props: Props) => (
  <Filled {...props}>
    <path d="M10 3c4.3 0 7.5 2.8 7.5 6.4s-3.2 6.4-7.5 6.4c-.7 0-1.4-.1-2-.2-1 .8-2.3 1.3-3.8 1.4-.5 0-.7-.5-.4-.9.5-.6.9-1.3 1-2.1-1.4-1.2-2.3-2.8-2.3-4.6C2.5 5.8 5.7 3 10 3Z" />
  </Filled>
);
export const SmileFill = (props: Props) => (
  <Filled {...props}>
    <path
      fillRule="evenodd"
      d="M10 2.2a7.8 7.8 0 1 0 0 15.6 7.8 7.8 0 0 0 0-15.6ZM7.3 6.6a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4Zm5.4 0a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4ZM5.9 11.2h8.2c.2 0 .4.2.3.5-.4 2-2.2 3.5-4.4 3.5s-4-1.5-4.4-3.5c0-.3.1-.5.3-.5Z"
    />
  </Filled>
);
export const PhotoFill = (props: Props) => (
  <Filled {...props}>
    <path
      fillRule="evenodd"
      d="M4.4 3.5h11.2c1.1 0 1.9.8 1.9 1.9v9.2c0 1.1-.8 1.9-1.9 1.9H4.4a1.9 1.9 0 0 1-1.9-1.9V5.4c0-1.1.8-1.9 1.9-1.9ZM4 13.6v.9c0 .3.2.5.5.5h11c.3 0 .5-.2.5-.5v-1.7l-3-3a.8.8 0 0 0-1.1 0l-3 3-1.2-1.2a.8.8 0 0 0-1.1 0L4 13.6ZM7 6.2a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6Z"
    />
  </Filled>
);
export const CommentFill = (props: Props) => (
  <Filled {...props}>
    <path
      fillRule="evenodd"
      d="M4.4 3h11.2c1.1 0 1.9.8 1.9 1.9v7.2c0 1.1-.8 1.9-1.9 1.9H9.7l-3 2.7c-.5.4-1.2.1-1.2-.5V14H4.4a1.9 1.9 0 0 1-1.9-1.9V4.9C2.5 3.8 3.3 3 4.4 3Zm1.8 3.3a.7.7 0 0 0 0 1.4h7.6a.7.7 0 0 0 0-1.4H6.2Zm0 3a.7.7 0 0 0 0 1.4h5a.7.7 0 0 0 0-1.4h-5Z"
    />
  </Filled>
);

export const SparkFill = (props: Props) => (
  <Filled {...props}>
    <path d="M8.6 3.2c.2-.6 1-.6 1.2 0l1 3.1c.3 1 1.1 1.8 2.1 2.1l3.1 1c.6.2.6 1 0 1.2l-3.1 1c-1 .3-1.8 1.1-2.1 2.1l-1 3.1c-.2.6-1 .6-1.2 0l-1-3.1c-.3-1-1.1-1.8-2.1-2.1l-3.1-1c-.6-.2-.6-1 0-1.2l3.1-1c1-.3 1.8-1.1 2.1-2.1l1-3.1ZM15.7 2.3c.1-.4.6-.4.7 0l.3 1c.1.3.3.5.6.6l1 .3c.4.1.4.6 0 .7l-1 .3c-.3.1-.5.3-.6.6l-.3 1c-.1.4-.6.4-.7 0l-.3-1a.9.9 0 0 0-.6-.6l-1-.3c-.4-.1-.4-.6 0-.7l1-.3c.3-.1.5-.3.6-.6l.3-1Z" />
  </Filled>
);
