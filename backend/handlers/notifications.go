package handlers

import (
	"context"
	"errors"
	"fmt"
	"github.com/gin-gonic/gin"
	"monitor-server/collectors"
	"monitor-server/notifications"
	"net/http"
	"sync"
	"time"
)

var notificationStore *notifications.Store
var notificationSamples = make(chan gin.H, 1)
var delivery = struct {
	sync.RWMutex
	LastSuccess *time.Time
	LastError   string
}{}

func notificationView() gin.H {
	s, version := notificationStore.Snapshot()
	hasToken := s.Token != ""
	s.Token = ""
	delivery.RLock()
	defer delivery.RUnlock()
	return gin.H{"version": version, "settings": s, "has_token": hasToken, "last_success": delivery.LastSuccess, "last_error": delivery.LastError}
}
func GetNotifications(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	c.JSON(200, notificationView())
}
func SaveNotifications(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	var body struct {
		Version *uint64 `json:"version"`
		notifications.Settings
		Token *string `json:"token"`
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 16384)
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(400, gin.H{"error": "invalid notification settings"})
		return
	}
	if err := notificationStore.Save(body.Settings, body.Token, body.Version); err != nil {
		status := 400
		if errors.Is(err, notifications.ErrConflict) {
			status = 409
		} else if errors.Is(err, notifications.ErrPersist) {
			status = 500
		}
		c.JSON(status, gin.H{"error": err.Error()})
		return
	}
	c.JSON(200, notificationView())
}
func recordDelivery(err error) {
	delivery.Lock()
	defer delivery.Unlock()
	if err != nil {
		delivery.LastError = err.Error()
	} else {
		now := time.Now()
		delivery.LastSuccess = &now
		delivery.LastError = ""
	}
}
func TestNotification(c *gin.Context) {
	s, _ := notificationStore.Snapshot()
	if err := s.Validate(); err != nil {
		c.JSON(400, gin.H{"error": "save a valid ntfy destination first"})
		return
	}
	err := notifications.Publish(c.Request.Context(), s, "Monitor test notification", "Your server can send notifications to this topic. Resource alerts run even when the dashboard is closed.", true)
	recordDelivery(err)
	if err != nil {
		c.JSON(502, gin.H{"error": err.Error()})
		return
	}
	c.JSON(200, gin.H{"ok": true})
}
func notificationLoop() {
	var engine notifications.Engine
	var version uint64
	var retryAfter time.Time
	for m := range notificationSamples {
		s, v := notificationStore.Snapshot()
		if v != version || !s.Enabled {
			engine = notifications.Engine{}
			version = v
			retryAfter = time.Time{}
		}
		if !s.Enabled || time.Now().Before(retryAfter) {
			continue
		}
		host, _ := m["host"].(collectors.HostInfo)
		now := time.Now()
		for _, n := range engine.Evaluate(now, s, resourceObservations(m, s)) {
			err := notifications.Publish(context.Background(), s, n.Title, host.Hostname+"\n"+n.Message, n.Recovery)
			recordDelivery(err)
			if err != nil {
				retryAfter = time.Now().Add(time.Minute)
				break
			}
			engine.Delivered(n, now)
		}
	}
}
func resourceObservations(m gin.H, s notifications.Settings) []notifications.Observation {
	result := []notifications.Observation{}
	errs, _ := m["errors"].(map[string]string)
	add := func(key, label string, value, threshold float64) {
		result = append(result, notifications.Observation{Key: key, Label: label, Value: value, Threshold: threshold})
	}
	cpu, cpuOK := m["cpu"].(collectors.CPUInfo)
	if cpuOK && errs["cpu"] == "" {
		add("cpu", "CPU", cpu.UsagePercent, s.CPU)
	}
	if ram, ok := m["ram"].(collectors.RAMInfo); ok && errs["ram"] == "" {
		add("ram", "RAM", ram.UsedPercent, s.RAM)
	}
	if disks, ok := m["disks"].([]collectors.DiskInfo); ok && errs["disk"] == "" {
		for _, d := range disks {
			add("disk:"+d.Path, "Storage "+d.Path, d.UsedPercent, s.Disk)
		}
	}
	if load, ok := m["load"].(collectors.LoadAvgInfo); ok && errs["load"] == "" && cpuOK && cpu.Cores > 0 {
		add("load", "Load / CPU capacity", load.Load1/float64(cpu.Cores)*100, s.Load)
	}
	if processes, ok := m["alert_processes"].([]collectors.ProcessInfo); ok && errs["processes"] == "" {
		for _, p := range processes {
			key := fmt.Sprintf("process:%d:%d", p.PID, p.CreatedAt)
			label := fmt.Sprintf("%s (PID %d)", p.Name, p.PID)
			if p.CPUValid {
				add(key+":cpu", label+" CPU", p.CPU, s.ProcessCPU)
			}
			if p.MemValid {
				add(key+":ram", label+" RAM", float64(p.MemPct), s.ProcessRAM)
			}
		}
	}
	return result
}
func queueNotificationSample(m gin.H, processes []collectors.ProcessInfo) {
	sample := gin.H{}
	for k, v := range m {
		sample[k] = v
	}
	sample["alert_processes"] = processes
	select {
	case notificationSamples <- sample:
	default:
	}
}
