package handlers

import (
	"monitor-server/beszel"
	"monitor-server/notifications"
	"path/filepath"
	"strings"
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

func TestBeszelAlerts(t *testing.T) {
	now := time.Now()
	var engine notifications.Engine
	cfg := notifications.Defaults()
	snap := beszel.Snapshot{Generated: now, TTL: 150}
	node := machine{ID: "beszel.abc", Status: "down", State: "missing"}
	docker := machine{ID: "beszel.xyz", Status: "up", Updated: now.Unix(), Values: map[string]float64{"RAM": 95}, Docker: beszel.Docker{Sampled: now, Containers: []beszel.Container{{Name: "web", Health: "unhealthy"}, {Name: "other", Health: "none"}}}}
	evaluate := func(at time.Time, nodes ...machine) []notifications.Notice {
		return engine.Evaluate(at, cfg, observations(nodes, snap, cfg))
	}
	if len(evaluate(now, node, docker)) != 0 {
		t.Fatal("spike")
	}
	later := now.Add(time.Minute)
	if len(evaluate(later, node, docker)) != 0 {
		t.Fatal("duplicate sample counted")
	}
	snap.Generated = later
	docker.Updated = later.Unix()
	docker.Docker.Sampled = later
	alerts := evaluate(later, node, docker)
	if len(alerts) != 1 || !strings.Contains(alerts[0].Message, "web unhealthy") || !strings.Contains(alerts[0].Message, "Machine down") || !strings.Contains(alerts[0].Message, "RAM") {
		t.Fatal(alerts)
	}
	engine.Delivered(alerts[0], later)
	if len(evaluate(later)) != 0 {
		t.Fatal("missing recovered")
	}
	snap.Generated = later.Add(time.Minute)
	node.Status = "up"
	docker.Docker.Sampled = snap.Generated
	docker.Docker.Containers[0].Health = "healthy"
	recovered := evaluate(snap.Generated, node, docker)
	if len(recovered) != 1 || !recovered[0].Recovery || strings.Contains(recovered[0].Message, "RAM") {
		t.Fatal(recovered)
	}
}

func TestIndependentDockerExpiry(t *testing.T) {
	now := time.Now()
	s := beszel.Snapshot{TTL: 150, Systems: []beszel.System{{ID: "demo", Name: "demo-CT104", Status: "up", State: "fresh", Sampled: now, Docker: beszel.Docker{State: "fresh", Sampled: now.Add(-140 * time.Second), Containers: []beszel.Container{{Name: "web"}}}}}}
	first := machines(s, now)[0]
	expired := machines(s, now.Add(11*time.Second))[0]
	if first.Kind != "LXC" || len(first.Docker.Containers) != 1 || expired.State != "fresh" || expired.Docker.Containers != nil || expired.Docker.State != "stale" {
		t.Fatal(first, expired)
	}
	if kind("lab-Host") != "Host" || kind("app") != "Linux" {
		t.Fatal("wrong type")
	}
}

func TestHistoryNamespaceRetention(t *testing.T) {
	h, err := openHistory(filepath.Join(t.TempDir(), "test.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer h.db.Close()
	now := time.Now().Unix()
	sample := machine{ID: "beszel.abc", Updated: now - 604801, Values: map[string]float64{"CPU": 1}}
	if err = h.sample(sample); err != nil {
		t.Fatal(err)
	}
	if _, err := h.db.Exec("INSERT INTO series(id,t,v) VALUES('local',?,?)", sample.Updated, "{}"); err != nil {
		t.Fatal(err)
	}
	sample.ID = "local"
	if err = h.sample(sample); err != nil {
		t.Fatal(err)
	}
	if err = h.cleanup(now); err != nil {
		t.Fatal(err)
	}
	var count int
	if err := h.db.QueryRow("SELECT count(*) FROM series WHERE id='local'").Scan(&count); err != nil || count != 1 {
		t.Fatal("legacy data removed", err)
	}
	for id, want := range map[string]int{"beszel.abc": 0, "local": 0} {
		p, err := h.points(id, 0)
		if err != nil || len(p) != want {
			t.Fatal(id, p, err)
		}
	}
}
