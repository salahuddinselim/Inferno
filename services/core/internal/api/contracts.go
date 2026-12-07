package api

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/sabrware/inferno/services/core/internal/apperror"
)

const (
	APIVersion     = "1"
	Protocol       = "inferno/ipc"
	MaxFrameSize   = 1 << 20
	MaxIDLength    = 64
	MaxSearchLen   = 200
	AuthMACLength  = 64
	NonceLength    = 32
)

const (
	GetSystemStatus     = "GetSystemStatus"
	GetDashboardStats   = "GetDashboardStats"
	GetProtectionStatus = "GetProtectionStatus"
	GetSettings         = "GetSettings"
	UpdateSettings      = "UpdateSettings"
	GetDevices          = "GetDevices"
	GetFilteringRules   = "GetFilteringRules"
	GetActivity         = "GetActivity"
	GetDiagnostics      = "GetDiagnostics"
	GetNetworkInterfaces = "GetNetworkInterfaces"
)

var commands = map[string]struct{}{
	GetSystemStatus: {}, GetDashboardStats: {}, GetProtectionStatus: {},
	GetSettings: {}, UpdateSettings: {}, GetDevices: {},
	GetFilteringRules: {}, GetActivity: {}, GetDiagnostics: {},
	GetNetworkInterfaces: {},
}

var unsupportedCommands = map[string]bool{
	"EnableProtection": true, "DisableProtection": true,
	"ConfigureLocalDNS": true, "RestoreNetworkSettings": true,
	"UpdateBlocklists": true, "CreateDomainRule": true, "DeleteDomainRule": true,
}

func IsKnownCommand(name string) bool {
	_, ok := commands[name]
	return ok
}

func IsUnsupportedCommand(name string) bool {
	return unsupportedCommands[name]
}

func Commands() []string {
	out := make([]string, 0, len(commands))
	for name := range commands {
		out = append(out, name)
	}
	return out
}

type Request struct {
	APIVersion string          `json:"api_version"`
	RequestID  string          `json:"request_id"`
	Command    string          `json:"command"`
	Payload    json.RawMessage `json:"payload"`
}

type ErrorBody struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

type Response struct {
	APIVersion string          `json:"api_version"`
	RequestID  string          `json:"request_id"`
	Success    bool            `json:"success"`
	Data       json.RawMessage `json:"data,omitempty"`
	Error      *ErrorBody      `json:"error"`
}

type AuthChallenge struct {
	APIVersion string `json:"api_version"`
	Nonce      string `json:"nonce"`
}

type AuthResponse struct {
	APIVersion string `json:"api_version"`
	RequestID  string `json:"request_id"`
	MAC        string `json:"mac"`
}

func Success(requestID string, data any) Response {
	encoded, err := json.Marshal(data)
	if err != nil {
		return Failure(requestID, apperror.InternalError, "encode response")
	}
	return Response{APIVersion: APIVersion, RequestID: requestID, Success: true, Data: encoded}
}

func Failure(requestID, code, message string) Response {
	return Response{
		APIVersion: APIVersion,
		RequestID:  requestID,
		Success:    false,
		Error:      &ErrorBody{Code: code, Message: message},
	}
}

func FailureFromError(requestID string, err error) Response {
	var appErr *apperror.Error
	if errors.As(err, &appErr) {
		return Failure(requestID, appErr.Code, appErr.Message)
	}
	return Failure(requestID, apperror.InternalError, "operation failed")
}

func ValidateEnvelope(req Request) error {
	if req.APIVersion != APIVersion {
		return apperror.New(apperror.UnsupportedVersion, "unsupported API version")
	}
	if strings.TrimSpace(req.RequestID) == "" || len(req.RequestID) > MaxIDLength {
		return apperror.New(apperror.InvalidRequest, "invalid request id")
	}
	if IsUnsupportedCommand(req.Command) {
		return apperror.New(apperror.UnsupportedOperation, "command is not available in this build")
	}
	if !IsKnownCommand(req.Command) {
		return apperror.New(apperror.UnknownCommand, "unknown command")
	}
	if len(req.Payload) > MaxFrameSize {
		return apperror.New(apperror.InvalidRequest, "payload too large")
	}
	return nil
}

