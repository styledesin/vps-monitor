import { useState } from "react";
import {
  Bell,
  BellOff,
  Pause,
  Play,
  Power,
  RefreshCw,
  Server,
} from "lucide-react";
import type {
  AlertSettings,
  ConnectionStatusPayload,
  RefreshIntervalSec,
  TimeRangeKey,
} from "../types/metrics";
import { formatClockTime, formatRelativeAge, formatUptime } from "../utils/format";

interface ServerHeaderProps {
  serverName: string;
  demo: boolean;
  canConnect: boolean;
  status: ConnectionStatusPayload;
  uptimeSeconds: number | null;
  nowMs: number;
  timeRange: TimeRangeKey;
  onTimeRangeChange: (range: TimeRangeKey) => void;
  onIntervalChange: (sec: RefreshIntervalSec) => void;
  onRefreshNow: () => void;
  onTogglePause: () => void;
  onToggleConnect: () => void;
  alerts: AlertSettings;
  onAlertsChange: (next: AlertSettings) => void;
}

const INTERVALS: RefreshIntervalSec[] = [1, 2, 5, 10];
const RANGES: TimeRangeKey[] = ["1m", "5m", "15m", "1h"];

export function ServerHeader({
  serverName,
  demo,
  canConnect,
  status,
  uptimeSeconds,
  nowMs,
  timeRange,
  onTimeRangeChange,
  onIntervalChange,
  onRefreshNow,
  onTogglePause,
  onToggleConnect,
  alerts,
  onAlertsChange,
}: ServerHeaderProps) {
  const [showAlertsMenu, setShowAlertsMenu] = useState(false);

  const badgeConfig = {
    connected: {
      dot: "bg-emerald-500",
      pill: "bg-emerald-50 text-emerald-700 border-emerald-200",
      label: "Connected",
    },
    connecting: {
      dot: "bg-amber-500 animate-pulse",
      pill: "bg-amber-50 text-amber-700 border-amber-200",
      label: "Connecting",
    },
    reconnecting: {
      dot: "bg-amber-500 animate-pulse",
      pill: "bg-amber-50 text-amber-700 border-amber-200",
      label:
        status.reconnectAttempt > 0
          ? `Reconnecting (#${status.reconnectAttempt})`
          : "Reconnecting",
    },
    disconnected: {
      dot: "bg-rose-500",
      pill: "bg-rose-50 text-rose-700 border-rose-200",
      label: "Disconnected",
    },
  }[status.state];

  const isConnected = status.state === "connected";

  return (
    <header className="bg-white border border-gray-200 rounded-xl p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        {/* Left: Server Identity & Metadata */}
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-[#F0ECFC] text-[#673DE6] flex items-center justify-center shrink-0">
            <Server className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-lg font-semibold text-[#1D1E20] tracking-tight">
                {serverName}
              </h1>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border ${badgeConfig.pill}`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${badgeConfig.dot}`} />
                {demo ? (isConnected ? "Simulated connection" : "Simulated outage") : badgeConfig.label}
              </span>
              {status.paused && isConnected && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-700 border border-gray-200">
                  Paused
                </span>
              )}
              {status.stale && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200">
                  Stale Data
                </span>
              )}
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500 tabular-nums">
              <span title={status.systemInfo?.hostname}>{status.systemInfo?.osName ?? "OS unavailable"}</span>
              <span className="text-gray-300">•</span>
              <span>
                {status.systemInfo ? `${status.systemInfo.cpuCores} vCPU` : "— vCPU"}
              </span>
              <span className="text-gray-300">•</span>
              <span>Uptime: {formatUptime(uptimeSeconds)}</span>
              {status.systemInfo?.kernelVersion && <span>Kernel {status.systemInfo.kernelVersion}</span>}
              <span className="text-gray-300">•</span>
              <span>
                Updated: {formatClockTime(status.lastUpdatedMs)} (
                {formatRelativeAge(status.lastUpdatedMs, nowMs)})
              </span>
            </div>
          </div>
        </div>

        {/* Right: Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Time Range */}
          <div
            className="inline-flex items-center bg-gray-100 rounded-lg p-0.5 border border-gray-200/80"
            title="Chart time range"
          >
            {RANGES.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => onTimeRangeChange(r)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  timeRange === r
                    ? "bg-white text-[#673DE6] shadow-xs"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                {r}
              </button>
            ))}
          </div>

          {/* Refresh Interval */}
          <div
            className="inline-flex items-center bg-gray-100 rounded-lg p-0.5 border border-gray-200/80"
            title="Refresh interval"
          >
            {INTERVALS.map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => onIntervalChange(sec)}
                className={`px-2 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  status.refreshIntervalSec === sec
                    ? "bg-[#673DE6] text-white shadow-xs"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                {sec}s
              </button>
            ))}
          </div>

          {/* Pause / Resume */}
          <button
            type="button"
            onClick={onTogglePause}
            disabled={!isConnected}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 disabled:opacity-40 cursor-pointer"
            title={status.paused ? "Resume monitoring" : "Pause monitoring"}
          >
            {status.paused ? (
              <>
                <Play className="w-3.5 h-3.5 text-[#673DE6]" />
                Resume
              </>
            ) : (
              <>
                <Pause className="w-3.5 h-3.5" />
                Pause
              </>
            )}
          </button>

          {/* Manual Refresh */}
          <button
            type="button"
            onClick={onRefreshNow}
            disabled={!isConnected}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 disabled:opacity-40 cursor-pointer"
            title="Refresh now"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>

          {!demo && <>
          {/* Connect / Disconnect */}
          <button
            type="button"
            onClick={onToggleConnect}
            disabled={!canConnect}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
              status.state === "disconnected"
                ? "bg-[#673DE6] text-white border-[#673DE6] hover:bg-[#5730cc]"
                : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50"
            }`}
            title={status.state === "disconnected" ? "Connect SSH" : "Disconnect SSH"}
          >
            <Power className="w-3.5 h-3.5" />
            {status.state === "disconnected" ? "Connect" : "Disconnect"}
          </button>

          {/* Optional Resource Alerts Popover */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowAlertsMenu((v) => !v)}
              className={`inline-flex items-center justify-center w-8 h-8 rounded-lg border cursor-pointer ${
                alerts.enabled
                  ? "bg-[#F0ECFC] border-[#673DE6]/30 text-[#673DE6]"
                  : "bg-white border-gray-200 text-gray-500 hover:bg-gray-50"
              }`}
              title="Notification settings"
            >
              {alerts.enabled ? (
                <Bell className="w-3.5 h-3.5" />
              ) : (
                <BellOff className="w-3.5 h-3.5" />
              )}
            </button>

            {showAlertsMenu && (
              <div className="absolute right-0 mt-2 w-64 bg-white border border-gray-200 rounded-xl shadow-lg p-3.5 z-30 text-xs">
                <div className="flex items-center justify-between mb-2.5">
                  <span className="font-semibold text-gray-900">Alerts</span>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={alerts.enabled}
                      onChange={(e) =>
                        onAlertsChange({ ...alerts, enabled: e.target.checked })
                      }
                      className="accent-[#673DE6]"
                    />
                    <span className="text-gray-600">Enabled</span>
                  </label>
                </div>
                <div className="space-y-2 text-gray-600">
                  <label className="flex items-center justify-between">
                    <span>CPU threshold (%)</span>
                    <input
                      type="number"
                      min={50}
                      max={100}
                      value={alerts.cpuThreshold}
                      onChange={(e) =>
                        onAlertsChange({
                          ...alerts,
                          cpuThreshold: Number(e.target.value) || 90,
                        })
                      }
                      className="w-16 px-2 py-1 border border-gray-200 rounded text-right tabular-nums"
                    />
                  </label>
                  <label className="flex items-center justify-between">
                    <span>RAM threshold (%)</span>
                    <input
                      type="number"
                      min={50}
                      max={100}
                      value={alerts.memoryThreshold}
                      onChange={(e) =>
                        onAlertsChange({
                          ...alerts,
                          memoryThreshold: Number(e.target.value) || 90,
                        })
                      }
                      className="w-16 px-2 py-1 border border-gray-200 rounded text-right tabular-nums"
                    />
                  </label>
                  <label className="flex items-center justify-between pt-1">
                    <span>Notify on disconnect</span>
                    <input
                      type="checkbox"
                      checked={alerts.notifyOnDisconnect}
                      onChange={(e) =>
                        onAlertsChange({
                          ...alerts,
                          notifyOnDisconnect: e.target.checked,
                        })
                      }
                      className="accent-[#673DE6]"
                    />
                  </label>
                </div>
              </div>
            )}
          </div>
          </>}
        </div>
      </div>

      {status.errorMessage && (
        <div role="alert" className="mt-3 px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
          {status.errorMessage}
        </div>
      )}
    </header>
  );
}
