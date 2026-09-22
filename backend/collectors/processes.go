package collectors

import (
	"fmt"
	"os"
	"sort"
	"sync"
	"time"

	"github.com/shirou/gopsutil/v4/process"
)

// minKillablePID guards against killing low-numbered host processes
// (init, kernel workers, sshd, dockerd) that a container should never touch.
const minKillablePID = 300

type ProcessInfo struct {
	CreatedAt int64   `json:"-"`
	CPUValid  bool    `json:"-"`
	MemValid  bool    `json:"-"`
	PID       int32   `json:"pid"`
	Name      string  `json:"name"`
	CPU       float64 `json:"cpu_percent"`
	MemRSS    uint64  `json:"mem_rss"`
	MemPct    float32 `json:"mem_percent"`
	Status    string  `json:"status"`
}

type processSample struct {
	created int64
	cpu     float64
	at      time.Time
}

var processSamples = struct {
	sync.Mutex
	previous map[int32]processSample
}{previous: map[int32]processSample{}}

func GetTopProcesses(n int) ([]ProcessInfo, error) {
	processSamples.Lock()
	defer processSamples.Unlock()
	procs, err := process.Processes()
	if err != nil {
		return nil, err
	}

	var list []ProcessInfo
	next := map[int32]processSample{}
	for _, p := range procs {
		created, createErr := p.CreateTime()
		times, timesErr := p.Times()
		cpu, cpuValid := 0.0, false
		if createErr == nil && timesErr == nil {
			now := time.Now()
			current := processSample{created: created, cpu: times.User + times.System, at: now}
			if prev, ok := processSamples.previous[p.Pid]; ok && prev.created == created && now.After(prev.at) && current.cpu >= prev.cpu {
				cpu = (current.cpu - prev.cpu) / now.Sub(prev.at).Seconds() * 100
				cpuValid = true
			}
			next[p.Pid] = current
		}
		name, _ := p.Name()
		memInfo, _ := p.MemoryInfo()
		memPct, memErr := p.MemoryPercent()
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
			CreatedAt: created, CPUValid: cpuValid, MemValid: memErr == nil && createErr == nil,
			PID:    p.Pid,
			Name:   name,
			CPU:    cpu,
			MemRSS: rss,
			MemPct: memPct,
			Status: status,
		})
	}

	processSamples.previous = next
	sort.Slice(list, func(i, j int) bool {
		return list[i].CPU > list[j].CPU
	})

	if n > 0 && len(list) > n {
		list = list[:n]
	}
	return list, nil
}

// KillProcess sends SIGTERM (or SIGKILL if force is true) to pid.
// Refuses low-numbered PIDs and its own PID to avoid taking down the host.
func KillProcess(pid int32, force bool) error {
	if pid < minKillablePID {
		return fmt.Errorf("refusing to kill protected pid %d", pid)
	}
	if pid == int32(os.Getpid()) {
		return fmt.Errorf("refusing to kill self")
	}

	p, err := process.NewProcess(pid)
	if err != nil {
		return err
	}

	if force {
		return p.Kill()
	}
	return p.Terminate()
}
