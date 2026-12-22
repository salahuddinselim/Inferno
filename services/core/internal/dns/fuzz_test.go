package dns

import (
	"net"
	"strings"
	"testing"

	mdns "github.com/miekg/dns"
)

func FuzzCacheTTL(f *testing.F) {
	seed := new(mdns.Msg)
	seed.SetQuestion("example.test.", mdns.TypeA)
	seed.Response = true
	seed.Answer = append(seed.Answer, &mdns.A{
		Hdr: mdns.RR_Header{Name: "example.test.", Rrtype: mdns.TypeA, Class: mdns.ClassINET, Ttl: 60},
		A:   net.ParseIP("192.0.2.1").To4(),
	})
	if packed, err := seed.Pack(); err == nil {
		f.Add(packed)
	}
	f.Fuzz(func(t *testing.T, data []byte) {
		var msg mdns.Msg
		if err := msg.Unpack(data); err != nil {
			return
		}
		ttl, ok := cacheTTL(&msg, 5, 3600)
		if ok && (ttl < 5 || ttl > 3600) {
			t.Fatalf("ttl %d outside [5, 3600]", ttl)
		}
	})
}

func FuzzNormalizeName(f *testing.F) {
	f.Add("Example.COM.")
	f.Add("")
	f.Add("  spaced.test  ")
	f.Fuzz(func(t *testing.T, name string) {
		got := NormalizeName(name)
		if got == "" {
			t.Fatal("normalized name must never be empty")
		}
		if !strings.HasSuffix(got, ".") {
			t.Fatalf("%q lacks a trailing dot", got)
		}
		if got != strings.ToLower(got) {
			t.Fatalf("%q is not lowercase", got)
		}
	})
}
