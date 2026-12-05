import { describe, it, expect } from "vitest";
import { validateTemplateSettings, nextTemplateRun, templateCron, workingDaysSince } from "@/lib/mm-templates";

const id = "00000000-0000-4000-8000-000000000000";
describe("modèles Mackenzy", () => {
  it("refuse un intervalle hors limites", () => {
    expect(() => validateTemplateSettings({ templateId: "inbox", installationId: id, timezone: "Europe/Paris", values: { interval: "2" } })).toThrow();
  });
  it("refuse deux dossiers identiques pour le classement", () => {
    expect(() => validateTemplateSettings({ templateId: "files", installationId: id, timezone: "Europe/Paris", values: { interval: "30", source: id, folder: id } })).toThrow("deux dossiers");
  });
  it("planifie un intervalle en minutes", () => {
    const from = new Date("2026-01-05T10:00:00Z");
    expect(nextTemplateRun({ templateId: "inbox", timezone: "UTC", values: { interval: "15" } }, from).toISOString()).toBe("2026-01-05T10:15:00.000Z");
  });
  it("saute le week-end pour un modèle quotidien, à l'heure locale", () => {
    const from = new Date("2026-01-09T18:30:00Z"); // vendredi
    expect(nextTemplateRun({ templateId: "closing", timezone: "Europe/Paris", values: { time: "18:00" } }, from).toISOString()).toBe("2026-01-12T17:00:00.000Z");
  });
  it("planifie le point hebdo le vendredi", () => {
    const d = nextTemplateRun({ templateId: "weekly", timezone: "UTC", values: { time: "16:00" } }, new Date("2026-01-05T00:00:00Z"));
    expect(d.toISOString()).toBe("2026-01-09T16:00:00.000Z");
    expect(templateCron({ templateId: "weekly", values: { time: "16:00" } })).toBe("0 16 * * 5");
  });
  it("planifie le rappel de rendez-vous en jour ouvré à l'heure choisie", () => {
    const d = nextTemplateRun({ templateId: "reminder", timezone: "UTC", values: { time: "17:00" } }, new Date("2026-01-10T12:00:00Z")); // samedi
    expect(d.toISOString()).toBe("2026-01-12T17:00:00.000Z");
  });
  it("exige un projet Noject pour le suivi des achats", () => {
    expect(() => validateTemplateSettings({ templateId: "purchases", installationId: id, timezone: "UTC", values: { interval: "30", project: "" } })).toThrow();
  });
  it("compte les jours ouvrés", () => {
    expect(workingDaysSince("2026-01-09", "2026-01-16")).toBe(5);
  });
});
