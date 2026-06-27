package collectors

import (
	"context"
	"net/http"
	"time"

	"monitor-server/config"
)

type HealthResult struct {
	Name       string `json:"name"`
	URL        string `json:"url"`
	StatusCode int    `json:"status_code"`
	Healthy    bool   `json:"healthy"`
	LatencyMs  int64  `json:"latency_ms"`
}

func CheckHealthEndpoints() []HealthResult {
	client := &http.Client{Timeout: 5 * time.Second}
	results := make([]HealthResult, 0, len(config.C.HealthEndpoints))

	for _, ep := range config.C.HealthEndpoints {
		result := checkOne(client, ep)
		results = append(results, result)
	}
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
		return HealthResult{Name: ep.Name, URL: ep.URL, Healthy: false}
	}
	for k, v := range ep.Headers {
		req.Header.Set(k, v)
	}

	start := time.Now()
	resp, err := client.Do(req)
	latency := time.Since(start).Milliseconds()
	if err != nil {
		return HealthResult{Name: ep.Name, URL: ep.URL, Healthy: false, LatencyMs: latency}
	}
	defer resp.Body.Close()

	return HealthResult{
		Name:       ep.Name,
		URL:        ep.URL,
		StatusCode: resp.StatusCode,
		Healthy:    resp.StatusCode >= 200 && resp.StatusCode < 400,
		LatencyMs:  latency,
	}
}
