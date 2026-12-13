package agent

import (
	"os"
	"os/exec"
	"strings"

	"monitor-server/collectors"
)

func parseOpenRC(raw string) []collectors.SystemdUnit {
	units := []collectors.SystemdUnit{}
	for _, line := range strings.Split(raw, "\n") {
		name, state, ok := strings.Cut(line, "[")
		if !ok {
			continue
		}
		name = strings.TrimSpace(name)
		state = strings.TrimSpace(strings.SplitN(state, "]", 2)[0])
		if name == "" || state == "" {
			continue
		}
		active := "inactive"
		switch state {
		case "started":
			active = "active"
		case "crashed", "failed":
			active = "failed"
		case "starting", "stopping":
			active = state
		}
		units = append(units, collectors.SystemdUnit{Name: name, LoadState: "loaded", ActiveState: active, SubState: state, Running: state == "started"})
	}
	return units
}

// Only consult the package manager's local index. Never install or refresh packages.
func updates(r *Report) {
	if _, e := os.Stat("/etc/debian_version"); e == nil {
		_, e = os.Stat("/var/run/reboot-required")
		if e == nil || os.IsNotExist(e) {
			r.Extra["reboot required"] = e == nil
		}
	}
	for _, command := range [][]string{
		{"apk", "version", "-l", "<"},
		{"apt", "list", "--upgradable"},
		{"dnf", "-q", "--cacheonly", "check-update"},
		{"yum", "-q", "--cacheonly", "check-update"},
		{"pacman", "-Qu"},
		{"zypper", "--non-interactive", "--no-refresh", "list-updates"},
	} {
		bin := command[0]
		if _, err := exec.LookPath(bin); err != nil {
			continue
		}
		r.Extra["package manager"] = bin
		raw := run(r, "updates", bin, command[1:]...)
		if r.Errors["updates"] == "" {
			r.Extra["pending updates"] = countUpdates(bin, raw)
		}
		return
	}
	r.Errors["updates"] = "unsupported"
}

func countUpdates(bin, raw string) int {
	count := 0
	for _, line := range strings.Split(raw, "\n") {
		fields := strings.Fields(line)
		if len(fields) < 2 {
			continue
		}
		switch bin {
		case "apk":
			if fields[1] != "<" {
				continue
			}
		case "apt":
			if !strings.Contains(fields[0], "/") {
				continue
			}
		case "dnf", "yum":
			if len(fields) != 3 || !strings.Contains(fields[0], ".") || strings.HasPrefix(line, " ") {
				continue
			}
		case "pacman":
			if !strings.Contains(line, " -> ") {
				continue
			}
		case "zypper":
			if fields[0] != "v" || !strings.Contains(line, "|") {
				continue
			}
		}
		count++
	}
	return count
}
