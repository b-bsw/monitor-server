package collectors

import (
	"context"
	"errors"
	"net"
	"net/http"
	"os"
	"strings"
	"sync"
	"syscall"
	"time"

	"monitor-server/config"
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
	private := os.Getenv("HEALTH_ALLOW_PRIVATE") == "true"
	host = strings.ToLower(strings.TrimSuffix(host, "."))
	if host == "localhost" || strings.HasSuffix(host, ".localhost") {
		return private
	}
	if strings.Contains(host, "%") {
		return false
	}
	ip := net.ParseIP(host)
	if ip == nil {
		return true
	}
	if ip.IsLoopback() {
		return private
	}
	if !ip.IsGlobalUnicast() {
		return false
	}
	if v := ip.To4(); v != nil && v[0] == 100 && v[1]&192 == 64 {
		return private
	}
	return private || !ip.IsPrivate()
}

// Check the actual address after DNS resolution, including on retries.
func checkAddress(_ context.Context, _, address string, _ syscall.RawConn) error {
	host, _, err := net.SplitHostPort(address)
	if err != nil || !HealthHostAllowed(host) {
		return errors.New("blocked health check address")
	}
	return nil
}

func CheckHealthEndpoints(endpoints []config.HealthEndpoint) []HealthResult {
	results := make([]HealthResult, len(endpoints))
	var wg sync.WaitGroup
	for i, ep := range endpoints {
		wg.Go(func() {
			dialer := &net.Dialer{}
			if !ep.Trusted {
				dialer.ControlContext = checkAddress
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
