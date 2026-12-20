package handlers

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"regexp"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
	"monitor-server/notifications"
)

type settingsAPI struct{ db *sql.DB }

func initSettings(db *sql.DB, legacy string, protected *gin.RouterGroup) error {
	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for _, table := range []string{"ui_preferences", "dashboard_layouts", "tv_settings"} {
		if _, err = tx.Exec("CREATE TABLE IF NOT EXISTS " + table + " (profile TEXT NOT NULL,node TEXT NOT NULL,version INTEGER NOT NULL,settings BLOB,PRIMARY KEY(profile,node))"); err != nil {
			return err
		}
	}
	if err = notifications.Migrate(tx, legacy); err != nil {
		return err
	}
	if err = tx.Commit(); err != nil {
		return err
	}
	store, err := notifications.Open(db)
	if err != nil {
		return err
	}
	notificationStore = store
	api := settingsAPI{db}
	group := protected.Group("/settings")
	for _, path := range []string{"/preferences", "/machines", "/dashboard/:profile", "/tv"} {
		group.GET(path, api.handle)
		group.PUT(path, api.handle)
	}
	group.DELETE("/dashboard/:profile", api.handle)
	return nil
}

type cardSetting struct {
	ID     string `json:"id"`
	Span   int    `json:"span"`
	Hidden bool   `json:"hidden"`
}
type layoutSettings struct {
	Cards []cardSetting `json:"cards"`
}
type tvSettings struct {
	Nodes    []string `json:"nodes"`
	Rotate   bool     `json:"rotate"`
	Interval int      `json:"interval_seconds"`
}
type preferences struct {
	Expanded []string `json:"expanded"`
}
type machineSettings struct {
	LocalName   string `json:"local_name"`
	DefaultNode string `json:"default_node"`
	LocalTarget string `json:"local_target"`
}

var nodeName = regexp.MustCompile(`^[a-zA-Z0-9_-]+(\.[a-zA-Z0-9_-]+)*$`)
var proxmoxNode = regexp.MustCompile(`^[a-zA-Z0-9_-]+\.(node\.[a-zA-Z0-9_-]+|(lxc|qemu)\.[1-9][0-9]*)$`)

func validNode(id string) bool { return len(id) <= 255 && nodeName.MatchString(id) }

type settingsKey struct{ table, profile, node string }

func keyFor(c *gin.Context) (settingsKey, bool) {
	k := settingsKey{}
	switch c.FullPath() {
	case "/api/settings/tv":
		k.table = "tv_settings"
	case "/api/settings/preferences":
		k.table = "ui_preferences"
	case "/api/settings/machines":
		k.table, k.profile = "ui_preferences", "machines"
	case "/api/settings/dashboard/:profile":
		k.table = "dashboard_layouts"
		k.profile = c.Param("profile")
		if k.profile != "default" && k.profile != "tv" {
			return k, false
		}
	default:
		return k, false
	}
	if nodes, ok := c.GetQueryArray("node"); ok {
		if len(nodes) != 1 || k.table == "tv_settings" || k.profile == "machines" || !validNode(nodes[0]) {
			return k, false
		}
		k.node = nodes[0]
	}
	return k, true
}

func (k settingsKey) defaults() any {
	if k.profile == "machines" {
		return &machineSettings{DefaultNode: "local"}
	}
	switch k.table {
	case "tv_settings":
		return &tvSettings{Nodes: []string{}, Interval: 30}
	case "dashboard_layouts":
		return &layoutSettings{Cards: []cardSetting{}}
	default:
		return &preferences{Expanded: []string{}}
	}
}

func strictJSON(raw []byte, v any) bool {
	d := json.NewDecoder(bytes.NewReader(raw))
	d.DisallowUnknownFields()
	return d.Decode(v) == nil && d.Decode(new(any)) == io.EOF
}

