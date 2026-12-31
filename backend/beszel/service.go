package beszel

import (
	"context"
	"database/sql"
	"net/http"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
)

// View holds immutable responses. Failed requests never refresh their timestamps.
type View struct {
	Enabled     bool     `json:"enabled"`
	Snapshot    Snapshot `json:"-"`
	Live        Snapshot `json:"-"`
	LiveSource  string   `json:"live_source"`
	LiveLast    int64    `json:"live_last_success"`
	LiveError   string   `json:"live_error"`
	StreamError string   `json:"-"`
	URL         string   `json:"url"`
	Primary     string   `json:"primary"`
	Error       string   `json:"error"`
	Last        int64    `json:"last_success"`
}

type Service struct {
	mu     sync.RWMutex
	cfg    config
	db     *sql.DB
	client *client
	view   View
	wake   chan struct{}
}

func Open(db *sql.DB, api *gin.RouterGroup) (*Service, error) {
	s := &Service{db: db, client: newClient(), wake: make(chan struct{}, 1)}
	if _, err := db.Exec("CREATE TABLE IF NOT EXISTS beszel_settings (id INTEGER PRIMARY KEY CHECK(id=1),url TEXT,token TEXT,main TEXT)"); err != nil {
		return nil, err
	}
	err := db.QueryRow("SELECT url,token,main FROM beszel_settings WHERE id=1").Scan(&s.cfg.URL, &s.cfg.Token, &s.cfg.Primary)
	if err != nil && err != sql.ErrNoRows {
		return nil, err
	}
	// Existing connections stay active after upgrading. New installations start locally.
	if _, err = db.Exec("CREATE TABLE IF NOT EXISTS beszel_mode (id INTEGER PRIMARY KEY CHECK(id=1),enabled INTEGER NOT NULL)"); err != nil {
		return nil, err
	}
	enabled := s.cfg.URL != ""
	err = db.QueryRow("SELECT enabled FROM beszel_mode WHERE id=1").Scan(&enabled)
	if err != nil && err != sql.ErrNoRows {
		return nil, err
	}
	s.view = View{URL: s.cfg.URL, Primary: s.cfg.Primary, Enabled: enabled && s.cfg.URL != ""}
	api.GET("/settings/beszel", s.settings)
	api.PUT("/settings/beszel", s.settings)
	api.POST("/settings/beszel/test", s.settings)
	return s, nil
}
func (s *Service) Read() View {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.view
}
func (s *Service) settings(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	s.mu.RLock()
	old := s.cfg
	s.mu.RUnlock()
	if c.Request.Method != "GET" {
		var input struct {
			config
			Enabled *bool `json:"enabled"`
		}
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 8192)
		if c.ShouldBindJSON(&input) != nil {
			c.JSON(400, gin.H{"error": "Invalid settings"})
			return
		}
		cfg := input.config
		enabled := input.Enabled == nil || *input.Enabled
		if !enabled && c.Request.Method == "PUT" {
			cfg = old
		} else if err := cfg.validate(old); err != nil {
			c.JSON(400, gin.H{"error": err.Error()})
			return
		}
		if c.Request.Method == "POST" {
			snap, err := s.client.fetch(c.Request.Context(), cfg, true)
			if err != nil {
				c.JSON(502, gin.H{"error": err.Error()})
				return
			}
			c.JSON(200, gin.H{"systems": choices(snap)})
			return
		}
		s.mu.Lock()
		if old != s.cfg {
			s.mu.Unlock()
			c.JSON(409, gin.H{"error": "Settings changed. Reload and retry"})
			return
		}
		tx, err := s.db.Begin()
		if err == nil {
			defer tx.Rollback()
			_, err = tx.Exec("INSERT OR REPLACE INTO beszel_mode VALUES(1,?)", enabled)
			if err == nil && enabled {
				_, err = tx.Exec("INSERT OR REPLACE INTO beszel_settings VALUES(1,?,?,?)", cfg.URL, cfg.Token, cfg.Primary)
			}
			if err == nil {
				err = tx.Commit()
			}
		}
		if err == nil {
			s.cfg = cfg
			if cfg.URL != old.URL || cfg.Token != old.Token || enabled != s.view.Enabled {
				s.view = View{URL: cfg.URL, Enabled: enabled}
				select {
				case s.wake <- struct{}{}:
				default:
				}
			}
			s.view.Primary = cfg.Primary
		}
		s.mu.Unlock()
		if err != nil {
			c.JSON(500, gin.H{"error": "Could not save Beszel settings"})
			return
		}
	}
	v := s.Read()
	c.JSON(200, gin.H{"enabled": v.Enabled, "url": v.URL, "primary": v.Primary, "last_success": v.Last, "error": v.Error, "systems": choices(v.Snapshot, v.Live), "live_source": v.Source(time.Now()), "live_last_success": v.LiveLast, "live_error": v.LiveError})
}
func choices(snapshots ...Snapshot) []gin.H {
	out := make([]gin.H, 0)
	seen := map[string]bool{}
	for _, s := range snapshots {
		for _, n := range s.Systems {
			if !seen[n.ID] {
				out = append(out, gin.H{"id": n.ID, "name": n.Name})
				seen[n.ID] = true
			}
		}
	}
	return out
}

