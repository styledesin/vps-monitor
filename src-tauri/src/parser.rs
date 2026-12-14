use crate::models::{
    CpuMetrics, DiskMetrics, LoadAverage, MemoryMetrics, NetworkMetrics, ProjectConfig,
    ProjectMetrics, ProjectServiceStatus, SwapMetrics,
};
use std::collections::{HashMap, HashSet};

#[derive(Debug, Clone, Copy)]
pub struct CpuRaw {
    pub total: u64,
    pub idle_all: u64,
    pub iowait: u64,
    pub steal: u64,
}

#[derive(Debug, Clone, Copy)]
pub struct NetRaw {
    pub rx_bytes: u64,
    pub tx_bytes: u64,
}

#[derive(Debug, Clone, Copy)]
pub struct DiskIoRaw {
    pub sectors_read: u64,
    pub sectors_written: u64,
}

#[derive(Debug, Clone)]
pub struct ServiceMeta {
    pub load_state: String,
    pub active_state: String,
    pub sub_state: String,
    pub control_group: Option<String>,
    pub active_enter_monotonic_usec: Option<u64>,
}

#[derive(Debug, Clone, Default)]
pub struct PreviousCounters {
    pub uptime_sec: Option<f64>,
    pub cpu: Option<CpuRaw>,
    pub net: Option<NetRaw>,
    pub disk_io: Option<DiskIoRaw>,
    pub project_cpu_usec: HashMap<String, u64>,
}

pub fn parse_proc_stat_cpu(line: &str) -> Option<CpuRaw> {
    let mut parts = line.split_whitespace();
    if parts.next()? != "cpu" {
        return None;
    }
    let vals: Vec<u64> = parts.filter_map(|s| s.parse::<u64>().ok()).collect();
    if vals.len() < 5 {
        return None;
    }
    let user = vals[0];
    let nice = vals[1];
    let system = vals[2];
    let idle = vals[3];
    let iowait = vals[4];
    let irq = *vals.get(5).unwrap_or(&0);
    let softirq = *vals.get(6).unwrap_or(&0);
    let steal = *vals.get(7).unwrap_or(&0);

    let idle_all = idle + iowait;
    let non_idle = user + nice + system + irq + softirq + steal;
    let total = idle_all + non_idle;

    Some(CpuRaw {
        total,
        idle_all,
        iowait,
        steal,
    })
}

pub fn compute_cpu_metrics(prev: Option<CpuRaw>, curr: CpuRaw) -> CpuMetrics {
    let Some(prev) = prev else {
        return CpuMetrics {
            usage_percent: None,
            iowait_percent: None,
            steal_percent: None,
        };
    };

    if curr.total <= prev.total {
        return CpuMetrics {
            usage_percent: None,
            iowait_percent: None,
            steal_percent: None,
        };
    }

    let total_d = (curr.total - prev.total) as f64;
    let idle_d = curr.idle_all.saturating_sub(prev.idle_all) as f64;
    let iowait_d = curr.iowait.saturating_sub(prev.iowait) as f64;
    let steal_d = curr.steal.saturating_sub(prev.steal) as f64;

    CpuMetrics {
        usage_percent: Some((((total_d - idle_d) / total_d) * 100.0).clamp(0.0, 100.0)),
        iowait_percent: Some(((iowait_d / total_d) * 100.0).clamp(0.0, 100.0)),
        steal_percent: Some(((steal_d / total_d) * 100.0).clamp(0.0, 100.0)),
    }
}

