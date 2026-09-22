package notifications

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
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
	path     string
	settings Settings
	version  uint64
}

func Open(path string) (*Store, error) {
	s := &Store{path: path, settings: Defaults()}
	b, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return s, nil
	}
	if err != nil {
		return nil, err
	}
	if err = json.Unmarshal(b, &s.settings); err != nil {
		return nil, err
	}
	if err = s.settings.Validate(); err != nil {
		return nil, err
	}
	return s, nil
}
func (s *Store) Snapshot() (Settings, uint64) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.settings, s.version
}

// A nil token preserves the saved secret. An explicit empty string clears it.
func (s *Store) Save(next Settings, token *string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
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
	b, err := json.MarshalIndent(next, "", "  ")
	if err != nil {
		return err
	}
	if err = os.MkdirAll(filepath.Dir(s.path), 0700); err != nil {
		return errors.New("could not create notification settings directory")
	}
	f, err := os.CreateTemp(filepath.Dir(s.path), ".ntfy-*")
	if err != nil {
		return errors.New("could not write notification settings")
	}
	defer os.Remove(f.Name())
	if _, err = f.Write(b); err == nil {
		err = f.Sync()
	}
	closeErr := f.Close()
	if err == nil {
		err = closeErr
	}
	if err == nil {
		err = os.Rename(f.Name(), s.path)
	}
	if err != nil {
		return errors.New("could not persist notification settings")
	}
	s.settings = next
	s.version++
	return nil
}
