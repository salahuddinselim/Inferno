package service

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net"
	"strings"
	"time"

	"github.com/sabrware/inferno/services/core/internal/api"
	"github.com/sabrware/inferno/services/core/internal/apperror"
	"github.com/sabrware/inferno/services/core/internal/database"
	devicediscovery "github.com/sabrware/inferno/services/core/internal/devices"
	"github.com/sabrware/inferno/services/core/internal/filtering"
	"github.com/sabrware/inferno/services/core/internal/health"
	"github.com/sabrware/inferno/services/core/internal/network"
	"github.com/sabrware/inferno/services/core/internal/protection"
	"github.com/sabrware/inferno/services/core/internal/repository"
	"github.com/sabrware/inferno/services/core/internal/version"
)

// Context carries the dependencies available to command handlers.
type Context struct {
	Repos      *repository.Bundle
	DB         *database.DB
	Health     func() []health.Component
	Uptime     func() time.Duration
	Protection *protection.Service
}

type Handler func(ctx context.Context, request api.Request) (any, error)

type Registry struct {
	deps     Context
	handlers map[string]Handler
	timeouts map[string]time.Duration
}

const defaultHandlerTimeout = 5 * time.Second

func NewRegistry(deps Context) *Registry {
	r := &Registry{deps: deps, handlers: make(map[string]Handler), timeouts: map[string]time.Duration{
		// These commands shell out to PowerShell or hit the network and
		// legitimately need more than the default budget.
		api.EnableProtection:       30 * time.Second,
		api.DisableProtection:      30 * time.Second,
		api.ConfigureLocalDNS:      30 * time.Second,
		api.RestoreNetworkSettings: 30 * time.Second,
		api.UpdateBlocklists:       10 * time.Second,
		api.GetSecurityConfig:      30 * time.Second,
		api.UpdateSecurityConfig:   30 * time.Second,
		api.SetLANEnabled:          30 * time.Second,
	}}
	r.handlers[api.GetSystemStatus] = r.systemStatus
	r.handlers[api.GetDashboardStats] = r.dashboardStats
	r.handlers[api.GetProtectionStatus] = r.protectionStatus
	r.handlers[api.GetSettings] = r.getSettings
	r.handlers[api.UpdateSettings] = r.updateSettings
	r.handlers[api.GetDevices] = r.getDevices
	r.handlers[api.GetFilteringRules] = r.getFilteringRules
	r.handlers[api.GetActivity] = r.getActivity
	r.handlers[api.GetDiagnostics] = r.getDiagnostics
	r.handlers[api.GetNetworkInterfaces] = r.networkInterfaces
	r.handlers[api.SetCategoryEnabled] = r.setCategoryEnabled
	r.handlers[api.CreateDomainRule] = r.createDomainRule
	r.handlers[api.DeleteDomainRule] = r.deleteDomainRule
	r.handlers[api.GetBlocklistSources] = r.getBlocklistSources
	r.handlers[api.UpdateBlocklists] = r.updateBlocklists
	r.handlers[api.EnableProtection] = r.enableProtection
	r.handlers[api.DisableProtection] = r.disableProtection
	r.handlers[api.ConfigureLocalDNS] = r.enableProtection
	r.handlers[api.RestoreNetworkSettings] = r.disableProtection
	r.handlers[api.GetSchedules] = r.getSchedules
	r.handlers[api.SaveSchedule] = r.saveSchedule
	r.handlers[api.DeleteSchedule] = r.deleteSchedule
	r.handlers[api.SetScheduleEnabled] = r.setScheduleEnabled
	r.handlers[api.GetUpdateState] = r.updateState
	r.handlers[api.GetSecurityConfig] = r.securityConfig
	r.handlers[api.UpdateSecurityConfig] = r.updateSecurityConfig
	r.handlers[api.GetLANStatus] = r.lanStatus
	r.handlers[api.SetLANEnabled] = r.setLANEnabled
	r.handlers[api.GetRouterGuidance] = r.routerGuidance
	return r
}

func (r *Registry) Dispatch(ctx context.Context, request api.Request) (api.Response, error) {
	if err := api.ValidateEnvelope(request); err != nil {
		return api.FailureFromError(request.RequestID, err), nil
	}
	handler, ok := r.handlers[request.Command]
	if !ok {
		return api.Failure(request.RequestID, apperror.UnsupportedOperation, "command is not available in this build"), nil
	}
	handlerCtx, cancel := context.WithTimeout(ctx, defaultHandlerTimeout)
	if specific, ok := r.timeouts[request.Command]; ok {
		cancel()
		handlerCtx, cancel = context.WithTimeout(ctx, specific)
	}
	defer cancel()
	data, err := handler(handlerCtx, request)
	if err != nil {
		return api.FailureFromError(request.RequestID, err), nil
	}
	return api.Success(request.RequestID, data), nil
}

