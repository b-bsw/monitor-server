package handlers

import (
	"context"
	"os"
	"regexp"
	"sort"
	"strconv"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"monitor-server/beszel"
	"monitor-server/collectors"
	"monitor-server/config"
	"monitor-server/notifications"
	"monitor-server/power"
)

var validID = regexp.MustCompile(`^[a-zA-Z0-9_-]+$`)
var suffix = regexp.MustCompile(`(?i)-(Host|VM[0-9]+|CT[0-9]+)$`)
var servicesChanged = make(chan struct{}, 1)

type machine struct {
	Hardware                      *beszel.Hardware `json:",omitempty"`
	UptimeSeconds                 *uint64
	Local                         *localMetrics `json:",omitempty"`
	ID, Name, Kind, Status, State string
	Updated                       int64
	Source                        string
	statusAt                      time.Time
	statusTTL, resourceTTL        int64
	Values                        map[string]float64
	Docker                        beszel.Docker
	Temperatures                  map[string]*float64
}
type overview struct {
	Nodes      []machine                   `json:"nodes"`
	Primary    string                      `json:"primary"`
	Configured bool                        `json:"configured"`
	Last       int64                       `json:"last_success"`
	LiveSource string                      `json:"live_source,omitempty"`
	LiveLast   int64                       `json:"live_last_success,omitempty"`
	LiveError  string                      `json:"live_error,omitempty"`
	Error      string                      `json:"error"`
	Health     []collectors.HealthResult   `json:"health"`
	Alerts     []notifications.Observation `json:"alerts"`
}
type fleet struct {
	local    *machine
	samples  chan []notifications.Observation
	source   *beszel.Service
	h        *history
	mu       sync.RWMutex
	health   []collectors.HealthResult
	dbError  string
	recorded map[string]int64 // Only accessed by the serialized Beszel callback.
}

func StartFleet(ctx context.Context, r *gin.Engine, api *gin.RouterGroup) error {
	if err := os.MkdirAll("data", 0700); err != nil {
		return err
	}
	h, err := openHistory("data/fleet.sqlite")
	if err != nil {
		return err
	}
	checks, err := openHealthStore(h.db, config.C.HealthEndpoints)
	if err != nil {
		h.db.Close()
		return err
	}
	if err = initSettings(h.db, "data/notifications.json", api); err != nil {
		h.db.Close()
		return err
	}
	source, err := beszel.Open(h.db, api)
	if err != nil {
		h.db.Close()
		return err
	}
	if err = power.Start(ctx, h.db, api); err != nil {
		h.db.Close()
		return err
	}
	f := &fleet{h: h, source: source}
	checks.register(api)
	r.GET("/ws", f.WS)
	for _, path := range []string{"overview", "overview/containers", "overview/storage", "nodes", "alerts", "nodes/:id", "nodes/:id/:section"} {
		api.GET("/"+path, f.get)
	}
	f.samples = make(chan []notifications.Observation, 1)
	go publishFleet(ctx, f.samples)
	go f.background(ctx, checks)
	go f.localLoop(ctx)
	go source.Run(ctx, f.record)
	return nil
}

func (f *fleet) background(ctx context.Context, checks *healthStore) {
	clean := time.NewTicker(time.Hour)
	defer clean.Stop()
	for {
		results := collectors.CheckHealthEndpoints(checks.active())
		f.mu.Lock()
		f.health = results
		f.mu.Unlock()
		select {
		case <-ctx.Done():
			return
		case <-time.After(5 * time.Second):
		case <-servicesChanged:
		case <-clean.C:
			if f.h.cleanup(time.Now().Unix()) != nil {
				f.mu.Lock()
				f.dbError = "History cleanup failed"
				f.mu.Unlock()
			}
		}
	}
}

