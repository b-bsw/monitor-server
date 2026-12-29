package collectors

import (
	"context"
	"monitor-server/internal/outbound"
	stdnet "net"
	"os"
	"time"
)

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
	sent := 0
	totalTimeout := 10 * time.Second
	probeTimeout := 2 * time.Second

	ctx, cancel := context.WithTimeout(context.Background(), totalTimeout)
	defer cancel()

	for i := 0; i < count; i++ {
		if ctx.Err() != nil {
			break
		}
		sent++
		start := time.Now()
		probeCtx, probeCancel := context.WithTimeout(ctx, probeTimeout)
		d := outbound.Dialer(os.Getenv("PING_ALLOW_PRIVATE") == "true")
		conn, err := d.DialContext(probeCtx, "tcp", stdnet.JoinHostPort(host, "80"))
		if err != nil {
			conn2, err2 := d.DialContext(probeCtx, "tcp", stdnet.JoinHostPort(host, "443"))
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
