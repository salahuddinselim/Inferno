package service

import (
	"encoding/json"
	"fmt"

	"github.com/sabrware/inferno/services/core/internal/apperror"
)

// validateSettingsObject enforces the same value constraints as the frontend
// Zod schema (apps/desktop/src/services/tauri/adapters.ts). Fields that are
// present are type- and value-checked; unknown fields are rejected. Missing
// fields stay untouched by the merge, so partial section patches keep working.
// Without this check a hostile IPC client could persist malformed values that
// the frontend then fails to parse, breaking the Settings screen.
func validateSettingsObject(settings map[string]json.RawMessage) error {
	for name, raw := range settings {
		var section map[string]json.RawMessage
		if err := json.Unmarshal(raw, &section); err != nil || section == nil {
			return apperror.New(apperror.InvalidRequest, fmt.Sprintf("invalid settings section: %s", name))
		}
		var err error
		switch name {
		case "appearance":
			err = validateAppearanceSection(section)
		case "general":
			err = validateGeneralSection(section)
		case "protection":
			err = validateProtectionSection(section)
		case "privacy":
			err = validatePrivacySection(section)
		default:
			// Unknown top-level sections are already rejected by
			// api.UpdateSettingsRequest.Validate; ignore legacy extras here.
			continue
		}
		if err != nil {
			return err
		}
	}
	return nil
}

func settingsFieldError(format string, args ...any) error {
	return apperror.New(apperror.InvalidRequest, fmt.Sprintf(format, args...))
}

func rejectUnknownSectionFields(section map[string]json.RawMessage, name string, allowed []string) error {
	allowedSet := make(map[string]struct{}, len(allowed))
	for _, field := range allowed {
		allowedSet[field] = struct{}{}
	}
	for field := range section {
		if _, ok := allowedSet[field]; !ok {
			return settingsFieldError("unknown settings field %q in section %q", field, name)
		}
	}
	return nil
}

func sectionEnum(section map[string]json.RawMessage, field string, allowed []string) error {
	raw, ok := section[field]
	if !ok {
		return nil
	}
	var value string
	if err := json.Unmarshal(raw, &value); err != nil {
		return settingsFieldError("settings field %q must be a string", field)
	}
	for _, candidate := range allowed {
		if value == candidate {
			return nil
		}
	}
	return settingsFieldError("settings field %q has an unsupported value %q", field, value)
}

func sectionBool(section map[string]json.RawMessage, field string) error {
	raw, ok := section[field]
	if !ok {
		return nil
	}
	var value bool
	if err := json.Unmarshal(raw, &value); err != nil {
		return settingsFieldError("settings field %q must be a boolean", field)
	}
	return nil
}

func sectionNumberBetween(section map[string]json.RawMessage, field string, min, max float64) error {
	raw, ok := section[field]
	if !ok {
		return nil
	}
	var value float64
	if err := json.Unmarshal(raw, &value); err != nil {
		return settingsFieldError("settings field %q must be a number", field)
	}
	if value < min || value > max {
		return settingsFieldError("settings field %q must be between %g and %g", field, min, max)
	}
	return nil
}

func sectionStringArray(section map[string]json.RawMessage, field string) error {
	raw, ok := section[field]
	if !ok {
		return nil
	}
	var values []string
	if err := json.Unmarshal(raw, &values); err != nil {
		return settingsFieldError("settings field %q must be an array of strings", field)
	}
	return nil
}

func validateAppearanceSection(section map[string]json.RawMessage) error {
	if err := rejectUnknownSectionFields(section, "appearance",
		[]string{"theme", "glassOpacity", "animations", "density"}); err != nil {
		return err
	}
	if err := sectionEnum(section, "theme", []string{"light", "dark", "system"}); err != nil {
		return err
	}
	if err := sectionNumberBetween(section, "glassOpacity", 0.2, 0.8); err != nil {
		return err
	}
	if err := sectionBool(section, "animations"); err != nil {
		return err
	}
	return sectionEnum(section, "density", []string{"comfortable", "compact"})
}

func validateGeneralSection(section map[string]json.RawMessage) error {
	if err := rejectUnknownSectionFields(section, "general",
		[]string{"launchOnStartup", "startMinimized", "showNotifications", "language", "defaultDashboardView"}); err != nil {
		return err
	}
	for _, field := range []string{"launchOnStartup", "startMinimized", "showNotifications"} {
		if err := sectionBool(section, field); err != nil {
			return err
		}
	}
	if err := sectionEnum(section, "language", []string{"en-US", "de-DE", "fr-FR", "es-ES"}); err != nil {
		return err
	}
	return sectionEnum(section, "defaultDashboardView", []string{"overview", "activity"})
}

func validateProtectionSection(section map[string]json.RawMessage) error {
	if err := rejectUnknownSectionFields(section, "protection",
		[]string{"defaultMode", "defaultCategories", "failBehavior"}); err != nil {
		return err
	}
	if err := sectionEnum(section, "defaultMode", []string{"local", "network"}); err != nil {
		return err
	}
	if err := sectionStringArray(section, "defaultCategories"); err != nil {
		return err
	}
	return sectionEnum(section, "failBehavior", []string{"fail-open", "fail-closed"})
}

func validatePrivacySection(section map[string]json.RawMessage) error {
	if err := rejectUnknownSectionFields(section, "privacy",
		[]string{"activityLogging", "logRetentionDays"}); err != nil {
		return err
	}
	if err := sectionBool(section, "activityLogging"); err != nil {
		return err
	}
	raw, ok := section["logRetentionDays"]
	if !ok {
		return nil
	}
	var value float64
	if err := json.Unmarshal(raw, &value); err != nil || (value != 7 && value != 30 && value != 90) {
		return settingsFieldError("settings field %q must be 7, 30 or 90", "logRetentionDays")
	}
	return nil
}