func DecodePayload[T any](req Request, target *T) error {
	if len(req.Payload) == 0 || string(req.Payload) == "null" {
		return nil
	}
	if len(req.Payload) > MaxFrameSize {
		return apperror.New(apperror.InvalidRequest, "payload too large")
	}
	if err := json.Unmarshal(req.Payload, target); err != nil {
		return apperror.New(apperror.InvalidRequest, "invalid payload")
	}
	return nil
}

func ComputeMAC(key []byte, nonceHex string) (string, error) {
	nonce, err := hex.DecodeString(nonceHex)
	if err != nil || len(nonce) != NonceLength {
		return "", apperror.New(apperror.InvalidRequest, "invalid authentication challenge")
	}
	mac := hmac.New(sha256.New, key)
	mac.Write(nonce)
	return hex.EncodeToString(mac.Sum(nil)), nil
}

func VerifyMAC(key []byte, nonceHex, candidate string) error {
	expected, err := ComputeMAC(key, nonceHex)
	if err != nil {
		return err
	}
	provided, err := hex.DecodeString(candidate)
	if err != nil || len(provided) != sha256.Size {
		return apperror.New(apperror.Unauthorized, "invalid authentication response")
	}
	expectedBytes, _ := hex.DecodeString(expected)
	if !hmac.Equal(expectedBytes, provided) {
		return apperror.New(apperror.Unauthorized, "authentication failed")
	}
	return nil
}

type EmptyRequest struct{}

type UpdateSettingsRequest struct {
	Settings json.RawMessage `json:"settings"`
}

func (r UpdateSettingsRequest) Validate() error {
	if len(r.Settings) == 0 || len(r.Settings) > MaxFrameSize || !json.Valid(r.Settings) {
		return apperror.New(apperror.InvalidRequest, "settings must be a valid JSON object")
	}
	var object map[string]json.RawMessage
	if err := json.Unmarshal(r.Settings, &object); err != nil || object == nil {
		return apperror.New(apperror.InvalidRequest, "settings must be an object")
	}
	allowed := map[string]bool{"appearance": true, "general": true, "protection": true, "privacy": true}
	for key, value := range object {
		if !allowed[key] {
			return apperror.New(apperror.InvalidRequest, fmt.Sprintf("unknown settings section: %s", key))
		}
		var section map[string]json.RawMessage
		if err := json.Unmarshal(value, &section); err != nil || section == nil {
			return apperror.New(apperror.InvalidRequest, fmt.Sprintf("invalid settings section: %s", key))
		}
	}
	return nil
}

type GetActivityRequest struct {
	Search   string `json:"search"`
	Category string `json:"category"`
	Device   string `json:"device"`
	Date     string `json:"date"`
	Decision string `json:"decision"`
	Page     int    `json:"page"`
	PageSize int    `json:"pageSize"`
}

func (r GetActivityRequest) Validate() error {
	if len(r.Search) > MaxSearchLen {
		return apperror.New(apperror.InvalidRequest, "search too long")
	}
	if r.Page < 1 {
		return apperror.New(apperror.InvalidRequest, "page must be at least 1")
	}
	if r.PageSize < 1 || r.PageSize > 200 {
		return apperror.New(apperror.InvalidRequest, "pageSize must be between 1 and 200")
	}
	if r.Date != "" && r.Date != "all" && r.Date != "today" && r.Date != "week" {
		return apperror.New(apperror.InvalidRequest, "invalid date filter")
	}
	if r.Decision != "" && r.Decision != "all" && r.Decision != "allowed" && r.Decision != "blocked" {
		return apperror.New(apperror.InvalidRequest, "invalid decision filter")
	}
	return nil
}

