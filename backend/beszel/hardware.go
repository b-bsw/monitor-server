package beszel

import "time"

// Processor matches the nested CPU sample in api-beszel 1.3 and 1.4.
type Processor struct {
	Usage             *float64            `json:"usage_percent"`
	PerCore           []*float64          `json:"per_core_percent"`
	Breakdown         map[string]*float64 `json:"breakdown_percent"`
	Temperature       *float64            `json:"temperature_c"`
	Temperatures      map[string]*float64 `json:"temperatures_c"`
	TemperatureScope  string              `json:"temperature_scope"`
	TemperatureHostID string              `json:"temperature_host_id"`
	Load              *struct {
		One     *float64 `json:"m1"`
		Five    *float64 `json:"m5"`
		Fifteen *float64 `json:"m15"`
	} `json:"load_average"`
	Model      string `json:"model"`
	ModelScope string `json:"model_scope"`
	Arch       string `json:"arch"`
	Physical   *int   `json:"physical_cores"`
	Logical    *int   `json:"logical_cpus"`
	Sockets    *int   `json:"sockets"`
}

type Inventory struct {
	Source  string    `json:"source,omitempty"`
	Scope   string    `json:"scope,omitempty"`
	State   string    `json:"state,omitempty"`
	Sampled time.Time `json:"sampled_at,omitzero"`
	TTL     int64     `json:"stale_after_seconds,omitempty"`
}

// A cached snapshot can outlive its inventory. Missing metadata is allowed
// for older feeds, which use the enclosing sample's lifetime.
func (i *Inventory) current(now time.Time) bool {
	if i == nil {
		return true
	}
	if i.State == "missing" || i.State == "stale" || i.Sampled.IsZero() {
		return false
	}
	ttl := i.TTL
	if ttl <= 0 {
		ttl = 300
	}
	return now.Sub(i.Sampled).Abs() <= time.Duration(min(ttl, 300))*time.Second
}

// HardwareFields extends a system in snapshot, live and stream responses.
// Keep these separate from scalar history metrics, including for large hosts.
type HardwareFields struct {
	PerCore     []*float64   `json:"cpu_per_core_percent,omitempty"`
	CPUDetails  *CPUDetails  `json:"cpu_details,omitempty"`
	Load        *LoadAverage `json:"load_average,omitempty"`
	Swap        *Capacity    `json:"swap,omitempty"`
	Filesystems []Filesystem `json:"filesystems,omitempty"`
}

type CPUDetails struct {
	ModelScope          string              `json:"model_scope,omitempty"`
	Temperature         *float64            `json:"temperature_c,omitempty"`
	Temperatures        map[string]*float64 `json:"temperatures_c,omitempty"`
	TemperatureScope    string              `json:"temperature_scope,omitempty"`
	TemperatureHostID   string              `json:"temperature_host_id,omitempty"`
	TemperatureHostName string              `json:"temperature_host_name,omitempty"`
	TemperatureSampled  time.Time           `json:"temperature_sampled_at,omitzero"`
	Breakdown           map[string]*float64 `json:"breakdown_percent,omitempty"`
	Model               string              `json:"model,omitempty"`
	Arch                string              `json:"arch,omitempty"`
	MHz                 *float64            `json:"mhz,omitempty"`
	Sockets             *int                `json:"sockets,omitempty"`
	Physical            *int                `json:"physical,omitempty"`
	Logical             *int                `json:"logical,omitempty"`
	Caches              []string            `json:"caches,omitempty"`
}

type LoadAverage struct {
	One     *float64 `json:"load1,omitempty"`
	Five    *float64 `json:"load5,omitempty"`
	Fifteen *float64 `json:"load15,omitempty"`
}

type Inodes struct {
	Total   *uint64  `json:"total,omitempty"`
	Used    *uint64  `json:"used,omitempty"`
	Free    *uint64  `json:"free,omitempty"`
	Percent *float64 `json:"used_percent,omitempty"`
}

type DiskDetails struct {
	Device     string   `json:"device,omitempty"`
	Filesystem string   `json:"filesystem,omitempty"`
	Inodes     *Inodes  `json:"inodes,omitempty"`
	Read       *uint64  `json:"read_bytes_per_second,omitempty"`
	Write      *uint64  `json:"write_bytes_per_second,omitempty"`
	Free       *float64 `json:"free_gib,omitempty"`
}

type MemoryDetails struct {
	Remaining   *uint64      `json:"remaining_bytes,omitempty"`
	BufferCache *uint64      `json:"buffer_cache_bytes,omitempty"`
	ZFSArc      *uint64      `json:"zfs_arc_bytes,omitempty"`
	Free        *uint64      `json:"free_bytes,omitempty"`
	Speed       *MemorySpeed `json:"speed,omitempty"`
}

