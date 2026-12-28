import type { Syntax } from "refractor/core";

type Load = () => Promise<{ default: Syntax }>;

export type Language = {
  id: string;
  name: string;
  /** What Prism calls it, when that differs. */
  prism?: string;
  /** Other names that people write after ```. */
  aliases?: string[];
  load?: Load;
};

/** Colours are chosen from what the text looks like. */
export const AUTO = "text";
export const PLAIN = "plain";

/** Each language is downloaded the first time a code block needs it. */
export const LANGUAGES: readonly Language[] = [
  { id: "abap", name: "ABAP", load: () => import("refractor/abap") },
  { id: "agda", name: "Agda", load: () => import("refractor/agda") },
  { id: "arduino", name: "Arduino", aliases: ["ino"], load: () => import("refractor/arduino") },
  {
    id: "nasm",
    name: "Assembly",
    aliases: ["asm", "assembly"],
    load: () => import("refractor/nasm"),
  },
  { id: "bash", name: "Bash", aliases: ["sh"], load: () => import("refractor/bash") },
  { id: "basic", name: "BASIC", load: () => import("refractor/basic") },
  { id: "bnf", name: "BNF", load: () => import("refractor/bnf") },
  { id: "c", name: "C", aliases: ["h"], load: () => import("refractor/c") },
  { id: "csharp", name: "C#", aliases: ["cs"], load: () => import("refractor/csharp") },
  { id: "cpp", name: "C++", aliases: ["cc", "hpp"], load: () => import("refractor/cpp") },
  { id: "clojure", name: "Clojure", aliases: ["clj"], load: () => import("refractor/clojure") },
  {
    id: "coffeescript",
    name: "CoffeeScript",
    aliases: ["coffee"],
    load: () => import("refractor/coffeescript"),
  },
  { id: "css", name: "CSS", load: () => import("refractor/css") },
  { id: "dart", name: "Dart", load: () => import("refractor/dart") },
  { id: "dhall", name: "Dhall", load: () => import("refractor/dhall") },
  { id: "diff", name: "Diff", load: () => import("refractor/diff") },
  { id: "docker", name: "Docker", aliases: ["dockerfile"], load: () => import("refractor/docker") },
  { id: "ebnf", name: "EBNF", load: () => import("refractor/ebnf") },
  { id: "elixir", name: "Elixir", aliases: ["ex"], load: () => import("refractor/elixir") },
  { id: "elm", name: "Elm", load: () => import("refractor/elm") },
  { id: "erlang", name: "Erlang", aliases: ["erl"], load: () => import("refractor/erlang") },
  { id: "fsharp", name: "F#", aliases: ["fs"], load: () => import("refractor/fsharp") },
  { id: "flow", name: "Flow", load: () => import("refractor/flow") },
  { id: "fortran", name: "Fortran", load: () => import("refractor/fortran") },
  { id: "gherkin", name: "Gherkin", load: () => import("refractor/gherkin") },
  { id: "glsl", name: "GLSL", load: () => import("refractor/glsl") },
  { id: "go", name: "Go", aliases: ["golang"], load: () => import("refractor/go") },
  { id: "graphql", name: "GraphQL", load: () => import("refractor/graphql") },
  { id: "groovy", name: "Groovy", load: () => import("refractor/groovy") },
  { id: "haskell", name: "Haskell", aliases: ["hs"], load: () => import("refractor/haskell") },
  { id: "hcl", name: "HCL", load: () => import("refractor/hcl") },
  {
    id: "html",
    name: "HTML",
    prism: "markup",
    aliases: ["htm", "markup"],
    load: () => import("refractor/markup"),
  },
  { id: "idris", name: "Idris", load: () => import("refractor/idris") },
  { id: "java", name: "Java", load: () => import("refractor/java") },
  {
    id: "javascript",
    name: "JavaScript",
    aliases: ["js"],
    load: () => import("refractor/javascript"),
  },
  { id: "json", name: "JSON", load: () => import("refractor/json") },
  { id: "jsx", name: "JSX", load: () => import("refractor/jsx") },
  { id: "julia", name: "Julia", aliases: ["jl"], load: () => import("refractor/julia") },
  { id: "kotlin", name: "Kotlin", aliases: ["kt"], load: () => import("refractor/kotlin") },
  { id: "latex", name: "LaTeX", aliases: ["tex"], load: () => import("refractor/latex") },
  { id: "less", name: "Less", load: () => import("refractor/less") },
  { id: "lisp", name: "Lisp", load: () => import("refractor/lisp") },
  { id: "livescript", name: "LiveScript", load: () => import("refractor/livescript") },
  { id: "llvm", name: "LLVM IR", load: () => import("refractor/llvm") },
  { id: "lua", name: "Lua", load: () => import("refractor/lua") },
  { id: "makefile", name: "Makefile", aliases: ["make"], load: () => import("refractor/makefile") },
  { id: "markdown", name: "Markdown", aliases: ["md"], load: () => import("refractor/markdown") },
  { id: "wolfram", name: "Mathematica", load: () => import("refractor/wolfram") },
  { id: "matlab", name: "MATLAB", load: () => import("refractor/matlab") },
  { id: "mermaid", name: "Mermaid", load: () => import("refractor/mermaid") },
  { id: "nix", name: "Nix", load: () => import("refractor/nix") },
  {
    id: "objectivec",
    name: "Objective-C",
    aliases: ["objc"],
    load: () => import("refractor/objectivec"),
  },
  { id: "ocaml", name: "OCaml", aliases: ["ml"], load: () => import("refractor/ocaml") },
  { id: "pascal", name: "Pascal", load: () => import("refractor/pascal") },
  { id: "perl", name: "Perl", aliases: ["pl"], load: () => import("refractor/perl") },
  { id: "php", name: "PHP", load: () => import("refractor/php") },
  { id: "plain", name: "Plain text", aliases: ["txt"] },
  {
    id: "powershell",
    name: "PowerShell",
    aliases: ["ps1"],
    load: () => import("refractor/powershell"),
  },
  { id: "prolog", name: "Prolog", load: () => import("refractor/prolog") },
  {
    id: "protobuf",
    name: "Protobuf",
    aliases: ["proto"],
    load: () => import("refractor/protobuf"),
  },
  { id: "purescript", name: "PureScript", load: () => import("refractor/purescript") },
  { id: "python", name: "Python", aliases: ["py"], load: () => import("refractor/python") },
  { id: "r", name: "R", load: () => import("refractor/r") },
  { id: "racket", name: "Racket", load: () => import("refractor/racket") },
  { id: "reason", name: "Reason", load: () => import("refractor/reason") },
  { id: "coq", name: "Rocq", load: () => import("refractor/coq") },
  { id: "ruby", name: "Ruby", aliases: ["rb"], load: () => import("refractor/ruby") },
  { id: "rust", name: "Rust", aliases: ["rs"], load: () => import("refractor/rust") },
  { id: "sass", name: "Sass", load: () => import("refractor/sass") },
  { id: "scala", name: "Scala", load: () => import("refractor/scala") },
  { id: "scheme", name: "Scheme", load: () => import("refractor/scheme") },
  { id: "scss", name: "SCSS", load: () => import("refractor/scss") },
  {
    id: "shell-session",
    name: "Shell",
    aliases: ["console"],
    load: () => import("refractor/shell-session"),
  },
  { id: "smalltalk", name: "Smalltalk", load: () => import("refractor/smalltalk") },
  { id: "solidity", name: "Solidity", aliases: ["sol"], load: () => import("refractor/solidity") },
  { id: "sql", name: "SQL", load: () => import("refractor/sql") },
  { id: "swift", name: "Swift", load: () => import("refractor/swift") },
  { id: "toml", name: "TOML", load: () => import("refractor/toml") },
  { id: "tsx", name: "TSX", load: () => import("refractor/tsx") },
  {
    id: "typescript",
    name: "TypeScript",
    aliases: ["ts"],
    load: () => import("refractor/typescript"),
  },
  { id: "vbnet", name: "VB.Net", load: () => import("refractor/vbnet") },
  { id: "verilog", name: "Verilog", load: () => import("refractor/verilog") },
  { id: "vhdl", name: "VHDL", load: () => import("refractor/vhdl") },
  {
    id: "visual-basic",
    name: "Visual Basic",
    aliases: ["vb"],
    load: () => import("refractor/visual-basic"),
  },
  { id: "wasm", name: "WebAssembly", load: () => import("refractor/wasm") },
  {
    id: "xml",
    name: "XML",
    prism: "markup",
    aliases: ["svg"],
    load: () => import("refractor/markup"),
  },
  { id: "yaml", name: "YAML", aliases: ["yml"], load: () => import("refractor/yaml") },
];

export function findLanguage(name: string): Language | undefined {
  const wanted = name.trim().toLowerCase();
  return LANGUAGES.find(
    ({ id, name, aliases }) =>
      id === wanted || name.toLowerCase() === wanted || aliases?.includes(wanted),
  );
}
