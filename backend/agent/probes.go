package agent

import (
	"context"
	"encoding/json"
	"errors"
	"monitor-server/collectors"
	"os"
	"os/exec"
	"strings"
	"sync"
	"time"
)

type Probes struct {
	mu       sync.Mutex
	parts    map[time.Duration]Report
	previous map[string]dockerSample
}

func (p *Probes) Start(ctx context.Context) {
	p.start(ctx, map[time.Duration]func(*Report){5 * time.Second: p.services, time.Minute: storage, 15 * time.Minute: smart, 6 * time.Hour: updates})
}
func (p *Probes) start(ctx context.Context, jobs map[time.Duration]func(*Report)) {
	p.parts = map[time.Duration]Report{}
	p.previous = map[string]dockerSample{}
	for d, fn := range jobs {
		go func() {
			tick := time.NewTicker(d)
			defer tick.Stop()
			for {
				r := Report{Extra: map[string]any{}, Errors: map[string]string{}, Checks: map[string]bool{}}
				fn(&r)
				p.mu.Lock()
				p.parts[d] = r
				p.mu.Unlock()
				select {
				case <-ctx.Done():
					return
				case <-tick.C:
				}
			}
		}()
	}
}
func (p *Probes) Merge(r *Report) {
	p.mu.Lock()
	defer p.mu.Unlock()
	for _, part := range p.parts {
		for k, v := range part.Extra {
			r.Extra[k] = v
		}
		for k, v := range part.Errors {
			r.Errors[k] = v
		}
		for k, v := range part.Checks {
			r.Checks[k] = v
		}
		if part.Services != nil {
			r.Services = part.Services
		}
		if part.Containers != nil {
			r.Containers = part.Containers
		}
	}
	r.DiskHealth = diskSnapshot(r)
}
func run(r *Report, key, bin string, args ...string) string {
	ctx, cancel := context.WithTimeout(context.Background(), 4*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, bin, args...)
	cmd.Env = append(os.Environ(), "LC_ALL=C")
	b, e := cmd.Output()
	if e != nil {
		status := "unavailable"
		var exit *exec.ExitError
		if key == "updates" && errors.As(e, &exit) && ((bin == "dnf" || bin == "yum") && exit.ExitCode() == 100 || bin == "pacman" && exit.ExitCode() == 1 && len(exit.Stderr) == 0) {
			return strings.TrimSpace(string(b))
		}
		if key == "OOM" && errors.As(e, &exit) && exit.ExitCode() == 1 && len(exit.Stderr) == 0 {
			return ""
		}
		if errors.Is(e, exec.ErrNotFound) {
			status = "unsupported"
		} else if errors.Is(e, os.ErrPermission) || errors.As(e, &exit) && strings.Contains(strings.ToLower(string(exit.Stderr)), "permission") {
			status = "permission denied"
		}
		r.Errors[key] = status
	}
	return strings.TrimSpace(string(b))
}
func probeJSON(r *Report, key, bin string, args ...string) {
	raw := run(r, key, bin, args...)
	var v any
	if json.Unmarshal([]byte(raw), &v) == nil {
		r.Extra[key] = v
	} else if r.Errors[key] == "" {
		r.Errors[key] = "unavailable"
	}
}
func (p *Probes) services(r *Report) {
	r.Containers = result[[]collectors.ContainerInfo](r, "docker")(collectors.GetDockerContainers())
	for _, c := range r.Containers {
		r.Checks["Unhealthy "+c.Name] = strings.Contains(c.Status, "(unhealthy)") || strings.HasPrefix(c.Status, "Restarting")
	}
	p.dockerStats(r)
	rawPod := run(r, "podman", "podman", "ps", "-a", "--format", "json")
	var pods []struct {
		ID, Image, State, Status string
		Names                    []string
		Ports                    any
		Restarts                 int
	}
	if json.Unmarshal([]byte(rawPod), &pods) == nil {
		r.Extra["podman"] = pods
		probeJSON(r, "podman stats", "podman", "stats", "--no-stream", "--format", "json")
	}
	if _, err := os.Stat("/run/systemd/system"); err != nil {
		if _, err := exec.LookPath("rc-status"); err == nil {
			raw := run(r, "openrc", "rc-status", "-a", "-C")
			if r.Errors["openrc"] == "" {
				r.Services = parseOpenRC(raw)
				r.Extra["service manager"] = "OpenRC"
				for _, unit := range r.Services {
					r.Checks["Service failed "+unit.Name] = unit.ActiveState == "failed"
				}
			}
		} else {
			r.Errors["services"] = "unsupported"
		}
		return
	}
	r.Extra["service manager"] = "systemd"
	raw := run(r, "systemd", "systemctl", "show", "--type=service", "--all", "--property=Id,LoadState,ActiveState,SubState,NRestarts", "*.service")
	rows := []map[string]string{}
	for _, block := range strings.Split(raw, "\n\n") {
		m := map[string]string{}
		for _, l := range strings.Split(block, "\n") {
			if a, b, ok := strings.Cut(l, "="); ok {
				m[a] = b
			}
		}
		if m["Id"] == "" {
			continue
		}
		rows = append(rows, m)
		r.Services = append(r.Services, collectors.SystemdUnit{Name: m["Id"], LoadState: m["LoadState"], ActiveState: m["ActiveState"], SubState: m["SubState"], Running: m["SubState"] == "running"})
		r.Checks["Service failed "+m["Id"]] = m["ActiveState"] == "failed"
	}
	r.Extra["service restarts"] = rows
}
func inventory(r *Report) {
	probeJSON(r, "devices", "lsblk", "-J", "-b", "-o", "NAME,TYPE,SIZE,ROTA,MODEL,FSTYPE,MOUNTPOINT")
}
func storage(r *Report) {
	inventory(r)
	probeJSON(r, "links", "ip", "-j", "-d", "link", "show")
	probeJSON(r, "LVM", "lvs", "--reportformat", "json", "-o", "vg_name,lv_name,lv_size,segtype,data_percent,metadata_percent")
	probeJSON(r, "Ceph", "ceph", "status", "--format", "json")
	for key, path := range map[string]string{"RAID": "/proc/mdstat", "ARC": "/proc/spl/kstat/zfs/arcstats", "memory pressure": "/proc/pressure/memory", "VLAN": "/proc/net/vlan/config"} {
		if b, e := os.ReadFile(path); e == nil {
			r.Extra[key] = string(b)
			if key == "RAID" {
				r.Checks["RAID degraded"] = strings.Contains(string(b), "U_") || strings.Contains(string(b), "_U")
			}
		} else {
			r.Errors[key] = "unsupported"
		}
	}
	z := run(r, "ZFS", "zpool", "status")
	r.Extra["ZFS"] = z
	if z != "" {
		r.Checks["ZFS unhealthy"] = strings.Contains(z, "DEGRADED") || strings.Contains(z, "FAULTED") || strings.Contains(z, "UNAVAIL")
	}
	r.Extra["datasets"] = run(r, "datasets", "zfs", "list", "-Hp", "-o", "name,used,avail,mountpoint")
	oom := run(r, "OOM", "journalctl", "-k", "--since=-5min", "--no-pager", "-q", "-g", "Out of memory: Killed process|oom-kill:")
	if r.Errors["OOM"] == "" {
		r.Checks["OOM kill"] = oom != ""
	}
}
func smart(r *Report) {
	scan := run(r, "SMART", "smartctl", "--scan")
	if scan == "" && r.Errors["SMART"] == "" {
		r.Errors["SMART"] = "unavailable"
	}
	for _, line := range strings.Split(scan, "\n") {
		f := strings.Fields(line)
		if len(f) == 0 || !strings.HasPrefix(f[0], "/dev/") {
			continue
		}
		key := "SMART " + f[0]
		args := []string{"-a", "-j"}
		if len(f) >= 3 && f[1] == "-d" {
			args = append(args, "-d", f[2])
		}
		raw := run(r, key, "smartctl", append(args, f[0])...)
		if strings.Contains(strings.ToLower(raw), "permission denied") || strings.Contains(strings.ToLower(raw), "operation not permitted") {
			r.Errors[key] = "permission denied"
		}
		var data map[string]any
		if json.Unmarshal([]byte(raw), &data) != nil {
			continue
		}
		if st, ok := data["smart_status"].(map[string]any); ok {
			if passed, ok := st["passed"].(bool); ok {
				r.Checks[key+" failed"] = !passed
				delete(r.Errors, key)
			}
		}
		out := map[string]any{}
		for _, k := range []string{"model_name", "smart_status", "temperature", "power_on_time", "nvme_smart_health_information_log", "ata_smart_attributes"} {
			if v, ok := data[k]; ok {
				out[k] = v
			}
		}
		r.Extra[key] = out
	}
}
