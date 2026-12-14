package handlers

import (
	"context"
	"crypto/tls"
	"fmt"
	"github.com/shirou/gopsutil/v4/disk"
	"monitor-server/config"
	"monitor-server/notifications"
	"net"
	"sort"
	"strings"
	"time"
)

func checkCerts(ctx context.Context, f *fleet, results map[string]bool) {
	tick := time.NewTicker(6 * time.Hour)
	defer tick.Stop()
	for {
		for _, addr := range config.C.Certificates {
			d := tls.Dialer{NetDialer: &net.Dialer{Timeout: 5 * time.Second}}
			conn, e := d.DialContext(ctx, "tcp", addr)
			bad := e != nil
			if e == nil {
				bad = time.Until(conn.(*tls.Conn).ConnectionState().PeerCertificates[0].NotAfter) < 14*24*time.Hour
				conn.Close()
			}
			f.mu.Lock()
			results[addr] = bad
			f.mu.Unlock()
		}
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
		}
	}
}
func (f *fleet) observe(nodes []machine, clusters map[string]clusterView, s notifications.Settings, baseline map[string]string, certs map[string]bool) []notifications.Observation {
	out := []notifications.Observation{}
	add := func(k string, v, limit float64) {
		out = append(out, notifications.Observation{Key: k, Label: k, Value: v, Threshold: limit})
	}
	flag := func(k string, b bool) {
		if b {
			add(k, 100, 100)
		} else {
			add(k, 0, 100)
		}
	}
	f.mu.RLock()
	for addr, bad := range certs {
		flag("TLS invalid or expires within 14 days "+addr, bad)
	}
	f.mu.RUnlock()
	if d, err := disk.Usage("data"); err == nil {
		add("History volume", d.UsedPercent, 90)
	}
	down := map[string]bool{}
	for _, n := range nodes {
		if n.Kind == "node" {
			down[n.ID] = n.Status != "online"
		}
	}
	for id, c := range clusters {
		flag(id+" API unavailable", c.Error != "")
		if c.Error != "" {
			continue
		}
		for _, v := range c.Storage {
			if down[id+".node."+v.Node] {
				continue
			}
			key := id + " " + v.Node + " " + v.Storage
			flag(key+" storage unavailable", v.Status != "available" && v.Status != "online")
			if v.MaxDisk > 0 {
				add(key+" storage", 100*float64(v.Disk)/float64(v.MaxDisk), s.Disk)
			}
		}
		rows, _ := c.Details["cluster/status"].([]any)
		for _, row := range rows {
			m, _ := row.(map[string]any)
			if q, ok := m["quorate"].(float64); ok {
				flag(id+" quorum lost", q == 0)
			}
		}
		tasks, _ := c.Details["cluster/tasks"].([]any)
		latest := map[string]float64{}
		failed := map[string]bool{}
		for _, row := range tasks {
			m, _ := row.(map[string]any)
			if m["type"] != "vzdump" {
				continue
			}
			key := fmt.Sprint(m["node"], "/", m["id"])
			end, _ := m["endtime"].(float64)
			if end > latest[key] {
				latest[key] = end
				failed[key] = m["status"] != "OK"
			}
		}
		for k, t := range latest {
			flag(id+" backup failed "+k, failed[k])
			flag(id+" backup older than 48h "+k, time.Now().Unix()-int64(t) > 172800)
		}
	}
	for _, n := range nodes {
		if n.Status == "stale" || n.Kind != "node" && down[n.Cluster+".node."+n.Parent] {
			continue
		}
		prefix := n.Key + " "
		if n.Kind == "node" || f.expected[n.ID] {
			flag(prefix+"offline", n.Status != "online" && n.Status != "running")
		}
		if n.Status == "stopped" || n.Kind == "node" && n.Status == "offline" {
			continue
		}
		if f.agents[n.ID] {
			flag(prefix+"agent disconnected", n.Agent == "disconnected")
		}
		if n.ID == "local" {
			continue
		}
		for k, v := range n.Values {
			switch {
			case k == "CPU":
				add(prefix+k, v, s.CPU)
			case k == "RAM":
				add(prefix+k, v, s.RAM)
			case strings.HasPrefix(k, "Disk"):
				add(prefix+k, v, s.Disk)
			}
		}
		if r := n.Report; r != nil {
			for k, b := range r.Checks {
				flag(prefix+k, b)
			}
			if r.Ports != nil && r.Errors["ports"] == "" {
				ports := []string{}
				for _, p := range r.Ports {
					ports = append(ports, p.Protocol+p.Local)
				}
				sort.Strings(ports)
				sig := strings.Join(ports, ",")
				if _, ok := baseline[n.Key]; !ok {
					baseline[n.Key] = sig
				}
				flag(prefix+"listening ports changed", sig != baseline[n.Key])
			}
		}
	}
	return out
}
