import { describe, expect, it } from "vitest";
import type { Property } from "../store/types";
import { readJson, readPlan, toValue } from "./tables";

const property = (type: Property["type"], options?: string[]): Property => ({
  id: "p",
  name: "P",
  type,
  ...(options && { options: options.map((name) => ({ id: name, name, color: "gray" })) }),
});

describe("reading what a model wrote", () => {
  it("finds the JSON inside other words", () => {
    expect(readJson('Sure!\n```json\n{"a": [1]}\n```\nDone')).toEqual({ a: [1] });
    expect(readJson("[1, 2] ")).toEqual([1, 2]);
    expect(readJson("no")).toBeNull();
  });

  it("makes a database plan, leaving out what it does not know", () => {
    const plan = readPlan(
      JSON.stringify({
        title: "Trips",
        icon: "✈️",
        properties: [
          { name: "Status", type: "select", options: ["Idea", "Booked", "Idea"] },
          { name: "Magic", type: "formula" },
          { name: "Name", type: "text" },
          { name: "status", type: "text" },
        ],
        rows: [{ Name: "Goa", Status: "Idea", Magic: 1 }, "bad", {}],
      }),
    );
    expect(plan?.properties.map(({ name, type }) => [name, type])).toEqual([
      ["Status", "select"],
      ["Magic", "text"],
    ]);
    expect(plan?.properties[0]?.options?.map(({ name }) => name)).toEqual(["Idea", "Booked"]);
    expect(plan?.rows).toHaveLength(1);
    expect(plan?.rows[0]?.title).toBe("Goa");
    const ideaId = plan?.properties[0]?.options?.[0]?.id;
    expect(Object.values(plan?.rows[0]?.values ?? {})).toContain(ideaId);
  });

  it("refuses an answer that is no plan", () => {
    expect(readPlan("I cannot do that")).toBeNull();
    expect(readPlan('{"title":"x"}')).toBeNull();
  });
});

describe("turning an answer into a value", () => {
  it("keeps to the type of the property", () => {
    expect(toValue("1,200", property("number"))).toBe(1200);
    expect(toValue("many", property("number"))).toBeNull();
    expect(toValue("2026-12-27", property("date"))).toBe("2026-12-27");
    expect(toValue(true, property("checkbox"))).toBe(true);
    expect(toValue("no", property("checkbox"))).toBe(false);
    expect(toValue(["a", "b"], property("text"))).toBe("a, b");
    expect(toValue(null, property("text"))).toBeNull();
  });

  it("uses the choices there are, and adds missing ones", () => {
    const select = property("select", ["Low", "High"]);
    expect(toValue("high", select)).toBe("High");
    toValue("Medium", select);
    expect(select.options?.map(({ name }) => name)).toEqual(["Low", "High", "Medium"]);
    expect(toValue("Low, High", property("multiSelect", ["Low", "High"]))).toEqual(["Low", "High"]);
  });
});
