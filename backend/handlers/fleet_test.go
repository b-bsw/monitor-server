package handlers

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"github.com/gin-gonic/gin"
	"github.com/gorilla/websocket"
	"monitor-server/agent"
	"monitor-server/middleware"
	"monitor-server/notifications"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func newTestFleet(t *testing.T) *fleet {
	t.Helper()
	h, e := openHistory(filepath.Join(t.TempDir(), "fleet.db"))
	if e != nil {
		t.Fatal(e)
	}
	t.Cleanup(func() { h.db.Close() })
	return &fleet{h: h, nodes: map[string]machine{}, clusters: map[string]clusterView{}, agents: map[string]bool{}, tokens: map[[32]byte]string{}}
}
func TestDiscovery(t *testing.T) {
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "GET" || r.URL.Path != "/api2/json/cluster/resources" || r.Header.Get("Authorization") != "PVEAPIToken=secret" {
			t.Error("unexpected request")
		}
		fmt.Fprint(w, `{"data":[{"type":"node","node":"one","status":"online"},{"type":"qemu","name":"db","node":"one","vmid":100,"cpu":0.25,"status":"running"},{"type":"lxc","node":"one","vmid":101,"status":"stopped"},{"type":"storage","storage":"zfs","node":"one"}]}`)
	}))
	defer server.Close()
	p := pveClient{"lab", server.URL + "/api2/json/", "secret", server.Client()}
	var rows []resource
	if e := p.get(context.Background(), "cluster/resources", &rows); e != nil {
		t.Fatal(e)
	}
	f := newTestFleet(t)
	apply := func(r []resource) {
		t.Helper()
		if e := f.apply("lab", r); e != nil {
			t.Fatal(e)
		}
	}
	apply(rows)
	id := "lab.qemu.100"
	old := f.nodes[id]
	nodes, c, _, _ := f.snapshot()
	if len(nodes) != 3 || len(c["lab"].Storage) != 1 || nodes[2].Values["CPU"] != 25 {
		t.Fatal(nodes, c)
	}
	rows[1].Node = "two"
	rows[1].Name = "renamed"
	apply(rows)
	if f.nodes[id].Key != old.Key || f.nodes[id].Parent != "two" || f.nodes[id].Name != "renamed" {
		t.Fatal("migration")
	}
	if f.apply("lab", nil) == nil || len(f.nodes) != 3 {
		t.Fatal("bad inventory accepted")
	}
	f.clusters["lab"] = clusterView{Error: "timeout"}
	nodes, _, _, _ = f.snapshot()
	if nodes[2].Status != "stale" || len(nodes[2].Values) > 0 {
		t.Fatal("stale")
	}
	apply(rows[:1])
	apply(rows)
	if f.nodes[id].Key == old.Key {
		t.Fatal("VMID reused history")
	}
}
func TestHistoryRestartAndExpiry(t *testing.T) {
	path := filepath.Join(t.TempDir(), "history.db")
	now := time.Now().Unix()/60*60 - 120
	sockets := []agent.Socket{{Protocol: "TCP", Remote: "[::1]:443", State: "ESTABLISHED"}}
	for i := 0; i < 2; i++ {
		h, e := openHistory(path)
		if e != nil {
			t.Fatal(e)
		}
		for j := 0; j < 2; j++ {
			if e = h.sample("n", now+int64(i*10+j), map[string]float64{"CPU": float64(10 + i*20)}, sockets); e != nil {
				t.Fatal(e)
			}
		}
		h.db.Close()
	}
	h, e := openHistory(path)
	if e != nil {
		t.Fatal(e)
	}
	defer h.db.Close()
	points, e := h.points("n", now)
	if e != nil || len(points) != 1 || points[0].Values["CPU"] != (stat{20, 10, 30, 4}) {
		t.Fatal(e, points)
	}
	sessions, e := h.sessions("n", 0, "443")
	if e != nil || len(sessions) != 2 {
		t.Fatal(e, sessions)
	}
	if e = h.cleanup(now + 86500); e != nil {
		t.Fatal(e)
	}
	if ss, e := h.sessions("n", 0, ""); e != nil || len(ss) != 0 {
		t.Fatal(ss, e)
	}
	if e = h.cleanup(now + 604801); e != nil {
		t.Fatal(e)
	}
	if pts, e := h.points("n", 0); e != nil || len(pts) != 0 {
		t.Fatal(pts, e)
	}
}
func TestAgentIdentity(t *testing.T) {
	f := newTestFleet(t)
	id := "linux.db"
	f.nodes[id] = machine{ID: id, Kind: "linux", Key: id}
	f.agents[id] = true
	f.tokens[sha256.Sum256([]byte("secret"))] = id
	r := gin.New()
	r.POST("/api/agent/report", f.ingest)
	r.GET("/api/nodes/:id", f.get)
	for _, test := range []struct {
		token  string
		status int
	}{{"bad", 401}, {"secret", 204}, {"secret", 429}} {
		w := httptest.NewRecorder()
		req := httptest.NewRequest("POST", "/api/agent/report", strings.NewReader(`{"id":"local","Host":{"hostname":"db"},"CPU":{"cores":4,"usage_percent":42}}`))
		req.Header.Set("Authorization", "Bearer "+test.token)
		r.ServeHTTP(w, req)
		if w.Code != test.status {
			t.Fatal(w.Code)
		}
	}
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest("GET", "/api/nodes/"+id, nil))
	var n machine
	if e := json.Unmarshal(w.Body.Bytes(), &n); e != nil || n.ID != id || n.Values["CPU"] != 42 || len(f.nodes) != 1 {
		t.Fatal(n, e)
	}
	n.Seen -= 30
	f.nodes[id] = n
	nodes, _, _, _ := f.snapshot()
	if nodes[0].Report != nil || nodes[0].Status != "offline" {
		t.Fatal(nodes)
	}
}
func TestParentDown(t *testing.T) {
	f := newTestFleet(t)
	f.expected = map[string]bool{"a.qemu.1": true}
	checks := f.observe([]machine{{ID: "a.node.x", Key: "a.node.x", Kind: "node", Cluster: "a", Status: "offline"}, {ID: "a.qemu.1", Key: "a.qemu.1", Cluster: "a", Kind: "qemu", Parent: "x", Status: "stopped"}}, nil, notifications.Settings{}, nil, nil)
	for _, v := range checks {
		if strings.Contains(v.Key, "qemu") {
			t.Fatal(v)
		}
	}
}
func TestHundredMachines(t *testing.T) {
	f := newTestFleet(t)
	rows := []resource{{Type: "node", Name: "host", Node: "host", Status: "online"}}
	for i := 1; i < 100; i++ {
		rows = append(rows, resource{Type: "qemu", VMID: i, Node: "host", Status: "running", MaxMem: 1024, Mem: 512})
	}
	start := time.Now()
	if e := f.apply("lab", rows); e != nil {
		t.Fatal(e)
	}
	nodes, _, _, _ := f.snapshot()
	if len(nodes) != 100 {
		t.Fatal(len(nodes))
	}
	for _, n := range nodes {
		if e := f.h.sample(n.Key, time.Now().Unix(), n.Values, nil); e != nil {
			t.Fatal(e)
		}
	}
	t.Log("inventory + 100 SQLite writes", time.Since(start))
}