func (r *Registry) systemStatus(_ context.Context, _ api.Request) (any, error) {
	healthStatus := health.Unknown
	if r.deps.Health != nil {
		healthStatus = healthStatusFromComponents(r.deps.Health())
	}
	return api.SystemStatusData{
		Product: version.Product, Company: version.Company, Version: version.Version,
		State: "running", Transport: "windows-named-pipes", Connected: true, Health: string(healthStatus),
	}, nil
}

func healthStatusFromComponents(components []health.Component) health.Status {
	result := health.Healthy
	for _, component := range components {
		switch component.Status {
		case health.Critical:
			return health.Critical
		case health.Warning:
			result = health.Warning
		case health.Unknown:
			if result == health.Healthy {
				result = health.Unknown
			}
		}
	}
	return result
}

func (r *Registry) dashboardStats(ctx context.Context, _ api.Request) (any, error) {
	var total, blocked, threats, devices int64
	err := r.deps.DB.Raw().QueryRowContext(ctx, `SELECT COUNT(*) FROM dns_events`).Scan(&total)
	if err != nil {
		return nil, apperror.Wrap(apperror.InternalError, "count DNS events", err)
	}
	if err := r.deps.DB.Raw().QueryRowContext(ctx, `SELECT COUNT(*) FROM dns_events WHERE decision='blocked'`).Scan(&blocked); err != nil {
		return nil, apperror.Wrap(apperror.InternalError, "count blocked events", err)
	}
	if err := r.deps.DB.Raw().QueryRowContext(ctx, `SELECT COUNT(*) FROM dns_events WHERE decision='blocked' AND category IN ('malware','phishing')`).Scan(&threats); err != nil {
		return nil, apperror.Wrap(apperror.InternalError, "count threats", err)
	}
	if err := r.deps.DB.Raw().QueryRowContext(ctx, `SELECT COUNT(*) FROM devices WHERE status='online'`).Scan(&devices); err != nil {
		return nil, apperror.Wrap(apperror.InternalError, "count devices", err)
	}
	now := time.Now().UTC()
	activity1h, err := r.activitySeries(ctx, now.Add(-time.Hour), 5*time.Minute, 12)
	if err != nil {
		return nil, err
	}
	activity24h, err := r.activitySeries(ctx, now.Add(-24*time.Hour), time.Hour, 24)
	if err != nil {
		return nil, err
	}
	activity7d, err := r.activitySeries(ctx, now.Add(-7*24*time.Hour), 24*time.Hour, 7)
	if err != nil {
		return nil, err
	}
	recentBlocked, err := r.recentBlocked(ctx, 5)
	if err != nil {
		return nil, err
	}
	return api.DashboardStatsData{
		TotalDNSRequests: total, BlockedRequests: blocked, ThreatsBlocked: threats,
		ConnectedDevices: devices, Source: "backend",
		Activity1h: activity1h, Activity24h: activity24h, Activity7d: activity7d,
		RecentBlocked: recentBlocked,
	}, nil
}

// activitySeries buckets DNS events into a fixed number of equal windows.
func (r *Registry) activitySeries(ctx context.Context, since time.Time, bucket time.Duration, points int) ([]api.ActivityPoint, error) {
	rows, err := r.deps.DB.Raw().QueryContext(ctx, `SELECT timestamp, decision FROM dns_events WHERE timestamp >= ?`,
		since.UTC().Format(time.RFC3339))
	if err != nil {
		return nil, apperror.Wrap(apperror.InternalError, "query activity series", err)
	}
	defer rows.Close()
	start := since.UTC().Truncate(bucket)
	allowed := make([]int64, points)
	blocked := make([]int64, points)
	for rows.Next() {
		var timestamp, decision string
		if err := rows.Scan(&timestamp, &decision); err != nil {
			return nil, apperror.Wrap(apperror.InternalError, "scan activity series", err)
		}
		parsed, err := time.Parse(time.RFC3339, timestamp)
		if err != nil {
			continue
		}
		index := int(parsed.Sub(start) / bucket)
		if index < 0 || index >= points {
			continue
		}
		if decision == "blocked" {
			blocked[index]++
		} else {
			allowed[index]++
		}
	}
	out := make([]api.ActivityPoint, points)
	for i := 0; i < points; i++ {
		out[i] = api.ActivityPoint{
			Bucket:  start.Add(time.Duration(i) * bucket).Format(time.RFC3339),
			Allowed: allowed[i],
			Blocked: blocked[i],
		}
	}
	return out, rows.Err()
}

