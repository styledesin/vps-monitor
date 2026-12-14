import { describe, expect, it } from "vitest";
import { appendHistoryPoint, filterHistoryByRange } from "./history";
import type { MetricsSnapshot } from "../types/metrics";

function makeSnapshot(timestampMs: number, cpuPercent: number | null = 25): MetricsSnapshot {
  return {
    timestampMs,
    serverUptimeSeconds: 1000,
    cpu: { usagePercent: cpuPercent, iowaitPercent: 0.2, stealPercent: 0.0 },
    memory: {
      totalBytes: 16 * 1024 ** 3,
      usedBytes: 4 * 1024 ** 3,
      availableBytes: 12 * 1024 ** 3,
      usagePercent: 25,
    },
    swap: {
      totalBytes: 2 * 1024 ** 3,
      usedBytes: 64 * 1024 ** 2,
      freeBytes: 2 * 1024 ** 3 - 64 * 1024 ** 2,
      usagePercent: 3.1,
    },
    disk: {
      mountPoint: "/",
      filesystem: "/dev/sda1",
      totalBytes: 200 * 1024 ** 3,
      usedBytes: 140 * 1024 ** 3,
      availableBytes: 60 * 1024 ** 3,
      usagePercent: 70,
      readBytesPerSec: 1024,
      writeBytesPerSec: 2048,
    },
    network: {
      interfaceName: "eth0",
      rxBytesPerSec: 20480,
      txBytesPerSec: 10240,
      rxTotalBytes: 1000000,
      txTotalBytes: 500000,
    },
    loadAverage: { oneMin: 0.5, fiveMin: 0.4, fifteenMin: 0.3 },
    projects: [
      {
        id: "production",
        name: "Production",
        status: "active",
        statusLabel: "4/4 running",
        attributionVerified: true,
        attributionNote: null,
        cpuPercent: 5.5,
        memoryBytes: 640 * 1024 * 1024,
        memoryPercent: 3.9,
        processCount: 24,
        uptimeSeconds: 3600,
        services: [],
      },
    ],
    sampleDurationMs: 42,
  };
}

describe("history buffer", () => {
  it("inserts a null gap point when a large time jump occurs", () => {
    let history = appendHistoryPoint([], makeSnapshot(1000, 10), 2);
    history = appendHistoryPoint(history, makeSnapshot(3000, 12), 2);
    // 20s gap (> 2.5 * 2s)
    history = appendHistoryPoint(history, makeSnapshot(23000, 30), 2);

    expect(history).toHaveLength(4);
    expect(history[2].cpuPercent).toBeNull();
    expect(history[2].projects.production.cpuPercent).toBeNull();
    expect(history[3].cpuPercent).toBe(30);
  });

  it("filters history by selected time range", () => {
    let history = appendHistoryPoint([], makeSnapshot(10_000, 10), 2);
    history = appendHistoryPoint(history, makeSnapshot(100_000, 20), 2);
    history = appendHistoryPoint(history, makeSnapshot(140_000, 30), 2);

    const last1m = filterHistoryByRange(history, "1m", 150_000);
    expect(last1m.map((p) => p.cpuPercent)).toEqual([20, null, 30]);
  });
});
