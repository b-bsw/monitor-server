package collectors

import (
	"net"
	"os"
	"strings"

	"github.com/shirou/gopsutil/v4/cpu"
	"github.com/shirou/gopsutil/v4/host"
)

type HostInfo struct {
	Hostname        string   `json:"hostname"`
	OS              string   `json:"os"`
	Platform        string   `json:"platform"`
	PlatformVersion string   `json:"platform_version"`
	KernelVersion   string   `json:"kernel_version"`
	CPUModel        string   `json:"cpu_model"`
	LocalIPs        []string `json:"local_ips"`
}

func GetHostInfo() (HostInfo, error) {
	info, err := host.Info()
	if err != nil {
		return HostInfo{}, err
	}

	// Try to read host OS from /proc/1/root/etc/os-release (requires pid:host + SYS_PTRACE)
	platform, platformVersion := info.Platform, info.PlatformVersion
	if m := readOSRelease("/proc/1/root/etc/os-release"); m != nil {
		if v := m["ID"]; v != "" {
			platform = v
		}
		if v := m["VERSION_ID"]; v != "" {
			platformVersion = v
		}
	}

	cpuModel := ""
	if cpuInfos, err := cpu.Info(); err == nil && len(cpuInfos) > 0 {
		cpuModel = cpuInfos[0].ModelName
	}

	return HostInfo{
		Hostname:        info.Hostname,
		OS:              info.OS,
		Platform:        platform,
		PlatformVersion: platformVersion,
		KernelVersion:   info.KernelVersion,
		CPUModel:        cpuModel,
		LocalIPs:        hostLocalIPs(),
	}, nil
}

// readOSRelease parses KEY="VALUE" pairs from an os-release file
func readOSRelease(path string) map[string]string {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil
	}
	m := map[string]string{}
	for _, line := range strings.Split(string(data), "\n") {
		parts := strings.SplitN(line, "=", 2)
		if len(parts) == 2 {
			m[parts[0]] = strings.Trim(parts[1], `"`)
		}
	}
	return m
}

// hostLocalIPs reads /proc/1/net/fib_trie to get LOCAL IPs from the host network namespace.
// Falls back to container interfaces when not available.
func hostLocalIPs() []string {
	ips := parseFibTrie("/proc/1/net/fib_trie")
	if len(ips) > 0 {
		return ips
	}
	return containerLocalIPs()
}

// parseFibTrie extracts /32 host LOCAL addresses from a Linux fib_trie file.
// Format: leaf lines are "   |-- <ip>" followed by "      /32 host LOCAL"
func parseFibTrie(path string) []string {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil
	}

	var result []string
	seen := map[string]bool{}
	var lastIP string

	for _, line := range strings.Split(string(data), "\n") {
		trimmed := strings.TrimSpace(line)

		// leaf node line: "|-- 192.168.1.1" or "+-- 192.168.1.0/24 ..."
		if strings.HasPrefix(trimmed, "|-- ") {
			candidate := strings.TrimPrefix(trimmed, "|-- ")
			if net.ParseIP(candidate) != nil {
				lastIP = candidate
			}
			continue
		}

		if strings.Contains(trimmed, "/32 host LOCAL") && lastIP != "" {
			ip := lastIP
			lastIP = ""
			if seen[ip] {
				continue
			}
			seen[ip] = true
			// skip loopback and Docker bridge ranges
			parsed := net.ParseIP(ip)
			if parsed == nil || parsed.IsLoopback() {
				continue
			}
			result = append(result, ip)
		} else if !strings.HasPrefix(trimmed, "/") {
			lastIP = ""
		}
	}
	return result
}

func containerLocalIPs() []string {
	var ips []string
	ifaces, err := net.Interfaces()
	if err != nil {
		return ips
	}
	for _, iface := range ifaces {
		if iface.Flags&net.FlagLoopback != 0 || iface.Flags&net.FlagUp == 0 {
			continue
		}
		addrs, _ := iface.Addrs()
		for _, addr := range addrs {
			var ip net.IP
			switch v := addr.(type) {
			case *net.IPNet:
				ip = v.IP
			case *net.IPAddr:
				ip = v.IP
			}
			if ip != nil && !ip.IsLoopback() && ip.To4() != nil {
				ips = append(ips, ip.String())
			}
		}
	}
	return ips
}