func (r *Registry) recentBlocked(ctx context.Context, limit int) ([]api.ActivityItem, error) {
	rows, err := r.deps.DB.Raw().QueryContext(ctx, `SELECT CAST(id AS TEXT), domain, category, COALESCE(device_id,''), decision, timestamp, source FROM dns_events WHERE decision='blocked' ORDER BY id DESC LIMIT ?`, limit)
	if err != nil {
		return nil, apperror.Wrap(apperror.InternalError, "query recent blocked", err)
	}
	defer rows.Close()
	out := []api.ActivityItem{}
	for rows.Next() {
		var item api.ActivityItem
		if err := rows.Scan(&item.ID, &item.Domain, &item.Category, &item.Device, &item.Decision, &item.Timestamp, &item.Reason); err != nil {
			return nil, apperror.Wrap(apperror.InternalError, "scan recent blocked", err)
		}
		out = append(out, item)
	}
	return out, rows.Err()
}

func (r *Registry) protectionStatus(_ context.Context, _ api.Request) (any, error) {
	if r.deps.Protection != nil {
		status := r.deps.Protection.Status()
		state := "stopped"
		healthScore := 40
		switch {
		case status.Running && status.Applied:
			state, healthScore = "active", 100
		case status.Running:
			state, healthScore = "degraded", 70
		}
		if status.LastError != "" {
			healthScore = 50
		}
		return api.ProtectionStatusData{
			State: state, Mode: "local-dns", DNSStatus: status.ListenAddr,
			LastVerified: status.LastUpdate, Health: healthScore, Source: "backend",
		}, nil
	}
	return api.ProtectionStatusData{
		State: "not-configured", Mode: "", DNSStatus: "unknown",
		LastVerified: "", Health: 0, Source: "backend",
	}, nil
}

func (r *Registry) getSettings(ctx context.Context, _ api.Request) (any, error) {
	setting, ok, err := r.deps.Repos.Settings.Get(ctx, "app.settings")
	if err != nil {
		return nil, err
	}
	if !ok {
		return nil, apperror.New(apperror.ConfigurationError, "settings are not initialized")
	}
	return api.SettingsData{Settings: json.RawMessage(setting.Value), Source: "backend"}, nil
}

func (r *Registry) updateSettings(ctx context.Context, request api.Request) (any, error) {
	var payload api.UpdateSettingsRequest
	if err := api.DecodePayload(request, &payload); err != nil {
		return nil, err
	}
	if err := payload.Validate(); err != nil {
		return nil, err
	}
	current, ok, err := r.deps.Repos.Settings.Get(ctx, "app.settings")
	if err != nil {
		return nil, err
	}
	base := map[string]json.RawMessage{}
	if ok {
		if err := json.Unmarshal([]byte(current.Value), &base); err != nil {
			return nil, apperror.New(apperror.ConfigurationError, "stored settings are invalid")
		}
	}
	var patch map[string]json.RawMessage
	if err := json.Unmarshal(payload.Settings, &patch); err != nil {
		return nil, apperror.New(apperror.InvalidRequest, "invalid settings patch")
	}
	for key, value := range patch {
		// Deep-merge the section: a partial patch must not drop the other
		// fields of a stored section. The frontend parses complete sections
		// with Zod, so a section-level replace would poison the stored blob.
		var patchSection map[string]json.RawMessage
		if err := json.Unmarshal(value, &patchSection); err != nil || patchSection == nil {
			return nil, apperror.New(apperror.InvalidRequest, fmt.Sprintf("invalid settings section: %s", key))
		}
		baseSection := map[string]json.RawMessage{}
		if stored, ok := base[key]; ok {
			if err := json.Unmarshal(stored, &baseSection); err != nil || baseSection == nil {
				return nil, apperror.New(apperror.ConfigurationError, "stored settings are invalid")
			}
		}
		for field, raw := range patchSection {
			baseSection[field] = raw
		}
		mergedSection, err := json.Marshal(baseSection)
		if err != nil {
			return nil, apperror.New(apperror.InternalError, "encode settings section")
		}
		base[key] = mergedSection
	}
	// Validate the merged object against the frontend schema so a malformed
	// patch can never poison the stored settings (the UI would fail to parse
	// them on the next read).
	if err := validateSettingsObject(base); err != nil {
		return nil, err
	}
	merged, err := json.Marshal(base)
	if err != nil {
		return nil, apperror.New(apperror.InternalError, "encode settings")
	}
	if err := r.deps.Repos.Settings.Set(ctx, "app.settings", string(merged)); err != nil {
		return nil, err
	}
	return api.SettingsData{Settings: merged, Source: "backend"}, nil
}

