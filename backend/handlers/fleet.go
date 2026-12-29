package handlers

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"github.com/gin-gonic/gin"
	"log"
	"monitor-server/agent"
	"monitor-server/beszel"
	"monitor-server/collectors"
	"monitor-server/config"
	"monitor-server/notifications"
	"monitor-server/power"
	"net/http"
	"os"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

var validID = regexp.MustCompile(`^[a-zA-Z0-9_-]+$`)

type machine struct {
	LocalIPs                                     []string `json:",omitempty"`
	Sections                                     []string `json:",omitempty"`
	ID, Key, Name, Kind, Cluster, Parent, Status string
	Updated, Seen                                int64
	Resource                                     *resource
	Report                                       *agent.Report `json:",omitempty"`
	Agent                                        string
	Values                                       map[string]float64
}
type fleet struct {
	mu               sync.RWMutex
	h                *history
	nodes            map[string]machine
	clusters         map[string]clusterView
	tokens           map[[32]byte]string
	expected, agents map[string]bool
	alerts           []notifications.Observation
	dbError          string
}

func StartFleet(ctx context.Context, r *gin.Engine, protected *gin.RouterGroup) error {
	if e := os.MkdirAll("data", 0700); e != nil {
		return e
	}
	f := &fleet{alerts: []notifications.Observation{}, nodes: map[string]machine{}, clusters: map[string]clusterView{}, tokens: map[[32]byte]string{}, expected: map[string]bool{}, agents: map[string]bool{}}
	clients := []*pveClient{}
	for _, c := range config.C.Clusters {
		if _, ok := f.clusters[c.ID]; ok || !validID.MatchString(c.ID) || c.ID == "linux" {
			return fmt.Errorf("invalid cluster ID %q", c.ID)
		}
		p, e := newPVE(c)
		if e != nil {
			return e
		}
		clients = append(clients, p)
		f.clusters[c.ID] = clusterView{Error: "waiting"}
	}
	for _, id := range config.C.Expected {
		f.expected[id] = true
	}
	for _, a := range config.C.Agents {
		parts := strings.Split(a.ID, ".")
		token := os.Getenv(a.TokenEnv)
		key := sha256.Sum256([]byte(token))
		if len(token) < 32 || f.tokens[key] != "" || f.agents[a.ID] {
			return fmt.Errorf("invalid or duplicate credential for %s", a.ID)
		}
		if len(parts) == 2 && parts[0] == "linux" && validID.MatchString(parts[1]) {
			f.nodes[a.ID] = machine{ID: a.ID, Key: a.ID, Kind: "linux", Name: parts[1], Status: "waiting"}
		} else {
			_, ok := f.clusters[parts[0]]
			if !ok || len(parts) != 3 || !validID.MatchString(parts[2]) || (parts[1] != "node" && parts[1] != "qemu" && parts[1] != "lxc") {
				return fmt.Errorf("invalid agent target %s", a.ID)
			}
		}
		f.tokens[key] = a.ID
		f.agents[a.ID] = true
	}
	h, e := openHistory("data/fleet.sqlite")
	if e != nil {
		return e
	}
	checks, err := openHealthStore(h.db, config.C.HealthEndpoints)
	if err != nil {
		h.db.Close()
		return err
	}
	if err = initSettings(h.db, "data/notifications.json", protected); err != nil {
		h.db.Close()
		return fmt.Errorf("initialize settings: %w", err)
	}
	if err = power.Start(ctx, h.db, protected); err != nil {
		h.db.Close()
		return fmt.Errorf("initialize power monitoring: %w", err)
	}
	source, err := beszel.Open(h.db, protected)
	if err != nil {
		h.db.Close()
		return err
	}
	go source.Run(ctx, func(beszel.View) {})
	go notificationLoop()
	checks.register(protected)
	healthTargets = checks.active
	f.h = h
	r.GET("/ws", f.WS)
	r.POST("/api/agent/report", f.ingest)
	for _, path := range []string{"overview", "overview/containers", "overview/storage", "nodes", "clusters", "alerts", "nodes/:id", "nodes/:id/:section"} {
		protected.GET("/"+path, f.get)
	}
	for _, p := range clients {
		go f.poll(ctx, p)
	}
	go f.collect(ctx)
	return nil
}
func (f *fleet) ingest(c *gin.Context) {
	token, ok := strings.CutPrefix(c.GetHeader("Authorization"), "Bearer ")
	id := f.tokens[sha256.Sum256([]byte(token))]
	if !ok || id == "" {
		c.AbortWithStatus(401)
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 8<<20)
	var report agent.Report
	if json.NewDecoder(c.Request.Body).Decode(&report) != nil || report.Host.Hostname == "" || len(report.Connections) > 50000 {
		c.AbortWithStatus(400)
		return
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	n, ok := f.nodes[id]
	if !ok {
		c.AbortWithStatus(409)
		return
	}
	now := time.Now().Unix()
	if now-n.Seen < 2 {
		c.AbortWithStatus(429)
		return
	}
	if len(report.Checks) > 4096 || len(report.Disks) > 1024 || len(report.Ports) > 50000 {
		c.AbortWithStatus(400)
		return
	}
	for _, s := range report.Connections {
		if len(s.State) > 32 || len(s.Local) > 128 || len(s.Remote) > 128 {
			c.AbortWithStatus(400)
			return
		}
	}
	n.Seen = now
	n.Report = &report
	if n.Cluster == "" {
		n.Name = report.Host.Hostname
		n.Status = "online"
		n.Updated = now
	}
	f.nodes[id] = n
	c.Status(204)
}
func (f *fleet) snapshot() ([]machine, map[string]clusterView, []notifications.Observation, string) {
	f.mu.RLock()
	defer f.mu.RUnlock()
	clusters := map[string]clusterView{}
	for k, v := range f.clusters {
		clusters[k] = v
	}
	nodes := []machine{}
	now := time.Now().Unix()
	for _, n := range f.nodes {
		n.Values = map[string]float64{}
		if n.Cluster != "" && (clusters[n.Cluster].Error != "" || now-n.Updated > 20) {
			n.Status = "stale"
		}
		if f.agents[n.ID] {
			n.Agent = "connected"
			if now-n.Seen > 20 {
				n.Agent = "disconnected"
				if n.Cluster == "" {
					n.Status = "offline"
				}
				n.Report = nil
			}
		}
		if n.Status == "offline" || n.Status == "stopped" {
			n.Report = nil
		}
		if r := n.Resource; r != nil && (n.Status == "running" || n.Status == "online") {
			if r.CPU != nil {
				n.Values["CPU"] = *r.CPU * 100
			}
			if r.MaxMem > 0 {
				n.Values["RAM"] = 100 * float64(r.Mem) / float64(r.MaxMem)
			}
			if r.MaxDisk > 0 && r.Type != "qemu" {
				n.Values["Disk"] = 100 * float64(r.Disk) / float64(r.MaxDisk)
			}
			n.Values["RX bytes"] = float64(r.NetIn)
			n.Values["TX bytes"] = float64(r.NetOut)
			n.Values["Read bytes"] = float64(r.DiskRead)
			n.Values["Write bytes"] = float64(r.DiskWrite)
		}
		if r := n.Report; r != nil {
			if r.Errors["cpu"] == "" && r.CPU.Cores > 0 {
				n.Values["CPU"] = r.CPU.UsagePercent
			}
			if r.Errors["ram"] == "" && r.RAM.Total > 0 {
				n.Values["RAM"] = r.RAM.UsedPercent
			}
			for _, d := range r.Disks {
				n.Values["Disk "+d.Path] = d.UsedPercent
			}
			if r.Swap.Total > 0 && r.Errors["swap"] == "" {
				n.Values["Swap"] = r.Swap.UsedPercent
			}
			if r.Temperature.Available {
				n.Values["Temperature °C"] = r.Temperature.Celsius
			}
			if r.Errors["load"] == "" {
				n.Values["Load 1m"] = r.Load.Load1
			}
			pods, hasPods := r.Extra["podman"].([]any)
			if hasPods || r.Containers != nil && r.Errors["docker"] == "" {
				n.Values["Containers"] = float64(len(pods))
				if r.Errors["docker"] == "" {
					n.Values["Containers"] += float64(len(r.Containers))
				}
			}
			if r.Ports != nil && r.Errors["ports"] == "" {
				n.Values["Ports"] = float64(len(r.Ports))
			}
			if r.Services != nil {
				n.Values["Failed services"] = 0
				for _, svc := range r.Services {
					if svc.ActiveState == "failed" {
						n.Values["Failed services"]++
					}
				}
			}
			for _, k := range []string{"network", "block IO"} {
				rows, _ := r.Extra[k].([]any)
				for _, row := range rows {
					m, _ := row.(map[string]any)
					label, _ := m["interface"].(string)
					if label == "" {
						label, _ = m["device"].(string)
					}
					if label == "" || len(label) > 64 {
						continue
					}
					for _, field := range []string{"in B/s", "out B/s", "read B/s", "write B/s", "IOPS", "latency ms", "util %"} {
						if v, ok := m[field].(float64); ok && len(n.Values) < 256 {
							n.Values[label+" "+field] = v
						}
					}
				}
			}
			if r.Connections != nil && r.Errors["ports"] == "" {
				for _, state := range []string{"ESTABLISHED", "TIME_WAIT", "CLOSE_WAIT", "CONNECTED"} {
					n.Values["Connections "+state] = 0
				}
				n.Values["Connections"] = float64(len(r.Connections))
				for _, s := range r.Connections {
					n.Values["Connections "+s.State]++
				}
			}
		}
		nodes = append(nodes, n)
	}
	sort.Slice(nodes, func(i, j int) bool { return nodes[i].ID < nodes[j].ID })
	return nodes, clusters, f.alerts, f.dbError
}
func (f *fleet) get(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	nodes, clusters, alerts, dbErr := f.snapshot()
	switch c.FullPath() {
	case "/api/overview/containers", "/api/overview/storage":
		f.inventory(c, nodes, clusters)
		return
	case "/api/alerts":
		c.JSON(200, alerts)
		return
	case "/api/clusters":
		c.JSON(200, clusters)
		return
	case "/api/nodes", "/api/overview":
		for i := range nodes {
			n := &nodes[i]
			if r := n.Report; r != nil && c.FullPath() == "/api/nodes" {
				n.LocalIPs = r.Host.LocalIPs
				for _, section := range []struct {
					name string
					ok   bool
				}{
					{"CPU", r.Errors["cpu"] == "" && r.CPU.Cores > 0},
					{"Memory", r.Errors["ram"] == "" && r.RAM.Total > 0},
					{"Disks", len(r.Disks) > 0 || r.Extra["devices"] != nil},
					{"Network", r.Extra["network"] != nil || r.Extra["interfaces"] != nil},
					{"Ports", r.Ports != nil || r.Connections != nil},
					{"Containers", r.Containers != nil || r.Extra["podman"] != nil},
					{"Processes", len(r.Processes) > 0},
					{"Services", r.Services != nil},
				} {
					if section.ok {
						n.Sections = append(n.Sections, section.name)
					}
				}
			}
			nodes[i].Report = nil
		}
		if c.FullPath() == "/api/nodes" {
			c.JSON(200, nodes)
		} else {
			c.JSON(200, gin.H{"nodes": nodes, "clusters": clusters, "alerts": alerts, "error": dbErr})
		}
		return
	}
	for _, n := range nodes {
		if n.ID != c.Param("id") {
			continue
		}
		var data any
		var err error
		switch c.Param("section") {
		case "", "metrics":
			data = n
		case "history":
			hours, _ := strconv.Atoi(c.Query("hours"))
			if hours != 1 && hours != 6 && hours != 24 && hours != 168 {
				hours = 24
			}
			data, err = f.h.points(n.Key, time.Now().Unix()-int64(hours*3600))
		case "connections":
			page, _ := strconv.Atoi(c.Query("page"))
			if page < 0 || page > 100000 {
				c.AbortWithStatus(400)
				return
			}
			data, err = f.h.sessions(n.Key, page*100, c.Query("q"))
		case "disks", "containers", "ports":
			if n.Report == nil {
				data = nil
			} else {
				switch c.Param("section") {
				case "disks":
					data = n.Report.Disks
				case "containers":
					data = n.Report.Containers
				case "ports":
					data = n.Report.Ports
				}
			}
		default:
			c.AbortWithStatus(404)
			return
		}
		if err != nil {
			c.AbortWithStatus(503)
		} else {
			c.JSON(200, data)
		}
		return
	}
	c.AbortWithStatus(404)
}
func (f *fleet) local() {
	m, s := GetCachedMetrics(), GetCachedServices()
	if m == nil {
		return
	}
	var r agent.Report
	// Reuse the existing immutable cache without starting a second CPU sampler.
	r.Host, _ = m["host"].(collectors.HostInfo)
	r.CPU, _ = m["cpu"].(collectors.CPUInfo)
	r.RAM, _ = m["ram"].(collectors.RAMInfo)
	r.Errors = map[string]string{}
	for _, source := range []gin.H{m, s} {
		errs, _ := source["errors"].(map[string]string)
		for k := range errs {
			r.Errors[k] = "unavailable"
		}
	}
	r.Network, _ = m["network"].([]collectors.NetworkInfo)
	r.DiskHealth, _ = m["disk_health"].(*agent.DiskHealth)
	r.Disks, _ = m["disks"].([]collectors.DiskInfo)
	r.Processes, _ = m["processes"].([]collectors.ProcessInfo)
	r.Load, _ = m["load"].(collectors.LoadAvgInfo)
	r.Swap, _ = m["swap"].(collectors.SwapInfo)
	r.Uptime, _ = m["uptime"].(collectors.UptimeInfo)
	r.Temperature, _ = m["cpu_temp"].(collectors.CPUTempInfo)
	r.Containers, _ = s["containers"].([]collectors.ContainerInfo)
	r.Services, _ = s["systemd"].([]collectors.SystemdUnit)
	r.Extra = map[string]any{"network": m["network"], "service errors": r.Errors}
	// Match agent reports without duplicating the array in the CPU summary.
	if len(r.CPU.PerCore) > 0 {
		r.Extra["cores"] = r.CPU.PerCore
		r.CPU.PerCore = nil
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	f.nodes["local"] = machine{ID: "local", Key: "local", Kind: "backend", Name: r.Host.Hostname, Status: "online", Updated: time.Now().Unix(), Report: &r}
}
func (f *fleet) collect(ctx context.Context) {
	defer f.h.db.Close()
	tick := time.NewTicker(5 * time.Second)
	defer tick.Stop()
	clean := time.NewTicker(time.Hour)
	defer clean.Stop()
	samples := make(chan []notifications.Observation, 1)
	go publishFleet(ctx, samples)
	baseline := map[string]string{}
	certs := map[string]bool{}
	go checkCerts(ctx, f, certs)
	for {
		f.local()
		nodes, clusters, _, _ := f.snapshot()
		now := time.Now()
		dbErr := ""
		activeIDs := map[string]bool{}
		for _, n := range nodes {
			activeIDs[n.Key] = true
		}
		for k := range f.h.minutes {
			if !activeIDs[k] {
				delete(f.h.minutes, k)
				delete(f.h.live, k)
				delete(baseline, k)
			}
		}
		for _, n := range nodes {
			if len(n.Values) == 0 {
				delete(f.h.live, n.Key)
				continue
			}
			var sockets []agent.Socket
			if n.Report != nil && n.Report.Errors["ports"] == "" {
				sockets = n.Report.Connections
			}
			if sockets == nil {
				delete(f.h.live, n.Key)
			}
			if e := f.h.sample(n.Key, now.Unix(), n.Values, sockets); e != nil {
				log.Print(e)
				dbErr = "History write failed"
			}
		}
		s, _ := notificationStore.Snapshot()
		checks := f.observe(nodes, clusters, s, baseline, certs)
		active := []notifications.Observation{}
		for _, o := range checks {
			if o.Threshold > 0 && o.Value >= o.Threshold {
				active = append(active, o)
			}
		}
		for _, o := range resourceObservations(GetCachedMetrics(), s) {
			if o.Threshold > 0 && o.Value >= o.Threshold {
				o.Label = "local " + o.Label
				active = append(active, o)
			}
		}
		f.mu.Lock()
		f.alerts = active
		f.dbError = dbErr
		f.mu.Unlock()
		select {
		case samples <- checks:
		default:
		}
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
		case <-clean.C:
			if e := f.h.cleanup(time.Now().Unix()); e != nil {
				log.Print(e)
			}
		}
	}
}

func publishFleet(ctx context.Context, samples <-chan []notifications.Observation) {
	var engine notifications.Engine
	var version uint64
	var retry time.Time
	for {
		select {
		case <-ctx.Done():
			return
		case checks := <-samples:
			s, v := notificationStore.Snapshot()
			if v != version {
				engine = notifications.Engine{}
				version = v
				retry = time.Time{}
			}
			now := time.Now()
			if !s.Enabled || now.Before(retry) {
				continue
			}
			for _, notice := range engine.Evaluate(now, s, checks) {
				err := notifications.Publish(ctx, s, notice.Title, notice.Message, notice.Recovery)
				recordDelivery(err)
				if err != nil {
					retry = now.Add(time.Minute)
					break
				}
				engine.Delivered(notice, now)
			}
		}
	}
}
