use serde::{Deserialize, Serialize};
use std::{collections::HashSet, net::IpAddr};

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Server {
    pub id: String,
    pub name: String,
    pub target: Target,
    pub services: Vec<Service>,
}

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(tag = "kind", rename_all = "lowercase", deny_unknown_fields)]
pub enum Target {
    Alias {
        alias: String,
    },
    Direct {
        host: String,
        port: u16,
        user: String,
    },
}

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct Service {
    pub name: String,
    pub unit: String,
}

fn identifier(value: &str, limit: usize, extras: &[u8]) -> bool {
    value.len() <= limit
        && value
            .as_bytes()
            .first()
            .is_some_and(u8::is_ascii_alphanumeric)
        && value
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || extras.contains(&b))
}

fn name(value: &str) -> bool {
    !value.trim().is_empty() && value.len() <= 120 && !value.chars().any(char::is_control)
}

impl Server {
    pub fn validate(&self) -> Result<(), &'static str> {
        if !identifier(&self.id, 64, b"-_") || !name(&self.name) {
            return Err("Enter a server name of up to 120 bytes.");
        }
        match &self.target {
            Target::Alias { alias } if !identifier(alias, 253, b"-_.") => {
                return Err(
                    "Enter an SSH alias using letters, digits, dots, underscores or hyphens.",
                );
            }
            Target::Direct { host, port, user } => {
                let domain = host.len() <= 253
                    && host
                        .trim_end_matches('.')
                        .split('.')
                        .all(|part| identifier(part, 63, b"-") && !part.ends_with('-'));
                if !(domain || host.parse::<IpAddr>().is_ok()) {
                    return Err("Enter a DNS hostname or an IPv4 or IPv6 address.");
                }
                if *port == 0 || !identifier(user, 64, b"-_.") {
                    return Err("Enter an SSH port from 1 to 65535 and a valid username.");
                }
            }
            Target::Alias { .. } => {}
        }
        let mut units = HashSet::new();
        if self.services.len() > 24 {
            return Err("A server can have up to 24 monitored services.");
        }
        for service in &self.services {
            if !name(&service.name)
                || !identifier(&service.unit, 200, b"-_.@:")
                || !service.unit.ends_with(".service")
                || !units.insert(&service.unit)
            {
                return Err(
                    "Use unique .service unit names and give each service a friendly name.",
                );
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn server(target: Target) -> Server {
        Server {
            id: "test".into(),
            name: "Test".into(),
            target,
            services: vec![],
        }
    }

    #[test]
    fn validates_ipv6_ports_and_users() {
        let direct = |host: &str, port, user: &str| Target::Direct {
            host: host.into(),
            port,
            user: user.into(),
        };
        assert!(server(direct("2001:db8::5", 2222, "monitor"))
            .validate()
            .is_ok());
        for target in [
            direct("-oProxyCommand=bad", 22, "monitor"),
            direct("example..test", 22, "monitor"),
            direct("192.0.2.10", 0, "monitor"),
            direct("192.0.2.10", 22, "user@host"),
        ] {
            assert!(server(target).validate().is_err());
        }
    }

    #[test]
    fn rejects_shell_syntax_and_duplicate_units() {
        let mut valid = server(Target::Alias {
            alias: "demo_staging".into(),
        });
        for unit in [
            "-value.service",
            "demo;echo bad.service",
            "demo$(x).service",
            "demo\n.service",
            "demo*.service",
        ] {
            valid.services = vec![Service {
                name: "Example".into(),
                unit: unit.into(),
            }];
            assert!(valid.validate().is_err());
        }
        valid.services[0].unit = "worker@2.service".into();
        assert!(valid.validate().is_ok());
        valid.services.push(valid.services[0].clone());
        assert!(valid.validate().is_err());
        valid.services.clear();
        valid.target = Target::Alias {
            alias: "-Fcustom".into(),
        };
        assert!(valid.validate().is_err());
    }
}
