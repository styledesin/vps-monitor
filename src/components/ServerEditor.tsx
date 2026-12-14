import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { ServerConfig } from "../types/server";

const field = "w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm";
const button = "rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium disabled:opacity-50";

export function ServerEditor({ initial, onSave, onCancel }: {
  initial: ServerConfig | null;
  onSave: (server: ServerConfig) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [kind, setKind] = useState(initial?.target.kind ?? "alias");
  const [alias, setAlias] = useState(initial?.target.kind === "alias" ? initial.target.alias : "");
  const [host, setHost] = useState(initial?.target.kind === "direct" ? initial.target.host : "");
  const [port, setPort] = useState(initial?.target.kind === "direct" ? String(initial.target.port) : "22");
  const [user, setUser] = useState(initial?.target.kind === "direct" ? initial.target.user : "");
  const [services, setServices] = useState(() => (initial?.services ?? []).map((service, index) => ({ ...service, key: index })));
  const [key, setKey] = useState(initial?.services.length ?? 0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);

  async function submit(test: boolean) {
    setBusy(true);
    setMessage("");
    setFailed(false);
    const server: ServerConfig = {
      id: initial?.id ?? crypto.randomUUID(), name: name.trim(),
      target: kind === "alias" ? { kind, alias: alias.trim() } :
        { kind, host: host.trim(), port: Number(port), user: user.trim() },
      services: services.map((service) => ({ name: service.name.trim(), unit: service.unit.trim() })),
    };
    try {
      await invoke(test ? "test_connection" : "validate_server", { server });
      if (test) setMessage("SSH host verification, key authentication and Linux discovery succeeded.");
      else onSave(server);
    } catch (error) {
      setFailed(true);
      setMessage(typeof error === "string" ? error : "Could not complete the request. Open VPS Monitor in the desktop app.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="rounded-xl border border-gray-200 bg-white p-5 space-y-4" onSubmit={(event) => {
      event.preventDefault();
      void submit((event.nativeEvent as SubmitEvent).submitter?.id === "test-ssh");
    }}>
      <h2 className="font-semibold">{initial ? "Edit server" : "Add server"}</h2>
      <fieldset disabled={busy} className="space-y-4">
        <div className="grid gap-3 md:grid-cols-2">
          <label>Name<input className={field} required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label>Connection type<select className={field} value={kind} onChange={(e) => setKind(e.target.value as "alias" | "direct")}>
            <option value="alias">OpenSSH config alias</option><option value="direct">Host and port</option>
          </select></label>
        </div>
        {kind === "alias" ? (
          <label className="block">SSH alias<input className={field} required maxLength={253} placeholder="demo-server" value={alias} onChange={(e) => setAlias(e.target.value)} /></label>
        ) : (
          <div className="grid gap-3 md:grid-cols-3">
            <label>Hostname or IP<input className={field} required maxLength={253} placeholder="192.0.2.10" value={host} onChange={(e) => setHost(e.target.value)} /></label>
            <label>SSH port<input className={field} required type="number" min={1} max={65535} value={port} onChange={(e) => setPort(e.target.value)} /></label>
            <label>SSH username<input className={field} required maxLength={64} placeholder="monitor" value={user} onChange={(e) => setUser(e.target.value)} /></label>
          </div>
        )}
        <div className="space-y-3">
          <h3 className="font-medium">Systemd services</h3>
          {services.map((service, index) => (
            <div key={service.key} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
              <label>Service name<input className={field} required maxLength={120} value={service.name} onChange={(event) =>
                setServices(services.map((item, i) => i === index ? { ...item, name: event.target.value } : item))} /></label>
              <label>Unit name<input className={field} required maxLength={200} placeholder="example-worker.service" value={service.unit} onChange={(event) =>
                setServices(services.map((item, i) => i === index ? { ...item, unit: event.target.value } : item))} /></label>
              <button className={button} type="button" aria-label={`Remove service ${service.name || index + 1}`}
                onClick={() => setServices(services.filter((_, i) => i !== index))}>Remove</button>
            </div>
          ))}
          <button className={button} type="button" disabled={services.length >= 24} onClick={() => {
            setServices([...services, { key, name: "", unit: "" }]);
            setKey(key + 1);
          }}>Add service</button>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="rounded-lg bg-[#673DE6] px-3 py-2 text-sm font-medium text-white" type="submit">Save server</button>
          <button className={button} id="test-ssh" type="submit">Test SSH connection</button>
          <button className={button} type="button" onClick={onCancel}>Cancel</button>
        </div>
      </fieldset>
      {busy && <p className="text-sm text-gray-700" role="status">Checking server settings…</p>}
      {message && <p className={failed ? "text-sm text-red-800" : "text-sm text-emerald-800"} role={failed ? "alert" : "status"}>{message}</p>}
    </form>
  );
}