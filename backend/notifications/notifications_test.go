package notifications

import (
	"context"
	"database/sql"
	"io"
	_ "modernc.org/sqlite"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestSettingsPersistenceAndTokenSemantics(t *testing.T) {
	dir := t.TempDir()
	db, err := sql.Open("sqlite", filepath.Join(dir, "fleet.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	tx, err := db.Begin()
	if err != nil {
		t.Fatal(err)
	}
	if err = Migrate(tx, filepath.Join(dir, "notifications.json")); err != nil {
		t.Fatal(err)
	}
	if err = tx.Commit(); err != nil {
		t.Fatal(err)
	}
	store, err := Open(db)
	if err != nil {
		t.Fatal(err)
	}
	s, _ := store.Snapshot()
	if s.CPUTemperature != 0 {
		t.Fatal("temperature alert should be opt-in")
	}
	s.Subscribe = "test-topic"
	s.CPUTemperature = 85.5
	token := "secret"
	if err = store.Save(s, &token, nil); err != nil {
		t.Fatal(err)
	}
	s.Token = ""
	s.CPU = 80
	if err = store.Save(s, nil, nil); err != nil {
		t.Fatal(err)
	}
	reopened, err := Open(db)
	if err != nil {
		t.Fatal(err)
	}
	saved, _ := reopened.Snapshot()
	if saved.Token != token || saved.CPU != 80 || saved.CPUTemperature != 85.5 {
		t.Fatal("settings or token lost")
	}
	s.BaseURL = "https://other.example"
	if store.Save(s, nil, nil) == nil {
		t.Fatal("must not forward existing token to changed server")
	}
	empty := ""
	if err = store.Save(s, &empty, nil); err != nil {
		t.Fatal(err)
	}
	saved, _ = store.Snapshot()
	if saved.Token != "" {
		t.Fatal("token not cleared")
	}
	s.RAM = 101
	if store.Save(s, nil, nil) == nil {
		t.Fatal("accepted invalid threshold")
	}
	saved, _ = store.Snapshot()
	if saved.RAM == 101 {
		t.Fatal("failed write changed state")
	}
	saved.CPUTemperature = -1
	if store.Save(saved, nil, nil) == nil {
		t.Fatal("accepted a negative CPU temperature limit")
	}
}

func TestDestinationValidation(t *testing.T) {
	for _, url := range []string{"file:///etc/passwd", "https://user:pass@example.com", "https://example.com?token=secret", "https://example.com/#fragment"} {
		s := Defaults()
		s.Subscribe = "test"
		s.BaseURL = url
		if s.Validate() == nil {
			t.Fatalf("accepted %s", url)
		}
	}
	for _, topic := range []string{"", "../admin", "test/topic", "test?x=1", "test\r\n"} {
		s := Defaults()
		s.Subscribe = topic
		if s.Validate() == nil {
			t.Fatalf("accepted topic %q", topic)
		}
	}
}

func TestSustainedCooldownRecoveryAndFailedDelivery(t *testing.T) {
	e := Engine{}
	s := Defaults()
	s.SustainedSeconds = 10
	s.CooldownMinutes = 1
	start := time.Now()
	obs := []Observation{{Key: "cpu", Label: "CPU", Value: 95, Threshold: 90}}
	if n := e.Evaluate(start, s, obs); len(n) != 0 {
		t.Fatal("alerted on spike")
	}
	n := e.Evaluate(start.Add(10*time.Second), s, obs)
	if len(n) != 1 {
		t.Fatal("sustained alert missing")
	}
	// Without Delivered, a failed attempt remains pending.
	if len(e.Evaluate(start.Add(11*time.Second), s, obs)) != 1 {
		t.Fatal("failed delivery suppressed")
	}
	e.Delivered(n[0], start.Add(11*time.Second))
	if len(e.Evaluate(start.Add(20*time.Second), s, obs)) != 0 {
		t.Fatal("cooldown ignored")
	}
	for i := 30; i <= 80; i += 10 {
		n = e.Evaluate(start.Add(time.Duration(i)*time.Second), s, obs)
	}
	if len(n) != 1 {
		t.Fatal("repeat missing after cooldown")
	}
	obs[0].Value = 89
	if len(e.Evaluate(start.Add(81*time.Second), s, obs)) != 0 {
		t.Fatal("hysteresis ignored")
	}
	if len(e.Evaluate(start.Add(82*time.Second), s, nil)) != 0 {
		t.Fatal("missing metric caused recovery")
	}
	obs[0].Value = 80
	n = e.Evaluate(start.Add(83*time.Second), s, obs)
	if len(n) != 1 || !n[0].Recovery {
		t.Fatal("recovery missing")
	}
	e.Delivered(n[0], start.Add(83*time.Second))
	if len(e.Evaluate(start.Add(84*time.Second), s, obs)) != 0 {
		t.Fatal("duplicate recovery")
	}
}

func TestInterruptedSamplesAndDisabledRules(t *testing.T) {
	s := Defaults()
	s.SustainedSeconds = 10
	e := Engine{}
	now := time.Now()
	obs := []Observation{{Key: "disk:/", Label: "Disk", Value: 95, Threshold: 90}}
	e.Evaluate(now, s, obs)
	if len(e.Evaluate(now.Add(time.Minute), s, obs)) != 0 {
		t.Fatal("stale sample gap counted as sustained")
	}
	obs[0].Threshold = 0
	if len(e.Evaluate(now.Add(2*time.Minute), s, obs)) != 0 {
		t.Fatal("disabled rule alerted")
	}
}

func TestPublishAuthAndNoRedirectLeak(t *testing.T) {
	var reached bool
	destination := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { reached = true; w.WriteHeader(200) }))
	defer destination.Close()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer secret" || r.URL.Path != "/prefix/topic" {
			t.Error("invalid auth or path")
		}
		body, _ := io.ReadAll(r.Body)
		if string(body) != "message" {
			t.Error("wrong body")
		}
		http.Redirect(w, r, destination.URL, 302)
	}))
	defer server.Close()
	s := Defaults()
	s.BaseURL = server.URL + "/prefix"
	s.Subscribe = "topic"
	s.Token = "secret"
	err := Publish(context.Background(), s, "Test", "message", false)
	if err == nil || reached || strings.Contains(err.Error(), "secret") {
		t.Fatalf("redirect handling failed: %v", err)
	}
}

func TestPublishSuccessAndRemoteError(t *testing.T) {
	code := 200
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(code)
		_, _ = w.Write([]byte("private remote detail"))
	}))
	defer server.Close()
	s := Defaults()
	s.BaseURL = server.URL
	s.Subscribe = "topic"
	if err := Publish(context.Background(), s, "Test", "message", true); err != nil {
		t.Fatal(err)
	}
	code = 429
	if err := Publish(context.Background(), s, "Test", "message", false); err == nil || err.Error() != "ntfy returned HTTP 429" {
		t.Fatalf("unexpected error: %v", err)
	}
}
