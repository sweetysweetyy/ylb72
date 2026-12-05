import { describe, expect, it } from "vitest";
import { flushPages, goToPage, insertPageAfter, moveActivePage, pageWithReplacedImage, removeActivePage, sanitizePages, type DesignDoc, type DesignElement } from "@/yxel/lib/design-types";

const txt: DesignElement = { id: "t", type: "text", x: 12, y: 34, w: 200, h: 50, text: "Promo", fontFamily: "Poppins", color: "#f00" };
const img: DesignElement = { id: "i", type: "image", x: 0, y: 0, w: 100, h: 100, src: "https://x/a.png", fit: "cover" };
const base: DesignDoc = { width: 100, height: 100, background: "#fff", elements: [img, txt] };

describe("multi-page designs", () => {
  it("wraps a legacy design without pages into one page", () => {
    expect(sanitizePages(null, "#fff", [txt])).toEqual([{ id: "page-1", background: "#fff", elements: [txt] }]);
  });
  it("inserts a page right after the active one and switches to it", () => {
    let d = insertPageAfter(base, { id: "p2", background: "#000", elements: [] });
    d = goToPage(d, 0);
    d = insertPageAfter(d, { id: "p3", background: "#111", elements: [] });
    expect(flushPages(d).map((p) => p.background)).toEqual(["#fff", "#111", "#000"]);
    expect(d.activePage).toBe(1);
  });
  it("never deletes the last page", () => {
    expect(flushPages(removeActivePage(base))).toHaveLength(1);
  });
  it("moves the active page", () => {
    const d = moveActivePage(insertPageAfter(base, { id: "p2", background: "#000", elements: [] }), -1);
    expect(flushPages(d).map((p) => p.background)).toEqual(["#000", "#fff"]);
    expect(d.activePage).toBe(0);
  });
});

describe("retouch on a new page", () => {
  it("replaces only the target image and keeps every other layer identical", () => {
    const page = pageWithReplacedImage({ id: "p", background: "#fff", elements: [img, txt] }, "i", "https://x/b.png", "n", "p2", 100, 100);
    expect(page.elements[0]).toEqual({ ...img, src: "https://x/b.png" });
    expect(page.elements[1]).toEqual(txt);
  });
});
