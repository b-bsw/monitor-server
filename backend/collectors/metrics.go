package collectors

import (
	"context"
	stdnet "net"
	"time"

	"github.com/shirou/gopsutil/v4/cpu"
	"github.com/shirou/gopsutil/v4/disk"
	"github.com/shirou/gopsutil/v4/host"
	"github.com/shirou/gopsutil/v4/mem"
	psnet "github.com/shirou/gopsutil/v4/net"
)

type CPUInfo struct {
	UsagePercent float64 `json:"usage_percent"`
	Cores        int     `json:"cores"`
}

type RAMInfo struct {
	Total       uint64  `json:"total"`
	Used        uint64  `json:"used"`
	Free        uint64  `json:"free"`
	UsedPercent float64 `json:"used_percent"`
}

type DiskInfo struct {
	Path        string  `json:"path"`
	Total       uint64  `json:"total"`
	Used        uint64  `json:"used"`
	Free        uint64  `json:"free"`
	UsedPercent float64 `json:"used_percent"`
}

type NetworkInfo struct {
	Interface string `json:"interface"`
	BytesSent uint64 `json:"bytes_sent"`
	BytesRecv uint64 `json:"bytes_recv"`
	// per-second deltas (computed by caller with two snapshots)
	SendRate float64 `json:"send_rate_bps"`
	RecvRate float64 `json:"recv_rate_bps"`
}

type PingResult struct {
	Host    string  `json:"host"`
	Latency float64 `json:"latency_ms"`
	Online  bool    `json:"online"`
}

type UptimeInfo struct {
	Seconds uint64 `json:"seconds"`
	Days    int    `json:"days"`
	Hours   int    `json:"hours"`
	Minutes int    `json:"minutes"`
}

func GetCPU() (CPUInfo, error) {
	percents, err := cpu.Percent(500*time.Millisecond, false)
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

func GetRAM() (RAMInfo, error) {
	v, err := mem.VirtualMemory()
	if err != nil {
		return RAMInfo{}, err
	}
	return RAMInfo{
		Total:       v.Total,
		Used:        v.Used,
		Free:        v.Free,
		UsedPercent: v.UsedPercent,
	}, nil
}

func GetDisks() ([]DiskInfo, error) {
	parts, err := disk.Partitions(false)
	if err != nil {
		return nil, err
	}
	var result []DiskInfo
	seen := map[string]bool{}
	for _, p := range parts {
		if seen[p.Device] {
			continue
		}
		seen[p.Device] = true
		usage, err := disk.Usage(p.Mountpoint)
		if err != nil {
			continue
		}
		result = append(result, DiskInfo{
			Path:        p.Mountpoint,
			Total:       usage.Total,
			Used:        usage.Used,
			Free:        usage.Free,
			UsedPercent: usage.UsedPercent,
		})
	}
	return result, nil
}

func GetNetwork() ([]NetworkInfo, error) {
	counters, err := psnet.IOCounters(true)
	if err != nil {
		return nil, err
	}
	var result []NetworkInfo
	for _, c := range counters {
		if c.Name == "lo" {
			continue
		}
		result = append(result, NetworkInfo{
			Interface: c.Name,
			BytesSent: c.BytesSent,
			BytesRecv: c.BytesRecv,
		})
	}
	return result, nil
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

func Ping(target string) PingResult {
	start := time.Now()
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	d := stdnet.Dialer{}
	conn, err := d.DialContext(ctx, "tcp", target+":80")
	if err != nil {
		conn2, err2 := d.DialContext(ctx, "tcp", target+":443")
		if err2 != nil {
			return PingResult{Host: target, Online: false}
		}
		conn2.Close()
	} else {
		conn.Close()
	}
	return PingResult{
		Host:    target,
		Latency: float64(time.Since(start).Milliseconds()),
		Online:  true,
	}
}
