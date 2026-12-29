package beszel

import (
	"context"
	"database/sql"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	_ "modernc.org/sqlite"
)

func TestSettingsAndSharedPoll(t *testing.T) {
	gin.SetMode(gin.TestMode)
	db, err := sql.Open("sqlite", filepath.Join(t.TempDir(), "fleet.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	r := gin.New()
	service, err := Open(db, r.Group("/api"))
	if err != nil {
		t.Fatal(err)
	}
	var requests atomic.Int32
	service.client.http.Transport = transport(func(r *http.Request) (*http.Response, error) {
		requests.Add(1)
		if r.Header.Get("Authorization") != "Bearer fake-token" {
			t.Error("missing auth")
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(`{"generated_at":"2026-12-29T16:47:08.252Z","stale_after_seconds":150,"systems":[{"id":"abc","name":"web-VM101","status":"up","sampled_at":"2026-12-29T16:46:58.341Z","sample_state":"fresh","cpu_percent":2.21,"disk":{"total_gib":93.06,"used_gib":10.1,"used_percent":11.45},"docker":{"state":"fresh","sampled_at":"2026-12-29T16:46:58.341Z","containers":[{"name":"test","network":{"tx_bytes_per_second":null,"rx_bytes_per_second":0}}]}}]}`))}, nil
	})
	call := func(method, suffix, body string, code int) string {
		req := httptest.NewRequest(method, "/api/settings/beszel"+suffix, strings.NewReader(body))
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		if w.Code != code || strings.Contains(w.Body.String(), "fake-token") {
			t.Fatalf("invalid response for %s (%d)", method, w.Code)
		}
		return w.Body.String()
	}
	body := `{"url":"https://example.com","token":"fake-token","primary":"abc"}`
	if !strings.Contains(call("POST", "/test", body, 200), "web-VM101") || service.Read().URL != "" {
		t.Fatal("non-persistent test failed")
	}
	call("PUT", "", body, 200)
	call("PUT", "", `{"url":"https://other.example.com"}`, 400)
	call("PUT", "", `{"url":"https://example.com","primary":"abc"}`, 200)
	again, e := Open(db, gin.New().Group("/api"))
	if e != nil || again.cfg.Token != "fake-token" || again.Read().Primary != "abc" {
		t.Fatal("settings not persisted")
	}
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	service.Run(ctx, func(v View) {
		defer cancel()
		c := v.Snapshot.Systems[0].Docker.Containers[0]
		if c.Network.TX != nil || c.Network.RX == nil || *c.Network.RX != 0 {
			t.Error("null confused with zero")
		}
		for range 20 {
			call("GET", "", "", 200)
			service.Read()
		}
	})
	if requests.Load() != 2 || service.Read().Last == 0 || Interval != 6*time.Second {
		t.Fatal("unexpected poll count or interval")
	}
}

func TestUpstreamFailures(t *testing.T) {
	for _, code := range []int{401, 403, 404, 429, 503} {
		t.Run(fmt.Sprint(code), func(t *testing.T) {
			c := newClient()
			c.http.Transport = transport(func(*http.Request) (*http.Response, error) {
				return &http.Response{StatusCode: code, Header: http.Header{"Retry-After": []string{"30"}}, Body: io.NopCloser(strings.NewReader("sensitive body"))}, nil
			})
			_, err := c.fetch(context.Background(), config{URL: "https://example.com"}, false)
			if err == nil || !strings.Contains(err.Error(), fmt.Sprint(code)) || strings.Contains(err.Error(), "sensitive") {
				t.Fatal(err)
			}
			if code == 429 && c.reserve(time.Now().Add(time.Second*20), false) {
				t.Fatal("ignored Retry-After")
			}
		})
	}
}