func TestFleetWebSocketScope(t *testing.T) {
	t.Setenv("JWT_SECRET", strings.Repeat("a", 40))
	token, e := middleware.GenerateToken()
	if e != nil {
		t.Fatal(e)
	}
	f := newTestFleet(t)
	f.nodes["local"] = machine{ID: "local", Report: &agent.Report{Extra: map[string]any{"private": "only-local"}}}
	f.nodes["other"] = machine{ID: "other", Report: &agent.Report{Extra: map[string]any{"private": "only-other"}}}
	r := gin.New()
	r.GET("/ws", f.WS)
	srv := httptest.NewServer(r)
	defer srv.Close()
	for _, view := range []string{"overview", "node"} {
		conn, _, e := websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(srv.URL, "http")+"/ws?view="+view+"&id=local&token="+token, nil)
		if e != nil {
			t.Fatal(e)
		}
		conn.SetReadDeadline(time.Now().Add(time.Second * 2))
		_, payload, e := conn.ReadMessage()
		conn.Close()
		if e != nil || strings.Contains(string(payload), "only-other") || strings.Contains(string(payload), "only-local") != (view == "node") {
			t.Fatal(e, string(payload))
		}
	}
}

// Measure the authenticated overview handler separately from transport and auth.
func BenchmarkOverview100(b *testing.B) {
	gin.SetMode(gin.ReleaseMode)
	f := &fleet{nodes: map[string]machine{}, clusters: map[string]clusterView{}}
	for i := 0; i < 100; i++ {
		id := fmt.Sprintf("lab.qemu.%d", 100+i)
		f.nodes[id] = machine{ID: id, Key: id, Name: id, Kind: "qemu", Cluster: "lab", Status: "running", Updated: time.Now().Unix(), Resource: &resource{VMID: 100 + i, Mem: 512, MaxMem: 1024}}
	}
	router := gin.New()
	router.GET("/api/overview", f.get)
	req := httptest.NewRequest("GET", "/api/overview", nil)
	b.ReportAllocs()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)
		if w.Code != 200 {
			b.Fatal(w.Code)
		}
		if i == 0 {
			b.ReportMetric(float64(w.Body.Len()), "bytes/response")
		}
	}
}
