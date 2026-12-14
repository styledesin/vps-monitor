use crate::config::{Server, Target};
use crate::models::{MetricsSnapshot, NetworkMetrics, ProjectConfig, SystemInfo};
use crate::parser::{
    build_project_metrics, compute_cpu_metrics, compute_disk_metrics, compute_network_metrics,
    deduplicate_cgroups, parse_df_root, parse_diskstats_line, parse_loadavg, parse_meminfo,
    parse_net_dev_line, parse_proc_stat_cpu, parse_systemctl_show, CgroupSample, PreviousCounters,
    SampleWindow, ServiceMeta,
};
use serde::Serialize;
use std::{
    collections::HashMap,
    process::Stdio,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use tokio::{
    io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader},
    process::{Child, ChildStdin, ChildStdout, Command},
    sync::Mutex,
    task::JoinHandle,
};

const MAX_BLOCK: usize = 256 * 1024;
const SSH_TIMEOUT: Duration = Duration::from_secs(15);

fn ssh_args(target: &Target) -> Vec<&str> {
    let mut args = vec![
        "-T",
        "-o",
        "BatchMode=yes",
        "-o",
        "StrictHostKeyChecking=yes",
        "-o",
        "UpdateHostKeys=no",
        "-o",
        "PermitLocalCommand=no",
        "-o",
        "ClearAllForwardings=yes",
        "-o",
        "ForwardAgent=no",
        "-o",
        "ForwardX11=no",
        "-o",
        "ControlPath=none",
        "-o",
        "ControlMaster=no",
        "-o",
        "PreferredAuthentications=publickey",
        "-o",
        "ConnectTimeout=8",
        "-o",
        "ServerAliveInterval=10",
        "-o",
        "ServerAliveCountMax=2",
    ];
    match target {
        Target::Alias { alias } => args.extend(["--", alias]),
        Target::Direct { host, user, .. } => args.extend(["-F", "none", "-l", user, "--", host]),
    }
    args.push("env -u BASH_ENV LC_ALL=C bash --noprofile --norc -s");
    args
}

struct PersistentSsh {
    _child: Child,
    stdin: ChildStdin,
    stdout: BufReader<ChildStdout>,
    diagnostics: JoinHandle<&'static str>,
    seq: u64,
}

impl Drop for PersistentSsh {
    fn drop(&mut self) {
        self.diagnostics.abort();
    }
}

impl PersistentSsh {
    fn spawn(target: &Target) -> Result<Self, &'static str> {
        #[cfg(windows)]
        let executable = std::env::var_os("WINDIR")
            .map(std::path::PathBuf::from)
            .ok_or("Windows directory is unavailable.")?
            .join("System32/OpenSSH/ssh.exe");
        #[cfg(not(windows))]
        let executable = "ssh";

        let mut cmd = Command::new(executable);
        if let Target::Direct { port, .. } = target {
            cmd.arg("-p").arg(port.to_string());
        }
        cmd.args(ssh_args(target))
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .kill_on_drop(true);
        #[cfg(windows)]
        cmd.creation_flags(0x08000000);

        let mut child = cmd
            .spawn()
            .map_err(|_| "Could not start OpenSSH. Check that the OpenSSH client is installed.")?;
        let stdin = child.stdin.take().ok_or("Could not open SSH input.")?;
        let stdout = child.stdout.take().ok_or("Could not open SSH output.")?;
        let stderr = child
            .stderr
            .take()
            .ok_or("Could not open SSH diagnostics.")?;
        let diagnostics = tokio::spawn(async move {
            let mut buffer = Vec::new();
            let _ = stderr.take(16 * 1024).read_to_end(&mut buffer).await;
            classify_ssh_error(&String::from_utf8_lossy(&buffer))
        });

