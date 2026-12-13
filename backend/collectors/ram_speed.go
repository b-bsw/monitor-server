package collectors

import (
	"encoding/binary"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"sync"
)

// Firmware settings are static until reboot. Never include module identifiers
// or raw firmware data in the metrics sent to clients.
type MemorySpeed struct {
	Rates []uint32 `json:"rates_mts"`
	Rated bool     `json:"rated"`
}

type memoryRates struct {
	configured, rated []uint32
}

func (m *memoryRates) add(configured bool, rate uint32) {
	if rate == 0 || rate == 0xffff || rate == 0xffffffff {
		return
	}
	if configured {
		m.configured = append(m.configured, rate)
	} else {
		m.rated = append(m.rated, rate)
	}
}

func (m memoryRates) speed() *MemorySpeed {
	rates := m.configured
	if len(rates) == 0 {
		rates = m.rated
	}
	if len(rates) == 0 {
		return nil
	}
	slices.Sort(rates)
	return &MemorySpeed{Rates: slices.Compact(rates), Rated: len(m.configured) == 0}
}

func (m *memoryRates) readUdev(data string) {
	for _, line := range strings.Split(data, "\n") {
		key, value, ok := strings.Cut(line, "=")
		if !ok || !strings.HasPrefix(key, "E:MEMORY_DEVICE_") || !strings.HasSuffix(key, "_SPEED_MTS") {
			continue
		}
		rate, err := strconv.ParseUint(value, 10, 32)
		if err == nil {
			m.add(strings.HasSuffix(key, "_CONFIGURED_SPEED_MTS"), uint32(rate))
		}
	}
}

// SMBIOS Type 17. Only read the formatted fields of populated memory slots.
func (m *memoryRates) readDevice(raw []byte) {
	if len(raw) < 2 || raw[0] != 17 || int(raw[1]) > len(raw) {
		return
	}
	data := raw[:raw[1]]
	if len(data) < 0x17 || binary.LittleEndian.Uint16(data[0x0c:]) == 0 {
		return
	}
	speed := func(offset, extended int) uint32 {
		if len(data) < offset+2 {
			return 0
		}
		rate := binary.LittleEndian.Uint16(data[offset:])
		if rate == 0xffff && len(data) >= extended+4 {
			return binary.LittleEndian.Uint32(data[extended:])
		}
		return uint32(rate)
	}
	m.add(false, speed(0x15, 0x54))
	m.add(true, speed(0x20, 0x58))
}

var memorySpeed = sync.OnceValue(func() *MemorySpeed {
	var rates memoryRates
	for _, path := range []string{"/host/dmi-memory", "/run/udev/data/+dmi:id"} {
		if data, err := os.ReadFile(path); err == nil {
			rates.readUdev(string(data))
			if len(rates.configured) > 0 {
				return rates.speed()
			}
		}
	}
	files, _ := filepath.Glob("/sys/firmware/dmi/entries/17-*/raw")
	for _, file := range files {
		if data, err := os.ReadFile(file); err == nil {
			rates.readDevice(data)
		}
	}
	return rates.speed()
})
