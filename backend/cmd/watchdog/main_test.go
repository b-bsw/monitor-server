package main

import (
	"testing"
	"time"
)

func TestOutageAndRecovery(t *testing.T) {
	state := outage{}
	start := time.Now()
	for i := 0; i < 2; i++ {
		if send, _ := state.observe(false, start.Add(time.Duration(i)*20*time.Second)); send {
			t.Fatal("alerted too early")
		}
	}
	at := start.Add(40 * time.Second)
	if send, recovered := state.observe(false, at); !send || recovered {
		t.Fatal("missing outage alert")
	}
	state.notified = true
	state.lastAlert = at
	if send, _ := state.observe(false, start.Add(2*time.Minute)); send {
		t.Fatal("duplicate alert during cooldown")
	}
	state.observe(true, start.Add(3*time.Minute))
	if send, recovered := state.observe(true, start.Add(3*time.Minute+20*time.Second)); !send || !recovered {
		t.Fatal("recovery was blocked by outage cooldown")
	}
}

func TestFailedDeliveryRetriesAndFlapping(t *testing.T) {
	state := outage{}
	now := time.Now()
	state.observe(false, now)
	state.observe(false, now.Add(20*time.Second))
	state.observe(true, now.Add(40*time.Second))
	if send, _ := state.observe(false, now.Add(time.Minute)); send {
		t.Fatal("did not reset consecutive failures")
	}
	state.observe(false, now.Add(80*time.Second))
	if send, _ := state.observe(false, now.Add(100*time.Second)); !send {
		t.Fatal("missing outage")
	}
	if send, _ := state.observe(false, now.Add(120*time.Second)); send {
		t.Fatal("failed notification retried too fast")
	}
	if send, _ := state.observe(false, now.Add(160*time.Second)); !send {
		t.Fatal("failed notification never retried")
	}
}
