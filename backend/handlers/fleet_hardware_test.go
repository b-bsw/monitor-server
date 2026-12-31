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

func TestBeszel13Hardware(t *testing.T) {
	var s beszel.Snapshot
	err := json.Unmarshal([]byte(`{
		"generated_at":"2026-12-30T00:05:00Z","stale_after_seconds":150,
		"systems":[{
			"id":"lab","name":"web-VM101","status":"up","sample_state":"fresh",
			"sampled_at":"2026-12-30T00:05:00Z","cpu_percent":90,
			"cpu":{"model":"Test CPU","model_scope":"vm","arch":"x86_64","physical_cores":2,
				"logical_cpus":4,"sockets":1,"usage_percent":0,"per_core_percent":[0,null,0,0],
				"temperature_c":55,"temperatures_c":{"core_0":54,"core_1":55},
				"breakdown_percent":{"idle":100,"user":0,"nice":null},"load_average":{"m1":0,"m5":0.2,"m15":1}},
			"temperatures_c":{"nvme":42},
			"ram":{"total_bytes":4096,"used_bytes":2048,"remaining_bytes":2048,
				"buffer_cache_bytes":640,"zfs_arc_bytes":0,"speed_mts":2400,
				"speeds_mts":[2400,null,3200],"speed_type":"configured","speed_scope":"pve_host"},
			"swap":{"source":"inventory","total_bytes":0,"used_bytes":0,"free_bytes":0,"used_percent":null},
			"disk":{"total_gib":20,"used_gib":3,"used_percent":16,
				"read_bytes_per_second":0,"write_bytes_per_second":4096,"device":"/dev/vda","filesystem":"xfs",
				"inodes":{"used":8,"total":10,"free":2,"used_percent":80},
				"filesystems":[{"mountpoint":"/","device":"/dev/vda","major_minor":"252:0","filesystem":"xfs",
					"free_bytes":200,"available_bytes":100,"used_percent":15,"inodes":{"total":5,"free":0}}]},
			"inventory":{"source":"pve","scope":"vm","state":"fresh",
				"sampled_at":"2026-12-30T00:00:01Z","stale_after_seconds":300}
		}]
	}`), &s)
	if err != nil {
		t.Fatal(err)
	}
	n := machines(s, s.Generated)[0]
	h := n.Hardware
	if value, ok := n.Values["CPU"]; !ok || value != 0 || n.Values["Disk"] != 16 || len(n.Values) != 7 {
		t.Fatalf("unexpected aggregate history %v", n.Values)
	}
	if h == nil || h.Inventory == nil || h.CPUDetails == nil || h.CPUDetails.Model != "Test CPU" ||
		*h.CPUDetails.Logical != 4 || *h.CPUDetails.Physical != 2 || h.CPUDetails.ModelScope != "vm" ||
		*h.CPUDetails.Temperature != 55 || *h.CPUDetails.Temperatures["core_0"] != 54 || *n.Temperatures["nvme"] != 42 ||
		*h.CPUDetails.Breakdown["idle"] != 100 || *h.Load.One != 0 || *h.Load.Five != 0.2 || *h.Load.Fifteen != 1 ||
		len(h.PerCore) != 4 || h.PerCore[1] != nil {
		t.Fatalf("CPU: %+v", h)
	}
	if *h.RAM.Remaining != 2048 || *h.RAM.BufferCache != 640 || *h.RAM.ZFSArc != 0 ||
		!reflect.DeepEqual(h.RAM.Speed.Rates, []uint32{2400, 3200}) || h.RAM.Speed.Scope != "pve_host" ||
		h.RAM.Speed.Type != "configured" || *h.Swap.Total != 0 || h.Swap.Percent != nil {
		t.Fatalf("memory: %+v", h)
	}
	if *h.Disk.Read != 0 || *h.Disk.Write != 4096 || h.Disk.Device != "/dev/vda" || *h.Disk.Inodes.Percent != 80 ||
		len(h.Filesystems) != 1 || h.Filesystems[0].Filesystem != "xfs" || h.Filesystems[0].Path != "/" ||
		*h.Filesystems[0].Inodes.Free != 0 || *h.Filesystems[0].Available != 100 || *h.Filesystems[0].Free != 200 {
		t.Fatalf("disk: %+v %+v", h.Disk, h.Filesystems)
	}
	// The cached inventory expires while the Beszel snapshot is still valid.
	after := s.Generated.Add(2 * time.Second)
	expired := machines(s, after)[0].Hardware
	if expired.Inventory != nil || expired.CPUDetails.Model != "" || expired.RAM.Speed != nil || expired.Swap != nil ||
		expired.Disk.Device != "" || expired.Disk.Inodes != nil || len(expired.Filesystems) != 0 ||
		*expired.Disk.Write != 4096 || len(expired.PerCore) != 4 || *expired.RAM.BufferCache != 640 {
		t.Fatalf("expired inventory: %+v", expired)
	}
	s.Systems[0].RAM.SpeedsMTs = nil
	s.Systems[0].Swap.Source = "beszel"
	if *machines(s, after)[0].Hardware.Swap.Total != 0 || machines(s, s.Generated)[0].Hardware.RAM.Speed.Rates[0] != 2400 {
		t.Fatal("missing single RAM speed or independent swap sample")
	}
}

