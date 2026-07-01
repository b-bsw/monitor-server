package collectors

import (
	"sort"

	"github.com/shirou/gopsutil/v4/process"
)

type ProcessInfo struct {
	PID     int32   `json:"pid"`
	Name    string  `json:"name"`
	CPU     float64 `json:"cpu_percent"`
	MemRSS  uint64  `json:"mem_rss"`
	MemPct  float32 `json:"mem_percent"`
	Status  string  `json:"status"`
}

func GetTopProcesses(n int) ([]ProcessInfo, error) {
	procs, err := process.Processes()
	if err != nil {
		return nil, err
	}

	var list []ProcessInfo
	for _, p := range procs {
		cpu, err := p.CPUPercent()
		if err != nil {
			continue
		}
		name, _ := p.Name()
		memInfo, _ := p.MemoryInfo()
		memPct, _ := p.MemoryPercent()
		statuses, _ := p.Status()
		status := ""
		if len(statuses) > 0 {
			status = statuses[0]
		}

		var rss uint64
		if memInfo != nil {
			rss = memInfo.RSS
		}

		list = append(list, ProcessInfo{
			PID:    p.Pid,
			Name:   name,
			CPU:    cpu,
			MemRSS: rss,
			MemPct: memPct,
			Status: status,
		})
	}

	sort.Slice(list, func(i, j int) bool {
		return list[i].CPU > list[j].CPU
	})

	if len(list) > n {
		list = list[:n]
	}
	return list, nil
}