func (r *Registry) getDevices(ctx context.Context, _ api.Request) (any, error) {
	discovered, err := devicediscovery.Discover(ctx)
	if err != nil {
		return nil, apperror.Wrap(apperror.NetworkError, "discover local devices", err)
	}
	now := time.Now().UTC().Format(time.RFC3339)
	out := make([]api.DeviceData, 0, len(discovered))
	for _, item := range discovered {
		device := repository.Device{
			ID: item.ID, Name: item.IPAddress, IPAddress: item.IPAddress,
			MACAddress: item.MACAddress, Connection: item.Connection,
			Status: item.Status, FirstSeen: now, LastSeen: now,
		}
		if err := r.deps.Repos.Devices.Save(ctx, device); err != nil {
			continue
		}
		out = append(out, api.DeviceData{
			ID:                item.ID,
			Name:              item.IPAddress,
			IPAddress:         item.IPAddress,
			MACAddress:        item.MACAddress,
			Connection:        item.Connection,
			Status:            item.Status,
			Policy:            "",
			LastSeen:          item.LastSeen,
			AllowedCategories: []string{},
			BlockedCategories: []string{},
			Discovery:         "arp-cache",
		})
	}
	return api.DevicesData{Devices: out, Source: "backend"}, nil
}

func (r *Registry) getFilteringRules(ctx context.Context, _ api.Request) (any, error) {
	categories, err := r.deps.Repos.Categories.List(ctx)
	if err != nil {
		return nil, err
	}
	rules, err := r.deps.Repos.Rules.List(ctx)
	if err != nil {
		return nil, err
	}
	categoryOut := make([]api.CategoryData, 0, len(categories))
	for _, category := range categories {
		categoryOut = append(categoryOut, api.CategoryData{
			ID: category.ID, Name: category.Name, Description: category.Description,
			Enabled: category.Enabled, RuleCount: category.RuleCount, LastUpdated: category.LastUpdated,
		})
	}
	ruleOut := make([]api.RuleData, 0, len(rules))
	for _, rule := range rules {
		ruleOut = append(ruleOut, api.RuleData{
			ID: rule.ID, Domain: rule.Domain, Action: rule.Action, Category: rule.Category,
			Note: rule.Note, Enabled: rule.Enabled, CreatedAt: rule.CreatedAt,
		})
	}
	return api.FilteringRulesData{Categories: categoryOut, Rules: ruleOut, Source: "backend"}, nil
}

func (r *Registry) getActivity(ctx context.Context, request api.Request) (any, error) {
	var payload api.GetActivityRequest
	if err := api.DecodePayload(request, &payload); err != nil {
		return nil, err
	}
	if err := payload.Validate(); err != nil {
		return nil, err
	}
	if payload.Date == "" {
		payload.Date = "all"
	}
	if payload.Decision == "" {
		payload.Decision = "all"
	}
	result, err := r.deps.Repos.Events.Query(ctx, repository.ActivityFilter{
		Search: payload.Search, Category: payload.Category, Device: payload.Device,
		Date: payload.Date, Decision: payload.Decision, Page: payload.Page, PageSize: payload.PageSize,
	})
	if err != nil {
		return nil, err
	}
	items := make([]api.ActivityItem, 0, len(result.Items))
	for _, record := range result.Items {
		items = append(items, api.ActivityItem{
			ID: record.ID, Domain: record.Domain, Category: record.Category,
			Device: record.Device, Decision: record.Decision, Timestamp: record.Timestamp, Reason: record.Reason,
		})
	}
	return api.ActivityData{Items: items, Total: result.Total, Page: payload.Page, PageSize: payload.PageSize, Source: "backend"}, nil
}

func (r *Registry) getDiagnostics(_ context.Context, _ api.Request) (any, error) {
	databaseStatus := "unknown"
	if r.deps.Health != nil {
		for _, component := range r.deps.Health() {
			if component.Name == "database" {
				databaseStatus = string(component.Status)
			}
		}
	}
	var uptime int64
	if r.deps.Uptime != nil {
		uptime = int64(r.deps.Uptime().Seconds())
	}
	return api.DiagnosticsData{
		CapturedAt: time.Now().UTC().Format(time.RFC3339), ApplicationHealth: "healthy",
		Database: databaseStatus, UptimeSeconds: uptime, Source: "backend", Redacted: true,
	}, nil
}

func (r *Registry) networkInterfaces(_ context.Context, _ api.Request) (any, error) {
	interfaces, err := net.Interfaces()
	if err != nil {
		return nil, apperror.Wrap(apperror.NetworkError, "list interfaces", err)
	}
	out := make([]api.NetworkInterfaceData, 0, len(interfaces))
	for _, iface := range interfaces {
		entry := api.NetworkInterfaceData{Name: iface.Name, Status: "inactive"}
		if iface.Flags&net.FlagUp != 0 {
			entry.Status = "active"
		}
		name := strings.ToLower(iface.Name)
		switch {
		case strings.Contains(name, "wi-fi") || strings.Contains(name, "wireless") || strings.Contains(name, "wlan"):
			entry.Type = "Wi-Fi"
		case strings.Contains(name, "ethernet") || strings.Contains(name, "eth"):
			entry.Type = "Ethernet"
		default:
			entry.Type = "Virtual"
		}
		addrs, err := iface.Addrs()
		if err != nil {
			continue
		}
		for _, addr := range addrs {
			cidr := addr.String()
			ip, _, err := net.ParseCIDR(cidr)
			if err != nil {
				continue
			}
			if ip.To4() != nil {
				if entry.IPv4 == "" {
					entry.IPv4 = ip.String()
				}
			} else if entry.IPv6 == "" {
				entry.IPv6 = ip.String()
			}
		}
		out = append(out, entry)
	}
	return api.NetworkInterfacesData{Interfaces: out, Source: "backend"}, nil
}

