package handlers

import (
	"monitor-server/beszel"
	"monitor-server/notifications"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestMergedMachines(t *testing.T) {
	now := time.Now()
	old := now.Add(-time.Minute)
	x, zero := 5.0, 0.0
	saved := beszel.System{ID: "a", Name: "a", Sampled: old, State: "fresh", Status: "up", CPU: &x, Docker: beszel.Docker{State: "fresh", Sampled: old, Containers: []beszel.Container{{Name: "web", Status: "Up 1h", Health: "healthy", CPU: &x}}}}
	fresh := beszel.System{ID: "a", Name: "a", Sampled: now, State: "partial", Status: "up", CPU: &zero, Docker: beszel.Docker{State: "fresh", Sampled: now, Containers: []beszel.Container{{Name: "new"}, {Name: "web", CPU: &zero}}}}
	other := saved
	other.ID, other.Name = "b", "b"
	v := beszel.View{Snapshot: beszel.Snapshot{TTL: 150, Generated: old, Systems: []beszel.System{saved, other}}, Live: beszel.Snapshot{TTL: 3, Generated: now, Systems: []beszel.System{fresh}}}
	nodes := mergedMachines(v, now)
	if len(nodes) != 2 || nodes[0].Source != "live" || nodes[1].Source != "snapshot" || nodes[0].Values["CPU"] != 0 || nodes[0].State != "partial" {
		t.Fatal(nodes)
	}
	d := nodes[0].Docker
	if d.Containers[0].Status != "" || d.Containers[1].Health != "healthy" || *d.Containers[1].CPU != 0 || fresh.Docker.Containers[1].Health != "" || !d.StatusSampled.Equal(old) {
		t.Fatal(d)
	}
	if n := mergedMachines(v, now.Add(4*time.Second))[0]; n.Source != "snapshot" || n.Values["CPU"] != 5 || !n.Docker.Sampled.Equal(old) {
		t.Fatal(n)
	}
	if n := mergedMachines(v, now.Add(151*time.Second))[0]; n.Source != "stale" || len(n.Values) != 0 || n.Docker.Containers != nil || n.Status != "" {
		t.Fatal(n)
	}
	v.Live.Systems[0].Status = "down"
	if n := mergedMachines(v, now)[0]; n.Status != "down" || len(n.Values) != 0 || n.Docker.Containers != nil {
		t.Fatal(n)
	}
	v.Live.Systems[0].Status = "up"
	v.Snapshot.Systems[0].Docker.Sampled = now.Add(-151 * time.Second)
	if n := mergedMachines(v, now)[0]; n.Docker.Containers[1].Health != "" || n.Docker.StatusTTL != 0 {
		t.Fatal("expired health")
	}
}

func TestUptimeAvailability(t *testing.T) {
	now := time.Now()
	zero := uint64(0)
	sys := beszel.System{ID: "a", Name: "one", Status: "up", Sampled: now, State: "partial", UptimeSeconds: &zero}
	snapshot := beszel.Snapshot{Generated: now, TTL: 3, Systems: []beszel.System{sys}}
	if n := machines(snapshot, now)[0]; n.UptimeSeconds == nil || *n.UptimeSeconds != 0 {
		t.Fatal("lost zero uptime")
	}
	if machines(snapshot, now.Add(4*time.Second))[0].UptimeSeconds != nil {
		t.Fatal("stale uptime")
	}
	snapshot.Systems[0].Status = "down"
	if machines(snapshot, now)[0].UptimeSeconds != nil {
		t.Fatal("down uptime")
	}
	local := &localMetrics{}
	local.Uptime.Seconds = 90001
	if n := localMachine(local, now); n.UptimeSeconds == nil || *n.UptimeSeconds != 90001 {
		t.Fatal(n)
	}
	local.Errors = map[string]string{"uptime": "unavailable"}
	if localMachine(local, now).UptimeSeconds != nil {
		t.Fatal("invented local uptime")
	}
}

func TestLiveAndDockerObservationClocks(t *testing.T) {
	now := time.Now().UTC().Truncate(time.Second)
	old := now.Add(-time.Minute)
	cpu := 95.0
	n := beszel.System{ID: "m", Name: "machine", Status: "up", Sampled: now, State: "fresh", CPU: &cpu, Docker: beszel.Docker{Sampled: now, State: "fresh", Containers: []beszel.Container{{Name: "web"}}}}
	previous := n
	previous.Sampled = old
	previous.Docker = beszel.Docker{Sampled: old, State: "fresh", Containers: []beszel.Container{{Name: "web", Health: "unhealthy"}}}
	v := beszel.View{Snapshot: beszel.Snapshot{Generated: old, TTL: 150, Systems: []beszel.System{previous}}, Live: beszel.Snapshot{Generated: now, TTL: 3, Systems: []beszel.System{n}}}
	settings := notifications.Defaults()
	obs := observations(mergedMachines(v, now), v.Snapshot, settings)
	if len(obs) != 3 {
		t.Fatal(obs)
	}
	for _, o := range obs {
		if o.Key == "beszel.m/docker/web" {
			if !o.Sample.Equal(old) || o.MaxGap != 150*time.Second {
				t.Fatal("Docker health was refreshed by a live metric", o)
			}
		} else if !o.Sample.Equal(now) || o.MaxGap != 3*time.Second {
			t.Fatal("incorrect live clock", o)
		}
	}
	var engine notifications.Engine
	for i := 0; i <= 60; i++ {
		at := now.Add(time.Duration(i) * time.Second)
		v.Live.Generated = at
		v.Live.Systems[0].Sampled = at
		alerts := engine.Evaluate(at, settings, observations(mergedMachines(v, at), v.Snapshot, settings))
		if i < 60 && len(alerts) != 0 || i == 60 && (len(alerts) != 1 || !strings.Contains(alerts[0].Message, "CPU") || strings.Contains(alerts[0].Message, "unhealthy")) {
			t.Fatal(i, alerts)
		}
	}
}

func TestHistoryRateAcrossRestart(t *testing.T) {
	file := filepath.Join(t.TempDir(), "minute.db")
	at := time.Now().Truncate(time.Minute).Unix()
	for run := 0; run < 2; run++ {
		h, err := openHistory(file)
		if err != nil {
			t.Fatal(err)
		}
		for i := int64(0); i < 75; i++ {
			if err := h.sample(machine{ID: "beszel.demo", Updated: at + i, Values: map[string]float64{"CPU": float64(i)}}); err != nil {
				t.Fatal(err)
			}
		}
		points, err := h.points("beszel.demo", at)
		if err != nil || len(points) != 2 || points[0].Time != at || points[1].Time != at+60 {
			t.Fatal(points, err)
		}
		h.db.Close()
	}
}
