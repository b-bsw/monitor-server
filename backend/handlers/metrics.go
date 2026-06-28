package handlers

import (
	"net/http"
	"sync"
	"time"

	"monitor-server/collectors"

	"github.com/gin-gonic/gin"
)

func PingHost(c *gin.Context) {
	var body struct {
		Host string `json:"host"`
	}
	if err := c.ShouldBindJSON(&body); err != nil || body.Host == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "host is required"})
		return
	}
	result := collectors.PingMulti(body.Host, 5)
	c.JSON(http.StatusOK, result)
}

// networkState holds previous snapshot for rate calculation
var (
	netMu      sync.Mutex
	prevNet    []collectors.NetworkInfo
	prevNetAt  time.Time
)

func GetMetrics(c *gin.Context) {
	var wg sync.WaitGroup
	var (
		cpuInfo    collectors.CPUInfo
		ramInfo    collectors.RAMInfo
		diskInfos  []collectors.DiskInfo
		netInfos   []collectors.NetworkInfo
		uptimeInfo collectors.UptimeInfo
		processes  []collectors.ProcessInfo
		cpuErr, ramErr, diskErr, netErr, upErr, procErr error
	)

	wg.Add(6)
	go func() { defer wg.Done(); cpuInfo, cpuErr = collectors.GetCPU() }()
	go func() { defer wg.Done(); ramInfo, ramErr = collectors.GetRAM() }()
	go func() { defer wg.Done(); diskInfos, diskErr = collectors.GetDisks() }()
	go func() { defer wg.Done(); netInfos, netErr = collectors.GetNetwork() }()
	go func() { defer wg.Done(); uptimeInfo, upErr = collectors.GetUptime() }()
	go func() { defer wg.Done(); processes, procErr = collectors.GetTopProcesses(8) }()
	wg.Wait()

	// compute network rates
	netMu.Lock()
	now := time.Now()
	if len(prevNet) > 0 && now.Sub(prevNetAt).Seconds() > 0 {
		elapsed := now.Sub(prevNetAt).Seconds()
		prevMap := map[string]collectors.NetworkInfo{}
		for _, n := range prevNet {
			prevMap[n.Interface] = n
		}
		for i, n := range netInfos {
			if p, ok := prevMap[n.Interface]; ok {
				netInfos[i].SendRate = float64(n.BytesSent-p.BytesSent) / elapsed
				netInfos[i].RecvRate = float64(n.BytesRecv-p.BytesRecv) / elapsed
			}
		}
	}
	prevNet = netInfos
	prevNetAt = now
	netMu.Unlock()

	errs := map[string]string{}
	if cpuErr != nil { errs["cpu"] = cpuErr.Error() }
	if ramErr != nil { errs["ram"] = ramErr.Error() }
	if diskErr != nil { errs["disk"] = diskErr.Error() }
	if netErr != nil { errs["network"] = netErr.Error() }
	if upErr != nil { errs["uptime"] = upErr.Error() }
	if procErr != nil { errs["processes"] = procErr.Error() }

	c.JSON(http.StatusOK, gin.H{
		"cpu":       cpuInfo,
		"ram":       ramInfo,
		"disks":     diskInfos,
		"network":   netInfos,
		"uptime":    uptimeInfo,
		"processes": processes,
		"errors":    errs,
	})
}

func GetServices(c *gin.Context) {
	var wg sync.WaitGroup
	var (
		containers []collectors.ContainerInfo
		units      []collectors.SystemdUnit
		health     []collectors.HealthResult
		dockerErr  error
		systemdErr error
	)

	wg.Add(3)
	go func() { defer wg.Done(); containers, dockerErr = collectors.GetDockerContainers() }()
	go func() { defer wg.Done(); units, systemdErr = collectors.GetSystemdUnits() }()
	go func() { defer wg.Done(); health = collectors.CheckHealthEndpoints() }()
	wg.Wait()

	errs := map[string]string{}
	if dockerErr != nil {
		errs["docker"] = dockerErr.Error()
	}
	if systemdErr != nil {
		errs["systemd"] = systemdErr.Error()
	}

	c.JSON(http.StatusOK, gin.H{
		"containers": containers,
		"systemd":    units,
		"health":     health,
		"errors":     errs,
	})
}
