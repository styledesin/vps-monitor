# Security policy

VPS Monitor uses the operating system's OpenSSH client. Confirm every host fingerprint against a trusted source before adding it to your OpenSSH known hosts. If a host key changes, verify the change with the administrator before editing known hosts. VPS Monitor requires a previously trusted key and does not manage known hosts.

Use a dedicated, unprivileged SSH user where practical. Keep private keys in your normal SSH tooling. Alias mode intentionally honors your local SSH configuration, including configured jump hosts and proxy commands. Only use aliases from a trusted configuration.

When the repository is public, use GitHub's private vulnerability reporting if it is enabled. If that channel is unavailable, request a private contact through the maintainer's GitHub profile. Omit vulnerable details, credentials and internal infrastructure from public issues. [Maintainer profile](https://github.com/styledesin)

A useful private report includes affected versions, the impact, a minimal synthetic reproduction, and any known mitigation. Never send a private key or live credential.