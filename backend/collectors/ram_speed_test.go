package collectors

import (
	"encoding/binary"
	"slices"
	"testing"
)

func TestMemorySpeedUdev(t *testing.T) {
	var rates memoryRates
	rates.readUdev("E:MEMORY_DEVICE_0_SPEED_MTS=5600\nE:MEMORY_DEVICE_1_CONFIGURED_SPEED_MTS=0\nE:MEMORY_DEVICE_2_CONFIGURED_SPEED_MTS=unknown")
	if got := rates.speed(); got == nil || !got.Rated || !slices.Equal(got.Rates, []uint32{5600}) {
		t.Fatal(got)
	}
	rates.readUdev("E:MEMORY_DEVICE_0_CONFIGURED_SPEED_MTS=5200\nE:MEMORY_DEVICE_1_CONFIGURED_SPEED_MTS=4800\nE:MEMORY_DEVICE_2_CONFIGURED_SPEED_MTS=5200")
	if got := rates.speed(); got == nil || got.Rated || !slices.Equal(got.Rates, []uint32{4800, 5200}) {
		t.Fatal(got)
	}
}

func TestMemorySpeedDMI(t *testing.T) {
	var rates memoryRates
	data := make([]byte, 0x5c)
	data[0], data[1] = 17, byte(len(data))
	binary.LittleEndian.PutUint16(data[0x15:], 3200)
	binary.LittleEndian.PutUint16(data[0x20:], 2666)
	rates.readDevice(data)
	data[0x0c] = 1
	for i := 0; i < len(data); i++ {
		rates.readDevice(data[:i])
	}
	if rates.speed() != nil {
		t.Fatal("empty or truncated slot reported a speed")
	}
	rates.readDevice(data)
	if got := rates.speed(); got == nil || got.Rated || !slices.Equal(got.Rates, []uint32{2666}) {
		t.Fatal(got)
	}
	binary.LittleEndian.PutUint16(data[0x20:], 0xffff)
	binary.LittleEndian.PutUint32(data[0x58:], 72000)
	rates.readDevice(data)
	if got := rates.speed(); !slices.Equal(got.Rates, []uint32{2666, 72000}) {
		t.Fatal(got)
	}
}
