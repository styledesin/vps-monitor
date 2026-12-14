import { Activity, AlertTriangle, CheckCircle2, Clock, Cpu, Layers, MemoryStick } from "lucide-react";
import type { HistoryPoint, ProjectMetrics } from "../types/metrics";
import { formatBytes, formatPercent, formatUptime } from "../utils/format";
import { LiveMetricChart } from "./LiveMetricChart";

interface ProjectCardProps {
  project: ProjectMetrics;
  history: HistoryPoint[];
}

export function ProjectCard({ project, history }: ProjectCardProps) {
  const cpuSeries = history.map((p) => ({
    timestampMs: p.timestampMs,
    value: p.projects[project.id]?.cpuPercent ?? null,
  }));

  const memSeries = history.map((p) => ({
    timestampMs: p.timestampMs,
    value: p.projects[project.id]?.memoryMb ?? null,
  }));

  const statusStyles = {
    active: "bg-emerald-50 text-emerald-700 border-emerald-200",
    degraded: "bg-amber-50 text-amber-700 border-amber-200",
    inactive: "bg-rose-50 text-rose-700 border-rose-200",
    unverified: "bg-gray-100 text-gray-700 border-gray-200",
  }[project.status];

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h3 className="text-base font-semibold text-[#1D1E20]">{project.name}</h3>
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${statusStyles}`}
            >
              {project.statusLabel}
            </span>
          </div>
          <div className="mt-1 flex items-center gap-2 text-xs text-gray-500">
            {project.status === "inactive" ? (
              <span className="inline-flex items-center gap-1 text-gray-500">
                <AlertTriangle className="w-3.5 h-3.5 text-gray-600" />
                Service inactive
              </span>
            ) : project.attributionVerified ? (
              <span className="inline-flex items-center gap-1 text-emerald-700">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Verified systemd cgroup accounting
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-amber-700">
                <AlertTriangle className="w-3.5 h-3.5" />
                {project.attributionNote ?? "Attribution unverified"}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-3 text-xs text-gray-500 tabular-nums">
          <span className="inline-flex items-center gap-1" title="Tasks in cgroup">
            <Layers className="w-3.5 h-3.5 text-gray-600" />
            {project.processCount !== null ? `${project.processCount} tasks` : "— tasks"}
          </span>
          <span className="inline-flex items-center gap-1" title="Service uptime">
            <Clock className="w-3.5 h-3.5 text-gray-600" />
            {formatUptime(project.uptimeSeconds)}
          </span>
        </div>
      </div>

      {/* Key Metrics */}
      <div className="grid grid-cols-2 gap-4 pt-1">
        <div className="rounded-lg bg-[#F9FAFB] border border-gray-100 p-3">
          <div className="flex items-center justify-between text-xs text-gray-500">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Cpu className="w-3.5 h-3.5 text-[#673DE6]" />
              CPU Usage
            </span>
            <span className="text-[11px] text-gray-600">% of server</span>
          </div>
          <div className="mt-1 text-xl font-bold text-[#1D1E20] tabular-nums">
            {formatPercent(project.cpuPercent)}
          </div>
          <div className="mt-2">
            <LiveMetricChart data={cpuSeries} unit="%" height={64} />
          </div>
        </div>

        <div className="rounded-lg bg-[#F9FAFB] border border-gray-100 p-3">
          <div className="flex items-center justify-between text-xs text-gray-500">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <MemoryStick className="w-3.5 h-3.5 text-[#673DE6]" />
              RAM Usage
            </span>
            <span className="text-[11px] text-gray-600 tabular-nums">
              {formatPercent(project.memoryPercent)} of total
            </span>
          </div>
          <div className="mt-1 text-xl font-bold text-[#1D1E20] tabular-nums">
            {formatBytes(project.memoryBytes)}
          </div>
          <div className="mt-2">
            <LiveMetricChart data={memSeries} unit="MiB" color="#8C6DF0" height={64} />
          </div>
        </div>
      </div>

      {/* Service Units */}
      <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-gray-100">
        <Activity className="w-3.5 h-3.5 text-gray-600 mr-1" />
        {project.services.map((svc) => {
          const active = svc.activeState === "active";
          return (
            <span
              key={svc.unit}
              title={
                svc.cgroupPath
                  ? `${svc.unit} (${svc.activeState}/${svc.subState})\ncgroup: ${svc.cgroupPath}`
                  : `${svc.unit} (${svc.activeState}/${svc.subState})`
              }
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium border ${
                active
                  ? "bg-white border-gray-200 text-gray-700"
                  : "bg-rose-50 border-rose-200 text-rose-700"
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  active ? "bg-emerald-500" : "bg-rose-500"
                }`}
              />
              {svc.unit} · {svc.activeState}
            </span>
          );
        })}
      </div>
    </div>
  );
}
