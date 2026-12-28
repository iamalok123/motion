/** Signs of a language, the surest first. */
const SIGNS: [string, RegExp][] = [
  ["bash", /^#!.*\b(ba|z)?sh\b/],
  ["python", /^#!.*\bpython/],
  ["html", /^\s*<(!doctype html|html|head|body|div|section|script|style)\b/i],
  ["xml", /^\s*<\?xml\b/],
  ["php", /^\s*<\?php\b/],
  [
    "cpp",
    /#include\s*<(iostream|vector|string|map|set|queue|stack|algorithm|bits\/stdc\+\+\.h|unordered_\w+|memory|utility)>|\busing\s+namespace\s+\w+|\bstd::|\b(cout|cin)\s*(<<|>>)|\bvector\s*<|\btemplate\s*<|^\s*(public|private|protected)\s*:\s*$|\bunordered_(map|set)\b/m,
  ],
  ["c", /#include\s*<\w+\.h>|\b(printf|scanf|malloc)\s*\(/],
  ["csharp", /\busing\s+System\b|\bConsole\.Write|\bnamespace\s+[\w.]+\s*[{;]/],
  [
    "java",
    /\bpublic\s+static\s+void\s+main|\bSystem\.out\.|\bimport\s+java|\bpublic\s+(final\s+)?class\s+\w+/,
  ],
  ["go", /^package\s+\w+\s*$|\bfunc\s+(\(\w+\s+\*?\w+\)\s*)?\w+\s*\(.*\{\s*$/m],
  ["rust", /\bfn\s+\w+\s*(<.*>)?\(.*\{|\blet\s+mut\s|\bprintln!\s*\(|\bimpl\b.*\{/],
  ["kotlin", /\bfun\s+\w+\s*\(.*\{|\bval\s+\w+\s*[:=].*\bprintln\(/],
  ["swift", /\bfunc\s+\w+\(.*\)\s*(->\s*\w+\s*)?\{|\bimport\s+(SwiftUI|UIKit|Foundation)\b/],
  ["shell-session", /^\$\s+\S+/m],
  ["docker", /^FROM\s+\S+[\s\S]*^(RUN|CMD|COPY|ENTRYPOINT|WORKDIR)\s/m],
  [
    "typescript",
    /^\s*(export\s+)?(interface\s+\w+(\s+extends\s+\w+)?\s*\{|type\s+\w+\s*=)|\b(const|let)\s+\w+\s*:\s*\w+.*=|\)\s*:\s*(string|number|boolean|void|Promise<.*>)\s*(=>|\{)/m,
  ],
  [
    "javascript",
    /\b(const|let|var)\s+[\w{[][^=\n]*=|\bfunction\s*\w*\s*\(.*\{|=>\s*[{(]|\bconsole\.\w+\(|\brequire\(['"]|^\s*import\s.*\sfrom\s+['"]/m,
  ],
  ["ruby", /^\s*def\s+\w+[?!]?(\(.*\))?\s*$[\s\S]*^\s*end\s*$|^\s*puts\s/m],
  [
    "python",
    /^\s*(def|class)\s+\w+.*:\s*$|^\s*(from\s+[\w.]+\s+)?import\s+[\w.*, ]+\s*$|^\s*print\(/m,
  ],
  [
    "sql",
    /^\s*(SELECT\s[\s\S]*\sFROM\s|INSERT\s+INTO\s|CREATE\s+(TABLE|INDEX|VIEW)\s|UPDATE\s+\w+\s+SET\s|DELETE\s+FROM\s|ALTER\s+TABLE\s)/i,
  ],
  ["css", /^\s*([.#@:]?[\w-]+[^{};\n]*)\{\s*(\/\*.*\*\/\s*)?(--)?[\w-]+\s*:\s*[^;{}]+;/m],
  ["bash", /^\s*(sudo|apt|cd|git|npm|npx|pnpm|yarn|docker|curl|echo|export|mkdir)\s+\S+/m],
];

const isJson = (text: string) => {
  if (!/^\s*[[{][\s\S]*[\]}]\s*$/.test(text) || !text.includes('"')) return false;
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
};

/** The language some code seems to be in, or null when nothing points to one. */
export function guessLanguage(code: string): string | null {
  // The start is enough, and long text stays fast.
  const start = code.slice(0, 4000);
  if (!start.trim()) return null;
  if (code.length < 20_000 && isJson(code)) return "json";
  return SIGNS.find(([, sign]) => sign.test(start))?.[0] ?? null;
}
