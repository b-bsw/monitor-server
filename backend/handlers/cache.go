package handlers

import (
	"context"
	"sync"
	"sync/atomic"
	"time"

	"monitor-server/agent"
	"monitor-server/collectors"
	"monitor-server/config"

	"github.com/gin-gonic/gin"
)

const (
	metricsRefresh  = 1 * time.Second
	servicesRefresh = 5 * time.Second
)

// Serializes service collection through publication, including manual Docker refreshes.
var servicesCollectMu sync.Mutex

var healthTargets = func() []config.HealthEndpoint { return nil }
var servicesChanged = make(chan struct{}, 1)
var collectDocker = collectors.GetDockerContainers

var cache = struct {
	mu       sync.RWMutex
	metrics  gin.H
	services gin.H

	netMu     sync.Mutex
	prevNet   []collectors.NetworkInfo
	prevNetAt time.Time

	hostInfo collectors.HostInfo
	ready    bool
}{}

var latestDisk atomic.Pointer[agent.DiskHealth]

func StartCache() {
	go agent.WatchDisks(context.Background(), latestDisk.Store)
	// host info never changes — collect once
	if hi, err := collectors.GetHostInfo(); err == nil {
		cache.hostInfo = hi
	}

	go func() {
		m := gatherMetrics()
		refreshServices()
		cache.mu.Lock()
		cache.metrics = m
		cache.ready = true
		cache.mu.Unlock()

		for {
			time.Sleep(metricsRefresh)
			m := gatherMetrics()
			cache.mu.Lock()
			cache.metrics = m
			cache.mu.Unlock()
		}
	}()

	// services refresh independently (slower)
	go func() {
		// first run already done above; subsequent independent runs
		for {
			select {
			case <-time.After(servicesRefresh):
			case <-servicesChanged:
			}
			refreshServices()
		}
	}()
}

func CacheReady() bool {
	cache.mu.RLock()
	defer cache.mu.RUnlock()
	return cache.ready
}

func GetCachedMetrics() gin.H {
	cache.mu.RLock()
	defer cache.mu.RUnlock()
	return cache.metrics
}

func GetCachedServices() gin.H {
	cache.mu.RLock()
	defer cache.mu.RUnlock()
	return cache.services
}

func gatherMetrics() gin.H {
	var wg sync.WaitGroup
	var (
		cpuInfo                                                           collectors.CPUInfo
		coresErr                                                          error
		ramInfo                                                           collectors.RAMInfo
		diskInfos                                                         []collectors.DiskInfo
		netInfos                                                          []collectors.NetworkInfo
		uptimeInfo                                                        collectors.UptimeInfo
		processes                                                         []collectors.ProcessInfo
		loadAvg                                                           collectors.LoadAvgInfo
		swapInfo                                                          collectors.SwapInfo
		cpuTemp                                                           collectors.CPUTempInfo
		cpuErr, ramErr, diskErr, netErr, upErr, procErr, loadErr, swapErr error
	)

	wg.Add(9)
	go func() {
		defer wg.Done()
		cpuInfo, cpuErr = collectors.GetCPU()
		cpuInfo.PerCore, coresErr = collectors.GetPerCoreCPU()
	}()
	go func() { defer wg.Done(); ramInfo, ramErr = collectors.GetRAM() }()
	go func() { defer wg.Done(); diskInfos, diskErr = collectors.GetDisks() }()
	go func() { defer wg.Done(); netInfos, netErr = collectors.GetNetwork() }()
	go func() { defer wg.Done(); uptimeInfo, upErr = collectors.GetUptime() }()
	go func() { defer wg.Done(); processes, procErr = collectors.GetTopProcesses(0) }()
	go func() { defer wg.Done(); loadAvg, loadErr = collectors.GetLoadAvg() }()
	go func() { defer wg.Done(); swapInfo, swapErr = collectors.GetSwap() }()
	go func() { defer wg.Done(); cpuTemp = collectors.GetCPUTemp() }()
	wg.Wait()

	// network rate delta
	cache.netMu.Lock()
	now := time.Now()
	if len(cache.prevNet) > 0 && now.Sub(cache.prevNetAt).Seconds() > 0 {
		elapsed := now.Sub(cache.prevNetAt).Seconds()
		prevMap := map[string]collectors.NetworkInfo{}
		for _, n := range cache.prevNet {
			prevMap[n.Interface] = n
		}
		for i, n := range netInfos {
			if p, ok := prevMap[n.Interface]; ok {
				netInfos[i].SendRate = float64(n.BytesSent-p.BytesSent) / elapsed
				netInfos[i].RecvRate = float64(n.BytesRecv-p.BytesRecv) / elapsed
			}
		}
	}
	cache.prevNet = netInfos
	cache.prevNetAt = now
	cache.netMu.Unlock()

	errs := map[string]string{}
	if coresErr != nil {
		errs["cores"] = coresErr.Error()
		cpuInfo.PerCore = nil
	}
	if cpuErr != nil {
		errs["cpu"] = cpuErr.Error()
	}
	if ramErr != nil {
		errs["ram"] = ramErr.Error()
	}
	if diskErr != nil {
		errs["disk"] = diskErr.Error()
	}
	if netErr != nil {
		errs["network"] = netErr.Error()
	}
	if upErr != nil {
		errs["uptime"] = upErr.Error()
	}
	if procErr != nil {
		errs["processes"] = procErr.Error()
	}
	if loadErr != nil {
		errs["load"] = loadErr.Error()
	}
	if swapErr != nil {
		errs["swap"] = swapErr.Error()
	}

	allProcesses := processes
	if len(processes) > 20 {
		processes = processes[:20]
	}
	result := gin.H{
		"cpu":       cpuInfo,
		"ram":       ramInfo,
		"disks":     diskInfos,
		"network":   netInfos,
		"uptime":    uptimeInfo,
		"processes": processes,
		"load":      loadAvg,
		"swap":      swapInfo,
		"cpu_temp":  cpuTemp,
		"host":      cache.hostInfo,
		"errors":    errs,
	}
	if d := latestDisk.Load(); d != nil {
		result["disk_health"] = d
	}
	queueNotificationSample(result, allProcesses)
	return result
}