func TestHostTemperatureProjection(t *testing.T) {
	var s beszel.Snapshot
	if err := json.Unmarshal([]byte(`{
		"generated_at":"2027-01-01T00:00:02Z","stale_after_seconds":3,
		"systems":[
			{"id":"vm","name":"app-VM101","status":"up","sample_state":"fresh","sampled_at":"2027-01-01T00:00:02Z",
			 "cpu":{"usage_percent":9,"per_core_percent":[5,13],"temperature_scope":"pve_host","temperature_host_id":"h",
			 "temperature_c":54,"temperatures_c":{"core_0":53,"core_1":51,"core_2":53,"core_3":53,"core_4":53,"core_5":53}},
			 "inventory":{"state":"stale","scope":"vm"}},
			{"id":"ct","name":"db-CT103","status":"up","sample_state":"partial","sampled_at":"2027-01-01T00:00:02Z",
			 "cpu":{"temperature_scope":"pve_host","temperature_host_id":"h","temperature_c":null,"temperatures_c":null}},
			{"id":"h","name":"lab","status":"up","sample_state":"fresh","sampled_at":"2027-01-01T00:00:00Z",
			 "cpu":{"temperature_scope":"host","temperature_host_id":"h","temperature_c":54}}
		]}`), &s); err != nil {
		t.Fatal(err)
	}
	now := s.Generated
	for _, v := range []beszel.View{{Snapshot: s}, {Live: s}} {
		nodes := mergedMachines(v, now)
		vm := nodes[0]
		cpu := vm.Hardware.CPUDetails
		if cpu.TemperatureScope != "pve_host" || cpu.TemperatureHostID != "h" || cpu.TemperatureHostName != "lab" ||
			!cpu.TemperatureSampled.Equal(s.Systems[2].Sampled) || *cpu.Temperature != 54 || len(cpu.Temperatures) != 6 ||
			len(vm.Hardware.PerCore) != 2 || vm.Values["CPU"] != 9 || len(vm.Values) != 1 {
			t.Fatalf("unexpected projected VM: %+v %+v", vm, cpu)
		}
		if ct := nodes[1].Hardware.CPUDetails; ct.Temperature != nil || ct.Temperatures != nil {
			t.Fatal("filled missing guest temperatures")
		}
		if nodes[2].Hardware.CPUDetails.TemperatureScope != "host" {
			t.Fatal("lost physical scope")
		}
	}
	checkHidden := func(nodes []machine) {
		t.Helper()
		vm := nodes[0]
		cpu := vm.Hardware.CPUDetails
		if cpu.Temperature != nil || len(cpu.Temperatures) != 0 || !cpu.TemperatureSampled.IsZero() ||
			vm.Values["CPU"] != 9 || len(vm.Hardware.PerCore) != 2 {
			t.Fatalf("unavailable host affected guest CPU or retained temperature: %+v", cpu)
		}
	}
	checkHidden(machines(s, now.Add(2*time.Second)))
	missing := s
	missing.Systems = missing.Systems[:2]
	checkHidden(mergedMachines(beszel.View{Snapshot: s, Live: missing}, now))
	host := s.Systems[2]
	host.Status = "down"
	checkHidden(mergedMachines(beszel.View{Snapshot: s, Live: beszel.Snapshot{
		Generated: now, TTL: 3, Systems: []beszel.System{host},
	}}, now))
	if *s.Systems[0].Processor.Temperature != 54 || len(s.Systems[0].Processor.Temperatures) != 6 {
		t.Fatal("modified cached Beszel sample")
	}
}
