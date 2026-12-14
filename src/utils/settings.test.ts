import { describe, expect, it } from "vitest";
import { readSettings, writeSettings } from "./settings";
import type { ServerConfig } from "../types/server";

function storage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() { return data.size; },
    key: (index) => [...data.keys()][index] ?? null,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, value); },
    removeItem: (key) => { data.delete(key); },
    clear: () => data.clear(),
  };
}

const first: ServerConfig = {
  id: "orchard", name: "Orchard", target: { kind: "alias", alias: "demo-server" },
  services: [{ name: "Web", unit: "example-web.service" }],
};
const second: ServerConfig = {
  id: "harbor", name: "Harbor", target: { kind: "direct", host: "192.0.2.20", port: 2222, user: "monitor" },
  services: [],
};

describe("local server settings", () => {
  it("starts empty and round-trips multiple profiles and the interval", () => {
    const local = storage();
    expect(readSettings(local)).toEqual({ servers: [], interval: 5 });
    writeSettings(local, { servers: [first, second], interval: 10 });
    expect(readSettings(local)).toEqual({ servers: [first, second], interval: 10 });
  });

  it("preserves removal of a server and edited service lists", () => {
    const local = storage();
    writeSettings(local, { servers: [first, second], interval: 2 });
    const updated = { ...first, name: "Orchard Lab", services: [] };
    writeSettings(local, { servers: [updated], interval: 2 });
    expect(readSettings(local).servers).toEqual([updated]);
  });

  it("rejects duplicate identifiers and malformed saved data", () => {
    const local = storage();
    writeSettings(local, { servers: [first, first], interval: 5 });
    expect(() => readSettings(local)).toThrow();
    local.setItem(local.key(0)!, "{bad data");
    expect(() => readSettings(local)).toThrow();
  });
});