// reloadPolicy pushes edited rules or categories into the running engine so
// changes take effect without a service restart.
func (r *Registry) reloadPolicy(ctx context.Context) error {
	if r.deps.Protection == nil {
		return nil
	}
	if err := r.deps.Protection.ReloadPolicy(ctx); err != nil {
		return apperror.Wrap(apperror.InternalError, "reload protection policy", err)
	}
	return nil
}

func (r *Registry) setCategoryEnabled(ctx context.Context, request api.Request) (any, error) {
	var payload api.SetCategoryEnabledRequest
	if err := api.DecodePayload(request, &payload); err != nil {
		return nil, err
	}
	if err := payload.Validate(); err != nil {
		return nil, err
	}
	if err := r.deps.Repos.Categories.SetEnabled(ctx, payload.ID, payload.Enabled); err != nil {
		return nil, err
	}
	if err := r.reloadPolicy(ctx); err != nil {
		return nil, err
	}
	return r.getFilteringRules(ctx, request)
}

func newRecordID(prefix string) (string, error) {
	var buf [8]byte
	if _, err := rand.Read(buf[:]); err != nil {
		return "", err
	}
	return prefix + "-" + hex.EncodeToString(buf[:]), nil
}

func (r *Registry) createDomainRule(ctx context.Context, request api.Request) (any, error) {
	var payload api.CreateDomainRuleRequest
	if err := api.DecodePayload(request, &payload); err != nil {
		return nil, err
	}
	if err := payload.Validate(); err != nil {
		return nil, err
	}
	domain, err := filtering.NormalizeDomain(payload.Domain)
	if err != nil {
		return nil, apperror.New(apperror.InvalidRequest, "invalid domain")
	}
	id, err := newRecordID("rule")
	if err != nil {
		return nil, apperror.Wrap(apperror.InternalError, "generate rule id", err)
	}
	category := payload.Category
	if category == "" {
		category = "Custom"
	}
	now := time.Now().UTC().Format(time.RFC3339)
	rule := repository.DomainRule{
		ID: id, Domain: domain, Action: payload.Action, Category: category, Note: payload.Note,
		Enabled: payload.Enabled, Scope: "global", Source: "user", CreatedAt: now, UpdatedAt: now,
	}
	if err := r.deps.Repos.Rules.Save(ctx, rule); err != nil {
		return nil, err
	}
	if err := r.reloadPolicy(ctx); err != nil {
		return nil, err
	}
	return r.getFilteringRules(ctx, request)
}

func (r *Registry) deleteDomainRule(ctx context.Context, request api.Request) (any, error) {
	var payload api.DeleteDomainRuleRequest
	if err := api.DecodePayload(request, &payload); err != nil {
		return nil, err
	}
	if err := payload.Validate(); err != nil {
		return nil, err
	}
	if err := r.deps.Repos.Rules.Delete(ctx, payload.ID); err != nil {
		return nil, err
	}
	if err := r.reloadPolicy(ctx); err != nil {
		return nil, err
	}
	return r.getFilteringRules(ctx, request)
}

func (r *Registry) getBlocklistSources(ctx context.Context, _ api.Request) (any, error) {
	sources, err := r.deps.Repos.Sources.List(ctx)
	if err != nil {
		return nil, err
	}
	out := make([]api.BlocklistSourceData, 0, len(sources))
	for _, source := range sources {
		out = append(out, api.BlocklistSourceData{
			ID: source.ID, Name: source.Name, URL: source.URL, Category: source.Category,
			Enabled: source.Enabled, DomainCount: source.DomainCount, Status: source.Status,
			LastUpdate: source.LastUpdate, LastError: source.LastError,
		})
	}
	return api.BlocklistSourcesData{Sources: out, Source: "backend"}, nil
}

func (r *Registry) updateBlocklists(_ context.Context, _ api.Request) (any, error) {
	if r.deps.Protection == nil {
		return nil, apperror.New(apperror.ConfigurationError, "protection service is not available")
	}
	started := r.deps.Protection.StartBlocklistUpdate()
	return api.UpdateBlocklistsData{Started: started, Source: "backend"}, nil
}

func (r *Registry) getSchedules(ctx context.Context, _ api.Request) (any, error) {
	schedules, err := r.deps.Repos.Schedules.List(ctx)
	if err != nil {
		return nil, err
	}
	out := make([]api.ScheduleData, 0, len(schedules))
	for _, schedule := range schedules {
		out = append(out, api.ScheduleData{
			ID: schedule.ID, Name: schedule.Name, Days: schedule.Days,
			StartTime: schedule.StartTime, EndTime: schedule.EndTime,
			Categories: schedule.Categories, Devices: schedule.Devices,
			Enabled: schedule.Enabled, CreatedAt: schedule.CreatedAt,
		})
	}
	return api.SchedulesData{Schedules: out, Source: "backend"}, nil
}

