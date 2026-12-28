import { defaultProps } from "@blocknote/core";
import { createReactBlockSpec } from "@blocknote/react";

export const createCalloutBlockSpec = createReactBlockSpec(
  {
    type: "callout",
    propSchema: {
      icon: { default: "💡" },
      textColor: defaultProps.textColor,
      backgroundColor: defaultProps.backgroundColor,
    },
    content: "inline",
  },
  {
    render: ({ block, contentRef }) => (
      <div className="motion-callout">
        <span className="motion-callout-icon" contentEditable={false} aria-hidden="true">
          {block.props.icon}
        </span>
        <div className="motion-callout-text" ref={contentRef} />
      </div>
    ),
  },
);