        Ok(Self {
            _child: child,
            stdin,
            stdout: BufReader::new(stdout),
            diagnostics,
            seq: 0,
        })
    }

    async fn exec_block(&mut self, script: &str) -> Result<String, &'static str> {
        self.seq += 1;
        let marker = format!("__VPSMON_END_{}__", self.seq);
        let payload = format!("{script}\nprintf '%s\\n' '{marker}'\n");
        with_timeout(SSH_TIMEOUT, async {
            if self.stdin.write_all(payload.as_bytes()).await.is_err()
                || self.stdin.flush().await.is_err()
            {
                return Err((&mut self.diagnostics)
                    .await
                    .unwrap_or("Could not write to the SSH session."));
            }
            let mut data = Vec::new();
            let mut start = 0;
            loop {
                let chunk = self
                    .stdout
                    .fill_buf()
                    .await
                    .map_err(|_| "Could not read SSH output.")?;
                if chunk.is_empty() {
                    return Err((&mut self.diagnostics)
                        .await
                        .unwrap_or("SSH session closed."));
                }
                let end = chunk.iter().position(|&byte| byte == b'\n');
                let used = end.map_or(chunk.len(), |index| index + 1);
                if data.len() + used > MAX_BLOCK {
                    return Err("The SSH monitor response exceeded its size limit.");
                }
                data.extend_from_slice(&chunk[..used]);
                self.stdout.consume(used);
                if end.is_some() {
                    if data[start..].trim_ascii_end() == marker.as_bytes() {
                        data.truncate(start);
                        return String::from_utf8(data).map_err(|_| "SSH returned invalid UTF-8.");
                    }
                    start = data.len();
                }
            }
        })
        .await
    }
}

async fn with_timeout<T>(
    duration: Duration,
    operation: impl std::future::Future<Output = Result<T, &'static str>>,
) -> Result<T, &'static str> {
    tokio::time::timeout(duration, operation)
        .await
        .map_err(|_| "The SSH monitoring request timed out.")?
}

fn classify_ssh_error(detail: &str) -> &'static str {
    let detail = detail.to_ascii_lowercase();
    if detail.contains("host key verification failed")
        || detail.contains("host identification has changed")
        || detail.contains("no ") && detail.contains("host key is known")
    {
        "SSH host verification failed. Check the fingerprint through a trusted channel and review known_hosts."
    } else if detail.contains("permission denied") {
        "SSH rejected public-key authentication. Check the account, key and SSH agent."
    } else if detail.contains("timed out") {
        "The SSH connection timed out."
    } else {
        "SSH closed before monitoring could complete. Check the connection and remote shell."
    }
}

fn service_script(units: &[String]) -> String {
    if units.is_empty() {
        return String::new();
    }
    // Units are validated before constructing a session; single quoting is defense in depth.
    let args = units
        .iter()
        .map(|unit| format!("'{unit}'"))
        .collect::<Vec<_>>()
        .join(" ");
    format!("systemctl show --property=Id,LoadState,ActiveState,SubState,ControlGroup,ActiveEnterTimestampMonotonic --no-pager -- {args} 2>/dev/null")
}

fn safe_device(value: &str) -> &str {
    if value.len() <= 128
        && value
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"_.-".contains(&b))
    {
        value
    } else {
        ""
    }
}

fn safe_cgroup(path: &str) -> bool {
    path.len() <= 1024
        && path.strip_prefix('/').is_some_and(|rest| {
            rest.split('/').all(|part| {
                !part.is_empty()
                    && !matches!(part, "." | "..")
                    && part
                        .bytes()
                        .all(|b| b.is_ascii_alphanumeric() || b"_.-@:\\\\".contains(&b))
            })
        })
}

fn build_discovery_script(services: &[String]) -> String {
    let services = service_script(services);
    format!(
        r#"echo "===OS==="
grep -E '^PRETTY_NAME=' /etc/os-release 2>/dev/null | head -n1 | cut -d= -f2- | tr -d '"'
echo "===HOST==="
hostname
echo "===KERNEL==="
uname -r
echo "===CORES==="
nproc
echo "===NETIF==="
ip route show default 2>/dev/null | awk '{{for(i=1;i<=NF;i++) if($i=="dev"){{print $(i+1); exit}}}}'
echo "===DF==="
df -P -B1 /
echo "===DISKDEV==="
ROOT_FS=$(df -P / | awk 'NR==2{{print $1}}')
PK=$(lsblk -no PKNAME "$ROOT_FS" 2>/dev/null | head -n1)
if [ -n "$PK" ]; then echo "$PK"; else basename "$ROOT_FS"; fi
echo "===SERVICES==="
{services}"#
    )
}

