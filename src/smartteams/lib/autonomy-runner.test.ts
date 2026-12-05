import { describe, expect, it } from "vitest";
import { defaultProfessionalConfig, effectiveConfig, nextRoutineRun } from "./autonomy";
import { buildRoutineMemoryContext, filterOdooTools } from "./autonomy-runner.server";
import { ODOO_MODULE_WRITES, buildOdooTools } from "./odoo.server";

describe("Smart Teams autonomous Odoo tool gating", () => {
  const allOdoo = buildOdooTools(Object.keys(ODOO_MODULE_WRITES));

  it("blocks all Odoo tools when agent or routine disables Odoo", () => {
    const agent = { ...defaultProfessionalConfig(), autonomy_level: "full_autonomous" as const, odoo_enabled: false, odoo_models: ["sale.order"] };
    const routine = { ...defaultProfessionalConfig(), odoo_enabled: true, odoo_models: ["sale.order"] };
    const eff = effectiveConfig(agent, routine, "full_autonomous");
    expect(eff.odoo_enabled).toBe(false);
    expect(filterOdooTools(allOdoo, eff)).toEqual([]);
  });

  it("intersects odoo_models and blocks write tools in report_only mode", () => {
    const agent = { ...defaultProfessionalConfig(), autonomy_level: "report_only" as const, odoo_enabled: true, odoo_models: ["sale.order", "crm.lead"] };
    const routine = { ...defaultProfessionalConfig(), odoo_enabled: true, odoo_models: ["sale.order", "account.move"] };
    const eff = effectiveConfig(agent, routine, "full_autonomous");
    expect(eff.autonomy_level).toBe("report_only");
    expect(eff.odoo_models).toEqual(["sale.order"]);
    expect(filterOdooTools(allOdoo, eff)).toEqual([]);
  });

  it("allows only create tools on intersected models in assisted mode", () => {
    const agent = { ...defaultProfessionalConfig(), autonomy_level: "assisted" as const, odoo_enabled: true, odoo_models: ["sale.order", "crm.lead"] };
    const routine = { ...defaultProfessionalConfig(), odoo_enabled: true, odoo_models: ["crm.lead"] };
    const eff = effectiveConfig(agent, routine, "full_autonomous");
    const filtered = filterOdooTools(allOdoo, eff);
    expect(filtered.map((t) => t.name)).toEqual(["odoo_create_crm_lead"]);
  });

  it("allows all tools on intersected models in full_autonomous mode", () => {
    const agent = { ...defaultProfessionalConfig(), autonomy_level: "full_autonomous" as const, odoo_enabled: true, odoo_models: ["crm.lead"] };
    const routine = { ...defaultProfessionalConfig(), odoo_enabled: true, odoo_models: ["crm.lead", "sale.order"] };
    const eff = effectiveConfig(agent, routine, "full_autonomous");
    const filtered = filterOdooTools(allOdoo, eff);
    expect(filtered.every((t) => t.model === "crm.lead")).toBe(true);
    expect(filtered.map((t) => t.kind)).toContain("create");
    expect(filtered.map((t) => t.kind)).toContain("write");
    expect(filtered.map((t) => t.kind)).toContain("unlink");
    expect(filtered.map((t) => t.kind)).toContain("action");
  });
});

describe("Smart Teams minute-interval scheduling", () => {
  it("computes the next run using custom minute intervals", () => {
    const now = new Date("2026-11-25T10:02:35.000Z");
    const next17 = nextRoutineRun(
      { frequency: "minutes", time_utc: "08:00", days_of_week: [1, 2, 3, 4, 5], configuration: { ...defaultProfessionalConfig(), interval_minutes: 17 } },
      now,
    );
    expect(next17.toISOString()).toBe("2026-11-25T10:19:00.000Z");

    const next1 = nextRoutineRun(
      { frequency: "minutes", time_utc: "08:00", days_of_week: [1, 2, 3, 4, 5], configuration: { ...defaultProfessionalConfig(), interval_minutes: 1 } },
      now,
    );
    expect(next1.toISOString()).toBe("2026-11-25T10:03:00.000Z");
  });
});

describe("Smart Teams routine execution memory", () => {
  it("returns empty string when there are no prior runs", () => {
    expect(buildRoutineMemoryContext([], "Indian/Reunion")).toBe("");
  });

  it("formats recent runs with completed actions and summaries", () => {
    const mem = buildRoutineMemoryContext(
      [
        {
          started_at: "2026-11-25T04:00:00.000Z",
          status: "success",
          summary: "Document créé pour le 25/11 avec 3 tâches.",
          error_message: null,
          actions_taken: [
            { name: "skytask__lister_taches", status: "done" },
            { name: "skydoc__creer_document", status: "done" },
            { name: "odoo_search", status: "refused" },
          ],
        },
      ],
      "Indian/Reunion",
    );
    expect(mem).toContain("statut : success");
    expect(mem).toContain("skytask__lister_taches, skydoc__creer_document");
    expect(mem).not.toContain("odoo_search");
    expect(mem).toContain("Document créé pour le 25/11");
  });
});