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
	if len(evaluate(later, nil...)) != 0 {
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
