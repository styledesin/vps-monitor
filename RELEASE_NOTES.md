# VPS Monitor 0.1.0

Initial release candidate for Windows x64. VPS Monitor displays CPU, memory, swap, root disk, network rates, and service metrics gathered from a selected Linux server through OpenSSH. It supports multiple locally saved server profiles, manual and automatic refresh, SSH connection testing, and a demo with simulated data.

The initial release is scoped to Windows x64. Remote service metrics depend on systemd, cgroup v2 accounting, and the SSH user's read access. Add an already trusted host to OpenSSH before connecting. Unsigned Windows builds may show a SmartScreen prompt.

Each distributed installer should be listed in SHA256SUMS.txt. Compare the installer digest using Get-FileHash with the SHA256 algorithm. See the README for setup and limitations.