func (k settingsKey) normalize(raw json.RawMessage) []byte {
	value := k.defaults()
	if len(raw) == 0 || raw[0] != '{' || !strictJSON(raw, value) {
		return nil
	}
	seen := map[string]bool{}
	unique := func(id string) bool {
		if seen[id] {
			return false
		}
		seen[id] = true
		return true
	}
	switch v := value.(type) {
	case *machineSettings:
		v.LocalName = strings.TrimSpace(v.LocalName)
		if !validNode(v.DefaultNode) || utf8.RuneCountInString(v.LocalName) > 64 || strings.IndexFunc(v.LocalName, unicode.IsControl) >= 0 {
			return nil
		}
		if v.LocalTarget != "" && (!validNode(v.LocalTarget) || !proxmoxNode.MatchString(v.LocalTarget)) {
			return nil
		}
	case *tvSettings:
		if v.Nodes == nil || !slices.Contains([]int{10, 15, 30, 60, 120}, v.Interval) || v.Rotate && len(v.Nodes) == 0 {
			return nil
		}
		for _, id := range v.Nodes {
			if !validNode(id) || !unique(id) {
				return nil
			}
		}
	case *layoutSettings:
		if v.Cards == nil {
			return nil
		}
		for _, card := range v.Cards {
			if !validID.MatchString(card.ID) || !unique(card.ID) || !slices.Contains([]int{3, 4, 6, 8, 12}, card.Span) {
				return nil
			}
		}
	case *preferences:
		if v.Expanded == nil {
			return nil
		}
		for _, id := range v.Expanded {
			if !validID.MatchString(id) || !unique(id) {
				return nil
			}
		}
	}
	b, _ := json.Marshal(value)
	return b
}

type settingsView struct {
	Version  int64           `json:"version"`
	Source   string          `json:"source"`
	Settings json.RawMessage `json:"settings"`
}

func (k settingsKey) read(tx *sql.Tx) (settingsView, error) {
	var view settingsView
	var raw []byte
	// Only internal table constants enter SQL. Profile and node are bound values.
	rows, err := tx.Query("SELECT node,version,settings FROM "+k.table+" WHERE profile=? AND node IN (?, '') ORDER BY node DESC", k.profile, k.node)
	if err != nil {
		return view, err
	}
	defer rows.Close()
	for rows.Next() {
		var node string
		var version int64
		if err = rows.Scan(&node, &version, &raw); err != nil {
			return view, err
		}
		if node == k.node {
			view.Version = version
		}
		if raw != nil {
			if !json.Valid(raw) {
				return view, errors.New("invalid stored settings")
			}
			view.Source = "shared"
			if node != "" {
				view.Source = "node"
			}
			view.Settings = raw
			return view, nil
		}
	}
	view.Source = "builtin"
	view.Settings, _ = json.Marshal(k.defaults())
	return view, rows.Err()
}

func (a settingsAPI) handle(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	k, ok := keyFor(c)
	if !ok {
		c.JSON(400, gin.H{"error": "Invalid settings profile or node"})
		return
	}
	var input struct {
		Version  *int64          `json:"version"`
		Settings json.RawMessage `json:"settings"`
	}
	var data []byte
	if c.Request.Method != http.MethodGet {
		raw, err := io.ReadAll(http.MaxBytesReader(c.Writer, c.Request.Body, 64<<10))
		if err != nil || !strictJSON(raw, &input) || input.Version == nil || *input.Version < 0 {
			c.JSON(400, gin.H{"error": "Expected a valid version and settings request"})
			return
		}
		if c.Request.Method == http.MethodPut {
			data = k.normalize(input.Settings)
			if data == nil {
				c.JSON(400, gin.H{"error": "Invalid settings"})
				return
			}
		}
	}
	fail := func() { c.JSON(500, gin.H{"error": "Settings storage unavailable"}) }
	tx, err := a.db.BeginTx(c.Request.Context(), nil)
	if err != nil {
		fail()
		return
	}
	defer tx.Rollback()
	view, err := k.read(tx)
	if err != nil {
		fail()
		return
	}
	if input.Version != nil {
		if view.Version != *input.Version {
			c.JSON(409, gin.H{"error": "Settings changed. Reload before editing."})
			return
		}
		// Keep the version on reset to prevent stale editors recreating deleted layouts.
		_, err = tx.Exec("INSERT INTO "+k.table+" (profile,node,version,settings) VALUES(?,?,?,?) ON CONFLICT(profile,node) DO UPDATE SET version=excluded.version,settings=excluded.settings", k.profile, k.node, view.Version+1, data)
		if err != nil {
			fail()
			return
		}
		view, err = k.read(tx)
		if err != nil {
			fail()
			return
		}
	}
	if tx.Commit() != nil {
		fail()
		return
	}
	c.JSON(200, view)
}