pub fn parse_meminfo(block: &str) -> Option<(MemoryMetrics, SwapMetrics)> {
    let mut map: HashMap<&str, u64> = HashMap::new();
    for line in block.lines() {
        let mut parts = line.split_whitespace();
        let Some(key_raw) = parts.next() else {
            continue;
        };
        let key = key_raw.trim_end_matches(':');
        if let Some(val_str) = parts.next() {
            if let Ok(kb) = val_str.parse::<u64>() {
                map.insert(key, kb.saturating_mul(1024));
            }
        }
    }

    let total = *map.get("MemTotal")?;
    let available = *map.get("MemAvailable").or_else(|| map.get("MemFree"))?;
    let used = total.saturating_sub(available);
    let usage_percent = if total > 0 {
        (used as f64 / total as f64) * 100.0
    } else {
        0.0
    };

    let swap_total = *map.get("SwapTotal")?;
    let swap_free = *map.get("SwapFree")?;
    let swap_used = swap_total.saturating_sub(swap_free);
    let swap_percent = if swap_total > 0 {
        Some((swap_used as f64 / swap_total as f64) * 100.0)
    } else {
        None
    };

    Some((
        MemoryMetrics {
            total_bytes: total,
            used_bytes: used,
            available_bytes: available,
            usage_percent,
        },
        SwapMetrics {
            total_bytes: swap_total,
            used_bytes: swap_used,
            free_bytes: swap_free,
            usage_percent: swap_percent,
        },
    ))
}

pub fn parse_loadavg(line: &str) -> Option<LoadAverage> {
    let mut parts = line.split_whitespace();
    let one_min = parts.next()?.parse::<f64>().ok()?;
    let five_min = parts.next()?.parse::<f64>().ok()?;
    let fifteen_min = parts.next()?.parse::<f64>().ok()?;
    Some(LoadAverage {
        one_min,
        five_min,
        fifteen_min,
    })
}

pub fn parse_net_dev_line(line: &str, iface: &str) -> Option<NetRaw> {
    let (name, rest) = line.split_once(':')?;
    if name.trim() != iface {
        return None;
    }
    let cols: Vec<u64> = rest
        .split_whitespace()
        .filter_map(|s| s.parse::<u64>().ok())
        .collect();
    if cols.len() < 9 {
        return None;
    }
    Some(NetRaw {
        rx_bytes: cols[0],
        tx_bytes: cols[8],
    })
}

pub fn compute_network_metrics(
    iface: &str,
    prev: Option<NetRaw>,
    curr: NetRaw,
    elapsed_sec: Option<f64>,
) -> NetworkMetrics {
    let (rx_rate, tx_rate) = match (prev, elapsed_sec) {
        (Some(p), Some(dt)) if dt > 0.05 => {
            let rx = if curr.rx_bytes >= p.rx_bytes {
                Some((curr.rx_bytes - p.rx_bytes) as f64 / dt)
            } else {
                None
            };
            let tx = if curr.tx_bytes >= p.tx_bytes {
                Some((curr.tx_bytes - p.tx_bytes) as f64 / dt)
            } else {
                None
            };
            (rx, tx)
        }
        _ => (None, None),
    };

    NetworkMetrics {
        interface_name: iface.to_string(),
        rx_bytes_per_sec: rx_rate,
        tx_bytes_per_sec: tx_rate,
        rx_total_bytes: Some(curr.rx_bytes),
        tx_total_bytes: Some(curr.tx_bytes),
    }
}

pub fn parse_df_root(block: &str) -> Option<(String, u64, u64, u64)> {
    for line in block.lines().skip(1) {
        let cols: Vec<&str> = line.split_whitespace().collect();
        if cols.len() >= 6 && cols[5] == "/" {
            let fs = cols[0].to_string();
            let total = cols[1].parse::<u64>().ok()?;
            let used = cols[2].parse::<u64>().ok()?;
            let avail = cols[3].parse::<u64>().ok()?;
            return Some((fs, total, used, avail));
        }
    }
    None
}

pub fn parse_diskstats_line(line: &str, dev_name: &str) -> Option<DiskIoRaw> {
    let cols: Vec<&str> = line.split_whitespace().collect();
    if cols.len() < 10 || cols[2] != dev_name {
        return None;
    }
    let sectors_read = cols[5].parse::<u64>().ok()?;
    let sectors_written = cols[9].parse::<u64>().ok()?;
    Some(DiskIoRaw {
        sectors_read,
        sectors_written,
    })
}

