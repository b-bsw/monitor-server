package handlers

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"reflect"
	"sync"
	"testing"
	"time"

	"monitor-server/collectors"
	"monitor-server/middleware"

	"github.com/gin-gonic/gin"
)

func setupDockerTest(t *testing.T, collect func() ([]collectors.ContainerInfo, error)) *gin.Engine {
	t.Helper()
	previousCollector := collectDocker
	previousCache := GetCachedServices()
	collectDocker = collect
	cache.mu.Lock()
	cache.services = gin.H{
		"containers": []collectors.ContainerInfo{{ID: "old", Name: "old"}},
		"health":     []collectors.HealthResult{{Name: "web", Healthy: true}},
		"systemd":    []collectors.SystemdUnit{{Name: "ssh"}},
		"errors":     map[string]string{"docker": "old failure", "systemd": "unavailable"},
	}
	cache.mu.Unlock()
	t.Cleanup(func() {
		collectDocker = previousCollector
		cache.mu.Lock()
		cache.services = previousCache
		cache.mu.Unlock()
	})
	t.Setenv("JWT_SECRET", "docker-test-secret-at-least-32-characters")
	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.POST("/api/docker/refresh", middleware.Auth(), RefreshDocker)
	return r
}

func dockerRequest(t *testing.T, r *gin.Engine, token string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(http.MethodPost, "/api/docker/refresh", nil)
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	return w
}

func dockerToken(t *testing.T) string {
	t.Helper()
	token, err := middleware.GenerateToken()
	if err != nil {
		t.Fatal(err)
	}
	return token
}

func TestRefreshDockerUpdatesOnlyDockerAndKeepsSnapshotImmutable(t *testing.T) {
	containers := []collectors.ContainerInfo{{ID: "new", Name: "new", Running: true}}
	r := setupDockerTest(t, func() ([]collectors.ContainerInfo, error) { return containers, nil })
	before := GetCachedServices()
	w := dockerRequest(t, r, dockerToken(t))
	if w.Code != http.StatusOK {
		t.Fatalf("%d: %s", w.Code, w.Body)
	}
	var response struct {
		Containers []collectors.ContainerInfo `json:"containers"`
		Revision   uint64                     `json:"docker_revision"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &response); err != nil {
		t.Fatal(err)
	}
	after := GetCachedServices()
	if !reflect.DeepEqual(response.Containers, containers) || response.Revision != dockerRevision(after) || response.Revision == 0 {
		t.Fatalf("unexpected response: %+v", response)
	}
	for _, key := range []string{"systemd", "health"} {
		if !reflect.DeepEqual(before[key], after[key]) {
			t.Errorf("%s changed", key)
		}
	}
	if before["containers"].([]collectors.ContainerInfo)[0].ID != "old" || before["errors"].(map[string]string)["docker"] != "old failure" {
		t.Fatal("published snapshot was mutated")
	}
	if after["errors"].(map[string]string)["docker"] != "" || after["errors"].(map[string]string)["systemd"] != "unavailable" {
		t.Fatal("incorrect error update")
	}
}

func TestRefreshDockerEmptyAndFailure(t *testing.T) {
	fail := false
	r := setupDockerTest(t, func() ([]collectors.ContainerInfo, error) {
		if fail {
			return nil, errors.New("Docker unavailable")
		}
		return nil, nil
	})
	token := dockerToken(t)
	w := dockerRequest(t, r, token)
	if w.Code != http.StatusOK {
		t.Fatal(w.Body.String())
	}
	var response map[string]json.RawMessage
	if err := json.Unmarshal(w.Body.Bytes(), &response); err != nil {
		t.Fatal(err)
	}
	if string(response["containers"]) != "[]" {
		t.Fatalf("empty containers: %s", response["containers"])
	}
	before := GetCachedServices()
	fail = true
	w = dockerRequest(t, r, token)
	if w.Code != http.StatusBadGateway {
		t.Fatalf("expected 502, got %d", w.Code)
	}
	if !reflect.DeepEqual(before, GetCachedServices()) {
		t.Fatal("failed refresh changed cache")
	}
}

func TestRefreshDockerRequiresJWT(t *testing.T) {
	calls := 0
	r := setupDockerTest(t, func() ([]collectors.ContainerInfo, error) { calls++; return nil, nil })
	for _, token := range []string{"", "invalid"} {
		if w := dockerRequest(t, r, token); w.Code != http.StatusUnauthorized {
			t.Fatalf("expected 401, got %d", w.Code)
		}
	}
	if calls != 0 {
		t.Fatal("unauthorized request collected Docker")
	}
}

func TestRefreshDockerSerializesWithAutomaticCollection(t *testing.T) {
	started, release := make(chan struct{}), make(chan struct{})
	calls := 0
	setupDockerTest(t, func() ([]collectors.ContainerInfo, error) {
		calls++
		if calls == 1 {
			close(started)
			<-release
			return []collectors.ContainerInfo{{ID: "automatic-old"}}, nil
		}
		return []collectors.ContainerInfo{{ID: "manual-new"}}, nil
	})
	var wg sync.WaitGroup
	wg.Add(2)
	go func() { defer wg.Done(); refreshServices() }()
	<-started
	manualDone := make(chan struct{})
	go func() {
		defer wg.Done()
		defer close(manualDone)
		_, _, err := refreshDockerCache()
		if err != nil {
			t.Error(err)
		}
	}()
	// Readers can continue while the collector is slow.
	before := GetCachedServices()
	if before["containers"].([]collectors.ContainerInfo)[0].ID != "old" {
		t.Fatal("early publication")
	}
	select {
	case <-manualDone:
		t.Error("manual collection bypassed automatic collection")
	case <-time.After(25 * time.Millisecond):
	}
	close(release)
	// Serialize snapshots concurrently with publication to exercise the race detector.
	readerDone := make(chan struct{})
	go func() {
		defer close(readerDone)
		for i := 0; i < 100; i++ {
			if _, err := json.Marshal(GetCachedServices()); err != nil {
				t.Error(err)
			}
		}
	}()
	wg.Wait()
	<-readerDone
	if got := GetCachedServices()["containers"].([]collectors.ContainerInfo)[0].ID; got != "manual-new" {
		t.Fatalf("cache rolled back: %s", got)
	}
}
