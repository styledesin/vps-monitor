# Contributing

See the README for Windows development prerequisites and validation commands. Keep the Rust backend responsible for SSH and validation and the React frontend responsible for presentation. New commands must keep the app read-only. Include tests for parsers, input validation and connection lifecycle changes.

For bugs, include your Windows, remote Linux and systemd versions when relevant. Use the built-in demo or RFC 5737 addresses and fictional names in screenshots, fixtures and reports. Remove usernames, internal hosts, key paths, fingerprints and tokens from examples. Report suspected vulnerabilities through the path in [SECURITY.md](SECURITY.md).

Before a pull request, run lint, tests, formatting, Clippy and the production build. Changes to packaging should also be built and smoke-tested on Windows.