// Source describes the current transport. Individual machines can fall back
// independently when their samples are missing or expire before the feed.
func (v View) Source(now time.Time) string {
	if v.LiveSource != "" && now.Sub(v.Live.Generated).Abs() <= time.Duration(v.Live.TTL)*time.Second {
		return v.LiveSource
	}
	if v.Last != 0 && now.Sub(v.Snapshot.Generated).Abs() <= time.Duration(v.Snapshot.TTL)*time.Second {
		return "snapshot"
	}
	return "stale"
}

func (s *Service) Run(ctx context.Context, onSample func(View)) {
	for ctx.Err() == nil {
		s.mu.RLock()
		// A pending wake for the configuration we just read is already handled.
		select {
		case <-s.wake:
		default:
		}
		cfg, enabled := s.cfg, s.view.Enabled
		s.mu.RUnlock()
		if !enabled {
			select {
			case <-ctx.Done():
				return
			case <-s.wake:
				continue
			}
		}
		s.runConnection(ctx, cfg, onSample)
	}
}

// Exactly one connection group is active, irrespective of the number of
// browsers. Stop and join the old readers before switching credentials.
func (s *Service) runConnection(parent context.Context, cfg config, onSample func(View)) {
	ctx, cancel := context.WithCancel(parent)
	var wg sync.WaitGroup
	defer func() { cancel(); wg.Wait() }()
	updates := make(chan update)
	send := func(u update) {
		select {
		case updates <- u:
		case <-ctx.Done():
		}
	}
	wg.Go(func() { s.client.watch(ctx, cfg, send) })
	wg.Go(func() {
		tick := time.NewTicker(Interval)
		defer tick.Stop()
		for ctx.Err() == nil {
			data, err := s.client.fetch(ctx, cfg, false)
			send(update{snapshotPath, data, err})
			select {
			case <-ctx.Done():
				return
			case <-tick.C:
			}
		}
	})
	wg.Go(func() {
		tick := time.NewTicker(time.Second)
		defer tick.Stop()
		warmup := time.Now().Add(3 * time.Second)
		for {
			select {
			case <-ctx.Done():
				return
			case now := <-tick.C:
				v := s.Read()
				if v.StreamError == "" && (now.Before(warmup) || v.Source(now) == "stream") {
					continue
				}
				timeout, stop := context.WithTimeout(ctx, 2*time.Second)
				data, err := s.client.readJSON(timeout, cfg, livePath, false)
				stop()
				send(update{livePath, data, err})
			}
		}
	})
	for {
		select {
		case <-ctx.Done():
			return
		case <-s.wake:
			return
		case u := <-updates:
			s.mu.Lock()
			if !s.view.Enabled || s.cfg.URL != cfg.URL || s.cfg.Token != cfg.Token {
				s.mu.Unlock()
				return
			}
			changed := s.view.apply(u, time.Now())
			v := s.view
			s.mu.Unlock()
			if changed && u.path == snapshotPath {
				onSample(v)
			}
		}
	}
}

func (v *View) apply(u update, now time.Time) bool {
	if u.path == snapshotPath {
		if u.err != nil {
			v.Error = u.err.Error()
			return false
		}
		v.Error = ""
		v.Snapshot = u.data
		v.Last = now.Unix()
		return true
	}
	if u.path == streamPath {
		v.StreamError = ""
		if u.err != nil {
			v.StreamError = u.err.Error()
		}
	} else if v.StreamError == "" && v.Source(now) == "stream" {
		// An in-flight HTTP response must not replace a recovered stream.
		return false
	}
	if u.err != nil {
		v.LiveError = u.err.Error()
		return false
	}
	if u.data.Generated.Before(v.Live.Generated) {
		return false
	}
	v.LiveSource = "stream"
	if u.path == livePath {
		v.LiveSource = "live"
	}
	v.Live = u.data
	v.LiveLast = now.Unix()
	v.LiveError = ""
	return true
}
