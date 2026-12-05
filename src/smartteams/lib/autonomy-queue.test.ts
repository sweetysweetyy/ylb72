import { describe, expect, it } from "vitest";
import { availableQueueSlots, canRunRoutine, nextQueuedStep, queueReady } from "./autonomy-queue";

describe("Smart Teams queue", () => {
  it("never runs more than five steps at once", () => {
    expect(availableQueueSlots(0)).toBe(5);
    expect(availableQueueSlots(3)).toBe(2);
    expect(availableQueueSlots(7)).toBe(0);
  });
  it("hands the run to the next agent after a successful step", () => {
    expect(nextQueuedStep([{ step: 1, status: "success" }], 3)).toBe(1);
  });
  it("never replays a failed step", () => {
    expect(nextQueuedStep([{ step: 1, status: "error" }], 3)).toBeNull();
  });
  it("waits for the cooldown before the next step", () => {
    expect(queueReady({ ready_at: new Date(10_000).toISOString() }, 5_000)).toBe(false);
    expect(queueReady({ ready_at: new Date(10_000).toISOString() }, 11_000)).toBe(true);
  });
  it("allows manual runs on disabled routines while blocking scheduled ones", () => {
    expect(canRunRoutine(false, {})).toBe(false);
    expect(canRunRoutine(false, { manual: true })).toBe(true);
    expect(canRunRoutine(true, {})).toBe(true);
  });
});