type MemorySpeed struct {
	Scope string   `json:"scope,omitempty"`
	Type  string   `json:"type,omitempty"`
	Rates []uint32 `json:"rates_mts,omitempty"`
	Rated *bool    `json:"rated,omitempty"`
}

type Capacity struct {
	Source  string   `json:"source,omitempty"`
	Total   *uint64  `json:"total_bytes,omitempty"`
	Used    *uint64  `json:"used_bytes,omitempty"`
	Free    *uint64  `json:"free_bytes,omitempty"`
	Percent *float64 `json:"used_percent,omitempty"`
}

type Filesystem struct {
	MajorMinor string  `json:"major_minor,omitempty"`
	Available  *uint64 `json:"available_bytes,omitempty"`
	Inodes     *Inodes `json:"inodes,omitempty"`
	Capacity
	Path        string  `json:"path"`
	Device      string  `json:"device,omitempty"`
	Filesystem  string  `json:"filesystem,omitempty"`
	InodesTotal *uint64 `json:"inodes_total,omitempty"`
	InodesFree  *uint64 `json:"inodes_free,omitempty"`
}

// Hardware carries only additional readings. RAM and primary disk totals
// remain in the existing machine Values map.
type Hardware struct {
	Inventory *Inventory `json:"inventory,omitempty"`
	HardwareFields
	Disk DiskDetails   `json:"disk,omitzero"`
	RAM  MemoryDetails `json:"ram,omitzero"`
}

func (s *System) CPUUsage() *float64 {
	if s.Processor != nil && s.Processor.Usage != nil {
		return s.Processor.Usage
	}
	return s.CPU
}

// Normalize both schemas without changing the shared snapshot or adding
// per-core and mount readings to the history table.
func (s *System) Details(now time.Time) *Hardware {
	h := Hardware{HardwareFields: s.HardwareFields, RAM: s.RAM.MemoryDetails, Disk: s.Disk.DiskDetails, Inventory: s.Inventory}
	current := s.Inventory.current(now)
	if c := s.Processor; c != nil {
		h.PerCore = c.PerCore
		d := CPUDetails{
			Logical: c.Logical, Breakdown: c.Breakdown,
			Temperature: c.Temperature, Temperatures: c.Temperatures,
			TemperatureScope: c.TemperatureScope, TemperatureHostID: c.TemperatureHostID,
		}
		if current {
			d.Model, d.ModelScope, d.Arch, d.Physical, d.Sockets = c.Model, c.ModelScope, c.Arch, c.Physical, c.Sockets
		}
		if d.Model != "" || d.Arch != "" || d.Physical != nil || d.Sockets != nil || d.Logical != nil ||
			d.Temperature != nil || len(d.Temperatures) > 0 || d.TemperatureScope != "" || len(d.Breakdown) > 0 {
			h.CPUDetails = &d
		}
		if l := c.Load; l != nil && (l.One != nil || l.Five != nil || l.Fifteen != nil) {
			h.Load = &LoadAverage{One: l.One, Five: l.Five, Fifteen: l.Fifteen}
		}
	}
	if current {
		if speed := s.memorySpeed(); speed != nil {
			h.RAM.Speed = speed
		}
		if s.Disk.Mounts != nil {
			h.Filesystems = make([]Filesystem, 0, len(s.Disk.Mounts))
			for _, m := range s.Disk.Mounts {
				f := m.Filesystem
				f.Path = m.Mountpoint
				h.Filesystems = append(h.Filesystems, f)
			}
		}
	} else {
		h.Inventory = nil
		h.RAM.Speed = nil
		h.Disk.Device, h.Disk.Filesystem, h.Disk.Inodes = "", "", nil
		h.Filesystems = nil
		if h.Swap != nil && h.Swap.Source == "inventory" {
			h.Swap = nil
		}
	}
	if h.Swap != nil && h.Swap.Total == nil && h.Swap.Used == nil && h.Swap.Free == nil && h.Swap.Percent == nil {
		h.Swap = nil
	}
	if len(h.PerCore) == 0 && h.CPUDetails == nil && h.Load == nil && h.Swap == nil &&
		len(h.Filesystems) == 0 && h.RAM == (MemoryDetails{}) && h.Disk == (DiskDetails{}) {
		return nil
	}
	return &h
}

func (s *System) memorySpeed() *MemorySpeed {
	speed := MemorySpeed{Scope: s.RAM.SpeedScope, Type: s.RAM.SpeedType}
	for _, rate := range s.RAM.SpeedsMTs {
		if rate != nil {
			speed.Rates = append(speed.Rates, *rate)
		}
	}
	if len(speed.Rates) == 0 && s.RAM.SpeedMTs != nil {
		speed.Rates = []uint32{*s.RAM.SpeedMTs}
	}
	if len(speed.Rates) == 0 {
		return nil
	}
	return &speed
}
