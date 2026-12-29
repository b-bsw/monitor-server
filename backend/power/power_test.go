package power

import (
	"context"
	"database/sql"
	"errors"
	"io"
	"math"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	_ "modernc.org/sqlite"
	"monitor-server/middleware"
)

func meter(t *testing.T, path string) *service {
	t.Helper()
	db, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatal(err)
	}
	db.SetMaxOpenConns(1)
	t.Cleanup(func() { db.Close() })
	s, err := open(db)
	if err != nil {
		t.Fatal(err)
	}
	return s
}

type transport func(*http.Request) (*http.Response, error)

func (f transport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestPowerSettingsAndReadings(t *testing.T) {
	const origin = "https://meter.example.org:8081/tuya"
	path := filepath.Join(t.TempDir(), "test.sqlite")
	s := meter(t, path)
	gin.SetMode(gin.TestMode)
	router := gin.New()
	t.Setenv("JWT_SECRET", strings.Repeat("a", 32))
	token, err := middleware.GenerateToken()
	if err != nil {
		t.Fatal(err)
	}
	s.register(router.Group("/api", middleware.Auth()))
	status := 200
	payload := `{"plug":{"name":"Rack","key":"local-secret","ip":"10.0.0.2"}}`
	target := "/devices"
	s.tuya.http.Transport = transport(func(r *http.Request) (*http.Response, error) {
		if r.Method != "GET" || r.URL.String() != origin+target || r.Header.Get("Authorization") != "Bearer access-secret" {
			t.Fatal("incorrect upstream request")
		}
		return &http.Response{StatusCode: status, Body: io.NopCloser(strings.NewReader(payload))}, nil
	})
	call := func(method, route, body string, code int, contains string) {
		t.Helper()
		req := httptest.NewRequest(method, "/api/"+route, strings.NewReader(body))
		if code != 401 {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)
		got := w.Body.String()
		if w.Code != code || !strings.Contains(got, contains) || strings.Contains(got, "secret") || strings.Contains(got, "10.0.0.2") {
			t.Fatalf("unexpected response %d %s", w.Code, got)
		}
	}
	const settings = "settings/power"
	call("GET", settings, "", 401, "")
	call("GET", settings, "", 200, `"enabled":false`)
	call("GET", settings, "", 200, `"url":""`)
	call("POST", settings+"/devices", `{"version":0,"access_key":"access-secret"}`, 400, "URL")
	call("POST", settings+"/devices", `{"version":0,"access_key":"access-secret","settings":{"url":"`+origin+`/"}}`, 200, `[{"id":"plug","name":"Rack"}]`)
	const configBody = `"settings":{"url":"` + origin + `/","enabled":true,"device":"plug","node":"beszel.box","name":"Rack","divisor":10,"dps":19}`
	original := `{"version":0,"access_key":"access-secret",` + configBody + "}"
	call("PUT", settings, original, 200, `"has_key":true`)
	call("PUT", settings, original, 409, "changed")
	call("GET", settings, "", 200, `"version":1`)
	call("GET", settings, "", 200, `"url":"`+origin+`"`)
	call("GET", "power?node=local", "", 200, `"assigned":false`)
	call("GET", "power/history?node=local", "", 404, "")
	target = "/status/plug"
	payload = `{"dps":{"1":true,"19":89,"20":2259}}`
	saved := `{"version":1,` + configBody + "}"
	changed := strings.Replace(saved, origin, "https://another.example.org", 1)
	call("POST", settings+"/devices", changed, 400, "access key")
	call("POST", settings+"/test", changed, 400, "access key")
	call("PUT", settings, changed, 400, "access key")
	call("POST", settings+"/test", saved, 200, `"watts":8.9`)
	call("POST", settings+"/test", strings.Replace(saved, "19", "20", 1), 200, `"watts":225.9`)
	for _, payload = range []string{`{"Error":"access-secret"}`, `{"Err":904,"dps":{"19":8}}`, `{"dps":{"19":false}}`, `{"dps":{"19":null}}`, `{"dps":{}}`, `{"dps":{"19":-1}}`} {
		call("POST", settings+"/test", saved, 502, "error")
	}
	status = 401
	call("POST", settings+"/test", saved, 502, "access key")
	call("PUT", settings, saved, 200, `"version":2`)
	start := time.Now().Truncate(time.Minute).Add(-time.Minute)
	s.record(2, start, 3600, nil)
	s.record(2, start.Add(time.Second), 0, nil)
	s.record(2, time.Now(), 0, nil)
	call("GET", "power?node=beszel.box", "", 200, `"watts":0`)
	call("GET", "power/history?node=beszel.box", "", 200, `"watts":3600`)
	if err := s.db.Close(); err != nil {
		t.Fatal(err)
	}
	reopened := meter(t, path)
	if reopened.cfg.URL != origin || reopened.cfg.key != "access-secret" || reopened.version != 2 || len(reopened.samples) != 0 {
		t.Fatal("invalid restart state")
	}
	h, err := history(reopened.db, reopened.cfg, time.Now())
	if err != nil || len(h) == 0 {
		t.Fatal(err, h)
	}
	checkDisconnect(t, reopened, token)
}

func checkDisconnect(t *testing.T, s *service, token string) {
	router := gin.New()
	s.register(router.Group("/api", middleware.Auth()))
	req := httptest.NewRequest("DELETE", "/api/settings/power", strings.NewReader(`{"version":2}`))
	req.Header.Set("Authorization", "Bearer "+token)
	w := httptest.NewRecorder()
	router.ServeHTTP(w, req)
	s.record(2, time.Now(), 100, nil)
	var key string
	if err := s.db.QueryRow("SELECT access_key FROM power_settings").Scan(&key); err != nil {
		t.Fatal(err)
	}
	if w.Code != 200 || key != "" || s.cfg.URL != "" || s.cfg.Enabled || len(s.samples) > 0 {
		t.Fatal("disconnect failed")
	}
}

func TestBaseURL(t *testing.T) {
	t.Setenv("TUYA_ALLOW_PRIVATE", "false")
	for _, invalid := range []string{"", "example.org", "ftp://example.org", "http://", "https://a:b@example.org", "https://example.org:65536", "https://example.org?key=123", "https://example.org/#fragment", "http://localhost", "http://[::1]", "http://192.168.0.1"} {
		if _, err := baseURL(invalid); err == nil {
			t.Errorf("unexpected valid URL %q", invalid)
		}
	}
	t.Setenv("TUYA_ALLOW_PRIVATE", "true")
	if _, err := baseURL("http://169.254.169.254"); err == nil {
		t.Error("unexpected link-local address")
	}
	if result, err := baseURL(" http://192.168.1.5:8080/api/// "); err != nil || result != "http://192.168.1.5:8080/api" {
		t.Fatal(result, err)
	}
}

func TestLegacySettingsWaitForURL(t *testing.T) {
	path := filepath.Join(t.TempDir(), "legacy.sqlite")
	s := meter(t, path)
	if _, err := s.db.Exec(`INSERT INTO power_settings VALUES(1,7,'{"enabled":true,"device":"abc"}','old-key')`); err != nil {
		t.Fatal(err)
	}
	reopened := meter(t, path)
	if reopened.cfg.Enabled || reopened.cfg.URL != "" || reopened.cfg.Device != "abc" {
		t.Fatal("old settings must wait for explicit setup")
	}
}

func TestEnergyIntervals(t *testing.T) {
	s := meter(t, ":memory:")
	price := 4.5
	s.cfg = config{Enabled: true, Device: "plug", Node: "local", Rate: &price}
	midnight := time.Date(2026, 2, 1, 0, 0, 0, 0, bangkok)
	s.record(0, midnight.Add(-500*time.Millisecond), 3600, nil)
	s.record(0, midnight.Add(1500*time.Millisecond), 0, nil)
	before, err := totals(s.db, s.cfg, midnight.Add(-time.Millisecond))
	if err != nil || before.Month.KWh != 0.0005 || before.Today.Seconds != 0.5 {
		t.Fatal(before, err)
	}
	now := midnight.Add(2 * time.Second)
	current, err := totals(s.db, s.cfg, now)
	if err != nil || current.Month.KWh != 0.0015 || current.Today.Coverage != 75 || current.Month.Coverage != 75 || current.Cost == nil || math.Abs(*current.Cost-0.00675) > 1e-8 {
		t.Fatal(current, err)
	}
	if current.Projected == nil || math.Abs(*current.Projected-(.00675+.0045*(28*86400-2))) > 1e-6 {
		t.Fatal("incorrect projection")
	}
	s.record(0, now, 0, nil)
	s.record(0, now.Add(time.Second), 0, errors.New("offline"))
	s.record(0, now.Add(2*time.Second), 200, nil)
	s.record(0, now.Add(20*time.Second), 400, nil)
	s.cfg.Rate = nil
	after, err := totals(s.db, s.cfg, now.Add(20*time.Second))
	if err != nil || after.Month.Seconds != 2 || after.Month.KWh != 0.0015 || after.Cost != nil || after.Projected != nil {
		t.Fatal(after, err)
	}
	points, err := history(s.db, s.cfg, now.Add(20*time.Second))
	if err != nil || len(points) != 2 || points[0].Watts != 3600 || points[1].Watts != 2700 {
		t.Fatal(points, err)
	}
	other := s.cfg
	other.Device = "other"
	separate, _ := totals(s.db, other, now)
	if separate.Month.Seconds != 0 {
		t.Fatal("plug history mixed")
	}
}

func TestMinuteRetentionKeepsEnergyTotals(t *testing.T) {
	s := meter(t, ":memory:")
	s.cfg = config{Enabled: true, Device: "plug", Node: "local"}
	start := time.Date(2026, 2, 1, 12, 0, 0, 0, bangkok)
	for _, ts := range []time.Time{start, start.Add(25 * time.Hour)} {
		s.record(0, ts, 3600, nil)
		s.record(0, ts.Add(time.Second), 3600, nil)
	}
	var minutes int
	if err := s.db.QueryRow("SELECT count(*) FROM power_energy WHERE period='minute'").Scan(&minutes); err != nil || minutes != 1 {
		t.Fatal("expired minute retained", minutes, err)
	}
	usage, err := totals(s.db, s.cfg, start.Add(26*time.Hour))
	if err != nil || usage.Today.Seconds != 1 || usage.Month.Seconds != 2 || usage.Month.KWh != 0.002 {
		t.Fatal(usage, err)
	}
}

func TestPollWithoutDashboard(t *testing.T) {
	s := meter(t, ":memory:")
	s.cfg = config{URL: "https://meter.example.org", Enabled: true, Node: "local", Device: "plug", key: "sample", DPS: 19, Divisor: 10}
	s.tuya.http.Transport = transport(func(r *http.Request) (*http.Response, error) {
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(`{"dps":{"19":420}}`))}, nil
	})
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	done := make(chan struct{})
	go func() { defer close(done); s.poll(ctx) }()
	for {
		select {
		case <-done:
			t.Fatal("poller stopped before persisting samples")
		case <-time.After(50 * time.Millisecond):
			s.mu.RLock()
			ok := len(s.samples) >= 2
			s.mu.RUnlock()
			if ok {
				cancel()
				<-done
				points, err := history(s.db, s.cfg, time.Now())
				if err != nil || len(points) == 0 || math.Abs(points[0].Watts-42) > 1e-6 {
					t.Fatal(err, points)
				}
				return
			}
		}
	}
}