fn parse_sections(raw: &str) -> HashMap<String, String> {
    let mut sections: HashMap<String, String> = HashMap::new();
    let mut current_key: Option<String> = None;
    let mut current_buf = String::new();

    for line in raw.lines() {
        if line.starts_with("===") && line.ends_with("===") && line.len() > 6 {
            if let Some(k) = current_key.take() {
                sections.insert(k, current_buf.clone());
                current_buf.clear();
            }
            current_key = Some(line[3..line.len() - 3].to_string());
        } else if current_key.is_some() {
            current_buf.push_str(line);
            current_buf.push('\n');
        }
    }
    if let Some(k) = current_key {
        sections.insert(k, current_buf);
    }
    sections
}

fn parse_discovery(raw: &str) -> Result<Discovery, String> {
    let sec = parse_sections(raw);
    let os_name = sec
        .get("OS")
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Linux".to_string());
    let hostname = sec
        .get("HOST")
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "Failed to read server hostname".to_string())?;
    let kernel_version = sec
        .get("KERNEL")
        .map(|s| s.trim().to_string())
        .unwrap_or_default();
    let cpu_cores = sec
        .get("CORES")
        .and_then(|s| s.trim().parse::<u32>().ok())
        .filter(|&c| c > 0)
        .ok_or_else(|| "Failed to read CPU core count".to_string())?;
    let network_interface = sec
        .get("NETIF")
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_default();

    let df_raw = sec
        .get("DF")
        .ok_or_else(|| "Failed to read root filesystem".to_string())?;
    let df_tuple =
        parse_df_root(df_raw).ok_or_else(|| "Failed to parse root df output".to_string())?;

    let root_device = sec
        .get("DISKDEV")
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_default();

    let services_raw = sec.get("SERVICES").map(|s| s.as_str()).unwrap_or("");
    let services_meta = parse_systemctl_show(services_raw);

    let info = SystemInfo {
        os_name,
        hostname,
        cpu_cores,
        kernel_version,
        network_interface,
        root_filesystem: df_tuple.0.clone(),
        root_device,
    };

    Ok(Discovery {
        info,
        disk: df_tuple,
        services: services_meta,
    })
}

fn build_sample_script(
    net_if: &str,
    disk_dev: &str,
    cgroups: &[String],
    include_df: bool,
    services_refresh: &[String],
) -> String {
    let net_if = safe_device(net_if);
    let disk_dev = safe_device(disk_dev);
    let mut s = format!(
        r#"echo "===UPTIME==="
cat /proc/uptime
echo "===CPU==="
head -n 1 /proc/stat
echo "===MEM==="
grep -E '^(MemTotal|MemFree|MemAvailable|SwapTotal|SwapFree):' /proc/meminfo
echo "===LOAD==="
cat /proc/loadavg
echo "===NET==="
awk -F: -v n='{net_if}' '{{gsub(/^[[:space:]]+|[[:space:]]+$/, "", $1); if (n != "" && $1 == n) print}}' OFS=: /proc/net/dev
echo "===DISKIO==="
awk -v d='{disk_dev}' '$3==d{{print; exit}}' /proc/diskstats"#
    );

    if include_df {
        s.push_str("\necho \"===DF===\"\ndf -P -B1 /");
    }

    if !services_refresh.is_empty() {
        let commands = service_script(services_refresh);
        s.push_str(&format!("\necho \"===SERVICES===\"\n{commands}"));
    }

    for cg in cgroups.iter().filter(|path| safe_cgroup(path)) {
        s.push_str(&format!(
            "\nprintf '%s\\n' '===CG:{cg}==='\ngrep '^usage_usec ' '/sys/fs/cgroup{cg}/cpu.stat' 2>/dev/null\necho \"mem=$(cat '/sys/fs/cgroup{cg}/memory.current' 2>/dev/null)\"\necho \"pids=$(cat '/sys/fs/cgroup{cg}/pids.current' 2>/dev/null)\""
        ));
    }

    s
}

fn parse_cgroup_samples(sections: &HashMap<String, String>) -> HashMap<String, CgroupSample> {
    let mut map = HashMap::new();
    for (k, v) in sections {
        let Some(cg) = k.strip_prefix("CG:") else {
            continue;
        };
        let mut sample = CgroupSample::default();
        for line in v.lines() {
            if let Some(rest) = line.strip_prefix("usage_usec ") {
                sample.usage_usec = rest.trim().parse::<u64>().ok();
            } else if let Some(rest) = line.strip_prefix("mem=") {
                sample.memory_bytes = rest.trim().parse::<u64>().ok();
            } else if let Some(rest) = line.strip_prefix("pids=") {
                sample.pids = rest.trim().parse::<u64>().ok();
            }
        }
        map.insert(cg.to_string(), sample);
    }
    map
}

