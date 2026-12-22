package dns

import (
	"context"
	"errors"
	"time"

	mdns "github.com/miekg/dns"
)

// errNoUpstream is returned when no upstream resolver is configured.
var errNoUpstream = errors.New("dns: no upstream resolver configured")

// forwarder relays queries to upstream resolvers, trying each in order and
// retrying over TCP when a UDP response is truncated.
type forwarder struct {
	upstreams []string
	timeout   time.Duration
}

// Exchange resolves req against the first upstream that answers.
func (f *forwarder) Exchange(ctx context.Context, req *mdns.Msg) (*mdns.Msg, error) {
	var lastErr error
	for _, addr := range f.upstreams {
		client := &mdns.Client{Net: "udp", Timeout: f.timeout}
		resp, _, err := client.ExchangeContext(ctx, req, addr)
		if err != nil {
			lastErr = err
			continue
		}
		if resp.Truncated {
			tcpClient := &mdns.Client{Net: "tcp", Timeout: f.timeout}
			tcpResp, _, tcpErr := tcpClient.ExchangeContext(ctx, req, addr)
			if tcpErr != nil {
				lastErr = tcpErr
				continue
			}
			resp = tcpResp
		}
		return resp, nil
	}
	if lastErr == nil {
		lastErr = errNoUpstream
	}
	return nil, lastErr
}
