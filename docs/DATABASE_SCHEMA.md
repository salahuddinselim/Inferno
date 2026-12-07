# Database Schema (Milestone 1)

SQLite via `modernc.org/sqlite` (pure Go, no cgo). WAL mode, `foreign_keys=1`, `busy_timeout=5000`, `synchronous=NORMAL`. Timestamps are UTC RFC3339 strings; booleans are `INTEGER 0/1`. SQL is embedded in the binary from `services/core/migrations/*.sql`.

## Migration safety

`schema_migrations(version, name, checksum, applied_at)` is created by the migration runner (not by the SQL file). Migrations run in version order inside a transaction. Already-applied migrations are checksum-verified; a mismatch stops startup instead of running against an unexpected schema.

## Initial tables (exactly ten)

| Table | Primary key | Purpose |
| --- | --- | --- |
| `settings` | `key` | JSON settings blob (`app.settings`) |
| `categories` | `id` | Eight filter categories with independent enable flags |
| `devices` | `id` | Managed devices with status, policy reference and last seen |
| `domain_rules` | `id` | Allow/block rules with domain, category, scope and source |
| `policies` | `id` | Named policies with fail-open/fail-closed preference |
| `blocklist_sources` | `id` | Source metadata, license, attribution, checksum, status |
| `dns_events` | `id` | Domain-level decisions — no URLs or page contents |
| `schedules` | `id` | Weekly schedules with JSON day/category/device arrays |
| `service_events` | `id` | Structured events used by diagnostics |
| `update_history` | `id` | Application/blocklist/definition update results |

## Foreign keys

- `devices.policy_id → policies.id` (`ON DELETE SET NULL`)
- `domain_rules.device_id → devices.id` (`ON DELETE CASCADE`)
- `dns_events.device_id → devices.id` (`ON DELETE SET NULL`)

## Indexes

Status/last-seen on devices; domain/scope/enabled on domain_rules; category/enabled on blocklist_sources; timestamp/domain/decision/device on dns_events; timestamp on service_events and update_history; enabled on schedules.

## Extensibility

Device policy assignments, schedule days/devices as relational tables, blocklist update history and network snapshots are deliberately deferred to later migrations. This keeps the initial schema small while preserving a clean migration path.

## Integrity

`PRAGMA integrity_check` and `PRAGMA foreign_key_check` run at startup and on the health interval. Failures set the database health component to `critical` and are surfaced in diagnostics.
