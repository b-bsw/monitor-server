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

	cmd := exec.CommandContext(ctx,
		"systemctl", "list-units",
		"--type=service",
		"--all",
		"--no-pager",
		"--no-legend",
		"--plain",
	)
	// ensure systemctl can reach the host D-Bus when running inside a container
	cmd.Env = append(cmd.Environ(), "DBUS_SYSTEM_BUS_ADDRESS=unix:path=/run/dbus/system_bus_socket")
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
