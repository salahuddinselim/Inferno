package api

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/sabrware/inferno/services/core/internal/apperror"
)

func validRequest(command string) Request {
	return Request{APIVersion: APIVersion, RequestID: "req-1", Command: command, Payload: json.RawMessage(`{}`)}
}

func TestValidateEnvelope(t *testing.T) {
	if err := ValidateEnvelope(validRequest(GetSystemStatus)); err != nil {
		t.Fatalf("valid request rejected: %v", err)
	}
	cases := []struct {
		name string
		req  Request
		code string
	}{
		{"version", Request{APIVersion: "2", RequestID: "req", Command: GetSettings}, apperror.UnsupportedVersion},
		{"id", Request{APIVersion: APIVersion, RequestID: strings.Repeat("x", 100), Command: GetSettings}, apperror.InvalidRequest},
		{"empty-id", Request{APIVersion: APIVersion, RequestID: " ", Command: GetSettings}, apperror.InvalidRequest},
		{"command", Request{APIVersion: APIVersion, RequestID: "req", Command: "DropDatabase"}, apperror.UnknownCommand},
		{"size", Request{APIVersion: APIVersion, RequestID: "req", Command: GetSettings, Payload: json.RawMessage(`"` + strings.Repeat("a", MaxFrameSize+1) + `"`)}, apperror.InvalidRequest},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := apperror.Code(ValidateEnvelope(tc.req)); got != tc.code {
				t.Fatalf("code = %q, want %q", got, tc.code)
			}
		})
	}
}

func TestPayloadValidationAndAuth(t *testing.T) {
	req := validRequest(UpdateSettings)
	req.Payload = json.RawMessage(`{"settings":{"theme":"dark"}}`)
	var settings UpdateSettingsRequest
	if err := DecodePayload(req, &settings); err != nil {
		t.Fatal(err)
	}
	if settings.Validate() == nil {
		t.Fatal("unknown top-level settings key accepted")
	}

	req.Payload = json.RawMessage(`{"settings":{"appearance":{"theme":"dark"}}}`)
	if err := DecodePayload(req, &settings); err != nil {
		t.Fatal(err)
	}
	if err := settings.Validate(); err != nil {
		t.Fatalf("valid settings rejected: %v", err)
	}

	activity := GetActivityRequest{Page: 1, PageSize: 50, Date: "today", Decision: "blocked"}
	if err := activity.Validate(); err != nil {
		t.Fatalf("valid activity rejected: %v", err)
	}
	bad := []GetActivityRequest{
		{Page: 0, PageSize: 10},
		{Page: 1, PageSize: 500},
		{Page: 1, PageSize: 10, Date: "year"},
		{Page: 1, PageSize: 10, Decision: "maybe"},
	}
	for _, item := range bad {
		if item.Validate() == nil {
			t.Fatalf("invalid activity accepted: %+v", item)
		}
	}

	nonce := strings.Repeat("ab", NonceLength)
	mac, err := ComputeMAC([]byte("test-key"), nonce)
	if err != nil {
		t.Fatal(err)
	}
	if err := VerifyMAC([]byte("test-key"), nonce, mac); err != nil {
		t.Fatalf("valid MAC rejected: %v", err)
	}
	if err := VerifyMAC([]byte("other-key"), nonce, mac); apperror.Code(err) != apperror.Unauthorized {
		t.Fatalf("wrong key accepted: %v", err)
	}
}

func TestResponseSerialization(t *testing.T) {
	resp := Success("req-1", DashboardStatsData{TotalDNSRequests: 10, Source: "backend"})
	if !resp.Success || resp.APIVersion != APIVersion {
		t.Fatalf("unexpected success envelope: %+v", resp)
	}
	encoded, err := json.Marshal(resp)
	if err != nil {
		t.Fatal(err)
	}
	var body map[string]any
	if err := json.Unmarshal(encoded, &body); err != nil {
		t.Fatal(err)
	}
	if body["success"] != true || body["error"] != nil {
		t.Fatalf("unexpected serialized envelope: %v", body)
	}

	failed := FailureFromError("req-2", apperror.New(apperror.Unauthorized, "denied"))
	if failed.Success || failed.Error == nil || failed.Error.Code != apperror.Unauthorized {
		t.Fatalf("unexpected failure envelope: %+v", failed)
	}
	failedBytes, _ := json.Marshal(failed)
	if !strings.Contains(string(failedBytes), `"success":false`) {
		t.Fatalf("missing success=false: %s", failedBytes)
	}
}
