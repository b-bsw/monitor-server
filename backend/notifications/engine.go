package notifications

import (
	"fmt"
	"strings"
	"time"
)

type Observation struct {
	Sample           time.Time     `json:"-"`
	MaxGap           time.Duration `json:"-"`
	Flag             bool
	Unit             string `json:",omitempty"`
	Key, Label       string
	Value, Threshold float64
}
type incident struct {
	since, lastSeen, lastSent time.Time
	active                    bool
}
type Engine struct{ states map[string]*incident }
type Notice struct {
	Title, Message string
	Recovery       bool
	keys           []string
	omitted        int
}

func (n *Notice) add(key, line string) {
	n.keys = append(n.keys, key)
	if len(n.Message)+len(line) <= 2800 {
		n.Message += line
	} else {
		n.omitted++
	}
}

// Evaluate groups incidents into at most one alert and one recovery per sample.
// Missing metrics never imply recovery. Delivery is committed only on success.
func (e *Engine) Evaluate(now time.Time, s Settings, observations []Observation) []Notice {
	if e.states == nil {
		e.states = map[string]*incident{}
	}
	warning := Notice{Title: "Server resource alert"}
	recovery := Notice{Title: "Server recovered", Recovery: true}
	for _, o := range observations {
		if o.Threshold <= 0 {
			delete(e.states, o.Key)
			continue
		}
		st := e.states[o.Key]
		if st == nil {
			if o.Value < o.Threshold {
				continue
			}
			st = &incident{}
			e.states[o.Key] = st
		}
		sample, gap := o.Sample, o.MaxGap
		if sample.IsZero() {
			sample = now
		}
		if gap <= 0 {
			gap = 30 * time.Second
		}
		if !sample.After(st.lastSeen) || now.Sub(sample) > gap || sample.Sub(now) > gap {
			continue
		}
		if !st.lastSeen.IsZero() && sample.Sub(st.lastSeen) > gap {
			st.since = time.Time{}
		}
		st.lastSeen = sample
		unit := o.Unit
		if unit == "" {
			unit = "%"
		}
		if o.Value >= o.Threshold {
			if st.since.IsZero() {
				st.since = sample
			}
			if sample.Sub(st.since) >= time.Duration(s.SustainedSeconds)*time.Second && (st.lastSent.IsZero() || now.Sub(st.lastSent) >= time.Duration(s.CooldownMinutes)*time.Minute) {
				if o.Flag {
					warning.add(o.Key, o.Label+"\n")
				} else {
					warning.add(o.Key, fmt.Sprintf("%s: %.1f%s (limit %.1f%s)\n", o.Label, o.Value, unit, o.Threshold, unit))
				}
			}
		} else if o.Value < o.Threshold*0.95 {
			st.since = time.Time{}
			if st.active && s.Recovery {
				if o.Flag {
					recovery.add(o.Key, o.Label+" — resolved\n")
				} else {
					recovery.add(o.Key, fmt.Sprintf("%s: %.1f%s — back below threshold\n", o.Label, o.Value, unit))
				}
			} else {
				delete(e.states, o.Key)
			}
		} else if !st.active {
			delete(e.states, o.Key)
		}
	}
	for key, st := range e.states {
		if now.Sub(st.lastSeen) > 24*time.Hour {
			delete(e.states, key)
		}
	}
	result := []Notice{}
	for _, n := range []Notice{warning, recovery} {
		if len(n.keys) > 0 {
			if n.omitted > 0 {
				n.Message += fmt.Sprintf("…and %d more conditions. Open the dashboard for details.\n", n.omitted)
			}
			n.Message = strings.TrimSpace(n.Message)
			result = append(result, n)
		}
	}
	return result
}
func (e *Engine) Delivered(n Notice, now time.Time) {
	for _, key := range n.keys {
		if st := e.states[key]; st != nil {
			st.active = !n.Recovery
			st.lastSent = now
			if n.Recovery {
				delete(e.states, key)
			}
		}
	}
}
