//go:build windows

package devices

import (
	"context"
	"fmt"
	"net"
	"strings"
	"syscall"
	"unsafe"
)

var iphlpapi = syscall.NewLazyDLL("iphlpapi.dll")
var getIpNetTable = iphlpapi.NewProc("GetIpNetTable")

type mibIPNetRow struct {
	Index       uint32
	PhysAddrLen uint32
	PhysAddr    [8]byte
	Addr        uint32
	Type        uint32
}

type Info struct {
	ID         string
	IPAddress  string
	MACAddress string
	Connection string
	Status     string
	LastSeen   string
}

func interfaceKind(index uint32) string {
	interfaces, err := net.Interfaces()
	if err != nil {
		return "Unknown"
	}
	for _, iface := range interfaces {
		if uint32(iface.Index) != index {
			continue
		}
		name := strings.ToLower(iface.Name)
		switch {
		case strings.Contains(name, "wi-fi"), strings.Contains(name, "wireless"), strings.Contains(name, "wlan"):
			return "Wi-Fi"
		case strings.Contains(name, "ethernet"), strings.Contains(name, "eth"):
			return "Ethernet"
		default:
			return "Unknown"
		}
	}
	return "Unknown"
}

func formatMAC(row *mibIPNetRow) string {
	length := int(row.PhysAddrLen)
	if length < 1 || length > len(row.PhysAddr) {
		return ""
	}
	parts := make([]string, 0, length)
	for _, value := range row.PhysAddr[:length] {
		parts = append(parts, fmt.Sprintf("%02X", value))
	}
	return strings.Join(parts, ":")
}

// Discover reads the local ARP cache. It is passive: INFERNO does not send
// packets to or access any other device on the network.
func Discover(_ context.Context) ([]Info, error) {
	var size uint32
	first, _, _ := getIpNetTable.Call(0, uintptr(unsafe.Pointer(&size)), 0)
	if first != 0 && first != 122 {
		return nil, fmt.Errorf("query ARP table size: %w", syscall.Errno(first))
	}
	if size == 0 {
		return []Info{}, nil
	}
	buffer := make([]byte, size)
	result, _, _ := getIpNetTable.Call(uintptr(unsafe.Pointer(&buffer[0])), uintptr(unsafe.Pointer(&size)), 0)
	if result != 0 {
		return nil, fmt.Errorf("read ARP table: %w", syscall.Errno(result))
	}
	count := *(*uint32)(unsafe.Pointer(&buffer[0]))
	rowSize := unsafe.Sizeof(mibIPNetRow{})
	out := make([]Info, 0, count)
	seen := map[string]bool{}
	for index := uint32(0); index < count; index++ {
		offset := uintptr(4) + uintptr(index)*rowSize
		if offset+rowSize > uintptr(len(buffer)) {
			break
		}
		row := (*mibIPNetRow)(unsafe.Pointer(uintptr(unsafe.Pointer(&buffer[0])) + offset))
		addr := row.Addr
		ip := net.IPv4(byte(addr), byte(addr>>8), byte(addr>>16), byte(addr>>24)).String()
		mac := formatMAC(row)
		if ip == "0.0.0.0" || ip == "255.255.255.255" || mac == "" || seen[ip] {
			continue
		}
		if mac == "00:00:00:00:00:00" || strings.HasPrefix(mac, "FF:FF:FF") || strings.HasPrefix(mac, "01:00:5E") {
			continue
		}
		if !isPrivate(ip) {
			continue
		}
		seen[ip] = true
		out = append(out, Info{
			ID:         mac,
			IPAddress:  ip,
			MACAddress: mac,
			Connection: interfaceKind(row.Index),
			Status:     "online",
			LastSeen:   "just now",
		})
	}
	return out, nil
}

func isPrivate(ip string) bool {
	parsed := net.ParseIP(ip)
	if parsed == nil {
		return false
	}
	return parsed.IsPrivate()
}

