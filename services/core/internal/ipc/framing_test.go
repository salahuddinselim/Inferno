package ipc

import (
	"bytes"
	"testing"
)

func TestFrameRoundTrip(t *testing.T) {
	var buffer bytes.Buffer
	payload := []byte(`{"api_version":"1","request_id":"req-1"}`)
	if err := WriteFrame(&buffer, payload); err != nil {
		t.Fatal(err)
	}
	decoded, err := ReadFrame(&buffer)
	if err != nil {
		t.Fatal(err)
	}
	if string(decoded) != string(payload) {
		t.Fatalf("frame mismatch: %s", decoded)
	}
}

func TestFrameRejectsOversizedAndMalformed(t *testing.T) {
	if err := WriteFrame(&bytes.Buffer{}, make([]byte, MaxFrameSize+1)); err != ErrFrameTooLarge {
		t.Fatalf("expected oversized frame error, got %v", err)
	}
	bad := append([]byte{0xff, 0xff, 0xff, 0x7f}, []byte("body")...)
	if _, err := ReadFrame(bytes.NewReader(bad)); err != ErrFrameTooLarge {
		t.Fatalf("expected oversized header error, got %v", err)
	}
	if _, err := ReadFrame(bytes.NewReader([]byte{0x02, 0x00, 0x00, 0x00, 0x7b})); err == nil {
		t.Fatal("expected truncated frame error")
	}
}
