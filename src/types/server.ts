import type { MetricsSnapshot, SystemInfo } from "./metrics";

export type Target =
  | { kind: "alias"; alias: string }
  | { kind: "direct"; host: string; port: number; user: string };

export interface Service {
  name: string;
  unit: string;
}

export interface ServerConfig {
  id: string;
  name: string;
  target: Target;
  services: Service[];
}

export interface Reading {
  info: SystemInfo;
  snapshot: MetricsSnapshot;
}