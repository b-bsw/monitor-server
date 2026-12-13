package handlers

import (
	"encoding/json"
	"github.com/gin-gonic/gin"
	"monitor-server/collectors"
	"monitor-server/notifications"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
)

func TestNotificationAPIKeepsSecretsPrivate(t *testing.T) {
	old := notificationStore
	defer func() { notificationStore = old }()
	h, err := openHistory(filepath.Join(t.TempDir(), "fleet.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer h.db.Close()
	if err = initSettings(h.db, filepath.Join(t.TempDir(), "notifications.json"), gin.New().Group("/api")); err != nil {
		t.Fatal(err)
	}
	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.PUT("/", SaveNotifications)
	r.GET("/", GetNotifications)
	s := notifications.Defaults()
	s.Subscribe = "test"
	s.Token = "secret-token"
	body, _ := json.Marshal(s)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodPut, "/", strings.NewReader(string(body))))
	if w.Code != 200 || strings.Contains(w.Body.String(), "secret-token") {
		t.Fatalf("save response: %d %s", w.Code, w.Body.String())
	}
	w = httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/", nil))
	if strings.Contains(w.Body.String(), "secret-token") || !strings.Contains(w.Body.String(), `"has_token":true`) {
		t.Fatal("secret handling broken")
	}
}

func TestResourceObservationsIgnoreFailedMetricsAndCoverAllProcesses(t *testing.T) {
	s := notifications.Defaults()
	m := gin.H{"cpu": collectors.CPUInfo{UsagePercent: 99, Cores: 4}, "ram": collectors.RAMInfo{UsedPercent: 99}, "load": collectors.LoadAvgInfo{Load1: 8}, "errors": map[string]string{"ram": "failed"}, "alert_processes": []collectors.ProcessInfo{{PID: 900, CreatedAt: 123, Name: "worker", CPU: 200, CPUValid: true, MemPct: 40, MemValid: true}}}
	obs := resourceObservations(m, s)
	if len(obs) != 4 {
		t.Fatalf("observations: %+v", obs)
	}
	for _, o := range obs {
		if o.Key == "ram" {
			t.Fatal("failed RAM metric included")
		}
		if o.Key == "load" && o.Value != 200 {
			t.Fatal("load not normalized to cores")
		}
	}
}
