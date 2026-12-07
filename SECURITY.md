# Security Policy

## Supported versions

Security fixes target the latest `main` branch and the most recent tagged release.

## Reporting a vulnerability

**Do not open a public GitHub issue for security reports.**

Email `security@sabrware.example` (replace with the maintained address before
publishing the repository) with:

- affected component and version/commit,
- a minimal reproduction or PoC,
- your assessment of impact and severity.

You will receive an acknowledgement within 5 business days. We credit reporters
in release notes by default; tell us if you prefer to remain anonymous.

## Scope and design invariants

The following properties are part of INFERNO's security design. Reports about
violations of these invariants are especially welcome:

- The desktop app is **unprivileged**; all privileged operations belong to the
  Core Service.
- The IPC transport (Windows named pipe / Unix domain socket) authenticates the
  client with an HMAC-SHA256 challenge over a per-install key stored with
  restrictive permissions; the Windows transport additionally verifies the
  client process token SID and restricts the pipe DACL by SDDL.
- Internal errors and stack traces are never returned over IPC; error codes are
  a stable vocabulary (`docs/IPC_PROTOCOL.md`).
- Stored settings are validated against the frontend schema before persisting;
  malformed values cannot poison the database.
- Diagnostics exports contain no credentials, tokens, or browsing content.

## Known limitations (honest disclosure)

- DNS filtering, network mitigation, and Windows service registration are not
  implemented yet (see the README roadmap). The app reports connection state
  honestly and never claims active protection.
- The update pipeline (application auto-update, blocklist fetch) is not live;
  the Updates screen is simulated and labeled as such.
