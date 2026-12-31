package power

import (
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
)

func (s *service) register(group *gin.RouterGroup) {
	routes := group.Group("", func(c *gin.Context) { c.Header("Cache-Control", "no-store") })
	routes.GET("/settings/power", s.settings)
	routes.PUT("/settings/power", s.update)
	routes.DELETE("/settings/power", s.update)
	routes.POST("/settings/power/devices", s.test)
	routes.POST("/settings/power/test", s.test)
	routes.GET("/power", s.live)
	routes.GET("/power/history", s.chart)
}

func view(cfg config, version int64) gin.H {
	return gin.H{"settings": cfg, "version": version, "has_key": cfg.key != "", "url": cfg.URL}
}

func (s *service) settings(c *gin.Context) {
	s.mu.RLock()
	cfg, version := s.cfg, s.version
	s.mu.RUnlock()
	c.JSON(200, view(cfg, version))
}

type input struct {
	Version   *int64  `json:"version"`
	Settings  config  `json:"settings"`
	AccessKey *string `json:"access_key"`
}

func (s *service) parse(c *gin.Context) (config, int64, bool) {
	var in input
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 16384)
	if c.ShouldBindJSON(&in) != nil || in.Version == nil {
		c.JSON(400, gin.H{"error": "Invalid power settings."})
		return config{}, 0, false
	}
	s.mu.RLock()
	saved, version := s.cfg, s.version
	s.mu.RUnlock()
	if *in.Version != version {
		c.JSON(409, gin.H{"error": "Power settings changed. Reload before editing."})
		return config{}, 0, false
	}
	if c.Request.Method == http.MethodDelete {
		return defaults(), version, true
	}
	cfg := in.Settings
	base, err := baseURL(cfg.URL)
	if err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return config{}, 0, false
	}
	cfg.URL = base
	if in.AccessKey != nil {
		cfg.key = strings.TrimSpace(*in.AccessKey)
	} else if cfg.URL == saved.URL {
		cfg.key = saved.key
	} else if saved.key != "" {
		c.JSON(400, gin.H{"error": "Enter the access key for this API URL."})
		return config{}, 0, false
	}
	if cfg.key == "" || len(cfg.key) > 4096 || strings.ContainsAny(cfg.key, " \t\r\n") {
		c.JSON(400, gin.H{"error": "Enter the access key without the Bearer prefix."})
		return config{}, 0, false
	}
	if c.FullPath() != "/api/settings/power/devices" {
		if !deviceID.MatchString(cfg.Device) || cfg.DPS < 1 || cfg.DPS > 255 || cfg.Divisor <= 0 || cfg.Divisor > 1e9 {
			c.JSON(400, gin.H{"error": "Select a plug, DPS (1–255) and positive divisor."})
			return config{}, 0, false
		}
	}
	return cfg, version, true
}

func (s *service) update(c *gin.Context) {
	cfg, version, ok := s.parse(c)
	if !ok {
		return
	}
	if c.Request.Method != http.MethodDelete && !nodeID.MatchString(cfg.Node) || len(cfg.Name) > 512 || cfg.Rate != nil && (*cfg.Rate < 0 || *cfg.Rate > 1e6) {
		c.JSON(400, gin.H{"error": "Invalid machine, plug name or electricity rate."})
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	raw, err := json.Marshal(cfg)
	if err != nil {
		c.JSON(400, gin.H{"error": "Invalid power settings."})
		return
	}
	result, err := s.db.Exec(`INSERT INTO power_settings(id,version,settings,access_key)
 VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET version=excluded.version,settings=excluded.settings,
 access_key=excluded.access_key WHERE power_settings.version=?`, version+1, raw, cfg.key, version)
	if err != nil {
		c.JSON(500, gin.H{"error": "Could not save power settings."})
		return
	}
	if n, _ := result.RowsAffected(); n != 1 {
		c.JSON(409, gin.H{"error": "Power settings changed. Reload before editing."})
		return
	}
	s.version = version + 1
	s.cfg = cfg
	s.samples = nil
	s.problem = ""
	c.JSON(200, view(cfg, s.version))
}

func (s *service) test(c *gin.Context) {
	cfg, _, ok := s.parse(c)
	if !ok {
		return
	}
	var data any
	var err error
	if c.FullPath() == "/api/settings/power/devices" {
		data, err = s.tuya.devices(c.Request.Context(), cfg)
	} else {
		data, err = s.tuya.read(c.Request.Context(), cfg)
	}
	if err != nil {
		c.JSON(502, gin.H{"error": err.Error()})
		return
	}
	c.JSON(200, data)
}

func (s *service) live(c *gin.Context) {
	s.mu.RLock()
	cfg, version, problem := s.cfg, s.version, s.problem
	samples := append([]point{}, s.samples...)
	s.mu.RUnlock()
	if !cfg.Enabled || cfg.Node != c.Query("node") {
		c.JSON(200, gin.H{"assigned": false})
		return
	}
	now := time.Now()
	usage, err := totals(s.db, cfg, now)
	if err != nil {
		c.JSON(500, gin.H{"error": "Energy totals unavailable."})
		return
	}
	var watts *float64
	if n := len(samples); n > 0 && problem == "" {
		last := samples[n-1]
		if now.UnixMilli()-last.Time > maxGapMS {
			problem = "Reading is stale."
		} else {
			watts = &last.Watts
		}
	}
	c.JSON(200, gin.H{"assigned": true, "name": cfg.Name, "version": version, "time": now.UnixMilli(), "watts": watts, "problem": problem, "samples": samples, "usage": usage})
}

func (s *service) chart(c *gin.Context) {
	s.mu.RLock()
	cfg, version := s.cfg, s.version
	s.mu.RUnlock()
	if !cfg.Enabled || cfg.Node != c.Query("node") {
		c.JSON(404, gin.H{"error": "Power monitoring unavailable."})
		return
	}
	now := time.Now()
	points, err := history(s.db, cfg, now)
	if err != nil {
		c.JSON(500, gin.H{"error": "Power history unavailable."})
		return
	}
	c.JSON(200, gin.H{"time": now.UnixMilli(), "version": version, "samples": points})
}
