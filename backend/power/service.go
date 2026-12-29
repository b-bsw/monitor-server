// Package power collects readings for one machine-bound Tuya smart plug.
package power

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"regexp"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
)

var deviceID = regexp.MustCompile(`^[A-Za-z0-9_-]{1,128}$`)
var nodeID = regexp.MustCompile(`^(local|beszel\.[A-Za-z0-9_-]{1,128})$`)

type config struct {
	URL     string   `json:"url"`
	Enabled bool     `json:"enabled"`
	Node    string   `json:"node"`
	Device  string   `json:"device"`
	Name    string   `json:"name"`
	DPS     int      `json:"dps"`
	Divisor float64  `json:"divisor"`
	Rate    *float64 `json:"rate"`
	key     string
}

func defaults() config { return config{DPS: 19, Divisor: 10} }

type service struct {
	db      *sql.DB
	tuya    *client
	mu      sync.RWMutex
	cfg     config
	version int64
	samples []point
	problem string
}

func open(db *sql.DB) (*service, error) {
	_, err := db.Exec(`CREATE TABLE IF NOT EXISTS power_settings(
 id INTEGER PRIMARY KEY CHECK(id=1),version INTEGER NOT NULL,settings BLOB NOT NULL,access_key TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS power_energy(
 node TEXT NOT NULL,device TEXT NOT NULL,period TEXT NOT NULL,start INTEGER NOT NULL,
 wh REAL NOT NULL,seconds REAL NOT NULL,PRIMARY KEY(node,device,period,start));
 CREATE INDEX IF NOT EXISTS power_minutes ON power_energy(start) WHERE period='minute';`)
	if err != nil {
		return nil, err
	}
	s := &service{db: db, cfg: defaults(), tuya: newClient()}
	var raw []byte
	err = db.QueryRow("SELECT version,settings,access_key FROM power_settings WHERE id=1").Scan(&s.version, &raw, &s.cfg.key)
	if errors.Is(err, sql.ErrNoRows) {
		return s, nil
	}
	if err != nil {
		return nil, err
	}
	if err = json.Unmarshal(raw, &s.cfg); err != nil {
		return nil, err
	}
	// Older settings have no URL. Never send their key to an unconfirmed server.
	if !nodeID.MatchString(s.cfg.Node) {
		// Keep the saved plug and key, but require a valid machine assignment.
		s.cfg.Node = ""
		s.cfg.Enabled = false
	}
	if s.cfg.URL == "" {
		s.cfg.Enabled = false
	}
	return s, nil
}

func Start(ctx context.Context, db *sql.DB, group *gin.RouterGroup) error {
	s, err := open(db)
	if err != nil {
		return err
	}
	s.register(group)
	go s.poll(ctx)
	return nil
}

func (s *service) poll(ctx context.Context) {
	ticker := time.NewTicker(time.Second)
	defer ticker.Stop()
	for {
		s.mu.RLock()
		c, v := s.cfg, s.version
		s.mu.RUnlock()
		if c.Enabled {
			sample, err := s.tuya.read(ctx, c)
			s.record(v, time.Now(), sample.Watts, err)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

const maxGapMS = 2500

func (s *service) record(version int64, now time.Time, watts float64, err error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if version != s.version || !s.cfg.Enabled {
		return
	}
	if err != nil {
		s.problem = err.Error()
		return
	}
	p := point{Time: now.UnixMilli(), Watts: watts, Gap: true}
	if n := len(s.samples); n > 0 {
		last := s.samples[n-1]
		elapsed := p.Time - last.Time
		if elapsed <= 0 {
			s.samples = nil
		} else if s.problem == "" && elapsed <= maxGapMS {
			if err = accumulate(s.db, s.cfg, last, p); err != nil {
				s.problem = "Cannot save energy readings."
				return
			}
			p.Gap = false
		}
	}
	s.problem = ""
	for len(s.samples) > 0 && s.samples[0].Time < p.Time-60000 {
		s.samples = s.samples[1:]
	}
	s.samples = append(s.samples, p)
}
