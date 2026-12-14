package notifications

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"os"
	"regexp"
	"strings"
	"sync"
)

type Settings struct {
	Enabled          bool    `json:"enabled"`
	BaseURL          string  `json:"base_url"`
	Token            string  `json:"token,omitempty"`
	Subscribe        string  `json:"subscribe"`
	CPU              float64 `json:"cpu"`
	RAM              float64 `json:"ram"`
	Disk             float64 `json:"disk"`
	Load             float64 `json:"load"`
	ProcessCPU       float64 `json:"process_cpu"`
	ProcessRAM       float64 `json:"process_ram"`
	SustainedSeconds int     `json:"sustained_seconds"`
	CooldownMinutes  int     `json:"cooldown_minutes"`
	Recovery         bool    `json:"recovery"`
}

func Defaults() Settings {
	return Settings{BaseURL: "https://ntfy.sh", CPU: 90, RAM: 90, Disk: 90, Load: 150, ProcessCPU: 90, ProcessRAM: 25, SustainedSeconds: 60, CooldownMinutes: 30, Recovery: true}
}

var topicPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{1,64}$`)

func (s Settings) Validate() error {
	u, err := url.Parse(s.BaseURL)
	if err != nil || u.Hostname() == "" || (u.Scheme != "https" && u.Scheme != "http") || u.User != nil || u.RawQuery != "" || u.Fragment != "" {
		return errors.New("base_url must be an http(s) URL without credentials, query, or fragment")
	}
	if !topicPattern.MatchString(s.Subscribe) {
		return errors.New("subscribe must be a topic of 1–64 letters, numbers, underscores, or hyphens")
	}
	if len(s.Token) > 4096 || strings.ContainsAny(s.Token, "\r\n") {
		return errors.New("invalid token")
	}
	for name, v := range map[string]float64{"cpu": s.CPU, "ram": s.RAM, "disk": s.Disk, "process_ram": s.ProcessRAM} {
		if v < 0 || v > 100 {
			return fmt.Errorf("%s must be between 0 and 100 (0 disables the rule)", name)
		}
	}
	if s.Load < 0 || s.Load > 10000 || s.ProcessCPU < 0 || s.ProcessCPU > 100000 {
		return errors.New("invalid load or process CPU threshold")
	}
	if s.SustainedSeconds < 10 || s.SustainedSeconds > 3600 || s.CooldownMinutes < 1 || s.CooldownMinutes > 1440 {
		return errors.New("duration must be 10–3600 seconds; cooldown must be 1–1440 minutes")
	}
	return nil
}

type Store struct {
	mu       sync.RWMutex
	db       *sql.DB
	settings Settings
	version  uint64
}

var ErrConflict = errors.New("settings changed in another session. Reload before editing")
var ErrPersist = errors.New("could not persist notification settings")

// Migrate only consults the legacy file if there is no SQLite row yet.
// Even an unconfigured installation gets a row so a later file cannot override it.
func Migrate(tx *sql.Tx, path string) error {
	if _, err := tx.Exec("CREATE TABLE IF NOT EXISTS notification_settings (id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL, settings BLOB NOT NULL)"); err != nil {
		return err
	}
	var exists bool
	if err := tx.QueryRow("SELECT EXISTS(SELECT 1 FROM notification_settings WHERE id=1)").Scan(&exists); err != nil || exists {
		return err
	}
	settings := Defaults()
	b, err := os.ReadFile(path)
	if err == nil {
		if json.Unmarshal(b, &settings) != nil {
			return errors.New("invalid notifications.json")
		}
		if err = settings.Validate(); err != nil {
			return err
		}
	} else if !errors.Is(err, os.ErrNotExist) {
		return err
	}
	raw, err := json.Marshal(settings)
	if err != nil {
		return err
	}
	_, err = tx.Exec("INSERT INTO notification_settings(id,version,settings) VALUES(1,1,?)", raw)
	return err
}

func Open(db *sql.DB) (*Store, error) {
	s := &Store{db: db}
	var raw []byte
	if err := db.QueryRow("SELECT version,settings FROM notification_settings WHERE id=1").Scan(&s.version, &raw); err != nil {
		return nil, err
	}
	if json.Unmarshal(raw, &s.settings) != nil {
		return nil, errors.New("invalid stored notification settings")
	}
	// Fresh defaults do not have a topic until the first save.
	if s.settings != Defaults() {
		if err := s.settings.Validate(); err != nil {
			return nil, err
		}
	}
	return s, nil
}

func (s *Store) Snapshot() (Settings, uint64) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.settings, s.version
}

// A nil token preserves the saved secret. An explicit empty string clears it.
func (s *Store) Save(next Settings, token *string, expected *uint64) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if expected != nil && *expected != s.version {
		return ErrConflict
	}
	next.BaseURL = strings.TrimRight(strings.TrimSpace(next.BaseURL), "/")
	next.Subscribe = strings.TrimSpace(next.Subscribe)
	next.Token = s.settings.Token
	if token != nil {
		next.Token = *token
	} else if next.BaseURL != s.settings.BaseURL && next.Token != "" {
		return errors.New("re-enter or clear the token when changing base_url")
	}
	if err := next.Validate(); err != nil {
		return err
	}
	raw, err := json.Marshal(next)
	if err != nil {
		return ErrPersist
	}
	result, err := s.db.Exec("UPDATE notification_settings SET settings=?, version=version+1 WHERE id=1 AND version=?", raw, s.version)
	if err != nil {
		return ErrPersist
	}
	if n, err := result.RowsAffected(); err != nil {
		return ErrPersist
	} else if n != 1 {
		return ErrConflict
	}
	s.settings = next
	s.version++
	return nil
}
