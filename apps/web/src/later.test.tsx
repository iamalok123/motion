import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { later } from "./later";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

async function show(Part: React.ComponentType<{ name: string }>) {
  const place = document.createElement("div");
  await act(async () => createRoot(place).render(<Part name="Ada" />));
  return place;
}

const Hello = ({ name }: { name: string }) => <b>Hello {name}</b>;

test("the part appears as soon as it is fetched, and is fetched once", async () => {
  const load = vi.fn(() => Promise.resolve(Hello));
  const Part = later(load, "…");
  expect((await show(Part)).textContent).toBe("Hello Ada");
  expect((await show(Part)).textContent).toBe("Hello Ada");
  expect(load).toHaveBeenCalledTimes(1);
});

test("after a failure it is fetched again the next time", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const load = vi
    .fn<() => Promise<typeof Hello>>()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValue(Hello);
  const Part = later(load, "…");
  expect((await show(Part)).textContent).toBe("…");
  expect((await show(Part)).textContent).toBe("Hello Ada");
});
