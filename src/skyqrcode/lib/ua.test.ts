import { describe, expect, it } from "vitest";
import { parseUserAgent } from "@/skyqrcode/lib/ua";
import { qrContent } from "@/skyqrcode/lib/qr";

describe("parseUserAgent", () => {
  it("iPhone Safari", () => {
    expect(parseUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1")).toEqual({ device: "Mobile", os: "iOS", browser: "Safari" });
  });
  it("Android Chrome", () => {
    expect(parseUserAgent("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36")).toEqual({ device: "Mobile", os: "Android", browser: "Chrome" });
  });
  it("Windows Edge", () => {
    expect(parseUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0 Safari/537.36 Edg/120.0")).toEqual({ device: "Ordinateur", os: "Windows", browser: "Edge" });
  });
});

describe("qrContent", () => {
  it("dynamique → lien de suivi", () => {
    expect(qrContent({ url: "https://a.com", slug: "abc123", dynamic: true }, "https://x.app")).toBe("https://x.app/api/public/skyqrcode/r/abc123");
  });
  it("statique → URL directe", () => {
    expect(qrContent({ url: "https://a.com", slug: "abc123", dynamic: false }, "https://x.app")).toBe("https://a.com");
  });
});
