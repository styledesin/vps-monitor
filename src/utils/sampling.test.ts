import { expect, it, vi } from "vitest";
import { createSampler, nextDelay } from "./sampling";
import { demoReading } from "./demo";
import type { Reading, ServerConfig } from "../types/server";

const server: ServerConfig = { id: "lab", name: "Lab", target: { kind: "alias", alias: "demo-server" }, services: [] };
const fixture = demoReading(0, 0, 1)!;

it("serializes sampling and disconnect, and skips requests for an inactive view", async () => {
  const events: string[] = [];
  let complete!: (reading: Reading) => void;
  const sampler = createSampler({
    sample: vi.fn(() => {
      events.push("sample");
      return new Promise<Reading>((resolve) => { complete = resolve; });
    }),
    close: vi.fn(async () => { events.push("close"); }),
  });
  const first = sampler.sample(server, () => true);
  const second = sampler.sample(server, () => false);
  const close = sampler.close();
  await Promise.resolve();
  expect(events).toEqual(["sample"]);
  complete(fixture);
  expect(await first).toBe(fixture);
  expect(await second).toBeNull();
  await close;
  expect(events).toEqual(["sample", "close"]);
});

it("accepts another sample after a failure and caps retry delay", async () => {
  const sample = vi.fn().mockRejectedValueOnce(new Error("mock timeout")).mockResolvedValueOnce(fixture);
  const sampler = createSampler({ sample, close: async () => undefined });
  await expect(sampler.sample(server, () => true)).rejects.toThrow("mock timeout");
  await expect(sampler.sample(server, () => true)).resolves.toBe(fixture);
  expect([nextDelay(5000, 0), nextDelay(1000, 2), nextDelay(1000, 30)]).toEqual([5000, 4000, 30000]);
});