func gatherServices() gin.H {
	var wg sync.WaitGroup
	var (
		containers []collectors.ContainerInfo
		units      []collectors.SystemdUnit
		health     []collectors.HealthResult
		dockerErr  error
		systemdErr error
	)

	wg.Add(3)
	go func() { defer wg.Done(); containers, dockerErr = collectDocker() }()
	go func() { defer wg.Done(); units, systemdErr = collectors.GetSystemdUnits() }()
	go func() { defer wg.Done(); health = collectors.CheckHealthEndpoints(healthTargets()) }()
	wg.Wait()

	errs := map[string]string{}
	if dockerErr != nil {
		errs["docker"] = dockerErr.Error()
	}
	if systemdErr != nil {
		errs["systemd"] = systemdErr.Error()
	}

	return gin.H{
		"containers": containers,
		"systemd":    units,
		"health":     health,
		"errors":     errs,
	}
}

// Published maps and their nested error maps are immutable for REST/WS readers.
func refreshServices() {
	servicesCollectMu.Lock()
	defer servicesCollectMu.Unlock()
	s := gatherServices()
	cache.mu.Lock()
	defer cache.mu.Unlock()
	s["docker_revision"] = nextDockerRevision(cache.services)
	if s["errors"].(map[string]string)["docker"] != "" && cache.services != nil {
		s["containers"] = cache.services["containers"]
	}
	cache.services = s
}

func dockerRevision(s gin.H) uint64 {
	revision, _ := s["docker_revision"].(uint64)
	return revision
}

// Microseconds remain exactly representable by JavaScript and survive server restarts.
func nextDockerRevision(s gin.H) uint64 {
	revision := uint64(time.Now().UnixMicro())
	if previous := dockerRevision(s); revision <= previous {
		return previous + 1
	}
	return revision
}

func refreshDockerCache() ([]collectors.ContainerInfo, uint64, error) {
	servicesCollectMu.Lock()
	defer servicesCollectMu.Unlock()
	containers, err := collectDocker()
	if err != nil {
		return nil, 0, err
	}
	if containers == nil {
		containers = []collectors.ContainerInfo{}
	}
	cache.mu.Lock()
	defer cache.mu.Unlock()
	s := gin.H{"systemd": []collectors.SystemdUnit{}, "health": []collectors.HealthResult{}}
	for key, value := range cache.services {
		s[key] = value
	}
	errs := map[string]string{}
	if previous, ok := s["errors"].(map[string]string); ok {
		for key, value := range previous {
			if key != "docker" {
				errs[key] = value
			}
		}
	}
	revision := nextDockerRevision(cache.services)
	s["containers"], s["errors"], s["docker_revision"] = containers, errs, revision
	cache.services = s
	return containers, revision, nil
}
