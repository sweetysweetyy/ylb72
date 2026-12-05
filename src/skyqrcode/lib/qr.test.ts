import { describe, expect, it } from "vitest";
import { formatQrDate, normalizeUrl } from "@/skyqrcode/lib/qr";

describe("normalizeUrl", () => {
  it("ajoute https:// quand il manque", () => {
    expect(normalizeUrl("www.apple.com")).toBe("https://www.apple.com");
  });
  it("garde une URL complète", () => {
    expect(normalizeUrl("http://example.com/a?b=1")).toBe("http://example.com/a?b=1");
  });
  it("refuse un texte qui n'est pas une URL", () => {
    expect(normalizeUrl("bonjour")).toBeNull();
    expect(normalizeUrl("javascript://alert(1)")).toBeNull();
    expect(normalizeUrl("")).toBeNull();
  });
});

describe("formatQrDate", () => {
  const now = new Date(2026, 11, 3, 18, 0);
  it("affiche Aujourd'hui", () => {
    expect(formatQrDate(new Date(2026, 11, 3, 14, 28).toISOString(), now)).toBe("Aujourd'hui · 14:28");
  });
  it("affiche Hier", () => {
    expect(formatQrDate(new Date(2026, 11, 2, 16, 12).toISOString(), now)).toBe("Hier · 16:12");
  });
  it("affiche la date courte sinon", () => {
    expect(formatQrDate(new Date(2024, 10, 12, 9, 0).toISOString(), now)).toBe("12 nov. 2024");
  });
});
