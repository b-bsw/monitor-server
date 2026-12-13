package handlers

import (
	"github.com/gin-gonic/gin"
	"monitor-server/config"
	"monitor-server/middleware"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
)

func TestHealthSettings(t *testing.T) {
	t.Setenv("HEALTH_ALLOW_PRIVATE", "false")
	t.Setenv("JWT_SECRET", strings.Repeat("x", 32))
	token, err := middleware.GenerateToken()
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(t.TempDir(), "fleet.sqlite")
	seed := []config.HealthEndpoint{{Name: "Old", URL: "http://localhost/", Headers: map[string]string{"Authorization": "secret"}}}
	var store *healthStore
	var router *gin.Engine
	reopen := func() {
		h, err := openHistory(path)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { h.db.Close() })
		store, err = openHealthStore(h.db, seed)
		if err != nil {
			t.Fatal(err)
		}
		router = gin.New()
		store.register(router.Group("/api", middleware.Auth()))
	}
	reopen()
	call := func(method, suffix, body string, status int) string {
		req := httptest.NewRequest(method, "/api/health-endpoints"+suffix, strings.NewReader(body))
		if status != 401 {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)
		if w.Code != status || strings.Contains(w.Body.String(), "secret") {
			t.Fatalf("%s %s: %d %s", method, suffix, w.Code, w.Body)
		}
		return w.Body.String()
	}
	call("GET", "", "", 401)
	if !strings.Contains(call("GET", "", "", 200), `"has_headers":true`) {
		t.Fatal("missing headers flag")
	}
	call("PUT", "/1", `{"version":1,"name":"New","url":"https://example.org"}`, 400)
	call("PUT", "/1", `{"version":1,"name":"Old","url":"http://localhost/","enabled":false}`, 200)
	if len(store.active()) != 0 {
		t.Fatal("paused check still active")
	}
	call("DELETE", "/1", `{"version":1}`, 409)
	call("DELETE", "/1", `{"version":2}`, 200)
	store.db.Close()
	reopen()
	if len(store.current.Items) != 0 {
		t.Fatal("seed restored after delete")
	}
	call("POST", "", `{"version":3,"name":"New","url":"http://127.0.0.1"}`, 400)
	call("POST", "", `{"version":3,"name":"New","url":"https://example.org","method":"HEAD","headers":{"Authorization":"secret"}}`, 200)
	call("PUT", "/2", `{"version":4,"name":"Renamed","url":"https://example.org","method":"HEAD"}`, 200)
	store.db.Close()
	reopen()
	items := store.active()
	if len(items) != 1 || items[0].Name != "Renamed" || items[0].Method != "HEAD" || items[0].Headers["Authorization"] != "secret" || items[0].Trusted {
		t.Fatal("wrong settings after restart")
	}
	call("PUT", "/2", `{"version":5,"name":"New","url":"https://example.com","headers":{}}`, 200)
	if len(store.active()[0].Headers) != 0 {
		t.Fatal("headers not cleared")
	}
}
