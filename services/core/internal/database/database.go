package database

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/sabrware/inferno/services/core/migrations"
	_ "modernc.org/sqlite"
)

var migrationsFS = migrations.FS

// DB wraps the SQLite connection with INFERNO-specific operations.
type DB struct {
	sql *sql.DB
}

// Open creates or opens the database and applies safe pragmas.
func Open(path string) (*DB, error) {
	if path == "" {
		return nil, errors.New("database path is empty")
	}
	dsn := "file:" + filepath.ToSlash(path) + "?_pragma=foreign_keys(1)&_pragma=journal_mode(WAL)&_pragma=busy_timeout(5000)&_pragma=synchronous(NORMAL)"
	raw, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, fmt.Errorf("open sqlite: %w", err)
	}
	raw.SetMaxOpenConns(1)
	raw.SetMaxIdleConns(1)
	db := &DB{sql: raw}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := raw.PingContext(ctx); err != nil {
		_ = raw.Close()
		return nil, fmt.Errorf("ping sqlite: %w", err)
	}
	return db, nil
}

// Raw exposes the underlying pool for repository code in later milestones.
func (d *DB) Raw() *sql.DB { return d.sql }

// Close closes all pooled connections.
func (d *DB) Close() error { return d.sql.Close() }

type migration struct {
	version  int
	name     string
	checksum string
	sql      string
}

// Migrate applies embedded migrations in order. Previously applied migrations
// are checksum-verified so tampering with the schema is detected.
func (d *DB) Migrate(ctx context.Context) ([]int, error) {
	entries, err := migrationsFS.ReadDir(".")
	if err != nil {
		return nil, fmt.Errorf("read migrations: %w", err)
	}
	var list []migration
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".sql") {
			continue
		}
		version, err := strconv.Atoi(strings.SplitN(entry.Name(), "_", 2)[0])
		if err != nil || version < 1 {
			return nil, fmt.Errorf("invalid migration name %q", entry.Name())
		}
		body, err := migrationsFS.ReadFile(entry.Name())
		if err != nil {
			return nil, fmt.Errorf("read migration %s: %w", entry.Name(), err)
		}
		sum := sha256.Sum256(body)
		list = append(list, migration{
			version:  version,
			name:     entry.Name(),
			checksum: hex.EncodeToString(sum[:]),
			sql:      string(body),
		})
	}
	sort.Slice(list, func(i, j int) bool { return list[i].version < list[j].version })

	if _, err := d.sql.ExecContext(ctx, `CREATE TABLE IF NOT EXISTS schema_migrations (
		version INTEGER PRIMARY KEY, name TEXT NOT NULL, checksum TEXT NOT NULL, applied_at TEXT NOT NULL)`); err != nil {
		return nil, fmt.Errorf("ensure migration table: %w", err)
	}

	var applied []int
	for _, m := range list {
		var storedName, storedChecksum string
		err := d.sql.QueryRowContext(ctx, `SELECT name, checksum FROM schema_migrations WHERE version = ?`, m.version).Scan(&storedName, &storedChecksum)
		switch {
		case err == nil:
			if storedChecksum != m.checksum || storedName != m.name {
				return nil, fmt.Errorf("migration %d was modified after being applied", m.version)
			}
			continue
		case !errors.Is(err, sql.ErrNoRows):
			return nil, fmt.Errorf("query migration %d: %w", m.version, err)
		}

		tx, err := d.sql.BeginTx(ctx, nil)
		if err != nil {
			return nil, fmt.Errorf("begin migration %d: %w", m.version, err)
		}
		if _, err := tx.ExecContext(ctx, m.sql); err != nil {
			_ = tx.Rollback()
			return nil, fmt.Errorf("apply migration %d: %w", m.version, err)
		}
		if _, err := tx.ExecContext(ctx, `INSERT INTO schema_migrations(version, name, checksum, applied_at) VALUES(?,?,?,?)`,
			m.version, m.name, m.checksum, time.Now().UTC().Format(time.RFC3339)); err != nil {
			_ = tx.Rollback()
			return nil, fmt.Errorf("record migration %d: %w", m.version, err)
		}
		if err := tx.Commit(); err != nil {
			return nil, fmt.Errorf("commit migration %d: %w", m.version, err)
		}
		applied = append(applied, m.version)
	}
	return applied, nil
}

// Probe verifies that the database connection is usable without a full integrity scan.
func (d *DB) Probe(ctx context.Context) error {
	var value int
	if err := d.sql.QueryRowContext(ctx, `SELECT 1`).Scan(&value); err != nil {
		return fmt.Errorf("database probe: %w", err)
	}
	if value != 1 {
		return errors.New("database probe returned an unexpected value")
	}
	return nil
}

// Integrity runs SQLite integrity and foreign-key checks.
func (d *DB) Integrity(ctx context.Context) error {
	var result string
	if err := d.sql.QueryRowContext(ctx, `PRAGMA integrity_check`).Scan(&result); err != nil {
		return fmt.Errorf("integrity check: %w", err)
	}
	if !strings.EqualFold(result, "ok") {
		return fmt.Errorf("integrity check failed: %s", result)
	}
	rows, err := d.sql.QueryContext(ctx, `PRAGMA foreign_key_check`)
	if err != nil {
		return fmt.Errorf("foreign key check: %w", err)
	}
	defer rows.Close()
	if rows.Next() {
		return errors.New("foreign key check found violations")
	}
	return rows.Err()
}