type Filesystem = (String, u64, u64, u64);

struct Discovery {
    info: SystemInfo,
    disk: Filesystem,
    services: HashMap<String, ServiceMeta>,
}

struct Session {
    server: Server,
    ssh: PersistentSsh,
    info: SystemInfo,
    disk: Filesystem,
    services: HashMap<String, ServiceMeta>,
    units: Vec<String>,
    projects: Vec<ProjectConfig>,
    prev: PreviousCounters,
    ticks: usize,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Reading {
    info: SystemInfo,
    snapshot: MetricsSnapshot,
}

impl Session {
    async fn connect(server: Server) -> Result<Self, &'static str> {
        server.validate()?;
        let units: Vec<_> = server
            .services
            .iter()
            .map(|service| service.unit.clone())
            .collect();
        let projects = server
            .services
            .iter()
            .map(|service| ProjectConfig {
                id: service.unit.clone(),
                name: service.name.clone(),
                services: vec![service.unit.clone()],
            })
            .collect();
        let mut ssh = PersistentSsh::spawn(&server.target)?;
        let raw = ssh.exec_block(&build_discovery_script(&units)).await?;
        let Discovery { info, disk, services } = parse_discovery(&raw).map_err(|_| {
            "SSH connected, but Linux system discovery failed. Check bash, procfs and GNU coreutils."
        })?;
        Ok(Self {
            server,
            ssh,
            info,
            disk,
            services,
            units,
            projects,
            prev: PreviousCounters::default(),
            ticks: 0,
        })
    }

    async fn sample(&mut self) -> Result<Reading, &'static str> {
        let started = Instant::now();
        let cgroups = self
            .services
            .values()
            .filter_map(|meta| meta.control_group.clone())
            .collect::<Vec<_>>();
        let refresh_services = self.ticks.is_multiple_of(5);
        let script = build_sample_script(
            &self.info.network_interface,
            &self.info.root_device,
            &deduplicate_cgroups(&cgroups),
            refresh_services,
            if refresh_services { &self.units } else { &[] },
        );
        let raw = self.ssh.exec_block(&script).await?;
        let sections = parse_sections(&raw);
        if let Some(services) = sections.get("SERVICES") {
            self.services = parse_systemctl_show(services);
        }
        if let Some(disk) = sections.get("DF").and_then(|raw| parse_df_root(raw)) {
            self.disk = disk;
        }
        let uptime = sections
            .get("UPTIME")
            .and_then(|s| s.split_whitespace().next())
            .and_then(|text| text.parse::<f64>().ok())
            .filter(|value| value.is_finite() && *value >= 0.0)
            .ok_or("Linux uptime is unavailable.")?;
        let elapsed = self.prev.uptime_sec.and_then(|prior| {
            if uptime >= prior {
                Some(uptime - prior)
            } else {
                self.prev = PreviousCounters::default();
                None
            }
        });
        let cpu_raw = sections
            .get("CPU")
            .and_then(|s| s.lines().next())
            .and_then(parse_proc_stat_cpu)
            .ok_or("Linux CPU counters are unavailable.")?;
        let cpu = compute_cpu_metrics(self.prev.cpu, cpu_raw);
        let (memory, swap) = sections
            .get("MEM")
            .and_then(|s| parse_meminfo(s))
            .ok_or("Linux memory counters are unavailable.")?;
        let load_average = sections
            .get("LOAD")
            .and_then(|s| parse_loadavg(s))
            .ok_or("Linux load averages are unavailable.")?;
        let net = sections
            .get("NET")
            .and_then(|s| s.lines().next())
            .and_then(|s| parse_net_dev_line(s, &self.info.network_interface));
        let network = net.map_or_else(
            || NetworkMetrics {
                interface_name: self.info.network_interface.clone(),
                rx_bytes_per_sec: None,
                tx_bytes_per_sec: None,
                rx_total_bytes: None,
                tx_total_bytes: None,
            },
            |value| {
                compute_network_metrics(&self.info.network_interface, self.prev.net, value, elapsed)
            },
        );
        let disk_io = sections
            .get("DISKIO")
            .and_then(|s| s.lines().next())
            .and_then(|s| parse_diskstats_line(s, &self.info.root_device));
        let disk = compute_disk_metrics(
            &self.disk.0,
            self.disk.1,
            self.disk.2,
            self.disk.3,
            self.prev.disk_io,
            disk_io,
            elapsed,
        );
        let cgroups = parse_cgroup_samples(&sections);
        let projects = self
            .projects
            .iter()
            .map(|config| {
                build_project_metrics(
                    config,
                    &self.services,
                    &cgroups,
                    &mut self.prev.project_cpu_usec,
                    &SampleWindow {
                        elapsed_sec: elapsed,
                        cpu_cores: self.info.cpu_cores,
                        total_memory_bytes: memory.total_bytes,
                        uptime_sec: uptime,
                    },
                )
            })
            .collect();

