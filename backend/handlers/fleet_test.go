package handlers

import (
	"monitor-server/beszel"
	"path/filepath"
	"testing"
	"time"
)

func TestFreshnessAndHistory(t *testing.T) {
	now := time.Now()
	zero := 0.
	r := beszel.System{ID: "abc", Name: "app-VM101", Status: "up", State: "partial", CPU: &zero, Sampled: now, Docker: beszel.Docker{State: "not_reported"}}
	s := beszel.Snapshot{TTL: 150, Systems: []beszel.System{r}}
	n := machines(s, now)[0]
	if n.ID != "beszel.abc" || n.Kind != "VM" || len(n.Values) != 1 || n.Docker.State != "not_reported" {
		t.Fatal(n)
	}
	if len(machines(s, now.Add(151*time.Second))[0].Values) != 0 {
		t.Fatal("expired")
	}
	h, e := openHistory(filepath.Join(t.TempDir(), "test.db"))
	if e != nil {
		t.Fatal(e)
	}
	defer h.db.Close()
	for range 2 {
		if e = h.sample(n); e != nil {
			t.Fatal(e)
		}
	}
	p, e := h.points(n.ID, 0)
	if e != nil || len(p) != 1 || p[0].Values["CPU"].N != 1 {
		t.Fatal(p, e)
	}
}
