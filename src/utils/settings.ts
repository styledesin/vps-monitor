import type { RefreshIntervalSec } from "../types/metrics";
import type { ServerConfig } from "../types/server";

const KEY = "vps-monitor.settings.v1";
export const INTERVALS: RefreshIntervalSec[] = [1, 2, 5, 10];

export interface Settings {
  servers: ServerConfig[];
  interval: RefreshIntervalSec;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object";
}

function isServer(value: unknown): value is ServerConfig {
  if (!isRecord(value) || typeof value.id !== "string" || typeof value.name !== "string") return false;
  const target = value.target;
  if (!isRecord(target)) return false;
  const validTarget =
    (target.kind === "alias" && typeof target.alias === "string") ||
    (target.kind === "direct" && typeof target.host === "string" &&
      Number.isInteger(target.port) && typeof target.user === "string");
  return validTarget && Array.isArray(value.services) && value.services.every(
    (service: unknown) => isRecord(service) &&
      typeof service.name === "string" && typeof service.unit === "string",
  );
}

export function readSettings(storage: Storage): Settings {
  const raw = storage.getItem(KEY);
  if (raw === null) return { servers: [], interval: 5 };
  const data: unknown = JSON.parse(raw);
  if (!isRecord(data) || !INTERVALS.some((interval) => interval === data.interval) ||
    !Array.isArray(data.servers) || !data.servers.every(isServer) ||
    new Set(data.servers.map((server) => server.id)).size !== data.servers.length) {
    throw new Error("Saved settings are unreadable.");
  }
  return { servers: data.servers, interval: data.interval as RefreshIntervalSec };
}

export function writeSettings(storage: Storage, settings: Settings) {
  storage.setItem(KEY, JSON.stringify(settings));
}