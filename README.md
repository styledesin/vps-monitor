# VPS Monitor

<img src="src-tauri/icons/128x128.png" width="64" height="64" alt="VPS Monitor icon">

A Windows desktop dashboard for Linux VPS resources and systemd services, built with Tauri, Rust and React. Read metrics over an existing OpenSSH setup and keep several server profiles on your computer.

## Demo screenshots

The Windows app running in demo mode with synthetic data.

![Resource dashboard in demo mode](docs/screenshots/demo-dashboard.jpg)

![Systemd service cards in demo mode](docs/screenshots/demo-services.jpg)

## Features

- CPU utilization and core count, available RAM, swap, root filesystem usage and throughput, uptime, load and network counters.
- Systemd state plus CPU, memory and task counts when cgroup v2 exposes them. CPU percentages on service cards are relative to the entire server.
- Configurable server profiles, direct SSH or an OpenSSH alias, connection testing, manual refresh, automatic refresh, pause and retry after failure.
- An isolated demo with simulated readings and an example outage.

## Install and get started

The initial desktop target is Windows x64 with Microsoft Edge WebView2 Runtime and Windows OpenSSH Client. The monitored server needs Linux with bash, procfs and GNU core utilities. Service monitoring also needs systemd. Desktop verification covers Windows x64 only. Live SSH collection was tested against Ubuntu 24.04 LTS with systemd 255 and cgroup v2. Windows on ARM, macOS, and Linux desktop builds are unverified.

1. When 0.1.0 is published, download the Windows x64 NSIS setup executable or MSI and its accompanying SHA-256 manifest from [VPS Monitor releases](https://github.com/styledesin/vps-monitor/releases). Until then, build an installer using the instructions below.
2. Compare the installer's digest with its entry in the manifest, for example with PowerShell's Get-FileHash command. Both installers are unsigned, so Windows may show an unknown-publisher or SmartScreen prompt. Verify the digest before running the installer. The MSI requires administrator rights. In an unattended MSI install, select `MainProgram` to install the application and choose shortcut features separately.
3. Obtain the server host key fingerprint from a trusted source such as the hosting console or your administrator. Make a normal OpenSSH connection in a terminal and accept the key only after comparing the fingerprint. For nondefault ports, use the same port when adding the host to known hosts.
4. Set up a key in OpenSSH. For an encrypted key, load it into your OpenSSH agent first. Test your alias or direct connection with the terminal client.
5. Open VPS Monitor and select **Add server**. Supply a friendly name, an SSH config alias or the hostname, port and username. Save the profile or use **Test SSH connection** first. Test connection performs SSH authentication and read-only Linux discovery.
6. Select the server and choose **Connect**. **Explore demo** displays synthetic readings independently of your SSH setup.

## Configure a server

OpenSSH aliases use your existing user configuration. This supports settings such as **IdentityFile** and **ProxyJump** from a trusted local configuration. Direct host mode bypasses SSH configuration aliases and uses default identity files, the SSH agent, and the normal known-host stores. See the [synthetic alias example](examples/ssh_config.example). Never commit your own SSH config.

In **Edit server**, add a friendly label and a canonical unit such as **example-worker.service**. Use literal unit names with letters, digits, dots, hyphens, underscores, colons or @. You can edit or remove these entries before saving. The app monitors one selected server at a time. The refresh setting is shared by live profiles.

## Security and privacy

The dashboard starts disconnected. The Rust backend validates targets and unit names before opening a connection. OpenSSH uses strict host-key checking and batch public-key authentication with agent forwarding, port forwarding and host-key updates disabled. Alias mode uses trusted local SSH configuration. The desktop bridge accepts server settings and monitoring controls without accepting user-supplied commands. The remote collector reads Linux counters and queries systemd without using root. OpenSSH error text is reduced to fixed messages before display.

Connection profiles and the refresh setting live in the current Windows user's WebView2 data. Hostname and username are local settings, stored unencrypted under the user's profile. The app has no password or private-key storage. Chart data stays in memory. Closing the window hides it in the tray. Use **Disconnect** to stop sampling or **Quit** in the tray to exit.

## Architecture and development

The React and TypeScript frontend uses Vite, Tailwind CSS and Recharts. It manages profiles, schedules non-overlapping requests and renders readings. Tauri exposes a small command bridge to the Rust backend. Rust manages a bounded OpenSSH session, parses Linux and systemd output, and clears a failed session before retry. The demo uses local TypeScript fixtures without invoking the SSH bridge.

On Windows, use PowerShell 7, Node.js 24 and npm, stable Rust with the x86_64-pc-windows-msvc target, Microsoft C++ Build Tools and a Windows SDK. Make sure WebView2 is installed. In PowerShell:

    npm ci
    npm run tauri -- dev
    npm run lint
    npm test
    npm run build
    cargo fmt --all --check --manifest-path src-tauri/Cargo.toml
    cargo clippy --locked --all-targets --manifest-path src-tauri/Cargo.toml -- -D warnings
    cargo test --locked --manifest-path src-tauri/Cargo.toml

To build the Windows installer:

    pwsh -NoProfile -File scripts/build-windows.ps1

Packaged files are written under **src-tauri/target/release/bundle**. The Windows MSI build needs WiX and VBS support for the WiX tooling. Tauri can fetch the packaging tools on the first build.

## Troubleshooting and limitations

- **Host verification failed.** Review known hosts and compare the fingerprint through a trusted channel. A changed key requires manual review.
- **SSH rejected public-key authentication.** Check the account, its authorized key and the availability of the private key or agent in the current Windows session.
- **Timed out or SSH closed.** Confirm TCP reachability, SSH configuration and the availability of bash on the remote Linux server. The dashboard retains the last good reading after a failure, labels it stale and retries with backoff.
- **Missing counters.** CPU and I/O rates require two samples. Cgroup v2 files can be unavailable when accounting is disabled or access is restricted. Task counts can include threads. A missing or unreadable value is shown with a dash. Disk use covers the root filesystem. Disk throughput requires a resolvable block device. Network counters use the default route interface when one is available.
- **No service card readings.** Use a canonical systemd service unit. Unit state updates every fifth successful sample, and a newly changed cgroup may need another sample before its counters appear.
- No bundled SSH server, remote service controls, disk history, cloud sync or background service is provided. While the app is in the tray, Windows may throttle WebView timers.

## Contributing and roadmap

See [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md) and [CHANGELOG.md](CHANGELOG.md). Planned work includes additional disk mounts, expanded Linux fixture coverage and verification of more desktop platforms.

## License

VPS Monitor and its original icon are MIT-licensed. See [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
