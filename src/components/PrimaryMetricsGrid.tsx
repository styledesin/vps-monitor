import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Cpu,
  HardDrive,
  Layers,
  MemoryStick,
} from "lucide-react";
import type { HistoryPoint, MetricsSnapshot } from "../types/metrics";
import { formatBytes, formatPercent, formatSpeed } from "../utils/format";
import { LiveMetricChart } from "./LiveMetricChart";

interface PrimaryMetricsGridProps {
  snapshot: MetricsSnapshot | null;
  history: HistoryPoint[];
}

export function PrimaryMetricsGrid({ snapshot, history }: PrimaryMetricsGridProps) {
  const cpuSeries = history.map((p) => ({
    timestampMs: p.timestampMs,
    value: p.cpuPercent,
  }));
  const memSeries = history.map((p) => ({
    timestampMs: p.timestampMs,
    value: p.memoryPercent,
  }));
  const rxSeries = history.map((p) => ({
    timestampMs: p.timestampMs,
    value: p.rxKBps,
  }));
  const txSeries = history.map((p) => ({
    timestampMs: p.timestampMs,
    value: p.txKBps,
  }));

  const diskPercent = snapshot ? Math.min(100, Math.max(0, snapshot.disk.usagePercent)) : 0;
  const swapPercent =
    snapshot?.swap.usagePercent !== null && snapshot?.swap.usagePercent !== undefined
      ? Math.min(100, Math.max(0, snapshot.swap.usagePercent))
      : 0;

  return (
    <section aria-label="Server Resource Usage">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {/* 1. CPU Usage */}
        <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-medium text-gray-600">
                <Cpu className="w-4 h-4 text-[#673DE6]" />
                <span>CPU Usage</span>
              </div>
              <span className="text-xs text-gray-600 tabular-nums">
                {snapshot
                  ? `Load ${snapshot.loadAverage.oneMin.toFixed(2)} / ${snapshot.loadAverage.fiveMin.toFixed(2)} / ${snapshot.loadAverage.fifteenMin.toFixed(2)}`
                  : "Load —"}
              </span>
            </div>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="text-2xl font-bold text-[#1D1E20] tabular-nums">
                {formatPercent(snapshot?.cpu.usagePercent)}
              </span>
              <span className="text-xs text-gray-500 tabular-nums">
                I/O wait {formatPercent(snapshot?.cpu.iowaitPercent)} · Steal{" "}
                {formatPercent(snapshot?.cpu.stealPercent)}
              </span>
            </div>
          </div>
          <div className="mt-3">
            <LiveMetricChart data={cpuSeries} unit="%" domain={[0, 100]} />
          </div>
        </div>

        {/* 2. Memory Usage */}
        <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-medium text-gray-600">
                <MemoryStick className="w-4 h-4 text-[#673DE6]" />
                <span>Memory Usage</span>
              </div>
              <span className="text-xs text-gray-600 tabular-nums">
                {snapshot
                  ? `${formatBytes(snapshot.memory.availableBytes)} available`
                  : "— available"}
              </span>
            </div>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="text-2xl font-bold text-[#1D1E20] tabular-nums">
                {formatPercent(snapshot?.memory.usagePercent)}
              </span>
              <span className="text-xs text-gray-500 tabular-nums">
                {snapshot
                  ? `${formatBytes(snapshot.memory.usedBytes)} / ${formatBytes(snapshot.memory.totalBytes)}`
                  : "— / —"}
              </span>
            </div>
          </div>
          <div className="mt-3">
            <LiveMetricChart data={memSeries} unit="%" domain={[0, 100]} />
          </div>
        </div>

        {/* 3. Disk Usage */}
        <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-medium text-gray-600">
                <HardDrive className="w-4 h-4 text-[#673DE6]" />
                <span>Disk Usage</span>
              </div>
              <span className="text-xs text-gray-600 tabular-nums">
                {snapshot ? `${snapshot.disk.filesystem} (${snapshot.disk.mountPoint})` : "/"}
              </span>
            </div>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="text-2xl font-bold text-[#1D1E20] tabular-nums">
                {formatPercent(snapshot?.disk.usagePercent)}
              </span>
              <span className="text-xs text-gray-500 tabular-nums">
                {snapshot
                  ? `${formatBytes(snapshot.disk.usedBytes)} / ${formatBytes(snapshot.disk.totalBytes)}`
                  : "— / —"}
              </span>
            </div>
          </div>

          <div className="mt-4 space-y-3">
            <div className="w-full h-2.5 bg-gray-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#673DE6] rounded-full transition-all duration-300"
                style={{ width: `${diskPercent}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-xs text-gray-500 tabular-nums">
              <span>
                Available:{" "}
                <strong className="font-medium text-gray-700">
                  {formatBytes(snapshot?.disk.availableBytes)}
                </strong>
              </span>
              <span>
                R: {formatSpeed(snapshot?.disk.readBytesPerSec)} · W:{" "}
                {formatSpeed(snapshot?.disk.writeBytesPerSec)}
              </span>
            </div>
          </div>
        </div>

        {/* 4. Incoming Traffic */}
        <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-medium text-gray-600">
                <ArrowDownToLine className="w-4 h-4 text-[#673DE6]" />
                <span>Incoming Traffic</span>
              </div>
              <span className="text-xs text-gray-600 tabular-nums">
                {snapshot?.network.interfaceName ?? "—"}
              </span>
            </div>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="text-2xl font-bold text-[#1D1E20] tabular-nums">
                {formatSpeed(snapshot?.network.rxBytesPerSec)}
              </span>
              <span className="text-xs text-gray-500 tabular-nums">
                Total: {formatBytes(snapshot?.network.rxTotalBytes)}
              </span>
            </div>
          </div>
          <div className="mt-3">
            <LiveMetricChart data={rxSeries} unit="KiB/s" />
          </div>
        </div>

        {/* 5. Outgoing Traffic */}
        <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-medium text-gray-600">
                <ArrowUpFromLine className="w-4 h-4 text-[#673DE6]" />
                <span>Outgoing Traffic</span>
              </div>
              <span className="text-xs text-gray-600 tabular-nums">
                {snapshot?.network.interfaceName ?? "—"}
              </span>
            </div>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="text-2xl font-bold text-[#1D1E20] tabular-nums">
                {formatSpeed(snapshot?.network.txBytesPerSec)}
              </span>
              <span className="text-xs text-gray-500 tabular-nums">
                Total: {formatBytes(snapshot?.network.txTotalBytes)}
              </span>
            </div>
          </div>
          <div className="mt-3">
            <LiveMetricChart data={txSeries} unit="KiB/s" color="#8C6DF0" />
          </div>
        </div>

        {/* 6. Swap Usage */}
        <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-medium text-gray-600">
                <Layers className="w-4 h-4 text-[#673DE6]" />
                <span>Swap Usage</span>
              </div>
              <span className="text-xs text-gray-600 tabular-nums">
                {snapshot
                  ? `${formatBytes(snapshot.swap.freeBytes)} free`
                  : "— free"}
              </span>
            </div>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="text-2xl font-bold text-[#1D1E20] tabular-nums">
                {snapshot?.swap.totalBytes === 0
                  ? "Disabled"
                  : formatPercent(snapshot?.swap.usagePercent)}
              </span>
              <span className="text-xs text-gray-500 tabular-nums">
                {snapshot
                  ? `${formatBytes(snapshot.swap.usedBytes)} / ${formatBytes(snapshot.swap.totalBytes)}`
                  : "— / —"}
              </span>
            </div>
          </div>

          <div className="mt-4 space-y-3">
            <div className="w-full h-2.5 bg-gray-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#673DE6] rounded-full transition-all duration-300"
                style={{ width: `${swapPercent}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-xs text-gray-500 tabular-nums">
              <span>
                Load Avg (1m / 5m / 15m):{" "}
                <strong className="font-medium text-gray-700">
                  {snapshot
                    ? `${snapshot.loadAverage.oneMin.toFixed(2)}, ${snapshot.loadAverage.fiveMin.toFixed(2)}, ${snapshot.loadAverage.fifteenMin.toFixed(2)}`
                    : "—"}
                </strong>
              </span>
              {snapshot && (
                <span className="text-gray-600">
                  {snapshot.sampleDurationMs}ms
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
