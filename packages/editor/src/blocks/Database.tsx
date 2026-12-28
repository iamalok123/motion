import { createReactBlockSpec } from "@blocknote/react";
import { useHost } from "../host";

function LinkedDatabase({ id }: { id: string }) {
  const host = useHost();
  if (!host) return <p>Database</p>;
  const { Database } = host;
  return (
    // Its fields and menus are not part of the text around it.
    <div className="motion-database" contentEditable={false}>
      <Database id={id} />
    </div>
  );
}

/** Shows a database inside a page. The database itself is a page of its own. */
export const createDatabaseBlockSpec = createReactBlockSpec(
  { type: "database", propSchema: { database: { default: "" } }, content: "none" },
  {
    meta: { selectable: false },
    render: ({ block }) => <LinkedDatabase id={block.props.database} />,
    toExternalHTML: () => <p>Database</p>,
  },
);
