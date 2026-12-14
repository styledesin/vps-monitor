import type { HistoryPoint, MetricsSnapshot, TimeRangeKey } from "../types/metrics";

const MAX_HISTORY_MS = 60 * 60 * 1000 + 10_000;
const MAX_POINTS = 4000;

export const TIME_RANGE_SECONDS: Record<TimeRangeKey, number> = {
  "1m": 60,
  "5m": 5 * 60,
  "15m": 15 * 60,
  "1h": 60 * 60,
};

export function snapshotToHistoryPoint(snapshot: MetricsSnapshot): HistoryPoint {
  const projects: HistoryPoint["projects"] = {};
  for (const project of snapshot.projects) {
    projects[project.id] = {
      cpuPercent: project.cpuPercent,
      memoryMb:
        project.memoryBytes !== null
          ? Number((project.memoryBytes / (1024 * 1024)).toFixed(1))
          : null,
    };
  }

  return {
    timestampMs: snapshot.timestampMs,
    cpuPercent: snapshot.cpu.usagePercent,
    memoryPercent: snapshot.memory.usagePercent,
    memoryUsedGb: Number((snapshot.memory.usedBytes / (1024 * 1024 * 1024)).toFixed(2)),
    rxKBps:
      snapshot.network.rxBytesPerSec !== null
        ? Number((snapshot.network.rxBytesPerSec / 1024).toFixed(2))
        : null,
    txKBps:
      snapshot.network.txBytesPerSec !== null
        ? Number((snapshot.network.txBytesPerSec / 1024).toFixed(2))
        : null,
    projects,
  };
}

export function appendHistoryPoint(
  history: HistoryPoint[],
  snapshot: MetricsSnapshot,
  expectedIntervalSec: number
): HistoryPoint[] {
  const nextPoint = snapshotToHistoryPoint(snapshot);
  const cutoff = snapshot.timestampMs - MAX_HISTORY_MS;

  const trimmed = history.filter((p) => p.timestampMs >= cutoff);
  const last = trimmed[trimmed.length - 1];

  // Insert an explicit null-gap marker if we missed more than ~2.5x the sampling interval
  const gapThresholdMs = Math.max(expectedIntervalSec * 2500, 6000);
  if (last && snapshot.timestampMs - last.timestampMs > gapThresholdMs) {
    const gapPoint: HistoryPoint = {
      timestampMs: last.timestampMs + expectedIntervalSec * 1000,
      cpuPercent: null,
      memoryPercent: null,
      memoryUsedGb: null,
      rxKBps: null,
      txKBps: null,
      projects: Object.fromEntries(
        snapshot.projects.map((p) => [p.id, { cpuPercent: null, memoryMb: null }])
      ),
    };
    trimmed.push(gapPoint);
  }

  trimmed.push(nextPoint);
  if (trimmed.length > MAX_POINTS) {
    return trimmed.slice(trimmed.length - MAX_POINTS);
  }
  return trimmed;
}

export function filterHistoryByRange(
  history: HistoryPoint[],
  range: TimeRangeKey,
  nowMs: number = Date.now()
): HistoryPoint[] {
  if (history.length === 0) return [];
  const windowMs = TIME_RANGE_SECONDS[range] * 1000;
  const minTs = nowMs - windowMs;
  return history.filter((p) => p.timestampMs >= minTs);
}
