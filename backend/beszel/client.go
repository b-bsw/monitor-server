// Package beszel reads the read-only Beszel Snapshot API, never the Hub directly.
package beszel

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"monitor-server/internal/outbound"
)

const (
	Interval     = 6 * time.Second
	snapshotPath = "/v1/snapshot"
	streamPath   = "/v1/stream"
	livePath     = "/v1/live"
	maxPayload   = 16 << 20
)

type Network struct {
	RX *float64 `json:"rx_bytes_per_second"`
	TX *float64 `json:"tx_bytes_per_second"`
}
type Container struct {
	Name    string   `json:"name"`
	Status  string   `json:"status"`
	Health  string   `json:"health"`
	CPU     *float64 `json:"cpu_percent"`
	Memory  *float64 `json:"memory_mib"`
	Network Network  `json:"network"`
}
type Docker struct {
	Source        string      `json:"source,omitempty"`
	StatusSampled time.Time   `json:"status_sampled_at,omitzero"`
	StatusTTL     int64       `json:"-"`
	Sampled       time.Time   `json:"sampled_at,omitzero"`
	State         string      `json:"state"`
	Containers    []Container `json:"containers"`
}
type System struct {
	HardwareFields
	Processor     *Processor `json:"cpu,omitempty"`
	Inventory     *Inventory `json:"inventory,omitempty"`
	UptimeSeconds *uint64    `json:"uptime_seconds"`
	ID            string     `json:"id"`
	Name          string     `json:"name"`
	Status        string     `json:"status"`
	State         string     `json:"sample_state"`
	Sampled       time.Time  `json:"sampled_at,omitzero"`
	CPU           *float64   `json:"cpu_percent"`
	RAM           struct {
		MemoryDetails
		SpeedMTs   *uint32   `json:"speed_mts,omitempty"`
		SpeedsMTs  []*uint32 `json:"speeds_mts,omitempty"`
		SpeedScope string    `json:"speed_scope,omitempty"`
		SpeedType  string    `json:"speed_type,omitempty"`
		Total      *float64  `json:"total_bytes"`
		Used       *float64  `json:"used_bytes"`
		Percent    *float64  `json:"used_percent"`
	} `json:"ram"`
	Disk struct {
		DiskDetails
		Mounts []struct {
			Filesystem
			Mountpoint string `json:"mountpoint"`
		} `json:"filesystems,omitempty"`
		Total   *float64 `json:"total_gib"`
		Used    *float64 `json:"used_gib"`
		Percent *float64 `json:"used_percent"`
	} `json:"disk"`
	Network      Network             `json:"network"`
	Temperatures map[string]*float64 `json:"temperatures_c"`
	Docker       Docker              `json:"docker"`
}
type Snapshot struct {
	Generated time.Time `json:"generated_at"`
	TTL       int64     `json:"stale_after_seconds"`
	Systems   []System  `json:"systems"`
}

type config struct {
	URL     string `json:"url"`
	Token   string `json:"token"`
	Primary string `json:"primary"`
}

var idPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{1,128}$`)

func (c *config) validate(old config) error {
	c.URL = strings.TrimSuffix(strings.TrimSpace(c.URL), "/")
	u, err := url.Parse(c.URL)
	if err != nil || u.Scheme != "https" || u.Hostname() == "" || !outbound.HostAllowed(u.Hostname(), false) || u.User != nil || u.Path != "" || strings.ContainsAny(c.URL, "?#") {
		return errors.New("Enter a public HTTPS base URL without path, credentials or query")
	}
	if c.Primary != "" && !idPattern.MatchString(c.Primary) {
		return errors.New("Invalid machine ID")
	}
	c.Token = strings.TrimSpace(c.Token)
	if c.Token == "" && old.URL == c.URL {
		c.Token = old.Token
	}
	if c.Token == "" || strings.ContainsAny(c.Token, " \t\r\n") {
		return errors.New("Enter the access token without Bearer. Changing URL requires a new token")
	}
	return nil
}

type quota struct {
	requests []time.Time
	retry    time.Time
	limit    int
}

type client struct {
	http   *http.Client
	mu     sync.Mutex
	quotas map[string]*quota
	tests  []time.Time
}

func recent(times []time.Time, now time.Time) []time.Time {
	for len(times) > 0 && now.Sub(times[0]) >= time.Minute {
		times = times[1:]
	}
	return times
}
func (c *client) reserve(now time.Time, path string, test bool) bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	q := c.quotas[path]
	q.requests = recent(q.requests, now)
	c.tests = recent(c.tests, now)
	if now.Before(q.retry) || len(q.requests) >= q.limit || test && len(c.tests) >= 2 {
		return false
	}
	q.requests = append(q.requests, now)
	if test {
		c.tests = append(c.tests, now)
	}
	return true
}

func (c *client) get(ctx context.Context, cfg config, path string, test bool) (io.ReadCloser, error) {
	if !c.reserve(time.Now(), path, test) {
		return nil, errors.New("Request limit reached. Try again later")
	}
	req, err := http.NewRequestWithContext(ctx, "GET", cfg.URL+path, nil)
	if err != nil {
		return nil, errors.New("Invalid URL")
	}
	req.Header.Set("Authorization", "Bearer "+cfg.Token)
	h := *c.http
	if path == streamPath {
		req.Header.Set("Accept", "text/event-stream")
		h.Timeout = 0 // The stream has a first-event and idle deadline instead.
	}
	resp, err := h.Do(req)
	if err != nil {
		return nil, errors.New("Cannot reach Beszel. Check URL, TLS and network")
	}
	if resp.StatusCode == http.StatusOK {
		if path == streamPath && !strings.EqualFold(strings.TrimSpace(strings.SplitN(resp.Header.Get("Content-Type"), ";", 2)[0]), "text/event-stream") {
			resp.Body.Close()
			return nil, errors.New("Expected Beszel event stream")
		}
		return resp.Body, nil
	}
	resp.Body.Close()
	if resp.StatusCode == http.StatusTooManyRequests {
		v := resp.Header.Get("Retry-After")
		until, e := http.ParseTime(v)
		if e != nil {
			seconds, e := strconv.ParseInt(v, 10, 32)
			if e != nil || seconds <= 0 {
				seconds = 60
			}
			until = time.Now().Add(time.Duration(seconds) * time.Second)
		}
		c.mu.Lock()
		q := c.quotas[path]
		if until.After(q.retry) {
			q.retry = until
		}
		c.mu.Unlock()
	}
	return nil, fmt.Errorf("Beszel HTTP %d · %s", resp.StatusCode, http.StatusText(resp.StatusCode))
}

func (c *client) fetch(ctx context.Context, cfg config, test bool) (Snapshot, error) {
	return c.readJSON(ctx, cfg, snapshotPath, test)
}

func (c *client) readJSON(ctx context.Context, cfg config, path string, test bool) (Snapshot, error) {
	body, err := c.get(ctx, cfg, path, test)
	if err != nil {
		return Snapshot{}, err
	}
	defer body.Close()
	b, err := io.ReadAll(io.LimitReader(body, maxPayload+1))
	if err != nil || len(b) > maxPayload {
		return Snapshot{}, errors.New("Invalid Beszel snapshot")
	}
	return decodeSnapshot(b, path == livePath)
}

func decodeSnapshot(b []byte, live bool) (Snapshot, error) {
	var s Snapshot
	if json.Unmarshal(b, &s) != nil || s.Generated.IsZero() || s.TTL <= 0 || s.TTL > 86400 || s.Systems == nil {
		return Snapshot{}, errors.New("Invalid Beszel snapshot")
	}
	if live {
		s.TTL = min(s.TTL, 3)
	}
	ids := map[string]bool{}
	for _, n := range s.Systems {
		if !idPattern.MatchString(n.ID) || ids[n.ID] || n.Name == "" {
			return Snapshot{}, errors.New("Invalid or duplicate system")
		}
		ids[n.ID] = true
	}
	return s, nil
}

func newClient() *client {
	return &client{quotas: map[string]*quota{
		snapshotPath: {limit: 12}, streamPath: {limit: 12}, livePath: {limit: 90},
	}, http: &http.Client{Timeout: 5 * time.Second, Transport: &http.Transport{DialContext: outbound.Dialer(false).DialContext, IdleConnTimeout: time.Minute}, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}
}
