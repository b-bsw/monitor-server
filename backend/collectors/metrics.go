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

type PingMultiResult struct {
	Host        string    `json:"host"`
	Sent        int       `json:"sent"`
	Received    int       `json:"received"`
	LossPercent float64   `json:"loss_percent"`
	MinMs       float64   `json:"min_ms"`
	AvgMs       float64   `json:"avg_ms"`
	MaxMs       float64   `json:"max_ms"`
	LatenciesMs []float64 `json:"latencies_ms"`
}

func PingMulti(host string, count int) PingMultiResult {
	var latencies []float64
	totalTimeout := 10 * time.Second
	probeTimeout := 2 * time.Second

	ctx, cancel := context.WithTimeout(context.Background(), totalTimeout)
	defer cancel()

	for i := 0; i < count; i++ {
		if ctx.Err() != nil {
			break
		}
		start := time.Now()
		probeCtx, probeCancel := context.WithTimeout(ctx, probeTimeout)
		d := stdnet.Dialer{}
		conn, err := d.DialContext(probeCtx, "tcp", host+":80")
		if err != nil {
			conn2, err2 := d.DialContext(probeCtx, "tcp", host+":443")
			if err2 == nil {
				conn2.Close()
				ms := float64(time.Since(start).Microseconds()) / 1000.0
				latencies = append(latencies, ms)
			}
		} else {
			conn.Close()
			ms := float64(time.Since(start).Microseconds()) / 1000.0
			latencies = append(latencies, ms)
		}
		probeCancel()
	}

	sent := count
	received := len(latencies)
	lossPercent := 0.0
	if sent > 0 {
		lossPercent = float64(sent-received) / float64(sent) * 100.0
	}

	var minMs, avgMs, maxMs float64
	if received > 0 {
		minMs = latencies[0]
		maxMs = latencies[0]
		sum := 0.0
		for _, l := range latencies {
			sum += l
			if l < minMs {
				minMs = l
			}
			if l > maxMs {
				maxMs = l
			}
		}
		avgMs = sum / float64(received)
	}

	return PingMultiResult{
		Host:        host,
		Sent:        sent,
		Received:    received,
		LossPercent: lossPercent,
		MinMs:       minMs,
		AvgMs:       avgMs,
		MaxMs:       maxMs,
		LatenciesMs: latencies,
	}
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
