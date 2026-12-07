package repository

import (
	"context"
	"database/sql"
	"errors"
	"strings"
	"time"

	"github.com/sabrware/inferno/services/core/internal/apperror"
	"github.com/sabrware/inferno/services/core/internal/database"
)

// Settings, Devices, Rules and Events are the first repository abstractions.
// Screens never touch SQL; later IPC handlers will depend only on these interfaces.

type Setting struct {
	Key       string `json:"key"`
	Value     string `json:"value"`
	UpdatedAt string `json:"updatedAt"`
}

type Settings interface {
	Get(ctx context.Context, key string) (Setting, bool, error)
	Set(ctx context.Context, key, value string) error
}

type Device struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	IPAddress  string `json:"ipAddress"`
	MACAddress string `json:"macAddress,omitempty"`
	Hostname   string `json:"hostname,omitempty"`
	Connection string `json:"connection"`
	Status     string `json:"status"`
	PolicyID   string `json:"policyId,omitempty"`
	FirstSeen  string `json:"firstSeen"`
	LastSeen   string `json:"lastSeen"`
}

type Devices interface {
	Save(ctx context.Context, device Device) error
	Get(ctx context.Context, id string) (Device, bool, error)
	List(ctx context.Context) ([]Device, error)
}

type DomainRule struct {
	ID        string `json:"id"`
	Domain    string `json:"domain"`
	Action    string `json:"action"`
	Category  string `json:"category"`
	Note      string `json:"note"`
	Enabled   bool   `json:"enabled"`
	Scope     string `json:"scope"`
	DeviceID  string `json:"deviceId,omitempty"`
	Source    string `json:"source"`
	CreatedAt string `json:"createdAt"`
	UpdatedAt string `json:"updatedAt"`
}

type Rules interface {
	List(ctx context.Context) ([]DomainRule, error)
	Save(ctx context.Context, rule DomainRule) error
	Delete(ctx context.Context, id string) error
}

type ServiceEvent struct {
	Timestamp string `json:"timestamp"`
	Level     string `json:"level"`
	Component string `json:"component"`
	Message   string `json:"message"`
	Detail    string `json:"detail"`
}

type Events interface {
	Append(ctx context.Context, event ServiceEvent) error
	List(ctx context.Context, limit int) ([]ServiceEvent, error)
	Query(ctx context.Context, filter ActivityFilter) (ActivityResult, error)
}

type Category struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Description string `json:"description"`
	Enabled     bool   `json:"enabled"`
	RuleCount   int    `json:"ruleCount"`
	LastUpdated string `json:"lastUpdated"`
}

type Categories interface {
	List(ctx context.Context) ([]Category, error)
}

type ActivityFilter struct {
	Search   string
	Category string
	Device   string
	Date     string
	Decision string
	Page     int
	PageSize int
}

type DNSRecord struct {
	ID        string `json:"id"`
	Domain    string `json:"domain"`
	Category  string `json:"category"`
	Device    string `json:"device"`
	Decision  string `json:"decision"`
	Timestamp string `json:"timestamp"`
	Reason    string `json:"reason"`
}

type ActivityResult struct {
	Items []DNSRecord
	Total int
}

type Bundle struct {
	Settings   Settings
	Devices    Devices
	Rules      Rules
	Events     Events
	Categories Categories
}

func New(db *database.DB) *Bundle {
	sqlDB := db.Raw()
	return &Bundle{
		Settings:   &settingsRepo{db: sqlDB},
		Devices:    &devicesRepo{db: sqlDB},
		Rules:      &rulesRepo{db: sqlDB},
		Events:     &eventsRepo{db: sqlDB},
		Categories: &categoriesRepo{db: sqlDB},
	}
}

type settingsRepo struct{ db *sql.DB }

func (r *settingsRepo) Get(ctx context.Context, key string) (Setting, bool, error) {
	var s Setting
	err := r.db.QueryRowContext(ctx, `SELECT key, value, updated_at FROM settings WHERE key = ?`, key).
		Scan(&s.Key, &s.Value, &s.UpdatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return Setting{}, false, nil
	}
	if err != nil {
		return Setting{}, false, apperror.Wrap(apperror.InternalError, "read setting", err)
	}
	return s, true, nil
}

func (r *settingsRepo) Set(ctx context.Context, key, value string) error {
	now := time.Now().UTC().Format(time.RFC3339)
	_, err := r.db.ExecContext(ctx, `INSERT INTO settings(key, value, updated_at) VALUES(?,?,?)
		ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`, key, value, now)
	if err != nil {
		return apperror.Wrap(apperror.InternalError, "write setting", err)
	}
	return nil
}

type devicesRepo struct{ db *sql.DB }

