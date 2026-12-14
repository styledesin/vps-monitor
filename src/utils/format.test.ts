import { describe, expect, it } from "vitest";
import { formatBytes, formatPercent, formatSpeed, formatUptime } from "./format";

describe("format helpers", () => {
  it("formats bytes cleanly", () => {
    expect(formatBytes(null)).toBe("—");
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(1024)).toBe("1.0 KiB");
    expect(formatBytes(1024 ** 3 * 1.5)).toBe("1.5 GiB");
  });

  it("formats speeds cleanly", () => {
    expect(formatSpeed(null)).toBe("—");
    expect(formatSpeed(512)).toBe("512 B/s");
    expect(formatSpeed(2048)).toBe("2.0 KiB/s");
    expect(formatSpeed(1024 * 1024 * 2.5)).toBe("2.50 MiB/s");
  });

  it("formats percentages and uptimes", () => {
    expect(formatPercent(null)).toBe("—");
    expect(formatPercent(42.38)).toBe("42.4%");
    expect(formatUptime(90061)).toBe("1d 1h 1m");
    expect(formatUptime(3660)).toBe("1h 1m");
    expect(formatUptime(45)).toBe("0m 45s");
  });
});
