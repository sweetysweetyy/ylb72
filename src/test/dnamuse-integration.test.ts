import { describe, expect, it } from "vitest";
import { applications } from "@/lib/laboratory";
import { SKY_APPS } from "@/components/AppOrbit";
import { LAB_APPS } from "@/smartteams/lib/agent-config";

describe("DNA Muse integration in the Laboratoire cockpit", () => {
  it("is listed in the lab catalog and opens its dashboard", () => {
    const app = applications.find((a) => a.key === "dnamuse");
    expect(app).toBeDefined();
    expect(app?.name).toBe("DNA Muse");
    expect(app?.to).toBe("/dnamuse/dashboard");
    expect(app?.tone).toBe("cyan");
    expect(app?.icon).toBe("dnamuse");
  });

  it("appears in the Aura orbital menu", () => {
    const pod = SKY_APPS.find((a) => a.id === "dnamuse");
    expect(pod).toBeDefined();
    expect(pod?.to).toBe("/dnamuse/dashboard");
    expect(pod?.name).toBe("DNA MUSE");
  });

  it("is offered to Smart Teams agents", () => {
    expect(LAB_APPS.some((a) => a.key === "dnamuse")).toBe(true);
  });
});
