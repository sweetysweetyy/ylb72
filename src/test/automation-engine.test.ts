import { describe, expect, it } from "vitest";
import { normalizePlan, planJsonSchema, resolveServices } from "@/lib/automation-plan";
import { declaredItemCount, finishesEarly, mergeArtifacts } from "@/smartteams/lib/autonomy-queue";

describe("MyMackenzy planner", () => {
  it("links a Lab app mentioned in plain words, without the app__action syntax", () => {
    expect(resolveServices({ services: [], role: "", instructions: "Surveille les nouveaux fichiers sur Sky Cloud" }, ["skycloud"])).toContain("skycloud");
  });
  it("drops unknown services the model invented", () => {
    expect(resolveServices({ services: ["gmail", "inventé"], role: "", instructions: "" }, [])).toEqual(["gmail"]);
  });
  it("restricts services to the known list in the strict schema", () => {
    const enumList = (planJsonSchema(["skycloud"]) as any).properties.agents.items.properties.services.items.enum;
    expect(enumList).toContain("skycloud");
    expect(enumList).not.toContain("inventé");
  });
  it("decodes config_json back into a config object", () => {
    expect(normalizePlan({ triggers: [{ type: "cron", cron_expr: "*/5 * * * *", config_json: '{"a":1}' }] }))
      .toEqual({ triggers: [{ type: "cron", cron_expr: "*/5 * * * *", config: { a: 1 } }] });
  });
});

describe("Smart Teams handoff", () => {
  it("ends the chain when a step opting in reports zero items", () => {
    expect(finishesEarly({ on_empty: "finish" }, "Rien.\nÉLÉMENTS_TRANSMIS: 0")).toBe(true);
    expect(finishesEarly({ on_empty: "finish" }, "ÉLÉMENTS_TRANSMIS: 2")).toBe(false);
    expect(finishesEarly({ on_empty: "continue" }, "ÉLÉMENTS_TRANSMIS: 0")).toBe(false);
    expect(declaredItemCount("pas de ligne")).toBeNull();
  });
  it("keeps real action results as structured data for the next agent", () => {
    const out = mergeArtifacts([], 1, [{ name: "crm__creer", status: "done", result: { id: "42" } }, { name: "x", status: "error" }]);
    expect(out).toEqual([{ step: 1, action: "crm__creer", result: { id: "42" } }]);
  });
});
