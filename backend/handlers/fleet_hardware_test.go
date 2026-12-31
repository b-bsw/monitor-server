package handlers

import (
	"encoding/json"
	"reflect"
	"testing"
	"time"

	"monitor-server/beszel"
)

func TestHardwareProjection(t *testing.T) {
	const payload = `{
        "generated_at":"2026-12-29T16:47:00Z", "stale_after_seconds":3,
        "systems":[{
          "id":"one", "name":"app-VM101", "status":"up", "sample_state":"partial",
          "sampled_at":"2026-12-29T16:47:00Z", "cpu_percent":5,
          "cpu_per_core_percent":[0,null,15], "cpu_details":{"logical":3,"model":"Test"},
          "load_average":{"load1":0},
          "ram":{"used_percent":25,"free_bytes":0,"speed":{"rates_mts":[3200],"rated":false}},
          "swap":{"total_bytes":0,"used_percent":0},
          "disk":{"free_gib":0,"used_percent":100},
          "filesystems":[{"path":"/","device":"/dev/vda","filesystem":"ext4","used_bytes":512,"inodes_free":0}]
        }]
    }`
	var s beszel.Snapshot
	if err := json.Unmarshal([]byte(payload), &s); err != nil {
		t.Fatal(err)
	}
	n := mergedMachines(beszel.View{Live: s}, s.Generated)[0]
	if n.Source != "live" || len(n.Values) != 3 || n.Values["CPU"] != 5 || n.Values["Disk"] != 100 || n.Values["RAM"] != 25 {
		t.Fatalf("unexpected history metrics: %+v", n)
	}
	// The extended fields on the wire must round-trip, including zero, false and null slots.
	wire, err := json.Marshal(n)
	if err != nil {
		t.Fatal(err)
	}
	var projected struct{ Hardware map[string]any }
	if err := json.Unmarshal(wire, &projected); err != nil {
		t.Fatal(err)
	}
	var raw struct{ Systems []map[string]any }
	if err := json.Unmarshal([]byte(payload), &raw); err != nil {
		t.Fatal(err)
	}
	want := raw.Systems[0]
	delete(want["ram"].(map[string]any), "used_percent")
	delete(want["disk"].(map[string]any), "used_percent")
	for _, key := range []string{"cpu_per_core_percent", "cpu_details", "load_average", "ram", "swap", "disk", "filesystems"} {
		if !reflect.DeepEqual(projected.Hardware[key], want[key]) {
			t.Errorf("%s: got %v, want %v", key, projected.Hardware[key], want[key])
		}
	}

	if machines(s, s.Generated.Add(4*time.Second))[0].Hardware != nil {
		t.Error("expired hardware retained")
	}
	s.Systems[0].Status = "down"
	if machines(s, s.Generated)[0].Hardware != nil {
		t.Error("down machine retained hardware")
	}
	s.Systems[0] = beszel.System{ID: "one", Status: "up", State: "fresh", Sampled: s.Generated}
	if machines(s, s.Generated)[0].Hardware != nil {
		t.Error("invented hardware for legacy sample")
	}
}
