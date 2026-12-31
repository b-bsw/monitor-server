package handlers

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"monitor-server/middleware"
	"monitor-server/notifications"
)

func TestSettingsSQLite(t *testing.T) {
	t.Setenv("JWT_SECRET", strings.Repeat("x", 32))
	token, err := middleware.GenerateToken()
	if err != nil {
		t.Fatal(err)
	}
	old := notificationStore
	defer func() { notificationStore = old }()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/alerts" || r.Header.Get("Authorization") != "Bearer example-secret" {
			t.Error("wrong notification destination or token")
		}
	}))
	defer server.Close()
	dir := t.TempDir()
	dbPath := filepath.Join(dir, "fleet.sqlite")
	legacy := filepath.Join(dir, "notifications.json")
	settings := notifications.Defaults()
	settings.BaseURL = server.URL
	settings.Subscribe = "alerts"
	settings.Token = "example-secret"
	settings.Enabled = true
	raw, _ := json.Marshal(settings)
	if err := os.WriteFile(legacy, raw, 0600); err != nil {
		t.Fatal(err)
	}
	var r *gin.Engine
	reopen := func() *history {
		h, err := openHistory(dbPath)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { h.db.Close() })
		r = gin.New()
		g := r.Group("/api", middleware.Auth())
		if err = initSettings(h.db, legacy, g); err != nil {
			t.Fatal(err)
		}
		g.GET("/notifications", GetNotifications)
		g.PUT("/notifications", SaveNotifications)
		g.POST("/notifications/test", TestNotification)
		return h
	}
	h := reopen()
	if info, e := os.Stat(dbPath); e != nil || info.Mode().Perm() != 0600 {
		t.Fatal("database permissions")
	}
	call := func(method, path, body string, status int, contains ...string) {
		t.Helper()
		req := httptest.NewRequest(method, "/api/"+path, strings.NewReader(body))
		if status != 401 {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		if w.Code != status || strings.Contains(w.Body.String(), "example-secret") {
			t.Fatalf("%s %s unexpected response (%d)", method, path, w.Code)
		}
		for _, v := range contains {
			if !strings.Contains(w.Body.String(), v) {
				t.Fatalf("%s missing %s in %s", path, v, w.Body.String())
			}
		}
	}
	const layout = "settings/dashboard/default"
	const node = layout + "?node=beszel.lab"
	const tv = "settings/tv"
	const prefs = "settings/preferences"
	const shared = `{"version":0,"settings":{"cards":[{"id":"cpu","span":4}]}}`
	for _, p := range []string{layout, tv, prefs} {
		call("GET", p, "", 401)
	}
	call("GET", "notifications", "", 200, `"has_token":true`, `"enabled":true`, `"version":1`)
	settings.CPU = 77
	settings.Token = ""
	update, _ := json.Marshal(struct {
		notifications.Settings
		Version int `json:"version"`
	}{settings, 1})
	call("PUT", "notifications", string(update), 200, `"version":2`)
	call("PUT", "notifications", string(update), 409)
	call("GET", tv, "", 200, `"interval_seconds":30`)
	call("PUT", tv, `{"version":0,"settings":{"interval_seconds":9}}`, 400)
	call("PUT", tv, `{"version":0,"settings":{"interval_seconds":60,"nodes":["beszel.home","beszel.lab"],"rotate":true}}`, 200)
	call("PUT", prefs, `{"version":0,"settings":{"expanded":["cpu"]}}`, 200)
	call("PUT", prefs, `{"version":1,"settings":{"token":"bad"}}`, 400)
	call("PUT", layout, shared, 200, `"version":1`)
	call("PUT", layout, shared, 409)
	if _, err := h.db.Exec("INSERT INTO dashboard_layouts(profile,node,version,settings) VALUES('default','',1,?)", `{"cards":[{"id":"disk","span":4}]}`); err != nil {
		t.Fatal(err)
	}
	call("GET", layout+"?node=local", "", 200, `"source":"builtin"`)
	call("PUT", layout+"?node=local", `{"version":0,"settings":{"cards":[{"id":"uptime","span":12}]}}`, 200, `"source":"node"`)
	call("GET", layout+"?node=local", "", 200, `"id":"uptime"`)
	call("GET", node, "", 200, `"source":"shared"`, `"version":0`, `"span":4`)
	call("PUT", node, `{"version":0,"settings":{"cards":[{"id":"disk","span":6}]}}`, 200, `"source":"node"`)
	call("GET", "settings/dashboard/tv", "", 200, `"source":"builtin"`)
	call("GET", "settings/dashboard/bad", "", 400)
	call("GET", layout+"?node=", "", 400)
	call("DELETE", node, "", 400)
	if err := h.db.Close(); err != nil {
		t.Fatal(err)
	}
	h = reopen()
	call("GET", "notifications", "", 200, `"cpu":77`, `"has_token":true`, `"version":2`)
	call("POST", "notifications/test", "", 200)
	call("GET", tv, "", 200, `"interval_seconds":60`)
	call("GET", prefs, "", 200, `"expanded":["cpu"]`)
	call("GET", node, "", 200, `"span":6`)
	call("DELETE", node, `{"version":1}`, 200, `"source":"shared"`, `"version":2`, `"span":4`)
	call("PUT", node, shared, 409)
	call("DELETE", layout, `{"version":1}`, 200, `"source":"builtin"`)
	if b, err := os.ReadFile(legacy); err != nil || !bytes.Equal(b, raw) {
		t.Fatal("legacy backup changed")
	}
	h.db.Close()
	settings.CPU = 45
	if notificationStore.Save(settings, nil, nil) != notifications.ErrPersist {
		t.Fatal("write after close succeeded")
	}
	if s, _ := notificationStore.Snapshot(); s.CPU != 77 {
		t.Fatal("failed save published")
	}
}

func TestSettingsRollback(t *testing.T) {
	dir := t.TempDir()
	h, err := openHistory(filepath.Join(dir, "fleet.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer h.db.Close()
	path := filepath.Join(dir, "notifications.json")
	if err = os.WriteFile(path, []byte("{"), 0600); err != nil {
		t.Fatal(err)
	}
	if initSettings(h.db, path, gin.New().Group("/api")) == nil {
		t.Fatal("accepted malformed legacy settings")
	}
	var n int
	err = h.db.QueryRow("SELECT count(*) FROM sqlite_master WHERE name IN ('notification_settings','dashboard_layouts','tv_settings','ui_preferences')").Scan(&n)
	if err != nil || n != 0 {
		t.Fatal("partial migration", n, err)
	}
}
