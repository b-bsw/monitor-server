package collectors

import (
	"os"

	"github.com/shirou/gopsutil/v4/cpu"
	"github.com/shirou/gopsutil/v4/disk"
	"github.com/shirou/gopsutil/v4/host"
	"github.com/shirou/gopsutil/v4/load"
	"github.com/shirou/gopsutil/v4/mem"
)

type CPUInfo struct {
	Details      *CPUDetails `json:"details,omitempty"`
	PerCore      []float64   `json:"per_core,omitempty"`
	UsagePercent float64     `json:"usage_percent"`
	Cores        int         `json:"cores"`
}

type RAMInfo struct {
	Speed       *MemorySpeed `json:"speed,omitempty"`
	Total       uint64       `json:"total"`
	Used        uint64       `json:"used"`
	Free        uint64       `json:"free"`
	UsedPercent float64      `json:"used_percent"`
}

type DiskInfo struct {
	Device      string  `json:"device"`
	Filesystem  string  `json:"filesystem"`
	InodesTotal uint64  `json:"inodes_total"`
	InodesFree  uint64  `json:"inodes_free"`
	Path        string  `json:"path"`
	Total       uint64  `json:"total"`
	Used        uint64  `json:"used"`
	Free        uint64  `json:"free"`
	UsedPercent float64 `json:"used_percent"`
}

type NetworkInfo struct {
	Summary   bool     `json:"summary"`
	Index     int      `json:"index"`
	Kind      string   `json:"kind"`
	State     string   `json:"state,omitempty"`
	Addresses []string `json:"addresses,omitempty"`
	MAC       string   `json:"mac,omitempty"`
	MTU       int      `json:"mtu,omitempty"`
	Speed     int      `json:"speed_mbps,omitempty"`
	Duplex    string   `json:"duplex,omitempty"`
	RXErrors  uint64   `json:"rx_errors"`
	TXErrors  uint64   `json:"tx_errors"`
	RXDrops   uint64   `json:"rx_drops"`
	TXDrops   uint64   `json:"tx_drops"`
	RXPackets uint64   `json:"rx_packets"`
	TXPackets uint64   `json:"tx_packets"`
	SampleMS  int64    `json:"sample_ms"`
	RateValid bool     `json:"rate_valid"`
	Interface string   `json:"interface"`
	BytesSent uint64   `json:"bytes_sent"`
	BytesRecv uint64   `json:"bytes_recv"`
	// per-second deltas (computed by caller with two snapshots)
	SendRate float64 `json:"send_rate_bps"`
	RecvRate float64 `json:"recv_rate_bps"`
}

type UptimeInfo struct {
	Seconds uint64 `json:"seconds"`
	Days    int    `json:"days"`
	Hours   int    `json:"hours"`
	Minutes int    `json:"minutes"`
}

type LoadAvgInfo struct {
	Load1  float64 `json:"load1"`
	Load5  float64 `json:"load5"`
	Load15 float64 `json:"load15"`
}

type SwapInfo struct {
	Total       uint64  `json:"total"`
	Used        uint64  `json:"used"`
	Free        uint64  `json:"free"`
	UsedPercent float64 `json:"used_percent"`
}

type CPUTempInfo struct {
	Sensors   []CPUSensor `json:"sensors,omitempty"`
	Celsius   float64     `json:"celsius"`
	Available bool        `json:"available"`
}

func GetCPU() (CPUInfo, error) {
	// interval=0 returns usage since last call — no blocking sleep
	percents, err := cpu.Percent(0, false)
	if err != nil {
		return CPUInfo{}, err
	}
	count, _ := cpu.Counts(true)
	usage := 0.0
	if len(percents) > 0 {
		usage = percents[0]
	}
	return CPUInfo{UsagePercent: usage, Cores: count}, nil
}

// GetPerCoreCPU samples logical CPUs in OS order. Call once per sampling
// interval, since gopsutil tracks the previous sample within this process.
func GetPerCoreCPU() ([]float64, error) {
	return cpu.Percent(0, true)
}

func GetRAM() (RAMInfo, error) {
	v, err := mem.VirtualMemory()
	if err != nil {
		return RAMInfo{}, err
	}
	return RAMInfo{
		Speed:       memorySpeed(),
		Total:       v.Total,
		Used:        v.Used,
		Free:        v.Free,
		UsedPercent: v.UsedPercent,
	}, nil
}

func GetDisks() ([]DiskInfo, error) {
	parts, err := disk.Partitions(true)
	if err != nil {
		return nil, err
	}
	var result []DiskInfo
	seen := map[string]bool{}
	for _, p := range parts {
		switch p.Fstype {
		case "proc", "devtmpfs", "devpts", "sysfs", "cgroup", "cgroup2", "debugfs", "securityfs", "tracefs", "squashfs", "autofs", "mqueue", "hugetlbfs", "pstore", "configfs", "fusectl", "rpc_pipefs", "binfmt_misc", "nsfs", "bpf", "efivarfs":
			continue
		case "overlay", "tmpfs":
			if p.Mountpoint != "/" {
				continue
			}
		}
		// Docker and other runtimes bind individual files such as /etc/hosts.
		if info, err := os.Stat(p.Mountpoint); err != nil || !info.IsDir() || seen[p.Mountpoint] {
			continue
		}
		seen[p.Mountpoint] = true
		usage, err := disk.Usage(p.Mountpoint)
		if err != nil || usage.Total == 0 {
			continue
		}
		result = append(result, DiskInfo{
			Device: p.Device, Filesystem: p.Fstype, InodesTotal: usage.InodesTotal, InodesFree: usage.InodesFree,
			Path:        p.Mountpoint,
			Total:       usage.Total,
			Used:        usage.Used,
			Free:        usage.Free,
			UsedPercent: usage.UsedPercent,
		})
	}
	return result, nil
}

func GetLoadAvg() (LoadAvgInfo, error) {
	avg, err := load.Avg()
	if err != nil {
		return LoadAvgInfo{}, err
	}
	return LoadAvgInfo{Load1: avg.Load1, Load5: avg.Load5, Load15: avg.Load15}, nil
}

func GetSwap() (SwapInfo, error) {
	s, err := mem.SwapMemory()
	if err != nil {
		return SwapInfo{}, err
	}
	return SwapInfo{
		Total:       s.Total,
		Used:        s.Used,
		Free:        s.Free,
		UsedPercent: s.UsedPercent,
	}, nil
}

func GetUptime() (UptimeInfo, error) {
	secs, err := host.Uptime()
	if err != nil {
		return UptimeInfo{}, err
	}
	d := int(secs / 86400)
	h := int((secs % 86400) / 3600)
	m := int((secs % 3600) / 60)
	return UptimeInfo{Seconds: secs, Days: d, Hours: h, Minutes: m}, nil
}
