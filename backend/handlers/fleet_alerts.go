package handlers

import (
	"monitor-server/beszel"
	"monitor-server/notifications"
	"time"
)

func observations(nodes []machine, snap beszel.Snapshot, s notifications.Settings) []notifications.Observation {
	var out []notifications.Observation
	for _, n := range nodes {
		add := func(key, label string, value, threshold float64, sample time.Time, ttl int64, flag bool, unit string) {
			if ttl == 0 {
				ttl = snap.TTL
			}
			out = append(out, notifications.Observation{
				Key: n.ID + "/" + key, Label: n.Name + " · " + label, Value: value, Threshold: threshold,
				Sample: sample, MaxGap: time.Duration(ttl) * time.Second, Flag: flag, Unit: unit,
			})
		}
		// Hub status is independent of resource samples. Only explicit states count.
		if n.Status == "down" || n.Status == "up" {
			value := 0.
			if n.Status == "down" {
				value = 1
			}
			at := n.statusAt
			if at.IsZero() {
				at = snap.Generated
			}
			add("down", "Machine down", value, 1, at, n.statusTTL, true, "")
		}
		for _, rule := range []struct {
			label string
			limit float64
		}{{"CPU", s.CPU}, {"RAM", s.RAM}, {"Disk", s.Disk}} {
			if value, ok := n.Values[rule.label]; ok {
				add(rule.label, rule.label, value, rule.limit, time.Unix(n.Updated, 0), n.resourceTTL, false, "%")
			}
		}
		if temp := measuredCPUTemperature(n); temp != nil {
			add("cpu_temperature", "CPU temperature", *temp, s.CPUTemperature, time.Unix(n.Updated, 0), n.resourceTTL, false, "°C")
		}
		for _, c := range n.Docker.Containers {
			if c.Health != "healthy" && c.Health != "unhealthy" {
				continue
			}
			value := 0.
			if c.Health == "unhealthy" {
				value = 1
			}
			at := n.Docker.StatusSampled
			if at.IsZero() {
				at = n.Docker.Sampled
			}
			add("docker/"+c.Name, "Docker "+c.Name+" unhealthy", value, 1, at, n.Docker.StatusTTL, true, "")
		}
	}
	return out
}

// Only the owner of a physical reading advances the alert and recovery clocks.
// Guest copies can have different sample times and outlive a live host update.
func measuredCPUTemperature(n machine) *float64 {
	if n.Status != "up" || (n.State != "fresh" && n.State != "partial") {
		return nil
	}
	if n.Local != nil && n.Local.Temp.Available {
		return &n.Local.Temp.Celsius
	}
	if n.Hardware == nil || n.Hardware.CPUDetails == nil {
		return nil
	}
	cpu := n.Hardware.CPUDetails
	if cpu.TemperatureScope == "pve_host" || (cpu.TemperatureHostID != "" && "beszel."+cpu.TemperatureHostID != n.ID) {
		return nil
	}
	return cpu.Temperature
}
