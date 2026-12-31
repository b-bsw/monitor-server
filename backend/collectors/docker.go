package collectors

import (
	"context"
	"encoding/json"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

type PortBinding struct {
	HostIP   string `json:"host_ip"`
	HostPort uint16 `json:"host_port"`
	Proto    string `json:"proto"`
	Internal uint16 `json:"internal"`
}

type ContainerInfo struct {
	ID      string        `json:"id"`
	Name    string        `json:"name"`
	Status  string        `json:"status"`
	Running bool          `json:"running"`
	Ports   []PortBinding `json:"ports"`
}

// LocalContainers only reads an explicitly configured local Unix socket.
// nil means unavailable. An empty list means Docker reported zero containers.
func LocalContainers(ctx context.Context) []ContainerInfo {
	path, ok := strings.CutPrefix(os.Getenv("DOCKER_HOST"), "unix://")
	if !ok || !filepath.IsAbs(path) {
		return nil
	}
	client := &http.Client{
		Transport: &http.Transport{
			DisableKeepAlives: true,
			DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
				return (&net.Dialer{}).DialContext(ctx, "unix", path)
			},
		},
		Timeout:       800 * time.Millisecond,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "http://docker/containers/json?all=1", nil)
	if err != nil {
		return nil
	}
	resp, err := client.Do(req)
	if err != nil {
		return nil
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil
	}
	var rows []struct {
		ID, State, Status string
		Names             []string
		Ports             []struct {
			IP, Type                string
			PublicPort, PrivatePort uint16
		}
	}
	if json.NewDecoder(io.LimitReader(resp.Body, 8<<20)).Decode(&rows) != nil || rows == nil {
		return nil
	}
	out := make([]ContainerInfo, 0, len(rows))
	for _, r := range rows {
		c := ContainerInfo{ID: r.ID, Name: r.ID[:min(12, len(r.ID))], Status: r.Status, Running: r.State == "running"}
		if len(r.Names) > 0 {
			c.Name = strings.TrimPrefix(r.Names[0], "/")
		}
		for _, port := range r.Ports {
			if port.PublicPort > 0 {
				c.Ports = append(c.Ports, PortBinding{HostIP: port.IP, HostPort: port.PublicPort, Internal: port.PrivatePort, Proto: port.Type})
			}
		}
		out = append(out, c)
	}
	return out
}
