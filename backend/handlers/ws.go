package handlers

import (
	"log"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"

	"monitor-server/collectors"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
	"github.com/gorilla/websocket"
)

var upgrader = websocket.Upgrader{
	CheckOrigin: func(r *http.Request) bool { return true },
}

var jwtSecretWS = []byte(os.Getenv("JWT_SECRET"))

const (
	wsMetricsInterval  = 2 * time.Second
	wsServicesInterval = 30 * time.Second
)

type wsMessage struct {
	Type string `json:"type"`
	Data any    `json:"data"`
}

func WS(c *gin.Context) {
	// Auth via query param (WS Upgrade can't send custom headers)
	tokenStr := c.Query("token")
	if tokenStr == "" {
		// fallback: Bearer header (works in some clients)
		h := c.GetHeader("Authorization")
		tokenStr = strings.TrimPrefix(h, "Bearer ")
	}
	if tokenStr == "" {
		c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": "missing token"})
		return
	}

	// lazy-load secret (env may not be set at package init in tests)
	if len(jwtSecretWS) == 0 {
		jwtSecretWS = []byte(os.Getenv("JWT_SECRET"))
	}

	tok, err := jwt.Parse(tokenStr, func(t *jwt.Token) (interface{}, error) {
		if _, ok := t.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, jwt.ErrSignatureInvalid
		}
		return jwtSecretWS, nil
	})
	if err != nil || !tok.Valid {
		c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": "invalid token"})
		return
	}

	conn, err := upgrader.Upgrade(c.Writer, c.Request, nil)
	if err != nil {
		log.Printf("ws upgrade error: %v", err)
		return
	}
	defer conn.Close()

	log.Printf("ws client connected: %s", c.ClientIP())

	var mu sync.Mutex
	write := func(msg wsMessage) bool {
		mu.Lock()
		defer mu.Unlock()
		if err := conn.WriteJSON(msg); err != nil {
			return false
		}
		return true
	}

	// listen for close frames from client
	done := make(chan struct{})
	go func() {
		defer close(done)
		for {
			if _, _, err := conn.ReadMessage(); err != nil {
				return
			}
		}
	}()

	metricsTick := time.NewTicker(wsMetricsInterval)
	servicesTick := time.NewTicker(wsServicesInterval)
	defer metricsTick.Stop()
	defer servicesTick.Stop()

	// send both immediately on connect
	if !write(wsMessage{Type: "metrics", Data: collectMetrics()}) {
		return
	}
	if !write(wsMessage{Type: "services", Data: collectServices()}) {
		return
	}

	for {
		select {
		case <-done:
			log.Printf("ws client disconnected: %s", c.ClientIP())
			return
		case <-metricsTick.C:
			if !write(wsMessage{Type: "metrics", Data: collectMetrics()}) {
				return
			}
		case <-servicesTick.C:
			if !write(wsMessage{Type: "services", Data: collectServices()}) {
				return
			}
		}
	}
}

// collectMetrics reuses the same logic as GetMetrics (including rate calc)
func collectMetrics() gin.H {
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

	return gin.H{
		"cpu":       cpuInfo,
		"ram":       ramInfo,
		"disks":     diskInfos,
		"network":   netInfos,
		"uptime":    uptimeInfo,
		"processes": processes,
		"errors":    errs,
	}
}

func collectServices() gin.H {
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
	if dockerErr != nil { errs["docker"] = dockerErr.Error() }
	if systemdErr != nil { errs["systemd"] = systemdErr.Error() }

	return gin.H{
		"containers": containers,
		"systemd":    units,
		"health":     health,
		"errors":     errs,
	}
}
