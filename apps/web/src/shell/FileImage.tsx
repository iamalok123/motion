import { useEffect, useState, type ComponentProps } from "react";
import { fileUrl } from "../store/files";

export function FileImage({ link, ...image }: { link: string } & ComponentProps<"img">) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let isCurrent = true;
    void fileUrl(link).then((found) => {
      if (isCurrent) setUrl(found);
    });
    return () => {
      isCurrent = false;
    };
  }, [link]);
  return <img draggable={false} {...image} src={url ?? undefined} hidden={!url} />;
}
