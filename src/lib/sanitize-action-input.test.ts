import { describe, expect, it, vi } from "vitest";
vi.mock("./google-tools.server", () => ({ buildAllTools: () => ({}) }));
import { sanitizeActionInput } from "./assistant-apps.server";

describe("sanitizeActionInput", () => {
  it("une échéance vide est retirée (tâche sans date)", () => {
    expect(sanitizeActionInput({ title: "T", due_at: "", priority: "medium" })).toEqual({ title: "T", priority: "medium" });
  });
  it("une date invalide est retirée", () => {
    expect(sanitizeActionInput({ due_at: "demain" })).toEqual({});
  });
  it("une date valide est conservée", () => {
    expect(sanitizeActionInput({ due_at: "2026-12-01T10:00:00+04:00" })).toEqual({ due_at: "2026-12-01T10:00:00+04:00" });
  });
});
