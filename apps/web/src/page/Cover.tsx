import { FileImage } from "../shell/FileImage";

/** Motion's own covers. */
export const COVERS = {
  "color:red": "#e4625a",
  "color:orange": "#e0914b",
  "color:yellow": "#e3bf5f",
  "color:green": "#5fa182",
  "color:blue": "#4f8fd0",
  "color:purple": "#9674bb",
  "color:pink": "#cf6d9c",
  "color:gray": "#8b8782",
  "gradient:dawn": "linear-gradient(120deg, #f6c4a5, #e88b9c 45%, #8a6fb8)",
  "gradient:sea": "linear-gradient(120deg, #bfe3df, #5da9c4 50%, #2b5f97)",
  "gradient:leaf": "linear-gradient(120deg, #e6ecc1, #8fbf87 50%, #35735d)",
  "gradient:sand": "linear-gradient(120deg, #f8ead0, #e2b98a 50%, #a8745b)",
  "gradient:night": "linear-gradient(120deg, #3a3f68, #22263f 50%, #101220)",
  "gradient:mist": "linear-gradient(120deg, #eceae7, #c9ccd3 50%, #97a0b0)",
  "gradient:berry": "linear-gradient(120deg, #f4b8d0, #b85d9b 50%, #57337a)",
  "gradient:sun": "linear-gradient(120deg, #fff0a8, #f7b955 50%, #e5674d)",
} as const;

export function Cover({ cover, y = 50 }: { cover: string; y?: number }) {
  if (cover.startsWith("file:")) {
    return (
      <FileImage
        link={cover}
        alt=""
        className="cover-fill"
        style={{ objectPosition: `50% ${y}%` }}
      />
    );
  }
  return (
    <div className="cover-fill" style={{ background: COVERS[cover as keyof typeof COVERS] }} />
  );
}
