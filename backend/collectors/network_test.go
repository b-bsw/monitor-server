package collectors

import (
	"testing"
	"time"
)

func TestNetworkRates(t *testing.T) {
	now := time.Now()
	old := []NetworkInfo{{Interface: "eth0", Index: 2, BytesSent: 10, BytesRecv: 20}}
	rows := []NetworkInfo{{Interface: "eth0", Index: 2, BytesSent: 20, BytesRecv: 50}}
	NetworkRates(rows, old, now, now.Add(-2*time.Second))
	if !rows[0].RateValid || rows[0].SendRate != 5 || rows[0].RecvRate != 15 {
		t.Fatal(rows)
	}
	for _, p := range [][]NetworkInfo{nil, {{Interface: "eth0", Index: 3}}, {{Interface: "eth0", Index: 2, BytesRecv: 51}}, {{Interface: "eth1", Index: 2}}} {
		NetworkRates(rows, p, now, now.Add(-time.Second))
		if rows[0].RateValid || rows[0].RecvRate != 0 {
			t.Fatal(rows)
		}
	}
}
func TestInterfaceKinds(t *testing.T) {
	for name, want := range map[string]string{"vmbr0": "Bridge", "docker0": "Bridge", "eno1.55": "VLAN", "veth124": "Virtual", "lo": "Loopback", "eno1": "Physical"} {
		if got := networkKind(name, func(k string) bool { return name == "eno1" && k == "device" }); got != want {
			t.Fatal(name, got)
		}
	}
}

func TestNetworkSummary(t *testing.T) {
	rows := []NetworkInfo{{Kind: "Loopback"}, {Kind: "Bridge", State: "up", Addresses: []string{"10.0.0.2"}}, {Kind: "Physical", State: "up"}}
	markSummaryLinks(rows)
	if rows[0].Summary || rows[1].Summary || !rows[2].Summary {
		t.Fatal(rows)
	}
	markSummaryLinks(rows[:2])
	if !rows[1].Summary {
		t.Fatal("missing virtual interface fallback")
	}
}