type SystemStatusData struct {
	Product   string `json:"product"`
	Company   string `json:"company"`
	Version   string `json:"version"`
	State     string `json:"state"`
	Transport string `json:"transport"`
	Connected bool   `json:"connected"`
	Health    string `json:"health"`
}

type DashboardStatsData struct {
	TotalDNSRequests int64  `json:"totalDnsRequests"`
	BlockedRequests  int64  `json:"blockedRequests"`
	ThreatsBlocked   int64  `json:"threatsBlocked"`
	ConnectedDevices int64  `json:"connectedDevices"`
	Source           string `json:"source"`
}

type ProtectionStatusData struct {
	State        string `json:"state"`
	Mode         string `json:"mode"`
	DNSStatus    string `json:"dnsStatus"`
	LastVerified string `json:"lastVerified"`
	Health       int    `json:"health"`
	Source       string `json:"source"`
}

type SettingsData struct {
	Settings json.RawMessage `json:"settings"`
	Source   string          `json:"source"`
}

type DeviceData struct {
	ID                 string   `json:"id"`
	Name               string   `json:"name"`
	IPAddress          string   `json:"ipAddress"`
	MACAddress         string   `json:"macAddress,omitempty"`
	Connection         string   `json:"connection"`
	Status             string   `json:"status"`
	Policy             string   `json:"policy"`
	LastSeen           string   `json:"lastSeen"`
	AllowedCategories  []string `json:"allowedCategories"`
	BlockedCategories  []string `json:"blockedCategories"`
	CustomRules        int      `json:"customRules"`
	Requests24h        int64    `json:"requests24h"`
	Blocked24h         int64    `json:"blocked24h"`
	Discovery          string   `json:"discovery"`
}

type DevicesData struct {
	Devices []DeviceData `json:"devices"`
	Source  string       `json:"source"`
}

type CategoryData struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Description string `json:"description"`
	Enabled     bool   `json:"enabled"`
	RuleCount   int    `json:"ruleCount"`
	LastUpdated string `json:"lastUpdated"`
}

type RuleData struct {
	ID        string `json:"id"`
	Domain    string `json:"domain"`
	Action    string `json:"action"`
	Category  string `json:"category"`
	Note      string `json:"note"`
	Enabled   bool   `json:"enabled"`
	CreatedAt string `json:"createdAt"`
}

type FilteringRulesData struct {
	Categories []CategoryData `json:"categories"`
	Rules      []RuleData     `json:"rules"`
	Source     string         `json:"source"`
}

type ActivityItem struct {
	ID        string `json:"id"`
	Domain    string `json:"domain"`
	Category  string `json:"category"`
	Device    string `json:"device"`
	Decision  string `json:"decision"`
	Timestamp string `json:"timestamp"`
	Reason    string `json:"reason"`
}

type ActivityData struct {
	Items    []ActivityItem `json:"items"`
	Total    int            `json:"total"`
	Page     int            `json:"page"`
	PageSize int            `json:"pageSize"`
	Source   string         `json:"source"`
}

type DiagnosticsData struct {
	CapturedAt        string `json:"capturedAt"`
	ApplicationHealth string `json:"applicationHealth"`
	Database          string `json:"database"`
	UptimeSeconds     int64  `json:"uptimeSeconds"`
	Source            string `json:"source"`
	Redacted          bool   `json:"redacted"`
}

type NetworkInterfaceData struct {
	Name   string `json:"name"`
	Type   string `json:"type"`
	IPv4   string `json:"ipv4"`
	IPv6   string `json:"ipv6,omitempty"`
	Status string `json:"status"`
}

type NetworkInterfacesData struct {
	Interfaces []NetworkInterfaceData `json:"interfaces"`
	Source     string                 `json:"source"`
}
