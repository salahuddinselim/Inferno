package service

import (
	"context"
	"encoding/json"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/sabrware/inferno/services/core/internal/api"
	"github.com/sabrware/inferno/services/core/internal/apperror"
	"github.com/sabrware/inferno/services/core/internal/database"
	"github.com/sabrware/inferno/services/core/internal/health"
	"github.com/sabrware/inferno/services/core/internal/repository"
)

func testRegistry(t *testing.T) *Registry {
	t.Helper()
	db, err := database.Open(filepath.Join(t.TempDir(), "commands.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	ctx := context.Background()
	if _, err := db.Migrate(ctx); err != nil {
		t.Fatal(err)
	}
	if err := db.SeedDefaults(ctx); err != nil {
		t.Fatal(err)
	}
	registry := health.New()
	registry.Set("database", "ok", health.Healthy)
	return NewRegistry(Context{
		Repos:  repository.New(db),
		DB:     db,
		Health: registry.Snapshot,
		Uptime: func() time.Duration { return 5 * time.Second },
	})
}

func call(t *testing.T, registry *Registry, command string, payload string) api.Response {
	t.Helper()
	request := api.Request{APIVersion: api.APIVersion, RequestID: "req-1", Command: command, Payload: json.RawMessage(payload)}
	response, err := registry.Dispatch(context.Background(), request)
	if err != nil {
		t.Fatalf("dispatch %s: %v", command, err)
	}
	return response
}

func TestReadOnlyCommandsReturnBackendData(t *testing.T) {
	registry := testRegistry(t)

	status := call(t, registry, api.GetSystemStatus, `{}`)
	if !status.Success {
		t.Fatalf("GetSystemStatus failed: %+v", status.Error)
	}
	var system api.SystemStatusData
	if err := json.Unmarshal(status.Data, &system); err != nil {
		t.Fatal(err)
	}
	if system.Company != "SabrWare" || !system.Connected || system.Transport != "windows-named-pipes" {
		t.Fatalf("unexpected system status: %+v", system)
	}

	stats := call(t, registry, api.GetDashboardStats, `{}`)
	var dashboard api.DashboardStatsData
	if err := json.Unmarshal(stats.Data, &dashboard); err != nil {
		t.Fatal(err)
	}
	if dashboard.Source != "backend" || dashboard.TotalDNSRequests != 0 {
		t.Fatalf("dashboard must report real zero counts: %+v", dashboard)
	}

	protection := call(t, registry, api.GetProtectionStatus, `{}`)
	var protectionData api.ProtectionStatusData
	if err := json.Unmarshal(protection.Data, &protectionData); err != nil {
		t.Fatal(err)
	}
	if protectionData.State != "not-configured" {
		t.Fatalf("protection must not be active: %+v", protectionData)
	}

	settings := call(t, registry, api.GetSettings, `{}`)
	var settingsData api.SettingsData
	if err := json.Unmarshal(settings.Data, &settingsData); err != nil {
		t.Fatal(err)
	}
	if settingsData.Source != "backend" || !json.Valid(settingsData.Settings) {
		t.Fatalf("invalid settings response: %+v", settingsData)
	}

	devices := call(t, registry, api.GetDevices, `{}`)
	if !devices.Success {
		t.Fatalf("GetDevices failed: %+v", devices.Error)
	}
	rules := call(t, registry, api.GetFilteringRules, `{}`)
	var ruleData api.FilteringRulesData
	if err := json.Unmarshal(rules.Data, &ruleData); err != nil {
		t.Fatal(err)
	}
	if len(ruleData.Categories) != 8 || ruleData.Source != "backend" {
		t.Fatalf("unexpected categories: %+v", ruleData)
	}
	activity := call(t, registry, api.GetActivity, `{"page":1,"pageSize":10}`)
	var activityData api.ActivityData
	if err := json.Unmarshal(activity.Data, &activityData); err != nil {
		t.Fatal(err)
	}
	if activityData.Total != 0 || len(activityData.Items) != 0 {
		t.Fatalf("activity must be empty until DNS engine exists: %+v", activityData)
	}
	diagnostics := call(t, registry, api.GetDiagnostics, `{}`)
	var diagnosticData api.DiagnosticsData
	if err := json.Unmarshal(diagnostics.Data, &diagnosticData); err != nil {
		t.Fatal(err)
	}
	if !diagnosticData.Redacted || diagnosticData.Source != "backend" {
		t.Fatalf("diagnostics must be redacted: %+v", diagnosticData)
	}
	interfaces := call(t, registry, api.GetNetworkInterfaces, `{}`)
	if !interfaces.Success {
		t.Fatalf("GetNetworkInterfaces failed: %+v", interfaces.Error)
	}
}

func TestUpdateSettingsValidationAndPersistence(t *testing.T) {
	registry := testRegistry(t)

	invalid := call(t, registry, api.UpdateSettings, `{"settings":{"system":{"unsafe":true}}}`)
	if invalid.Success || invalid.Error.Code != apperror.InvalidRequest {
		t.Fatalf("unknown settings section accepted: %+v", invalid)
	}

	updated := call(t, registry, api.UpdateSettings, `{"settings":{"appearance":{"theme":"light"}}}`)
	if !updated.Success {
		t.Fatalf("UpdateSettings failed: %+v", updated.Error)
	}
	var data api.SettingsData
	if err := json.Unmarshal(updated.Data, &data); err != nil {
		t.Fatal(err)
	}
	var parsed map[string]json.RawMessage
	if err := json.Unmarshal(data.Settings, &parsed); err != nil {
		t.Fatal(err)
	}
	if _, ok := parsed["appearance"]; !ok {
		t.Fatalf("settings merge lost sections: %s", data.Settings)
	}
}

func TestUpdateSettingsRejectsPoisonedValues(t *testing.T) {
	registry := testRegistry(t)

	cases := []struct {
		name    string
		payload string
	}{
		{"bad theme", `{"settings":{"appearance":{"theme":"bogus"}}}`},
		{"bad glass opacity", `{"settings":{"appearance":{"glassOpacity":0.95}}}`},
		{"bad density", `{"settings":{"appearance":{"density":"roomy"}}}`},
		{"bad language", `{"settings":{"general":{"language":"xx-XX"}}}`},
		{"bad dashboard view", `{"settings":{"general":{"defaultDashboardView":"chaos"}}}`},
		{"bad default mode", `{"settings":{"protection":{"defaultMode":"everywhere"}}}`},
		{"bad categories type", `{"settings":{"protection":{"defaultCategories":"all"}}}`},
		{"bad fail behavior", `{"settings":{"protection":{"failBehavior":"fail-sideways"}}}`},
		{"bad retention", `{"settings":{"privacy":{"logRetentionDays":45}}}`},
		{"bad retention type", `{"settings":{"privacy":{"logRetentionDays":"30"}}}`},
		{"unknown section field", `{"settings":{"appearance":{"hacker":true}}}`},
		{"section not an object", `{"settings":{"appearance":"dark"}}`},
	}
	for _, testCase := range cases {
		response := call(t, registry, api.UpdateSettings, testCase.payload)
		if response.Success || response.Error == nil || response.Error.Code != apperror.InvalidRequest {
			t.Fatalf("%s: expected invalid_request, got %+v", testCase.name, response)
		}
	}
}

func TestUpdateSettingsAcceptsFullValidPatch(t *testing.T) {
	registry := testRegistry(t)

	payload := `{"settings":{
		"appearance":{"theme":"light","glassOpacity":0.4,"animations":false,"density":"compact"},
		"general":{"launchOnStartup":true,"startMinimized":true,"showNotifications":false,"language":"de-DE","defaultDashboardView":"activity"},
		"protection":{"defaultMode":"network","defaultCategories":["malware","phishing"],"failBehavior":"fail-closed"},
		"privacy":{"activityLogging":false,"logRetentionDays":90}
	}}`
	response := call(t, registry, api.UpdateSettings, payload)
	if !response.Success {
		t.Fatalf("valid full patch rejected: %+v", response.Error)
	}
	var data api.SettingsData
	if err := json.Unmarshal(response.Data, &data); err != nil {
		t.Fatal(err)
	}
	stored, ok, err := registry.deps.Repos.Settings.Get(context.Background(), "app.settings")
	if err != nil || !ok {
		t.Fatalf("settings not persisted: ok=%v err=%v", ok, err)
	}
	if !strings.Contains(stored.Value, `"theme":"light"`) || !strings.Contains(stored.Value, `"logRetentionDays":90`) {
		t.Fatalf("merge did not persist patched values: %s", stored.Value)
	}
}

func TestSecurityConfigRoundTrip(t *testing.T) {
	registry := testRegistry(t)
	response := call(t, registry, api.GetSecurityConfig, `{}`)
	if !response.Success {
		t.Fatalf("GetSecurityConfig failed: %+v", response.Error)
	}
	var data api.SecurityConfigData
	if err := json.Unmarshal(response.Data, &data); err != nil {
		t.Fatal(err)
	}
	if data.Source != "backend" || data.StrictMode {
		t.Fatalf("unexpected defaults: %+v", data)
	}

	response = call(t, registry, api.UpdateSecurityConfig, `{"strictMode":true,"tamperAlerts":false}`)
	if !response.Success {
		t.Fatalf("UpdateSecurityConfig failed: %+v", response.Error)
	}
	if err := json.Unmarshal(response.Data, &data); err != nil {
		t.Fatal(err)
	}
	if !data.StrictMode || data.TamperAlerts {
		t.Fatalf("update not reflected: %+v", data)
	}
	stored, ok, err := registry.deps.Repos.Settings.Get(context.Background(), "security.config")
	if err != nil || !ok || !strings.Contains(stored.Value, `"strictMode":true`) {
		t.Fatalf("security settings not persisted: ok=%v err=%v value=%s", ok, err, stored.Value)
	}
}

func TestUnsupportedAndInvalidRequests(t *testing.T) {
	registry := testRegistry(t)
	// EnableProtection is a known command now; without a protection service
	// wired into this registry it must fail with configuration_error.
	known := api.Request{APIVersion: api.APIVersion, RequestID: "req", Command: api.EnableProtection}
	response, err := registry.Dispatch(context.Background(), known)
	if err != nil {
		t.Fatal(err)
	}
	if response.Error == nil || response.Error.Code != apperror.ConfigurationError {
		t.Fatalf("expected configuration_error without a protection service: %+v", response)
	}
	unknown := api.Request{APIVersion: api.APIVersion, RequestID: "req", Command: "DefinitelyNotACommand"}
	response, _ = registry.Dispatch(context.Background(), unknown)
	if response.Error == nil || (response.Error.Code != apperror.UnsupportedOperation && response.Error.Code != apperror.UnknownCommand) {
		t.Fatalf("unknown command accepted: %+v", response)
	}
	badVersion := api.Request{APIVersion: "99", RequestID: "req", Command: api.GetSettings}
	response, _ = registry.Dispatch(context.Background(), badVersion)
	if response.Error.Code != apperror.UnsupportedVersion {
		t.Fatalf("bad version accepted: %+v", response)
	}
}
