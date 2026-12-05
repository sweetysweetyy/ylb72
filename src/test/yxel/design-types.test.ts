import { describe, expect, it } from "vitest";
import { elementsInRegion, sanitizeElements } from "@/yxel/lib/design-types";

describe("mask selection", () => {
  const els = sanitizeElements([
    { id: "a", type: "rect", x: 0, y: 0, w: 100, h: 100 },
    { id: "b", type: "text", x: 500, y: 500, w: 100, h: 50, text: "Hi" },
  ]);
  it("selects only elements overlapping the masked zone", () => {
    expect(elementsInRegion(els, { x: 50, y: 50, w: 20, h: 20 }).map((e) => e.id)).toEqual(["a"]);
  });
  it("drops malformed elements from the AI", () => {
    expect(sanitizeElements([{ type: "video" }, null, { type: "ellipse" }])).toHaveLength(1);
  });
});

describe("image elements", () => {
  it("keeps images with an https source and drops others", () => {
    const out = sanitizeElements([
      { id: "a", type: "image", x: 0, y: 0, w: 10, h: 10, src: "https://x.test/a.png" },
      { id: "b", type: "image", x: 0, y: 0, w: 10, h: 10, imagePrompt: "rocket" },
      { id: "c", type: "image", x: 0, y: 0, w: 10, h: 10, src: "javascript:alert(1)" },
    ]);
    expect(out.map((e) => e.id)).toEqual(["a"]);
  });
});
