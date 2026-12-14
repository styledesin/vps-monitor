export type ConnectionState =
  | "connected"
  | "connecting"
  | "disconnected"
  | "reconnecting";

export type RefreshIntervalSec = 1 | 2 | 5 | 10;

export type TimeRangeKey = "1m" | "5m" | "15m" | "1h";

export interface SystemInfo {
  osName: string;
  hostname: string;
  cpuCores: number;
  kernelVersion: string;
  networkInterface: string;
  rootFilesystem: string;
  rootDevice: string;
}

export interface CpuMetrics {
  usagePercent: number | null;
  iowaitPercent: number | null;
  stealPercent: number | null;
}

export interface MemoryMetrics {
  totalBytes: number;
  usedBytes: number;
  availableBytes: number;
  usagePercent: number;
}

export interface SwapMetrics {
  totalBytes: number;
  usedBytes: number;
  freeBytes: number;
  usagePercent: number | null;
}

export interface DiskMetrics {
  mountPoint: string;
  filesystem: string;
  totalBytes: number;
  usedBytes: number;
  availableBytes: number;
  usagePercent: number;
  readBytesPerSec: number | null;
  writeBytesPerSec: number | null;
}

export interface NetworkMetrics {
  interfaceName: string;
  rxBytesPerSec: number | null;
  txBytesPerSec: number | null;
  rxTotalBytes: number | null;
  txTotalBytes: number | null;
}

export interface LoadAverage {
  oneMin: number;
  fiveMin: number;
  fifteenMin: number;
}

export interface ProjectServiceStatus {
  unit: string;
  activeState: string;
  subState: string;
  cgroupPath: string | null;
}

export interface ProjectMetrics {
  id: string;
  name: string;
  status: "active" | "degraded" | "inactive" | "unverified";
  statusLabel: string;
  attributionVerified: boolean;
  attributionNote: string | null;
  cpuPercent: number | null;
  memoryBytes: number | null;
  memoryPercent: number | null;
  processCount: number | null;
  uptimeSeconds: number | null;
  services: ProjectServiceStatus[];
}

export interface MetricsSnapshot {
  timestampMs: number;
  serverUptimeSeconds: number;
  cpu: CpuMetrics;
  memory: MemoryMetrics;
  swap: SwapMetrics;
  disk: DiskMetrics;
  network: NetworkMetrics;
  loadAverage: LoadAverage;
  projects: ProjectMetrics[];
  sampleDurationMs: number;
}

export interface ConnectionStatusPayload {
  state: ConnectionState;
  paused: boolean;
  stale: boolean;
  refreshIntervalSec: RefreshIntervalSec;
  lastUpdatedMs: number | null;
  reconnectAttempt: number;
  errorMessage: string | null;
  systemInfo: SystemInfo | null;
}

export interface HistoryPoint {
  timestampMs: number;
  cpuPercent: number | null;
  memoryPercent: number | null;
  memoryUsedGb: number | null;
  rxKBps: number | null;
  txKBps: number | null;
  projects: Record<
    string,
    {
      cpuPercent: number | null;
      memoryMb: number | null;
    }
  >;
}

export interface AlertSettings {
  enabled: boolean;
  cpuThreshold: number;
  memoryThreshold: number;
  notifyOnDisconnect: boolean;
}
