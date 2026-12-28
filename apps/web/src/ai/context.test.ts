import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { openRepo } from "../store/repo";
import { Workspace } from "../store/workspace";
import { contentOf, excerpt, findPages, isHidden, sourcesFor } from "./context";

let workspace: Workspace;
let count = 0;
beforeEach(async () => {
  workspace = new Workspace(await openRepo(`context-${++count}`), [], []);
});

const add = (title: string, text = "", more = {}) => workspace.create({ title, text, ...more });

describe("finding the pages for a question", () => {
  it("ignores common words and word endings", () => {
    const wanted = add("Garden", "Water the tomatoes on Mondays");
    add("Work", "What is the plan and when do I do it");
    expect(findPages(workspace, "When do I water the tomato?")[0]).toBe(wanted);
    expect(findPages(workspace, "When do I water the tomato?")).toHaveLength(1);
  });

  it("counts rare words and titles more", () => {
    for (let i = 0; i < 5; i++) add(`Note ${i}`, "recipe recipe recipe");
    const rare = add("Lunch", "recipe with saffron");
    const title = add("Saffron");
    expect(findPages(workspace, "saffron recipe").slice(0, 2).sort()).toEqual([rare, title].sort());
  });

  it("understands other scripts", () => {
    const hindi = add("यात्रा", "दिल्ली की टिकट");
    add("Other", "ticket");
    expect(findPages(workspace, "दिल्ली कब?")).toEqual([hindi]);
  });

  it("never finds pages in Trash or hidden from AI, nor what is inside them", () => {
    const secret = add("Diary secret", "", { isHiddenFromAi: true });
    const inside = add("Secret inside", "", { parentId: secret });
    workspace.trash(add("Secret old"));
    expect(findPages(workspace, "secret")).toEqual([]);
    expect(isHidden(workspace, inside)).toBe(true);
  });
});

describe("what is sent", () => {
  it("puts the open page first and stays within the room", () => {
    const page = add("Open", "x ".repeat(5000));
    add("Match", "budget ".repeat(5000));
    const sources = sourcesFor(workspace, {
      question: "budget",
      pageId: page,
      look: "all",
      room: 4000,
    });
    expect(sources.map((source) => source.title)).toEqual(["Open", "Match"]);
    expect(sources.reduce((sum, { text }) => sum + text.length, 0)).toBeLessThanOrEqual(4000);
  });

  it("keeps to the open page, or to nothing, when asked to", () => {
    const page = add("Open", "words");
    add("Budget", "budget");
    const of = (look: "page" | "none") =>
      sourcesFor(workspace, { question: "budget", pageId: page, look, room: 4000 }).map(
        ({ id }) => id,
      );
    expect(of("page")).toEqual([page]);
    expect(of("none")).toEqual([]);
  });

  it("falls back to the pages edited last", () => {
    add("Old", "a", { updatedAt: 1 });
    add("New", "b", { updatedAt: 2 });
    const sources = sourcesFor(workspace, {
      question: "What did I do?",
      pageId: null,
      look: "all",
      room: 4000,
    });
    expect(sources.map(({ title }) => title)).toEqual(["New", "Old"]);
  });

  it("does not send an open page that is hidden", () => {
    const page = add("Open", "words", { isHiddenFromAi: true });
    expect(sourcesFor(workspace, { question: "x", pageId: page, look: "page", room: 99 })).toEqual(
      [],
    );
  });

  it("shows the parts of a long page around the matching words", () => {
    const lines = Array.from({ length: 200 }, (_, i) => `Line number ${i}`);
    lines[150] = "The password for the gate is on the door";
    const part = excerpt(lines.join("\n"), "gate", 300);
    expect(part.length).toBeLessThanOrEqual(300);
    expect(part).toContain("gate");
    expect(part).toContain("Line number 149");
  });

  it("reads a database as rows with their values", () => {
    const database = add("Tasks", "", {
      database: { properties: [{ id: "p", name: "Cost", type: "number" }], views: [] },
    });
    const row = add("Paint", "Two coats", { parentId: database, values: { p: 12 } });
    expect(contentOf(workspace, database)).toBe("Paint — Cost: 12");
    expect(contentOf(workspace, row)).toBe("Cost: 12\nTwo coats");
  });
});
