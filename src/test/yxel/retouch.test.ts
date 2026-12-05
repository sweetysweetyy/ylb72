import { describe, expect, it } from "vitest";
import { aiEditSize } from "@/yxel/lib/retouch";

describe("aiEditSize", () => {
  it.each([[1280, 720], [1080, 1080], [1080, 1920], [2480, 3508], [1200, 630]])("keeps the %ix%i ratio within model limits", (w, h) => {
    const s = aiEditSize(w, h);
    expect(s.w % 16).toBe(0);
    expect(s.h % 16).toBe(0);
    expect(s.w * s.h).toBeGreaterThanOrEqual(655_360);
    expect(s.w * s.h).toBeLessThanOrEqual(8_294_400);
    expect(Math.abs(s.w / s.h - w / h)).toBeLessThan(0.03);
  });
  it("clamps extreme ratios to 3:1", () => {
    const s = aiEditSize(3000, 300);
    expect(s.w / s.h).toBeLessThanOrEqual(3.05);
  });
});
