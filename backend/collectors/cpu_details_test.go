package collectors

import (
	"github.com/shirou/gopsutil/v4/cpu"
	"os"
	"path/filepath"
	"testing"
)

func TestTopology(t *testing.T) {
	root := t.TempDir()
	dir := filepath.Join(root, "cpu0/cache/index0")
	if err := os.MkdirAll(dir, 0700); err != nil {
		t.Fatal(err)
	}
	for k, v := range map[string]string{"level": "1", "size": "32K", "type": "Data"} {
		if err := os.WriteFile(filepath.Join(dir, k), []byte(v), 0600); err != nil {
			t.Fatal(err)
		}
	}
	info := []cpu.InfoStat{{PhysicalID: "0", CoreID: "0", ModelName: "test"}, {PhysicalID: "0", CoreID: "0"}, {PhysicalID: "1", CoreID: "0"}}
	d := topology(info, "amd64", root)
	if d.Sockets != 2 || d.Physical != 2 || d.Model != "test" || len(d.Caches) != 1 || d.Caches[0] != "L1 Data · 32K" {
		t.Fatal(d)
	}
	top := filepath.Join(root, "cpu0/topology")
	if err := os.MkdirAll(top, 0700); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"physical_package_id", "core_id"} {
		if err := os.WriteFile(filepath.Join(top, name), []byte("0\n"), 0600); err != nil {
			t.Fatal(err)
		}
	}
	if v := topology([]cpu.InfoStat{{CPU: 0}}, "arm64", root); v.Sockets != 1 || v.Physical != 1 {
		t.Fatal(v)
	}
	arm := topology([]cpu.InfoStat{{ModelName: "Cortex"}}, "arm64", t.TempDir())
	if arm.Arch != "arm64" || arm.Sockets != 0 || arm.Physical != 0 || len(arm.Caches) != 0 {
		t.Fatal(arm)
	}
}
func TestTimeShares(t *testing.T) {
	a := cpu.TimesStat{User: 10, Idle: 8}
	b := cpu.TimesStat{User: 12, Idle: 9, Guest: 1, Steal: 1}
	s := timeShares(a, b)
	if s["user"] != 50 || s["idle"] != 25 || s["steal"] != 25 || timeShares(b, a) != nil || timeShares(b, b) != nil {
		t.Fatal(s)
	}
}
func TestCPUSensors(t *testing.T) {
	var v CPUTempInfo
	v.add("nvme_composite", 47)
	v.add("cpu-thermal", 0)
	if v.Available {
		t.Fatal(v)
	}
	v.add("coretemp_package_id_0", 54)
	v.add("cpu-thermal", 60)
	if len(v.Sensors) != 2 || v.Celsius != 60 {
		t.Fatal(v)
	}
}
