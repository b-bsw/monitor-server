package collectors

import (
	"bufio"
	"math"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"

	"github.com/shirou/gopsutil/v4/cpu"
	"github.com/shirou/gopsutil/v4/sensors"
)

type CPUDetails struct {
	Model    string             `json:"model,omitempty"`
	Arch     string             `json:"arch"`
	Sockets  int                `json:"sockets,omitempty"`
	Physical int                `json:"physical,omitempty"`
	Caches   []string           `json:"caches,omitempty"`
	MHz      float64            `json:"mhz,omitempty"`
	Times    map[string]float64 `json:"times,omitempty"`
}

type CPUSensor struct {
	Name    string  `json:"name"`
	Celsius float64 `json:"celsius"`
}

type CPUSampler struct {
	mu       sync.Mutex
	previous *cpu.TimesStat
}

func readValue(path string) string {
	b, _ := os.ReadFile(path)
	return strings.TrimSpace(string(b))
}

func topology(info []cpu.InfoStat, arch, root string) CPUDetails {
	d := CPUDetails{Arch: arch}
	sockets, cores := map[string]bool{}, map[[2]string]bool{}
	for _, i := range info {
		if d.Model == "" {
			d.Model = strings.TrimSpace(i.ModelName)
		}
		// ARM systems may provide topology only through sysfs.
		dir := filepath.Join(root, "cpu"+strconv.Itoa(int(i.CPU)), "topology")
		if i.PhysicalID == "" {
			i.PhysicalID = readValue(dir + "/physical_package_id")
		}
		if i.CoreID == "" {
			i.CoreID = readValue(dir + "/core_id")
		}
		if i.PhysicalID != "" && i.PhysicalID != "-1" {
			sockets[i.PhysicalID] = true
			if i.CoreID != "" && i.CoreID != "-1" {
				cores[[2]string{i.PhysicalID, i.CoreID}] = true
			}
		}
	}
	d.Sockets, d.Physical = len(sockets), len(cores)
	indexes, _ := filepath.Glob(filepath.Join(root, "cpu0/cache/index*"))
	for _, dir := range indexes {
		level, kind, size := readValue(dir+"/level"), readValue(dir+"/type"), readValue(dir+"/size")
		if level != "" && size != "" {
			d.Caches = append(d.Caches, "L"+level+" "+kind+" · "+size)
		}
	}
	return d
}

var hardware = sync.OnceValue(func() CPUDetails {
	info, _ := cpu.Info()
	return topology(info, runtime.GOARCH, "/sys/devices/system/cpu")
})

// Prefer the current scaling frequency. Some guests only expose MHz in cpuinfo.
func frequency() float64 {
	if khz, err := strconv.ParseUint(readValue("/sys/devices/system/cpu/cpu0/cpufreq/scaling_cur_freq"), 10, 64); err == nil && khz > 0 {
		return float64(khz) / 1000
	}
	f, err := os.Open("/proc/cpuinfo")
	if err != nil {
		return 0
	}
	defer f.Close()
	scanner := bufio.NewScanner(f)
	for scanner.Scan() {
		k, v, _ := strings.Cut(scanner.Text(), ":")
		if strings.TrimSpace(k) == "cpu MHz" {
			mhz, _ := strconv.ParseFloat(strings.TrimSpace(v), 64)
			if mhz > 0 && !math.IsInf(mhz, 0) {
				return mhz
			}
		}
		if scanner.Text() == "" {
			break
		}
	}
	return 0
}

// Linux already includes guest time in user and nice counters.
func timeShares(p, n cpu.TimesStat) map[string]float64 {
	deltas := map[string]float64{"user": n.User - p.User, "system": n.System - p.System, "idle": n.Idle - p.Idle, "nice": n.Nice - p.Nice, "iowait": n.Iowait - p.Iowait, "irq": n.Irq - p.Irq, "softirq": n.Softirq - p.Softirq, "steal": n.Steal - p.Steal}
	total := 0.0
	for _, v := range deltas {
		if v < 0 {
			return nil
		}
		total += v
	}
	if total == 0 {
		return nil
	}
	for k, v := range deltas {
		deltas[k] = v * 100 / total
	}
	return deltas
}

func (s *CPUSampler) Sample() (*CPUDetails, []cpu.TimesStat, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	d := hardware()
	d.MHz = frequency()
	times, err := cpu.Times(false)
	if err != nil || len(times) == 0 {
		s.previous = nil
		return &d, times, err
	}
	if s.previous != nil {
		d.Times = timeShares(*s.previous, times[0])
	}
	s.previous = &times[0]
	return &d, times, nil
}

func (t *CPUTempInfo) add(name string, c float64) {
	if !(c > 0 && c < 150) {
		return
	}
	lower := strings.ToLower(name)
	for _, key := range []string{"coretemp", "k10temp", "zenpower", "cpu", "x86_pkg_temp", "soc_thermal", "soc-thermal"} {
		if strings.Contains(lower, key) {
			t.Sensors = append(t.Sensors, CPUSensor{Name: name, Celsius: c})
			if c > t.Celsius {
				t.Celsius = c
			}
			t.Available = true
			return
		}
	}
}
func GetCPUTemp() CPUTempInfo {
	var t CPUTempInfo
	temps, _ := sensors.SensorsTemperatures()
	for _, v := range temps {
		t.add(v.SensorKey, v.Temperature)
	}
	if !t.Available {
		zones, _ := filepath.Glob("/sys/class/thermal/thermal_zone*")
		for _, dir := range zones {
			value, _ := strconv.ParseFloat(readValue(dir+"/temp"), 64)
			t.add(readValue(dir+"/type"), value/1000)
		}
	}
	return t
}