        self.prev.cpu = Some(cpu_raw);
        self.prev.net = net;
        self.prev.disk_io = disk_io;
        self.prev.uptime_sec = Some(uptime);
        self.ticks = self.ticks.wrapping_add(1);
        Ok(Reading {
            info: self.info.clone(),
            snapshot: MetricsSnapshot {
                timestamp_ms: SystemTime::now()
                    .duration_since(UNIX_EPOCH)
                    .unwrap_or_default()
                    .as_millis() as u64,
                server_uptime_seconds: uptime,
                cpu,
                memory,
                swap,
                disk,
                network,
                load_average,
                projects,
                sample_duration_ms: started.elapsed().as_millis() as u64,
            },
        })
    }
}

#[derive(Default)]
pub struct Monitor(Mutex<Option<Session>>);

impl Monitor {
    pub async fn sample(&self, server: Server) -> Result<Reading, &'static str> {
        let mut session = self
            .0
            .try_lock()
            .map_err(|_| "A monitoring request is already running.")?;
        if session
            .as_ref()
            .is_none_or(|active| active.server != server)
        {
            session.take();
            *session = Some(Session::connect(server).await?);
        }
        let result = session
            .as_mut()
            .expect("session established")
            .sample()
            .await;
        if result.is_err() {
            session.take();
        }
        result
    }

    pub async fn disconnect(&self) {
        self.0.lock().await.take();
    }

    pub async fn test(&self, server: Server) -> Result<(), &'static str> {
        let _guard = self
            .0
            .try_lock()
            .map_err(|_| "A monitoring request is already running.")?;
        Session::connect(server).await.map(drop)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn host_verification_and_key_auth_are_explicit() {
        let target = Target::Alias {
            alias: "demo".into(),
        };
        let args = ssh_args(&target);
        assert!(args.contains(&"StrictHostKeyChecking=yes"));
        assert!(args.contains(&"UpdateHostKeys=no"));
        assert!(args.contains(&"PreferredAuthentications=publickey"));
        assert!(args.contains(&"ClearAllForwardings=yes"));
        assert_eq!(args[args.len() - 3..args.len() - 1], ["--", "demo"]);
    }

    #[test]
    fn output_cannot_be_interpolated_into_the_shell() {
        for invalid in ["/../task", "/unit$(x)", "/a'\nx", "//s", "/a\x60b"] {
            assert!(!safe_cgroup(invalid));
            assert!(safe_device(invalid).is_empty());
        }
        let paths = vec!["/system.slice/demo.service".into(), "/x'bad".into()];
        let script = build_sample_script("eth0$(x)", "sda'\np", &paths, false, &[]);
        assert!(!script.contains("$(x)"));
        assert!(!script.contains("sda"));
        assert!(!script.contains("bad"));
        assert!(script.contains("/system.slice/demo.service/cpu.stat"));
    }

    #[tokio::test]
    async fn stalled_monitor_request_times_out() {
        let result = with_timeout(
            Duration::from_millis(5),
            std::future::pending::<Result<(), _>>(),
        )
        .await;
        assert_eq!(result, Err("The SSH monitoring request timed out."));
    }

    #[test]
    fn failures_are_classified_without_echoing_remote_details() {
        let failure = classify_ssh_error("Host key verification failed. private host");
        assert!(failure.contains("host verification"));
        assert!(!failure.contains("private host"));
        assert!(classify_ssh_error("Connection timed out").contains("timed out"));
        assert!(classify_ssh_error("Permission denied (publickey)").contains("public-key"));
    }
}