func (r *devicesRepo) Save(ctx context.Context, device Device) error {
	now := time.Now().UTC().Format(time.RFC3339)
	var policy any
	if device.PolicyID != "" {
		policy = device.PolicyID
	}
	_, err := r.db.ExecContext(ctx, `INSERT INTO devices(id,name,ip_address,mac_address,hostname,connection,status,policy_id,first_seen,last_seen,created_at,updated_at)
		VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
		ON CONFLICT(id) DO UPDATE SET name=excluded.name, ip_address=excluded.ip_address, mac_address=excluded.mac_address,
		hostname=excluded.hostname, connection=excluded.connection, status=excluded.status, policy_id=excluded.policy_id,
		last_seen=excluded.last_seen, updated_at=excluded.updated_at`,
		device.ID, device.Name, device.IPAddress, nullable(device.MACAddress), nullable(device.Hostname),
		device.Connection, device.Status, policy, device.FirstSeen, device.LastSeen, now, now)
	if err != nil {
		return apperror.Wrap(apperror.InternalError, "save device", err)
	}
	return nil
}

func (r *devicesRepo) Get(ctx context.Context, id string) (Device, bool, error) {
	var d Device
	var mac, host, policy sql.NullString
	err := r.db.QueryRowContext(ctx, `SELECT id,name,ip_address,mac_address,hostname,connection,status,policy_id,first_seen,last_seen FROM devices WHERE id = ?`, id).
		Scan(&d.ID, &d.Name, &d.IPAddress, &mac, &host, &d.Connection, &d.Status, &policy, &d.FirstSeen, &d.LastSeen)
	if errors.Is(err, sql.ErrNoRows) {
		return Device{}, false, nil
	}
	if err != nil {
		return Device{}, false, apperror.Wrap(apperror.InternalError, "read device", err)
	}
	d.MACAddress, d.Hostname, d.PolicyID = mac.String, host.String, policy.String
	return d, true, nil
}

func (r *devicesRepo) List(ctx context.Context) ([]Device, error) {
	rows, err := r.db.QueryContext(ctx, `SELECT id,name,ip_address,mac_address,hostname,connection,status,policy_id,first_seen,last_seen FROM devices ORDER BY last_seen DESC`)
	if err != nil {
		return nil, apperror.Wrap(apperror.InternalError, "list devices", err)
	}
	defer rows.Close()
	var out []Device
	for rows.Next() {
		var d Device
		var mac, host, policy sql.NullString
		if err := rows.Scan(&d.ID, &d.Name, &d.IPAddress, &mac, &host, &d.Connection, &d.Status, &policy, &d.FirstSeen, &d.LastSeen); err != nil {
			return nil, apperror.Wrap(apperror.InternalError, "scan device", err)
		}
		d.MACAddress, d.Hostname, d.PolicyID = mac.String, host.String, policy.String
		out = append(out, d)
	}
	return out, rows.Err()
}

type rulesRepo struct{ db *sql.DB }

func (r *rulesRepo) List(ctx context.Context) ([]DomainRule, error) {
	rows, err := r.db.QueryContext(ctx, `SELECT id,domain,action,category,note,enabled,scope,device_id,source,created_at,updated_at FROM domain_rules ORDER BY created_at DESC`)
	if err != nil {
		return nil, apperror.Wrap(apperror.InternalError, "list rules", err)
	}
	defer rows.Close()
	var out []DomainRule
	for rows.Next() {
		var rule DomainRule
		var enabled int
		var deviceID sql.NullString
		if err := rows.Scan(&rule.ID, &rule.Domain, &rule.Action, &rule.Category, &rule.Note, &enabled, &rule.Scope, &deviceID, &rule.Source, &rule.CreatedAt, &rule.UpdatedAt); err != nil {
			return nil, apperror.Wrap(apperror.InternalError, "scan rule", err)
		}
		rule.Enabled = enabled == 1
		rule.DeviceID = deviceID.String
		out = append(out, rule)
	}
	return out, rows.Err()
}

func (r *rulesRepo) Save(ctx context.Context, rule DomainRule) error {
	enabled := 0
	if rule.Enabled {
		enabled = 1
	}
	var deviceID any
	if rule.Scope == "device" && rule.DeviceID != "" {
		deviceID = rule.DeviceID
	}
	_, err := r.db.ExecContext(ctx, `INSERT INTO domain_rules(id,domain,action,category,note,enabled,scope,device_id,source,created_at,updated_at)
		VALUES(?,?,?,?,?,?,?,?,?,?,?)
		ON CONFLICT(id) DO UPDATE SET domain=excluded.domain, action=excluded.action, category=excluded.category,
		note=excluded.note, enabled=excluded.enabled, scope=excluded.scope, device_id=excluded.device_id, updated_at=excluded.updated_at`,
		rule.ID, rule.Domain, rule.Action, rule.Category, rule.Note, enabled, rule.Scope, deviceID, rule.Source, rule.CreatedAt, rule.UpdatedAt)
	if err != nil {
		return apperror.Wrap(apperror.InternalError, "save rule", err)
	}
	return nil
}

func (r *rulesRepo) Delete(ctx context.Context, id string) error {
	res, err := r.db.ExecContext(ctx, `DELETE FROM domain_rules WHERE id = ?`, id)
	if err != nil {
		return apperror.Wrap(apperror.InternalError, "delete rule", err)
	}
	n, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if n == 0 {
		return apperror.New(apperror.InvalidRequest, "rule not found")
	}
	return nil
}

