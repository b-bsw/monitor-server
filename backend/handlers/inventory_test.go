package handlers

import (
	"encoding/json"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"monitor-server/agent"
	"monitor-server/collectors"
)

func TestInventoryEndpoints(t *testing.T) {
	f := newTestFleet(t)
	router := gin.New()
	api := router.Group("/api")
	if err := initSettings(f.h.db, "", api); err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{"/overview/containers", "/overview/storage"} {
		api.GET(path, f.get)
	}
	now := time.Now().Unix()
	const id = "lab.lxc.101"
	_, err := f.h.db.Exec(`INSERT INTO ui_preferences VALUES ('machines','',1,'{"local_target":"lab.lxc.101"}')`)
	if err != nil {
		t.Fatal(err)
	}
	local := &agent.Report{Containers: []collectors.ContainerInfo{{ID: "proxy", Name: "app"}}, Disks: []collectors.DiskInfo{{Path: "/local"}}}
	guest := &agent.Report{Errors: map[string]string{"docker": "permission denied"}, Containers: []collectors.ContainerInfo{{ID: "stale-cache"}}, Disks: []collectors.DiskInfo{{Path: "/guest"}}, Extra: map[string]any{"private": "secret"}}
	var pods any
	if err := json.Unmarshal([]byte(`[{"ID":"proxy","Names":["app"],"State":"running","Ports":[{"host_port":80,"container_port":3000,"protocol":"tcp"}]}]`), &pods); err != nil {
		t.Fatal(err)
	}
	guest.Extra["podman"] = pods
	f.nodes["local"] = machine{ID: "local", Status: "online", Updated: now, Report: local}
	f.nodes[id] = machine{ID: id, Kind: "lxc", Cluster: "lab", Status: "running", Updated: now, Seen: now, Report: guest}
	f.agents[id] = true
	get := func(section string) inventoryNode {
		t.Helper()
		w := httptest.NewRecorder()
		router.ServeHTTP(w, httptest.NewRequest("GET", "/api/overview/"+section, nil))
		var result inventoryView
		if w.Code != 200 || w.Header().Get("Cache-Control") != "no-store" || strings.Contains(w.Body.String(), "secret") || json.Unmarshal(w.Body.Bytes(), &result) != nil || len(result.Nodes) != 1 {
			t.Fatal(w.Body.String())
		}
		return result.Nodes[0]
	}
	c := get("containers")
	if c.Sources["docker"] != "local" || c.Sources["podman"] != id || len(c.Podman) != 1 || !c.Podman[0].Running || c.Podman[0].Ports[0] != "80 → 3000/tcp" || len(c.Docker) != 1 || c.Docker[0].ID != "proxy" || c.Filesystems != nil {
		t.Fatalf("%+v", c)
	}
	s := get("storage")
	if s.Sources["filesystems"] != id || s.Filesystems[0].Path != "/guest" || s.Podman != nil {
		t.Fatalf("%+v", s)
	}
	guest.Containers = []collectors.ContainerInfo{}
	delete(guest.Errors, "docker")
	guest.Errors["podman"] = "permission denied"
	c = get("containers")
	if c.Sources["docker"] != id || len(c.Docker) != 0 || c.Unavailable["podman"] != "permission denied" || len(c.Podman) > 0 {
		t.Fatalf("%+v", c)
	}
}

func TestInventoryUnavailable(t *testing.T) {
	now := time.Now().Unix()
	r := &agent.Report{Containers: []collectors.ContainerInfo{{ID: "cached"}}, Disks: []collectors.DiskInfo{{Path: "/"}}}
	f := fleet{nodes: map[string]machine{
		"old":  {ID: "old", Status: "running", Updated: now - 21, Cluster: "lab", Report: r},
		"lost": {ID: "lost", Status: "running", Updated: now, Cluster: "lab", Seen: now - 21, Report: r},
		"off":  {ID: "off", Status: "stopped", Report: r},
		"vm":   {ID: "vm", Kind: "qemu", Status: "running", Resource: &resource{MaxDisk: 500}},
	}, agents: map[string]bool{"lost": true}}
	nodes, clusters, _, _ := f.snapshot()
	for _, storage := range []bool{true, false} {
		for _, n := range buildInventory(nodes, clusters, machineSettings{}, storage, now).Nodes {
			want := map[string]string{"old": "stale", "lost": "Disconnected", "off": "stopped", "vm": "Agent required"}
			if n.Unavailable["machine"] != want[n.ID] || len(n.Sources) != 0 || n.Docker != nil || n.Filesystems != nil {
				t.Fatalf("%+v", n)
			}
			if storage && n.ID == "vm" && (n.Capacity.Total != 500 || n.Capacity.Used != nil) {
				t.Fatal("invalid VM usage")
			}
		}
	}
}
func TestSharedPoolsAndDevices(t *testing.T) {
	pool := resource{Storage: "data", Node: "a", Status: "available", Shared: json.RawMessage("1"), MaxDisk: 100, Disk: 81}
	other := pool
	other.Node = "b"
	local := pool
	local.Shared = nil
	local.Storage = "local"
	localB := local
	localB.Node = "b"
	clusters := map[string]clusterView{"lab": {Updated: 100, Storage: []resource{pool, other, local, localB}}, "stale": {Updated: 50, Storage: []resource{pool}}}
	passed := false
	report := &agent.Report{DiskHealth: &agent.DiskHealth{Devices: []agent.Device{{Name: "nvme0n1", Kind: "disk", Passed: &passed}, {Name: "p1", Kind: "part"}}}}
	view := buildInventory([]machine{{ID: "linux.db", Status: "online", Report: report}}, clusters, machineSettings{}, true, 100)
	if len(view.Pools) != 3 || len(view.Pools[0].Hosts) != 2 || *view.Pools[0].Capacity.Used != 81 {
		t.Fatal(view.Pools)
	}
	if d := view.Nodes[0].Devices; len(d) != 1 || d[0].Passed == nil || *d[0].Passed {
		t.Fatal(d)
	}
}
