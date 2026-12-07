package service

import (
	"context"
	"encoding/json"
	"fmt"
	"net"
	"strings"
	"time"

	"github.com/sabrware/inferno/services/core/internal/api"
	"github.com/sabrware/inferno/services/core/internal/apperror"
	"github.com/sabrware/inferno/services/core/internal/database"
	devicediscovery "github.com/sabrware/inferno/services/core/internal/devices"
	"github.com/sabrware/inferno/services/core/internal/health"
	"github.com/sabrware/inferno/services/core/internal/repository"
	"github.com/sabrware/inferno/services/core/internal/version"
)

// Context carries the dependencies available to command handlers.
type Context struct {
	Repos  *repository.Bundle
	DB     *database.DB
	Health func() []health.Component
	Uptime func() time.Duration
}

type Handler func(ctx context.Context, request api.Request) (any, error)

type Registry struct {
	deps     Context
	handlers map[string]Handler
}

func NewRegistry(deps Context) *Registry {
	r := &Registry{deps: deps, handlers: make(map[string]Handler)}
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
	handlerCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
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
	return api.DashboardStatsData{
		TotalDNSRequests: total, BlockedRequests: blocked, ThreatsBlocked: threats,
		ConnectedDevices: devices, Source: "backend",
	}, nil
}

func (r *Registry) protectionStatus(_ context.Context, _ api.Request) (any, error) {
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

