package handlers

import (
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"monitor-server/beszel"
	"monitor-server/collectors"
)

func TestLocalOverviewAndModeSwitch(t *testing.T) {
	dir := t.TempDir()
	h, err := openHistory(filepath.Join(dir, "fleet.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer h.db.Close()
	old := notificationStore
	defer func() { notificationStore = old }()
	r := gin.New()
	api := r.Group("/api")
	if err = initSettings(h.db, filepath.Join(dir, "old.json"), api); err != nil {
		t.Fatal(err)
	}
	source, err := beszel.Open(h.db, api)
	if err != nil {
		t.Fatal(err)
	}
	m := &localMetrics{
		Errors:  map[string]string{"ram": "unavailable"},
		Disks:   []collectors.DiskInfo{{Path: "/", UsedPercent: 5}, {Path: "/data", UsedPercent: 83}},
		Network: []collectors.NetworkInfo{{RecvRate: 200, RateValid: true, Summary: true}, {Kind: "Loopback", RateValid: true, RecvRate: 1000}},
	}
	n := localMachine(m, time.Now())
	f := fleet{source: source, local: &n}
	v := f.snapshot()
	if v.Configured || v.Primary != "local" || len(v.Nodes) != 1 || v.Nodes[0].Local != m || v.Nodes[0].State != "partial" {
		t.Fatal(v)
	}
	if _, found := n.Values["RAM"]; found {
		t.Fatal("missing RAM recorded as zero")
	}
	if cpu, found := n.Values["CPU"]; !found || cpu != 0 || n.Values["Disk"] != 83 || n.Values["RX B/s"] != 200 {
		t.Fatal(n.Values)
	}
	if err = h.sample(n); err != nil {
		t.Fatal(err)
	}
	if p, err := h.points("local", 0); err != nil || len(p) != 1 {
		t.Fatal("local history unavailable")
	}
	change := func(body string) {
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest("PUT", "/api/settings/beszel", strings.NewReader(body)))
		if w.Code != 200 {
			t.Fatal(w.Code)
		}
	}
	change(`{"enabled":true,"url":"https://example.com","token":"fake-token"}`)
	if v = f.snapshot(); !v.Configured || v.Primary != "" || len(v.Nodes) != 0 {
		t.Fatal("local readings leaked into Beszel before first snapshot")
	}
	change(`{"enabled":false}`)
	n.Updated -= localTTL + 1
	if v = f.snapshot(); v.Configured || len(v.Nodes) != 0 || v.Error == "" {
		t.Fatal("expired local readings exposed")
	}
}