func (r *Registry) saveSchedule(ctx context.Context, request api.Request) (any, error) {
	var payload api.SaveScheduleRequest
	if err := api.DecodePayload(request, &payload); err != nil {
		return nil, err
	}
	if err := payload.Validate(); err != nil {
		return nil, err
	}
	id := payload.ID
	now := time.Now().UTC().Format(time.RFC3339)
	if id == "" {
		generated, err := newRecordID("sched")
		if err != nil {
			return nil, apperror.Wrap(apperror.InternalError, "generate schedule id", err)
		}
		id = generated
	}
	if err := r.deps.Repos.Schedules.Save(ctx, repository.Schedule{
		ID: id, Name: payload.Name, Days: payload.Days, StartTime: payload.StartTime, EndTime: payload.EndTime,
		Categories: payload.Categories, Devices: payload.Devices, Enabled: payload.Enabled,
		CreatedAt: now, UpdatedAt: now,
	}); err != nil {
		return nil, err
	}
	if err := r.reloadPolicy(ctx); err != nil {
		return nil, err
	}
	return r.getSchedules(ctx, request)
}

func (r *Registry) deleteSchedule(ctx context.Context, request api.Request) (any, error) {
	var payload api.DeleteScheduleRequest
	if err := api.DecodePayload(request, &payload); err != nil {
		return nil, err
	}
	if err := payload.Validate(); err != nil {
		return nil, err
	}
	if err := r.deps.Repos.Schedules.Delete(ctx, payload.ID); err != nil {
		return nil, err
	}
	if err := r.reloadPolicy(ctx); err != nil {
		return nil, err
	}
	return r.getSchedules(ctx, request)
}

func (r *Registry) setScheduleEnabled(ctx context.Context, request api.Request) (any, error) {
	var payload api.SetScheduleEnabledRequest
	if err := api.DecodePayload(request, &payload); err != nil {
		return nil, err
	}
	if err := payload.Validate(); err != nil {
		return nil, err
	}
	if err := r.deps.Repos.Schedules.SetEnabled(ctx, payload.ID, payload.Enabled); err != nil {
		return nil, err
	}
	if err := r.reloadPolicy(ctx); err != nil {
		return nil, err
	}
	return r.getSchedules(ctx, request)
}

func (r *Registry) updateState(ctx context.Context, _ api.Request) (any, error) {
	sources, err := r.deps.Repos.Sources.List(ctx)
	if err != nil {
		return nil, err
	}
	data := api.UpdateStateData{
		ApplicationVersion: version.Version,
		ApplicationUpdate:  "not-configured",
		BlocklistSources:   len(sources),
		History:            []api.UpdateHistoryEntry{},
		Source:             "backend",
	}
	for _, source := range sources {
		data.BlocklistDomains += source.DomainCount
		if source.LastUpdate > data.BlocklistLastUpdate {
			data.BlocklistLastUpdate = source.LastUpdate
		}
	}
	if r.deps.Protection != nil {
		status := r.deps.Protection.Status()
		data.Updating = status.Updating
		if status.LastUpdate > data.BlocklistLastUpdate {
			data.BlocklistLastUpdate = status.LastUpdate
		}
	}
	rows, err := r.deps.DB.Raw().QueryContext(ctx, `SELECT component, version, timestamp, status, detail FROM update_history ORDER BY timestamp DESC LIMIT 20`)
	if err != nil {
		return nil, apperror.Wrap(apperror.InternalError, "query update history", err)
	}
	defer rows.Close()
	for rows.Next() {
		var entry api.UpdateHistoryEntry
		if err := rows.Scan(&entry.Component, &entry.Version, &entry.Timestamp, &entry.Status, &entry.Detail); err != nil {
			return nil, apperror.Wrap(apperror.InternalError, "scan update history", err)
		}
		data.History = append(data.History, entry)
	}
	return data, rows.Err()
}

type securitySettings struct {
	DNSBypassProtection bool `json:"dnsBypassProtection"`
	IPv6Protection      bool `json:"ipv6Protection"`
	StrictMode          bool `json:"strictMode"`
	TamperAlerts        bool `json:"tamperAlerts"`
}

func defaultSecuritySettings() securitySettings {
	return securitySettings{DNSBypassProtection: true, IPv6Protection: true, TamperAlerts: true}
}

