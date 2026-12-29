package handlers

import (
	"encoding/json"
	"github.com/gin-gonic/gin"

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
