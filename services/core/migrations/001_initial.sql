-- INFERNO Core Service — initial schema (Milestone 1).
-- Ten requested tables plus indexes. Timestamps are UTC RFC3339 strings.
-- Additional tables (device policies, schedule days, network snapshots) are
-- intentionally deferred to later migrations so this baseline stays small.

CREATE TABLE settings (
    key         TEXT PRIMARY KEY,
    value       TEXT NOT NULL,
    updated_at  TEXT NOT NULL
);

CREATE TABLE policies (
    id              TEXT PRIMARY KEY,
    name            TEXT NOT NULL,
    description     TEXT NOT NULL DEFAULT '',
    fail_behavior   TEXT NOT NULL DEFAULT 'fail-open' CHECK (fail_behavior IN ('fail-open', 'fail-closed')),
    created_at      TEXT NOT NULL,
    updated_at      TEXT NOT NULL
);

CREATE TABLE categories (
    id            TEXT PRIMARY KEY,
    name          TEXT NOT NULL,
    description   TEXT NOT NULL DEFAULT '',
    enabled       INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
    rule_count    INTEGER NOT NULL DEFAULT 0,
    last_updated  TEXT NOT NULL,
    position      INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE devices (
    id           TEXT PRIMARY KEY,
    name         TEXT NOT NULL,
    ip_address   TEXT NOT NULL UNIQUE,
    mac_address  TEXT,
    hostname     TEXT,
    connection   TEXT NOT NULL DEFAULT 'Unknown' CHECK (connection IN ('Wi-Fi', 'Ethernet', 'Unknown')),
    status       TEXT NOT NULL DEFAULT 'online' CHECK (status IN ('online', 'away', 'offline')),
    policy_id    TEXT REFERENCES policies(id) ON DELETE SET NULL,
    first_seen   TEXT NOT NULL,
    last_seen    TEXT NOT NULL,
    created_at   TEXT NOT NULL,
    updated_at   TEXT NOT NULL
);
CREATE INDEX idx_devices_status ON devices(status);
CREATE INDEX idx_devices_last_seen ON devices(last_seen);

CREATE TABLE domain_rules (
    id          TEXT PRIMARY KEY,
    domain      TEXT NOT NULL,
    action      TEXT NOT NULL CHECK (action IN ('block', 'allow')),
    category    TEXT NOT NULL DEFAULT 'Custom',
    note        TEXT NOT NULL DEFAULT '',
    enabled     INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
    scope       TEXT NOT NULL DEFAULT 'global' CHECK (scope IN ('global', 'device')),
    device_id   TEXT REFERENCES devices(id) ON DELETE CASCADE,
    source      TEXT NOT NULL DEFAULT 'user',
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
);
CREATE INDEX idx_domain_rules_domain ON domain_rules(domain);
CREATE INDEX idx_domain_rules_scope ON domain_rules(scope, device_id);
CREATE INDEX idx_domain_rules_enabled ON domain_rules(enabled);

CREATE TABLE blocklist_sources (
    id           TEXT PRIMARY KEY,
    name         TEXT NOT NULL,
    description  TEXT NOT NULL DEFAULT '',
    url          TEXT NOT NULL,
    category     TEXT NOT NULL,
    enabled      INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
    license      TEXT NOT NULL DEFAULT '',
    attribution  TEXT NOT NULL DEFAULT '',
    version      TEXT NOT NULL DEFAULT '',
    checksum     TEXT NOT NULL DEFAULT '',
    domain_count INTEGER NOT NULL DEFAULT 0,
    status       TEXT NOT NULL DEFAULT 'never-updated',
    last_update  TEXT,
    last_error   TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_blocklist_sources_category ON blocklist_sources(category, enabled);

CREATE TABLE dns_events (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp     TEXT NOT NULL,
    domain        TEXT NOT NULL,
    client_ip     TEXT,
    device_id     TEXT REFERENCES devices(id) ON DELETE SET NULL,
    decision      TEXT NOT NULL CHECK (decision IN ('allowed', 'blocked')),
    category      TEXT NOT NULL DEFAULT '',
    source        TEXT NOT NULL DEFAULT '',
    response_code TEXT NOT NULL DEFAULT '',
    query_type    TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_dns_events_timestamp ON dns_events(timestamp);
CREATE INDEX idx_dns_events_domain ON dns_events(domain);
CREATE INDEX idx_dns_events_decision ON dns_events(decision);
CREATE INDEX idx_dns_events_device ON dns_events(device_id, timestamp);

CREATE TABLE schedules (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    days        TEXT NOT NULL DEFAULT '[]',
    start_time  TEXT NOT NULL,
    end_time    TEXT NOT NULL,
    categories  TEXT NOT NULL DEFAULT '[]',
    devices     TEXT NOT NULL DEFAULT '[]',
    enabled     INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
);
CREATE INDEX idx_schedules_enabled ON schedules(enabled);

CREATE TABLE service_events (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp  TEXT NOT NULL,
    level      TEXT NOT NULL CHECK (level IN ('info', 'warning', 'error')),
    component  TEXT NOT NULL,
    message    TEXT NOT NULL,
    detail     TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_service_events_timestamp ON service_events(timestamp);

CREATE TABLE update_history (
    id         TEXT PRIMARY KEY,
    component  TEXT NOT NULL CHECK (component IN ('Application', 'Blocklist', 'Definitions')),
    version    TEXT NOT NULL,
    timestamp  TEXT NOT NULL,
    status     TEXT NOT NULL CHECK (status IN ('success', 'failed')),
    detail     TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_update_history_timestamp ON update_history(timestamp);
