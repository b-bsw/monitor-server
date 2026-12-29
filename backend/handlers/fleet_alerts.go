package handlers

import (
	"monitor-server/beszel"
	"monitor-server/notifications"
	"time"
)

func observations(nodes []machine, snap beszel.Snapshot, s notifications.Settings) []notifications.Observation {
	var out []notifications.Observation
	for _, n := range nodes {
		add := func(key, label string, value, threshold float64, sample time.Time, flag bool) {
			out = append(out, notifications.Observation{Key: n.ID + "/" + key, Label: n.Name + " · " + label, Value: value, Threshold: threshold, Sample: sample, MaxGap: time.Duration(snap.TTL) * time.Second, Flag: flag})
		}
		// Hub status is independent of resource samples. Only explicit states count.
		if n.Status == "down" || n.Status == "up" {
			value := 0.
			if n.Status == "down" {
				value = 1
			}
			add("down", "Machine down", value, 1, snap.Generated, true)
		}
		for _, rule := range []struct {
			label string
			limit float64
		}{{"CPU", s.CPU}, {"RAM", s.RAM}, {"Disk", s.Disk}} {
			if value, ok := n.Values[rule.label]; ok {
				add(rule.label, rule.label, value, rule.limit, time.Unix(n.Updated, 0), false)
			}
		}
		for _, c := range n.Docker.Containers {
			if c.Health != "healthy" && c.Health != "unhealthy" {
				continue
			}
			value := 0.
			if c.Health == "unhealthy" {
				value = 1
			}
			add("docker/"+c.Name, "Docker "+c.Name+" unhealthy", value, 1, n.Docker.Sampled, true)
		}
	}
	return out
}
