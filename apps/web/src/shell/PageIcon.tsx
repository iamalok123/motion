import { File, FileText, Table2 } from "lucide-react";
import { usePage } from "../store/app";
import type { PageId } from "../store/types";
import { FileImage } from "./FileImage";

/** The page's own icon, or a sheet of paper: with lines once something is written on it. */
export function PageIcon({ id, size = 18 }: { id: PageId; size?: number }) {
  const icon = usePage(id, (page) => page.icon);
  const kind = usePage(id, (page) => (page.database ? "database" : page.text ? "text" : "empty"));
  if (icon?.startsWith("file:")) {
    return (
      <FileImage
        link={icon}
        alt=""
        className="page-icon-image"
        style={{ width: size, height: size }}
      />
    );
  }
  if (icon) {
    return (
      <span
        className="page-emoji"
        style={{ fontSize: size * 0.86, width: size }}
        aria-hidden="true"
      >
        {icon}
      </span>
    );
  }
  const Icon = kind === "database" ? Table2 : kind === "text" ? FileText : File;
  return <Icon aria-hidden="true" size={size} />;
}
