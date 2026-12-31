package collectors

import (
	"sort"
	"time"

	"github.com/shirou/gopsutil/v4/process"
)

type ProcessInfo struct {
	PID    int32   `json:"pid"`
	Name   string  `json:"name"`
	CPU    float64 `json:"cpu_percent"`
	MemRSS uint64  `json:"mem_rss"`
}

type processSample struct {
	created int64
	cpu     float64
	at      time.Time
}

type ProcessSampler struct {
	previous map[int32]processSample
}

func (s *ProcessSampler) Top(n int) ([]ProcessInfo, error) {
	procs, err := process.Processes()
	if err != nil {
		return nil, err
	}

	var list []ProcessInfo
	next := map[int32]processSample{}
	for _, p := range procs {
		created, createErr := p.CreateTime()
		times, timesErr := p.Times()
		cpu := 0.0
		if createErr == nil && timesErr == nil {
			now := time.Now()
			current := processSample{created: created, cpu: times.User + times.System, at: now}
			if prev, ok := s.previous[p.Pid]; ok && prev.created == created && now.After(prev.at) && current.cpu >= prev.cpu {
				cpu = (current.cpu - prev.cpu) / now.Sub(prev.at).Seconds() * 100
			}
			next[p.Pid] = current
		}
		name, _ := p.Name()
		memInfo, _ := p.MemoryInfo()
		var rss uint64
		if memInfo != nil {
			rss = memInfo.RSS
		}

		list = append(list, ProcessInfo{
			PID:    p.Pid,
			Name:   name,
			CPU:    cpu,
			MemRSS: rss,
		})
	}

	s.previous = next
	sort.Slice(list, func(i, j int) bool {
		return list[i].CPU > list[j].CPU
	})

	if n > 0 && len(list) > n {
		list = list[:n]
	}
	return list, nil
}
