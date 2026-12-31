package beszel

import (
	"context"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"
)

type transport func(*http.Request) (*http.Response, error)

func (f transport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func TestClient(t *testing.T) {
	cfg := config{URL: "https://example.org", Token: "secret"}
	other := config{URL: "https://new.example.org"}
	if other.validate(cfg) == nil {
		t.Fatal("reused token across origins")
	}
	for _, url := range []string{"https://127.0.0.1", "https://localhost", "http://example.org", "https://example.org?key=1"} {
		c := config{URL: url, Token: "secret"}
		if c.validate(cfg) == nil {
			t.Fatal(url)
		}
	}
	c := newClient()
	c.http.Transport = transport(func(r *http.Request) (*http.Response, error) {
		if r.URL.String() != cfg.URL+"/v1/snapshot" || r.Header.Get("Authorization") != "Bearer secret" {
			t.Fatal("bad request")
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(`{"generated_at":"2026-12-29T16:47:08Z","stale_after_seconds":150,"systems":[]}`))}, nil
	})
	if _, e := c.fetch(context.Background(), cfg, true); e != nil {
		t.Fatal(e)
	}
	now := time.Now()
	if !c.reserve(now, snapshotPath, true) || c.reserve(now, snapshotPath, true) {
		t.Fatal("test quota")
	}
	for range 10 {
		if !c.reserve(now, snapshotPath, false) {
			t.Fatal("poll quota")
		}
	}
	if c.reserve(now, snapshotPath, false) || !c.reserve(now.Add(time.Minute), snapshotPath, false) {
		t.Fatal("rolling quota")
	}
}

func TestFetchTimeout(t *testing.T) {
	c := newClient()
	c.http.Timeout = 20 * time.Millisecond
	c.http.Transport = transport(func(r *http.Request) (*http.Response, error) {
		<-r.Context().Done()
		return nil, r.Context().Err()
	})
	if _, err := c.fetch(context.Background(), config{URL: "https://example.org"}, false); err == nil {
		t.Fatal("timeout reported success")
	}
}

func TestOptionalUptimeSeconds(t *testing.T) {
	for _, field := range []string{"", `,"uptime_seconds":null`, `,"uptime_seconds":0`, `,"uptime_seconds":55`} {
		data := `{"generated_at":"2026-12-29T16:47:08Z","stale_after_seconds":3,"systems":[{"id":"a","name":"one"` + field + `}]}`
		snap, err := decodeSnapshot([]byte(data), true)
		if err != nil {
			t.Fatal(err)
		}
		got := snap.Systems[0].UptimeSeconds
		if field == "" || strings.HasSuffix(field, "null") {
			if got != nil {
				t.Fatal("missing uptime treated as measured")
			}
		} else if got == nil || strings.HasSuffix(field, "55") && *got != 55 || strings.HasSuffix(field, "0") && *got != 0 {
			t.Fatal("bad uptime", got)
		}
	}
}
