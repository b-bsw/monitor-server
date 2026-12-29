package beszel

import (
	"context"
	"database/sql"
	"net/http"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
)

// View contains an immutable snapshot. Only replace it on a successful poll.
type View struct {
	Snapshot Snapshot `json:"-"`
	URL      string   `json:"url"`
	Primary  string   `json:"primary"`
	Error    string   `json:"error"`
	Last     int64    `json:"last_success"`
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
	s.view = View{URL: s.cfg.URL, Primary: s.cfg.Primary}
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
		var cfg config
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 8192)
		if c.ShouldBindJSON(&cfg) != nil {
			c.JSON(400, gin.H{"error": "Invalid settings"})
			return
		}
		if err := cfg.validate(old); err != nil {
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
		_, err := s.db.Exec("INSERT OR REPLACE INTO beszel_settings VALUES(1,?,?,?)", cfg.URL, cfg.Token, cfg.Primary)
		if err == nil {
			s.cfg = cfg
			if cfg.URL != old.URL || cfg.Token != old.Token {
				s.view = View{URL: cfg.URL}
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
	c.JSON(200, gin.H{"url": v.URL, "primary": v.Primary, "last_success": v.Last, "error": v.Error, "systems": choices(v.Snapshot)})
}
func choices(s Snapshot) []gin.H {
	out := make([]gin.H, 0, len(s.Systems))
	for _, n := range s.Systems {
		out = append(out, gin.H{"id": n.ID, "name": n.Name})
	}
	return out
}

func (s *Service) Run(ctx context.Context, onSample func(View)) {
	var next time.Time
	for {
		if delay := time.Until(next); delay > 0 {
			select {
			case <-ctx.Done():
				return
			case <-time.After(delay):
			}
		}
		s.mu.RLock()
		cfg := s.cfg
		s.mu.RUnlock()
		if cfg.URL == "" {
			select {
			case <-ctx.Done():
				return
			case <-s.wake:
				continue
			}
		}
		next = time.Now().Add(Interval)
		snap, err := s.client.fetch(ctx, cfg, false)
		s.mu.Lock()
		if cfg.URL != s.cfg.URL || cfg.Token != s.cfg.Token {
			s.mu.Unlock()
			continue
		}
		if err != nil {
			s.view.Error = err.Error()
		} else {
			s.view.Error = ""
			s.view.Snapshot = snap
			s.view.Last = time.Now().Unix()
		}
		v := s.view
		s.mu.Unlock()
		if err == nil {
			onSample(v)
		}
		if ctx.Err() != nil {
			return
		}
	}
}
