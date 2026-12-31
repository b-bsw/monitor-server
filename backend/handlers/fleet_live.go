package handlers

import (
	"sort"
	"time"

	"monitor-server/beszel"
)

// Project each response against its own TTL before combining by stable ID.
// A live account may see a different set of systems from the snapshot account.
func mergedMachines(v beszel.View, now time.Time) []machine {
	nodes := machines(v.Snapshot, now)
	if len(v.Live.Systems) == 0 {
		return nodes
	}
	indices := make(map[string]int, len(nodes))
	for i, n := range nodes {
		indices[n.ID] = i
	}
	for _, fresh := range machines(v.Live, now) {
		idx, found := indices[fresh.ID]
		var saved machine
		if found {
			saved = nodes[idx]
		}
		// Hub status can change independently of resource samples.
		fromLive := fresh.Status != "" && (saved.Status == "" || !fresh.statusAt.Before(saved.statusAt))
		status := saved
		if fromLive {
			status = fresh
		}
		current := saved
		if !found || (fresh.Status == "up" && (fresh.State == "fresh" || fresh.State == "partial")) {
			current = fresh
			if fresh.Source != "stale" {
				current.Source = "live"
			}
		}
		if status.Status != "up" {
			current = status
			if fromLive && status.Status == "down" {
				current.Source = "live"
			}
			if current.ID == "" {
				current = fresh
			}
			current.Docker = beszel.Docker{State: "not_reported"}
		} else {
			current.Docker = combineDocker(fresh.Docker, saved.Docker)
		}
		current.Status, current.statusAt, current.statusTTL = status.Status, status.statusAt, status.statusTTL
		if found {
			nodes[idx] = current
		} else {
			indices[current.ID] = len(nodes)
			nodes = append(nodes, current)
		}
	}
	// A newer host-down event also invalidates readings on snapshot-only guests.
	for _, n := range nodes {
		if n.Hardware == nil || n.Hardware.CPUDetails == nil {
			continue
		}
		cpu := n.Hardware.CPUDetails
		if cpu.TemperatureScope == "pve_host" && !cpu.TemperatureSampled.IsZero() {
			if idx, ok := indices["beszel."+cpu.TemperatureHostID]; !ok || nodes[idx].Status != "up" {
				cleared := *cpu
				cleared.Temperature, cleared.Temperatures = nil, nil
				cleared.TemperatureSampled = time.Time{}
				n.Hardware.CPUDetails = &cleared
			}
		}
	}
	sort.Slice(nodes, func(i, j int) bool { return nodes[i].Name < nodes[j].Name })
	return nodes
}

// Live provides membership and resource usage. Only a still-valid snapshot
// for the same machine and container can supply status and health.
func combineDocker(fresh, saved beszel.Docker) beszel.Docker {
	if fresh.Containers == nil {
		if saved.State != "" {
			return saved
		}
		return fresh
	}
	byName := make(map[string]beszel.Container, len(saved.Containers))
	for _, c := range saved.Containers {
		byName[c.Name] = c
	}
	fresh.Source = "live"
	fresh.StatusSampled = saved.StatusSampled
	fresh.StatusTTL = saved.StatusTTL
	containers := make([]beszel.Container, len(fresh.Containers))
	for i, c := range fresh.Containers {
		detail := byName[c.Name]
		c.Status, c.Health = detail.Status, detail.Health
		containers[i] = c
	}
	fresh.Containers = containers
	return fresh
}
