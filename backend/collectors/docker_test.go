package collectors

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestDockerCollectorRefreshAndTimeout(t *testing.T) {
	var mu sync.Mutex
	list := []map[string]any{{"Id": strings.Repeat("a", 64), "Names": []string{"/first"}, "Image": "test", "State": "running", "Status": "Up"}}
	slow := false
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/_ping" {
			w.Header().Set("API-Version", "1.47")
			return
		}
		mu.Lock()
		snapshot, delayed := list, slow
		mu.Unlock()
		if delayed {
			<-r.Context().Done()
			return
		}
		w.Header().Set("Content-Type", "application/json")
		if err := json.NewEncoder(w).Encode(snapshot); err != nil {
			t.Error(err)
		}
	}))
	defer server.Close()
	t.Setenv("DOCKER_HOST", "tcp://"+strings.TrimPrefix(server.URL, "http://"))
	t.Setenv("DOCKER_API_VERSION", "1.47")
	t.Setenv("DOCKER_TLS_VERIFY", "")
	t.Setenv("DOCKER_CERT_PATH", "")
	containers, err := GetDockerContainers()
	if err != nil || len(containers) != 1 || containers[0].Name != "first" {
		t.Fatalf("first collection: %+v, %v", containers, err)
	}
	mu.Lock()
	list = append(list, map[string]any{"Id": strings.Repeat("b", 64), "Names": []string{"/second"}, "State": "exited", "Status": "Exited (1)"})
	mu.Unlock()
	containers, err = GetDockerContainers()
	if err != nil || len(containers) != 2 || containers[1].Running {
		t.Fatalf("added container: %+v, %v", containers, err)
	}
	mu.Lock()
	list = []map[string]any{}
	mu.Unlock()
	containers, err = GetDockerContainers()
	if err != nil || containers == nil || len(containers) != 0 {
		t.Fatalf("removed containers: %+v, %v", containers, err)
	}
	mu.Lock()
	slow = true
	mu.Unlock()
	start := time.Now()
	_, err = GetDockerContainers()
	if err == nil || time.Since(start) > 7*time.Second {
		t.Fatalf("collector did not enforce timeout: %v (%s)", err, time.Since(start))
	}
	server.Close()
	if _, err := GetDockerContainers(); err == nil {
		t.Fatal("unreachable Docker succeeded")
	}
}
