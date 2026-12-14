import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ServerHeader } from "./components/ServerHeader";
import { PrimaryMetricsGrid } from "./components/PrimaryMetricsGrid";
import { ProjectCard } from "./components/ProjectCard";
import { ServerEditor } from "./components/ServerEditor";
import type { AlertSettings, ConnectionStatusPayload, HistoryPoint, RefreshIntervalSec, TimeRangeKey } from "./types/metrics";
import type { Reading, ServerConfig } from "./types/server";
import { appendHistoryPoint, filterHistoryByRange } from "./utils/history";
import { DEMO_NAMES, demoReading } from "./utils/demo";
import { createSampler, nextDelay } from "./utils/sampling";
import { readSettings, writeSettings, type Settings } from "./utils/settings";

const sampler = createSampler({
  sample: (server) => invoke("sample_server", { server }),
  close: () => invoke("disconnect_ssh"),
});
const button = "rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium hover:bg-gray-50 disabled:opacity-50";

function initialSettings(): { settings: Settings; error: string } {
  try {
    return { settings: readSettings(localStorage), error: "" };
  } catch {
    return { settings: { servers: [], interval: 5 }, error: "Saved settings could not be read." };
  }
}

export function App() {
  const [saved, setSaved] = useState(initialSettings);
  const { settings, error } = saved;
  const [selected, setSelected] = useState(() => settings.servers[0]?.id ?? "");
  const [demo, setDemo] = useState(false);
  const [demoServer, setDemoServer] = useState(0);
  const [editor, setEditor] = useState<ServerConfig | null | undefined>(undefined);
  const server = settings.servers.find((item) => item.id === selected) ?? null;

  function persist(next: Settings) {
    try {
      writeSettings(localStorage, next);
      setSaved({ settings: next, error: "" });
      return true;
    } catch {
      setSaved((prior) => ({ ...prior, error: "Could not save settings to this user profile." }));
      return false;
    }
  }

  function saveServer(updated: ServerConfig) {
    const servers = settings.servers.some((item) => item.id === updated.id)
      ? settings.servers.map((item) => item.id === updated.id ? updated : item)
      : [...settings.servers, updated];
    if (persist({ ...settings, servers })) {
      setSelected(updated.id);
      setEditor(undefined);
    }
  }

  function removeServer() {
    if (!server || !window.confirm("Remove " + server.name + " and its monitored services?")) return;
    const servers = settings.servers.filter((item) => item.id !== server.id);
    if (persist({ ...settings, servers })) setSelected(servers[0]?.id ?? "");
  }

  return (
    <div className="min-h-screen bg-[#F4F5F7] text-[#1D1E20]">
      <main className="mx-auto max-w-[1380px] space-y-5 px-4 py-5 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold tracking-tight">VPS Monitor</span>
            {demo ? (
              <label className="sr-only" htmlFor="demo-server">Example server</label>
            ) : (
              <label className="sr-only" htmlFor="live-server">Saved server</label>
            )}
            {demo ? (
              <select className={button} id="demo-server" value={demoServer} onChange={(event) => setDemoServer(Number(event.target.value))}>
                {DEMO_NAMES.map((name, index) => <option key={name} value={index}>{name}</option>)}
              </select>
            ) : settings.servers.length > 0 && (
              <select className={button} id="live-server" value={selected} onChange={(event) => {
                setSelected(event.target.value);
                setEditor(undefined);
              }}>
                {settings.servers.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!demo && <>
              <button className={button} type="button" onClick={() => setEditor(null)}>Add server</button>
              {server && <>
                <button className={button} type="button" onClick={() => setEditor(server)}>Edit server</button>
                <button className={button} type="button" onClick={removeServer}>Remove server</button>
              </>}
            </>}
            <button className={button} type="button" onClick={() => {
              setEditor(undefined);
              setDemo(!demo);
            }}>{demo ? "Exit demo" : "Explore demo"}</button>
          </div>
        </div>
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        {demo && <p className="rounded-lg border border-violet-200 bg-violet-50 px-4 py-2 text-sm text-violet-900">
          <strong>Demo mode.</strong> Server names, connection states and measurements are simulated.
        </p>}
        {editor !== undefined ? (
          <ServerEditor key={editor?.id ?? "new"} initial={editor} onSave={saveServer} onCancel={() => setEditor(undefined)} />
        ) : demo || server ? (
          <Dashboard key={demo ? "demo-" + demoServer : server?.id} server={demo ? null : server}
            demoIndex={demo ? demoServer : null} interval={settings.interval}
            onInterval={(interval) => persist({ ...settings, interval })} />
        ) : (
          <section className="rounded-xl border border-gray-200 bg-white p-10 text-center">
            <h1 className="text-xl font-semibold">Monitor a Linux server</h1>
            <p className="mt-2 text-sm text-gray-700">Add an OpenSSH alias or a hostname to start. Explore the demo to see the dashboard first.</p>
          </section>
        )}
      </main>
    </div>
  );
}

function Dashboard({ server, demoIndex, interval, onInterval }: {
  server: ServerConfig | null;
  demoIndex: number | null;
  interval: RefreshIntervalSec;
  onInterval: (interval: RefreshIntervalSec) => void;
}) {
  const demo = demoIndex !== null;
  const [enabled, setEnabled] = useState(false);
  const [paused, setPaused] = useState(false);
  const [reading, setReading] = useState<Reading | null>(() => demoIndex === null ? null : demoReading(demoIndex, 24, Date.now()));
  const [history, setHistory] = useState<HistoryPoint[]>(() => {
    if (demoIndex !== 0) return [];
    const now = Date.now();
    let points: HistoryPoint[] = [];
    for (let index = 0; index <= 24; index++) {
      const sample = demoReading(demoIndex, index, now - (24 - index) * 5000);
      if (sample) points = appendHistoryPoint(points, sample.snapshot, interval);
    }
    return points;
  });
  const [timeRange, setTimeRange] = useState<TimeRangeKey>("5m");
  const [now, setNow] = useState(Date.now);
  const [status, setStatus] = useState<ConnectionStatusPayload["state"]>("disconnected");
  const [failure, setFailure] = useState("");
  const [failureCount, setFailureCount] = useState(0);
  const [alerts, setAlerts] = useState<AlertSettings>({ enabled: false, cpuThreshold: 90, memoryThreshold: 90, notifyOnDisconnect: true });
  const latestAlerts = useRef(alerts);
  const pausedRef = useRef(paused);
  const tick = useRef(24);
  const lastAlert = useRef(0);
  const refresh = useRef<() => void>(() => undefined);

  useEffect(() => {
    const clock = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(clock);
  }, []);

  useEffect(() => {
    latestAlerts.current = alerts;
  }, [alerts]);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    if (!enabled || !server) return;
    return () => { void sampler.close().catch(() => undefined); };
  }, [enabled, server]);

  useEffect(() => {
    if (!demo && (!enabled || !server)) return;
    let active = true;
    let running = false;
    let failures = 0;
    let hadConnection = false;
    let timer: number | undefined;

    async function run(manual: boolean) {
      if (running || !active) return;
      window.clearTimeout(timer);
      if (pausedRef.current && !manual) {
        timer = window.setTimeout(() => void run(false), interval * 1000);
        return;
      }
      running = true;
      try {
        const result = demoIndex !== null
          ? demoReading(demoIndex, ++tick.current, Date.now())
          : server ? await sampler.sample(server, () => active) : null;
        if (!active || !result) return;
        hadConnection = true;
        failures = 0;
        setStatus("connected");
        setFailure("");
        setFailureCount(0);
        setReading(result);
        setHistory((points) => appendHistoryPoint(points, result.snapshot, interval));
        const limits = latestAlerts.current;
        const { cpu, memory } = result.snapshot;
        if (!demo && limits.enabled && Date.now() - lastAlert.current > 60_000 &&
          ((cpu.usagePercent ?? 0) >= limits.cpuThreshold || memory.usagePercent >= limits.memoryThreshold)) {
          lastAlert.current = Date.now();
          notify("VPS Monitor threshold exceeded", "Review the CPU and memory readings in VPS Monitor.");
        }
      } catch (error) {
        if (!active) return;
        failures++;
        setFailureCount(failures);
        setStatus("reconnecting");
        setFailure(typeof error === "string" ? error : "The desktop monitoring service is unavailable.");
        if (hadConnection && latestAlerts.current.enabled && latestAlerts.current.notifyOnDisconnect) {
          notify("VPS Monitor connection lost", "The last successful reading remains visible.");
        }
        hadConnection = false;
      } finally {
        running = false;
        if (active) timer = window.setTimeout(() => void run(false), nextDelay(interval * 1000, failures));
      }
    }

    refresh.current = () => void run(true);
    void run(false);
    return () => {
      active = false;
      window.clearTimeout(timer);
      refresh.current = () => undefined;
    };
  }, [demo, demoIndex, enabled, interval, server]);

  const snapshot = reading?.snapshot ?? null;
  const visibleHistory = useMemo(() => filterHistoryByRange(history, timeRange, now), [history, timeRange, now]);
  const state = demo ? (demoIndex === 0 ? "connected" : "disconnected") : (!enabled ? "disconnected" : status);
  return (
    <>
      <ServerHeader serverName={demoIndex !== null ? DEMO_NAMES[demoIndex] : (server?.name ?? "VPS Monitor")}
        demo={demo} canConnect={server !== null}
        status={{
          state, paused, systemInfo: reading?.info ?? null, refreshIntervalSec: interval,
          stale: snapshot !== null && (state !== "connected" || (!paused && now - snapshot.timestampMs > Math.max(interval * 3500, 8000))),
          errorMessage: demoIndex === 1 ? "Simulated server outage." : failure,
          lastUpdatedMs: snapshot?.timestampMs ?? null, reconnectAttempt: failureCount,
        }}
        uptimeSeconds={snapshot?.serverUptimeSeconds ?? null}
        timeRange={timeRange} nowMs={now} onTimeRangeChange={setTimeRange} onIntervalChange={onInterval}
        onRefreshNow={() => refresh.current()} onTogglePause={() => {
          pausedRef.current = !paused;
          setPaused(!paused);
          if (paused) refresh.current();
        }}
        onToggleConnect={() => {
          setStatus(enabled ? "disconnected" : "connecting");
          setFailure("");
          setFailureCount(0);
          pausedRef.current = false;
          setPaused(false);
          setEnabled(!enabled);
        }}
        alerts={alerts}
        onAlertsChange={(next) => {
          if (next.enabled && "Notification" in window && Notification.permission === "default") {
            void Notification.requestPermission();
          }
          setAlerts(next);
        }} />
      <PrimaryMetricsGrid snapshot={snapshot} history={visibleHistory} />
      <section aria-label="Systemd services" className="space-y-3">
        <h2 className="text-base font-semibold">Systemd services</h2>
        {snapshot && snapshot.projects.length > 0 ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {snapshot.projects.map((project) => <ProjectCard key={project.id} project={project} history={visibleHistory} />)}
          </div>
        ) : (
          <p className="rounded-xl border border-gray-200 bg-white p-5 text-center text-sm text-gray-700">
            {demo ? "No readings available during the simulated outage." : server?.services.length
              ? "Service readings appear after the first successful update."
              : "Add services in the server settings to monitor them here."}
          </p>
        )}
      </section>
    </>
  );
}

function notify(title: string, body: string) {
  if ("Notification" in window && Notification.permission === "granted") {
    new Notification(title, { body });
  }
}

export default App;