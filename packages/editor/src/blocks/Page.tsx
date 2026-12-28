import { createReactBlockSpec } from "@blocknote/react";
import type { MouseEvent } from "react";
import { useHost } from "../host";

function PageLink({ page }: { page: string }) {
  const host = useHost();
  if (!host) return <p className="motion-page-link">Page</p>;
  const { PageName } = host;
  const open = (event: MouseEvent) => {
    event.preventDefault();
    host.openPage(page, event.ctrlKey || event.metaKey || event.button === 1);
  };
  return (
    <a
      className="motion-page-link"
      href={host.pageAddress(page)}
      draggable={false}
      onClick={open}
      onAuxClick={(event) => event.button === 1 && open(event)}
    >
      <PageName id={page} />
    </a>
  );
}

/** A link to a page, on a line of its own. */
export const createPageBlockSpec = createReactBlockSpec(
  { type: "page", propSchema: { page: { default: "" } }, content: "none" },
  {
    meta: { selectable: true },
    render: ({ block }) => <PageLink page={block.props.page} />,
    toExternalHTML: () => <p>Page</p>,
  },
);
