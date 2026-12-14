import { expect, it, vi } from "vitest";
import { demoReading } from "./demo";
import { invoke } from "@tauri-apps/api/core";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

it("provides deterministic synthetic readings and an isolated simulated outage", () => {
  const sample = demoReading(0, 7, 10_000);
  expect(sample).toEqual(demoReading(0, 7, 10_000));
  expect(sample?.snapshot.cpu.usagePercent).toBeGreaterThan(0);
  expect(sample?.snapshot.projects.map((project) => project.status)).toEqual(["active", "active", "inactive"]);
  expect(demoReading(1, 7, 10_000)).toBeNull();
  expect(invoke).not.toHaveBeenCalled();
});