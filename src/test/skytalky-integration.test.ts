import { describe, expect, it } from "vitest";
import { applications } from "@/lib/laboratory";
import { SKY_APPS } from "@/components/AppOrbit";
import { LAB_APPS } from "@/smartteams/lib/agent-config";

describe("SkyTalky integration in the Laboratoire cockpit", () => {
  it("is listed in the lab catalog and opens its dashboard", () => {
    const app = applications.find((a) => a.key === "skytalky");
    expect(app).toBeDefined();
    expect(app?.name).toBe("SkyTalky");
    expect(app?.to).toBe("/skytalky/dashboard");
    expect(app?.tone).toBe("cyan");
    expect(app?.icon).toBe("skytalky");
  });

  it("appears in the Aura orbital menu", () => {
    const pod = SKY_APPS.find((a) => a.id === "skytalky");
    expect(pod).toBeDefined();
    expect(pod?.to).toBe("/skytalky/dashboard");
    expect(pod?.name).toBe("SKYTALKY");
  });

  it("is offered to Smart Teams agents", () => {
    expect(LAB_APPS.some((a) => a.key === "skytalky")).toBe(true);
  });
});