pub fn compute_disk_metrics(
    filesystem: &str,
    total: u64,
    used: u64,
    available: u64,
    prev_io: Option<DiskIoRaw>,
    curr_io: Option<DiskIoRaw>,
    elapsed_sec: Option<f64>,
) -> DiskMetrics {
    let usage_percent = if total > 0 {
        (used as f64 / total as f64) * 100.0
    } else {
        0.0
    };

    let (read_bps, write_bps) = match (prev_io, curr_io, elapsed_sec) {
        (Some(p), Some(c), Some(dt)) if dt > 0.05 => {
            let r = if c.sectors_read >= p.sectors_read {
                Some(((c.sectors_read - p.sectors_read) * 512) as f64 / dt)
            } else {
                None
            };
            let w = if c.sectors_written >= p.sectors_written {
                Some(((c.sectors_written - p.sectors_written) * 512) as f64 / dt)
            } else {
                None
            };
            (r, w)
        }
        _ => (None, None),
    };

    DiskMetrics {
        mount_point: "/".to_string(),
        filesystem: filesystem.to_string(),
        total_bytes: total,
        used_bytes: used,
        available_bytes: available,
        usage_percent,
        read_bytes_per_sec: read_bps,
        write_bytes_per_sec: write_bps,
    }
}

/// Deduplicates cgroup paths so no parent/child or duplicate cgroups are double-counted.
pub fn deduplicate_cgroups(paths: &[String]) -> Vec<String> {
    let mut sorted: Vec<String> = paths
        .iter()
        .map(|p| p.trim().to_string())
        .filter(|p| !p.is_empty() && p.starts_with('/'))
        .collect();
    sorted.sort_by_key(|p| p.len());
    sorted.dedup();

    let mut result: Vec<String> = Vec::new();
    for path in sorted {
        let has_ancestor = result.iter().any(|existing| {
            path == *existing || path.starts_with(&format!("{}/", existing.trim_end_matches('/')))
        });
        if !has_ancestor {
            result.push(path);
        }
    }
    result
}

pub fn parse_systemctl_show(output: &str) -> HashMap<String, ServiceMeta> {
    let mut result = HashMap::new();
    for block in output.split("\n\n") {
        let mut id = None;
        let mut load_state = String::new();
        let mut active_state = String::new();
        let mut sub_state = String::new();
        let mut control_group = None;
        let mut active_enter_usec = None;

        for line in block.lines() {
            if let Some((k, v)) = line.split_once('=') {
                match k {
                    "Id" => id = Some(v.trim().to_string()),
                    "LoadState" => load_state = v.trim().to_string(),
                    "ActiveState" => active_state = v.trim().to_string(),
                    "SubState" => sub_state = v.trim().to_string(),
                    "ControlGroup" => {
                        let cg = v.trim();
                        if !cg.is_empty() {
                            control_group = Some(cg.to_string());
                        }
                    }
                    "ActiveEnterTimestampMonotonic" => {
                        active_enter_usec = v.trim().parse::<u64>().ok().filter(|&x| x > 0);
                    }
                    _ => {}
                }
            }
        }

        if let Some(unit) = id {
            result.insert(
                unit,
                ServiceMeta {
                    load_state,
                    active_state,
                    sub_state,
                    control_group,
                    active_enter_monotonic_usec: active_enter_usec,
                },
            );
        }
    }
    result
}

#[derive(Debug, Clone, Default)]
pub struct CgroupSample {
    pub usage_usec: Option<u64>,
    pub memory_bytes: Option<u64>,
    pub pids: Option<u64>,
}

pub struct SampleWindow {
    pub elapsed_sec: Option<f64>,
    pub cpu_cores: u32,
    pub total_memory_bytes: u64,
    pub uptime_sec: f64,
}

