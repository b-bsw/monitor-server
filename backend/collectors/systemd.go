package collectors

import (
	"context"
	"os/exec"
	"strings"
	"time"
)

type SystemdUnit struct {
	Name        string `json:"name"`
	LoadState   string `json:"load_state"`
	ActiveState string `json:"active_state"`
	SubState    string `json:"sub_state"`
	Running     bool   `json:"running"`
}

func GetSystemdUnits() ([]SystemdUnit, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	// nsenter into PID 1's mount+uts namespaces so we run the host's
	// systemctl binary against the host's systemd (works with pid:host).
	cmd := exec.CommandContext(ctx,
		"nsenter", "--target", "1", "--mount", "--uts",
		"--", "systemctl", "list-units",
		"--type=service",
		"--all",
		"--no-pager",
		"--no-legend",
		"--plain",
	)
	out, err := cmd.Output()
	if err != nil {
		return nil, err
	}

	var units []SystemdUnit
	for _, line := range strings.Split(string(out), "\n") {
		fields := strings.Fields(line)
		if len(fields) < 4 {
			continue
		}
		units = append(units, SystemdUnit{
			Name:        fields[0],
			LoadState:   fields[1],
			ActiveState: fields[2],
			SubState:    fields[3],
			Running:     fields[2] == "active" && fields[3] == "running",
		})
	}
	return units, nil
}