func (r *Registry) loadSecuritySettings(ctx context.Context) (securitySettings, error) {
	settings := defaultSecuritySettings()
	current, ok, err := r.deps.Repos.Settings.Get(ctx, protection.SecuritySettingsKey)
	if err != nil {
		return settings, err
	}
	if ok {
		if err := json.Unmarshal([]byte(current.Value), &settings); err != nil {
			return defaultSecuritySettings(), apperror.New(apperror.ConfigurationError, "stored security settings are invalid")
		}
	}
	return settings, nil
}

func (r *Registry) securityConfig(ctx context.Context, _ api.Request) (any, error) {
	settings, err := r.loadSecuritySettings(ctx)
	if err != nil {
		return nil, err
	}
	return r.buildSecurityConfig(ctx, settings)
}

func (r *Registry) buildSecurityConfig(ctx context.Context, settings securitySettings) (api.SecurityConfigData, error) {
	adapters, err := network.NewSystem().Adapters(ctx)
	if err != nil {
		return api.SecurityConfigData{}, apperror.Wrap(apperror.NetworkError, "read network adapters", err)
	}
	ipv6DNS := false
	adapterNames := map[string]bool{}
	for _, adapter := range adapters {
		adapterNames[adapter.Name] = true
		if adapter.Family == "IPv6" && len(adapter.Servers) > 0 {
			ipv6DNS = true
		}
	}
	vpn := "not-detected"
	keywords := []string{"vpn", "wireguard", "wintun", "tap-", "tun", "tailscale", "zerotier", "openvpn", "nordlynx", "proton"}
	for name := range adapterNames {
		lower := strings.ToLower(name)
		for _, keyword := range keywords {
			if strings.Contains(lower, keyword) {
				vpn = "detected"
				break
			}
		}
		if vpn == "detected" {
			break
		}
	}
	doh := detectDoHPolicy()

	recommendations := []api.SecurityRecommendationData{}
	if doh == "detected" {
		recommendations = append(recommendations, api.SecurityRecommendationData{
			ID: "doh", Title: "Browser secure DNS is enabled by policy",
			Description: "DNS-over-HTTPS in your browser can bypass INFERNO's filtering.",
			Severity:    "high", ActionLabel: "Review browser policy",
		})
	} else if doh == "unknown" {
		recommendations = append(recommendations, api.SecurityRecommendationData{
			ID: "doh-unknown", Title: "Secure DNS state could not be determined",
			Description: "Browsers may enable DNS-over-HTTPS on their own; INFERNO cannot detect that reliably.",
			Severity:    "low", ActionLabel: "Check browser settings",
		})
	}
	if vpn == "detected" {
		recommendations = append(recommendations, api.SecurityRecommendationData{
			ID: "vpn", Title: "VPN adapter detected",
			Description: "A VPN may use its own DNS servers. Detection is name-based and can miss clients.",
			Severity:    "medium", ActionLabel: "Review adapter DNS",
		})
	}
	ipv6Covered := false
	if r.deps.Protection != nil {
		status := r.deps.Protection.Status()
		ipv6Covered = status.Running && status.IPv6
	}
	if ipv6DNS && !ipv6Covered {
		recommendations = append(recommendations, api.SecurityRecommendationData{
			ID: "ipv6", Title: "IPv6 DNS servers are configured",
			Description: "Protection currently redirects IPv4 DNS only; an IPv6 resolver could be used instead.",
			Severity:    "medium", ActionLabel: "Disable IPv6 DNS",
		})
	}
	if !settings.StrictMode {
		recommendations = append(recommendations, api.SecurityRecommendationData{
			ID: "strict", Title: "Strict mode is off",
			Description: "If every upstream resolver fails, queries return SERVFAIL instead of being blocked.",
			Severity:    "low", ActionLabel: "Enable strict mode",
		})
	}

	return api.SecurityConfigData{
		DNSBypassProtection: settings.DNSBypassProtection,
		IPv6Protection:      settings.IPv6Protection,
		StrictMode:          settings.StrictMode,
		TamperAlerts:        settings.TamperAlerts,
		DoHDetection:        doh,
		VPNDetection:        vpn,
		IPv6DNSDetected:     ipv6DNS,
		Recommendations:     recommendations,
		Source:              "backend",
	}, nil
}

func (r *Registry) updateSecurityConfig(ctx context.Context, request api.Request) (any, error) {
	var payload api.UpdateSecurityConfigRequest
	if err := api.DecodePayload(request, &payload); err != nil {
		return nil, err
	}
	settings, err := r.loadSecuritySettings(ctx)
	if err != nil {
		return nil, err
	}
	if payload.DNSBypassProtection != nil {
		settings.DNSBypassProtection = *payload.DNSBypassProtection
	}
	if payload.IPv6Protection != nil {
		settings.IPv6Protection = *payload.IPv6Protection
	}
	if payload.StrictMode != nil {
		settings.StrictMode = *payload.StrictMode
	}
	if payload.TamperAlerts != nil {
		settings.TamperAlerts = *payload.TamperAlerts
	}
	encoded, err := json.Marshal(settings)
	if err != nil {
		return nil, apperror.Wrap(apperror.InternalError, "encode security settings", err)
	}
	if err := r.deps.Repos.Settings.Set(ctx, protection.SecuritySettingsKey, string(encoded)); err != nil {
		return nil, err
	}
	if r.deps.Protection != nil {
		r.deps.Protection.SetFailClosed(settings.StrictMode)
		r.deps.Protection.SetTamperAlerts(settings.TamperAlerts)
	}
	return r.buildSecurityConfig(ctx, settings)
}

