package agent

import (
	"errors"
	"github.com/shirou/gopsutil/v4/cpu"
	"github.com/shirou/gopsutil/v4/disk"
	"github.com/shirou/gopsutil/v4/mem"
	psnet "github.com/shirou/gopsutil/v4/net"
	"github.com/shirou/gopsutil/v4/process"
	"monitor-server/collectors"
	"os"
	"strconv"
	"strings"
	"time"
)

type Socket struct {
	Protocol, Local, Remote, State, Process string
	PID                                     int32
}
type Report struct {
	Host               collectors.HostInfo
	CPU                collectors.CPUInfo
	RAM                collectors.RAMInfo
	Swap               collectors.SwapInfo
	Load               collectors.LoadAvgInfo
	Uptime             collectors.UptimeInfo
	Temperature        collectors.CPUTempInfo
	Disks              []collectors.DiskInfo
	Processes          []collectors.ProcessInfo
	Containers         []collectors.ContainerInfo
	Services           []collectors.SystemdUnit
	Ports, Connections []Socket
	Extra              map[string]any
	Errors             map[string]string
	Checks             map[string]bool
}

func result[T any](r *Report, key string) func(T, error) T {
	return func(v T, err error) T {
		if err != nil {
			r.Errors[key] = "unavailable"
			if errors.Is(err, os.ErrPermission) {
				r.Errors[key] = "permission denied"
			}
		}
		return v
	}
}
func Sockets() ([]Socket, []Socket, error) {
	all, err := psnet.Connections("inet")
	ports, active := []Socket{}, []Socket{}
	names := map[int32]string{}
	for _, s := range all {
		proto := "TCP"
		if s.Type == 2 {
			proto = "UDP"
		}
		if _, ok := names[s.Pid]; !ok && s.Pid > 0 {
			names[s.Pid] = ""
			if p, e := process.NewProcess(s.Pid); e == nil {
				names[s.Pid], _ = p.Name()
			}
		}
		addr := func(a psnet.Addr) string {
			ip := a.IP
			if strings.Contains(ip, ":") {
				ip = "[" + ip + "]"
			}
			return ip + ":" + strconv.Itoa(int(a.Port))
		}
		row := Socket{proto, addr(s.Laddr), "", s.Status, names[s.Pid], s.Pid}
		if proto == "UDP" && s.Raddr.Port == 0 {
			row.State = "BOUND"
		}
		if proto == "UDP" && s.Raddr.Port != 0 {
			row.State = "CONNECTED"
		}
		if s.Status == "LISTEN" || proto == "UDP" {
			ports = append(ports, row)
		}
		if s.Raddr.Port != 0 {
			row.Remote = addr(s.Raddr)
			active = append(active, row)
		}
	}
	return ports, active, err
}

type Sampler struct {
	last               time.Time
	io                 map[string]disk.IOCountersStat
	network            map[string]psnet.IOCountersStat
	ports, connections []Socket
	socketErr          error
	socketAt           time.Time
}

func (s *Sampler) Sample() Report {
	r := Report{Errors: map[string]string{}, Extra: map[string]any{}, Checks: map[string]bool{}}
	r.Host = result[collectors.HostInfo](&r, "host")(collectors.GetHostInfo())
	if r.Host.Hostname == "" {
		r.Host.Hostname, _ = os.Hostname()
	}
	r.CPU = result[collectors.CPUInfo](&r, "cpu")(collectors.GetCPU())
	r.RAM = result[collectors.RAMInfo](&r, "ram")(collectors.GetRAM())
	r.Load = result[collectors.LoadAvgInfo](&r, "load")(collectors.GetLoadAvg())
	r.Swap = result[collectors.SwapInfo](&r, "swap")(collectors.GetSwap())
	r.Uptime = result[collectors.UptimeInfo](&r, "uptime")(collectors.GetUptime())
	r.Temperature = collectors.GetCPUTemp()
	r.Processes = result[[]collectors.ProcessInfo](&r, "processes")(collectors.GetTopProcesses(0))
	r.Disks = result[[]collectors.DiskInfo](&r, "disk")(collectors.GetDisks())
	if time.Since(s.socketAt) >= 9500*time.Millisecond {
		s.ports, s.connections, s.socketErr = Sockets()
		s.socketAt = time.Now()
	}
	r.Ports, r.Connections = s.ports, s.connections
	if s.socketErr != nil {
		r.Errors["ports"] = "unavailable"
	}
	r.Extra["cores"] = result[[]float64](&r, "cores")(collectors.GetPerCoreCPU())
	r.Extra["cpu times"] = result[[]cpu.TimesStat](&r, "cpu times")(cpu.Times(false))
	if v, e := mem.VirtualMemory(); e == nil {
		r.Extra["available bytes"] = v.Available
	}
	if v, e := cpu.Info(); e == nil && len(v) > 0 {
		r.Extra["MHz"] = v[0].Mhz
	}
	for _, p := range r.Processes {
		if proc, e := process.NewProcess(p.PID); e == nil {
			info := map[string]any{"pid": p.PID, "process": p.Name}
			if u, e := proc.Username(); e == nil {
				info["user"] = u
			}
			if io, e := proc.IOCounters(); e == nil {
				info["read bytes"] = io.ReadBytes
				info["write bytes"] = io.WriteBytes
			}
			rows, _ := r.Extra["process IO"].([]map[string]any)
			r.Extra["process IO"] = append(rows, info)
		}
	}
	now := time.Now()
	elapsed := now.Sub(s.last).Seconds()
	rate := func(a, b uint64) float64 {
		if a < b {
			return 0
		}
		return float64(a-b) / elapsed
	}
	ios := result[map[string]disk.IOCountersStat](&r, "block IO")(disk.IOCounters())
	rows := []map[string]any{}
	for name, v := range ios {
		row := map[string]any{"device": name, "read bytes": v.ReadBytes, "write bytes": v.WriteBytes}
		if prev, ok := s.io[name]; ok {
			row["read B/s"] = rate(v.ReadBytes, prev.ReadBytes)
			row["write B/s"] = rate(v.WriteBytes, prev.WriteBytes)
			ops := rate(v.ReadCount+v.WriteCount, prev.ReadCount+prev.WriteCount)
			row["IOPS"] = ops
			row["util %"] = rate(v.IoTime, prev.IoTime) / 10
			if ops > 0 {
				row["latency ms"] = rate(v.ReadTime+v.WriteTime, prev.ReadTime+prev.WriteTime) / ops
			}
		}
		rows = append(rows, row)
	}
	r.Extra["block IO"] = rows
	s.io = ios
	r.Extra["interfaces"] = result[psnet.InterfaceStatList](&r, "interfaces")(psnet.Interfaces())
	network := map[string]psnet.IOCountersStat{}
	rows = nil
	for _, v := range result[[]psnet.IOCountersStat](&r, "network")(psnet.IOCounters(true)) {
		network[v.Name] = v
		row := map[string]any{"interface": v.Name, "in bytes": v.BytesRecv, "out bytes": v.BytesSent, "packets": v.PacketsRecv + v.PacketsSent, "drops": v.Dropin + v.Dropout, "errors": v.Errin + v.Errout}
		if prev, ok := s.network[v.Name]; ok {
			row["in B/s"] = rate(v.BytesRecv, prev.BytesRecv)
			row["out B/s"] = rate(v.BytesSent, prev.BytesSent)
		}
		rows = append(rows, row)
	}
	r.Extra["network"] = rows
	s.network = network
	s.last = now
	return r
}
