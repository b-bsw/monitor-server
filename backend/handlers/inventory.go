package handlers

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"slices"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"monitor-server/agent"
	"monitor-server/collectors"
)

// Each source identifies the machine behind a successful probe, including an
// empty result. An unavailable probe must never contribute its cached rows.
type inventoryNode struct {
	ID, Name, Kind, Cluster, Parent, Status string
	Sources                                 map[string]string     `json:"sources"`
	Unavailable                             map[string]string     `json:"unavailable"`
	Docker                                  []containerRow        `json:"docker,omitempty"`
	Podman                                  []containerRow        `json:"podman,omitempty"`
	Filesystems                             []collectors.DiskInfo `json:"filesystems,omitempty"`
	Devices                                 []agent.Device        `json:"devices,omitempty"`
	Capacity                                *capacity             `json:"capacity,omitempty"`
}
type capacity struct {
	Total uint64  `json:"total"`
	Used  *uint64 `json:"used,omitempty"`
}
type poolRow struct {
	Cluster, Name, Type string
	Hosts               []string
	Shared              bool
	Status              string
	Capacity            *capacity `json:"capacity,omitempty"`
}
type containerRow struct {
	ID      string   `json:"id"`
	Name    string   `json:"name"`
	Image   string   `json:"image"`
	Status  string   `json:"status"`
	Running bool     `json:"running"`
	Ports   []string `json:"ports"`
}
type inventoryView struct {
	Nodes []inventoryNode `json:"nodes"`
	Pools []poolRow       `json:"pools,omitempty"`
}

func (f *fleet) inventory(c *gin.Context, nodes []machine, clusters map[string]clusterView) {
	var prefs machineSettings
	var raw []byte
	if f.h != nil {
		err := f.h.db.QueryRowContext(c.Request.Context(), "SELECT settings FROM ui_preferences WHERE profile='machines' AND node=''").Scan(&raw)
		if (err != nil && !errors.Is(err, sql.ErrNoRows)) || (len(raw) > 0 && json.Unmarshal(raw, &prefs) != nil) {
			c.JSON(503, gin.H{"error": "Machine settings unavailable"})
			return
		}
	}
	c.JSON(200, buildInventory(nodes, clusters, prefs, c.FullPath() == "/api/overview/storage", time.Now().Unix()))
}

func buildInventory(nodes []machine, clusters map[string]clusterView, prefs machineSettings, storage bool, now int64) inventoryView {
	view := inventoryView{Nodes: []inventoryNode{}}
	var local *agent.Report
	var target string
	for _, n := range nodes {
		if n.ID == "local" && n.Status == "online" && now-n.Updated <= 20 {
			local = n.Report
		}
		if n.ID == prefs.LocalTarget && proxmoxNode.MatchString(n.ID) {
			target = n.ID
		}
	}
	for _, n := range nodes {
		if n.ID == "local" && target != "" {
			continue
		}
		item := inventoryNode{ID: n.ID, Name: n.Name, Kind: n.Kind, Cluster: n.Cluster, Parent: n.Parent, Status: n.Status, Sources: map[string]string{}, Unavailable: map[string]string{}}
		if n.ID == "local" && prefs.LocalName != "" {
			item.Name = prefs.LocalName
		}
		if now-n.Updated > 20 && n.ID == "local" {
			item.Status = "stale"
		}
		live := item.Status == "running" || item.Status == "online"
		if storage && live && n.Resource != nil && n.Resource.MaxDisk > 0 {
			item.Capacity = &capacity{Total: n.Resource.MaxDisk}
			if n.Kind != "qemu" {
				item.Capacity.Used = &n.Resource.Disk
			}
		}
		switch {
		case !live:
			item.Unavailable["machine"] = item.Status
		case n.Report == nil:
			reason := "Agent required"
			if n.Agent == "disconnected" {
				reason = "Disconnected"
			}
			item.Unavailable["machine"] = reason
		default:
			item.addReport(n.ID, n.Report, storage)
		}
		if n.ID == target && local != nil && live {
			item.addReport("local", local, storage)
		}
		view.Nodes = append(view.Nodes, item)
	}
	if storage {
		view.Pools = storagePools(clusters, now)
	}
	return view
}