func (r *Registry) lanStatus(_ context.Context, _ api.Request) (any, error) {
	data := api.LANStatusData{Source: "backend"}
	if r.deps.Protection != nil {
		status := r.deps.Protection.Status()
		data.Enabled = status.LANEnabled
		data.Address = status.LANAddr
		data.Addresses = status.LANAddrs
	}
	return data, nil
}

func (r *Registry) setLANEnabled(ctx context.Context, request api.Request) (any, error) {
	var payload api.SetLANEnabledRequest
	if err := api.DecodePayload(request, &payload); err != nil {
		return nil, err
	}
	if r.deps.Protection == nil {
		return nil, apperror.New(apperror.ConfigurationError, "protection service is not available")
	}
	if payload.Enabled {
		if err := r.deps.Protection.EnableLAN(ctx); err != nil {
			return nil, apperror.Wrap(apperror.NetworkError, "enable LAN protection", err)
		}
	} else if err := r.deps.Protection.DisableLAN(ctx); err != nil {
		return nil, apperror.Wrap(apperror.NetworkError, "disable LAN protection", err)
	}
	return r.lanStatus(ctx, request)
}

func (r *Registry) routerGuidance(_ context.Context, _ api.Request) (any, error) {
	var lanAddrs []string
	if r.deps.Protection != nil {
		status := r.deps.Protection.Status()
		lanAddrs = status.LANAddrs
	}
	if len(lanAddrs) == 0 {
		// Fallback to common private ranges if no LAN listeners
		lanAddrs = []string{"192.168.x.x", "10.x.x.x", "172.16-31.x.x"}
	}
	return api.RouterGuidanceData{
		LANAddresses: lanAddrs,
		Instructions: "Configure your router's DHCP server to assign the INFERNO machine's IP as the primary DNS server for all clients. Alternatively, configure each device manually to use the INFERNO IP as DNS.",
		CommonRouters: []api.RouterInfo{
			{
				Name: "ASUS (AsusWRT/Merlin)",
				ConfigSteps: []string{
					"Go to LAN > DHCP Server",
					"Set 'DNS Server 1' to the INFERNO machine's LAN IP",
					"Apply and restart DHCP",
				},
			},
			{
				Name: "Ubiquiti UniFi",
				ConfigSteps: []string{
					"Go to Settings > Networks > Your LAN",
					"Set 'DHCP Name Server' to 'Manual' and enter the INFERNO IP",
					"Save and provision devices",
				},
			},
			{
				Name: "OpenWrt",
				ConfigSteps: []string{
					"Go to Network > DHCP and DNS",
					"Set 'DNS forwardings' to the INFERNO IP",
					"Or edit /etc/config/dhcp: option dhcp_option '6,<INFERNO_IP>'",
				},
			},
			{
				Name: "pfSense/OPNsense",
				ConfigSteps: []string{
					"Go to Services > DHCP Server > LAN",
					"Set 'DNS Servers' to the INFERNO IP",
					"Save and Apply",
				},
			},
			{
				Name: "Generic Router (Manual Device Config)",
				ConfigSteps: []string{
					"On each device, set DNS to the INFERNO machine's LAN IP",
					"Windows: Network Adapter > IPv4 > Use DNS: <INFERNO_IP>",
					"macOS: Network > Advanced > DNS > + <INFERNO_IP>",
					"Linux: /etc/resolv.conf or NetworkManager: nameserver <INFERNO_IP>",
				},
			},
		},
		Source: "backend",
	}, nil
}

func (r *Registry) enableProtection(ctx context.Context, request api.Request) (any, error) {
	if r.deps.Protection == nil {
		return nil, apperror.New(apperror.ConfigurationError, "protection service is not available")
	}
	if err := r.deps.Protection.Enable(ctx); err != nil {
		return nil, apperror.Wrap(apperror.NetworkError, "enable protection", err)
	}
	return r.protectionStatus(ctx, request)
}

func (r *Registry) disableProtection(ctx context.Context, request api.Request) (any, error) {
	if r.deps.Protection == nil {
		return nil, apperror.New(apperror.ConfigurationError, "protection service is not available")
	}
	if err := r.deps.Protection.Disable(ctx); err != nil {
		return nil, apperror.Wrap(apperror.NetworkError, "disable protection", err)
	}
	return r.protectionStatus(ctx, request)
}