pub fn build_project_metrics(
    config: &ProjectConfig,
    services_meta: &HashMap<String, ServiceMeta>,
    cgroup_samples: &HashMap<String, CgroupSample>,
    prev_cpu_usec: &mut HashMap<String, u64>,
    window: &SampleWindow,
) -> ProjectMetrics {
    let mut service_statuses = Vec::new();
    let mut raw_cgroups = Vec::new();
    let mut active_count = 0usize;
    let mut missing_cgroups = Vec::new();
    let mut unavailable_units = Vec::new();
    let mut max_uptime_sec: Option<f64> = None;

    for unit in &config.services {
        if let Some(meta) = services_meta.get(unit) {
            if meta.load_state != "loaded" {
                unavailable_units.push(unit.clone());
            }
            let is_active = meta.active_state == "active";
            if is_active {
                active_count += 1;
                if let Some(enter_usec) = meta.active_enter_monotonic_usec {
                    let up = (window.uptime_sec - (enter_usec as f64 / 1_000_000.0)).max(0.0);
                    max_uptime_sec = Some(match max_uptime_sec {
                        Some(prev) => prev.max(up),
                        None => up,
                    });
                }
            }
            if let Some(cg) = &meta.control_group {
                raw_cgroups.push(cg.clone());
            } else if is_active {
                missing_cgroups.push(unit.clone());
            }
            service_statuses.push(ProjectServiceStatus {
                unit: unit.clone(),
                active_state: meta.active_state.clone(),
                sub_state: meta.sub_state.clone(),
                cgroup_path: meta.control_group.clone(),
            });
        } else {
            unavailable_units.push(unit.clone());
            missing_cgroups.push(unit.clone());
            service_statuses.push(ProjectServiceStatus {
                unit: unit.clone(),
                active_state: "unknown".to_string(),
                sub_state: "unknown".to_string(),
                cgroup_path: None,
            });
        }
    }

    let total_units = config.services.len();
    if active_count == 0 && unavailable_units.is_empty() && total_units > 0 {
        prev_cpu_usec.remove(&config.id);
        let state = service_statuses
            .first()
            .map(|unit| unit.active_state.as_str())
            .unwrap_or("inactive");
        let (status, label) = match state {
            "failed" => ("degraded", "Failed"),
            "activating" => ("degraded", "Activating"),
            "deactivating" => ("degraded", "Deactivating"),
            _ => ("inactive", "Inactive"),
        };
        return ProjectMetrics {
            id: config.id.clone(),
            name: config.name.clone(),
            status: status.to_string(),
            status_label: label.to_string(),
            attribution_verified: true,
            attribution_note: None,
            cpu_percent: None,
            memory_bytes: None,
            memory_percent: None,
            process_count: None,
            uptime_seconds: None,
            services: service_statuses,
        };
    }

    let unique_cgroups = deduplicate_cgroups(&raw_cgroups);
    let mut total_cpu_usec: u64 = 0;
    let mut total_mem_bytes: u64 = 0;
    let mut total_pids: u64 = 0;
    let mut has_cpu = !unique_cgroups.is_empty();
    let mut has_mem = !unique_cgroups.is_empty();
    let mut has_pids = !unique_cgroups.is_empty();
    let mut seen_paths = HashSet::new();

    for cg in &unique_cgroups {
        if !seen_paths.insert(cg.clone()) {
            continue;
        }
        if let Some(sample) = cgroup_samples.get(cg) {
            match sample.usage_usec {
                Some(u) => total_cpu_usec = total_cpu_usec.saturating_add(u),
                None => has_cpu = false,
            }
            match sample.memory_bytes {
                Some(m) => total_mem_bytes = total_mem_bytes.saturating_add(m),
                None => has_mem = false,
            }
            match sample.pids {
                Some(p) => total_pids = total_pids.saturating_add(p),
                None => has_pids = false,
            }
        } else {
            has_cpu = false;
            has_mem = false;
            has_pids = false;
        }
    }

    let attribution_verified =
        unavailable_units.is_empty() && missing_cgroups.is_empty() && has_cpu && has_mem;
    let attribution_note = if !unavailable_units.is_empty() {
        Some(format!(
            "Service unavailable: {}",
            unavailable_units.join(", ")
        ))
    } else if !missing_cgroups.is_empty() {
        Some(format!(
            "Unverified cgroup for: {}",
            missing_cgroups.join(", ")
        ))
    } else if !has_cpu || !has_mem {
        Some("Cgroup stats unavailable for one or more services".to_string())
    } else {
        None
    };

    let cpu_percent = if has_cpu {
        let prev = prev_cpu_usec.insert(config.id.clone(), total_cpu_usec);
        match (prev, window.elapsed_sec) {
            (Some(p), Some(dt)) if dt > 0.05 && total_cpu_usec >= p && window.cpu_cores > 0 => {
                let delta_usec = (total_cpu_usec - p) as f64;
                let capacity_usec = dt * 1_000_000.0 * (window.cpu_cores as f64);
                Some(((delta_usec / capacity_usec) * 100.0).clamp(0.0, 100.0))
            }
            _ => None,
        }
    } else {
        prev_cpu_usec.remove(&config.id);
        None
    };

    let memory_bytes = if has_mem { Some(total_mem_bytes) } else { None };
    let memory_percent = if has_mem && window.total_memory_bytes > 0 {
        Some((total_mem_bytes as f64 / window.total_memory_bytes as f64) * 100.0)
    } else {
        None
    };
    let process_count = if has_pids { Some(total_pids) } else { None };

    let (status, status_label) = if !attribution_verified && active_count == 0 {
        ("unverified".to_string(), "Unavailable".to_string())
    } else if active_count == total_units && total_units > 0 {
        (
            "active".to_string(),
            format!("{}/{} running", active_count, total_units),
        )
    } else if active_count > 0 {
        (
            "degraded".to_string(),
            format!("{}/{} running", active_count, total_units),
        )
    } else {
        ("inactive".to_string(), format!("0/{} running", total_units))
    };

    ProjectMetrics {
        id: config.id.clone(),
        name: config.name.clone(),
        status,
        status_label,
        attribution_verified,
        attribution_note,
        cpu_percent,
        memory_bytes,
        memory_percent,
        process_count,
        uptime_seconds: max_uptime_sec,
        services: service_statuses,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cpu_handles_normal_delta_and_counter_reset() {
        let prev = parse_proc_stat_cpu("cpu  1000 0 500 8000 500 0 0 0 0 0").unwrap();
        let curr = parse_proc_stat_cpu("cpu  1500 0 700 8200 600 0 0 0 0 0").unwrap();
        let m = compute_cpu_metrics(Some(prev), curr);
        // total delta = 1000, idle delta = 200+100 = 300 => usage = 70%
        assert!((m.usage_percent.unwrap() - 70.0).abs() < 0.01);
        assert!((m.iowait_percent.unwrap() - 10.0).abs() < 0.01);

        // Reset case: curr.total < prev.total
        let reset = parse_proc_stat_cpu("cpu  10 0 5 100 0 0 0 0 0 0").unwrap();
        let m_reset = compute_cpu_metrics(Some(curr), reset);
        assert!(m_reset.usage_percent.is_none());
    }

    #[test]
    fn meminfo_uses_mem_available_and_separates_swap() {
        let raw = "\
MemTotal:       16370684 kB
MemFree:         7648876 kB
MemAvailable:   13574468 kB
SwapTotal:       2097148 kB
SwapFree:        2032556 kB
";
        let (mem, swap) = parse_meminfo(raw).unwrap();
        assert_eq!(mem.total_bytes, 16370684 * 1024);
        assert_eq!(mem.available_bytes, 13574468 * 1024);
        assert_eq!(mem.used_bytes, (16370684 - 13574468) * 1024);
        assert_eq!(swap.used_bytes, (2097148 - 2032556) * 1024);
    }

    #[test]
    fn deduplicate_cgroups_prevents_double_counting() {
        let paths = vec![
            "/x.slice/x-assistant.slice/x-assistant-staging.slice/x-assistant-staging-api.service"
                .to_string(),
            "/x.slice/x-assistant.slice/x-assistant-staging.slice".to_string(),
            "/system.slice/x-assistant-api.service".to_string(),
            "/system.slice/x-assistant-api.service".to_string(),
        ];
        let deduped = deduplicate_cgroups(&paths);
        assert_eq!(deduped.len(), 2);
        assert!(
            deduped.contains(&"/x.slice/x-assistant.slice/x-assistant-staging.slice".to_string())
        );
        assert!(deduped.contains(&"/system.slice/x-assistant-api.service".to_string()));
    }

    #[test]
    fn example_handles_active_inactive_and_unavailable_states() {
        let cfg = ProjectConfig {
            id: "Example".to_string(),
            name: "Example".to_string(),
            services: vec!["Example.service".to_string()],
        };

        let window = SampleWindow {
            elapsed_sec: Some(2.0),
            cpu_cores: 4,
            total_memory_bytes: 16 * 1024 * 1024 * 1024,
            uptime_sec: 1500.0,
        };
        // 1. Active state with verified cgroup
        let active_show = "\
Id=Example.service
LoadState=loaded
ActiveState=active
SubState=running
ActiveEnterTimestampMonotonic=1000000000
ControlGroup=/system.slice/Example.service
";
        let meta_active = parse_systemctl_show(active_show);
        let mut cg_samples = HashMap::new();
        cg_samples.insert(
            "/system.slice/Example.service".to_string(),
            CgroupSample {
                usage_usec: Some(2_000_000),
                memory_bytes: Some(200 * 1024 * 1024),
                pids: Some(38),
            },
        );
        let mut prev_cpu = HashMap::new();
        prev_cpu.insert("Example".to_string(), 1_000_000);

        let m_active =
            build_project_metrics(&cfg, &meta_active, &cg_samples, &mut prev_cpu, &window);
        assert_eq!(m_active.status, "active");
        assert_eq!(m_active.status_label, "1/1 running");
        assert!(m_active.attribution_verified);
        // 1_000_000 usec / (2.0s * 1_000_000 * 4 cores) * 100 = 12.5%
        assert!((m_active.cpu_percent.unwrap() - 12.5).abs() < 0.01);
        assert_eq!(m_active.memory_bytes, Some(200 * 1024 * 1024));
        assert_eq!(m_active.process_count, Some(38));
        assert!((m_active.uptime_seconds.unwrap() - 500.0).abs() < 0.01);

        // 2. Inactive/stopped state (no fabricated metrics, clean inactive status)
        let inactive_show = "\
Id=Example.service
LoadState=loaded
ActiveState=inactive
SubState=dead
ActiveEnterTimestampMonotonic=0
ControlGroup=
";
        let meta_inactive = parse_systemctl_show(inactive_show);
        let m_inactive = build_project_metrics(
            &cfg,
            &meta_inactive,
            &HashMap::new(),
            &mut prev_cpu,
            &window,
        );
        assert_eq!(m_inactive.status, "inactive");
        assert_eq!(m_inactive.status_label, "Inactive");
        assert!(m_inactive.attribution_verified);
        assert!(m_inactive.cpu_percent.is_none());
        assert!(m_inactive.memory_bytes.is_none());
        assert!(m_inactive.process_count.is_none());
        assert!(!prev_cpu.contains_key("Example"));

        // 3. Unavailable/not-found state
        let not_found_show = "\
Id=Example.service
LoadState=not-found
ActiveState=inactive
SubState=dead
";
        let meta_unavail = parse_systemctl_show(not_found_show);
        let m_unavail =
            build_project_metrics(&cfg, &meta_unavail, &HashMap::new(), &mut prev_cpu, &window);
        assert_eq!(m_unavail.status, "unverified");
        assert!(!m_unavail.attribution_verified);
        assert!(m_unavail
            .attribution_note
            .as_deref()
            .unwrap()
            .contains("Example.service"));
    }
}