func (n *inventoryNode) addReport(id string, r *agent.Report, storage bool) {
	// Called with the linked agent first. Never supplement a successful empty list.
	use := func(key string, valid bool, reason string) bool {
		if n.Sources[key] != "" {
			return false
		}
		if !valid || reason != "" {
			if n.Unavailable[key] == "" {
				switch reason {
				case "permission denied", "unsupported":
					n.Unavailable[key] = reason
				default:
					n.Unavailable[key] = "Unavailable"
				}
			}
			return false
		}
		n.Sources[key] = id
		delete(n.Unavailable, key)
		return true
	}
	if storage {
		if use("filesystems", r.Disks != nil, r.Errors["disk"]) {
			n.Filesystems = r.Disks
		}
		err := r.Errors["devices"]
		if r.DiskHealth != nil && err == "" {
			err = r.DiskHealth.Errors["devices"]
		}
		if use("devices", r.DiskHealth != nil && r.DiskHealth.Devices != nil, err) {
			for _, d := range r.DiskHealth.Devices {
				if d.Kind == "disk" {
					d.Rates = nil
					n.Devices = append(n.Devices, d)
				}
			}
		}
		return
	}
	if use("docker", r.Containers != nil, r.Errors["docker"]) {
		seen := map[string]bool{}
		for _, d := range r.Containers {
			if seen[d.ID] || d.ID == "" {
				continue
			}
			seen[d.ID] = true
			row := containerRow{d.ID, d.Name, d.Image, d.Status, d.Running, []string{}}
			for _, p := range d.Ports {
				row.Ports = append(row.Ports, portLabel(p.HostIP, p.HostPort, p.Internal, p.Proto))
			}
			n.Docker = append(n.Docker, row)
		}
	}
	if id == "local" {
		if n.Sources["podman"] == "" && n.Unavailable["podman"] == "" {
			n.Unavailable["podman"] = "Agent required"
		}
		return
	}
	pods, ok := podmanRows(r.Extra["podman"])
	if use("podman", ok, r.Errors["podman"]) {
		n.Podman = pods
	}
}

func portLabel(ip, host, internal, proto string) string {
	address := host
	if ip != "" && host != "" {
		address = net.JoinHostPort(ip, host)
	}
	if address != "" && internal != "" {
		address += " → "
	}
	address += internal
	if proto != "" && address != "" {
		address += "/" + proto
	}
	return address
}

// Extra is decoded via JSON at ingestion. Only expose known Podman fields.
func podmanRows(value any) ([]containerRow, bool) {
	list, ok := value.([]any)
	if !ok || list == nil {
		return nil, false
	}
	rows := []containerRow{}
	seen := map[string]bool{}
	for _, entry := range list {
		m, _ := entry.(map[string]any)
		id, _ := m["ID"].(string)
		if id == "" {
			return nil, false
		}
		if seen[id] {
			continue
		}
		seen[id] = true
		state, _ := m["State"].(string)
		status, _ := m["Status"].(string)
		if status == "" {
			status = state
		}
		image, _ := m["Image"].(string)
		names, _ := m["Names"].([]any)
		var name string
		if len(names) > 0 {
			name, _ = names[0].(string)
		}
		row := containerRow{id, name, image, status, strings.EqualFold(state, "running"), []string{}}
		switch ports := m["Ports"].(type) {
		case string:
			row.Ports = append(row.Ports, ports)
		case []any:
			for _, v := range ports {
				if text, ok := v.(string); ok {
					row.Ports = append(row.Ports, text)
					continue
				}
				p, _ := v.(map[string]any)
				field := func(keys ...string) string {
					for _, k := range keys {
						switch x := p[k].(type) {
						case string:
							return x
						case float64:
							return fmt.Sprint(x)
						}
					}
					return ""
				}
				label := portLabel(field("host_ip", "HostIP"), field("host_port", "HostPort"), field("container_port", "ContainerPort"), field("protocol", "Protocol"))
				if label != "" {
					row.Ports = append(row.Ports, label)
				}
			}
		}
		rows = append(rows, row)
	}
	return rows, true
}

func storagePools(clusters map[string]clusterView, now int64) []poolRow {
	var pools []poolRow
	seen := map[[3]string]int{}
	for cluster, c := range clusters {
		if c.Error != "" || now-c.Updated > 20 {
			continue
		}
		for _, r := range c.Storage {
			shared := string(r.Shared) == "1" || string(r.Shared) == "true"
			key := [3]string{cluster, r.Storage, r.Node}
			if shared {
				key[2] = ""
			}
			i, found := seen[key]
			if !found {
				i = len(pools)
				seen[key] = i
				pools = append(pools, poolRow{Cluster: cluster, Name: r.Storage, Type: r.PluginType, Shared: shared, Status: r.Status})
			}
			p := &pools[i]
			if !slices.Contains(p.Hosts, r.Node) {
				p.Hosts = append(p.Hosts, r.Node)
			}
			if p.Capacity == nil && (r.Status == "available" || r.Status == "active" || r.Status == "online") && r.MaxDisk > 0 {
				used := r.Disk
				p.Capacity = &capacity{Total: r.MaxDisk, Used: &used}
				p.Status = r.Status
			}
		}
	}
	slices.SortFunc(pools, func(a, b poolRow) int { return strings.Compare(a.Cluster+"/"+a.Name, b.Cluster+"/"+b.Name) })
	return pools
}
