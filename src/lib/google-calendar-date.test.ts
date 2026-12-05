import { describe, expect, it } from "vitest";
import { localDateTime } from "./google-calendar-date";

describe("Calendar wall-clock normalization", () => {
  it("accepts the specified ISO UTC example without changing its local hour", () => {
    expect(localDateTime("2026-12-05T14:00:00.000Z")).toBe("2026-12-05T14:00:00");
  });
  it("removes an offset without applying a timezone conversion", () => {
    expect(localDateTime("2026-12-05T14:00:00+04:00")).toBe("2026-12-05T14:00:00");
  });
  it("uses 09:00 for a date without an hour", () => {
    expect(localDateTime("2026-12-05")).toBe("2026-12-05T09:00:00");
  });
  it("preserves short local inputs and fills missing seconds", () => {
    expect(localDateTime(" 2026-12-05 14:00 ")).toBe("2026-12-05T14:00:00");
  });
  it.each(["2026-02-30T14:00:00Z", "2026-12-05T25:00:00", "2026-12-05T14:00:00garbage", "2026-12-05T14:00:00+25:00", "demain", ""])("rejects invalid input %s", value => {
    expect(() => localDateTime(value)).toThrow("Date/heure invalide");
  });
});