type eventsRepo struct{ db *sql.DB }

func (r *eventsRepo) Append(ctx context.Context, event ServiceEvent) error {
	_, err := r.db.ExecContext(ctx, `INSERT INTO service_events(timestamp,level,component,message,detail) VALUES(?,?,?,?,?)`,
		event.Timestamp, event.Level, event.Component, event.Message, event.Detail)
	if err != nil {
		return apperror.Wrap(apperror.InternalError, "append event", err)
	}
	return nil
}

func (r *eventsRepo) List(ctx context.Context, limit int) ([]ServiceEvent, error) {
	if limit < 1 || limit > 500 {
		return nil, apperror.New(apperror.InvalidRequest, "limit must be between 1 and 500")
	}
	rows, err := r.db.QueryContext(ctx, `SELECT timestamp,level,component,message,detail FROM service_events ORDER BY id DESC LIMIT ?`, limit)
	if err != nil {
		return nil, apperror.Wrap(apperror.InternalError, "list events", err)
	}
	defer rows.Close()
	var out []ServiceEvent
	for rows.Next() {
		var e ServiceEvent
		if err := rows.Scan(&e.Timestamp, &e.Level, &e.Component, &e.Message, &e.Detail); err != nil {
			return nil, apperror.Wrap(apperror.InternalError, "scan event", err)
		}
		out = append(out, e)
	}
	return out, rows.Err()
}

type categoriesRepo struct{ db *sql.DB }

func (r *categoriesRepo) List(ctx context.Context) ([]Category, error) {
	rows, err := r.db.QueryContext(ctx, `SELECT id,name,description,enabled,rule_count,last_updated FROM categories ORDER BY position, id`)
	if err != nil {
		return nil, apperror.Wrap(apperror.InternalError, "list categories", err)
	}
	defer rows.Close()
	var out []Category
	for rows.Next() {
		var category Category
		var enabled int
		if err := rows.Scan(&category.ID, &category.Name, &category.Description, &enabled, &category.RuleCount, &category.LastUpdated); err != nil {
			return nil, apperror.Wrap(apperror.InternalError, "scan category", err)
		}
		category.Enabled = enabled == 1
		out = append(out, category)
	}
	return out, rows.Err()
}

func (r *eventsRepo) Query(ctx context.Context, filter ActivityFilter) (ActivityResult, error) {
	if filter.Page < 1 || filter.PageSize < 1 || filter.PageSize > 200 {
		return ActivityResult{}, apperror.New(apperror.InvalidRequest, "invalid pagination")
	}
	clauses := []string{"1=1"}
	args := []any{}
	if filter.Search != "" {
		clauses = append(clauses, `(LOWER(domain) LIKE ? OR LOWER(COALESCE(client_ip,'')) LIKE ?)`)
		term := "%" + strings.ToLower(filter.Search) + "%"
		args = append(args, term, term)
	}
	if filter.Category != "" && filter.Category != "all" {
		clauses = append(clauses, `category = ?`)
		args = append(args, filter.Category)
	}
	if filter.Device != "" && filter.Device != "all" {
		clauses = append(clauses, `device_id = ?`)
		args = append(args, filter.Device)
	}
	if filter.Decision != "" && filter.Decision != "all" {
		clauses = append(clauses, `decision = ?`)
		args = append(args, filter.Decision)
	}
	if filter.Date == "today" || filter.Date == "week" {
		hours := 24
		if filter.Date == "week" {
			hours = 168
		}
		clauses = append(clauses, `timestamp >= ?`)
		args = append(args, time.Now().UTC().Add(-time.Duration(hours)*time.Hour).Format(time.RFC3339))
	}
	where := strings.Join(clauses, " AND ")

	var total int
	if err := r.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM dns_events WHERE `+where, args...).Scan(&total); err != nil {
		return ActivityResult{}, apperror.Wrap(apperror.InternalError, "count activity", err)
	}

	queryArgs := append(append([]any{}, args...), filter.PageSize, (filter.Page-1)*filter.PageSize)
	rows, err := r.db.QueryContext(ctx, `SELECT CAST(id AS TEXT), domain, category, COALESCE(device_id,''), decision, timestamp, source FROM dns_events WHERE `+where+` ORDER BY id DESC LIMIT ? OFFSET ?`, queryArgs...)
	if err != nil {
		return ActivityResult{}, apperror.Wrap(apperror.InternalError, "query activity", err)
	}
	defer rows.Close()
	result := ActivityResult{Total: total}
	for rows.Next() {
		var record DNSRecord
		if err := rows.Scan(&record.ID, &record.Domain, &record.Category, &record.Device, &record.Decision, &record.Timestamp, &record.Reason); err != nil {
			return ActivityResult{}, apperror.Wrap(apperror.InternalError, "scan activity", err)
		}
		result.Items = append(result.Items, record)
	}
	return result, rows.Err()
}

func nullable(value string) any {
	if value == "" {
		return nil
	}
	return value
}


