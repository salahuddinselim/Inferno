package apperror

import (
	"errors"
	"fmt"
)

// Error is a stable, serializable application error. Codes are part of the IPC contract.
type Error struct {
	Code    string
	Message string
	Cause   error
}

func (e *Error) Error() string {
	if e.Cause != nil {
		return fmt.Sprintf("%s: %s: %v", e.Code, e.Message, e.Cause)
	}
	return fmt.Sprintf("%s: %s", e.Code, e.Message)
}

func (e *Error) Unwrap() error { return e.Cause }

func New(code, message string) *Error {
	return &Error{Code: code, Message: message}
}

func Wrap(code, message string, cause error) *Error {
	return &Error{Code: code, Message: message, Cause: cause}
}

func Code(err error) string {
	var appErr *Error
	if errors.As(err, &appErr) {
		return appErr.Code
	}
	return "internal_error"
}

const (
	InvalidRequest       = "invalid_request"
	UnsupportedVersion   = "unsupported_version"
	UnsupportedOperation = "unsupported_operation"
	UnknownCommand       = "unknown_command"
	Unauthorized      = "unauthorized"
	Timeout           = "timeout"
	RateLimited       = "rate_limited"
	ServiceUnavailable = "service_unavailable"
	ConfigurationError = "configuration_error"
	NetworkError       = "network_error"
	VerificationFailed = "verification_failed"
	NotImplemented     = "not_implemented"
	InternalError       = "internal_error"
)
