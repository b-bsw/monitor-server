package collectors

import (
	"context"
	"net"
	"net/http"
	"os"
	"sync"
	"time"

	"monitor-server/config"
	"monitor-server/internal/outbound"
)

type HealthResult struct {
	ID         int64  `json:"id"`
	Name       string `json:"name"`
	URL        string `json:"url"`
	StatusCode int    `json:"status_code"`
	Healthy    bool   `json:"healthy"`
	LatencyMs  int64  `json:"latency_ms"`
}

func HealthHostAllowed(host string) bool {
	return outbound.HostAllowed(host, os.Getenv("HEALTH_ALLOW_PRIVATE") == "true")
}

func CheckHealthEndpoints(endpoints []config.HealthEndpoint) []HealthResult {
	results := make([]HealthResult, len(endpoints))
	var wg sync.WaitGroup
	for i, ep := range endpoints {
		wg.Go(func() {
			dialer := &net.Dialer{}
			if !ep.Trusted {
				dialer = outbound.Dialer(os.Getenv("HEALTH_ALLOW_PRIVATE") == "true")
			}
			client := &http.Client{
				Transport:     &http.Transport{DialContext: dialer.DialContext, DisableKeepAlives: true, MaxResponseHeaderBytes: 64 << 10},
				CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
			}
			results[i] = checkOne(client, ep)
		})
	}
	wg.Wait()
	return results
}

func checkOne(client *http.Client, ep config.HealthEndpoint) HealthResult {
	method := ep.Method
	if method == "" {
		method = http.MethodGet
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	req, err := http.NewRequestWithContext(ctx, method, ep.URL, nil)
	if err != nil {
		return HealthResult{ID: ep.ID, Name: ep.Name, URL: ep.URL, Healthy: false}
	}
	for k, v := range ep.Headers {
		req.Header.Set(k, v)
	}

	start := time.Now()
	resp, err := client.Do(req)
	latency := time.Since(start).Milliseconds()
	if err != nil {
		return HealthResult{ID: ep.ID, Name: ep.Name, URL: ep.URL, Healthy: false, LatencyMs: latency}
	}
	defer resp.Body.Close()

	return HealthResult{
		ID: ep.ID, Name: ep.Name,
		URL:        ep.URL,
		StatusCode: resp.StatusCode,
		Healthy:    resp.StatusCode >= 200 && resp.StatusCode < 400,
		LatencyMs:  latency,
	}
}
