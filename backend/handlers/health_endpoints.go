package handlers

import (
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"
	"sync"

	"github.com/gin-gonic/gin"
	"golang.org/x/net/http/httpguts"
	"monitor-server/collectors"
	"monitor-server/config"
)

// Header values stay on the server. Only explicitly supplied replacements are
// accepted when changing a target, even when the host remains the same.
type endpointView struct {
	ID         int64  `json:"id"`
	Name       string `json:"name"`
	URL        string `json:"url"`
	Method     string `json:"method"`
	Enabled    bool   `json:"enabled"`
	HasHeaders bool   `json:"has_headers"`
}
type savedEndpoint struct {
	endpointView
	Headers  map[string]string
	Imported bool
}
type healthSettings struct {
	Version int64
	NextID  int64
	Items   []savedEndpoint
}
type healthStore struct {
	mu      sync.RWMutex
	db      *sql.DB
	current healthSettings
}

func openHealthStore(db *sql.DB, seed []config.HealthEndpoint) (*healthStore, error) {
	if _, err := db.Exec("CREATE TABLE IF NOT EXISTS health_settings (id INTEGER PRIMARY KEY CHECK(id=1), settings BLOB NOT NULL)"); err != nil {
		return nil, err
	}
	store := &healthStore{db: db}
	var raw []byte
	err := db.QueryRow("SELECT settings FROM health_settings WHERE id=1").Scan(&raw)
	if err == nil {
		return store, json.Unmarshal(raw, &store.current)
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	initial := healthSettings{Version: 1, NextID: 1}
	for _, ep := range seed {
		method := ep.Method
		if method == "" {
			method = http.MethodGet
		}
		initial.Items = append(initial.Items, savedEndpoint{endpointView: endpointView{ID: initial.NextID, Name: ep.Name, URL: ep.URL, Method: method, Enabled: true, HasHeaders: len(ep.Headers) > 0}, Headers: ep.Headers, Imported: true})
		initial.NextID++
	}
	return store, store.persist(initial)
}

func (s *healthStore) persist(next healthSettings) error {
	raw, err := json.Marshal(next)
	if err != nil {
		return err
	}
	if _, err = s.db.Exec("INSERT OR REPLACE INTO health_settings(id,settings) VALUES(1,?)", raw); err != nil {
		return err
	}
	s.current = next
	return nil
}

func (s *healthStore) active() []config.HealthEndpoint {
	s.mu.RLock()
	defer s.mu.RUnlock()
	result := []config.HealthEndpoint{}
	for _, ep := range s.current.Items {
		if ep.Enabled {
			result = append(result, config.HealthEndpoint{ID: ep.ID, Name: ep.Name, URL: ep.URL, Method: ep.Method, Headers: ep.Headers, Trusted: ep.Imported})
		}
	}
	return result
}

func (s *healthStore) respond(c *gin.Context) {
	items := make([]endpointView, 0, len(s.current.Items))
	for _, ep := range s.current.Items {
		items = append(items, ep.endpointView)
	}
	c.JSON(200, gin.H{"version": s.current.Version, "items": items, "allow_private": os.Getenv("HEALTH_ALLOW_PRIVATE") == "true"})
}
func (s *healthStore) get(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	s.mu.RLock()
	defer s.mu.RUnlock()
	s.respond(c)
}

type healthChange struct {
	Version int64             `json:"version"`
	Name    string            `json:"name"`
	URL     string            `json:"url"`
	Method  string            `json:"method"`
	Enabled *bool             `json:"enabled"`
	Headers map[string]string `json:"headers"`
}

func (in healthChange) apply(old savedEndpoint) (savedEndpoint, error) {
	next := old
	next.Name = strings.TrimSpace(in.Name)
	next.URL = strings.TrimSpace(in.URL)
	next.Method = strings.ToUpper(strings.TrimSpace(in.Method))
	if next.Method == "" {
		next.Method = "GET"
	}
	if in.Enabled != nil {
		next.Enabled = *in.Enabled
	}
	if next.Name == "" || len(next.Name) > 120 || strings.ContainsAny(next.Name, "\r\n") {
		return old, errors.New("Enter a name of 1–120 bytes")
	}
	u, err := url.Parse(next.URL)
	if err != nil || len(next.URL) > 4096 || u.Hostname() == "" || u.User != nil || u.Fragment != "" || (u.Scheme != "http" && u.Scheme != "https") {
		return old, errors.New("Enter an HTTP or HTTPS URL without credentials or fragments")
	}
	if u.Port() != "" {
		if port, e := strconv.Atoi(u.Port()); e != nil || port < 1 || port > 65535 {
			return old, errors.New("Invalid port")
		}
	}
	if next.URL != old.URL {
		next.Imported = false
		if len(old.Headers) > 0 && in.Headers == nil {
			return old, errors.New("Replace or remove saved headers before changing the URL")
		}
	}
	if next.Method != "GET" && next.Method != "HEAD" && !(next.Imported && next.Method == old.Method) {
		return old, errors.New("Choose GET or HEAD")
	}
	if !next.Imported && !collectors.HealthHostAllowed(u.Hostname()) {
		return old, errors.New("This target is not allowed by the backend network policy")
	}
	if in.Headers != nil {
		if len(in.Headers) > 32 {
			return old, errors.New("Use at most 32 headers")
		}
		next.Headers = map[string]string{}
		for k, v := range in.Headers {
			if !httpguts.ValidHeaderFieldName(k) || !httpguts.ValidHeaderFieldValue(v) {
				return old, errors.New("Invalid HTTP header")
			}
			name := http.CanonicalHeaderKey(k)
			switch name {
			case "Host", "Content-Length", "Connection", "Transfer-Encoding", "Upgrade", "Proxy-Authorization", "Trailer":
				return old, errors.New("Unsupported HTTP header")
			}
			if _, ok := next.Headers[name]; ok {
				return old, errors.New("Duplicate header")
			}
			next.Headers[name] = v
		}
	}
	next.HasHeaders = len(next.Headers) > 0
	return next, nil
}

func (s *healthStore) write(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 64<<10)
	var input healthChange
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(400, gin.H{"error": "Invalid health check settings"})
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	next := s.current
	if input.Version != next.Version {
		c.JSON(409, gin.H{"error": "Checks changed in another session. Reload before editing."})
		return
	}
	next.Items = append([]savedEndpoint(nil), next.Items...)
	index := -1
	if c.Request.Method == "POST" {
		if len(next.Items) >= 64 {
			c.JSON(400, gin.H{"error": "Limit of 64 checks reached"})
			return
		}
		index = len(next.Items)
		next.Items = append(next.Items, savedEndpoint{endpointView: endpointView{ID: next.NextID, Enabled: true}})
		next.NextID++
	} else {
		id, _ := strconv.ParseInt(c.Param("id"), 10, 64)
		for i, item := range next.Items {
			if item.ID == id {
				index = i
				break
			}
		}
		if index < 0 {
			c.JSON(404, gin.H{"error": "Health check not found"})
			return
		}
	}
	if c.Request.Method == "DELETE" {
		next.Items = append(next.Items[:index], next.Items[index+1:]...)
	} else {
		item, err := input.apply(next.Items[index])
		if err != nil {
			c.JSON(400, gin.H{"error": err.Error()})
			return
		}
		next.Items[index] = item
	}
	next.Version++
	if s.persist(next) != nil {
		c.JSON(500, gin.H{"error": "Could not save health checks"})
		return
	}
	s.respond(c)
	select {
	case servicesChanged <- struct{}{}:
	default:
	}
}

func (s *healthStore) register(protected *gin.RouterGroup) {
	protected.GET("/health-endpoints", s.get)
	protected.POST("/health-endpoints", s.write)
	protected.PUT("/health-endpoints/:id", s.write)
	protected.DELETE("/health-endpoints/:id", s.write)
}
