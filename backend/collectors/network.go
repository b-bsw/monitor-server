package collectors

import (
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	psnet "github.com/shirou/gopsutil/v4/net"
)

func networkKind(name string, exists func(string) bool) string {
	switch {
	case name == "lo" || name == "lo0":
		return "Loopback"
	case exists("bridge") || strings.HasPrefix(name, "vmbr") || strings.HasPrefix(name, "docker") || strings.HasPrefix(name, "br-"):
		return "Bridge"
	case exists("bonding"):
		return "Bond"
	case exists("device"):
		return "Physical"
	case strings.Contains(name, ".") || strings.HasPrefix(name, "vlan"):
		return "VLAN"
	default:
		return "Virtual"
	}
}

func GetNetwork() ([]NetworkInfo, psnet.InterfaceStatList, error) {
	counters, err := psnet.IOCounters(true)
	if err != nil {
		return nil, nil, err
	}
	interfaces, _ := psnet.Interfaces()
	byName := map[string]psnet.InterfaceStat{}
	for _, i := range interfaces {
		byName[i.Name] = i
	}
	rows := make([]NetworkInfo, 0, len(counters))
	for _, c := range counters {
		if !filepath.IsLocal(c.Name) || filepath.Base(c.Name) != c.Name {
			continue
		}
		dir := filepath.Join("/sys/class/net", c.Name)
		read := func(key string) string {
			data, _ := os.ReadFile(filepath.Join(dir, key))
			return strings.TrimSpace(string(data))
		}
		kind := networkKind(c.Name, func(key string) bool { _, err := os.Stat(filepath.Join(dir, key)); return err == nil })
		if _, err := os.Stat(filepath.Join("/proc/net/vlan", c.Name)); err == nil && c.Name != "config" {
			kind = "VLAN"
		}
		i := byName[c.Name]
		n := NetworkInfo{Interface: c.Name, Index: i.Index, MAC: i.HardwareAddr, MTU: i.MTU, Kind: kind, State: read("operstate"), Duplex: read("duplex"), BytesRecv: c.BytesRecv, BytesSent: c.BytesSent, RXErrors: c.Errin, TXErrors: c.Errout, RXDrops: c.Dropin, TXDrops: c.Dropout, RXPackets: c.PacketsRecv, TXPackets: c.PacketsSent}
		if speed, _ := strconv.Atoi(read("speed")); speed > 0 && speed < 4294967295 {
			n.Speed = speed
		}
		for _, addr := range i.Addrs {
			n.Addresses = append(n.Addresses, addr.Addr)
		}
		rows = append(rows, n)
	}
	markSummaryLinks(rows)
	return rows, interfaces, nil
}

// Each interface has its own counter domain. Ignore the first sample after replacement or reset.
func NetworkRates(current, previous []NetworkInfo, now, last time.Time) {
	elapsed := now.Sub(last).Seconds()
	old := map[string]NetworkInfo{}
	for _, n := range previous {
		old[n.Interface] = n
	}
	for i := range current {
		n := &current[i]
		n.SampleMS = now.UnixMilli()
		n.RateValid, n.SendRate, n.RecvRate = false, 0, 0
		p, ok := old[n.Interface]
		if !ok || elapsed <= 0 || n.Index != p.Index || n.MAC != p.MAC || n.BytesRecv < p.BytesRecv || n.BytesSent < p.BytesSent {
			continue
		}
		n.SendRate = float64(n.BytesSent-p.BytesSent) / elapsed
		n.RecvRate = float64(n.BytesRecv-p.BytesRecv) / elapsed
		n.RateValid = true
	}
}

// Use the same links for Live and History. Counting a bridge and its member
// interfaces together would report the same traffic multiple times.
func markSummaryLinks(rows []NetworkInfo) {
	physical := false
	primary, best := -1, -1
	for i, n := range rows {
		if n.Kind == "Loopback" {
			continue
		}
		if n.Kind == "Physical" && n.State != "down" {
			rows[i].Summary = true
			physical = true
		}
		score := 0
		if n.State == "up" {
			score++
			if len(n.Addresses) > 0 {
				score++
			}
		}
		if score > best {
			primary, best = i, score
		}
	}
	if !physical && primary >= 0 {
		rows[primary].Summary = true
	}
}
