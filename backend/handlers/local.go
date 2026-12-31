package handlers

import (
	"context"
	"sync"
	"time"

	"monitor-server/beszel"
	"monitor-server/collectors"
)

const localTTL = 20

type localMetrics struct {
	CPU        collectors.CPUInfo         `json:"cpu"`
	RAM        collectors.RAMInfo         `json:"ram"`
	Disks      []collectors.DiskInfo      `json:"disks"`
	Network    []collectors.NetworkInfo   `json:"network"`
	Uptime     collectors.UptimeInfo      `json:"uptime"`
	Processes  []collectors.ProcessInfo   `json:"processes"`
	Load       collectors.LoadAvgInfo     `json:"load"`
	Swap       collectors.SwapInfo        `json:"swap"`
	Temp       collectors.CPUTempInfo     `json:"cpu_temp"`
	Host       collectors.HostInfo        `json:"host"`
	Errors     map[string]string          `json:"errors"`
	Containers []collectors.ContainerInfo `json:"containers"`
}

type localSampler struct {
	prevNet    []collectors.NetworkInfo
	prevNetAt  time.Time
	hostInfo   collectors.HostInfo
	cpuSampler collectors.CPUSampler
	processes  collectors.ProcessSampler
	containers []collectors.ContainerInfo
	nextDocker time.Time
}

// One sampler feeds all viewers, history and notifications. Drop its counters
// when switching sources so the next local sample starts with a clean baseline.
func (f *fleet) localLoop(ctx context.Context) {
	tick := time.NewTicker(time.Second)
	defer tick.Stop()
	var sampler *localSampler
	var saved int64
	for {
		if f.source.Read().Enabled {
			if sampler != nil {
				sampler = nil
				f.mu.Lock()
				f.local = nil
				f.mu.Unlock()
			}
		} else {
			if sampler == nil {
				sampler = &localSampler{}
				sampler.hostInfo, _ = collectors.GetHostInfo()
			}
			metrics := sampler.gatherMetrics(ctx)
			now := time.Now()
			if !f.source.Read().Enabled && ctx.Err() == nil {
				n := localMachine(metrics, now)
				f.mu.Lock()
				f.local = &n
				f.mu.Unlock()
				settings, _ := notificationStore.Snapshot()
				select {
				case f.samples <- observations([]machine{n}, beszel.Snapshot{Generated: now, TTL: localTTL}, settings):
				default:
				}
				if minute := n.Updated / 60; minute != saved {
					err := f.h.sample(n)
					f.mu.Lock()
					if err == nil {
						saved = minute
						f.dbError = ""
					} else {
						f.dbError = "History write failed"
					}
					f.mu.Unlock()
				}
			}
		}
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
		}
	}
}

func localMachine(m *localMetrics, now time.Time) machine {
	n := machine{
		ID: "local", Source: "local", Name: "Local", Kind: "Linux", Status: "up", State: "fresh",
		Updated: now.Unix(), Values: map[string]float64{}, Local: m,
		Docker: beszel.Docker{State: "not_reported"},
	}
	if len(m.Errors) > 0 {
		n.State = "partial"
	}
	if m.Errors["uptime"] == "" {
		n.UptimeSeconds = &m.Uptime.Seconds
	}
	if m.Errors["cpu"] == "" {
		n.Values["CPU"] = m.CPU.UsagePercent
	}
	if m.Errors["ram"] == "" {
		n.Values["RAM"] = m.RAM.UsedPercent
	}
	if m.Errors["network"] == "" {
		for _, nic := range m.Network {
			if nic.RateValid && nic.Summary {
				n.Values["RX B/s"] += nic.RecvRate
				n.Values["TX B/s"] += nic.SendRate
			}
		}
	}
	if m.Errors["disk"] == "" {
		for _, d := range m.Disks {
			n.Values["Disk "+d.Path] = d.UsedPercent
			if old, ok := n.Values["Disk"]; !ok || old < d.UsedPercent {
				n.Values["Disk"] = d.UsedPercent
			}
		}
	}
	return n
}

func (s *localSampler) gatherMetrics(ctx context.Context) *localMetrics {
	m := &localMetrics{Host: s.hostInfo, Errors: map[string]string{}}
	var wg sync.WaitGroup
	var cpu, cores, ram, disk, network, uptime, processes, load, swap error
	wg.Go(func() {
		m.CPU, cpu = collectors.GetCPU()
		m.CPU.Details, _, _ = s.cpuSampler.Sample()
		m.CPU.PerCore, cores = collectors.GetPerCoreCPU()
	})
	wg.Go(func() { m.RAM, ram = collectors.GetRAM() })
	wg.Go(func() { m.Disks, disk = collectors.GetDisks() })
	wg.Go(func() { m.Network, _, network = collectors.GetNetwork() })
	wg.Go(func() { m.Uptime, uptime = collectors.GetUptime() })
	wg.Go(func() { m.Processes, processes = s.processes.Top(20) })
	wg.Go(func() { m.Load, load = collectors.GetLoadAvg() })
	wg.Go(func() { m.Swap, swap = collectors.GetSwap() })
	wg.Go(func() { m.Temp = collectors.GetCPUTemp() })
	if time.Now().After(s.nextDocker) {
		s.nextDocker = time.Now().Add(5 * time.Second)
		wg.Go(func() { s.containers = collectors.LocalContainers(ctx) })
	}
	wg.Wait()
	m.Containers = s.containers
	now := time.Now()
	collectors.NetworkRates(m.Network, s.prevNet, now, s.prevNetAt)
	s.prevNet, s.prevNetAt = m.Network, now
	for name, err := range map[string]error{
		"cpu": cpu, "cores": cores, "ram": ram, "disk": disk, "network": network,
		"uptime": uptime, "processes": processes, "load": load, "swap": swap,
	} {
		if err != nil {
			m.Errors[name] = err.Error()
		}
	}
	return m
}
