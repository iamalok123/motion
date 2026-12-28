import { repo } from "./app";

/** The largest file every planned storage service accepts. */
const MAX_BYTES = 10 * 1024 * 1024;

const urls = new Map<string, Promise<string | null>>();

/** Keeps the original, unchanged, on the device. Returns a link such as "file:<id>". */
export async function keepFile(file: File): Promise<string> {
  if (file.size > MAX_BYTES) throw new Error("Files can be up to 10 MB.");
  const id = crypto.randomUUID();
  await repo.putFile({ id, blob: file, name: file.name });
  return `file:${id}`;
}

export const isKeptFile = (link: string) => link.startsWith("file:");

/** An address the browser can show. Each file gets one, which stays until the app closes. */
export function fileUrl(link: string): Promise<string | null> {
  const known = urls.get(link);
  if (known) return known;
  const url = repo
    .getFile(link.slice(5))
    .then((file) => (file ? URL.createObjectURL(file.blob) : null));
  urls.set(link, url);
  // A file that is not here yet may arrive later.
  void url.then((found) => found ?? urls.delete(link)).catch(() => urls.delete(link));
  return url;
}

/** Shown for an image that was added on another device, until files are synced as well. */
export const ELSEWHERE = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="96"><rect width="640" height="96" rx="8" fill="#8883"/><text x="320" y="53" text-anchor="middle" font-family="system-ui, sans-serif" font-size="15" fill="#888">This image is on the device where it was added</text></svg>',
)}`;

export const pickImage = (onPick: (file: File) => void) => pickFile(onPick, "image/*");

/** `accept` says which files can be chosen. Without it, all. */
export function pickFile(onPick: (file: File) => void, accept = ""): void {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = accept;
  input.onchange = () => {
    const file = input.files?.[0];
    if (file) onPick(file);
  };
  input.click();
}
