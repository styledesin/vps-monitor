import type { MetricsSnapshot, ProjectMetrics } from "../types/metrics";
import type { Reading } from "../types/server";

export const DEMO_NAMES = ["Orchard Web", "Harbor Worker"];
const GIB = 1024 ** 3;
const MIB = 1024 ** 2;

export function demoReading(server: number, tick: number, time: number): Reading | null {
  if (server === 1) return null;
  const cpu = 31 + ((tick * 13) % 48);
  const used = 3.2 * GIB + ((tick * 11) % 48) * MIB;
  const total = 8 * GIB;
  const running = (name: string, unit: string, memory: number, offset: number): ProjectMetrics => ({
    id: unit, name, status: "active", statusLabel: "Running", attributionVerified: true,
    attributionNote: null, cpuPercent: (cpu + offset) / 5, memoryBytes: memory,
    memoryPercent: 100 * memory / total, processCount: 8 + offset, uptimeSeconds: 41_200,
    services: [{ unit, activeState: "active", subState: "running", cgroupPath: null }],
  });
  const snapshot: MetricsSnapshot = {
    timestampMs: time, serverUptimeSeconds: 273_850 + tick, sampleDurationMs: 125,
    cpu: { usagePercent: cpu, iowaitPercent: 0.3, stealPercent: 0.1 },
    memory: { totalBytes: total, usedBytes: used, availableBytes: total - used, usagePercent: 100 * used / total },
    swap: { totalBytes: 2 * GIB, usedBytes: 153 * MIB, freeBytes: 2 * GIB - 153 * MIB, usagePercent: 7.5 },
    disk: { mountPoint: "/", filesystem: "/dev/vda1", totalBytes: 80 * GIB, usedBytes: 32 * GIB,
      availableBytes: 48 * GIB, usagePercent: 40, readBytesPerSec: 620 * MIB / 1000, writeBytesPerSec: 36 * MIB / 1000 },
    network: { interfaceName: "eth0", rxBytesPerSec: (87 + cpu) * 1024, txBytesPerSec: (56 + cpu) * 1024,
      rxTotalBytes: 48 * GIB, txTotalBytes: 18 * GIB },
    loadAverage: { oneMin: 0.87, fiveMin: 0.74, fifteenMin: 0.61 },
    projects: [
      running("Web gateway", "example-web.service", 312 * MIB, 2),
      running("Background worker", "example-worker.service", 164 * MIB, 1),
      { ...running("Maintenance task", "example-maintenance.service", 0, 0),
        status: "inactive", statusLabel: "Stopped", cpuPercent: null, memoryBytes: null,
        memoryPercent: null, processCount: null, uptimeSeconds: null,
        services: [{ unit: "example-maintenance.service", activeState: "inactive", subState: "dead", cgroupPath: null }] },
    ],
  };
  return { info: { hostname: "orchard.example", osName: "Demo Linux", cpuCores: 4,
    kernelVersion: "6.8.0-demo", networkInterface: "eth0", rootFilesystem: "/dev/vda1", rootDevice: "vda" },
    snapshot };
}