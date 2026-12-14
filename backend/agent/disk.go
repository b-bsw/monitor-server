package agent

import (
	"context"
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/shirou/gopsutil/v4/disk"
)

type DiskHealth struct {
	Devices []Device          `json:"devices"`
	Errors  map[string]string `json:"errors,omitempty"`
}
type Device struct {
	Name        string   `json:"name"`
	Kind        string   `json:"kind"`
	Media       string   `json:"media,omitempty"`
	Model       string   `json:"model,omitempty"`
	Size        uint64   `json:"size,omitempty"`
	Passed      *bool    `json:"passed,omitempty"`
	Temperature *float64 `json:"temperature,omitempty"`
	Hours       *float64 `json:"hours,omitempty"`
	Wear        *float64 `json:"wear,omitempty"`
	Rates       *Rates   `json:"rates,omitempty"`
}
type Rates struct {
	Read     float64 `json:"read"`
	Write    float64 `json:"write"`
	ReadOps  float64 `json:"read_ops"`
	WriteOps float64 `json:"write_ops"`
}
type blockSampler struct {
	last     time.Time
	previous map[string]disk.IOCountersStat
}

func (s *blockSampler) sample(r *Report) {
	current := result[map[string]disk.IOCountersStat](r, "block IO")(disk.IOCounters())
	r.Extra["block IO"], r.blockRates = s.rows(current, time.Now())
}
func (s *blockSampler) rows(current map[string]disk.IOCountersStat, now time.Time) ([]map[string]any, map[string]*Rates) {
	rates := map[string]*Rates{}
	elapsed := now.Sub(s.last).Seconds()
	rows := []map[string]any{}
	for name, v := range current {
		row := map[string]any{"device": name, "read bytes": v.ReadBytes, "write bytes": v.WriteBytes}
		if p, ok := s.previous[name]; ok && elapsed > 0 && v.ReadBytes >= p.ReadBytes && v.WriteBytes >= p.WriteBytes && v.ReadCount >= p.ReadCount && v.WriteCount >= p.WriteCount {
			rate := func(a, b uint64) float64 {
				if a < b {
					return 0
				}
				return float64(a-b) / elapsed
			}
			read, write := rate(v.ReadCount, p.ReadCount), rate(v.WriteCount, p.WriteCount)
			rates[name] = &Rates{Read: rate(v.ReadBytes, p.ReadBytes), Write: rate(v.WriteBytes, p.WriteBytes), ReadOps: read, WriteOps: write}
			row["read B/s"], row["write B/s"] = rates[name].Read, rates[name].Write
			row["read IOPS"], row["write IOPS"], row["IOPS"] = read, write, read+write
			row["util %"] = rate(v.IoTime, p.IoTime) / 10
			if read+write > 0 {
				row["latency ms"] = rate(v.ReadTime+v.WriteTime, p.ReadTime+p.WriteTime) / (read + write)
			}
		}
		rows = append(rows, row)
	}
	s.previous, s.last = current, now
	return rows, rates
}

// Local metrics never wait on optional tools or device reads.
func WatchDisks(ctx context.Context, publish func(*DiskHealth)) {
	var p Probes
	p.start(ctx, map[time.Duration]func(*Report){time.Minute: inventory, 15 * time.Minute: smart})
	var io blockSampler
	tick := time.NewTicker(time.Second)
	defer tick.Stop()
	for {
		r := Report{Extra: map[string]any{}, Errors: map[string]string{}, Checks: map[string]bool{}}
		io.sample(&r)
		p.Merge(&r)
		publish(r.DiskHealth)
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
		}
	}
}

var namespaceName = regexp.MustCompile(`^(nvme[0-9]+)n[0-9]+$`)

func numberAt(m map[string]any, key, field string) *float64 {
	obj, _ := m[key].(map[string]any)
	if n, ok := obj[field].(float64); ok {
		return &n
	}
	return nil
}
func diskSnapshot(r *Report) *DiskHealth {
	out := &DiskHealth{Devices: []Device{}, Errors: map[string]string{}}
	for k, v := range r.Errors {
		if k == "devices" || k == "block IO" || k == "SMART" || strings.HasPrefix(k, "SMART ") {
			out.Errors[k] = v
		}
	}
	seen := map[string]bool{}
	var visit func(any)
	visit = func(list any) {
		items, _ := list.([]any)
		for _, item := range items {
			m, _ := item.(map[string]any)
			name, _ := m["name"].(string)
			kind, _ := m["type"].(string)
			if name == "" || seen[name] {
				continue
			}
			seen[name] = true
			visit(m["children"])
			if kind != "disk" && kind != "part" {
				continue
			}
			d := Device{Name: name, Kind: kind, Rates: r.blockRates[name]}
			switch n := m["size"].(type) {
			case string:
				d.Size, _ = strconv.ParseUint(n, 10, 64)
			case float64:
				d.Size = uint64(n)
			}
			if kind == "disk" {
				d.Model, _ = m["model"].(string)
				key := "SMART /dev/" + name
				if parts := namespaceName.FindStringSubmatch(name); parts != nil {
					d.Media = "NVMe"
					if r.Extra[key] == nil {
						key = "SMART /dev/" + parts[1]
					}
				} else if strings.HasPrefix(name, "vd") || strings.HasPrefix(name, "xvd") || strings.Contains(strings.ToLower(d.Model), "virtual") || strings.Contains(strings.ToLower(d.Model), "qemu") {
					d.Media = "Virtual"
				} else {
					switch fmt.Sprint(m["rota"]) {
					case "true", "1":
						d.Media = "HDD"
					case "false", "0":
						d.Media = "SSD"
					}
				}
				sm, _ := r.Extra[key].(map[string]any)
				if d.Model == "" {
					d.Model, _ = sm["model_name"].(string)
				}
				if failed, ok := r.Checks[key+" failed"]; ok {
					passed := !failed
					d.Passed = &passed
				}
				d.Temperature = numberAt(sm, "temperature", "current")
				d.Hours = numberAt(sm, "power_on_time", "hours")
				d.Wear = numberAt(sm, "nvme_smart_health_information_log", "percentage_used")
			}
			out.Devices = append(out.Devices, d)
		}
	}
	inventory, _ := r.Extra["devices"].(map[string]any)
	visit(inventory["blockdevices"])
	return out
}
