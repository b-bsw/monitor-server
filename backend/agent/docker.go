package agent

import (
	"context"
	"encoding/json"
	"github.com/docker/docker/api/types/container"
	"github.com/docker/docker/client"
	"time"
)

type dockerSample struct {
	cpu, system uint64
	count       int
	since       time.Time
	growth      int
}

func (p *Probes) dockerStats(r *Report) {
	cli, e := client.NewClientWithOpts(client.FromEnv, client.WithAPIVersionNegotiation())
	if e != nil {
		return
	}
	defer cli.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 4*time.Second)
	defer cancel()
	rows := []map[string]any{}
	next := map[string]dockerSample{}
	for _, c := range r.Containers {
		if !c.Running {
			continue
		}
		row := map[string]any{"container": c.Name}
		prev, ok := p.previous[c.ID]
		sample := prev
		if info, err := cli.ContainerInspect(ctx, c.ID); err == nil {
			row["restarts"] = info.RestartCount
			if !ok || time.Since(prev.since) > 5*time.Minute || info.RestartCount < prev.count {
				sample.since = time.Now()
				sample.growth = 0
			} else {
				sample.growth += info.RestartCount - prev.count
			}
			sample.count = info.RestartCount
			r.Checks["Restart loop "+c.Name] = sample.growth >= 3
		} else {
			r.Errors["container restarts"] = "unavailable"
		}
		if res, err := cli.ContainerStatsOneShot(ctx, c.ID); err == nil {
			var v container.StatsResponse
			err = json.NewDecoder(res.Body).Decode(&v)
			res.Body.Close()
			if err == nil {
				sample.cpu = v.CPUStats.CPUUsage.TotalUsage
				sample.system = v.CPUStats.SystemUsage
				if prev.system > 0 && sample.system > prev.system && sample.cpu >= prev.cpu && v.CPUStats.OnlineCPUs > 0 {
					row["CPU %"] = 100 * float64(sample.cpu-prev.cpu) * float64(v.CPUStats.OnlineCPUs) / float64(sample.system-prev.system)
				}
				row["memory bytes"] = v.MemoryStats.Usage
				row["network"] = v.Networks
			}
		} else {
			r.Errors["container stats"] = "unavailable"
		}
		next[c.ID] = sample
		rows = append(rows, row)
	}
	p.previous = next
	r.Extra["container stats"] = rows
}
