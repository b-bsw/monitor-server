package agent

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/shirou/gopsutil/v4/disk"
)

func TestBlockRates(t *testing.T) {
	var s blockSampler
	start := time.Now()
	sample := func(v uint64, at time.Time) *Rates {
		_, rates := s.rows(map[string]disk.IOCountersStat{"sda": {ReadBytes: v * 100, WriteBytes: v * 200, ReadCount: v, WriteCount: v * 2}}, at)
		return rates["sda"]
	}
	if sample(10, start) != nil {
		t.Fatal("unexpected first rate")
	}
	got := sample(15, start.Add(2500*time.Millisecond))
	if got == nil || *got != (Rates{200, 400, 2, 4}) {
		t.Fatal(got)
	}
	if sample(0, start.Add(3*time.Second)) != nil || sample(1, start.Add(3*time.Second)) != nil {
		t.Fatal("counter reset or zero interval")
	}
}

func TestDiskProbes(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("PATH", dir)
	fresh := func() Report {
		return Report{Extra: map[string]any{}, Checks: map[string]bool{}, Errors: map[string]string{}}
	}
	missing := fresh()
	smart(&missing)
	inventory(&missing)
	h := diskSnapshot(&missing)
	if h.Errors["SMART"] != "unsupported" || h.Errors["devices"] != "unsupported" {
		t.Fatal(h)
	}
	install := func(name, body string) {
		if err := os.WriteFile(filepath.Join(dir, name), []byte("#!/bin/sh\n"+body), 0700); err != nil {
			t.Fatal(err)
		}
	}
	install("lsblk", `echo '{"blockdevices":[{"name":"sda","type":"disk","model":"A","size":"100000","rota":true,"children":[{"name":"sda1","type":"part","size":50000}]},{"name":"sdb","type":"disk","rota":"0"},{"name":"nvme0n1","type":"disk","size":2000000},{"name":"vda","type":"disk","rota":true}]}'`)
	install("smartctl", `case "$*" in
 --scan) printf '/dev/sda -d sat\n/dev/sdb\n/dev/nvme0 -d nvme\n';;
 *sda) echo '{"smart_status":{"passed":false},"power_on_time":{"hours":42}}'; exit 8;;
 *sdb) echo '{"smartctl":{"messages":[{"string":"Permission denied"}]}}';exit 2;;
 *nvme0) echo '{"smart_status":{"passed":true},"temperature":{"current":34},"nvme_smart_health_information_log":{"percentage_used":0}}';;
 esac`)
	r := fresh()
	smart(&r)
	inventory(&r)
	h = diskSnapshot(&r)
	devices := map[string]Device{}
	for _, d := range h.Devices {
		devices[d.Name] = d
	}
	a, b, n := devices["sda"], devices["sdb"], devices["nvme0n1"]
	if len(devices) != 5 || devices["sda1"].Kind != "part" || devices["vda"].Media != "Virtual" || a.Media != "HDD" || a.Model != "A" || a.Size != 100000 || a.Passed == nil || *a.Passed || !r.Checks["SMART /dev/sda failed"] || a.Hours == nil || *a.Hours != 42 {
		t.Fatal(h)
	}
	if b.Media != "SSD" || b.Passed != nil || h.Errors["SMART /dev/sdb"] != "permission denied" {
		t.Fatal(h)
	}
	if n.Media != "NVMe" || n.Size != 2000000 || n.Wear == nil || *n.Wear != 0 || n.Temperature == nil || *n.Temperature != 34 || n.Passed == nil || !*n.Passed {
		t.Fatal(h)
	}
}
