package beszel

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
	Model    string   `json:"model,omitempty"`
	Arch     string   `json:"arch,omitempty"`
	MHz      *float64 `json:"mhz,omitempty"`
	Sockets  *int     `json:"sockets,omitempty"`
	Physical *int     `json:"physical,omitempty"`
	Logical  *int     `json:"logical,omitempty"`
	Caches   []string `json:"caches,omitempty"`
}

type LoadAverage struct {
	One     *float64 `json:"load1,omitempty"`
	Five    *float64 `json:"load5,omitempty"`
	Fifteen *float64 `json:"load15,omitempty"`
}

type DiskDetails struct {
	Free *float64 `json:"free_gib,omitempty"`
}

type MemoryDetails struct {
	Free  *uint64      `json:"free_bytes,omitempty"`
	Speed *MemorySpeed `json:"speed,omitempty"`
}

type MemorySpeed struct {
	Rates []uint32 `json:"rates_mts,omitempty"`
	Rated *bool    `json:"rated,omitempty"`
}

type Capacity struct {
	Total   *uint64  `json:"total_bytes,omitempty"`
	Used    *uint64  `json:"used_bytes,omitempty"`
	Free    *uint64  `json:"free_bytes,omitempty"`
	Percent *float64 `json:"used_percent,omitempty"`
}

type Filesystem struct {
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
	HardwareFields
	Disk DiskDetails   `json:"disk,omitzero"`
	RAM  MemoryDetails `json:"ram,omitzero"`
}

func (s System) Details() *Hardware {
	if len(s.PerCore) == 0 && s.CPUDetails == nil && s.Load == nil && s.Swap == nil &&
		len(s.Filesystems) == 0 && s.RAM.Free == nil && s.RAM.Speed == nil && s.Disk.Free == nil {
		return nil
	}
	return &Hardware{HardwareFields: s.HardwareFields, RAM: s.RAM.MemoryDetails, Disk: s.Disk.DiskDetails}
}