func kind(name string) string {
	match := suffix.FindString(name)
	if match == "" {
		return "Linux"
	}
	switch match[1] {
	case 'C', 'c':
		return "LXC"
	case 'V', 'v':
		return "VM"
	}
	return "Host"
}
func machines(s beszel.Snapshot, now time.Time) []machine {
	nodes := make([]machine, 0, len(s.Systems))
	valid := func(state string, t time.Time) bool {
		return (state == "fresh" || state == "partial") && !t.IsZero() && now.Sub(t).Abs() <= time.Duration(s.TTL)*time.Second
	}
	// Resolve physical sensors within this response, before mixing live and
	// snapshot machines. A guest's own sample time cannot refresh its host.
	hosts := make(map[string]*beszel.System)
	for i := range s.Systems {
		r := &s.Systems[i]
		if r.Processor != nil && r.Processor.TemperatureScope == "host" &&
			(r.Processor.TemperatureHostID == "" || r.Processor.TemperatureHostID == r.ID) &&
			r.Status == "up" && valid(r.State, r.Sampled) {
			hosts[r.ID] = r
		}
	}
	for _, r := range s.Systems {
		n := machine{ID: "beszel." + r.ID, Name: r.Name, Kind: kind(r.Name), Status: r.Status, State: r.State, Values: map[string]float64{}, Docker: r.Docker}
		n.resourceTTL, n.statusTTL, n.statusAt = s.TTL, s.TTL, s.Generated
		n.Source = "snapshot"
		if !s.Generated.IsZero() && now.Sub(s.Generated).Abs() > time.Duration(s.TTL)*time.Second {
			n.Status = ""
		}
		if !r.Sampled.IsZero() {
			n.Updated = r.Sampled.Unix()
		}
		if !valid(r.State, r.Sampled) {
			if n.State != "missing" {
				n.State = "stale"
			}
		} else if n.Status == "up" {
			n.UptimeSeconds = r.UptimeSeconds
			n.Hardware = r.Details(now)
			if r.Processor != nil && r.Processor.TemperatureScope == "pve_host" {
				cpu := n.Hardware.CPUDetails
				if host := hosts[cpu.TemperatureHostID]; host != nil {
					cpu.TemperatureHostName = host.Name
					cpu.TemperatureSampled = host.Sampled
				} else {
					cpu.Temperature, cpu.Temperatures = nil, nil
				}
			}
			for k, v := range map[string]*float64{
				"CPU": r.CPUUsage(),
				"RAM": r.RAM.Percent, "RAM used bytes": r.RAM.Used, "RAM total bytes": r.RAM.Total,
				"Disk": r.Disk.Percent, "Disk used GiB": r.Disk.Used, "Disk total GiB": r.Disk.Total,
				"RX B/s": r.Network.RX, "TX B/s": r.Network.TX,
			} {
				if v != nil {
					n.Values[k] = *v
				}
			}
			n.Temperatures = r.Temperatures
			for k, v := range n.Temperatures {
				if v != nil {
					n.Values[k+" °C"] = *v
				}
			}
		}
		if n.Status != "up" || !valid(n.Docker.State, n.Docker.Sampled) || n.Docker.Containers == nil {
			n.Docker.Containers = nil
			if n.Docker.State == "fresh" || n.Docker.State == "partial" {
				n.Docker.State = "stale"
			} else if n.Docker.State == "" {
				n.Docker.State = "not_reported"
			}
		}
		if n.Docker.Containers != nil {
			n.Docker.StatusSampled = n.Docker.Sampled
			n.Docker.StatusTTL = s.TTL
			n.Docker.Source = "snapshot"
		}
		if n.State == "stale" || n.State == "missing" {
			n.Source = "stale"
		}
		nodes = append(nodes, n)
	}
	sort.Slice(nodes, func(i, j int) bool { return nodes[i].Name < nodes[j].Name })
	return nodes
}
func (f *fleet) record(v beszel.View) {
	nodes := mergedMachines(v, time.Now())
	settings, _ := notificationStore.Snapshot()
	select {
	case f.samples <- observations(nodes, v.Snapshot, settings):
	default:
	}
	msg := ""
	if f.recorded == nil {
		f.recorded = make(map[string]int64)
	}
	for _, n := range nodes {
		minute := n.Updated / 60
		if len(n.Values) == 0 || minute <= f.recorded[n.ID] {
			continue
		}
		if f.h.sample(n) != nil {
			msg = "History write failed"
		} else {
			f.recorded[n.ID] = minute
		}
	}
	for id, minute := range f.recorded {
		if minute < time.Now().Unix()/60-5 {
			delete(f.recorded, id)
		}
	}
	f.mu.Lock()
	f.dbError = msg
	f.mu.Unlock()
}
func (f *fleet) snapshot() overview {
	v := f.source.Read()
	now := time.Now()
	out := overview{Nodes: mergedMachines(v, now), Configured: v.Enabled, Last: v.Last, Error: v.Error, Alerts: []notifications.Observation{}}
	if v.Enabled {
		out.LiveSource = v.Source(now)
		out.LiveLast = v.LiveLast
		if out.LiveSource == "snapshot" || out.LiveSource == "stale" {
			out.LiveError = v.LiveError
		}
	} else {
		f.mu.RLock()
		n := f.local
		f.mu.RUnlock()
		out.Primary = "local"
		if n != nil {
			out.Last = n.Updated
			if time.Now().Unix()-n.Updated <= localTTL {
				out.Nodes = []machine{*n}
			} else {
				out.Error = "Local readings expired"
			}
		}
		v.Snapshot = beszel.Snapshot{Generated: time.Unix(out.Last, 0), TTL: localTTL}
	}
	settings, _ := notificationStore.Snapshot()
	for _, a := range observations(out.Nodes, v.Snapshot, settings) {
		if a.Threshold > 0 && a.Value >= a.Threshold && time.Since(a.Sample) <= a.MaxGap {
			out.Alerts = append(out.Alerts, a)
		}
	}
	for _, n := range out.Nodes {
		if n.ID == "beszel."+v.Primary {
			out.Primary = n.ID
		}
	}
	f.mu.RLock()
	defer f.mu.RUnlock()
	out.Health = f.health
	if out.Error == "" {
		out.Error = f.dbError
	}
	return out
}
func (f *fleet) get(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	v := f.snapshot()
	switch c.FullPath() {
	case "/api/overview", "/api/overview/containers", "/api/overview/storage":
		c.JSON(200, v)
		return
	case "/api/alerts":
		c.JSON(200, v.Alerts)
		return
	case "/api/nodes":
		c.JSON(200, v.Nodes)
		return
	}
	for _, n := range v.Nodes {
		if n.ID != c.Param("id") {
			continue
		}
		switch c.Param("section") {
		case "", "metrics":
			c.JSON(200, n)
		case "containers":
			c.JSON(200, n.Docker)
		case "history":
			hours, _ := strconv.Atoi(c.Query("hours"))
			if hours != 1 && hours != 6 && hours != 24 && hours != 168 {
				hours = 24
			}
			data, err := f.h.points(n.ID, time.Now().Unix()-int64(hours*3600))
			if err != nil {
				c.AbortWithStatus(503)
				return
			}
			c.JSON(200, data)
		default:
			c.AbortWithStatus(404)
		}
		return
	}
	c.AbortWithStatus(404)
}