// SetSetting upserts a single JSON-encoded setting.
func (d *DB) SetSetting(ctx context.Context, key, value string) error {
	_, err := d.sql.ExecContext(ctx, `INSERT INTO settings(key, value, updated_at) VALUES(?,?,?)
		ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
		key, value, time.Now().UTC().Format(time.RFC3339))
	return err
}

// GetSetting returns a setting value and whether it exists.
func (d *DB) GetSetting(ctx context.Context, key string) (string, bool, error) {
	var value string
	err := d.sql.QueryRowContext(ctx, `SELECT value FROM settings WHERE key = ?`, key).Scan(&value)
	if errors.Is(err, sql.ErrNoRows) {
		return "", false, nil
	}
	if err != nil {
		return "", false, err
	}
	return value, true, nil
}

// RecordEvent appends a structured service event used by Diagnostics.
func (d *DB) RecordEvent(ctx context.Context, level, component, message, detail string) error {
	_, err := d.sql.ExecContext(ctx, `INSERT INTO service_events(timestamp, level, component, message, detail) VALUES(?,?,?,?,?)`,
		time.Now().UTC().Format(time.RFC3339), level, component, message, detail)
	return err
}

// SeedDefaults inserts the baseline categories, policy and settings. Existing
// user data is never overwritten.
func (d *DB) SeedDefaults(ctx context.Context) error {
	categories := []struct {
		id, name, description string
		enabled               int
		position              int
	}{
		{"adult", "Adult Content", "Age-inappropriate sites and explicit material.", 1, 0},
		{"pornography", "Pornography", "Explicit adult content domains.", 1, 1},
		{"gambling", "Gambling and Betting", "Betting, casinos and gambling services.", 1, 2},
		{"ads", "Advertisements", "Ad networks and banner delivery domains.", 1, 3},
		{"trackers", "Trackers", "Analytics and cross-site tracking endpoints.", 1, 4},
		{"malware", "Malware", "Known malicious and command-and-control domains.", 1, 5},
		{"phishing", "Phishing", "Credential harvesting and impersonation sites.", 1, 6},
		{"safesearch", "SafeSearch", "Enforces safe results where technically supported.", 0, 7},
	}
	now := time.Now().UTC().Format(time.RFC3339)
	tx, err := d.sql.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	for _, c := range categories {
		if _, err := tx.ExecContext(ctx, `INSERT OR IGNORE INTO categories(id,name,description,enabled,last_updated,position) VALUES(?,?,?,?,?,?)`,
			c.id, c.name, c.description, c.enabled, now, c.position); err != nil {
			return err
		}
	}
	if _, err := tx.ExecContext(ctx, `INSERT OR IGNORE INTO policies(id,name,description,fail_behavior,created_at,updated_at) VALUES(?,?,?,?,?,?)`,
		"default", "Default Policy", "Baseline policy applied to unassigned devices.", "fail-open", now, now); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `INSERT OR IGNORE INTO settings(key,value,updated_at) VALUES(?,?,?)`, "app.settings", DefaultSettingsJSON, now); err != nil {
		return err
	}
	// Default blocklist feeds. Status stays "never-updated" until the Core
	// Service fetches them.
	sources := []struct {
		id, name, description, url, category, license, attribution string
		enabled                                                    int
	}{
		{
			"ads-peter-lowe", "Peter Lowe's ad and tracking server list",
			"Ad and tracking servers.",
			"https://pgl.yoyo.org/adservers/serverlist.php?hostformat=hosts&showintro=0&mimetype=plaintext",
			"ads", "Free use with attribution", "Peter Lowe (pgl.yoyo.org)", 1,
		},
		{
			"malware-urlhaus", "URLhaus malicious hostfile",
			"Domains seen hosting malware by abuse.ch.",
			"https://malware-filter.gitlab.io/malware-filter/urlhaus-filter-hosts-online.txt",
			"malware", "CC0 / MIT", "abuse.ch URLhaus via malware-filter", 1,
		},
		{
			"phishing-army", "Phishing Army blocklist",
			"Active phishing domains.",
			"https://phishing.army/download/phishing_army_blocklist_extended.txt",
			"phishing", "CC BY-NC 4.0", "Phishing Army", 1,
		},
	}
	for _, source := range sources {
		if _, err := tx.ExecContext(ctx, `INSERT OR IGNORE INTO blocklist_sources(id,name,description,url,category,enabled,license,attribution,status) VALUES(?,?,?,?,?,?,?,?,?)`,
			source.id, source.name, source.description, source.url, source.category, source.enabled, source.license, source.attribution, "never-updated"); err != nil {
			return err
		}
	}
	return tx.Commit()
}

// DefaultSettingsJSON mirrors the frontend AppSettings shape. Later milestones
// will manage this through the settings repository and IPC.
const DefaultSettingsJSON = `{
  "appearance": {"theme":"system","glassOpacity":0.6,"animations":true,"density":"comfortable"},
  "general": {"launchOnStartup":false,"startMinimized":false,"showNotifications":true,"language":"en-US","defaultDashboardView":"overview"},
  "protection": {"defaultMode":"local","defaultCategories":["adult","pornography","gambling","malware","phishing"],"failBehavior":"fail-open"},
  "privacy": {"activityLogging":true,"logRetentionDays":30}
}`
