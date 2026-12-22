//go:build windows

package network

import (
	"context"
	"encoding/json"
	"fmt"
	"os/exec"
	"strings"
)

// WindowsSystem drives the DNS client through PowerShell cmdlets.
type WindowsSystem struct {
	PowerShell string
}

// NewSystem returns the Windows implementation.
func NewSystem() System {
	return &WindowsSystem{PowerShell: "powershell.exe"}
}

func (w *WindowsSystem) run(ctx context.Context, script string) (string, error) {
	cmd := exec.CommandContext(ctx, w.PowerShell, "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script)
	out, err := cmd.CombinedOutput()
	if err != nil {
		return string(out), fmt.Errorf("powershell: %w: %s", err, strings.TrimSpace(string(out)))
	}
	return string(out), nil
}

type adapterJSON struct {
	Alias   string   `json:"Alias"`
	Family  int      `json:"Family"`
	Servers []string `json:"Servers"`
	Dhcp    string   `json:"Dhcp"`
}

const listScript = `
$up = (Get-NetAdapter | Where-Object { $_.Status -eq 'Up' }).InterfaceAlias
$dns = Get-DnsClientServerAddress | Where-Object { $up -contains $_.InterfaceAlias }
$dhcp = @{}
Get-NetIPInterface | ForEach-Object { $dhcp["$($_.InterfaceAlias)|$([int]$_.AddressFamily)"] = "$($_.Dhcp)" }
$dns | ForEach-Object {
  [pscustomobject]@{
    Alias   = $_.InterfaceAlias
    Family  = [int]$_.AddressFamily
    Servers = @($_.ServerAddresses)
    Dhcp    = $dhcp["$($_.InterfaceAlias)|$($_.AddressFamily)"]
  }
} | ConvertTo-Json -Compress
`

// Adapters lists DNS settings for every interface that is up.
func (w *WindowsSystem) Adapters(ctx context.Context) ([]Adapter, error) {
	output, err := w.run(ctx, listScript)
	if err != nil {
		return nil, err
	}
	output = strings.TrimSpace(output)
	if output == "" || output == "null" {
		return nil, nil
	}
	var entries []adapterJSON
	if strings.HasPrefix(output, "{") {
		var single adapterJSON
		if err := json.Unmarshal([]byte(output), &single); err != nil {
			return nil, fmt.Errorf("network: parse adapter list: %w", err)
		}
		entries = []adapterJSON{single}
	} else if err := json.Unmarshal([]byte(output), &entries); err != nil {
		return nil, fmt.Errorf("network: parse adapter list: %w", err)
	}
	adapters := make([]Adapter, 0, len(entries))
	for _, entry := range entries {
		family := "IPv4"
		if entry.Family == 23 {
			family = "IPv6"
		}
		adapters = append(adapters, Adapter{
			Name: entry.Alias, Family: family, Servers: entry.Servers,
			DHCP: strings.EqualFold(entry.Dhcp, "Enabled"),
		})
	}
	return adapters, nil
}

func psQuote(value string) string {
	return "'" + strings.ReplaceAll(value, "'", "''") + "'"
}

// SetDNS points an adapter at servers.
func (w *WindowsSystem) SetDNS(ctx context.Context, adapter Adapter, servers []string) error {
	if len(servers) == 0 {
		return w.ResetDNS(ctx, adapter)
	}
	quoted := make([]string, 0, len(servers))
	for _, server := range servers {
		quoted = append(quoted, psQuote(server))
	}
	script := fmt.Sprintf("Set-DnsClientServerAddress -InterfaceAlias %s -ServerAddresses @(%s)",
		psQuote(adapter.Name), strings.Join(quoted, ","))
	_, err := w.run(ctx, script)
	return err
}

// ResetDNS returns an adapter to DHCP-provided resolvers.
func (w *WindowsSystem) ResetDNS(ctx context.Context, adapter Adapter) error {
	_, err := w.run(ctx, fmt.Sprintf("Set-DnsClientServerAddress -InterfaceAlias %s -ResetServerAddresses", psQuote(adapter.Name)))
	return err
}

// FlushCache clears the resolver cache so changes take effect immediately.
func (w *WindowsSystem) FlushCache(ctx context.Context) error {
	_, err := w.run(ctx, "Clear-DnsClientCache")
	return err
}

const firewallRuleName = "INFERNO DNS"

// AllowDNSInbound opens UDP/TCP 53 for LAN clients on private and domain
// networks. The rule is replaced, so the call is idempotent.
func (w *WindowsSystem) AllowDNSInbound(ctx context.Context) error {
	script := fmt.Sprintf(
		"Remove-NetFirewallRule -DisplayName '%s' -ErrorAction SilentlyContinue; "+
			"New-NetFirewallRule -DisplayName '%s' -Direction Inbound -Action Allow -Protocol UDP -LocalPort 53 -Profile Private,Domain -ErrorAction Stop | Out-Null; "+
			"New-NetFirewallRule -DisplayName '%s' -Direction Inbound -Action Allow -Protocol TCP -LocalPort 53 -Profile Private,Domain -ErrorAction Stop | Out-Null",
		firewallRuleName, firewallRuleName, firewallRuleName)
	_, err := w.run(ctx, script)
	return err
}

// RemoveDNSInbound deletes the firewall rules created by AllowDNSInbound.
func (w *WindowsSystem) RemoveDNSInbound(ctx context.Context) error {
	_, err := w.run(ctx, fmt.Sprintf("Remove-NetFirewallRule -DisplayName '%s' -ErrorAction SilentlyContinue", firewallRuleName))
	return err
}
