# Recovery Guide (design — enforcement lands in Milestones 5, 6, 8)

SabrWare / INFERNO is built so that no protection change can leave a user without a documented way back online.

## Rules that apply now

- The Core Service never modifies network configuration in Milestone 1.
- Database migrations are transactional and checksum-verified; a mismatch stops startup instead of corrupting state.
- Service shutdown is bounded by `INFERNO_SHUTDOWN_TIMEOUT` (default 15 s).

## Rules for network changes (Milestone 5+)

1. Read current adapter DNS configuration.
2. Persist a `network_snapshots` record containing only the settings INFERNO changes.
3. Validate the requested change.
4. Ask for explicit user authorization.
5. Apply the change.
6. Test DNS resolution, internet connectivity and filtering.
7. Keep the change only if all three checks pass; otherwise restore the snapshot.
8. Expose **Restore Network Settings** in the UI at all times.

Nothing is reset globally; only INFERNO-owned changes are restored. Adapters are never disabled silently.

## Rules for fail-closed / Strict Mode (Milestone 8+)

- Fail-open is the default and is never overridden silently.
- Fail-closed requires an explicit user choice and a confirmed recovery path before activation.
- Strict Mode is a preference, not an unbreakable barrier: it must not hide the app, block uninstallation, create hidden persistence or disable Windows recovery tools.

## Uninstall (Milestone 22)

Stop service → remove only INFERNO-owned firewall rules → restore any active network snapshot → ask whether to keep user data → remove service registration → remove application files. Unrelated Windows configuration is never deleted.
