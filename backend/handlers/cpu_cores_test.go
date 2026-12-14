package handlers

import (
	"encoding/json"
	"reflect"
	"testing"

	"github.com/gin-gonic/gin"
	"monitor-server/collectors"
)

func TestLocalCoreSamples(t *testing.T) {
	cache.mu.Lock()
	previous := cache.metrics
	cache.mu.Unlock()
	t.Cleanup(func() { cache.mu.Lock(); cache.metrics = previous; cache.mu.Unlock() })
	f := fleet{nodes: map[string]machine{}}
	for _, values := range [][]float64{{0, 75, 90, 100}, nil} {
		metrics := gin.H{"cpu": collectors.CPUInfo{UsagePercent: 42, Cores: 4, PerCore: values}, "errors": map[string]string{}}
		if values == nil {
			metrics["errors"] = map[string]string{"cores": "sample failed"}
		}
		cache.mu.Lock()
		cache.metrics = metrics
		cache.mu.Unlock()
		f.local()
		r := f.nodes["local"].Report
		if r.CPU.UsagePercent != 42 || r.CPU.PerCore != nil || r.Errors["cpu"] != "" {
			t.Fatal("unexpected aggregate", r.CPU)
		}
		if values == nil {
			if r.Extra["cores"] != nil || r.Errors["cores"] == "" {
				t.Fatal("stale or missing error")
			}
		} else if !reflect.DeepEqual(r.Extra["cores"], values) {
			t.Fatal("missing agent-compatible cores")
		}
		raw, err := json.Marshal(GetCachedMetrics())
		if err != nil {
			t.Fatal(err)
		}
		var result struct {
			CPU map[string]any `json:"cpu"`
		}
		if err := json.Unmarshal(raw, &result); err != nil {
			t.Fatal(err)
		}
		got, present := result.CPU["per_core"]
		if present != (values != nil) || present && !reflect.DeepEqual(got, []any{0., 75., 90., 100.}) {
			t.Fatalf("bad metrics: %s", raw)
		}
	}
}
