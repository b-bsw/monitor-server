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

const Interval = 6 * time.Second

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
	Sampled    time.Time   `json:"sampled_at,omitzero"`
	State      string      `json:"state"`
	Containers []Container `json:"containers"`
}
type System struct {
	ID      string    `json:"id"`
	Name    string    `json:"name"`
	Status  string    `json:"status"`
	State   string    `json:"sample_state"`
	Sampled time.Time `json:"sampled_at,omitzero"`
	CPU     *float64  `json:"cpu_percent"`
	RAM     struct {
		Total   *float64 `json:"total_bytes"`
		Used    *float64 `json:"used_bytes"`
		Percent *float64 `json:"used_percent"`
	} `json:"ram"`
	Disk struct {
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

type client struct {
	http            *http.Client
	mu              sync.Mutex
	requests, tests []time.Time
	retry           time.Time
}

func recent(times []time.Time, now time.Time) []time.Time {
	for len(times) > 0 && now.Sub(times[0]) >= time.Minute {
		times = times[1:]
	}
	return times
}
func (c *client) reserve(now time.Time, test bool) bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.requests = recent(c.requests, now)
	c.tests = recent(c.tests, now)
	if now.Before(c.retry) || len(c.requests) >= 12 || test && len(c.tests) >= 2 {
		return false
	}
	c.requests = append(c.requests, now)
	if test {
		c.tests = append(c.tests, now)
	}
	return true
}

func (c *client) fetch(ctx context.Context, cfg config, test bool) (Snapshot, error) {
	var s Snapshot
	if !c.reserve(time.Now(), test) {
		return s, errors.New("Request limit reached. Try again later")
	}
	req, err := http.NewRequestWithContext(ctx, "GET", cfg.URL+"/v1/snapshot", nil)
	if err != nil {
		return s, errors.New("Invalid URL")
	}
	req.Header.Set("Authorization", "Bearer "+cfg.Token)
	resp, err := c.http.Do(req)
	if err != nil {
		return s, errors.New("Cannot reach Beszel. Check URL, TLS and network")
	}
	defer resp.Body.Close()
	if resp.StatusCode == 429 {
		v := resp.Header.Get("Retry-After")
		until, e := http.ParseTime(v)
		if e != nil {
			seconds, e := strconv.Atoi(v)
			if e != nil || seconds <= 0 {
				seconds = 60
			}
			until = time.Now().Add(time.Duration(seconds) * time.Second)
		}
		c.mu.Lock()
		c.retry = until
		c.mu.Unlock()
	}
	if resp.StatusCode != 200 {
		return s, fmt.Errorf("Beszel HTTP %d · %s", resp.StatusCode, http.StatusText(resp.StatusCode))
	}
	const limit = 16 << 20
	b, err := io.ReadAll(io.LimitReader(resp.Body, limit+1))
	if err != nil || len(b) > limit || json.Unmarshal(b, &s) != nil || s.Generated.IsZero() || s.TTL <= 0 || s.TTL > 86400 || s.Systems == nil {
		return s, errors.New("Invalid Beszel snapshot")
	}
	ids := map[string]bool{}
	for _, n := range s.Systems {
		if !idPattern.MatchString(n.ID) || ids[n.ID] || n.Name == "" {
			return s, errors.New("Invalid or duplicate system")
		}
		ids[n.ID] = true
	}
	return s, nil
}

func newClient() *client {
	return &client{http: &http.Client{Timeout: 5 * time.Second, Transport: &http.Transport{DialContext: outbound.Dialer(false).DialContext, IdleConnTimeout: time.Minute}, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}
}
